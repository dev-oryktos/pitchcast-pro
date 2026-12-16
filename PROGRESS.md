# PitchCast Pro — Progress

## Project Overview
- **Current version:** `1.0.0` (`package.json`)
- **Repo:** `https://github.com/dev-oryktos/pitchcast-pro` (branch `main`)
- **Packaging (local):** Linux build artifacts produced via `npm run build:linux` (`dist/pitchcast-pro_1.0.0_amd64.deb`, `dist/PitchCast Pro-1.0.0.AppImage`).
- **Runtime modes:** Director (`/`), OBS browser source (`/?obs=1`), Phone remote/PWA (`/?mode=phone`), standalone server (`npm run server`) and Electron desktop app (`npm run desktop`).

## File Map (what to inspect)
- `server.js` — Express + `ws` backend and state authority.
  - `startServer({ port, userDataDir })` export; `launchObs()` helper; defaults: port `3000`, bind `0.0.0.0`.
  - Routes: `GET /` (serves `index.html`), static assets, `GET /manifest.webmanifest`, `POST/GET/DELETE /api/assets` (multer, local `assets/`), `GET /api/network-info`, `GET /api/state`, `GET /healthz`, `POST /api/launch-obs`.
  - WS: server broadcasts `INIT_STATE` on connect; accepts `UPDATE_STATE` / `TRIGGER_EVENT`; broadcasts `UPDATE_STATE`/presence; overlay auto-exit/clear timers (7500ms default + 600ms exiting).
  - State: server-authoritative clock (`clockRunning`, `clockBaseSeconds`, `clockStartedAt`, `clockSeconds`, `serverNow`), canonical `home`/`away` roster fields, `events`, `eventAssets`/`assetsConfig`, `activeOverlays`/`activeOverlayTriggers`, custom overlay presets, ticker state.
- `index.html` — single-file Director + OBS + Phone UI/client.
  - Director deck (`/`): tabs for match/events/lineups/stats/assets/skins, launcher bar (Launch OBS / Copy OBS URL / status), roster-driven quick event modals, multi-row subs with auto-swap option, asset manager + sponsor bug + channel logo assignment, custom preset builder/one-click trigger list, manual 3-row ticker controls.
  - OBS stage (`/?obs=1`): fixed 1920x1080 transparent output with persistent layers (`#layer-scorebug`, `#layer-lineup`, `#layer-event`, `#layer-stats`, `#layer-lowerthird`, `#layer-sponsor`, `#layer-ticker`) to avoid media restarts/flicker; DOM-only clock tick loop (250ms) updates text without full rerender.
  - Phone remote (`/?mode=phone`): score/clock/period controls, quick event buttons, lineup/stats/ticker-safe controls via shared WS state; PWA install tip/meta.
  - Themes/skins: `pl`, `laliga`, `ucl`, `custom` (`THEME_SKINS`/CSS vars) affecting scorebug shape/colors/font/accents.
- `electron-main.js` — Electron wrapper: single-instance lock, starts embedded server with `app.getPath('userData')`, creates 1440x900 window, tray/menu, native OBS launch, close confirmation; confirmed quit stops server before exit.
- `preload.js` — safe bridge (`window.pitchcastDesktop`) for desktop actions used by Director launcher UI.
- `sw.js` — pass-through service worker for PWA install/offline shell behavior.
- Assets/icons: `icon-192.png`, `icon-512.png`, `build/icon.png` (app icon source), `assets/app-icon.png` / `assets/banner.png` (tracked assets).

## API / WS Contract (current)
- **HTTP**
  - `GET /healthz` -> `ok`
  - `GET /api/state` -> current match state JSON
  - `GET /api/network-info` -> LAN URL info for director/OBS/phone
  - `POST /api/assets` (multipart) -> uploaded asset metadata (`url`, `filename`, `mimeType`, etc.)
  - `GET /api/assets` -> asset list
  - `DELETE /api/assets/:filename` -> delete asset (safe filename handling)
  - `POST /api/launch-obs` -> attempts native OBS launch
  - `GET /manifest.webmanifest` -> PWA manifest
- **WebSocket messages**
  - Server -> client: `INIT_STATE` (`payload` = full state), `UPDATE_STATE`, `PRESENCE`, `ERROR`
  - Client -> server: `UPDATE_STATE` (`payload` patch), `TRIGGER_EVENT` (`payload` overlay/event data)
  - Server is authoritative for clock fields and overlay timers/clear transitions.

## State Schema (high-level)
- Match/meta: `activeTheme`, `teamNames`, `abbreviations`, `logos`, `kitColors`, `score`, `period`, `stoppageTime`.
- Clock (server authoritative): `clockRunning`, `clockBaseSeconds`, `clockStartedAt`, `clockSeconds`, `serverNow`.
- Rosters: canonical `home`/`away` (`name/abbr/logoUrl/primaryColor/secondaryColor/formation/manager/kitPattern/xi/bench`) mirrored with legacy fields (`lineups`, `bench`, `formation`, `lineupFormation`, `manager`, `kitPattern`).
- Overlays/events: `activeOverlay`, `activeOverlayTriggers`, `activeOverlays`, `events`, `lastEvent`.
- Assets/presets: `eventAssets` + mirrored `assetsConfig` (logos/stingers/sponsor/channel logo), `customOverlays`.
- Ticker: `ticker { visible,row1,row2,row3 }` and `activeOverlays.ticker` (manual show/hide bottom 3-row promo/results bar).

## Completed Milestones
- [x] Broadcast engine/state sync (Express + WS), server-authoritative clock, overlay event trigger/auto-clear.
- [x] OBS flicker-reduction architecture (persistent layers, DOM clock updates, media-node preservation logic).
- [x] Director/phone/OBS single-file UI with lineup/goal/card/sub/stats/custom overlays and asset manager.
- [x] Electron desktop wrapper + preload bridge + PWA manifest/service worker.
- [x] Linux packaging config and local builds (`.deb` / `.AppImage`) produced.
- [x] Desktop close confirmation + server shutdown on confirmed quit (fix committed).
- [x] Recent bug-fix commit pushed (`eaa0d9e`, no AI co-author text): overlay clear/lineup clear consistency, team-name input overwrite guard, trigger-state sync hardening.

## Pending / Next Tasks
- [ ] **Validate current uncommitted fixes in a real OBS/phone session** (repo source, not old installed deb): home/away lineup pitch cards, saved preset one-click trigger, theme differences across all overlays/cards, stats bars + possession auto-balance, 3-row ticker show/hide, channel logo placement, logo flicker.
- [ ] Rebuild Linux package from latest fixed code and reinstall cleanly (user must `sudo` purge old package/remove `/opt/PitchCast Pro` leftovers before install).
- [ ] Verify release workflow (`.github/workflows/release.yml`) still matches desired artifact names and tag flow; push/tag `v1.0.0` only when release contents are intentional.
- [ ] Set `desktopName` and/or Electron Builder Linux desktop metadata (`linux.desktopName` / `syncDesktopName: true` as appropriate) for better GNOME dock/window grouping.
- [ ] Commit/push validated fixes (no AI/model attribution).

## Latest uncommitted changes (local)
- `index.html`: added main-screen/lineups Home+Away XI pitch-card buttons; 3-row manual ticker (show/hide + editable rows) rendered in OBS; channel logo field/wiring (`assetsConfig.channelLogoUrl`) shown on scorebug; stats comparison bars; possession input auto-balances to 100%; stronger theme styling across scorebug/lineup/stats/sub/card/lower-third/ticker; logo/image DOM preservation tweaks to reduce flicker; delegated preset trigger/delete click fallback.
- `server.js`: normalized/defaulted `ticker` and `activeOverlays.ticker`; normalized/mirrored `assetsConfig.channelLogoUrl`.
- Checks run: `node --check server.js` and inline `index.html` script check passed. Full live OBS/phone smoke test not completed in this environment.

## Agent Rules for Future Edits
- **Read this file first** before opening `server.js`, `index.html`, or `electron-main.js`.
- Inspect only relevant sections; avoid full-file rereads unless necessary.
- Preserve OBS anti-flicker design: persistent layer elements, targeted DOM updates for clock, and avoid reloading media nodes on unrelated rerenders.
- Keep server authoritative for clock/overlay state; client should mirror but not fight server state.
- When changing state shape, update normalization/mirroring in both `server.js` and `index.html`.
- Before finishing a task: update this file (Completed/Pending + File Map/API/state notes if changed) and note any uncommitted/risky areas.
