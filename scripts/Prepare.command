#!/bin/sh
set -eu
cd "$(dirname "$0")"
app=../Fieldbook.app/Contents/Resources/app
if [ "$(/usr/bin/uname -m)" = x86_64 ]; then
  app=../Runtime/mac-x64/resources/app
fi
exec "$app/core/runtime/reader/bin/python3" -IB init.py "$@"
