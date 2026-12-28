"""Build a new data tree using only the selected runtime and packaged importers."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
from importers import command

COLLECTIONS = (
    'other/appropedia_en_all_maxi_2026-02.zim',
    'other/energypedia_en_all_maxi_2026-06.zim',
    *(f'stack_exchange/{topic}.stackexchange.com_en_all_2026-10.zim'
      for topic in ('ham','outdoors','mechanics','gardening','diy')),
    'wikipedia/wikipedia_en_medicine_maxi_2026-10.zim',
    'wikipedia/wikipedia_en_all_maxi_2026-08.zim',
)
CURL = ['curl.exe' if os.name=='nt' else '/usr/bin/curl','-q','--proto','=https','-fsSL','--retry','3']


def digest(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def download(url, path, *, checksum=None, size=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix+'.part')
    if not path.is_file():
        subprocess.run([*CURL,'-C','-',url,'-o',tmp],check=True)
    source = path if path.is_file() else tmp
    if not source.stat().st_size or (size and source.stat().st_size != size):
        raise ValueError(f'Incomplete download {source}')
    if checksum and (not re.fullmatch('[0-9a-f]{64}',checksum) or digest(source)!=checksum):
        raise ValueError(f'Checksum failed for {source}')
    if source == tmp:
        tmp.replace(path)


class Build:
    def __init__(self, tools, binaries, target, work):
        self.src = tools/'source'
        self.bin = binaries
        self.target = target
        self.work = work
        self.root = work/'Archives'
        self.cache = work/'cache'
        self.data = self.root/'Data'
        self.worker = self.src/'scripts/import_worker.py'

    def run(self, name, *args):
        env = dict(os.environ, FIELD_ARCHIVES=str(self.root), FIELD_INDEX=str(self.data/'library'))
        subprocess.run([self.bin['python'],'-IBu','-X','utf8',self.worker,name,*args],
                       cwd=self.work,env=env,check=True)

    def initial(self, name):
        self.run(*command(name,self.root,initial=True,cache=self.cache))

    def foundation(self):
        self.data.mkdir(exist_ok=True,parents=True)
        for origin,name in [('library','guides'),('magnetic','magnetic')]:
            shutil.copytree(self.src/origin,self.data/name,dirs_exist_ok=True,
                            ignore=shutil.ignore_patterns('._*','.DS_Store'),copy_function=shutil.copyfile)
        shutil.copyfile(self.src/'fieldbook.json',self.work/'fieldbook.json')
        self.cache.mkdir(exist_ok=True)

    def models(self):
        models = json.loads((self.src/'scripts/models.json').read_text())
        for name, item in models.items():
            download(item['url'],self.data/name,checksum=item['sha256'])

    def maps(self):
        self.run('scripts/us-maps.py',self.cache/'us-maps',self.root,self.bin['node'],'--workers','1')

    def country(self):
        us = self.root/'US'
        us.mkdir(exist_ok=True)
        cache = self.cache/'us'
        self.run('scripts/us-download.py',cache)
        self.run('scripts/us-ranges.py',cache,us)
        download('https://download.geonames.org/export/dump/US.zip',cache/'places.zip')
        self.initial('places')
        self.initial('stores')
        download('https://data.transportation.gov/api/views/fc2s-wawr/files/596a301b-d548-4589-8c63-6b6a8dc34f30?download=true',
                 cache/'nad-txt.zip',size=8477543836)
        self.run('scripts/us-points.py',cache,us)
        self.run('scripts/us-report.py',us)

    def collections(self):
        for item in COLLECTIONS:
            path = self.root/Path(item).name
            url = 'https://download.kiwix.org/zim/'+item
            checksum = path.with_suffix('.zim.sha256')
            download(url+'.sha256',checksum)
            download(url,path,checksum=checksum.read_text().split()[0].lower())

    def manuals(self):
        self.run('scripts/manuals.py',self.cache/'manuals')
        folder = self.data/'library'
        self.run('scripts/pdf_contents.py',self.root,folder)
        self.run('scripts/sections.py',self.root/'Sections',*sorted(folder.glob('field-*.pdf.sqlite')))

    def outdoors(self):
        self.initial('outdoors')
        for script in ['vectors','release-search']:
            self.run('scripts/'+script+'.py',self.root/'Outdoors','--only','ref-')

    def searches(self):
        self.run('scripts/vectors.py',self.root)
        self.run('scripts/place-vectors.py',self.root,'--with-businesses')
        self.run('clustered.py',self.root)
        self.run('scripts/release-search.py',self.root)

    def books(self):
        feed = 'https://www.gutenberg.org/cache/epub/feeds/'
        for f in ['pg_catalog.csv','rdf-files.tar.bz2']:
            download(feed+f,self.cache/f)
        self.run('scripts/gutenberg.py',self.cache/'pg_catalog.csv',self.root,self.cache/'rdf-files.tar.bz2')
        self.run('book_vectors.py','build',self.root)

    def fixtures(self):
        # A failed attempt can leave nonempty tile directories and partial indexes.
        # Keep incomplete samples separate from the staged collection.
        with tempfile.TemporaryDirectory(dir=self.work) as tmp:
            sample = Build(self.src.parent, self.bin, self.target, Path(tmp))
            sample.foundation()
            sample.run('scripts/smoke_import.py', sample.root)
            sample.root.rename(self.root)

    def stages(self, smoke):
        if smoke:
            yield 'offline-fixtures', self.fixtures
        else:
            yield 'dependencies',lambda:self.run('scripts/check_imports.py')
            yield 'foundation', self.foundation
            yield 'models',self.models
            yield 'maps', self.maps
            yield 'satellite',lambda:self.run('scripts/satellite.py',self.cache/'nasa',self.root)
            yield 'nationwide',self.country
            yield 'business',lambda:self.initial('business')
            yield 'archives',self.collections
            yield 'manuals',self.manuals
            yield 'outdoors',self.outdoors
            yield 'reference',lambda:self.run('scripts/reference.py',self.root,self.cache/'reference')
            yield 'wikimed',lambda:self.initial('wikimed')
            yield 'dailymed',lambda:self.initial('dailymed')
            yield 'search',self.searches
            yield 'factbook',lambda:self.initial('factbook')
            yield 'books',self.books
            yield 'sentinel',lambda:self.run('scripts/sentinel.py',self.cache/'sentinel',self.root)
        yield 'phone-library', lambda:self.run('scripts/portable-library.py',self.work)


def initialize(kit, binaries, py_target, args):
    tools = kit/'Prepare Fieldbook'
    target = args.paths[0].resolve(strict=True) if args.paths else None
    work = target/'.fieldbook-init' if target else Path.cwd()
    build = Build(tools,binaries,target,work)
    smoke = args.action=='smoke'
    if args.action=='plan':
        for name,_ in build.stages(False):
            print(name)
        return
    for item in binaries.values():
        if not item.exists():
            raise FileNotFoundError(item)
    os.environ.update(FIELD_IMPORT_CORE=str(binaries['core']),FIELD_PYTHON_TARGET=py_target,
                      FIELD_IMPORT_WORKER=str(build.worker),FIELD_TILE_BUILDER=str(binaries['builder']),
                      FIELD_TILE_ROUTER=str(binaries['router']),FIELD_ROUTING_NODE=str(binaries['node']),
                      FIELD_MAP_WORKERS='1',FIELD_GPU='0',FIELD_METAL='0',PYTHONUTF8='1')
    if args.action=='check':
        with tempfile.TemporaryDirectory() as tmp:
            build.work=Path(tmp)
            build.run('scripts/check_imports.py')
        return
    if not target.is_dir() or target==kit or kit in target.parents or target in kit.parents:
        raise ValueError('Select a separate formatted destination')
    prep = runpy.run_path(str(tools/'prepare-drive.py'))
    manifest = digest(kit/prep['MANIFEST'])
    marker = work/'build.json'
    identity = dict(kit=manifest,mode=args.action,data_only=args.data_only)
    if any(os.path.lexists(target/name) for name in ('Personal.sqlite','Personal Documents','Fieldbook Personal.sparsebundle')):
        raise FileExistsError('Personal already exists at destination')
    if args.resume:
        prep['check'](work)
        prep['check'](marker)
    else:
        for name in (*prep['KIT'],*prep['DATA'],prep['MANIFEST']):
            if os.path.lexists(target/name):
                raise FileExistsError(target/name)
        work.mkdir()
        state = dict(identity,completed=[])
        marker.write_text(json.dumps(state))
    with (work/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        state = json.loads(marker.read_text())
        if any(state.get(k)!=v for k,v in identity.items()):
            raise ValueError('Resume with the same kit and mode')
        if not args.data_only:
            prep['prepare'](kit,kit,target,kit_only=True)
        def finish(name):
            state['completed'].append(name)
            tmp = marker.with_suffix('.tmp')
            tmp.write_text(json.dumps(state))
            tmp.replace(marker)
        for name, action in build.stages(smoke):
            if name in state['completed']:
                continue
            if smoke and name=='offline-fixtures' and build.root.is_dir():
                # Only a fully generated sample is renamed into this location.
                prep['check'](build.root)
                finish(name)
                continue
            print('Starting',name,flush=True)
            action()
            finish(name)
        for name in ('Phone Library','Archives'):
            src = work/name
            dst = target/name
            if name in state['completed']:
                prep['check'](dst)
                if not dst.is_dir():
                    raise NotADirectoryError(dst)
                continue
            if not src.exists() and state.get('publishing')==name and dst.is_dir():
                prep['check'](dst)
                finish(name)
                continue
            if os.path.lexists(dst):
                raise FileExistsError(dst)
            state['publishing']=name
            tmp=marker.with_suffix('.tmp')
            tmp.write_text(json.dumps(state))
            tmp.replace(marker)
            src.rename(dst)
            finish(name)
    print('Data published. The build cache remains in',work)
