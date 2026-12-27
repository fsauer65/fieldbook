"""USGS GAP CONUS 2001 v1 range polygons, not fine-scale habitat."""
from pathlib import Path
import hashlib,json,subprocess,zipfile,struct,math,re
codes=['mMUDEx','mWTDEx','mELK1x','mMOOSx','mPRONx','mCOPEx','mWIBOx','mEBSQx','mEACOx','bWITUx','bMALLx','bGAQUx','bRNEPx','mABBEx','mCOUGx']
ids={"mMUDEx": "59f5e1fbe4b063d5d307dbef", "mWTDEx": "59f5e284e4b063d5d307df0f", "mELK1x": "59f5e1e6e4b063d5d307db71", "mMOOSx": "59f5e2abe4b063d5d307dfe7", "mPRONx": "59f5e270e4b063d5d307dea1", "mCOPEx": "59f5e267e4b063d5d307de75", "mWIBOx": "59f5e2aae4b063d5d307dfe3", "mEBSQx": "59f5e202e4b063d5d307dc15", "mEACOx": "59f5ec72e4b063d5d307e729", "bWITUx": "59f5e269e4b063d5d307de81", "bMALLx": "59f5ebe5e4b063d5d307e249", "bGAQUx": "59f5ebc2e4b063d5d307e13b", "bRNEPx": "59f5ebc1e4b063d5d307e135", "mABBEx": "59f5e250e4b063d5d307dde5", "mCOUGx": "59f5e202e4b063d5d307dc11"}
def download(folder,code):
    dest=folder/(code+'.zip')
    if dest.exists():return dest
    base='https://www.sciencebase.gov/catalog/'
    item=ids[code]
    name=code+'_CONUS_Range_2001v1.zip'
    tmp=dest.with_suffix('.part')
    for attempt in range(4):
        try:
            if attempt==0:url=base+'file/get/'+item+'?name='+name
            elif attempt==1:url=base+'file/get/'+item
            else:
                raw=subprocess.check_output(['curl','-fsSL','--max-time','60',base+'item/'+item+'?format=json&fields=files'])
                f=next(f for f in json.loads(raw)['files'] if f['name']==name)
                if not f['url'].startswith(base+'file/get/'+item+'?'):raise ValueError(code)
                url=f['url'].replace('%2F','/') if attempt==2 else f['url']
            subprocess.run(['curl','-fsSL','--max-time','105',url,'-o',tmp],check=True)
            if attempt==1:
                with zipfile.ZipFile(tmp) as z:raw=z.read(name)
                tmp.write_bytes(raw)
            with zipfile.ZipFile(tmp) as z:
                if z.testzip() or name[:-3]+'shp' not in z.namelist():raise ValueError(code)
            tmp.replace(dest)
            return dest
        except Exception:
            if attempt==3:raise

# Inverse NAD83 / Conus Albers (EPSG:5070). Thin to regional resolution first.
from math import radians,degrees,sqrt,sin,cos,atan2,log,asin,hypot
E=sqrt(2/298.257222101-1/298.257222101**2)
def q(phi):
    s=sin(phi)
    return (1-E*E)*(s/(1-(E*s)**2)-log((1-E*s)/(1+E*s))/(2*E))
def m2(phi):return cos(phi)**2/(1-(E*sin(phi))**2)
a,b=radians(29.5),radians(45.5)
N=(m2(a)-m2(b))/(q(b)-q(a))
C=m2(a)+N*q(a)
R=6378137/N
Y=R*sqrt(C-N*q(radians(23)))
def lonlat(x,y):
    t=(C-(hypot(x,Y-y)/R)**2)/N
    phi=asin(t/2)
    for _ in range(3):
        phi+=(t-q(phi))*(1-(E*sin(phi))**2)**2/(2*(1-E*E)*cos(phi))
    return [round(-96+degrees(atan2(x,Y-y)/N),4),round(degrees(phi),4)]

def convert(src):
    with zipfile.ZipFile(src) as z:
        prefix=src.stem+'_CONUS_Range_2001v1.'
        crs=z.read(prefix+'prj').decode()
        if not all(s in crs for s in ['Albers','-96.0','29.5','45.5','23.0','6378137']):raise ValueError(crs)
        data=z.read(prefix+'shp')
    off=100
    result=[]
    while off<len(data):
        size=struct.unpack_from('>I',data,off+4)[0]*2
        off+=8
        if struct.unpack_from('<I',data,off)[0]!=5:raise ValueError('Expected polygon')
        parts,count=struct.unpack_from('<II',data,off+36)
        starts=list(struct.unpack_from('<%dI'%parts,data,off+44))+[count]
        base=off+44+4*parts
        rings=[]
        for start,end in zip(starts,starts[1:]):
            ring=[]
            for i in range(start,end):
                x,y=struct.unpack_from('<dd',data,base+i*16)
                if not ring or (x-X)**2+(y-Y0)**2>2000**2:
                    X,Y0=x,y
                    ring.append(lonlat(x,y))
            if len(ring)>=3:rings.append(ring)
        if rings:result.append(rings)
        off+=size
    if not result:raise ValueError(src)
    return result

def build_ranges(cache,folder,obs):
    for code,sp in zip(codes,[r for r in obs if r['kind']=='Wildlife']):
        output=folder/(code+'.json')
        if not output.exists():
            tmp=output.with_suffix('.tmp')
            tmp.write_text(json.dumps(convert(download(cache,code)),separators=(',',':')))
            tmp.replace(output)
        sp['range']=code
        sp['gapItem']=ids[code]
        print('Outdoor maps · USGS range · '+sp['name'],flush=True)

