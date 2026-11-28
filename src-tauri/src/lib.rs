mod config;
mod git;
mod i18n;
mod runner;

use config::{ConfigStore, Settings};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_updater::UpdaterExt;
use time::format_description::well_known::Rfc3339;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

type Store = Mutex<ConfigStore>;

/// One lock per repository path, so a fetch, pull and checkout on the same
/// repo queue up instead of failing on git's index/ref locks.
#[derive(Default, Clone)]
struct Locks(Arc<Mutex<HashMap<String, Arc<Mutex<()>>>>>);

impl Locks {
    fn get(&self, path: &str) -> Arc<Mutex<()>> {
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());
        map.entry(git::path_key(path)).or_default().clone()
    }
}

fn hold(lock: &Mutex<()>) -> std::sync::MutexGuard<'_, ()> {
    lock.lock().unwrap_or_else(|e| e.into_inner())
}

struct CloneJob {
    cancel: Arc<AtomicBool>,
    target: PathBuf,
}

#[derive(Default)]
struct Clones(Mutex<HashMap<String, CloneJob>>);

/// The update found by the last check, installed as-is when the user clicks.
#[derive(Default)]
struct PendingUpdate(Mutex<Option<tauri_plugin_updater::Update>>);

fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> impl std::future::Future<Output = Result<T, String>> {
    async move {
        tauri::async_runtime::spawn_blocking(f)
            .await
            .map_err(|e| e.to_string())?
    }
}

fn existing_dir(p: &str) -> Result<PathBuf, String> {
    let pb = PathBuf::from(p);
    if pb.is_dir() {
        Ok(pb)
    } else {
        Err(i18n::folder_not_found(p))
    }
}

fn settings(store: &Store) -> Settings {
    store.lock().unwrap().data.settings.clone()
}

fn roots(store: &Store) -> Vec<String> {
    store.lock().unwrap().data.roots.clone()
}

fn save(s: &ConfigStore) -> Result<(), String> {
    s.save().map_err(|e| i18n::config_save_failed(&e))
}

/// A folder path for a command line: quoted, and "C:\" becomes "C:\." so the
/// trailing backslash doesn't escape the closing quote.
#[cfg(windows)]
fn quoted_dir(p: &Path) -> String {
    let mut dir = p.display().to_string();
    if dir.ends_with('\\') {
        dir.push('.');
    }
    format!("\"{dir}\"")
}

// ------------------------------------------------------------------ info

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: &'static str,
    build: &'static str,
    channel: &'static str,
    installed: bool,
    repo_url: &'static str,
    start_minimized: bool,
}

// The NSIS installer drops uninstall.exe next to the app; the portable exe has none.
fn is_installed() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|d| d.join("uninstall.exe").is_file()))
        .unwrap_or(false)
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        build: env!("BUILD_HASH"),
        channel: "alpha",
        installed: is_installed(),
        repo_url: "https://github.com/zearkreast/repo-manager",
        start_minimized: std::env::args().any(|a| a == "--minimized"),
    }
}

#[tauri::command]
fn take_config_warning(store: State<Store>) -> Option<String> {
    store.lock().unwrap().warning.take()
}

// --------------------------------------------------------------- settings

#[tauri::command]
fn get_settings(store: State<Store>) -> Settings {
    settings(&store)
}

#[tauri::command]
fn set_settings(app: AppHandle, settings: Settings, store: State<Store>) -> Result<Settings, String> {
    let settings = settings.sanitize();
    if let Some(lang) = i18n::Lang::from_code(&settings.language) {
        i18n::set(lang);
    }
    let prev = {
        let mut s = store.lock().unwrap();
        let prev = std::mem::replace(&mut s.data.settings, settings.clone());
        if let Err(e) = save(&s) {
            s.data.settings = prev;
            return Err(e);
        }
        prev
    };
    if prev.start_with_windows != settings.start_with_windows {
        apply_autostart(&app, settings.start_with_windows);
    }
    if prev.close_to_tray != settings.close_to_tray {
        if let Some(tray) = app.tray_by_id("main") {
            let _ = tray.set_visible(settings.close_to_tray);
        }
    }
    Ok(settings)
}

#[tauri::command]
fn set_ui_lang(app: AppHandle, lang: String) {
    i18n::set(i18n::Lang::from_code(&lang).unwrap_or(i18n::Lang::En));
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("main"), tray_menu(&app)) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn apply_autostart(app: &AppHandle, on: bool) {
    use tauri_plugin_autostart::ManagerExt;
    let launcher = app.autolaunch();
    if launcher.is_enabled().unwrap_or(false) != on {
        let _ = if on { launcher.enable() } else { launcher.disable() };
    }
}

// ------------------------------------------------------------------ roots

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RootEntry {
    path: String,
    name: String,
    exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RootsState {
    roots: Vec<RootEntry>,
    last_root: Option<String>,
}

fn roots_state(store: &ConfigStore) -> RootsState {
    RootsState {
        roots: store
            .data
            .roots
            .iter()
            .map(|r| {
                let p = Path::new(r);
                RootEntry {
                    path: r.clone(),
                    name: p
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_else(|| r.clone()),
                    exists: p.is_dir(),
                }
            })
            .collect(),
        last_root: store.data.last_root.clone(),
    }
}

#[tauri::command]
fn get_roots(store: State<Store>) -> RootsState {
    roots_state(&store.lock().unwrap())
}

#[tauri::command]
async fn pick_root(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = blocking(move || {
        Ok(app
            .dialog()
            .file()
            .set_title(i18n::pick_root_title())
            .blocking_pick_folder())
    })
    .await?;
    Ok(picked.and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().to_string()))
}

/// Adds the folder (once, compared case-insensitively). `lastRoot` in the
/// result is the stored spelling, which the UI should select.
#[tauri::command]
fn add_root(path: String, store: State<Store>) -> Result<RootsState, String> {
    existing_dir(&path)?;
    let mut s = store.lock().unwrap();
    let existing = s
        .data
        .roots
        .iter()
        .find(|r| git::same_path(Path::new(r), Path::new(&path)))
        .cloned();
    let canonical = match existing {
        Some(r) => r,
        None => {
            s.data.roots.push(path.clone());
            path
        }
    };
    s.data.last_root = Some(canonical);
    save(&s)?;
    Ok(roots_state(&s))
}

#[tauri::command]
fn remove_root(path: String, store: State<Store>) -> Result<RootsState, String> {
    let mut s = store.lock().unwrap();
    let same = |r: &str| git::same_path(Path::new(r), Path::new(&path));
    s.data.roots.retain(|r| !same(r.as_str()));
    if s.data.last_root.as_deref().is_some_and(|l| same(l)) {
        s.data.last_root = s.data.roots.first().cloned();
    }
    save(&s)?;
    Ok(roots_state(&s))
}

#[tauri::command]
fn set_last_root(path: String, store: State<Store>) {
    let mut s = store.lock().unwrap();
    if s.data.last_root.as_deref() != Some(path.as_str()) {
        s.data.last_root = Some(path);
        let _ = s.save();
    }
}

// ------------------------------------------------------------------ marks

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Marks {
    pinned: Vec<String>,
    hidden: Vec<String>,
}

fn marks(s: &ConfigStore) -> Marks {
    Marks {
        pinned: s.data.pinned.clone(),
        hidden: s.data.hidden.clone(),
    }
}

#[tauri::command]
fn get_marks(store: State<Store>) -> Marks {
    marks(&store.lock().unwrap())
}

/// Pin/unpin a repo, or hide/unhide a folder from scans.
#[tauri::command]
fn set_mark(path: String, kind: String, on: bool, store: State<Store>) -> Result<Marks, String> {
    let mut s = store.lock().unwrap();
    let list = match kind.as_str() {
        "pinned" => &mut s.data.pinned,
        "hidden" => &mut s.data.hidden,
        _ => return Err(format!("unknown mark: {kind}")),
    };
    list.retain(|x| !git::same_path(Path::new(x), Path::new(&path)));
    if on {
        list.push(path);
    }
    save(&s)?;
    Ok(marks(&s))
}

// ------------------------------------------------------------------ repos

fn grouped_pull(mut r: git::PullResult, roots: &[String]) -> git::PullResult {
    r.repo = git::with_group(r.repo, roots);
    r
}

#[tauri::command]
async fn scan_root(
    path: String,
    store: State<'_, Store>,
) -> Result<Vec<git::RepoInfo>, String> {
    let (depth, hidden) = {
        let s = store.lock().unwrap();
        (s.data.settings.scan_depth, s.data.hidden.clone())
    };
    blocking(move || {
        let root = existing_dir(&path)?;
        let found = git::scan(&root, depth, &hidden)?;
        Ok(git::infos_parallel(&root, &found))
    })
    .await
}

#[tauri::command]
async fn repo_status(
    path: String,
    is_root: bool,
    store: State<'_, Store>,
) -> Result<git::RepoInfo, String> {
    let roots = roots(&store);
    blocking(move || {
        let info = git::repo_info(&existing_dir(&path)?, is_root);
        Ok(git::with_group(info, &roots))
    })
    .await
}

#[tauri::command]
async fn repo_detail(path: String) -> Result<git::Detail, String> {
    blocking(move || Ok(git::detail(&existing_dir(&path)?))).await
}

#[tauri::command]
async fn read_readme(path: String) -> Result<Option<String>, String> {
    blocking(move || Ok(git::readme(&existing_dir(&path)?))).await
}

#[tauri::command]
async fn pull(
    path: String,
    is_root: bool,
    store: State<'_, Store>,
    locks: State<'_, Locks>,
) -> Result<git::PullResult, String> {
    let roots = roots(&store);
    let lock = locks.get(&path);
    blocking(move || {
        let dir = existing_dir(&path)?;
        let _held = hold(&lock);
        Ok(grouped_pull(git::pull(&dir, is_root), &roots))
    })
    .await
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PullAllSummary {
    updated: u32,
    uptodate: u32,
    failed: u32,
}

/// Pull every repo in `repos` (`pullParallel` at once). Emits `pull-progress`
/// with a `PullResult` as each one finishes.
#[tauri::command]
async fn pull_all(
    app: AppHandle,
    repos: Vec<(String, bool)>,
    store: State<'_, Store>,
    locks: State<'_, Locks>,
) -> Result<PullAllSummary, String> {
    let parallel = settings(&store).pull_parallel as usize;
    let roots = roots(&store);
    let locks = locks.inner().clone();
    blocking(move || {
        let results = git::run_bounded(&repos, parallel, |(p, is_root)| {
            let lock = locks.get(p);
            let _held = hold(&lock);
            let r = grouped_pull(git::pull(Path::new(p), *is_root), &roots);
            let _ = app.emit("pull-progress", &r);
            r
        });
        let mut s = PullAllSummary {
            updated: 0,
            uptodate: 0,
            failed: 0,
        };
        for r in &results {
            match r.status.as_str() {
                "updated" => s.updated += 1,
                "uptodate" => s.uptodate += 1,
                _ => s.failed += 1,
            }
        }
        Ok(s)
    })
    .await
}

#[tauri::command]
async fn fetch(
    path: String,
    is_root: bool,
    store: State<'_, Store>,
    locks: State<'_, Locks>,
) -> Result<git::RepoInfo, String> {
    let roots = roots(&store);
    let lock = locks.get(&path);
    blocking(move || {
        let dir = existing_dir(&path)?;
        let _held = hold(&lock);
        let info = git::fetch(&dir, is_root)?;
        Ok(git::with_group(info, &roots))
    })
    .await
}

#[tauri::command]
async fn list_branches(path: String) -> Result<git::Branches, String> {
    blocking(move || git::branches(&existing_dir(&path)?)).await
}

#[tauri::command]
async fn checkout(
    path: String,
    branch: String,
    is_root: bool,
    store: State<'_, Store>,
    locks: State<'_, Locks>,
) -> Result<git::RepoInfo, String> {
    let roots = roots(&store);
    let lock = locks.get(&path);
    blocking(move || {
        let dir = existing_dir(&path)?;
        let _held = hold(&lock);
        let info = git::checkout(&dir, &branch, is_root)?;
        Ok(git::with_group(info, &roots))
    })
    .await
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CloneProgress {
    id: String,
    phase: String,
    percent: Option<u32>,
}

/// Parse lines like "Receiving objects:  45% (123/456), 1.2 MiB | 3 MiB/s".
fn parse_progress(line: &str) -> Option<(String, Option<u32>)> {
    let line = line.trim().trim_start_matches("remote:").trim();
    let (phase, rest) = line.split_once(':')?;
    let pct = rest
        .trim()
        .split('%')
        .next()
        .and_then(|n| n.trim().parse::<u32>().ok());
    Some((phase.trim().to_string(), pct))
}

fn clone_error_text(stderr: &str) -> String {
    let lines: Vec<&str> = stderr
        .split(['\r', '\n'])
        .map(str::trim)
        .filter(|l| l.starts_with("fatal") || l.starts_with("error"))
        .collect();
    let msg = if lines.is_empty() { stderr.trim().to_string() } else { lines.join("\n") };
    if msg.is_empty() {
        i18n::clone_failed().into()
    } else {
        git::friendly_net_error(&msg)
    }
}

/// Remove a clone target this app created; retried because Windows keeps
/// files locked for a moment after the killed processes exit.
fn remove_partial(target: &Path) {
    for _ in 0..10 {
        if !target.exists() || std::fs::remove_dir_all(target).is_ok() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(300));
    }
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn clone_repo(
    app: AppHandle,
    root: String,
    url: String,
    id: String,
    name: Option<String>,
    branch: Option<String>,
    shallow: Option<bool>,
) -> Result<git::RepoInfo, String> {
    blocking(move || {
        let root = existing_dir(&root)?;
        let url = url.trim().to_string();
        if url.is_empty() || url.starts_with('-') {
            return Err(i18n::invalid_git_url().into());
        }
        let name = match name.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()) {
            Some(n) if git::valid_dir_name(&n) => n,
            Some(_) => return Err(i18n::invalid_folder_name().into()),
            None => git::clone_dir_name(&url).ok_or(i18n::no_folder_name())?,
        };
        let branch = branch.map(|b| b.trim().to_string()).filter(|b| !b.is_empty());
        if branch.as_deref().is_some_and(|b| b.starts_with('-')) {
            return Err(i18n::invalid_branch().into());
        }
        let target = root.join(&name);
        if target.exists() {
            return Err(i18n::folder_exists(&name));
        }

        let cancel = Arc::new(AtomicBool::new(false));
        let clones = app.state::<Clones>();
        clones.0.lock().unwrap().insert(
            id.clone(),
            CloneJob {
                cancel: cancel.clone(),
                target: target.clone(),
            },
        );

        let mut c = git::git_cmd(&root);
        c.args(["clone", "--progress"]);
        if shallow.unwrap_or(false) {
            c.args(["--depth", "1"]);
        }
        if let Some(b) = &branch {
            c.args(["--branch", b]);
        }
        c.args(["--", &url, &name]);

        let mut last_emit = (String::new(), None);
        let res = runner::run(c, git::NETWORK_IDLE, Some(&cancel), |line| {
            if let Some((phase, percent)) = parse_progress(line) {
                if (phase.clone(), percent) != last_emit {
                    last_emit = (phase.clone(), percent);
                    let _ = app.emit("clone-progress", CloneProgress { id: id.clone(), phase, percent });
                }
            }
        });
        clones.0.lock().unwrap().remove(&id);
        let failed: String = match res {
            Ok(o) if o.success => return Ok(git::repo_info(&target, false)),
            Ok(o) => clone_error_text(&o.stderr),
            Err(f) => git::failure_text(f),
        };
        remove_partial(&target);
        Err(failed)
    })
    .await
}

#[tauri::command]
fn cancel_clone(id: String, clones: State<Clones>) {
    if let Some(job) = clones.0.lock().unwrap().get(&id) {
        job.cancel.store(true, Ordering::Relaxed);
    }
}

// ------------------------------------------------------------------ shell

fn spawn_detached(mut c: Command) -> Result<(), String> {
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let p = existing_dir(&path)?;
    #[cfg(windows)]
    {
        // explorer splits an unquoted argument at commas
        let mut c = Command::new("explorer");
        c.raw_arg(quoted_dir(&p));
        spawn_detached(c)
    }
    #[cfg(not(windows))]
    {
        let mut c = Command::new("xdg-open");
        c.arg(&p);
        spawn_detached(c)
    }
}

#[cfg(windows)]
fn new_console(exe: &str, args: &[&str], dir: &Path) -> Result<(), String> {
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    let mut c = Command::new(exe);
    c.args(args)
        .current_dir(dir)
        .creation_flags(CREATE_NEW_CONSOLE);
    c.spawn()
        .map(|_| ())
        .map_err(|e| i18n::terminal_failed(exe, &e.to_string()))
}

#[tauri::command]
fn open_terminal(path: String, store: State<Store>) -> Result<(), String> {
    let p = existing_dir(&path)?;
    let terminal = settings(&store).terminal;
    #[cfg(windows)]
    {
        let wt = || {
            // Windows Terminal reads a bare ";" as a command separator
            let dir = p.display().to_string().replace(';', "\\;");
            let mut c = Command::new("wt");
            c.arg("-d").arg(dir);
            spawn_detached(c).map_err(|e| i18n::terminal_failed("Windows Terminal", &e))
        };
        match terminal.as_str() {
            "wt" => wt(),
            "pwsh" | "powershell" => new_console(terminal.as_str(), &["-NoExit"], &p),
            "cmd" => new_console("cmd", &[], &p),
            _ => wt().or_else(|_| new_console("cmd", &[], &p)),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = terminal;
        let mut c = Command::new("x-terminal-emulator");
        c.current_dir(&p);
        spawn_detached(c)
    }
}

/// Split an editor setting into program and arguments:
/// `code`, `subl -n`, `"C:\Program Files\X\x.exe" --flag`, or a bare path with spaces.
fn split_editor(setting: &str) -> (String, String) {
    let s = setting.trim();
    if Path::new(s.trim_matches('"')).is_file() {
        return (s.trim_matches('"').to_string(), String::new());
    }
    if let Some(rest) = s.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            return (rest[..end].to_string(), rest[end + 1..].trim().to_string());
        }
    }
    match s.split_once(char::is_whitespace) {
        Some((exe, args)) => (exe.to_string(), args.trim().to_string()),
        None => (s.to_string(), String::new()),
    }
}

#[cfg(windows)]
fn which(exe: &str) -> Option<PathBuf> {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    if Path::new(exe).is_file() {
        return Some(PathBuf::from(exe));
    }
    let out = Command::new("where")
        .arg(exe)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(PathBuf::from)
}

#[cfg(windows)]
fn launch_editor(setting: &str, p: &Path) -> Result<(), String> {
    use std::time::{Duration, Instant};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let (exe, args) = split_editor(setting);
    let fail = || i18n::editor_failed(&exe);
    let resolved = which(&exe);
    // A real .exe starts directly: no cmd, so no quoting or % expansion issues.
    if let Some(path) = resolved.filter(|r| r.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"))) {
        let mut c = Command::new(path);
        if !args.is_empty() {
            c.raw_arg(&args);
        }
        c.raw_arg(quoted_dir(p));
        return spawn_detached(c).map_err(|_| fail());
    }
    // .cmd/.bat shims (code.cmd, cursor.cmd) need cmd. cmd /C strips one
    // outer pair of quotes, so the whole line gets an extra pair.
    let args = if args.is_empty() { String::new() } else { format!(" {args}") };
    let mut c = Command::new("cmd");
    c.arg("/C")
        .raw_arg(format!("\"\"{exe}\"{args} {}\"", quoted_dir(p)))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW);
    let mut child = c.spawn().map_err(|_| fail())?;
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(10) {
        match child.try_wait() {
            Ok(Some(st)) if st.success() => return Ok(()),
            Ok(Some(_)) | Err(_) => return Err(fail()),
            Ok(None) => std::thread::sleep(Duration::from_millis(100)),
        }
    }
    Ok(())
}

#[cfg(not(windows))]
fn launch_editor(setting: &str, p: &Path) -> Result<(), String> {
    let (exe, args) = split_editor(setting);
    let mut c = Command::new(&exe);
    c.args(args.split_whitespace()).arg(p);
    spawn_detached(c).map_err(|_| i18n::editor_failed(&exe))
}

#[tauri::command]
async fn open_editor(path: String, store: State<'_, Store>) -> Result<(), String> {
    let editor = settings(&store).editor;
    blocking(move || {
        let p = existing_dir(&path)?;
        let editor = editor.trim();
        launch_editor(if editor.is_empty() { "code" } else { editor }, &p)
    })
    .await
}

fn open_url(url: &str) -> Result<(), String> {
    #[cfg(windows)]
    let mut c = Command::new("explorer");
    #[cfg(not(windows))]
    let mut c = Command::new("xdg-open");
    c.arg(url);
    spawn_detached(c)
}

#[tauri::command]
fn open_remote(remote: String) -> Result<(), String> {
    open_url(&git::web_url(&remote).ok_or(i18n::remote_not_openable())?)
}

/// `page` is "pulls" or "issues" (GitHub and GitLab only).
#[tauri::command]
fn open_remote_page(remote: String, page: String) -> Result<(), String> {
    let base = git::web_url(&remote).ok_or(i18n::remote_not_openable())?;
    open_url(&git::forge_page(&base, &page).ok_or(i18n::page_not_available())?)
}

// ------------------------------------------------------------ desktop bits

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// The clipboard text, only when it looks like a git URL and the user allows
/// the suggestion. Anything else is never returned to the page.
#[tauri::command]
fn clipboard_git_url(app: AppHandle, store: State<Store>) -> Option<String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    if !settings(&store).clipboard_suggest {
        return None;
    }
    let text = app.clipboard().read_text().ok()?;
    let text = text.trim();
    git::looks_like_git_url(text).then(|| text.to_string())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let show = MenuItem::with_id(app, "show", i18n::tray_show(), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", i18n::tray_quit(), true, None::<&str>)?;
    Menu::with_items(app, &[&show, &quit])
}

fn build_tray(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let mut b = TrayIconBuilder::with_id("main")
        .tooltip("Repo Manager")
        .menu(&tray_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().0.as_str() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        b = b.icon(icon.clone());
    }
    let tray = b.build(app)?;
    tray.set_visible(visible)
}

// ----------------------------------------------------------------- update

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
    date: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    downloaded: u64,
    total: Option<u64>,
}

#[tauri::command]
async fn check_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<Option<UpdateInfo>, String> {
    let fail = |e: tauri_plugin_updater::Error| i18n::update_check_failed(&e.to_string());
    let update = app.updater().map_err(fail)?.check().await.map_err(fail)?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone().filter(|b| !b.trim().is_empty()),
        date: u.date.and_then(|d| d.format(&Rfc3339).ok()),
    });
    *pending.0.lock().unwrap() = update;
    Ok(info)
}

/// Installs the update the last check found, so the user gets the version
/// they were shown. `Ok(false)` means there is nothing to install any more.
#[tauri::command]
async fn install_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<bool, String> {
    use std::time::{Duration, Instant};
    let fail = |e: tauri_plugin_updater::Error| i18n::update_failed(&e.to_string());
    let found = pending.0.lock().unwrap().take();
    let update = match found {
        Some(u) => u,
        None => match app.updater().map_err(fail)?.check().await.map_err(fail)? {
            Some(u) => u,
            None => return Ok(false),
        },
    };
    let emitter = app.clone();
    let mut downloaded: u64 = 0;
    let mut last_emit: Option<Instant> = None;
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                let finished = total.is_some_and(|t| downloaded >= t);
                let due = last_emit.map_or(true, |t| t.elapsed() >= Duration::from_millis(100));
                if finished || due {
                    last_emit = Some(Instant::now());
                    let progress = UpdateProgress { downloaded, total };
                    let _ = emitter.emit("update-progress", progress);
                }
            },
            || {},
        )
        .await
        .map_err(fail)?;
    app.restart()
}

// ------------------------------------------------------------------ main

/// Stop running git processes and delete clones that never finished.
fn shutdown(app: &AppHandle) {
    let targets: Vec<PathBuf> = app
        .state::<Clones>()
        .0
        .lock()
        .map(|mut m| {
            m.drain()
                .map(|(_, job)| {
                    job.cancel.store(true, Ordering::Relaxed);
                    job.target
                })
                .collect()
        })
        .unwrap_or_default();
    runner::kill_all();
    for t in targets {
        remove_partial(&t);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use tauri_plugin_window_state::StateFlags;
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| show_main(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        // Visibility stays ours: the window is shown once the page is ready.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .manage(Locks::default())
        .manage(Clones::default())
        .manage(PendingUpdate::default())
        .setup(|app| {
            let dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("repo-manager"));
            let store = ConfigStore::load(dir);
            if let Some(lang) = i18n::Lang::from_code(&store.data.settings.language) {
                i18n::set(lang);
            }
            let s = store.data.settings.clone();
            app.manage::<Store>(Mutex::new(store));
            apply_autostart(app.handle(), s.start_with_windows);
            if let Err(e) = build_tray(app.handle(), s.close_to_tray) {
                eprintln!("tray: {e}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let to_tray = window
                    .app_handle()
                    .state::<Store>()
                    .lock()
                    .map(|s| s.data.settings.close_to_tray)
                    .unwrap_or(false);
                if to_tray && window.app_handle().tray_by_id("main").is_some() {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            take_config_warning,
            get_settings,
            set_settings,
            set_ui_lang,
            get_roots,
            pick_root,
            add_root,
            remove_root,
            set_last_root,
            get_marks,
            set_mark,
            scan_root,
            repo_status,
            repo_detail,
            read_readme,
            pull,
            pull_all,
            fetch,
            list_branches,
            checkout,
            clone_repo,
            cancel_clone,
            open_folder,
            open_terminal,
            open_editor,
            open_remote,
            open_remote_page,
            notify,
            clipboard_git_url,
            check_update,
            install_update,
        ])
        .build(tauri::generate_context!())
        .expect("Repo Manager failed to start");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            shutdown(app);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn editor_setting_split() {
        assert_eq!(split_editor("code"), ("code".into(), "".into()));
        assert_eq!(split_editor("subl -n"), ("subl".into(), "-n".into()));
        assert_eq!(
            split_editor("\"C:\\Program Files\\X\\x.exe\" --flag"),
            ("C:\\Program Files\\X\\x.exe".into(), "--flag".into())
        );
    }

    #[test]
    fn progress_lines() {
        assert_eq!(
            parse_progress("remote: Receiving objects:  45% (1/2)"),
            Some(("Receiving objects".into(), Some(45)))
        );
        assert_eq!(parse_progress("Cloning into 'x'..."), None);
    }

    #[test]
    fn repo_locks_share_one_mutex_per_path() {
        let l = Locks::default();
        assert!(Arc::ptr_eq(&l.get("C:\\A\\b"), &l.get("c:/a/B/")));
        assert!(!Arc::ptr_eq(&l.get("C:\\A\\b"), &l.get("C:\\A\\c")));
    }
}
