#!/bin/sh
set -eu
cd "$(dirname "$0")"
app=Fieldbook.app
if [ "$(uname -m)" = x86_64 ]; then app='Fieldbook Intel.app'; fi
exec "../$app/Contents/Resources/app/core/runtime/reader/bin/python3" -IB prepare-drive.py "$@"
