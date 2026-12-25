if [[ "$mode" = full && "$("$py" -B scripts/regions.py | wc -w)" -eq 51 ]]; then
 "$py" -B scripts/roads.py --engine runtime
 "$py" -B scripts/us-maps.py "$b/us-maps" "$FIELD_ARCHIVES" "$node"
 return 0
fi
if test -f runtime/.map-selection && test "$(cat runtime/.map-selection)" != "$states"; then
 echo 'Use a fresh source directory to change an existing map build.'; exit 1
fi
echo "$states" >runtime/.map-selection
if test -e runtime/.map-ready; then
 test "$(cat runtime/.map-ready)" = "$states" || { echo 'Map selection changed. Use a fresh checkout to preserve the existing build.'; exit 1; }
else
 roads=()
 for state in $states; do
  fetch_asset "https://download.geofabrik.de/north-america/us/$state-latest.osm.pbf" "$state.osm.pbf"
  roads+=("$b/$state.osm.pbf")
 done
 if test -e runtime/roads && ! test -x runtime/roads/router; then
  mv runtime/roads "$b/incomplete-roads-$(date +%s)"
 fi
 if ! test -x runtime/roads/router; then "$py" scripts/roads.py runtime/roads "${roads[@]}"; fi
 if test -e runtime/map.building; then mv runtime/map.building "$b/incomplete-map-$(date +%s)"; fi
 if ! test -e runtime/map.sqlite; then "$py" scripts/basemap.py "${roads[@]}"; fi
 if test -e runtime/addresses.build; then mv runtime/addresses.build "$b/incomplete-addresses-$(date +%s)"; fi
 if ! test -e runtime/addresses.sqlite; then "$py" scripts/addresses.py "${roads[@]}"; fi
 "$node" scripts/aliases.js
 "$py" scripts/overview.py
 "$py" scripts/regions.py --metadata $states
 "$py" scripts/elevation.py
 echo "$states" >runtime/.map-ready
fi
