"""Build an offline NASA Blue Marble July 2004 pyramid, one hemisphere block at a time."""
import os,sys,hashlib,subprocess,shutil,tempfile
from pathlib import Path
cache,archives=map(Path,sys.argv[1:])
dest=archives/'Satellite'
if (dest/'ready').exists():sys.exit()
cache.mkdir(parents=True,exist_ok=True)
tools=cache/'tools'
if not (tools/'pyvips').exists():
    subprocess.run([sys.executable,'-m','pip','install','--target',str(tools),'pyvips==3.2.0','pyvips-binary==8.18.8','cffi==2.1.1'],check=True)
sys.path.insert(0,str(tools.resolve()))
os.environ['VIPS_CONCURRENCY']='1'
import pyvips
pyvips.cache_set_max(0)
prefix='https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x'
dest.mkdir(exist_ok=True)
for key,checksum in [('5400x2700','4f4240673a3a1b173d61b92ca4b07bac5fd17059ea5f725ba6da5a9c5386b7ba'),
 ('21600x21600.A1','cda310b5a180c7a7da95a605bc3a3a3fa082ecf870e0d9ea48994813216bcb70'),
 ('21600x21600.B1','15d8ceb55676e6b3e7fdcd72217d1edd665b5e7f7396c606e7b98c427b28558e')]:
    file=cache/(key+'.jpg')
    if not file.exists():
        tmp=file.with_suffix('.part')
        subprocess.run(['curl','-fLsS','--retry','3','-o',str(tmp),prefix+file.name],check=True)
        tmp.replace(file)
    with file.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=checksum:raise ValueError('Check NASA download '+str(file))
    if '.' not in key:
        shutil.copyfile(file,dest/'world.jpg')
        continue
    target=dest/key[-2:]
    if target.exists():continue
    with tempfile.TemporaryDirectory(dir=dest) as staging:
        out=Path(staging)/'tiles'
        im=pyvips.Image.new_from_file(str(file),access='sequential')
        im.dzsave(str(out),layout='google',tile_size=675,overlap=0,suffix='.jpg[Q=88]',skip_blanks=-1)
        if not (out/'5/31/31.jpg').is_file():raise ValueError('Incomplete satellite tiles')
        out.rename(target)
(dest/'ready').touch()
