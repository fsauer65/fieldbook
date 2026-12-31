"""Build a connected Valhalla graph. Keep executable code in the runtime."""
import fcntl,valhalla,json,subprocess,sys,shutil,os
import tempfile
from routing_guard import run_stage,restore
from pathlib import Path
from routing_storage import thread_count,staged_build,RESERVE,prepare_route_cache

def engine(runtime):
    (runtime/'roads').mkdir(parents=True,exist_ok=True)
    shutil.copy2(binary/'valhalla_service',runtime/'roads/router')
    shutil.copytree(binary.parent/'.dylibs',runtime/'.dylibs',dirs_exist_ok=True)

def mac_tag_rules(builder,stage):
    # Hardened macOS rejects LuaJIT's generated pages. Use the same Valhalla
    # tag rules in interpreter mode without changing the signed executable.
    rules, = (block for block in Path(builder).read_bytes().split(b'\0')
              if b'function ways_proc' in block and b'function nodes_proc' in block)
    with tempfile.NamedTemporaryFile(dir=stage,suffix='.lua',delete=False) as script:
        script.write(b'if jit then jit.off() end\n'+rules)
    return Path(script.name)

def build(folder,files,external):
    # Older, unguarded stages mutated their inputs in place. Leave them intact.
    stage=folder.with_name(folder.name+('.guarded' if external else '.building'))
    if external and sys.platform=='darwin':restore(stage)
    archives=os.environ.get('FIELD_ARCHIVES')
    internal=external and archives and stage.parent.stat().st_dev!=Path(archives).stat().st_dev
    stage.mkdir(parents=True,exist_ok=True)
    tiles=stage/'tiles'
    tiles.mkdir(exist_ok=True)
    cores=os.cpu_count()
    cfg=valhalla.get_config(tile_dir=str(tiles),tile_extract='')
    cfg['mjolnir'].update(max_cache_size=192000000 if external else 128000000,include_construction=False)
    if external:
        cfg['mjolnir'].update(use_lru_mem_cache=True,lru_mem_cache_hard_control=True,
                              concurrency=thread_count(cores),shortcut_caching=False)
    cfg['service_limits']['auto']['max_distance']=12000000
    cfg['mjolnir']['admin']=str(stage/'admins.sqlite')
    cfg['mjolnir']['timezone']=str(stage/'timezones.sqlite')
    config=stage/'config.json'
    config.write_text(json.dumps(cfg))
    files=[Path(i).resolve() for i in files]
    # Separate parsing, graph construction and hierarchy stages to release
    # memory between them. Never publish unfinished tiles.
    stages=[('initialize','parseways'),('parserelations','parseareaways'),
            ('parsenodes','parsenodes'),('buildareas','constructedges'),
            ('build','build'),('enhance','enhance'),('filter','transit'),
            ('bss','bss'),('hierarchy','hierarchy'),('shortcuts','shortcuts'),
            ('restrictions','elevation'),('validate','validate'),('cleanup','cleanup')] if external else [('initialize','cleanup')]
    # Older builds only saved the ends of larger groups of stages.
    completed=max((i for i,(_,end) in enumerate(stages) if (stage/('.done-'+end)).is_file()),default=-1)
    builder=os.getenv('FIELD_TILE_BUILDER') or binary/'valhalla_build_tiles'
    if sys.platform=='darwin' and os.getenv('FIELD_TILE_BUILDER'):
        cfg['mjolnir']['graph_lua_name']=str(mac_tag_rules(builder,stage))
    for first,last in stages[completed+1:]:
        marker=stage/('.done-'+last)
        if marker.exists():continue
        if internal and shutil.disk_usage(stage).free<RESERVE:
            raise RuntimeError('Free SSD space before resuming routing at '+str(stage))
        jobs=thread_count(cores,first)
        cfg['mjolnir']['concurrency']=jobs
        config.write_text(json.dumps(cfg))
        print('Building road network',first,last,'threads',jobs,flush=True)
        cmd=[builder,'-c',config,'-j',str(jobs),'-s',first,'-e',last,*files]
        if external and sys.platform=='darwin' and not os.getenv('FIELD_IMPORT_WORKER'):
            run_stage(cmd,stage,marker)
        else:
            subprocess.run(cmd,cwd=stage,check=True)
            marker.touch()
    if sys.platform=='darwin' and os.getenv('FIELD_TILE_BUILDER'):
        Path(cfg['mjolnir'].pop('graph_lua_name')).unlink()
    if not next(tiles.rglob('*.gph'),None):raise RuntimeError('Empty road network')
    cfg['mjolnir'].update(tile_dir='tiles',admin='admins.sqlite',timezone='timezones.sqlite')
    config.write_text(json.dumps(cfg))
    (stage/'sources.json').write_text(json.dumps([i.name for i in files]))
    stage.rename(folder)
    if not external and not os.getenv('FIELD_TILE_BUILDER'):engine(folder.parent)

binary=Path(valhalla.__file__).parent/'bin'
if __name__=='__main__':
    if sys.argv[1]=='--engine':engine(Path(sys.argv[2]))
    elif os.getenv('FIELD_EXTERNAL_MAPS')=='1':
        folder=Path(sys.argv[1]).resolve()
        with (folder.parent/'.routing.lock').open('a') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX)
            if not (folder/'config.json').is_file():
                node=os.environ.get('FIELD_ROUTING_NODE')
                if node and len(sys.argv)==3:
                    repo=Path(__file__).resolve().parents[1]
                    def validate(root):
                        prepare_route_cache(root)
                        subprocess.run([node,repo/'scripts/check-us-routing.mjs',root],cwd=repo,check=True)
                    staged_build(folder,Path(sys.argv[2]).resolve(),build,validate)
                else:
                    build(folder,sys.argv[2:],True)
    else:build(Path(sys.argv[1]).resolve(),sys.argv[2:],False)
