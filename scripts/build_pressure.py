"""Coordinate the two builders sharing an Archives folder on macOS."""
import fcntl
import os
import signal
import subprocess
import sys
import time


def critical():
    if sys.platform!='darwin':return False
    try:
        return subprocess.check_output(['/usr/sbin/sysctl','-n',
            'kern.memorystatus_vm_pressure_level'],timeout=2).strip()==b'4'
    except (OSError,subprocess.SubprocessError):
        return False


def wait_for_clear():
    while critical():time.sleep(2)


def imagery_active(archives):
    # The monitor owns this lock for the full episode, including recovery.
    # Its worker can resume at a single SQLite row per encoder. Killing
    # Valhalla instead would replay at least the shared graph preparation.
    with (archives/'.sentinel-supervisor.lock').open('a') as f:
        try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return True
    return False


def terminate(proc):
    # Only child process groups created with start_new_session=True.
    if proc.poll() is not None:return
    try:os.killpg(proc.pid,signal.SIGTERM)
    except ProcessLookupError:return
    try:proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid,signal.SIGKILL)
        proc.wait()


def monitor_images(archives,cmd):
    archives.mkdir(exist_ok=True,parents=True)
    with (archives/'.sentinel-supervisor.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        while True:
            wait_for_clear()
            with subprocess.Popen(cmd,start_new_session=True) as proc:
                try:
                    while proc.poll() is None:
                        if critical():
                            print(time.ctime(),'Critical memory pressure. Releasing imagery first.',flush=True)
                            terminate(proc)
                            break
                        try:proc.wait(timeout=1)
                        except subprocess.TimeoutExpired:pass
                    else:
                        if proc.returncode:raise subprocess.CalledProcessError(proc.returncode,cmd)
                        return
                finally:terminate(proc)
            wait_for_clear()
            print(time.ctime(),'Resuming imagery from saved rows and partial transfers.',flush=True)
