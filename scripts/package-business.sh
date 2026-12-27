#!/bin/bash
set -eu
core=$1
modules=$2
mkdir -p "$core/runtime/business"
cp -R "$modules/osmium" "$modules"/osmium-*.dist-info "$core/runtime/business/"
find "$core/runtime/business" -name '*.pyc' -delete
test -f "$core/runtime/business/osmium/_osmium.cpython-312-darwin.so"
