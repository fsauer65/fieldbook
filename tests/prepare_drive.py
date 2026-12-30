from pathlib import Path
import os
import runpy
import tempfile
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/prepare-drive.py'))
prepare = module['prepare']


class TestDrive(unittest.TestCase):
    def test_new_drive_excludes_user_state_and_optional_downloads(self):
        with tempfile.TemporaryDirectory() as folder:
            src, dest = [Path(folder) / p for p in ('source', 'dest')]
            src.mkdir()
            dest.mkdir()
            for name in module['KIT']:
                (src / name).mkdir()
            module['write_manifest'](src)
            excluded = [
                'NAIP/areas.json', 'NAIP/.partials/a.zip', 'NAIP/NIR/tile.jpg',
                'Settings/receiver.json', 'PDF Annotations/test.pdf', 'Activity.sqlite-wal',
                'SavedPlaces.sqlite', 'Trips.sqlite-shm', 'DangerZones.sqlite-journal',
                'Books/1.sqlite', 'Books/28255.txt', 'Books/2.sqlite.33.part',
                'ifixit_en_all_2026-12.zim', 'ifixit_en_all_2026-12.zim.sha256',
                'Vectors/ifixit_en_all_2026-12.zim/state.json', 'Vectors/.ifixit_en_all_2026-12.zim.lock',
                'Updates/business-job.json', 'Personal.sqlite', 'FoodImages.96.bak', '.sentinel-supervisor.lock',
            ]
            shared = ['Books/28255.sqlite', 'Gutenberg.sqlite', 'BookVectors.sqlite',
                      'Maps/ready', 'Sentinel/tile.sqlite', 'FoodImages.sqlite',
                      'Vectors/wikipedia_en_all.zim/state.json']
            for name in excluded + shared:
                file = src / 'Archives' / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text('data')
            (src / 'Private Developer Backups').mkdir()
            (src / 'Private Developer Backups/repo.tar.gz').touch()
            prepare(src, src, dest)
            self.assertFalse((dest / 'Private Developer Backups').exists())
            self.assertFalse((dest / 'Archives/NAIP').exists())
            for name in excluded:
                self.assertFalse((dest / 'Archives' / name).exists(), name)
                self.assertTrue((src / 'Archives' / name).exists(), name)
            for name in shared:
                self.assertEqual((dest / 'Archives' / name).read_text(), 'data')
            stale = dest / 'Archives/Books/1.sqlite'
            stale.write_text('keep')
            with self.assertRaisesRegex(ValueError, 'user data'):
                prepare(src, src, dest)
            self.assertEqual(stale.read_text(), 'keep')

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
