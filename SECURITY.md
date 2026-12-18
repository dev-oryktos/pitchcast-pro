# Security Policy

Thanks for helping keep PitchCast Pro safe. This is a local broadcast tool: it runs a
server on `0.0.0.0:3000` so a phone on your LAN can control the overlay, and it accepts
local media uploads. Please treat it as software for trusted networks only.

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Instead:

1. Use GitHub's private vulnerability reporting: open the repository's **Security** tab →
   **Report a vulnerability** (private security advisory), if enabled for this repo.
2. If private reporting is unavailable, email **dev-oryktos@users.noreply.github.com**
   with the subject `PitchCast Pro security report`.
3. Include as much detail as you can:
   - affected version / platform and how you obtained the build
   - step-by-step reproduction or a proof-of-concept
   - impact (what an attacker could read, change or disrupt)
   - suggested fix, if you have one
4. Please give maintainers a reasonable window to investigate and release a fix before
   disclosing the issue publicly. You are welcome to request credit in the advisory.

You should receive an acknowledgement within a few days; timelines are best-effort
because this is a volunteer-maintained open-source project.

## Safe-use notes

- The server binds to all interfaces (`http://<LAN-IP>:3000`) and has **no built-in
  authentication** by design. Only expose it on a trusted LAN; do not port-forward it
  to the public internet.
- Assets uploaded through `/api/assets` are limited to 25 MB and to supported media
  types, but you should still review what you load into a live broadcast.
- Keep your OS, Node.js, Electron runtime and OBS installation up to date.
- Back up `match_state.json` and your `assets/` directory before updates or shows.
- Windows and macOS release builds may be unsigned; only run binaries from this
  repository's releases or builds you made yourself.

## Disclaimer of warranties & limitation of liability

PitchCast Pro is provided **"AS IS"** under the **MIT License**, without warranty of
any kind, express or implied. The authors and maintainers are **not liable** for any
claim, damages, data loss, stream downtime, security incidents, or other liability —
including exploits carried out manually or with automated / AI-assisted tools —
arising from the use of this software.

You are solely responsible for securing your local network, the LAN-exposed server at
`http://<LAN-IP>:3000`, your backups, and the builds you choose to run. Use at your
own risk.
