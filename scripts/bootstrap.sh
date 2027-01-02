fetch_asset https://github.com/astral-sh/python-build-standalone/releases/download/20250612/cpython-3.12.11%2B20250612-aarch64-apple-darwin-install_only.tar.gz python.tgz
fetch_asset https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-darwin-arm64.zip electron.zip
fetch_asset https://nodejs.org/dist/v24.24.0/node-v24.24.0-darwin-arm64.tar.gz node.tgz
fetch_asset https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/raw/main/LICENSE Qwen-LICENSE
fetch_asset https://registry.npmjs.org/geomagnetism/-/geomagnetism-0.2.0.tgz wmm.tgz
(
 cd "$b"
 echo 'c6d4843e8af496f034176908ae3384556680284653a4bff45eff07e43fe4ae34  python.tgz' | shasum -a 256 -c -
 echo '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e  electron.zip' | shasum -a 256 -c -
 echo 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14  node.tgz' | shasum -a 256 -c -
 test "$(openssl dgst -sha512 -binary wmm.tgz | openssl base64 -A)" = "dO8HJrXqah244nMe+pU5m52L90SMoi4lDA0AV3xunRxogloYV+s3aYWCW72VMMfiYis+YSAlhoKktw8aLMiJbw=="
 if ! test -f .tools-ready; then
  ditto -xk electron.zip electron
  tar xzf node.tgz
  tar xzf python.tgz
  touch .tools-ready
 fi
)
if [[ "${FIELD_METAL:-0}" = 1 && ! -d .build/metal/mlx ]]; then bash scripts/install-metal.sh; fi
states=$("$py" scripts/regions.py)
if [[ "$mode" = --smoke && "$(echo "$states" | wc -w)" -eq 51 ]]; then states=rhode-island; fi
node="$b/node-v24.24.0-darwin-arm64/bin/node"
bash scripts/setup.sh
tar xzf "$b/wmm.tgz" -C runtime/magnet --strip-components 1
if ! test -e "$b/.deps-ready"; then
 "$py" -m pip install --only-binary=:all: --target "$b/modules" -r scripts/requirements.txt
 "$py" -m pip install --only-binary=:all: --target "$b/nav" pyvalhalla==3.9.3
 "$py" -m pip install --only-binary=:all: --no-deps --target runtime/embedders -r scripts/embedding-requirements.txt
 touch "$b/.deps-ready"
fi
if ! test -d "$b/modules/zstandard"; then
 "$py" -m pip install --only-binary=:all: --target "$b/modules" zstandard==0.25.0 pyshp==2.3.1
fi
PY="$py" bash scripts/reader.sh
export PYTHONPATH="$PWD/$b/nav:$PWD/$b/modules"
export PYTHONDONTWRITEBYTECODE=1

if ! runtime/reader/bin/python3 -IB -c 'import sys; sys.path.insert(0,"runtime/bulk"); import rasterio,numpy,PIL.Image' 2>/dev/null; then
 "$py" -m pip install --only-binary=:all: --target runtime/bulk --upgrade rasterio==1.4.3 numpy==2.2.6 Pillow==11.3.0
fi

export PYTHONPATH="$PYTHONPATH:$PWD/runtime/bulk"
