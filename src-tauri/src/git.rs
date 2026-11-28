//! Thin wrapper around the `git` command line.
//! Kept free of Tauri types so it can be unit-tested on its own.

use crate::i18n;
use crate::runner::{self, Failure};
use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Network commands run with --progress, so silence this long means a stall.
pub const NETWORK_IDLE: Duration = Duration::from_secs(90);
const LOCAL_IDLE: Duration = Duration::from_secs(120);

/// `ssh -o BatchMode=yes` unless the user picked their own ssh (GIT_SSH,
/// GIT_SSH_COMMAND or core.sshCommand), so a host-key or passphrase prompt
/// fails at once instead of waiting in a console nobody can see.
fn batch_ssh() -> Option<&'static str> {
    static USE: OnceLock<bool> = OnceLock::new();
    let use_it = *USE.get_or_init(|| {
        if std::env::var_os("GIT_SSH").is_some() || std::env::var_os("GIT_SSH_COMMAND").is_some() {
            return false;
        }
        let mut c = Command::new("git");
        // Run outside any repo so only the global/system config is read.
        c.current_dir(std::env::temp_dir())
            .args(["config", "--get", "core.sshCommand"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        c.creation_flags(CREATE_NO_WINDOW);
        !matches!(c.output(), Ok(o) if o.status.success() && !o.stdout.is_empty())
    });
    use_it.then_some("ssh -o BatchMode=yes -o ConnectTimeout=20")
}

/// Build a `git` command that never opens a console window and never blocks on a
/// terminal prompt. core.fsmonitor is off because git would run whatever command
/// a repo's own config names there, on every automatic `git status`.
pub fn git_cmd(dir: &Path) -> Command {
    let mut c = Command::new("git");
    c.current_dir(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .args([
            "-c",
            "core.fsmonitor=false",
            "-c",
            "http.lowSpeedLimit=1000",
            "-c",
            "http.lowSpeedTime=60",
        ])
        .stdin(Stdio::null());
    if let Some(ssh) = batch_ssh() {
        c.env("GIT_SSH_COMMAND", ssh);
    }
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c
}

pub fn failure_text(f: Failure) -> String {
    match f {
        Failure::Spawn(e) => i18n::git_failed(&e),
        Failure::TimedOut => i18n::timed_out().into(),
        Failure::Cancelled => i18n::cancelled().into(),
    }
}

/// Run git and return trimmed stdout, or a readable error.
pub fn git(dir: &Path, args: &[&str]) -> Result<String, String> {
    git_with(dir, args, LOCAL_IDLE)
}

fn git_with(dir: &Path, args: &[&str], idle: Duration) -> Result<String, String> {
    let mut c = git_cmd(dir);
    c.args(args);
    match runner::run(c, idle, None, |_| {}) {
        Ok(o) if o.success => Ok(o.stdout.trim_end().to_string()),
        Ok(o) => {
            let err = o.stderr.trim();
            let err = if err.is_empty() { o.stdout.trim() } else { err };
            Err(clean_error(err))
        }
        Err(f) => Err(failure_text(f)),
    }
}

fn is_progress(l: &str) -> bool {
    l.contains('%') && (l.contains("objects") || l.contains("deltas") || l.contains("files"))
}

fn clean_error(s: &str) -> String {
    let lines: Vec<&str> = s
        .split(['\r', '\n'])
        .map(|l| l.trim())
        .filter(|l| !l.is_empty() && !l.starts_with("hint:") && !is_progress(l))
        .collect();
    let joined = lines.join("\n");
    if joined.is_empty() {
        i18n::unknown_git_error().into()
    } else {
        joined
    }
}

pub fn is_repo(dir: &Path) -> bool {
    dir.join(".git").exists()
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct LastCommit {
    pub hash: String,
    pub subject: String,
    pub author: String,
    /// unix seconds
    pub time: i64,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub name: String,
    pub group: Option<String>,
    pub path: String,
    pub is_root: bool,
    pub branch: String,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changes: u32,
    pub detached: bool,
    pub description: String,
    pub has_readme: bool,
    pub last_commit: Option<LastCommit>,
    pub remote_url: Option<String>,
    /// "github" | "gitlab" when the remote is one of those hosts
    pub forge: Option<String>,
    pub error: Option<String>,
}

#[derive(Default, Debug, PartialEq)]
pub struct StatusHeader {
    pub branch: String,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub detached: bool,
}

/// Parse the first line of `git status --porcelain=v1 -b`.
pub fn parse_status_header(line: &str) -> StatusHeader {
    let mut h = StatusHeader::default();
    let l = line.trim_start_matches("## ").trim();
    if let Some(rest) = l.strip_prefix("No commits yet on ") {
        h.branch = rest.to_string();
        return h;
    }
    if l.starts_with("HEAD (no branch)") {
        h.branch = "HEAD".into();
        h.detached = true;
        return h;
    }
    let (names, track) = match l.find(" [") {
        Some(i) => (&l[..i], Some(&l[i + 2..l.len().saturating_sub(1)])),
        None => (l, None),
    };
    match names.split_once("...") {
        Some((b, u)) => {
            h.branch = b.to_string();
            h.upstream = Some(u.to_string());
        }
        None => h.branch = names.to_string(),
    }
    if let Some(t) = track {
        for part in t.split(", ") {
            if let Some(n) = part.strip_prefix("ahead ") {
                h.ahead = n.parse().unwrap_or(0);
            } else if let Some(n) = part.strip_prefix("behind ") {
                h.behind = n.parse().unwrap_or(0);
            }
        }
    }
    h
}

const COMMIT_FORMAT: &str = "--format=%h%x1f%s%x1f%an%x1f%ct";

fn parse_commit(line: &str) -> Option<LastCommit> {
    let p: Vec<&str> = line.split('\u{1f}').collect();
    (p.len() == 4).then(|| LastCommit {
        hash: p[0].into(),
        subject: p[1].into(),
        author: p[2].into(),
        time: p[3].trim().parse().unwrap_or(0),
    })
}

pub fn repo_info(dir: &Path, is_root: bool) -> RepoInfo {
    let name = dir
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| dir.to_string_lossy().to_string());
    let mut info = RepoInfo {
        name,
        path: dir.to_string_lossy().to_string(),
        is_root,
        ..Default::default()
    };

    match git(dir, &["status", "--porcelain=v1", "-b", "--untracked-files=normal"]) {
        Ok(out) => {
            let mut lines = out.lines();
            if let Some(first) = lines.next() {
                let h = parse_status_header(first);
                info.branch = h.branch;
                info.upstream = h.upstream;
                info.ahead = h.ahead;
                info.behind = h.behind;
                info.detached = h.detached;
            }
            info.changes = lines.filter(|l| !l.trim().is_empty()).count() as u32;
        }
        Err(e) => info.error = Some(e),
    }

    if let Ok(out) = git(dir, &["log", "-1", COMMIT_FORMAT]) {
        info.last_commit = parse_commit(&out);
    }

    info.remote_url = remote_url(dir, info.upstream.as_deref());
    info.forge = info.remote_url.as_deref().and_then(web_url).and_then(|u| forge_of(&u));

    let (desc, has_readme) = description(dir);
    info.description = desc;
    info.has_readme = has_readme;
    info
}

fn remotes(dir: &Path) -> Vec<String> {
    git(dir, &["remote"])
        .unwrap_or_default()
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// The remote a ref like "upstream/feature/x" belongs to (longest match).
fn remote_of<'a>(remotes: &'a [String], refname: &str) -> Option<&'a String> {
    remotes
        .iter()
        .filter(|r| refname.len() > r.len() + 1 && refname.starts_with(r.as_str()) && refname.as_bytes()[r.len()] == b'/')
        .max_by_key(|r| r.len())
}

/// origin if it exists, else the remote the branch tracks, else the first one.
fn remote_url(dir: &Path, upstream: Option<&str>) -> Option<String> {
    let list = remotes(dir);
    let pick = if list.iter().any(|r| r == "origin") {
        "origin".to_string()
    } else {
        upstream
            .and_then(|u| remote_of(&list, u))
            .or(list.first())?
            .clone()
    };
    git(dir, &["remote", "get-url", &pick])
        .ok()
        .filter(|s| !s.is_empty())
        .map(|u| strip_credentials(&u))
}

pub struct Found {
    pub path: PathBuf,
    pub group: Option<String>,
}

impl Found {
    pub fn display_name(&self) -> String {
        let n = file_name(&self.path);
        match &self.group {
            Some(g) => format!("{g}/{n}"),
            None => n,
        }
    }
}

fn file_name(p: &Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn descendable(p: &Path) -> bool {
    let n = file_name(p);
    !n.starts_with('.') && !n.eq_ignore_ascii_case("node_modules")
}

fn subdirs(dir: &Path) -> std::io::Result<Vec<PathBuf>> {
    Ok(fs::read_dir(dir)?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect())
}

/// Repositories directly under `root`; with `depth` 2 also those one level
/// inside sub-folders that are not repos themselves (grouped by that folder).
/// Folders in `hidden` (and everything under them) are skipped.
pub fn scan(root: &Path, depth: u32, hidden: &[String]) -> Result<Vec<Found>, String> {
    let dirs = subdirs(root).map_err(|e| i18n::folder_unreadable(&e.to_string()))?;
    let is_hidden = |p: &Path| hidden.iter().any(|h| same_path(Path::new(h), p));
    let mut found = Vec::new();
    for d in dirs {
        if is_hidden(&d) {
            continue;
        }
        if is_repo(&d) {
            found.push(Found {
                path: d,
                group: None,
            });
        } else if depth >= 2 && descendable(&d) {
            let group = file_name(&d);
            for sub in subdirs(&d).unwrap_or_default() {
                if is_repo(&sub) && !is_hidden(&sub) {
                    found.push(Found {
                        path: sub,
                        group: Some(group.clone()),
                    });
                }
            }
        }
    }
    found.sort_by_key(|f| f.display_name().to_lowercase());
    Ok(found)
}

fn set_group(info: &mut RepoInfo, group: Option<String>) {
    if let Some(g) = &group {
        info.name = format!("{g}/{}", info.name);
    }
    info.group = group;
}

/// Windows path equality: case-insensitive, either slash, no trailing slash.
pub fn same_path(a: &Path, b: &Path) -> bool {
    path_key(&a.to_string_lossy()) == path_key(&b.to_string_lossy())
}

pub fn path_key(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

/// The group a depth-2 scan would give `dir`, so single-repo refreshes keep
/// the same name as the list.
pub fn group_for(dir: &Path, roots: &[String]) -> Option<String> {
    let parent = dir.parent()?;
    let grand = parent.parent()?;
    let is_root = |p: &Path| roots.iter().any(|r| same_path(Path::new(r), p));
    if is_root(parent) || !is_root(grand) || is_repo(parent) || !descendable(parent) {
        return None;
    }
    Some(file_name(parent))
}

pub fn with_group(mut info: RepoInfo, roots: &[String]) -> RepoInfo {
    if !info.is_root {
        let g = group_for(Path::new(&info.path), roots);
        set_group(&mut info, g);
    }
    info
}

pub fn infos_parallel(root: &Path, found: &[Found]) -> Vec<RepoInfo> {
    let mut jobs: Vec<(PathBuf, bool, Option<String>)> = Vec::new();
    if is_repo(root) {
        jobs.push((root.to_path_buf(), true, None));
    }
    jobs.extend(found.iter().map(|f| (f.path.clone(), false, f.group.clone())));
    run_bounded(&jobs, 8, |(p, r, g)| {
        let mut info = repo_info(p, *r);
        set_group(&mut info, g.clone());
        info
    })
}

/// Map over `items` using at most `max` worker threads, preserving order.
pub fn run_bounded<T: Sync, R: Send, F: Fn(&T) -> R + Sync>(
    items: &[T],
    max: usize,
    f: F,
) -> Vec<R> {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;
    let next = AtomicUsize::new(0);
    let results: Mutex<Vec<Option<R>>> = Mutex::new((0..items.len()).map(|_| None).collect());
    let workers = max.max(1).min(items.len().max(1));
    std::thread::scope(|s| {
        for _ in 0..workers {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::SeqCst);
                if i >= items.len() {
                    break;
                }
                let r = f(&items[i]);
                results.lock().unwrap()[i] = Some(r);
            });
        }
    });
    results.into_inner().unwrap().into_iter().flatten().collect()
}

// ---------------------------------------------------------------- README

fn find_readme(dir: &Path) -> Option<PathBuf> {
    let rd = fs::read_dir(dir).ok()?;
    let mut found: Vec<PathBuf> = rd
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.file_name()
                    .map(|n| n.to_string_lossy().to_lowercase().starts_with("readme"))
                    .unwrap_or(false)
        })
        .collect();
    found.sort_by_key(|p| {
        let n = p.file_name().unwrap().to_string_lossy().to_lowercase();
        match n.as_str() {
            "readme.md" => 0,
            "readme" => 1,
            "readme.txt" => 2,
            _ => 3,
        }
    });
    found.into_iter().next()
}

fn read_limited(p: &Path, max: usize) -> Option<String> {
    let mut f = fs::File::open(p).ok()?;
    let mut buf = Vec::with_capacity(max.min(64 * 1024));
    f.by_ref().take(max as u64).read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).replace("\r\n", "\n"))
}

pub fn readme(dir: &Path) -> Option<String> {
    find_readme(dir).and_then(|p| read_limited(&p, 48 * 1024))
}

/// Strip common inline markdown so a sentence reads cleanly.
pub fn strip_inline_md(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        // [text](url) / ![alt](url)
        if c == '!' && chars.get(i + 1) == Some(&'[') {
            i += 1;
            continue;
        }
        if c == '[' {
            if let Some(close) = chars[i..].iter().position(|&x| x == ']') {
                let close = i + close;
                if chars.get(close + 1) == Some(&'(') {
                    if let Some(pc) = chars[close..].iter().position(|&x| x == ')') {
                        out.extend(&chars[i + 1..close]);
                        i = close + pc + 1;
                        continue;
                    }
                }
            }
        }
        if c == '*' || c == '`' || (c == '_' && (i == 0 || chars.get(i + 1) == Some(&'_'))) {
            i += 1;
            continue;
        }
        out.push(c);
        i += 1;
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A setext heading underline ("Title" followed by "=====" or "-----").
fn is_setext(l: &str) -> bool {
    l.len() >= 2 && (l.chars().all(|c| c == '=') || l.chars().all(|c| c == '-'))
}

/// The README's introduction: every paragraph before the first section
/// heading / code block that follows real text (capped at ~1500 chars).
pub fn summarize_readme(text: &str) -> String {
    let mut paras: Vec<String> = Vec::new();
    let mut cur: Vec<String> = Vec::new();
    let mut in_code = false;
    let mut in_html_comment = false;
    let mut in_tag = false;
    let flush = |cur: &mut Vec<String>, paras: &mut Vec<String>| {
        if !cur.is_empty() {
            paras.push(cur.join(" "));
            cur.clear();
        }
    };
    let mut lines = text.lines().peekable();
    if lines.peek().map(|l| l.trim()) == Some("---") {
        lines.next();
        for l in lines.by_ref() {
            if matches!(l.trim(), "---" | "...") {
                break;
            }
        }
    }
    for raw in lines {
        let l = raw.trim();
        if l.starts_with("```") || l.starts_with("~~~") {
            if !paras.is_empty() || !cur.is_empty() {
                break;
            }
            in_code = !in_code;
            continue;
        }
        if in_code {
            continue;
        }
        if in_html_comment {
            if l.contains("-->") {
                in_html_comment = false;
            }
            continue;
        }
        if in_tag {
            if l.contains('>') {
                in_tag = false;
            }
            continue;
        }
        if l.starts_with("<!--") {
            in_html_comment = !l.contains("-->");
            continue;
        }
        if is_setext(l) && !cur.is_empty() {
            cur.clear();
            if !paras.is_empty() {
                break;
            }
            continue;
        }
        if l.starts_with('#') || l.starts_with("---") || l.starts_with("===") || l.starts_with("***") {
            if !paras.is_empty() || !cur.is_empty() {
                break;
            }
            continue;
        }
        if l.starts_with('<') {
            // a tag split over several lines: skip its attribute lines too
            in_tag = !l.contains('>');
            flush(&mut cur, &mut paras);
            continue;
        }
        let skip = l.starts_with("[!")
            || l.starts_with("![")
            || l.starts_with('|')
            || (l.starts_with('[') && l.contains("]: "));
        if l.is_empty() || skip {
            flush(&mut cur, &mut paras);
            continue;
        }
        let is_item = l.starts_with("- ") || l.starts_with("* ") || l.starts_with("+ ");
        let body = l.trim_start_matches('>').trim_start_matches(['-', '*', '+']).trim();
        let s = strip_inline_md(body);
        if s.is_empty() {
            continue;
        }
        if is_item {
            flush(&mut cur, &mut paras);
            paras.push(format!("• {s}"));
        } else {
            cur.push(s);
        }
    }
    flush(&mut cur, &mut paras);
    // list items stay on their own lines, paragraphs get a blank line between
    let mut out = String::new();
    for (i, p) in paras.iter().enumerate() {
        if i > 0 {
            let both_items = p.starts_with("• ") && paras[i - 1].starts_with("• ");
            out.push_str(if both_items { "\n" } else { "\n\n" });
        }
        out.push_str(p);
    }
    if out.chars().count() > 1500 {
        out = out.chars().take(1497).collect::<String>() + "…";
    }
    out
}

/// (description, has_readme)
pub fn description(dir: &Path) -> (String, bool) {
    if let Some(text) = readme(dir) {
        let s = summarize_readme(&text);
        if !s.is_empty() {
            return (s, true);
        }
        let d = git_description(dir);
        return (d, true);
    }
    (git_description(dir), false)
}

fn git_description(dir: &Path) -> String {
    let p = dir.join(".git").join("description");
    match fs::read_to_string(p) {
        Ok(s) if !s.starts_with("Unnamed repository") => s.trim().to_string(),
        _ => String::new(),
    }
}

// ---------------------------------------------------------------- details

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    /// porcelain v1 code, e.g. "M", "A", "??"
    pub code: String,
    pub path: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    /// Commits a pull would bring in (newest first, at most 30).
    pub incoming: Vec<LastCommit>,
    pub files: Vec<FileChange>,
    /// Changed files beyond the ones listed.
    pub more_files: u32,
}

pub fn detail(dir: &Path) -> Detail {
    let incoming = git(dir, &["log", "-n", "30", COMMIT_FORMAT, "HEAD..@{u}"])
        .map(|o| o.lines().filter_map(parse_commit).collect())
        .unwrap_or_default();
    let status = git(dir, &["status", "--porcelain=v1", "--untracked-files=normal"]).unwrap_or_default();
    let all: Vec<FileChange> = status
        .lines()
        .filter(|l| l.len() > 3)
        .map(|l| FileChange {
            code: l[..2].trim().to_string(),
            path: l[3..].trim_matches('"').to_string(),
        })
        .collect();
    let more_files = all.len().saturating_sub(200) as u32;
    Detail {
        incoming,
        files: all.into_iter().take(200).collect(),
        more_files,
    }
}

// ---------------------------------------------------------------- actions

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PullResult {
    /// "updated" | "uptodate" | "error"
    pub status: String,
    pub commits: u32,
    pub message: String,
    pub repo: RepoInfo,
}

pub fn pull(dir: &Path, is_root: bool) -> PullResult {
    let before = git(dir, &["rev-parse", "HEAD"]).ok();
    let res = git_with(dir, &["pull", "--ff-only", "--no-rebase", "--progress"], NETWORK_IDLE);
    let after = git(dir, &["rev-parse", "HEAD"]).ok();
    let repo = repo_info(dir, is_root);
    match res {
        Err(e) => PullResult {
            status: "error".into(),
            commits: 0,
            message: friendly_net_error(&e),
            repo,
        },
        Ok(_) if before == after => PullResult {
            status: "uptodate".into(),
            commits: 0,
            message: i18n::already_up_to_date().into(),
            repo,
        },
        Ok(_) => {
            let range = match (&before, &after) {
                (Some(b), Some(a)) => Some(format!("{b}..{a}")),
                (None, Some(a)) => Some(a.clone()),
                _ => None,
            };
            let commits = range
                .and_then(|r| git(dir, &["rev-list", "--count", &r]).ok())
                .and_then(|s| s.trim().parse().ok())
                .unwrap_or(0);
            PullResult {
                status: "updated".into(),
                commits,
                message: i18n::pulled(commits),
                repo,
            }
        }
    }
}

/// Turn common pull/fetch/clone errors into a sentence a user can act on.
pub fn friendly_net_error(e: &str) -> String {
    let low = e.to_lowercase();
    if low.contains("no tracking information") || low.contains("no such ref was fetched") {
        i18n::no_upstream().into()
    } else if low.contains("not possible to fast-forward") || low.contains("diverging branches") {
        i18n::diverged().into()
    } else if low.contains("would be overwritten") || low.contains("local changes") {
        i18n::local_changes_block_pull().into()
    } else if low.contains("host key verification failed") {
        i18n::host_key_unknown().into()
    } else if low.contains("could not read from remote") || low.contains("unable to access") {
        i18n::remote_unreachable(e)
    } else if low.contains("authentication")
        || low.contains("terminal prompts disabled")
        || low.contains("permission denied (publickey")
    {
        i18n::auth_required().into()
    } else {
        e.to_string()
    }
}

pub fn fetch(dir: &Path, is_root: bool) -> Result<RepoInfo, String> {
    git_with(dir, &["fetch", "--all", "--prune", "--progress"], NETWORK_IDLE)
        .map_err(|e| friendly_net_error(&e))?;
    Ok(repo_info(dir, is_root))
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Branches {
    pub current: String,
    pub local: Vec<String>,
    pub remote: Vec<String>,
}

pub fn branches(dir: &Path) -> Result<Branches, String> {
    let current = git(dir, &["branch", "--show-current"]).unwrap_or_default();
    let mut local = Vec::new();
    let mut tracked = Vec::new();
    for l in git(dir, &["branch", "--format=%(refname:short)%09%(upstream:short)"])?.lines() {
        let (name, up) = l.split_once('\t').unwrap_or((l, ""));
        let name = name.trim();
        if name.is_empty() || name.starts_with('(') {
            continue;
        }
        local.push(name.to_string());
        if !up.trim().is_empty() {
            tracked.push(up.trim().to_string());
        }
    }
    // A remote branch is hidden only when a local branch already tracks it.
    let remote: Vec<String> = git(dir, &["branch", "-r", "--format=%(refname:short)"])
        .unwrap_or_default()
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !s.ends_with("/HEAD") && s.contains('/') && !tracked.contains(s))
        .collect();
    Ok(Branches {
        current,
        local,
        remote,
    })
}

fn ref_exists(dir: &Path, r: &str) -> bool {
    git(dir, &["rev-parse", "--verify", "--quiet", r]).is_ok()
}

pub fn checkout(dir: &Path, branch: &str, is_root: bool) -> Result<RepoInfo, String> {
    if branch.starts_with('-') {
        return Err(i18n::invalid_branch().into());
    }
    let res = if ref_exists(dir, &format!("refs/heads/{branch}")) {
        git(dir, &["switch", branch])
    } else if ref_exists(dir, &format!("refs/remotes/{branch}")) {
        // "upstream/feature" -> local "feature" tracking exactly that remote,
        // so two remotes with the same branch name don't confuse git's guess.
        let list = remotes(dir);
        let local = match remote_of(&list, branch) {
            Some(r) => &branch[r.len() + 1..],
            None => branch.split_once('/').map(|x| x.1).unwrap_or(branch),
        };
        if ref_exists(dir, &format!("refs/heads/{local}")) {
            git(dir, &["switch", local])
        } else {
            git(dir, &["switch", "-c", local, "--track", branch])
        }
    } else {
        git(dir, &["switch", branch])
    };
    res.map_err(|e| {
        if e.to_lowercase().contains("would be overwritten") {
            i18n::local_changes_block_checkout().into()
        } else {
            e
        }
    })?;
    Ok(repo_info(dir, is_root))
}

/// Folder name git would choose for a clone URL.
pub fn clone_dir_name(url: &str) -> Option<String> {
    let u = url.trim().trim_end_matches('/');
    let u = u.strip_suffix(".git").unwrap_or(u);
    let last = u.rsplit(['/', ':', '\\']).next()?.trim();
    valid_dir_name(last).then(|| last.to_string())
}

/// A single folder name that can't escape the root or look like an option.
pub fn valid_dir_name(n: &str) -> bool {
    !n.is_empty()
        && n != "."
        && n != ".."
        && !n.starts_with('-')
        && !n.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
}

/// Text that is very likely a git remote URL (used for the clipboard hint).
pub fn looks_like_git_url(t: &str) -> bool {
    if t.is_empty() || t.len() > 500 || t.contains(char::is_whitespace) {
        return false;
    }
    if t.starts_with("ssh://") || t.starts_with("git://") {
        return true;
    }
    if let Some(rest) = t.strip_prefix("git@") {
        return rest.contains(':');
    }
    if t.starts_with("https://") || t.starts_with("http://") {
        if t.ends_with(".git") {
            return true;
        }
        let Some(url) = web_url(t) else { return false };
        let segments = url.splitn(4, '/').nth(3).map(|p| p.split('/').filter(|s| !s.is_empty()).count());
        return forge_of(&url).is_some() && segments == Some(2);
    }
    false
}

/// Remove "user:token@" from an http(s) URL; other URLs come back unchanged.
pub fn strip_credentials(url: &str) -> String {
    let Some((scheme, rest)) = url.split_once("://") else {
        return url.to_string();
    };
    if scheme != "http" && scheme != "https" {
        return url.to_string();
    }
    let end = rest.find('/').unwrap_or(rest.len());
    match rest[..end].rfind('@') {
        Some(at) => format!("{scheme}://{}{}", &rest[at + 1..end], &rest[end..]),
        None => url.to_string(),
    }
}

/// Turn a remote URL into something a browser can open.
pub fn web_url(remote: &str) -> Option<String> {
    let r = remote.trim();
    let r = r.strip_suffix(".git").unwrap_or(r);
    if r.starts_with("http://") || r.starts_with("https://") {
        return Some(strip_credentials(r));
    }
    if let Some(rest) = r.strip_prefix("ssh://") {
        let rest = rest.split_once('@').map(|(_, h)| h).unwrap_or(rest);
        let (host, path) = rest.split_once('/')?;
        let host = host.split(':').next()?;
        return Some(format!("https://{host}/{path}"));
    }
    // scp-like: git@host:user/repo
    if let Some((left, path)) = r.split_once(':') {
        if !left.contains('/') && !left.contains('\\') && left.len() > 1 {
            let host = left.split_once('@').map(|(_, h)| h).unwrap_or(left);
            return Some(format!("https://{host}/{}", path.trim_start_matches('/')));
        }
    }
    None
}

fn host_of(web: &str) -> &str {
    let rest = web.split_once("://").map(|x| x.1).unwrap_or(web);
    rest.split('/').next().unwrap_or("")
}

pub fn forge_of(web: &str) -> Option<String> {
    let host = host_of(web).to_lowercase();
    if host == "github.com" || host.ends_with(".github.com") {
        Some("github".into())
    } else if host == "gitlab.com" || host.starts_with("gitlab.") {
        Some("gitlab".into())
    } else {
        None
    }
}

/// The pull-request or issues page of a GitHub/GitLab repository.
pub fn forge_page(web: &str, page: &str) -> Option<String> {
    let base = web.trim_end_matches('/');
    let suffix = match (forge_of(base)?.as_str(), page) {
        ("github", "pulls") => "/pulls",
        ("github", "issues") => "/issues",
        ("gitlab", "pulls") => "/-/merge_requests",
        ("gitlab", "issues") => "/-/issues",
        _ => return None,
    };
    Some(format!("{base}{suffix}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_parsing() {
        let h = parse_status_header("## main...origin/main [ahead 2, behind 3]");
        assert_eq!(h.branch, "main");
        assert_eq!(h.upstream.as_deref(), Some("origin/main"));
        assert_eq!((h.ahead, h.behind), (2, 3));
        let h = parse_status_header("## dev");
        assert_eq!(h.branch, "dev");
        assert_eq!(h.upstream, None);
        let h = parse_status_header("## No commits yet on main");
        assert_eq!(h.branch, "main");
        let h = parse_status_header("## HEAD (no branch)");
        assert!(h.detached);
        let h = parse_status_header("## main...origin/main [gone]");
        assert_eq!((h.ahead, h.behind), (0, 0));
    }

    #[test]
    fn readme_summary() {
        let t = "# Title\n\n[![CI](x)](y) ![badge](z)\n\n<p align=center>logo</p>\n\nA **fast** tool for [things](http://x).\nSecond line.\n\nMore.";
        assert_eq!(summarize_readme(t), "A fast tool for things. Second line.\n\nMore.");
        let t2 = "# T\n\nIntro.\n\n- one\n- two\n\n## Install\n\nnpm i";
        assert_eq!(summarize_readme(t2), "Intro.\n\n• one\n• two");
        assert_eq!(summarize_readme("# Only title\n"), "");
    }

    #[test]
    fn readme_front_matter_setext_and_html() {
        let t = "---\ntitle: x\nlayout: y\n---\n\nReal intro.\n\n## Next";
        assert_eq!(summarize_readme(t), "Real intro.");
        let t = "My Project\n==========\n\nDoes things.\n\nUsage\n-----\n\nrun it";
        assert_eq!(summarize_readme(t), "Does things.");
        let t = "<p align=\"center\">\n  <img\n    src=\"logo.png\"\n    width=\"120\">\n</p>\n\nThe intro.";
        assert_eq!(summarize_readme(t), "The intro.");
    }

    #[test]
    fn urls() {
        assert_eq!(clone_dir_name("https://site.example/a/b.git").as_deref(), Some("b"));
        assert_eq!(clone_dir_name("git@github.com:u/repo.git").as_deref(), Some("repo"));
        assert_eq!(clone_dir_name("https://x/y/").as_deref(), Some("y"));
        assert_eq!(clone_dir_name("https://x/-evil"), None);
        assert_eq!(web_url("git@github.com:u/repo.git").as_deref(), Some("https://github.com/u/repo"));
        assert_eq!(web_url("https://tok@gitlab.com/u/r.git").as_deref(), Some("https://gitlab.com/u/r"));
        assert_eq!(web_url("https://user:tok@host").as_deref(), Some("https://host"));
        assert_eq!(web_url("https://host/u/@scope/r").as_deref(), Some("https://host/u/@scope/r"));
        assert_eq!(web_url("ssh://git@host:22/u/r.git").as_deref(), Some("https://host/u/r"));
        assert_eq!(web_url("/local/path"), None);
        assert_eq!(strip_credentials("https://a:b@h.example/x"), "https://h.example/x");
        assert_eq!(strip_credentials("git@h:x/y"), "git@h:x/y");
    }

    #[test]
    fn forges_and_clipboard() {
        assert_eq!(forge_page("https://github.com/u/r", "pulls").as_deref(), Some("https://github.com/u/r/pulls"));
        assert_eq!(forge_page("https://gitlab.com/u/r", "issues").as_deref(), Some("https://gitlab.com/u/r/-/issues"));
        assert_eq!(forge_page("https://example.org/u/r", "pulls"), None);
        assert!(looks_like_git_url("git@github.com:u/r.git"));
        assert!(looks_like_git_url("https://github.com/u/r"));
        assert!(looks_like_git_url("https://example.org/x/y.git"));
        assert!(!looks_like_git_url("https://github.com/u/r/issues/3"));
        assert!(!looks_like_git_url("hello world"));
        assert!(!looks_like_git_url("https://news.example/article"));
    }

    #[test]
    fn remote_matching() {
        let list = vec!["origin".to_string(), "up".to_string(), "up/stream".to_string()];
        assert_eq!(remote_of(&list, "up/stream/dev").map(String::as_str), Some("up/stream"));
        assert_eq!(remote_of(&list, "up/dev").map(String::as_str), Some("up"));
        assert_eq!(remote_of(&list, "origin"), None);
    }

    #[test]
    fn scan_depth() {
        let root = std::env::temp_dir().join(format!("rm-scan-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for d in [
            "b-repo/.git",
            "c-repo/.git",
            "Group/a-repo/.git",
            "Group/plain",
            ".hidden/x/.git",
            "node_modules/y/.git",
        ] {
            fs::create_dir_all(root.join(d)).unwrap();
        }
        let names = |depth, hidden: &[String]| -> Vec<String> {
            scan(&root, depth, hidden)
                .unwrap()
                .iter()
                .map(Found::display_name)
                .collect()
        };
        assert_eq!(names(1, &[]), ["b-repo", "c-repo"]);
        assert_eq!(names(2, &[]), ["b-repo", "c-repo", "Group/a-repo"]);
        let hide = [root.join("C-REPO").to_string_lossy().to_string()];
        assert_eq!(names(1, &hide), ["b-repo"]);
        let roots = [root.to_string_lossy().to_string()];
        assert_eq!(
            group_for(&root.join("Group").join("a-repo"), &roots).as_deref(),
            Some("Group")
        );
        assert_eq!(group_for(&root.join("b-repo"), &roots), None);
        let _ = fs::remove_dir_all(&root);
    }
}
