<div align="center">
  <img src="docs/logo.png" alt="PitchCast Pro logo" width="180">
  <h1>PitchCast Pro</h1>

  <p><strong>Real-Time Football Broadcast Graphics • Director Deck • OBS Overlay • Phone Remote</strong></p>

  <p>
    <a href="https://dev-oryktos.github.io/pitchcast-pro/">Documentation Site</a> ·
    <a href="https://github.com/dev-oryktos/pitchcast-pro/releases">Latest Release</a> ·
    <a href="https://github.com/dev-oryktos/pitchcast-pro/issues/new/choose">Report Bug</a>
  </p>

  <p>
    <a href="https://github.com/dev-oryktos/pitchcast-pro/releases"><img src="https://img.shields.io/github/v/release/dev-oryktos/pitchcast-pro?include_prereleases&amp;sort=semver&amp;label=Release&amp;style=for-the-badge" alt="Latest release"></a>
    <img src="https://img.shields.io/badge/Electron-45%2B-2B2E52?style=for-the-badge&amp;logo=electron&amp;logoColor=white" alt="Electron 45+">
    <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&amp;logo=node.js&amp;logoColor=white" alt="Node.js 20+">
    <img src="https://img.shields.io/badge/Platforms-Linux%20%7C%20Windows%20%7C%20macOS-38bdf8?style=for-the-badge" alt="Linux, Windows and macOS">
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-fabf1a?style=for-the-badge&amp;labelColor=1f2937" alt="MIT License"></a>
  </p>
</div>

PitchCast Pro is a real-time football broadcast graphics and control suite. It combines a **Director control deck**, a **phone spotter remote**, and a **transparent OBS browser overlay** into one local system with live WebSocket sync.

- **Repo:** https://github.com/dev-oryktos/pitchcast-pro
- **Docs & download page:** https://dev-oryktos.github.io/pitchcast-pro/
- **Desktop app (Electron):** Linux, Windows, macOS
- **PWA remote:** iOS Safari / Android Chrome (installable phone remote)
- **Standalone server mode:** `node server.js`

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Download desktop builds](#download-desktop-builds)
- [Ubuntu setup](#ubuntu-setup)
- [Windows setup](#windows-setup)
- [macOS setup](#macos-setup)
- [OBS browser source (local)](#obs-browser-source-local)
- [Phone remote (iOS / Android PWA)](#phone-remote-ios--android-pwa)
- [Local development / standalone server mode](#local-development--standalone-server-mode)
- [Build desktop packages locally](#build-desktop-packages-locally)
- [Project structure](#project-structure)
- [Disclaimer of warranties & limitation of liability](#disclaimer-of-warranties--limitation-of-liability)
- [License](#license)

## Features

- Director deck for live match control (`/`)
- Transparent OBS overlay output (`/?obs=1`) at 1920×1080, built with persistent layers to reduce flicker
- Phone remote for spotter/bench use (`/?mode=phone`), installable as a PWA
- Real-time sync across devices (WebSocket), with server-sent presence
- Server-authoritative match clock (drift-resistant)
- Broadcast graphics: scorebug, tactical lineup slate, goal, card, substitution, VAR, lower third, stats, sponsor bug, channel bug, offside, replay, matchday intro and more
- Roster-driven quick event modals (XI/bench), multi-row substitutions and auto-swap
- Asset uploads for logos, stingers and sponsor media
- Custom overlay presets, manual ticker and switchable broadcast skins
- Persistent match state (`match_state.json`) and local asset storage
- Native OBS launch helper from the Director deck and desktop tray

## Screenshots

<!--
Screenshot placeholders — add captures to `assets/screenshots/` and uncomment the images below:

![Director deck — live match control](assets/screenshots/director-deck.png)
![OBS overlay — scorebug and match stats](assets/screenshots/obs-scorebug-stats.png)
![OBS overlay — tactical lineup slate](assets/screenshots/obs-lineup.png)
![Phone remote — spotter controls](assets/screenshots/phone-remote.png)
-->

Screenshot captures are not bundled yet. Drop them into `assets/screenshots/` and update the placeholders above.

## Download desktop builds

Download the latest release assets from https://github.com/dev-oryktos/pitchcast-pro/releases.

Available targets:

- **Ubuntu/Linux:** `.AppImage`, `.deb`
- **Windows:** `.exe` (NSIS installer / portable build target)
- **macOS:** `.dmg`

## Ubuntu setup

### Option A: AppImage

1. Download the `.AppImage` from Releases.
2. Make it executable:

   ```bash
   chmod +x "PitchCast Pro-"*.AppImage
   ```

3. Run it:

   ```bash
   ./PitchCast\ Pro-*.AppImage
   ```

### Option B: Debian package (`.deb`)

1. Download the `.deb` from Releases.
2. Install it:

   ```bash
   sudo dpkg -i pitchcast-pro_*_amd64.deb
   sudo apt-get -f install
   ```

3. Launch **PitchCast Pro** from your app menu.

When the desktop app starts, it runs the local PitchCast server and opens the Director deck at `http://localhost:3000/`.

## Windows setup (`.exe`)

1. Download the Windows `.exe` from Releases.
2. Run the installer (or portable executable, depending on the release asset).
3. Launch **PitchCast Pro**.
4. The Director deck opens at `http://localhost:3000/`.

> If Windows SmartScreen warns about an unsigned app, choose **More info** → **Run anyway** (only for trusted builds from this repo).

## macOS setup (`.dmg`)

1. Download the `.dmg` from Releases.
2. Open the `.dmg` and drag **PitchCast Pro** to **Applications**.
3. Launch PitchCast Pro.

> If macOS Gatekeeper blocks an unsigned app, right-click the app and choose **Open** on first launch.

## OBS browser source (local)

Use this URL in OBS Studio as a **Browser Source**:

```text
http://localhost:3000/?obs=1
```

Recommended OBS Browser Source settings:

- Width: `1920`
- Height: `1080`
- Leave **Shutdown source when not visible** off unless you want a full reset
- The overlay is transparent and designed for live updates without flicker

### OBS quick workflow

1. Start PitchCast Pro (desktop app or `npm run server`).
2. In OBS, add a **Browser Source** with `http://localhost:3000/?obs=1`.
3. Open the Director deck at `http://localhost:3000/`.
4. Trigger score/clock/lineup/event graphics from the Director deck or phone remote.

## Phone remote (iOS / Android PWA)

Open the phone remote on the same network as the PitchCast machine:

```text
http://<YOUR-LAN-IP>:3000/?mode=phone
```

The Director deck also shows the LAN pairing URL/QR code.

### iOS (Safari) — Add to Home Screen

1. Open `/?mode=phone` in Safari.
2. Tap **Share**.
3. Tap **Add to Home Screen**.
4. Launch "PitchCast" from the home screen for full-screen app behavior.

### Android (Chrome) — Install App

1. Open `/?mode=phone` in Chrome.
2. Tap the browser menu.
3. Tap **Install App** (or **Add to Home screen**).
4. Launch the installed app for standalone remote control.

## Local development / standalone server mode

### Prerequisites

- Node.js 20+ recommended
- npm

### Install

```bash
git clone https://github.com/dev-oryktos/pitchcast-pro.git
cd pitchcast-pro
npm install
```

### Run (standalone server mode)

```bash
npm start
# or
npm run server
```

Then open:

- Director deck: `http://localhost:3000/`
- OBS overlay: `http://localhost:3000/?obs=1`
- Phone remote: `http://localhost:3000/?mode=phone` (or the LAN IP URL)

The server binds to `0.0.0.0:3000` so devices on your LAN can reach it.

### Run the desktop app (Electron dev mode)

```bash
npm run desktop
```

## Build desktop packages locally

```bash
npm run build:linux
npm run build:win
npm run build:mac
```

Build artifacts are output to `dist/`.

> macOS/Windows packages are best built on their native OS (or CI runners for each platform). The included GitHub Actions workflow builds all three on `v*` tag pushes.

## Project structure

| Path | Purpose |
| --- | --- |
| `server.js` | Express + WebSocket server, state persistence, assets API, OBS launch endpoint |
| `index.html` | Director / Phone / OBS UI (single-page app) |
| `electron-main.js` | Electron main process (embedded server + desktop window/tray) |
| `preload.js` | Secure desktop bridge (`window.pitchcastDesktop`) |
| `sw.js` | Minimal service worker for PWA install support |
| `assets/` | Runtime uploaded assets and bundled app icon(s) |
| `docs/` | GitHub Pages landing page, logo and social preview |
| `.github/workflows/release.yml` | Multi-OS release builds on `v*` tags |

## Disclaimer of warranties & limitation of liability

PitchCast Pro is provided **"AS IS"** under the **MIT License**, without warranty of any kind, express or implied. The authors and maintainers are **not liable** for any claim, damages, data loss, stream downtime, security incidents, or other liability — including exploits carried out manually or with automated / AI-assisted tools — arising from the use of this software.

You are solely responsible for securing your local network, the LAN-exposed server at `http://<LAN-IP>:3000`, your backups, and the builds you choose to run. See [SECURITY.md](./SECURITY.md) for reporting instructions and details. Use at your own risk.

## License

MIT — see [LICENSE](./LICENSE).
