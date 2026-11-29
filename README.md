<p align="center">
  <img src="src/logo.svg" width="96" alt="Repo Manager logo">
</p>

<h1 align="center">Repo Manager</h1>

<p align="center">
  A lightweight Windows app that keeps every git repo in a folder up to date from one window.<br>
  <sub><b>English</b> · <a href="README.tr.md">Türkçe</a></sub>
</p>

<p align="center">
  <a href="https://github.com/zearkreast/repo-manager/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/zearkreast/repo-manager?style=flat-square&color=3D8BFF"></a>
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-F9A825?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://github.com/zearkreast/repo-manager/releases/latest"><img alt="Download the installer" src="https://img.shields.io/badge/Installer-Download-0078D4?style=for-the-badge&logo=windows&logoColor=white"></a>
  <a href="https://github.com/zearkreast/repo-manager/releases/latest/download/RepoManager_x64-portable.exe"><img alt="Download the portable exe" src="https://img.shields.io/badge/Portable-Download-5C6BC0?style=for-the-badge&logo=files&logoColor=white"></a>
</p>

<p align="center">
  <img src="docs/screens/main-en.png" width="860" alt="The Repo Manager main window listing the repos of a folder">
</p>

Point Repo Manager at the folder that holds your projects, such as `Source Codes`, and it lists every git repo inside with its branch, how far behind or ahead it is, and what changed. One click pulls a repo; **Pull all** pulls them all. The folder itself can be a repo too: it shows up with a **root** tag.

```
Source Codes (git)      ← listed with the "root" tag
├── project-a
├── project-b
└── tools
    └── helper          ← listed as tools/helper with a scan depth of 2
```

## Features

- **Safe pulls:** every pull is `git pull --ff-only`, so your local work is never merged or rebased. Common errors (no upstream, diverged branches, local changes, no access, unknown SSH host) are explained in plain words.
- **Pull all:** pulls up to 8 repos at once (4 by default), with live progress on each row and a progress line above the list. When a search or filter is active it pulls only what's shown.
- **At a glance:** branch, commits behind ↓ and ahead ↑, changed files and the last commit's age on every row. Each folder in the sidebar shows how many of its repos have new commits.
- **Filter and sort:** status chips (All, Behind, Changed, Ahead, Errors) and sorting by name, last commit or most behind. Pinned repos stay at the top.
- **Select several:** Ctrl+click, Shift+click or the checkbox picks repos; the bar that appears pulls, fetches or opens a terminal for all of them.
- **Details:** a double click shows the commits a pull would bring in, your changed files and the full README.
- **Command palette:** `Ctrl+K` jumps to a repo or folder and runs actions from the keyboard.
- **Branch menu:** fetch, switch to a local branch, or check out a remote one as a tracking branch (also with several remotes).
- **Open in…:** Windows Terminal, PowerShell or Command Prompt; VS Code, Cursor, VSCodium, Zed or any editor command (with arguments); the remote, its pull/merge requests or issues in your browser; the folder in Explorer. Pin a repo or hide it from the list from the same menu.
- **Clone:** paste a git address into **add:**, optionally pick the folder name, a branch or a shallow clone, and follow the progress bar. A clone can be cancelled. A git URL on your clipboard is offered when the window gets focus.
- **Drag and drop:** drop a folder on the window to add it.
- **Background fetch:** optionally checks the remotes every 5 to 60 minutes, tells you which repos have new commits and, while the window is in the background, shows a Windows notification.
- **Tray and startup:** keep running in the system tray when the window is closed, and start with Windows. The window remembers its size and place.
- **Never stuck:** a git command that stops responding (a hidden SSH prompt, a stalled connection) is stopped after 90 seconds of silence, and git commands on the same repo wait for each other.
- **Activity log:** every pull, fetch, clone and checkout of the session in one list.
- **Automatic updates:** the installed app checks GitHub for a new release and installs it after verifying its signature.
- **English and Turkish:** follows the Windows display language; you can pick one under Settings.
- **Small and private:** a single exe of a few megabytes that runs the `git` already on your PC and collects nothing. See the [privacy policy](PRIVACY.md).

Shortcuts: `Ctrl+K` command palette · `/` search · `Ctrl+R` fetch and refresh · `F5` rescan · `Ctrl+A` select all shown · `Ctrl+,` settings · `Esc` close or clear the selection.

<p align="center">
  <img src="docs/screens/settings-en.png" width="720" alt="The Settings window on its General page">
</p>

## Settings

| Section | Options |
|---|---|
| General | Language (System, Türkçe, English) · Animations (System, Full, Reduced) · Keep running in the tray · Start with Windows · Notifications |
| Git | Repos pulled at once (1–8) · Background fetch (off, 5, 15, 30, 60 min) · Fetch on startup · Scan depth (1 or 2 levels) · Hidden folders |
| Tools | Terminal (Auto, Windows Terminal, PowerShell 7, Windows PowerShell, Command Prompt) · Editor (VS Code, Cursor, VSCodium, Zed or a custom command) · Suggest clone URLs from the clipboard |
| Updates | Check automatically · Check now |
| About | Version, build, license, source code and the privacy policy |

Settings and the folder list are stored in `%APPDATA%\dev.repomanager.app\config.json`. The file is written atomically; if it ever can't be read, it is kept as `config.json.corrupt-<time>` and the app tells you.

## Install

Requirements: Windows 10 or 11 (WebView2 comes with Windows) and `git` on your PATH.

- **Installer** (`Repo.Manager_<version>_x64-setup.exe`): installs for your user and updates itself.
- **Portable** (`RepoManager_x64-portable.exe`): a single exe, no install. It tells you about new releases and opens the download page. Put it inside your projects folder and that folder is added on first launch.

The exe is not code-signed, so Windows SmartScreen may warn the first time you run it.

## Building

You need Rust, Node.js and the Visual Studio C++ build tools.

```powershell
npx @tauri-apps/cli@2 build
```

This writes `src-tauri\target\release\repo-manager.exe` and the installer under `src-tauri\target\release\bundle\nsis\`. A local build without the updater signing key needs `--config '{"bundle":{"createUpdaterArtifacts":false}}'`.

Unit tests: `cargo test --manifest-path src-tauri/Cargo.toml`.

The interface is plain HTML, CSS and JavaScript in `src/`. Serve the folder (for example `python -m http.server -d src`) and open it in a browser to see it with sample data; `?lang=en` or `?lang=tr` picks the language.

The privacy policy shown inside the app lives in `src/privacy.en.md` and `src/privacy.tr.md`; keep them in step with `PRIVACY.md` and `PRIVACY.tr.md`.

### Releases

Pushing a `v*` tag that matches the version in `src-tauri/tauri.conf.json` runs the Release workflow. It builds the installer and the portable exe, signs the update and publishes the release with `latest.json`, which installed copies read to update themselves. The workflow needs the `TAURI_SIGNING_PRIVATE_KEY` repository secret.

## Privacy

Repo Manager has no telemetry or accounts. It talks only to your git remotes and, for updates, to GitHub. Details: [PRIVACY.md](PRIVACY.md).

## License

[GPL-3.0](LICENSE)
