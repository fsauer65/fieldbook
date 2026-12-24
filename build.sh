#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test "$(uname -sm)" = "Darwin arm64" || { echo 'Use an Apple silicon Mac in native mode.'; exit 1; }
case "${1:-full}" in full|--smoke) mode=${1:-full};; *) echo 'Usage: bash build.sh [--smoke]'; exit 2;; esac
if test -f runtime/.mode && test "$(cat runtime/.mode)" != "$mode"; then
 echo 'Use a separate clean checkout for smoke and full builds.'; exit 1
fi
mkdir -p dist/Archives runtime
free=$(df -k . | awk 'END {print $4}')
need=20
if test "$mode" = full; then need=180; fi
available=$((free + $(du -sk dist/Archives | cut -f1)))
if (( available < need*1048576 || free < 10*1048576 )); then
 echo "Insufficient space. Budget at least $need GiB including existing archives. Larger regions need extra space."; exit 1
fi
echo "$mode" >runtime/.mode
export FIELD_ARCHIVES="$PWD/dist/Archives"
source scripts/prepare.sh
source scripts/bootstrap.sh
source scripts/map-build.sh
source scripts/library-build.sh
runtime/reader/bin/python3 -IB tests/guard_test.py
runtime/reader/bin/python3 -IB tests/vector_test.py
"$node" --test tests/*.test.js
if test -e dist/Fieldbook.app; then mv dist/Fieldbook.app ".build/Fieldbook-$(date +%s).app"; fi
bash scripts/package.sh
echo 'Ready. Copy dist/Fieldbook.app and dist/Archives together.'
