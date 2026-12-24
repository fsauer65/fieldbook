#!/bin/bash
set -eu
p="$(cd "$(dirname "$PY")/.." && pwd -P)"
r=runtime/reader
mkdir -p "$r/bin" "$r/lib/python3.12"
cp -L "$PY" "$r/bin/python3"
cp "$p/lib/libpython3.12.dylib" "$r/lib/"
rsync -a --exclude site-packages --exclude __pycache__ "$p/lib/python3.12/" "$r/lib/python3.12/"
cp -R "${BUILD_DIR:-.build}"/modules/libzim* "$r/lib/python3.12/"
"$r/bin/python3" -IB -c 'import libzim'
