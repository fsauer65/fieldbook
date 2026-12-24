#!/bin/bash
set -eu
mkdir -p "$1"
cd "$1"
fetch(){
 local file="${1##*/}" url="https://download.kiwix.org/zim/$1" hash
 if [ -e "$file" ]; then echo "Already present $file"; return; fi
 echo "Fetching $file"
 curl --retry 4 -fsSL "$url.sha256" -o "$file.sha256" || return 1
 hash=$(awk 'NR==1{print $1}' "$file.sha256")
 [[ "$hash" =~ ^[a-fA-F0-9]{64}$ ]] || return 1
 local ok=0
 for attempt in 1 2 3 4 5; do
   if curl --retry 3 --speed-limit 1024 --speed-time 120 -fLsS -C - "$url" -o "$file.part"; then ok=1; break; fi
   sleep 5
 done
 [ "$ok" = 1 ] || return 1
 printf '%s  %s\n' "$hash" "$file.part" | shasum -a 256 -c - || return 1
 mv "$file.part" "$file"
}
case "${2:-core}" in
 core) items=(other/zimgit-{medicine_en_2024-08,food-preparation_en_2025-04,post-disaster_en_2024-05}.zim stack_exchange/{ham,outdoors,mechanics,gardening,diy}.stackexchange.com_en_all_2026-10.zim wikipedia/wikipedia_en_medicine_maxi_2026-10.zim);;
 wiki) items=(wikipedia/wikipedia_en_all_maxi_2026-08.zim);;
 repair) items=(ifixit/ifixit_en_all_2026-12.zim);;
 books) items=(gutenberg/gutenberg_en_all_2025-11.zim);;
 *) exit 2;;
esac
fail=0
for item in "${items[@]}"; do
 case "$item" in gutenberg*) need=235;; wikipedia/wikipedia_en_all*) need=140;; *) need=25;; esac
 if [ -e "${item##*/}" ]; then
  test -s "${item##*/}.sha256" || { echo "Missing checksum for $item"; exit 1; }
  echo "Reusing ${item##*/}"; continue
 fi
 free=$(df -k . | awk 'END{print $4}')
 partial="${item##*/}.part"
 if [ -f "$partial" ]; then free=$((free+$(stat -f %z "$partial")/1024)); fi
 if [ "$free" -lt $((need*1048576)) ]; then echo "Insufficient free space for $item"; exit 1; fi
 fetch "$item" || { echo "Incomplete $item"; fail=1; }
done
exit "$fail"
