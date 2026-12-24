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
if test "$mode" = full; then
 runtime/reader/bin/python3 -IB scripts/vectors.py "$FIELD_ARCHIVES"
else
 runtime/reader/bin/python3 -IB scripts/vectors.py "$FIELD_ARCHIVES" "${args[@]}"
fi
