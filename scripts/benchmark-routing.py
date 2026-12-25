"""Time native Valhalla passes on a disposable synthetic grid on macOS."""
import os, json, tempfile, subprocess, time, sys, resource
from pathlib import Path
import osmium,valhalla
binary=Path(valhalla.__file__).parent/'bin/valhalla_build_tiles'
os.environ.update(OSMIUM_POOL_THREADS='2',OSMIUM_MAX_INPUT_QUEUE_SIZE='4')
n=150
baseline=None
# One smoke run for the two-thread setting, paired runs for 1, 3 and 4.
print('trial threads first_stage seconds cumulative_peak_child_MiB',flush=True)
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp)
    src=base/'sample.osm.pbf'
    with osmium.SimpleWriter(str(src)) as writer:
        for i in range(n*n):
            writer.add_node(osmium.osm.mutable.Node(id=i+1,location=(-112.01+(i%n)*.016,33.01+(i//n)*.016)))
        k=0
        for i in range(n*n):
            for step in (1,n):
                if (step==1 and i%n==n-1) or i+step>=n*n:continue
                k+=1
                writer.add_way(osmium.osm.mutable.Way(id=k,nodes=[i+1,i+1+step],tags={'name':'Test Road '+str(i//n),'highway':'residential'}))
    print('nodes',n*n,'ways',k,flush=True)
    for trial,j in enumerate((1,3,4,2,4,3,1)):
        folder=base/str(trial)
        folder.mkdir()
        cfg=valhalla.get_config(tile_dir=str(folder),tile_extract='')
        cfg['mjolnir'].update(max_cache_size=128000000,concurrency=1,shortcut_caching=False,use_lru_mem_cache=True,lru_mem_cache_hard_control=True)
        config=base/'config.json'
        config.write_text(json.dumps(cfg))
        for start,end in [('initialize','parseways'),('parserelations','constructedges'),('build','build'),('enhance','transit')]:
            while (subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],
                                           timeout=3).strip()!=b'1' or os.getloadavg()[0]>5.9):
                time.sleep(3)
            t=time.monotonic()
            result=subprocess.run([binary,'-c',config,'-j',str(j),'-s',start,'-e',end,src],cwd=folder,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
            if result.returncode:print(result.stdout[-500:]);sys.exit(1)
            elapsed=time.monotonic()-t
            print(trial,j,start,round(elapsed,3),resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss//1048576,flush=True)
        files=list(folder.rglob('*.gph'))
        sizes={str(f.relative_to(folder)):f.stat().st_size for f in files}
        if not sizes or (baseline is not None and baseline!=sizes):
            raise RuntimeError('Unexpected tile set or file sizes')
        baseline=sizes
        print('tiles',len(files),'bytes',sum(sizes.values()),flush=True)
