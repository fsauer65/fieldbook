"""No network or real runtime downloads. Exercise the release format with a tiny kit."""
import io
import json
import os
from pathlib import Path
import runpy
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo/'scripts'))
import runtime_release as release


class Response(io.BytesIO):
    def __init__(self,data,status=200,content_range=None):
        super().__init__(data)
        self.status = status
        self.headers = {'Content-Range':content_range}

    def geturl(self):
        return 'https://example.org/asset'


class Release(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.kit = self.root/'source kit'
        self.out = self.root/'artifacts'
        self.pin = self.out/'manifest.json'
        self.cache = self.root/'cache'

    def tiny(self):
        kit = self.kit
        runtime = runpy.run_path(str(repo/'init.py'))['runtime']
        def put(path):
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(b'fixture')
            path.chmod(0o755)
        for name in ('Start Fieldbook.sh','Start Fieldbook.cmd','Fieldbook.app/Contents/MacOS/Electron',
                     'Archives/test','Personal.sqlite','Phone Library/test'):
            put(kit/name)
        for name in ('init.py','prepare-drive.py','Prepare.sh','Prepare.cmd','Prepare.command','source/scripts/initialize.py'):
            put(kit/'Prepare Fieldbook'/name)
        for osname in ('mac','win','linux'):
            for arch in ('arm64','x64'):
                names = runtime(kit,osname,arch)
                for key in ('python','node','router','builder'):
                    put(names[key])
                if osname!='mac':
                    put(kit/'Runtime'/f'{osname}-{arch}'/('Fieldbook.exe' if osname=='win' else 'Fieldbook'))
        (kit/'Runtime/linux-x64/empty').mkdir()
        release.PREP['write_manifest'](kit)
        release.package(kit,self.out,'runtime-v1.2.3')

    def test_checkout_pin(self):
        release.validate_manifest(json.loads((repo/'runtime-release.json').read_text()))

    def test_full_install_and_offline_reuse(self):
        self.tiny()
        def respond(req,timeout):
            self.assertTrue(req.full_url.startswith(release.BASE+'/runtime-v1.2.3/'))
            return Response((self.out/req.full_url.split('/')[-1]).read_bytes())
        with patch('urllib.request.urlopen',side_effect=respond) as http:
            kit = release.install(self.pin,self.cache)
            self.assertTrue((kit/'Runtime/mac-x64/resources/app/core/node').is_file())
            self.assertFalse((kit/'Fieldbook.app/Contents/Resources/app/x64').exists())
            self.assertEqual(http.call_count,6)
            self.assertEqual(kit,release.install(self.pin,self.cache))
            self.assertEqual(http.call_count,6)
            self.assertTrue((kit/'Runtime/linux-x64/empty').is_dir())
            if os.name!='nt':
                self.assertTrue(os.access(kit/'Runtime/linux-x64/Fieldbook',os.X_OK))
            for name in ('Archives','Personal.sqlite','Phone Library'):
                self.assertFalse((kit/name).exists())
            (kit/'Prepare Fieldbook/init.py').write_text('modified')
            with self.assertRaisesRegex(ValueError,'checksum'):
                release.install(self.pin,self.cache)

    def test_bad_archive_not_installed(self):
        self.tiny()
        (self.out/'linux-x64.zip').write_bytes(b'damaged')
        with self.assertRaisesRegex(ValueError,'Checksum'):
            release.install(self.pin,self.cache,self.out)
        self.assertFalse((self.cache/'runtime-v1.2.3/kit').exists())
        info = json.loads(self.pin.read_text())
        del info['assets']['linux-x64.zip']
        with self.assertRaises(ValueError):
            release.validate_manifest(info)

    def test_adding_a_platform_reuses_only_verified_installed_files(self):
        self.tiny()
        mac=release.install(self.pin,self.cache,self.out,platforms=['mac'])
        fetched=[]
        def respond(req,timeout):
            name=req.full_url.split('/')[-1]
            fetched.append(name)
            return Response((self.out/name).read_bytes())
        with patch('urllib.request.urlopen',side_effect=respond):
            both=release.install(self.pin,self.cache,platforms=['mac','linux-arm64'],reuse=mac)
            self.assertEqual(fetched,['linux-arm64.zip','preparation-tools.zip'])
            self.assertTrue((both/'Fieldbook.app/Contents/MacOS/Electron').is_file())
            (mac/'Fieldbook.app/Contents/MacOS/Electron').write_bytes(b'damaged')
            with self.assertRaisesRegex(ValueError,'checksum mismatch'):
                release.install(self.pin,self.cache,platforms=['mac','win-x64'],reuse=mac)

    def test_resume_or_full_restart(self):
        target = self.root/'test.zip'
        part = self.root/'test.zip.part'
        reference = self.root/'ref'
        reference.write_bytes(b'abcdef')
        meta = dict(size=6,sha256=release.sha(reference))
        for response in [Response(b'def',206,'bytes 3-5/6'), Response(b'abcdef')]:
            part.write_bytes(b'abc')
            with patch('urllib.request.urlopen',return_value=response) as http:
                release.fetch('https://example.org/test.zip',target,meta)
                self.assertEqual(http.call_args.args[0].get_header('Range'),'bytes=3-')
            self.assertEqual(target.read_bytes(),b'abcdef')
            target.unlink()
        for response,error in [(Response(b'abc'),OSError),
                               (Response(b'def',206,'bytes 2-4/6'),ValueError),
                               (Response(b'bad',206,'bytes 3-5/6'),ValueError)]:
            with patch('urllib.request.urlopen',return_value=response), self.assertRaises(error):
                release.fetch('https://example.org/test.zip',target,meta)
            self.assertFalse(target.exists())
        self.assertFalse(part.exists())

    def test_reject_unsafe_files(self):
        for name,kind in [('Runtime/linux-arm64/../outside',stat.S_IFREG),
                          ('Runtime/linux-arm64/link',stat.S_IFLNK),
                          ('Runtime/linux-arm64/CON',stat.S_IFREG),
                          ('Runtime/linux-x64/not-arm',stat.S_IFREG)]:
            path = self.root/'linux-arm64.zip'
            with zipfile.ZipFile(path,'w') as z:
                item = zipfile.ZipInfo(name)
                item.external_attr = (kind|0o644)<<16
                z.writestr(item,b'test')
            meta = dict(sha256=release.sha(path),size=path.stat().st_size,expanded=4)
            with self.assertRaises(ValueError):
                release.extract(path,meta,self.root/'temp')


if __name__=='__main__':
    unittest.main()
