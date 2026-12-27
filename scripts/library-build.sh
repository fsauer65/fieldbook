args=()
if test "$mode" = full; then
 for group in core wiki; do bash scripts/download.sh "$FIELD_ARCHIVES" "$group"; done
else
 item=wikipedia_en_100_full_2026-11.zim
 fetch_asset "https://download.kiwix.org/zim/wikipedia/$item" "$item"
 if ! test -e "$FIELD_ARCHIVES/$item"; then cp -c "$b/$item" "$FIELD_ARCHIVES/"; fi
 args=(--limit 128)
fi
mkdir -p runtime/library
if compgen -G 'runtime/library/zimgit-*.sqlite' >/dev/null || compgen -G "$FIELD_ARCHIVES/zimgit-*.zim" >/dev/null; then
 echo 'Use a clean build directory to avoid mixing older collections.' >&2
 exit 1
fi
"$py" scripts/manuals.py "$b/manuals"
"$py" -B scripts/pdf_contents.py "$FIELD_ARCHIVES" runtime/library
"$py" scripts/sections.py "$FIELD_ARCHIVES/Sections" runtime/library/field-*.pdf.sqlite
if test "$mode" = full; then
 "$py" -B scripts/outdoors.py "$b/outdoors" "$FIELD_ARCHIVES/Outdoors"
 runtime/reader/bin/python3 -IB scripts/vectors.py "$FIELD_ARCHIVES/Outdoors" --only ref-
 runtime/reader/bin/python3 -IB scripts/release-search.py "$FIELD_ARCHIVES/Outdoors" --only ref-
 "$py" -B scripts/reference.py "$FIELD_ARCHIVES" "$b/reference"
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
