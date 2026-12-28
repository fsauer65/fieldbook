"""Install the optional repair archive and resume the local index."""
import fcntl
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
root.mkdir(parents=True, exist_ok=True)
name = 'ifixit_en_all_2026-12.zim'
url = 'https://download.kiwix.org/zim/ifixit/' + name
curl = ['curl.exe' if os.name == 'nt' else '/usr/bin/curl', '-q', '--proto', '=https',
        '--retry', '3', '--speed-limit', '1024', '--speed-time', '120', '-fsSL']
with (root / '.ifixit.lock').open('a') as lock:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    dest = root / name
    if not dest.exists():
        expected = subprocess.check_output(curl + [url + '.sha256']).split()[0].decode('ascii').lower()
        if not re.fullmatch('[a-f0-9]{64}', expected):
            raise ValueError('Missing checksum')
        temp = root / (name + '.part')
        subprocess.run(curl + ['-C', '-', url, '-o', str(temp)], check=True)
        with temp.open('rb') as stream:
            actual = hashlib.file_digest(stream, 'sha256').hexdigest()
        if actual != expected:
            temp.unlink()
            raise ValueError('Checksum mismatch')
        temp.replace(dest)
    for args in (['scripts/vectors.py', str(root), '--only', name], ['clustered.py', str(root), name]):
        subprocess.run([sys.executable, '-IB', *args], check=True)
