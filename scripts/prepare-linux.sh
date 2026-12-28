#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo "Unsupported Linux CPU." >&2; exit 1 ;;
esac
exec "../Runtime/linux-$arch/resources/app/core/runtime/reader/bin/python3" -IB prepare-drive.py "$@"
