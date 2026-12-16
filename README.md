# PitchCast Pro

PitchCast Pro is a real-time football broadcast graphics and control suite. It combines a **Director control deck**, a **phone spotter remote**, and a **transparent OBS browser overlay** into one local system with live WebSocket sync.

- Repo: https://github.com/dev-oryktos/pitchcast-pro
- Desktop app (Electron): Linux, Windows, macOS
- PWA remote: iOS Safari / Android Chrome (installable phone remote)
- Standalone server mode: `node server.js`

## Features

- Director deck for live match control (`/`)
- OBS transparent overlay output (`/?obs=1`)
- Phone remote for spotter/bench use (`/?mode=phone`)
- Real-time sync across devices (WebSocket)
- Server-authoritative match clock (drift-resistant)
- Broadcast graphics: scorebug, tactical lineup slate, goal, card, substitution, VAR, lower third, stats, sponsor bug
- Roster-driven quick event modals (XI/bench)
- Asset uploads (logos, stingers, sponsor media)
- Persistent match state (`match_state.json`) and local asset storage

## Download desktop builds

Download the latest release assets from:

- https://github.com/dev-oryktos/pitchcast-pro/releases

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
2. Install:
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

> If Windows SmartScreen warns about an unsigned app, choose **More info** → **Run anyway** (for trusted builds from this repo).

## macOS setup (`.dmg`)

1. Download the `.dmg` from Releases.
2. Open the `.dmg` and drag **PitchCast Pro** to **Applications**.
3. Launch PitchCast Pro.

> If macOS Gatekeeper blocks an unsigned app, right-click the app and choose **Open** (first launch).

## OBS Browser Source (local)

Use this URL in OBS Studio as a **Browser Source**:

```text
http://localhost:3000/?obs=1
```

Recommended OBS Browser Source settings:
- Width: `1920`
- Height: `1080`
- Enable "Shutdown source when not visible" only if you want to fully reset it (usually leave off)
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

The Director deck also shows the LAN pairing URL/QR.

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
- Phone remote: `http://localhost:3000/?mode=phone` (or LAN IP URL)

### Run desktop app (Electron dev mode)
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

> macOS/Windows packages are best built on their native OS (or CI runners for each platform). The included GitHub Actions workflow builds all three on tag pushes.

## Project structure

- `server.js` — Express + WebSocket server, state persistence, assets API, OBS launch endpoint
- `index.html` — Director / Phone / OBS UI (single-page app)
- `electron-main.js` — Electron main process (embedded server + desktop window/tray)
- `preload.js` — Secure desktop bridge (`window.pitchcastDesktop`)
- `sw.js` — Minimal service worker for PWA install support
- `assets/` — runtime uploaded assets and bundled app icon(s)
- `.github/workflows/release.yml` — multi-OS release builds on `v*` tags

## License

MIT — see [LICENSE](./LICENSE).
