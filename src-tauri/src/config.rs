use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub roots: Vec<String>,
    pub last_root: Option<String>,
    pub settings: Settings,
    pub pinned: Vec<String>,
    /// Folders skipped when scanning.
    pub hidden: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub language: String,
    pub motion: String,
    pub auto_update: bool,
    pub auto_fetch_minutes: u32,
    pub fetch_on_start: bool,
    pub pull_parallel: u32,
    pub scan_depth: u32,
    pub terminal: String,
    pub editor: String,
    pub close_to_tray: bool,
    pub start_with_windows: bool,
    pub notifications: bool,
    pub clipboard_suggest: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            language: "system".into(),
            motion: "system".into(),
            auto_update: true,
            auto_fetch_minutes: 0,
            fetch_on_start: false,
            pull_parallel: 4,
            scan_depth: 1,
            terminal: "auto".into(),
            editor: "code".into(),
            close_to_tray: false,
            start_with_windows: false,
            notifications: true,
            clipboard_suggest: true,
        }
    }
}

fn one_of(value: &mut String, allowed: &[&str], fallback: &str) {
    let v = value.trim().to_ascii_lowercase();
    *value = if allowed.contains(&v.as_str()) {
        v
    } else {
        fallback.to_string()
    };
}

impl Settings {
    pub fn sanitize(mut self) -> Self {
        let d = Settings::default();
        one_of(&mut self.language, &["system", "tr", "en"], &d.language);
        one_of(&mut self.motion, &["system", "full", "reduced"], &d.motion);
        one_of(
            &mut self.terminal,
            &["auto", "wt", "pwsh", "powershell", "cmd"],
            &d.terminal,
        );
        self.auto_fetch_minutes = self.auto_fetch_minutes.min(24 * 60);
        self.pull_parallel = self.pull_parallel.clamp(1, 8);
        self.scan_depth = self.scan_depth.clamp(1, 2);
        let editor = self.editor.trim();
        self.editor = if editor.is_empty() {
            d.editor
        } else {
            editor.to_string()
        };
        self
    }
}

pub struct ConfigStore {
    file: PathBuf,
    pub data: Config,
    /// Set when config.json could not be read; holds the backup's path.
    pub warning: Option<String>,
}

fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl ConfigStore {
    pub fn load(dir: PathBuf) -> Self {
        let file = dir.join("config.json");
        let existed = file.exists();
        let mut warning = None;
        let mut data = if existed {
            let parsed = fs::read_to_string(&file).ok().and_then(|s| {
                // Notepad and some editors save UTF-8 with a BOM, which serde rejects.
                serde_json::from_str::<Config>(s.trim_start_matches('\u{feff}')).ok()
            });
            match parsed {
                Some(c) => c,
                None => {
                    // Keep the unreadable file: the next save would otherwise
                    // overwrite every root the user had.
                    let backup = file.with_file_name(format!("config.json.corrupt-{}", unix_now()));
                    if fs::copy(&file, &backup).is_ok() {
                        warning = Some(backup.display().to_string());
                    }
                    Config::default()
                }
            }
        } else {
            Config::default()
        };
        data.settings = data.settings.sanitize();

        if !existed {
            // First launch: if the app sits next to git repositories
            // (e.g. inside "Source Codes"), use that folder automatically.
            let mut candidates: Vec<PathBuf> = Vec::new();
            if let Ok(exe) = std::env::current_exe() {
                if let Some(p) = exe.parent() {
                    candidates.push(p.to_path_buf());
                }
            }
            if let Ok(cwd) = std::env::current_dir() {
                candidates.push(cwd);
            }
            for c in candidates {
                if looks_like_root(&c) {
                    let s = c.to_string_lossy().to_string();
                    if !data.roots.contains(&s) {
                        data.roots.push(s);
                    }
                }
            }
            data.last_root = data.roots.first().cloned();
        }
        let store = ConfigStore {
            file,
            data,
            warning,
        };
        if !existed {
            let _ = store.save();
        }
        store
    }

    /// Write to a temp file and rename it over config.json, so a crash or
    /// power cut mid-write can't leave a truncated file behind.
    pub fn save(&self) -> Result<(), String> {
        if let Some(dir) = self.file.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let s = serde_json::to_string_pretty(&self.data).map_err(|e| e.to_string())?;
        let tmp = self.file.with_file_name("config.json.tmp");
        fs::write(&tmp, s).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &self.file).map_err(|e| e.to_string())
    }
}

fn looks_like_root(p: &Path) -> bool {
    fs::read_dir(p)
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .any(|e| e.path().is_dir() && e.path().join(".git").exists())
        })
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_load_and_sanitize() {
        let c: Config = serde_json::from_str(r#"{"roots":["C:\\x"]}"#).unwrap();
        assert_eq!(c.settings, Settings::default());
        let s: Settings = serde_json::from_str(
            r#"{"language":"TR","terminal":"bash","pullParallel":20,"scanDepth":0,"editor":"  "}"#,
        )
        .unwrap();
        let s = s.sanitize();
        assert_eq!(s.language, "tr");
        assert_eq!(s.terminal, "auto");
        assert_eq!((s.pull_parallel, s.scan_depth), (8, 1));
        assert_eq!(s.editor, "code");
        assert!(s.auto_update);
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("rm-config-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn save_and_reload() {
        let dir = temp_dir("roundtrip");
        fs::write(dir.join("config.json"), "{}").unwrap();
        let mut s = ConfigStore::load(dir.clone());
        s.data.roots.push("D:\\Work".into());
        s.save().unwrap();
        assert!(!dir.join("config.json.tmp").exists());
        let again = ConfigStore::load(dir.clone());
        assert_eq!(again.data.roots, ["D:\\Work"]);
        assert!(again.warning.is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn bom_and_corrupt_files() {
        let dir = temp_dir("corrupt");
        fs::write(dir.join("config.json"), "\u{feff}{\"roots\":[\"C:\\\\a\"]}").unwrap();
        assert_eq!(ConfigStore::load(dir.clone()).data.roots, ["C:\\a"]);

        fs::write(dir.join("config.json"), "{\"roots\":[\"C:\\\\a\"").unwrap();
        let s = ConfigStore::load(dir.clone());
        assert!(s.data.roots.is_empty());
        let backup = s.warning.expect("backup path");
        assert_eq!(fs::read_to_string(backup).unwrap(), "{\"roots\":[\"C:\\\\a\"");
        let _ = fs::remove_dir_all(&dir);
    }
}
