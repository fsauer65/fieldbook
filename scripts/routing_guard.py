"""Stage snapshots and local-tile recovery for Valhalla 3.9.3."""
import json
import os
import shutil
import struct
import subprocess
import time
from pathlib import Path
from build_pressure import critical, imagery_active, wait_for_clear, terminate


def supervise(proc,stage):
    while proc.poll() is None:
        if critical() and not imagery_active(Path(os.environ.get('FIELD_ARCHIVES',stage.parent.parent))):
            print('Critical pressure, releasing routing worker',flush=True)
            terminate(proc)
            return False
        try:proc.wait(timeout=1)
        except subprocess.TimeoutExpired:pass
    if proc.returncode:raise subprocess.CalledProcessError(proc.returncode,proc.args)
    return True


def tile_path(folder,row):
    gid=row['graphid']
    tid=int(gid['tile_id'])
    if gid['level']!=2 or not 0<=tid<1440*720 or int(gid['value'])!=tid*8+2:
        raise ValueError('Unexpected local GraphId')
    digits=f'{tid:09d}'
    return folder/'2'/digits[:3]/digits[3:6]/(digits[6:]+'.gph')


def complete(file,row):
    # 3.9.3 baldr/graphtileheader.h, little-endian arm64 layout.
    try:
        with file.open('rb') as f:
            header=f.read(272)
            size=os.fstat(f.fileno()).st_size
    except FileNotFoundError:return False
    return (len(header)==272 and size>272 and header[16:22]==b'3.9.3\0'
            and struct.unpack_from('<Q',header)[0] & ((1<<46)-1)==int(row['graphid']['value'])
            and struct.unpack_from('<I',header,224)[0]==size)


def salvage(stage,backup):
    # Only the build pass writes independent local tiles. Never mix in
    # partially enhanced tiles or reuse files across different snapshots.
    manifest=backup/'tiles/tile_manifest.json'
    if not manifest.exists() or not (backup/'.done-constructedges').exists():return
    for row in json.loads(manifest.read_text())['tiles']:
        src=tile_path(stage/'tiles',row)
        dst=tile_path(backup/'tiles',row)
        if not dst.exists() and complete(src,row):
            dst.parent.mkdir(parents=True,exist_ok=True)
            os.link(src,dst)


def restore(stage):
    # A crash can leave a partial clone or a partially written tile set.
    backups=list(stage.parent.glob(stage.name+'.before-.done-*'))
    if len(backups)>1:raise RuntimeError('Ambiguous routing checkpoints')
    if not backups:return
    backup=backups[0]
    marker=stage/backup.name.split('.before-',1)[1]
    if not (backup/'config.json').is_file() and not marker.exists():
        raise RuntimeError('Missing routing checkpoint configuration')
    if marker.exists():
        shutil.rmtree(backup)
    else:
        if stage.exists():
            if marker.name=='.done-build':salvage(stage,backup)
            shutil.rmtree(stage)
        backup.rename(stage)


def run_stage(cmd,stage,marker):
    backup=stage.with_name(stage.name+'.before-'+marker.name)
    started=time.monotonic()
    while True:
        wait_for_clear()
        stage.rename(backup)
        try:
            subprocess.run(['/bin/cp','-cR',backup,stage],check=True)
            local=marker.name=='.done-build'
            manifest=stage/'tiles/tile_manifest.json'
            if local:
                original=manifest.read_bytes()
                rows=json.loads(original)['tiles']
                if not rows:raise ValueError('Empty local tile manifest')
                pending=[r for r in rows if not complete(tile_path(stage/'tiles',r),r)]
                if len(pending)<len(rows):
                    # Rerun at least one tile if interrupted during finalization.
                    pending=pending or rows[-1:]
                    print('Local tiles to rebuild',len(pending),'of',len(rows),flush=True)
                    manifest.write_text(json.dumps({'tiles':pending}))
            with subprocess.Popen(cmd,cwd=stage,start_new_session=True,env=dict(os.environ,TMPDIR=str(stage),SQLITE_TMPDIR=str(stage))) as proc:
                finished=supervise(proc,stage)
            if finished:
                if local:
                    if not all(complete(tile_path(stage/'tiles',r),r) for r in rows):
                        raise RuntimeError('Incomplete Valhalla local tiles')
                    manifest.write_bytes(original)
                marker.touch()
        except BaseException:
            restore(stage)
            raise
        if finished:
            shutil.rmtree(backup)
            print(time.ctime(),'Routing checkpoint',marker.name,'elapsed seconds',round(time.monotonic()-started,1),flush=True)
            return
        restore(stage)
