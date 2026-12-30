"""Run with the catalog builder's Python environment."""
import asyncio
import io
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
import unittest

from PIL import Image

builder = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/food-images.py'))


class CatalogPhotos(unittest.TestCase):
    def test_jpeg_is_retained_without_reencoding(self):
        raw = io.BytesIO()
        Image.new('RGB', (300, 400)).save(raw, 'JPEG', comment=b'original')
        self.assertEqual(builder['photo'](raw.getvalue()), raw.getvalue())
        oversized = io.BytesIO()
        Image.new('RGB', (401, 300)).save(oversized, 'JPEG')
        with self.assertRaises(ValueError):
            builder['photo'](oversized.getvalue())

    def test_overlapping_batches_keep_worker_limit_and_commit_tail(self):
        with TemporaryDirectory() as tmp:
            args = SimpleNamespace(output=Path(tmp)/'photos.sqlite', manifest=Path(tmp)/'codes.csv', workers=3)
            codes = []
            for n in range(259):
                digits = str(1000000+n)
                check = -sum(int(v)*(3 if i%2==0 else 1) for i,v in enumerate(digits))%10
                codes.append(digits+str(check))
            args.manifest.write_text(''.join(code+',1,\n' for code in codes))
            active = peak = 0
            finished = []
            async def fetch(key, convert, pool):
                nonlocal active, peak
                active += 1
                peak = max(peak, active)
                await asyncio.sleep(0)
                active -= 1
                finished.append(key)
                return b'\xff\xd8'
            build = builder['build']
            with patch.dict(build.__globals__, fetch=fetch):
                asyncio.run(build(args))
                asyncio.run(build(args))
            self.assertEqual(peak, 3)
            self.assertEqual(len(finished), len(codes))
            db = builder['database'](args.output)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM thumbnails').fetchone()[0], len(codes))
            db.close()

    def test_upgrade_and_resume_without_redownloading_ocr(self):
        with TemporaryDirectory() as tmp:
            args = SimpleNamespace(output=Path(tmp)/'photos.sqlite', manifest=Path(tmp)/'codes.csv')
            args.manifest.write_text('0854837006151,26,25\n')
            db = builder['database'](args.output)
            db.execute('INSERT INTO thumbnails VALUES(?,?,?,?,?)',
                       ('00854837006151', 26, b'RIFF0123WEBP', 25, '{"count":28}'))
            db.commit()
            calls = []

            async def fetch(key, convert, pool=None):
                calls.append(key)
                return b'\xff\xd8\xff'

            build = builder['build']
            with patch.dict(build.__globals__, fetch=fetch):
                asyncio.run(build(args))
                asyncio.run(build(args))
            self.assertEqual(calls, ['085/483/700/6151/26.400.jpg'])
            self.assertEqual(db.execute('SELECT image,label FROM thumbnails').fetchone(),
                             (b'\xff\xd8\xff', '{"count":28}'))
            db.close()


if __name__ == '__main__':
    unittest.main()
