"""Test launcher paths and CPU selection without executing downloaded binaries."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

scripts = Path(__file__).resolve().parents[1] / 'scripts'


class LinuxLauncher(unittest.TestCase):
    def test_launch(self):
        with tempfile.TemporaryDirectory(prefix='Fieldbook test ') as tmp:
            drive = Path(tmp)
            tools = drive / 'Prepare Fieldbook'
            tools.mkdir()
            start = drive / 'Start Fieldbook.sh'
            prepare = tools / 'Prepare.sh'
            shutil.copy(scripts / start.name, start)
            shutil.copy(scripts / 'prepare-linux.sh', prepare)
            env = dict(os.environ, PATH=tmp + os.pathsep + os.environ['PATH'])

            def stub(path, command):
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text('#!/bin/sh\n' + command + '\n')
                path.chmod(0o755)

            stub(drive / 'uname', 'echo "$CPU"')
            stub(drive / 'unshare', 'exit 1')
            for cpu, arch in [('aarch64', 'arm64'), ('x86_64', 'x64')]:
                env['CPU'] = cpu
                app = drive / 'Runtime' / ('linux-' + arch)
                core = app / 'resources/app/core'
                stub(app / 'Fieldbook', 'echo ' + arch + ' "$@"')
                stub(core / 'node', 'echo "$FIELD_ARCHIVES" "$@"')
                stub(core / 'runtime/reader/bin/python3', 'echo ' + arch + ' "$@"')
                def run(*args):
                    return subprocess.check_output(['sh', *args], env=env, text=True,
                                                   stderr=subprocess.PIPE).strip()
                self.assertEqual(run(start, '--fieldbook-check'), arch + ' --fieldbook-check')
                self.assertEqual(run(prepare, '--help'), arch + ' -IB prepare-drive.py --help')
                self.assertEqual(run(start), str(drive / 'Archives') + ' server.js')
            env['CPU'] = 'unsupported'
            with self.assertRaises(subprocess.CalledProcessError):
                run(start)


if __name__ == '__main__':
    unittest.main()
