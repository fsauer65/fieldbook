#!/bin/bash
# Run after starting a standalone Wikipedia vector job. Wait read-only until complete.
set -eu
cd "$(dirname "$0")/.."
root="${FIELD_ARCHIVES:-dist/Archives}"
py=runtime/reader/bin/python3
wiki=("$root"/wikipedia_en_all*.zim)
[[ ${#wiki[@]} -eq 1 && -f "${wiki[0]}" ]]
folder="$root/Vectors/${wiki[0]##*/}"
snapshot="${1:-$folder}"
"$py" -IB scripts/compare-search.py "$snapshot" "${wiki[0]}" --gpu --wait-for "$folder/state.json"
"$py" -IB scripts/compare-search.py "$snapshot" "${wiki[0]}" --gpu --disasters
"$py" -IB clustered.py "$root"
echo 'Clustered indexes ready.'
