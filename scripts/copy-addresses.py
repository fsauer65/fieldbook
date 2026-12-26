"""Copy completed address shards to a new staging directory and verify the bytes."""
from pathlib import Path
import sys,hashlib,os,fcntl,ctypes,time
src,dst=map(Path,sys.argv[1:3])
os.nice(15)
dst.mkdir(exist_ok=True,parents=True)
lib=ctypes.CDLL(None)
def headroom():
    if sys.platform!='darwin':return
    level=ctypes.c_int()
    size=ctypes.c_size_t(4)
    while not lib.sysctlbyname(b'kern.memorystatus_vm_pressure_level',ctypes.byref(level),ctypes.byref(size),None,0):
        if level.value==1 and os.getloadavg()[0]<5.5:return
        time.sleep(10)
def read(path,target=None):
    digest=hashlib.sha256()
    with path.open('rb') as f:
        if sys.platform=='darwin':fcntl.fcntl(f,48,1) # F_NOCACHE
        while chunk:=f.read(1024**2):
            headroom()
            digest.update(chunk)
            if target:target.write(chunk)
            time.sleep(.006)
    return digest.hexdigest()
manifest=dst/'SHA256SUMS'
done={}
if manifest.exists():
    for line in manifest.read_text().splitlines():
        checksum,name=line.split('  ')
        done[name]=checksum
for path in sorted(src.iterdir()):
    # An older drive may still contain retired local feeds and audit reports.
    if path.name.startswith('detail-') or path.name=='reconciliation.csv':continue
    if path.suffix not in ('.sqlite','.csv') and path.name!='coverage.json':continue
    file=dst/path.name
    if file.name in done and file.is_file() and file.stat().st_size==path.stat().st_size and file.stat().st_mtime_ns==path.stat().st_mtime_ns:continue
    tmp=file.with_suffix('.partial')
    with tmp.open('wb') as target:
        if sys.platform=='darwin':fcntl.fcntl(target,48,1)
        checksum=read(path,target)
        target.flush()
        os.fsync(target.fileno())
    if read(tmp)!=checksum:raise RuntimeError('Verification failed '+file.name)
    os.utime(tmp,ns=(path.stat().st_atime_ns,path.stat().st_mtime_ns))
    tmp.replace(file)
    done[file.name]=checksum
    manifest.write_text(''.join(v+'  '+k+'\n' for k,v in sorted(done.items())))
    print('Verified',file.name,flush=True)
