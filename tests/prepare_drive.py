from pathlib import Path
import os
import runpy
import tempfile
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/prepare-drive.py'))
prepare = module['prepare']


class TestDrive(unittest.TestCase):
    def test_drive_letter_budget(self):
        with tempfile.TemporaryDirectory() as folder:
            mount = Path(folder) / ('a' * 230)
            source = Path(folder) / 'sample'
            source.touch()
            inventory = module['inventory']
            if os.name != 'nt':
                self.assertEqual(len(list(inventory(source, mount / 'road data.sqlite', mount=mount))), 1)
            with self.assertRaisesRegex(ValueError, 'Long Windows path'):
                list(inventory(source, mount / ('b'*257), mount=mount))

    def test_copy(self):
        with tempfile.TemporaryDirectory() as folder:
            src, dest = [Path(folder) / p for p in ('source', 'dest')]
            src.mkdir()
            dest.mkdir()
            for name in module['KIT'] + module['DATA'] + ('Personal Documents',):
                (src / name).mkdir()
                (src / name / 'sample').write_bytes(b'sample')
            (src / 'Personal.sqlite').write_bytes(b'private')
            module['write_manifest'](src)
            runtime = src / 'Runtime/sample'
            runtime.write_bytes(b'damaged')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                prepare(src, src, dest)
            runtime.write_bytes(b'sample')
            from unittest.mock import patch
            with patch('shutil.disk_usage') as usage:
                usage.return_value.free = 0
                with self.assertRaisesRegex(OSError, 'space'):
                    prepare(src, src, dest)
            prepare(src, src, dest, True)
            self.assertFalse(list(dest.iterdir()))
            prepare(src, src, dest)
            self.assertFalse((dest / 'Personal Documents').exists())
            self.assertFalse((dest / 'Personal.sqlite').exists())
            file = dest / 'Archives/sample'
            file.unlink()
            prepare(src, src, dest)
            self.assertEqual(file.read_bytes(), b'sample')
            file.write_bytes(b'edited')
            with self.assertRaises(FileExistsError):
                prepare(src, src, dest)
            self.assertEqual(file.read_bytes(), b'edited')
            # Windows treats CON.txt as a device, so simulate the directory entry.
            with patch.object(Path, 'iterdir', return_value=[src / 'Archives/CON.txt']):
                with self.assertRaisesRegex(ValueError, 'Incompatible name'):
                    list(module['inventory'](src / 'Archives', dest / 'Archives'))


if __name__ == '__main__':
    unittest.main()
