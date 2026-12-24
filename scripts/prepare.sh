#!/bin/bash
# Invoked from build.sh.
set -euo pipefail
b=.build
py=.build/python/bin/python3
mkdir -p "$b" runtime/magnet
unset FIELD_INDEX BUILD_DIR PYTHONHOME PYTHONPATH
fetch_asset(){
  if ! test -s "$b/$2"; then
    curl --retry 3 -fsSL "$1" -o "$b/$2.partial"
    mv "$b/$2.partial" "$b/$2"
  fi
}
