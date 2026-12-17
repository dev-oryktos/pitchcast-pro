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
- [x] Scorebug away-team binding, full-width centered Match Stats Card, and Premier League-style wave lineup reveal (GK → DEF → MID → FWD → bench/coach, incl. simultaneous `mode-both` comparison) implemented in `index.html`.
- [x] Saved Preset Trigger/Delete double-dispatch fixed and full broadcast overlay suite added (channel bug + LIVE badge, 2nd-yellow→red, offside, replay wipe, matchday intro, referee, fixtures, form, standings).

## Pending / Next Tasks
- [ ] **Validate current uncommitted fixes in a real OBS/phone session** (repo source, not old installed deb): home/away lineup pitch cards, saved preset one-click trigger, theme differences across all overlays/cards, stats bars + possession auto-balance, 3-row ticker show/hide, channel logo placement, logo flicker.
- [ ] Rebuild Linux package from latest fixed code and reinstall cleanly (user must `sudo` purge old package/remove `/opt/PitchCast Pro` leftovers before install).
- [ ] Verify release workflow (`.github/workflows/release.yml`) still matches desired artifact names and tag flow; push/tag `v1.0.0` only when release contents are intentional.
- [ ] Set `desktopName` and/or Electron Builder Linux desktop metadata (`linux.desktopName` / `syncDesktopName: true` as appropriate) for better GNOME dock/window grouping.
- [ ] Commit/push validated fixes (no AI/model attribution).

## Latest uncommitted changes (local)
- `index.html`: broadcast overlay polish/refactor (no IDs, `data-*` attrs, WS/BroadcastChannel payloads, REST endpoints, or core JS flow renamed/removed): scorebug now renders explicit home/away blocks (away binds to away state only), kit stripes sit flush at the bottom, red-card ticks render only when count > 0, and scorebug shadow is softened for transparent OBS; 3D lineup pitch spacing/perspective/padding adjusted, jerseys use a subtle gradient/collar/highlight, bench row contrast tightened, and manager falls back to `TBD` when empty; goal banner uses a dark metallic right-side gradient with a team-color seam and tighter score/minute alignment; card slate is shrink-wrapped with a 3D beveled card face and centered copy; Saved Presets panel is a responsive card grid with type badges, duplicate-title suppression, and safer Trigger/Delete actions.
- `server.js`: normalized/defaulted `ticker` and `activeOverlays.ticker`; normalized/mirrored `assetsConfig.channelLogoUrl`.
- Checks run: inline `index.html` script syntax check passed (`node --check` on extracted script); local smoke server returned `200` for `/` and `/?obs=1`. Full live OBS/phone visual validation still not completed in this environment.

## Agent Rules for Future Edits
- **Read this file first** before opening `server.js`, `index.html`, or `electron-main.js`.
- Inspect only relevant sections; avoid full-file rereads unless necessary.
- Preserve OBS anti-flicker design: persistent layer elements, targeted DOM updates for clock, and avoid reloading media nodes on unrelated rerenders.
- Keep server authoritative for clock/overlay state; client should mirror but not fight server state.
- When changing state shape, update normalization/mirroring in both `server.js` and `index.html`.
- Before finishing a task: update this file (Completed/Pending + File Map/API/state notes if changed) and note any uncommitted/risky areas.

## This session — scorebug / stats / lineup wave update (uncommitted)
- `index.html` (main `<style>` block, appended so it wins the cascade):
  - Scorebug: clean drop shadow + hairline box-shadow, rounded clipped shell, flush 4px bottom kit bar, conditional card ticks, right-aligned away `.sb-info`/`.sb-cards`.
  - Stats card: 1180px centered broadcast card, team dots/labels, tabular possession + mirrored stat bars with a center divider.
  - Lineups: pitch tilt/padding tweaks, `plWaveIn` / `plGkPop` keyframes, positional wave classes (`wave-gk`/`wave-def`/`wave-mid`/`wave-fwd`), larger jersey/plate styling, bench delayed to 2.2s.
  - Compatibility rules added after the supplied CSS so existing `playerOut` / `subsOut` exit animations still override the reveal rules (including `mode-both`), and the theme `border-color` rules don't wash out the stats card's accent top stripe.
- `index.html` (OBS graphics JS):
  - `gfxScorebug()` now renders explicit home/away blocks bound to their own state (away uses `teamNames.away` / `away.name` / `abbrev('away')` / `badge('away')` / `kit('away')` / `scores.away`), with yellow+red card ticks (max 5) and preserved `obs-period-text` / `obs-clock-text` / `obs-stop-text` IDs.
  - `statBarRow()` / `gfxStats()` now emit the centered layout markup (team dots, mirrored bars with divider, period pill).
  - `waveInfo()` added; `lineupPlayers()` assigns positional wave classes and `--wave-delay` (GK 350ms, DEF 750ms, MID 1250ms, FWD 1750ms + 65ms stagger); `lineupTeam()` uses `FORMATION` pill, full league label (incl. UCL), and `TBD` coach fallback.
- Preserved: all element IDs, `data-*` attributes, tabs/modals, REST endpoints, WS/BroadcastChannel payloads, FC/EA lower-third system (`fc-dock`, `fc-card`, `gfxGoal`, `gfxCard`, `gfxSub`), and all required helpers (`esc`, `kit`, `badge`, `abbrev`, `formationFor`, `patternFor`, `managerName`, `roster`, `benchRoster`, `overlayExitClass`).
- Checks: inline script `node --check` passed; CSS braces balanced (631/631); stubbed render smoke test passed for scorebug side-binding, wave classes/delays, and stats markup. Live OBS visual validation still pending.

## This session — preset trigger fix + broadcast overlay suite (uncommitted)
- `index.html` preset fix:
  - Removed the duplicate `[data-trigger-preset]` / `[data-delete-preset]` branches from the global `document` click listener in `wireDirector()`; the `#preset-list` delegated listener is now the sole handler, so a Trigger click no longer fires twice.
  - `triggerCustomOverlay()` now mirrors the payload into BOTH `activeOverlayTriggers.lowerThird` and `activeOverlays.lowerThird` before `sync.trigger()`.
  - `gfxLowerThirdLayer()` renders whenever an overlay object exists, regardless of `exiting:false`/undefined, with a guarded `activeOverlays.lowerThird` fallback.
- `index.html` broadcast CSS (appended inside main `<style>`): top-right `.channel-bug` + animated `.live-pill`, `.fc-card.is-double-yellow` morph + `.fc-dual-badges`, `.offside-banner` flag sweep, full-screen `.replay-wipe`, `.matchday-slate` intro, and `.bc-card-slate` referee/fixtures/form/standings slates. Added `#layer-channelbug{z-index:40}` / `#layer-replay{z-index:90}` so high-z graphics aren't trapped by `#layer-event`.
- `index.html` overlay JS: added `gfxChannelBug`, `gfxDoubleYellow`, `gfxOffside`, `gfxReplayWipe`, `gfxMatchdayIntro`, `gfxReferee`, `gfxFixtures`, `gfxTeamForm`, `gfxStandings`, plus `gfxReplayLayer`/`gfxChannelBugLayer`. Extended `gfxEvent()` routing (incl. `secondYellow` card flag, direct arrays or `.list` / `.rows` payloads, and `.home` / `.away` form payloads), used the `matchday` exit key for the intro slate, and extended `renderObs()` to paint the two new persistent layers.
- `index.html` Director: new "Broadcast graphics suite" panel in the Events tab with one-tap buttons and editable data fields (`#bc-*`), plus `triggerBroadcastOverlay()`, `toggleChannelBug()`, `bcVal()`/`bcLines()`. `openRosterEventModal()` gained an optional `presetReason` argument; `triggerCard()` sets `secondYellow` when the reason is "2nd Yellow". `clearOverlays()` and client defaults now include the new keys.
- `index.html` OBS DOM: added `#layer-channelbug` and `#layer-replay` (existing layer IDs untouched). All existing IDs, `data-*` attrs, tabs/modals, REST/WS payloads, FC/EA lower-third system and required helpers preserved.
- `server.js`: extended `EVENT_OVERLAY_KEYS`, `applyMessage` event clear keys, and default `activeOverlayTriggers` with `offside/replay/matchday/referee/fixtures/form/standings/channelBug` so server-authoritative auto-clear and state mirroring cover the new overlays.
- Follow-up (user reported no visible triggers + automatic score bump):
  - Added all nine broadcast triggers to the Director **One-tap event graphics** grid and to the Phone remote **Broadcast graphics** section, so they are visible without opening the detailed sub-panel.
  - Extended `handleEventName()` to route the new names through `triggerBroadcastOverlay()` / `toggleChannelBug()`.
  - `bcLines()` / form parsing now fall back to sample data when the Director-only `#bc-*` fields are absent (phone quick triggers).
  - Removed the duplicate direct `onclick` for `[data-phone-event]`; only the delegated document listener remains.
  - `triggerGoal()` no longer mutates `state.scores` — score changes are manual via the score inputs / phone steppers only.
- Checks: inline script `node --check` passed; `node --check server.js` passed; CSS braces balanced (695/695); `git diff --check` clean; stubbed render smoke test passed for all nine new renderers, event routing, lowerThird rendering with `exiting:false`/undefined, and preset state-map writes; routing smoke confirmed goal leaves score unchanged and all nine new events route from Director/Phone names; local server smoke returned `200` for `/`, `/?obs=1`, `/api/state`, `/healthz` and confirmed new trigger keys are present. Live OBS visual validation still pending.

## Operational note
- If triggers are missing in the running app, it is likely the old installed package/deb or a cached browser source. Run from repo source (`npm start` → `http://localhost:3000/`) and hard-refresh Director/Phone/OBS browser sources.
