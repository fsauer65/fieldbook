"""One indexing worker per local account. Check before importing ML libraries."""
import fcntl, os, subprocess, sys, time, tempfile, stat
from pathlib import Path

def lock(directory=None):
    folder=Path(directory or tempfile.gettempdir())/('fieldbook-index-'+str(os.getuid() if os.name!='nt' else 'local'))
    folder.mkdir(mode=0o700,exist_ok=True)
    s=folder.lstat()
    if not stat.S_ISDIR(s.st_mode) or (os.name!='nt' and (s.st_uid!=os.getuid() or s.st_mode&0o077)):
        raise RuntimeError('Unsafe worker directory')
    file=(folder/'lock').open('a')
    try:fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        file.close()
        raise SystemExit('Another Fieldbook indexer or benchmark is active.')
    return file

WARNING='macOS memory pressure warning'
WARNING_SECONDS=3
RECOVERY_SECONDS=30

def reason(level,load,rss):
    if rss>640*1024:return 'worker RSS exceeds 640 MiB'
    if level==2 and load<=6:return WARNING
    if level not in (1,2):return 'macOS memory pressure is not normal'
    if load>6:return 'system load is elevated'

    return ''

UNAVAILABLE="cannot verify resource headroom"

def check(pid=None,pressure_only=False):
    probe="macOS memory pressure"
    try:
        level=int(subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],timeout=2))
        if pressure_only:
            return '' if level in (1,2) else 'macOS memory pressure is not normal'
        rss=0
        if pid:
            probe="worker RSS"
            rss=int(subprocess.check_output(['/bin/ps','-o','rss=','-p',str(pid)],timeout=2))
        probe="load average"
        return reason(level,os.getloadavg()[0],rss)
    except (ValueError,OSError,subprocess.SubprocessError) as exc:
        print(f'{probe} unavailable: {type(exc).__name__} {exc}',file=sys.stderr,flush=True)
        return UNAVAILABLE

class WarningTimer:
    def __init__(self):
        self.since=None

    def check(self,message,now):
        if message!=WARNING:
            self.since=None
            return message
        if self.since is None:self.since=now
        return message if now-self.since>=WARNING_SECONDS else ''

def recovered(verify_rss=False,pressure_only=False):
    good=0
    while good<RECOVERY_SECONDS:
        time.sleep(5)
        good=0 if check(os.getpid() if verify_rss else None,pressure_only=pressure_only) else good+5
    return True

def supervise(cmd,fd,seconds=None,probe=check):
    blocked=probe()
    if blocked:return blocked
    start=time.monotonic()
    warnings=WarningTimer()
    child=subprocess.Popen(cmd,pass_fds=(fd,))
    try:
        while child.poll() is None:
            blocked=warnings.check(probe(child.pid),time.monotonic())
            if child.poll() is not None:break
            if blocked:return blocked
            if seconds and time.monotonic()-start>seconds:return 'benchmark timeout'
            time.sleep(.5)
        if child.returncode:raise SystemExit(child.returncode)
    finally:
        if child.poll() is None:
            child.terminate()
            try:child.wait(timeout=2)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()

def enter(kind):
    if sys.platform!='darwin':
        # Keep the exclusive lock for the lifetime of this interpreter.
        global worker_lock
        worker_lock=lock()
        for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS'):
            os.environ[key]='1'
        return
    # Only the re-executed child inherits this open lock.
    directory=Path('/private/tmp') if sys.platform=='darwin' else Path(tempfile.gettempdir())
    marker=os.environ.pop('FIELD_WORKER_FD',None)
    if marker:
        fd=int(marker)
        path=directory/('fieldbook-index-'+str(os.getuid() if os.name!='nt' else 'local'))/'lock'
        if not os.path.samestat(path.stat(),os.fstat(fd)):raise SystemExit('Invalid worker lock')
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        os.nice(10)
        return
    with lock(directory) as file:
        os.environ['FIELD_WORKER_FD']=str(file.fileno())
        for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','VECLIB_MAXIMUM_THREADS','MKL_NUM_THREADS']:
            os.environ[key]='1'
        cmd=[sys.executable,'-B']+(['-I'] if sys.flags.isolated else [])+sys.argv
        if os.environ.get('FIELD_IMPORT_WORKER'):
            cmd.insert(-len(sys.argv),os.environ['FIELD_IMPORT_WORKER'])
        run_guarded(kind,cmd,file.fileno())

def run_guarded(kind,cmd,fd):
    # Keep the supervisor and lock alive while the worker releases its memory.
    indexing=kind in ('vectors','clusters')
    probe=(lambda pid=None:check(pid,pressure_only=True)) if indexing or os.getenv('FIELD_TINY_FIXTURE')=='1' else check
    while True:
        why=supervise(cmd,fd,{'bench':45,'batch-benchmark':180}.get(kind),probe=probe)
        if not why:raise SystemExit(0)
        print('Worker paused:',why,flush=True)
        if kind not in ('vectors','clusters') or why not in (UNAVAILABLE,WARNING,'macOS memory pressure is not normal','system load is elevated'):
            raise SystemExit('Stopped safely. Rerun when idle to resume from the last committed batch.')
        print(f'Waiting for {RECOVERY_SECONDS} seconds of normal readings before resuming.',flush=True)
        recovered(pressure_only=indexing)
        print('Healthy readings restored. Resuming from the last committed batch.',flush=True)
