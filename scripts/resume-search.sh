#!/bin/bash
# Resume a partial release alongside a live archive on the same APFS volume.
set -eu
export FIELD_ARCHIVES="${1:?Archives directory}"
stage="${2:?isolated staging directory}"
case "$FIELD_ARCHIVES" in /*) ;; *) echo "Use an absolute Archives path"; exit 1;; esac
py=runtime/reader/bin/python3
metal="${BUILD_DIR:-$FIELD_ARCHIVES/../.FieldbookBuild/work/build}/metal"
if [[ -d "$metal/mlx" ]]; then export FIELD_MLX_DIR="${FIELD_MLX_DIR:-$metal}"; fi
if [[ -d "${FIELD_MLX_DIR:-.build/metal}/mlx" && -d "${FIELD_MLX_DIR:-.build/metal}/onnx" ]]; then
 export FIELD_METAL="${FIELD_METAL:-1}" FIELD_GPU_BATCH="${FIELD_GPU_BATCH:-16}"
fi
mkdir -p "$stage/Vectors"
if [[ "${FIELD_SEARCH_LOCKED:-0}" != 1 ]]; then
 exec "$py" -IB -c 'import os,fcntl,sys
f=open(sys.argv[1]+"/release.lock","a")
fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
os.set_inheritable(f.fileno(),True)
os.environ["FIELD_SEARCH_LOCKED"]="1"
os.execvp("bash",["bash","scripts/resume-search.sh",sys.argv[2],sys.argv[1]])' "$stage" "$FIELD_ARCHIVES"
fi
for link in Indexed Sections Reference "$FIELD_ARCHIVES"/*.zim; do
 name=$(basename "$link")
 if ! test -e "$stage/$name"; then ln -s "$FIELD_ARCHIVES/$name" "$stage/$name"; fi
done
for source in "$FIELD_ARCHIVES"/wikipedia_en_all*.zim "$FIELD_ARCHIVES"/Sections/*.sections "$FIELD_ARCHIVES"/Reference/ref-*.sqlite "$FIELD_ARCHIVES"/wikipedia_en_medicine*.zim "$FIELD_ARCHIVES"/*.zim; do
 test -f "$source" || continue
 name=$(basename "$source")
 case "$name" in zimgit-*.zim) continue;; esac
 if "$py" -IB scripts/release-search.py "$FIELD_ARCHIVES" --only "$name" >/dev/null 2>&1; then continue; fi
 work="$stage/Vectors/$name"
 if ! test -d "$work" && test -d "$FIELD_ARCHIVES/Vectors/$name"; then
  cp -cR "$FIELD_ARCHIVES/Vectors/$name" "$work"
 fi
 "$py" -IB scripts/vectors.py "$stage" --only "$name"
 "$py" -IB clustered.py "$stage" "$name"
 "$py" -IB scripts/release-search.py "$FIELD_ARCHIVES" --stage "$stage" --only "$name"
done
"$py" -IB scripts/release-search.py "$FIELD_ARCHIVES"
