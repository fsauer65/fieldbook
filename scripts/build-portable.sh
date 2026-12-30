#!/bin/bash
# Developer build on macOS. Requires CMake, Ninja and the relocated Intel router.
set -euo pipefail
cd "$(dirname "$0")/.."
test -x .build/intel-valhalla-probe/standalone/valhalla_service
python3 scripts/fetch-portable.py
bash scripts/build-router.sh
python3 scripts/build-whisper.py mac-arm64
python3 scripts/build-whisper.py mac-x64
build="$PWD/.build/portable"
mkdir -p "$build/llama-src"
tar xf "$build/b13669.tar.gz" -C "$build/llama-src" --strip-components=1
case "$(uname -m)" in
  arm64) go_archive=go.tar.gz ;;
  x86_64) go_archive=go-darwin-amd64.tar.gz ;;
  *) echo 'A Mac build host is required' >&2; exit 1 ;;
esac
tar xf "$build/$go_archive" -C "$build"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 GOCACHE="$PWD/.build/go-cache" \
  "$build/go/bin/go" build -trimpath -ldflags="-H=windowsgui" -o "$build/FieldbookStartup.exe" scripts/windows/startup.go
GOOS=windows GOARCH=arm64 CGO_ENABLED=0 GOCACHE="$PWD/.build/go-cache" \
  "$build/go/bin/go" build -trimpath -ldflags="-H=windowsgui" -o "$build/FieldbookStartup-arm64.exe" scripts/windows/startup.go
# Completion reads local models. Avoid linking the Intel CLI to host ARM Homebrew.
cmake -S "$build/llama-src" -B "$build/llama-build" -G Ninja \
 -DLLAMA_OPENSSL=OFF \
 -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES=x86_64 -DCMAKE_OSX_DEPLOYMENT_TARGET=13.5 \
 -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_METAL=OFF -DGGML_ACCELERATE=OFF \
 -DGGML_AVX=OFF -DGGML_AVX2=OFF -DGGML_FMA=OFF -DGGML_F16C=OFF -DGGML_OPENMP=OFF \
 -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_SERVER=OFF -DLLAMA_BUILD_MTMD=ON \
 -DGGML_BLAS=ON -DGGML_BLAS_VENDOR=Apple
cmake --build "$build/llama-build" --target llama-completion llama-mtmd-cli --parallel 2
python3 scripts/package-portable.py "${1:?Link-free Apple silicon template required}" "${2:?New destination required}"
