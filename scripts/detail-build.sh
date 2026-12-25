# Sourced by nationwide.sh after the nationwide point import.
sources="$cache/sources"
mkdir -p "$sources"
fetch_layer(){
 if ! test -s "$sources/$1.zip"; then
  curl -fsSL --retry 4 "$2" -o "$sources/$1.part"
  unzip -tq "$sources/$1.part"
  mv "$sources/$1.part" "$sources/$1.zip"
 fi
}
wanted=$("$python" -B -c 'import sys;sys.path.insert(0,"scripts");from regions import selection;print(" ".join(selection()))')
for state in $wanted; do
 case "$state" in
 AZ) fetch_layer AZ 'https://www.arcgis.com/sharing/rest/content/items/eab3c6c60d604781a2ac186586dd2604/data' ;;
 NM) fetch_layer NM 'https://gstore.unm.edu/apps/rgis/datasets/8850b25e-e495-46b5-952d-0fa1fa129ada/NM911_Address_202608.original.zip' ;;
 UT) "$python" -B scripts/utah-points.py "$sources/UT-pages" ;;
 *) echo "$state uses national sources only. No additional state feed configured." ;;
 esac
done
if [[ " $wanted " =~ " "(AZ|NM|UT)" " ]]; then
 fetch_layer counties https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip
 if ! test -d "$sources/geo/fiona" || ! test -d "$sources/geo/pyproj" || ! test -d "$sources/geo/shapely"; then
  "$python" -m pip install --target "$sources/geo" --only-binary=:all: fiona==1.10.1 shapely==2.1.2 numpy==2.2.6 pyproj==3.7.2
 fi
 "$python" -B scripts/detail-points.py "$sources" "$dest"
fi
"${BUILD_DIR:-.build}"/node-*/bin/node --max-old-space-size=128 scripts/reconcile.mjs "$dest" $wanted
