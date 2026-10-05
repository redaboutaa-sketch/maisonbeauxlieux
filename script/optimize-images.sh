#!/usr/bin/env bash
set -euo pipefail
for source in client/public/images/*.png; do
  target="${source%.png}"
  magick "$source" -strip -quality 82 "$target.webp"
  magick "$source" -resize 640x -strip -quality 82 "$target-640.webp"
  printf '%s: %s → %s bytes (640 px: %s)\n' \
    "$(basename "$source")" "$(stat -c '%s' "$source")" \
    "$(stat -c '%s' "$target.webp")" "$(stat -c '%s' "$target-640.webp")"
done
