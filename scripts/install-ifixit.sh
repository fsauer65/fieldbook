#!/bin/bash
set -euo pipefail
export FIELD_ARCHIVES="${1:?archive folder required}"
bash scripts/download.sh "$FIELD_ARCHIVES" repair
name=ifixit_en_all_2026-12.zim
py=runtime/reader/bin/python3
echo 'iFixit downloaded. Building offline search…'
"$py" -IB scripts/vectors.py "$FIELD_ARCHIVES" --only "$name"
echo 'iFixit · finishing search…'
"$py" -IB clustered.py "$FIELD_ARCHIVES" "$name"
