samples=()
for item in other/zimgit-{knots,water}_en_2024-08.zim; do
 fetch_asset "https://download.kiwix.org/zim/$item" "$(basename "$item")"
 samples+=("$b/$(basename "$item")")
done
args=()
if test "$mode" = full; then
 for group in core repair wiki; do bash scripts/download.sh "$FIELD_ARCHIVES" "$group"; done
 samples+=("$FIELD_ARCHIVES"/zimgit-*.zim)
else
 item=wikipedia_en_100_full_2026-11.zim
 fetch_asset "https://download.kiwix.org/zim/wikipedia/$item" "$item"
 if ! test -e "$FIELD_ARCHIVES/$item"; then cp -c "$b/$item" "$FIELD_ARCHIVES/"; fi
 args=(--limit 128)
fi
for item in "${samples[@]}"; do
 file=runtime/library/$(basename "$item")
 if test -e "$file.partial"; then mv "$file.partial" "$b/$(basename "$file").partial-$(date +%s)"; fi
 if ! test -e "$file.sqlite"; then "$py" scripts/index.py "$item"; fi
done
"$py" scripts/sections.py "$FIELD_ARCHIVES/Sections" runtime/library/zimgit-*.sqlite
if test "$mode" = full; then
 runtime/reader/bin/python3 -IB medications.py "$FIELD_ARCHIVES" --wiki
 runtime/reader/bin/python3 -IB scripts/dailymed.py "$FIELD_ARCHIVES"
 runtime/reader/bin/python3 -IB scripts/vectors.py "$FIELD_ARCHIVES"
else
 runtime/reader/bin/python3 -IB scripts/vectors.py "$FIELD_ARCHIVES" "${args[@]}"
fi
if test "$mode" = full; then
 runtime/reader/bin/python3 -IB scripts/place-vectors.py "$FIELD_ARCHIVES" --with-businesses
fi
runtime/reader/bin/python3 -IB clustered.py "$FIELD_ARCHIVES"
if test "$mode" = full; then runtime/reader/bin/python3 -IB scripts/release-search.py "$FIELD_ARCHIVES"; fi
if [[ "${FIELD_GPU:-auto}" != 0 ]]; then
 if ! test -d .build/metal/mlx; then bash scripts/install-metal.sh; fi
 "$py" -IB scripts/export-ranker.py
 mkdir -p runtime/metal
 cp -cR .build/metal/mlx runtime/metal/
 cp .build/metal/mlx-*.dist-info/licenses/LICENSE runtime/metal/MLX-LICENSE
 cp .build/metal/mlx_metal-*.dist-info/licenses/LICENSE runtime/metal/MLX-METAL-LICENSE
fi

runtime/reader/bin/python3 -IB factbook.py "$FIELD_ARCHIVES"

fetch_asset https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv pg_catalog.csv
fetch_asset https://www.gutenberg.org/cache/epub/feeds/rdf-files.tar.bz2 rdf-files.tar.bz2
"$py" scripts/gutenberg.py "$b/pg_catalog.csv" "$FIELD_ARCHIVES" "$b/rdf-files.tar.bz2"
FIELD_ARCHIVES="$FIELD_ARCHIVES" runtime/reader/bin/python3 -IB book_vectors.py build "$FIELD_ARCHIVES"
