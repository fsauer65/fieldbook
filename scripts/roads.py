"""Build a connected Valhalla graph. Keep executable code in the runtime."""
import valhalla,json,subprocess,sys,shutil,os,time
from pathlib import Path

def engine(runtime):
    (runtime/'roads').mkdir(parents=True,exist_ok=True)
    shutil.copy2(binary/'valhalla_service',runtime/'roads/router')
    shutil.copytree(binary.parent/'.dylibs',runtime/'.dylibs',dirs_exist_ok=True)

def build(folder,files,external):
    stage=folder.with_name(folder.name+'.building')
    stage.mkdir(parents=True,exist_ok=True)
    tiles=stage/'tiles'
    tiles.mkdir(exist_ok=True)
    cfg=valhalla.get_config(tile_dir=str(tiles),tile_extract='')
    cfg['mjolnir'].update(max_cache_size=128000000,include_construction=False)
    cfg['service_limits']['auto']['max_distance']=12000000
    cfg['mjolnir']['admin']=str(stage/'admins.sqlite')
    cfg['mjolnir']['timezone']=str(stage/'timezones.sqlite')
    config=stage/'config.json'
    config.write_text(json.dumps(cfg))
    files=[Path(i).resolve() for i in files]
    # Separate parsing, graph construction and hierarchy stages to release
    # memory between them. Never publish unfinished tiles.
    stages=[('initialize','parsenodes'),('buildareas','build'),('enhance','transit'),
            ('bss','shortcuts'),('restrictions','cleanup')] if external else [('initialize','cleanup')]
    for first,last in stages:
        marker=stage/('.done-'+last)
        if marker.exists():continue
        print('Building road network',first,last,flush=True)
        cmd=[binary/'valhalla_build_tiles','-c',config,'-j','1' if external else '2','-s',first,'-e',last,*files]
        with subprocess.Popen(cmd,cwd=stage) as proc:
            try:
                warnings=0
                while proc.poll() is None:
                    if external and sys.platform=='darwin':
                        level=int(subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level']))
                        warnings=warnings+1 if level!=1 else 0
                        if level>=4 or warnings>=4 or shutil.disk_usage(folder.parent).free<50*1024**3:
                            raise RuntimeError('Map build stopped for memory pressure or low disk space')
                    try:proc.wait(timeout=3)
                    except subprocess.TimeoutExpired:pass
            finally:
                if proc.poll() is None:proc.terminate()
            if proc.returncode:raise subprocess.CalledProcessError(proc.returncode,cmd)
        marker.touch()
    if not next(tiles.rglob('*.gph'),None):raise RuntimeError('Empty road network')
    cfg['mjolnir'].update(tile_dir='tiles',admin='admins.sqlite',timezone='timezones.sqlite')
    config.write_text(json.dumps(cfg))
    (stage/'sources.json').write_text(json.dumps([i.name for i in files]))
    stage.rename(folder)
    if not external:engine(folder.parent)

binary=Path(valhalla.__file__).parent/'bin'
if __name__=='__main__':
    if sys.argv[1]=='--engine':engine(Path(sys.argv[2]))
    else:build(Path(sys.argv[1]).resolve(),sys.argv[2:],os.getenv('FIELD_EXTERNAL_MAPS')=='1')
