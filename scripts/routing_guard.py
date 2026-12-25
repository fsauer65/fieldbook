"""Supervise a single nationwide Valhalla stage while the map lock is held."""
import os
import shutil
import signal
import subprocess
import time

RECOVERY_SECONDS=30

def pressure(volume):
    if shutil.disk_usage(volume).free<50*1024**3:
        raise RuntimeError('Routing stopped: less than 50 GiB free')
    level=int(subprocess.check_output(
        ['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],timeout=2))
    if level not in (1,2,4):
        raise RuntimeError('Routing stopped: unknown memory pressure level')
    return level

def ready(volume):
    return pressure(volume)==1 and os.getloadavg()[0]<=6

def recover(volume):
    print('Routing waiting for 30 seconds of healthy memory and load',flush=True)
    good=0
    while good<RECOVERY_SECONDS:
        time.sleep(5)
        good=good+5 if ready(volume) else 0

def supervise(proc,volume):
    paused=False
    healthy=None
    try:
        while proc.poll() is None:
            level=pressure(volume)
            if level==4:
                print('Critical memory pressure. Releasing routing worker.',flush=True)
                return False
            # Valhalla cannot resume a partial stage. A warning can last
            # minutes while other jobs finish, so never expire this pause.
            if level==2:
                healthy=None
                if not paused:
                    proc.send_signal(signal.SIGSTOP)
                    paused=True
                    since=time.monotonic()
                    print('Routing paused in place for memory pressure',flush=True)
            elif paused:
                now=time.monotonic()
                if os.getloadavg()[0]>6:
                    healthy=None
                elif healthy is None:
                    healthy=now
                elif now-healthy>=RECOVERY_SECONDS:
                    proc.send_signal(signal.SIGCONT)
                    paused=False
                    print(f'Routing resumed in place after {now-since:.0f}s',flush=True)
            try:proc.wait(timeout=1)
            except subprocess.TimeoutExpired:pass
        if proc.returncode:raise subprocess.CalledProcessError(proc.returncode,proc.args)
        return True
    finally:
        if proc.poll() is None:
            # A suspended process cannot handle SIGTERM until continued.
            proc.kill()
            proc.wait()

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
        if stage.exists():shutil.rmtree(stage)
        backup.rename(stage)

def run_stage(cmd,stage,marker):
    # Keep the input directory intact. Valhalla mutates intermediate files
    # in place, so a marker alone cannot roll back an interrupted write.
    backup=stage.with_name(stage.name+'.before-'+marker.name)
    if not ready(stage):recover(stage)
    while True:
        stage.rename(backup)
        try:
            subprocess.run(['/bin/cp','-cR',backup,stage],check=True)
            if not ready(stage):recover(stage)
            with subprocess.Popen(cmd,cwd=stage) as proc:
                complete=supervise(proc,stage)
            if complete:marker.touch()
        except BaseException:
            if stage.exists():shutil.rmtree(stage)
            backup.rename(stage)
            raise
        if complete:
            shutil.rmtree(backup)
            return
        shutil.rmtree(stage)
        backup.rename(stage)
        recover(stage)
        saved=sorted(p.name for p in stage.glob('.done-*'))
        print('Restarting routing stage targeting',marker.name,
              'from pre-stage snapshot. Completed stages:',', '.join(saved) or 'none',flush=True)
