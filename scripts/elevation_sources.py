"""Intersect USGS 3DEP one-degree tile inventory with Census state outlines."""
import json, os, re, subprocess, urllib.parse, xml.etree.ElementTree as ET
from pathlib import Path
import shapefile
from rasterio.features import rasterize
from rasterio.transform import from_origin

HOST='https://prd-tnm.s3.amazonaws.com/'
PREFIX='StagedProducts/Elevation/13/TIFF/current/'
CENSUS='https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_5m.zip'

CURL=['curl.exe' if os.name=='nt' else '/usr/bin/curl','-q','--proto','=https','-fsSL','--connect-timeout','30']

def fetch(url):
    return subprocess.check_output([*CURL,'--retry','4','--max-time','90','--max-filesize','16777216',url])

def inventory():
    params={'list-type':2,'prefix':PREFIX}
    found={}
    while True:
        root=ET.fromstring(fetch(HOST+'?'+urllib.parse.urlencode(params)))
        for item in root.findall('{*}Contents'):
            key=item.findtext('{*}Key')
            match=re.fullmatch(r'n(\d\d)([ew])(\d{3})/USGS_13_([a-z0-9]+)\.tif',key[len(PREFIX):])
            if match:
                n,side,x,name=match.groups()
                found[name]=[int(n),int(x)*(-1 if side=='w' else 1),int(item.findtext('{*}Size'))]
        token=root.findtext('{*}NextContinuationToken')
        if not token:return found
        params['continuation-token']=token

def cached(path,load):
    if not path.exists():
        temp=path.with_suffix('.part')
        temp.write_bytes(load())
        temp.replace(path)

def select(folder,states=None):
    folder=Path(folder)
    catalog=folder/'inventory.json'
    cached(catalog,lambda:json.dumps(inventory()).encode())
    boundary=folder/'states.zip'
    cached(boundary,lambda:fetch(CENSUS))
    with shapefile.Reader(str(boundary)) as records:
        shapes=[r.shape.__geo_interface__ for r in records.iterShapeRecords()
                if int(r.record.STATEFP)<=56 and (not states or r.record.STUSPS in states)]
    mask=rasterize(shapes,out_shape=(90,360),transform=from_origin(-180,90,1,1),all_touched=True)
    selected={}
    for name,(n,w,size) in json.loads(catalog.read_text()).items():
        if mask[90-n,180+w]:
            selected[name]=(n,w,size)
            mask[90-n,180+w]=0
    gaps=[(90-int(y),int(x)-180) for y,x in zip(*mask.nonzero())]
    print(len(selected),'USGS tiles,',round(sum(t[2] for t in selected.values())/1e9,2),'GB. Unmatched cells:',gaps,flush=True)
    return selected,gaps

if __name__=='__main__':
    import sys
    select(sys.argv[1])
