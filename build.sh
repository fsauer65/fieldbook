#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test "$(uname -sm)" = "Darwin arm64" || { echo 'Use an Apple silicon Mac in native mode.'; exit 1; }
case "${1:-full}" in full|--smoke) mode=${1:-full};; *) echo 'Usage: bash build.sh [--smoke]'; exit 2;; esac
if test -f runtime/.mode && test "$(cat runtime/.mode)" != "$mode"; then
 echo 'Use a separate clean checkout for smoke and full builds.'; exit 1
fi
for path in .build runtime dist dist/Archives; do
 if test -L "$path"; then echo "Refusing linked build directory: $path"; exit 1; fi
done
mkdir -p dist/Archives runtime
free=$(df -k . | awk 'END {print $4}')
need=20
if test "$mode" = full; then need=280; fi
available=$((free + $(du -sk dist/Archives | cut -f1)))
if (( available < need*1048576 || free < 10*1048576 )); then
 echo "Insufficient space. Budget at least $need GiB including existing archives. Larger regions need extra space."; exit 1
fi
echo "$mode" >runtime/.mode
export FIELD_ARCHIVES="$PWD/dist/Archives"
source scripts/prepare.sh
source scripts/bootstrap.sh
source scripts/map-build.sh
if test "$mode" = full; then "$py" -B scripts/satellite.py "$b/nasa" "$FIELD_ARCHIVES"; fi
if test "$mode" = full; then
 bash scripts/nationwide.sh
 "$py" -B scripts/businesses.py "$FIELD_ARCHIVES" "$b/us-maps"
fi
source scripts/library-build.sh
runtime/reader/bin/python3 -IB tests/guard_test.py
runtime/reader/bin/python3 -IB tests/medication_test.py
runtime/reader/bin/python3 -IB tests/sections_test.py
runtime/reader/bin/python3 -IB tests/maps_test.py
runtime/reader/bin/python3 -IB tests/routing_storage_test.py
runtime/reader/bin/python3 -IB tests/naip_bulk_test.py
"$py" -B tests/cleanup_test.py
"$py" -B tests/sentinel_test.py
runtime/reader/bin/python3 -IB tests/vector_test.py
runtime/reader/bin/python3 -IB tests/nearby_test.py
runtime/reader/bin/python3 -IB tests/business_test.py
FIELD_GPU=0 runtime/reader/bin/python3 -IB tests/cluster_test.py
bash scripts/test-suite.sh "$node"
if test -e dist/Fieldbook.app; then mv dist/Fieldbook.app ".build/Fieldbook-$(date +%s).app"; fi
bash scripts/package.sh
if test "$mode" = full; then "$py" -B scripts/portable-library.py "$PWD/dist"; fi
if test "$mode" = full; then
 "$py" -u -B scripts/sentinel.py "$b/sentinel" "$FIELD_ARCHIVES"
 if test "$("$py" -B scripts/regions.py | wc -w)" -eq 51; then
  "$py" -B scripts/finish-volume.py "$PWD" --checkout
 else
  codesign --verify --deep --strict dist/Fieldbook.app
  "$node" scripts/check-addresses.mjs dist/Fieldbook.app
  "$node" scripts/check-medication.cjs dist/Fieldbook.app "$FIELD_ARCHIVES"
  "$py" -B scripts/cleanup.py
 fi
 if test "${FIELD_KEEP_BUILD_CACHE:-0}" != 1; then
  "$py" -B scripts/cleanup.py --finish-build
 fi
fi
echo 'Ready. Copy dist/Fieldbook.app and dist/Archives together. Include dist/Phone Library when present.'
