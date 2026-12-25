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
# Benchmark errors should not suppress production index creation.
benchmark(){
 if ! "$py" -IB scripts/compare-search.py "$snapshot" "${wiki[0]}" --gpu "$@"; then
  echo "Benchmark unavailable. Checking production cursor before clustering." >&2
 fi
}
benchmark --wait-for "$folder/state.json"
"$py" -IB -c 'import json,sys,time
while True:
    with open(sys.argv[1]) as f:s=json.load(f)
    if s["cursor"]==s["total"] and s["count"]>0:break
    time.sleep(60)' "$folder/state.json"
benchmark --disasters
"$py" -IB clustered.py "$root"
"$py" -IB scripts/release-search.py "$root" --only wikipedia_en_all
echo 'Clustered indexes ready.'
