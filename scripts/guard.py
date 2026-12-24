"""One local indexing worker per macOS account. Check before importing ML libraries."""
import fcntl, os, subprocess, sys, time, tempfile, stat
from pathlib import Path

def lock(directory=None):
    folder=Path(directory or tempfile.gettempdir())/('fieldbook-index-'+str(os.getuid()))
    folder.mkdir(mode=0o700,exist_ok=True)
    s=folder.lstat()
    if not stat.S_ISDIR(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077:
        raise RuntimeError('Unsafe worker directory')
    file=(folder/'lock').open('a')
    try:fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        file.close()
        raise SystemExit('Another Fieldbook indexer or benchmark is active.')
    return file

def reason(level,load,rss):
    if level!=1:return 'macOS memory pressure is not normal'
    if load>6:return 'system load is elevated'
    if rss>512*1024:return 'worker RSS exceeds 512 MiB'
    return ''

def check(pid=None):
    try:
        level=int(subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],timeout=2))
        rss=0
        if pid:
            rss=int(subprocess.check_output(['/bin/ps','-o','rss=','-p',str(pid)],timeout=2))
        return reason(level,os.getloadavg()[0],rss)
    except (ValueError,OSError,subprocess.SubprocessError):
        return 'cannot verify resource headroom'

def supervise(cmd,fd,seconds=None,probe=check):
    blocked=probe()
    if blocked:return blocked
    start=time.monotonic()
    child=subprocess.Popen(cmd,pass_fds=(fd,))
    try:
        while child.poll() is None:
            blocked=probe(child.pid)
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
    # Only the re-executed child inherits this open lock.
    directory=Path('/private/tmp') if sys.platform=='darwin' else Path(tempfile.gettempdir())
    marker=os.environ.pop('FIELD_WORKER_FD',None)
    if marker:
        fd=int(marker)
        path=directory/('fieldbook-index-'+str(os.getuid()))/'lock'
        if not os.path.samestat(path.stat(),os.fstat(fd)):raise SystemExit('Invalid worker lock')
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        os.nice(10)
        return
    with lock(directory) as file:
        os.environ['FIELD_WORKER_FD']=str(file.fileno())
        for key in ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','VECLIB_MAXIMUM_THREADS','MKL_NUM_THREADS']:
            os.environ[key]='1'
        cmd=[sys.executable,'-B']+(['-I'] if sys.flags.isolated else [])+sys.argv
        for attempt in range(3):
            why=supervise(cmd,file.fileno(),45 if kind=='bench' else None)
            if not why:raise SystemExit(0)
            print('Worker paused:',why,flush=True)
            if kind!='vectors' or attempt==2 or why.startswith(('worker','cannot')):break
            print('Waiting for a full minute of normal readings before resuming.',flush=True)
            good=0
            for _ in range(60):
                time.sleep(5)
                good=0 if check() else good+1
                if good==12:break
            if good<12:break
        raise SystemExit('Stopped safely. Rerun when idle to resume from the last committed batch.')
