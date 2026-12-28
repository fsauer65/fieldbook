"""Installed as fcntl.py only inside the embedded Windows Python runtime."""
import errno
import msvcrt
import os

LOCK_EX = 2
LOCK_NB = 4


def flock(handle, operation):
    if operation not in (LOCK_EX, LOCK_EX | LOCK_NB):
        raise ValueError('Only exclusive worker locks are supported')
    fd = handle if isinstance(handle, int) else handle.fileno()
    offset = os.lseek(fd, 0, os.SEEK_CUR)
    try:
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_NBLCK if operation & LOCK_NB else msvcrt.LK_LOCK, 1)
    except OSError as error:
        if error.errno in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
            raise BlockingIOError(errno.EAGAIN, 'Another worker is active') from error
        raise
    finally:
        os.lseek(fd, offset, os.SEEK_SET)
