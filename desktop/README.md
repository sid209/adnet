# AdNet Desktop App

Native Windows desktop wrapper for the AdNet advertiser dashboard.

## What it does

- Opens the customer dashboard in a native application window (no browser address bar or URL shown).
- Uses your custom `icon.ico` for the window and EXE icon.
- Embeds Microsoft Edge WebView2 so the website runs inside the desktop app.
- Keeps the device ID and localStorage persistent between launches (`%LOCALAPPDATA%\AdNetDesktop\WebView2`).
- Blocks navigation outside the AdNet dashboard, disables devtools, context menus, and browser shortcut keys.
- Launches maximized for a full software-interface look.

## Build

Requires Rust (MSVC toolchain) and the WebView2 runtime (built into Windows 10/11).

```powershell
cd desktop
cargo build --release
```

The executable is created at `desktop\target\release\adnet-desktop.exe`.
Copy it to `dist\AdNet.exe` (or rename it to `AdNet.exe`) and double-click to launch.
