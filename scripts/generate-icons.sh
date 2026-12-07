#!/usr/bin/env bash
# Regenerates all Web, PWA, Tauri, and Android mipmap icons from a square source PNG.
# Requires ImageMagick (`convert`).
set -euo pipefail

SRC="${1:-apps/web/public/brand/qurvanta-logo.png}"
if [[ ! -f "$SRC" ]]; then
  echo "Source logo not found: $SRC" >&2
  exit 1
fi

mkdir -p apps/web/public/icons apps/web/public/brand src-tauri/icons

for sz in 16 32 48 180 192 512; do
  convert "$SRC" -resize "${sz}x${sz}" "apps/web/public/icons/icon-${sz}.png"
done
convert "$SRC" -define icon:auto-resize=64,48,32,16 apps/web/public/favicon.ico
cp apps/web/public/favicon.ico src-tauri/icons/icon.ico

convert "$SRC" -resize 32x32 src-tauri/icons/32x32.png
convert "$SRC" -resize 128x128 src-tauri/icons/128x128.png
convert "$SRC" -resize 256x256 src-tauri/icons/128x128@2x.png
convert "$SRC" -resize 512x512 src-tauri/icons/icon.png

declare -A MIPMAPS=(
  [mdpi]=48
  [hdpi]=72
  [xhdpi]=96
  [xxhdpi]=144
  [xxxhdpi]=192
)
for density in "${!MIPMAPS[@]}"; do
  sz="${MIPMAPS[$density]}"
  dir="src-tauri/android-templates/res/mipmap-${density}"
  mkdir -p "$dir"
  convert "$SRC" -resize "${sz}x${sz}" "$dir/ic_launcher.png"
  convert "$SRC" -resize "${sz}x${sz}" "$dir/ic_launcher_round.png"
  convert "$SRC" -resize "${sz}x${sz}" "$dir/ic_launcher_foreground.png"
done

echo "✓ Regenerated all QURVANTA icons from $SRC"
