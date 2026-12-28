"""Optional Ubuntu 24.04 desktop setup for a trusted Fieldbook drive."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import stat
import subprocess
import tempfile

BASE = Path('/opt/fieldbook')
APP = BASE / 'runtime'
PROFILE = Path('/etc/apparmor.d/fieldbook-usb-desktop')
RULE = """abi <abi/4.0>,
include <tunables/global>
profile fieldbook-usb-desktop /opt/fieldbook/runtime/Fieldbook flags=(unconfined) {
  userns,
}
"""
MARKER = 'kit.sha256'


def stage(kit, target, cpu):
    manifest = (kit / 'Fieldbook.sha256.json').read_bytes()
    prefix = 'Runtime/linux-' + cpu + '/'
    for name, expected in json.loads(manifest).items():
        if not name.startswith(prefix):
            continue
        rel = Path(name[len(prefix):])
        if rel.is_absolute() or '..' in rel.parts or rel == Path(MARKER):
            raise ValueError('Unsafe kit path')
        source = kit / prefix / rel
        if not stat.S_ISREG(source.lstat().st_mode) or not source.resolve().is_relative_to(kit):
            raise ValueError('Unexpected kit entry')
        dest = target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        with source.open('rb') as reader, dest.open('xb') as writer:
            shutil.copyfileobj(reader, writer, 1024 * 1024)
        with dest.open('rb') as reader:
            if hashlib.file_digest(reader, 'sha256').hexdigest() != expected:
                raise ValueError(f'Checksum mismatch for {rel}')
        # exFAT does not preserve POSIX permissions. Never install setuid programs.
        with dest.open('rb') as reader:
            executable = reader.read(4).startswith((b'\x7fELF', b'#!'))
        dest.chmod(0o755 if executable else 0o644)
    for name in ['Fieldbook', 'resources/app/desktop.cjs', 'resources/app/core/node']:
        if not (target / name).is_file():
            raise ValueError(f'Missing {name}')
    (target / MARKER).write_text(hashlib.sha256(manifest).hexdigest() + '\n')
    target.chmod(0o755)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--remove', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error('Run with sudo /usr/bin/python3 -I as described in Ubuntu.txt')
    os.umask(0o022)
    if PROFILE.is_symlink() or (PROFILE.exists() and PROFILE.read_text() != RULE):
        parser.error('Existing profile differs. Leaving it unchanged.')
    if BASE.exists() or BASE.is_symlink():
        info = BASE.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid or info.st_mode & 0o022:
            parser.error('Unsafe installation directory')
    if APP.is_symlink() or (APP.exists() and not (APP / MARKER).is_file()):
        parser.error('Unrecognized installation. Leaving it unchanged.')
    if args.remove:
        if PROFILE.exists():
            if 'fieldbook-usb-desktop ' in Path('/sys/kernel/security/apparmor/profiles').read_text():
                subprocess.run(['/usr/sbin/apparmor_parser', '-R', PROFILE], check=True)
            PROFILE.unlink()
        if APP.exists():
            shutil.rmtree(APP)
        print('Removed the local Fieldbook desktop. USB data is unchanged.')
        return
    cpu = {'aarch64': 'arm64', 'x86_64': 'x64'}[platform.machine()]
    kit = Path(__file__).resolve().parents[1]
    BASE.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=BASE) as folder:
        target = Path(folder) / 'new'
        target.mkdir()
        stage(kit, target, cpu)
        if not PROFILE.exists():
            with PROFILE.open('x') as f:
                f.write(RULE)
        subprocess.run(['/usr/sbin/apparmor_parser', '-r', PROFILE], check=True)
        old = Path(folder) / 'old'
        if APP.exists():
            APP.rename(old)
        try:
            target.rename(APP)
        except OSError:
            if old.exists():
                old.rename(APP)
            raise
    print('Open Start Fieldbook.sh on the drive as your normal user.')


if __name__ == '__main__':
    main()
