# Privacy policy

Effective date: 29 November 2026 · Applies to Repo Manager 0.4.0 and later

[Türkçe](PRIVACY.tr.md)

## In short

Repo Manager collects nothing about you. It has no telemetry, analytics, crash reporting, ads or accounts, and it never sends your data to the developer. Everything it knows stays on your PC.

## What is stored on your PC

- **Settings file:** `%APPDATA%\dev.repomanager.app\config.json` holds the folders you added, the last folder you opened, pinned and hidden repositories, and your settings.
- **Window position:** `%APPDATA%\dev.repomanager.app\.window-state.json` remembers the window's size and place.
- **WebView2 cache:** `%LOCALAPPDATA%\dev.repomanager.app` is used by the Windows web view that draws the interface.
- **Start with Windows:** when you turn it on, the app adds an entry to your user account's startup list. Turning it off removes it.

Your repositories are only read to show their status, branch, last commit, changed files and README. Nothing is copied out of them.

The activity log lives in memory for the current session and is never written to disk.

## Network connections

Repo Manager connects to the internet only in these cases:

1. **Git operations you start, or that you scheduled:** pull, fetch, clone and background fetch run your own `git` against your repositories' remotes, with your own git settings and credential manager. Repo Manager never sees, asks for or stores your passwords, tokens or SSH keys.
2. **Update checks:** with "Check automatically" on (the default), the app downloads `https://github.com/zearkreast/repo-manager/releases/latest/download/latest.json` at startup and every 12 hours. When you click Update, the installer is downloaded from the same GitHub release. GitHub receives your IP address and standard request details, as described in the [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). You can turn the check off in Settings > Updates.
3. **Links you open:** "Open the remote in the browser", pull request and issue pages, the source code link and links in a README open in your default browser.

## Clipboard

With "Suggest clone URLs from the clipboard" on (the default), the app reads the clipboard when its window gets focus. Only text that looks like a git URL is shown to you as a suggestion; anything else is dropped at once. The clipboard is never stored or sent anywhere. You can turn this off in Settings > Tools.

## Notifications

Notifications about new commits are local Windows notifications. They don't go through any server. You can turn them off in Settings > General.

## Third parties

The only third parties involved are GitHub (update checks and downloads) and the git servers your repositories use. Repo Manager shares nothing else with anyone.

## Deleting your data

Uninstall Repo Manager, then delete `%APPDATA%\dev.repomanager.app` and `%LOCALAPPDATA%\dev.repomanager.app`. Your repositories are never touched.

## Children

Repo Manager doesn't collect personal data from anyone, including children.

## Changes

Changes to this policy ship with new releases and appear in this file's history on GitHub. The effective date at the top is updated when the text changes.

## Contact

Questions or concerns: open an issue at <https://github.com/zearkreast/repo-manager/issues>.
