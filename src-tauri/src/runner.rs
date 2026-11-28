//! Runs child processes with an inactivity timeout and a kill switch.
//! A git call that waits on a hidden prompt or a stalled connection would
//! otherwise block its thread (and the UI row) forever.

use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct Output {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

pub enum Failure {
    Spawn(String),
    TimedOut,
    Cancelled,
}

static RUNNING: Mutex<Vec<u32>> = Mutex::new(Vec::new());

enum Msg {
    Out(Vec<u8>),
    Err(Vec<u8>),
    Done,
}

fn pump<R: Read + Send + 'static>(mut r: R, tx: mpsc::Sender<Msg>, is_err: bool) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match r.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let chunk = buf[..n].to_vec();
                    let msg = if is_err { Msg::Err(chunk) } else { Msg::Out(chunk) };
                    if tx.send(msg).is_err() {
                        return;
                    }
                }
            }
        }
        let _ = tx.send(Msg::Done);
    });
}

/// Kill a process and everything it started. Killing git.exe alone leaves
/// ssh.exe / git-remote-https.exe holding the pipes open.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = Command::new("taskkill")
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill").args(["-9", &pid.to_string()]).status();
    }
}

/// Kill every process started through `run` that is still running.
pub fn kill_all() {
    let pids: Vec<u32> = RUNNING.lock().map(|v| v.clone()).unwrap_or_default();
    for pid in pids {
        kill_tree(pid);
    }
}

/// Run `cmd`, calling `on_line` for every stderr line (split on \r and \n).
/// The process is killed once it has written nothing for `idle`, or as soon
/// as `cancel` becomes true.
pub fn run(
    mut cmd: Command,
    idle: Duration,
    cancel: Option<&AtomicBool>,
    mut on_line: impl FnMut(&str),
) -> Result<Output, Failure> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| Failure::Spawn(e.to_string()))?;
    let pid = child.id();
    if let Ok(mut v) = RUNNING.lock() {
        v.push(pid);
    }
    let res = drive(&mut child, idle, cancel, &mut on_line);
    if let Ok(mut v) = RUNNING.lock() {
        v.retain(|p| *p != pid);
    }
    res
}

fn drive(
    child: &mut Child,
    idle: Duration,
    cancel: Option<&AtomicBool>,
    on_line: &mut dyn FnMut(&str),
) -> Result<Output, Failure> {
    let (tx, rx) = mpsc::channel();
    if let Some(out) = child.stdout.take() {
        pump(out, tx.clone(), false);
    } else {
        let _ = tx.send(Msg::Done);
    }
    if let Some(err) = child.stderr.take() {
        pump(err, tx, true);
    } else {
        let _ = tx.send(Msg::Done);
    }
    let (mut out, mut err, mut line) = (Vec::new(), Vec::new(), Vec::new());
    let mut open = 2;
    let mut last = Instant::now();
    while open > 0 {
        if cancel.is_some_and(|c| c.load(Ordering::Relaxed)) {
            stop(child);
            return Err(Failure::Cancelled);
        }
        if last.elapsed() > idle {
            stop(child);
            return Err(Failure::TimedOut);
        }
        match rx.recv_timeout(Duration::from_millis(200)) {
            Ok(Msg::Out(b)) => {
                last = Instant::now();
                out.extend_from_slice(&b);
            }
            Ok(Msg::Err(b)) => {
                last = Instant::now();
                for &c in &b {
                    if c == b'\r' || c == b'\n' {
                        if !line.is_empty() {
                            on_line(&String::from_utf8_lossy(&line));
                            line.clear();
                        }
                    } else {
                        line.push(c);
                    }
                }
                err.extend_from_slice(&b);
            }
            Ok(Msg::Done) => open -= 1,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    if !line.is_empty() {
        on_line(&String::from_utf8_lossy(&line));
    }
    let status = child.wait().map_err(|e| Failure::Spawn(e.to_string()))?;
    Ok(Output {
        success: status.success(),
        stdout: String::from_utf8_lossy(&out).into_owned(),
        stderr: String::from_utf8_lossy(&err).into_owned(),
    })
}

fn stop(child: &mut Child) {
    kill_tree(child.id());
    let _ = child.kill();
    let _ = child.wait();
}
