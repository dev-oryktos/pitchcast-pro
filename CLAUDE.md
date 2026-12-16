# CLAUDE.md

## Project context (read first)
- Always read `PROGRESS.md` first before exploring source files.
- Only inspect specific sections of `server.js`, `index.html`, or `electron-main.js` relevant to the requested change.

## Working rules
- Preserve OBS anti-flicker behavior (persistent layers, DOM-only clock updates, no unnecessary media reloads).
- Keep server-authoritative clock and overlay/event state.
- When changing state shape, update normalization/mirroring in both `server.js` and `index.html`.

## Required end-of-session update
- Always update `PROGRESS.md` before finishing any session:
  - Completed Milestones
  - File Map (if changed)
  - Pending Tasks
