#!/bin/bash
set -eu
cd "$(dirname "$0")"
# Only check the expected image, never arbitrary paths from a checksum file.
expected=$(awk 'NF==2 && $2=="Fieldbook.dmg" {print $1}' Fieldbook.sha256)
if ! [[ "$expected" =~ ^[a-f0-9]{64}$ ]]; then
  echo 'Invalid Fieldbook.sha256 file.' >&2
  exit 1
fi
echo 'Reading Fieldbook.dmg. This may take a few minutes on USB.'
printf '%s  Fieldbook.dmg\n' "$expected" | /usr/bin/shasum -a 256 -c -
echo 'Image matches this copy of Fieldbook.sha256.'
