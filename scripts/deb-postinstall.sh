#!/bin/bash
# Clean up stale per-user AppImage launchers left by older PitchCast Pro releases.
# A user-local desktop entry overrides /usr/share/applications/pitchcast-pro.desktop
# and fails on Linux systems without libfuse2, so drop any that still run an AppImage.
for home_dir in /home/* /root; do
  entry="$home_dir/.local/share/applications/pitchcast-pro.desktop"
  if [ -f "$entry" ] && grep -qiE '^[[:space:]]*Exec=.*\.AppImage' "$entry"; then
    rm -f "$entry"
    user_name=$(basename "$home_dir")
    su -s /bin/sh "$user_name" -c 'update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true' 2>/dev/null || true
  fi
done

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
