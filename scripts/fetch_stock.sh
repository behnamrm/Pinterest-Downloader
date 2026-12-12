#!/usr/bin/env bash
# Downloads the free stock clips used in the Chrome Web Store screenshots and
# extracts still frames into scripts/assets/stock/ (git-ignored).
#
# Source: Mixkit (https://mixkit.co), Stock Video Free License —
# free for commercial use, no attribution required. The raw files are not
# redistributed in this repository; run this script to fetch them.
#
# Usage: scripts/fetch_stock.sh   (needs curl + ffmpeg)
set -euo pipefail
cd "$(dirname "$0")"
OUT=assets/stock
mkdir -p "$OUT"

# slug | still frame time (s)
CLIPS=(
  "pouring-coffee-grounds-into-a-chemex-filter-100343|4"
  "pink-flowers-wave-in-the-breeze-1168|4"
  "waterfall-between-green-hills-100174|4"
  "a-young-woman-delicately-applies-a-beauty-face-cream-to-51185|6"
  "pan-from-pumpkins-to-autumn-pie-101576|9"
  "happy-woman-walking-on-the-beach-1213|4"
  "hands-wrapping-a-christmas-gift-101674|4"
  "young-woman-singing-in-the-kitchen-101072|4"
)

for entry in "${CLIPS[@]}"; do
  slug=${entry%%|*}; t=${entry##*|}; id=${slug##*-}
  if [ ! -f "$OUT/$id.mp4" ]; then
    page=$(curl -fsSL "https://mixkit.co/free-stock-video/$slug/")
    url=$(printf '%s' "$page" | grep -oE '"contentUrl":"[^"]+' | head -1 | cut -d'"' -f4)
    [ -n "$url" ] || { echo "no video url for $slug" >&2; exit 1; }
    curl -fsSL "$url" -o "$OUT/$id.mp4"
  fi
  ffmpeg -v error -y -ss "$t" -i "$OUT/$id.mp4" -frames:v 1 -vf scale=540:-2 -q:v 3 "$OUT/$id.jpg"
  echo "ok $id"
done

# Short, small clip for the popup's preview player.
ffmpeg -v error -y -ss 2 -t 18 -i "$OUT/1168.mp4" -an -vf scale=360:-2 -c:v libx264 -crf 32 -pix_fmt yuv420p "$OUT/preview.mp4"
echo "stock assets in scripts/$OUT"
