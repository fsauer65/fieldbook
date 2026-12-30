#!/bin/bash
# Intel Valhalla has no current Python wheel. Build a small pipe-based actor
# against the same protobuf ABI as the portable Intel command-line router.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$PWD
mkdir -p .build/resident
cd .build/resident
fetch(){
  if [[ ! -f "$1" ]]; then
    curl -fsSL --retry 3 "$2" -o "$1.part"
    mv "$1.part" "$1"
  fi
  echo "$3  $1" | shasum -a 256 -c -
}
fetch src.tar.gz https://files.pythonhosted.org/packages/17/5d/c0eaeb904c78f639f2d33252287d9664647807683a5953d0a2518bd5c421/pyvalhalla-3.9.3.tar.gz 24a593d1b427e33c60e9a41d80ab8d480302086a93b6626f9bf5997f99f8b4ab
fetch mm-intel.tar.bz2 https://micro.mamba.pm/api/micromamba/osx-64/2.10.0 535116f6c9ef426f43ca9500615954951fc6f0664f98d43f0d20bc02d6ee8acf
tar -xjf mm-intel.tar.bz2 bin/micromamba
export MAMBA_ROOT_PREFIX="$PWD/cache"
if ! cmp -s "$repo/scripts/router-osx64.lock" installed.lock; then
  bin/micromamba create --no-rc -y --platform osx-64 -p "$PWD/sdk" -f "$repo/scripts/router-osx64.lock"
  cp "$repo/scripts/router-osx64.lock" installed.lock
fi
mkdir -p src
tar xzf src.tar.gz -C src --strip-components=1
export PATH="$PWD/sdk/bin:$PATH" CMAKE_PREFIX_PATH="$PWD/sdk" PKG_CONFIG_PATH="$PWD/sdk/lib/pkgconfig"
cp "$repo/scripts/router-worker.cc" src/src/valhalla_service.cc
cmake -S src -B native -G Ninja -DCMAKE_OSX_ARCHITECTURES=x86_64 \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=13.5 -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_CXX_FLAGS_RELEASE="-O1 -DNDEBUG" -DCMAKE_C_FLAGS_RELEASE="-O1 -DNDEBUG" \
  -DENABLE_HTTP=OFF -DENABLE_SERVICES=OFF -DENABLE_DATA_TOOLS=OFF -DENABLE_TESTS=OFF \
  -DENABLE_GEOTIFF=OFF -DENABLE_PYTHON_BINDINGS=OFF -DENABLE_SINGLE_FILES_WERROR=OFF
ninja -C native -j4 valhalla_service
