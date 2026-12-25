#!/bin/bash
# Called by the full build. May also run by itself after bootstrapping Fieldbook.
set -euo pipefail
cd "$(dirname "$0")/.."
cache="${BUILD_DIR:-.build}/us"
python="${BUILD_DIR:-.build}/python/bin/python3"
dest="${FIELD_ARCHIVES:-dist/Archives}/US"
mkdir -p "$cache" "$dest"
"$python" -B scripts/us-download.py "$cache"
"$python" -B scripts/us-ranges.py "$cache" "$dest"
if ! test -s "$dest/places.sqlite" || ! test -f "$dest/.places-v2"; then
 if ! test -s "$cache/places.zip"; then
  curl --retry 4 -fsSL https://download.geonames.org/export/dump/US.zip -o "$cache/places.part"
  unzip -tq "$cache/places.part"
  mv "$cache/places.part" "$cache/places.zip"
 fi
 "$python" -B scripts/us-places.py "$cache" "$dest"
 touch "$dest/.places-v2"
fi
if ! test -s "$dest/stores.sqlite"; then
 "$python" -B scripts/us-stores.py "$cache" "$dest"
fi
if ! test -s "$dest/.nad-imported"; then
 curl --retry 4 -fsSL https://www.7-zip.org/a/7z2501-mac.tar.xz -o "$cache/seven.tar.xz"
 (cd "$cache" && echo '26aa75bc262bb10bf0805617b95569c3035c2c590a99f7db55c7e9607b2685e0  seven.tar.xz' | shasum -a 256 -c - && tar -xf seven.tar.xz 7zz)
 if ! test -s "$cache/nad-txt.zip"; then
  curl --retry 4 -fsSL -C - 'https://data.transportation.gov/api/views/fc2s-wawr/files/596a301b-d548-4589-8c63-6b6a8dc34f30?download=true' -o "$cache/nad.part"
  test "$(stat -f %z "$cache/nad.part")" = 8477543836
  mv "$cache/nad.part" "$cache/nad-txt.zip"
 fi
fi
"$python" -B scripts/us-points.py "$cache" "$dest"
source scripts/detail-build.sh
"$python" -B scripts/us-report.py "$dest"
