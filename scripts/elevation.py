"""Fetch public AWS Terrarium elevation tiles, quantize to whole metres."""
import json, math, io, sys, time, concurrent.futures
from pathlib import Path
from array import array
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('runtime')
out=root/'elevation'
out.mkdir(exist_ok=True)
def y(lat):
    return int(256*(1-math.asinh(math.tan(math.radians(lat)))/math.pi))
def fetch(pair):
    x,row=pair
    dest=out/f'{x}-{row}.bin'
    if dest.exists() and dest.stat().st_size==131072:return
    import requests
    from PIL import Image
    for i in range(3):
        try:
            r=requests.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/{x}/{row}.png',timeout=20)
            r.raise_for_status()
            im=Image.open(io.BytesIO(r.content)).convert('RGB')
            assert im.size==(256,256)
            a=array('h',(red*256+green-32768 for red,green,blue in im.getdata()))
            if sys.byteorder=='big':a.byteswap()
            dest.write_bytes(a.tobytes())
            return
        except Exception as ex:
            if i==2:raise
            time.sleep(i+1)
pairs=set()
for w,s,e,n in json.loads((root/'region.json').read_text())['boxes']:
    for x in range(max(0,int((180+w)*512/360)),min(512,int((180+e)*512/360)+1)):
        for r in range(y(n),y(s)+1):pairs.add((x,r))
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(fetch,sorted(pairs)))
print(len(list(out.glob('*.bin'))),'tiles')
