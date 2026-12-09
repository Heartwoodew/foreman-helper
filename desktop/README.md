# Field Helper for Windows

Field Helper for Windows is the same app as the phone, installed on a PC. The window loads the bundled build, so logs, photos and the map open with no network. Satellite tiles and the weather forecast still use the network when it is there.

The program is [Tauri 2](https://v2.tauri.app/), the same framework as CallUp (`Heartwoodew/heartwood-jobs/desktop`). The window is the system web view (WebView2 on Windows).

Publisher: Heartwood Earthworx Pty Ltd. App name: Field Helper. Package id: `com.heartwood.fieldhelper`. The executable is `field-helper.exe`.

## Install

The NSIS installer is per machine. It puts the program in `C:\Program Files\Field Helper\field-helper.exe`, adds a Start menu entry, and puts a Field Helper shortcut on the desktop.

CallUp's committed installer is per user (`installMode: currentUser`). Field Helper uses `perMachine` so it lands in Program Files, which is the path asked for here.

IndexedDB and the other records stay in the WebView2 profile (`%APPDATA%\com.heartwood.fieldhelper`). Closing the program does not clear them.

A second launch focuses the window that is already open. The window remembers its size, position and whether it was maximized. The smallest window is 1100 by 720, which is the desktop layout.

## Build on Windows

Install the [Microsoft C++ build tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (Desktop development with C++), the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (already present on current Windows 10 and 11), [Rust](https://rustup.rs/), and Node.js 22.

WiX 3 is required for the `.msi`. `light.exe` must be on `PATH`. The GitHub workflow unpacks WiX 3.14 if the runner does not have it. NSIS is fetched by Tauri.

```powershell
cd src-app
npm ci
npm run build
cd ..\desktop
npm ci
npm run build
```

Installers:

- `desktop/src-tauri/target/release/bundle/nsis/*-setup.exe`
- `desktop/src-tauri/target/release/bundle/msi/*.msi`

## App Check

Form reading uses Firebase App Check. reCAPTCHA does not run inside the desktop window. Create a debug token in the Firebase console under App Check, then Apps, then Manage debug tokens, and store that token as the GitHub Actions secret `APPCHECK_DEBUG_TOKEN`. The Windows workflow passes it only into the desktop build, as `VITE_APPCHECK_DEBUG_TOKEN`, and sets `VITE_DESKTOP_BUILD` so a phone build never receives it. The site key variable `RECAPTCHA_ENTERPRISE_SITE_KEY` is still required, because App Check is initialised with the reCAPTCHA Enterprise provider. Register the debug token before expecting a desktop form read to succeed.

## Updates

The program checks GitHub Releases at startup:

`https://github.com/Heartwoodew/foreman-helper/releases/latest/download/latest.json`

If that file offers a newer signed version, Field Helper downloads it and installs it in the background, then restarts. A missing file, a draft release, or a bad signature is ignored and Field Helper still opens.

The public key is in `src-tauri/tauri.conf.json`. The private key is not in git. GitHub Actions secrets:

| Secret | Value |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | The contents of the private key file |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Empty for the key generated with this app, unless you set one |

`scripts/updater-artifacts.mjs` turns on `bundle.createUpdaterArtifacts` only when the private key is set. A build with no key still produces installers.

Tag `desktop-vX.Y.Z` after bumping `version` in `tauri.conf.json` and `desktop/package.json`. The workflow uploads a draft release. Publish the draft for installed copies to see the update.

These installers are not Authenticode-signed. SmartScreen can warn until you choose More info, then Run anyway. That matches CallUp.
