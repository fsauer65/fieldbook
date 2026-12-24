#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [ ! -d dist/Fieldbook.app ]; then
 echo "Build Fieldbook with bash build.sh first."
 exit 1
fi
exec open dist/Fieldbook.app
