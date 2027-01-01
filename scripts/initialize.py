"""Build a new data tree using only the selected runtime and packaged importers."""
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from importers import command

SCRIPTS = Path(__file__).resolve().parent
PHOTO_RELEASE = '288768067e3549e53b85120fd12fdedc2aac84858fff08b2e2c65b51e9e87cb4'
USDA_RELEASE = '2026-10-29'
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
        worker = self.worker
        if name in ('scripts/food-images.py','scripts/food-catalog.py','scripts/open-food-facts.py',
                    'scripts/sentinel.py','scripts/us-download.py'):
            worker = SCRIPTS/'import_worker.py'
            env.update(FIELD_IMPORT_MODULES=str(self.src.parent/'modules'),FIELD_IMPORT_WORKER=str(worker))
        subprocess.run([self.bin['python'],'-IBu','-X','utf8',worker,name,*args],
                       cwd=self.work,env=env,check=True)

        # Preserve the source version even before the first manual refresh.
        if name in ('scripts/food-images.py','scripts/food-catalog.py'):
            version = PHOTO_RELEASE if name=='scripts/food-images.py' else USDA_RELEASE
            db = sqlite3.connect(Path(args[1]).as_uri()+'?mode=rw',uri=True)
            try:
                runpy.run_path(str(SCRIPTS/'update-food.py'))['record'](db,version)
            finally:
                db.close()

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

    def food_images(self):
        shutil.copyfile(SCRIPTS.parent/'OpenFoodFacts-NOTICE.txt',self.root/'OpenFoodFacts-NOTICE.txt')
        manifest = self.cache/'food-photos.csv'
        options = []
        if not manifest.exists():
            source = self.cache/'food.parquet'
            download('https://huggingface.co/datasets/openfoodfacts/product-database/resolve/'
                     '027bc8b255e09b1a22b8eee0955b1d0065bae507/food.parquet', source,
                     checksum=PHOTO_RELEASE)
            spec = json.loads((SCRIPTS/'food-wheels.json').read_text())[os.environ['FIELD_PYTHON_TARGET']]
            wheel = self.cache/Path(spec['url']).name
            download(spec['url'],wheel,checksum=spec['sha256'])
            options = ['--source',source,'--wheel',wheel]
        self.run('scripts/food-images.py',manifest,self.root/'FoodImages.sqlite','--workers','48',*options)

    def world_download(self):
        download('https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz',
                 self.cache/'products.tsv.gz')

    def usda_download(self):
        download(f'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_csv_{USDA_RELEASE}.zip',
                 self.cache/'usda.zip',checksum='17f1e52ea91854d8c6c266487597bf1dd6ce63441bfe27c9e61f64e2768440c7')

    def address_sources(self):
        cache = self.cache/'us'
        download('https://data.transportation.gov/api/views/fc2s-wawr/files/596a301b-d548-4589-8c63-6b6a8dc34f30?download=true',
                 cache/'nad-txt.zip',size=8477543836)
        download('https://download.geonames.org/export/dump/US.zip',cache/'places.zip')
        self.run('scripts/us-download.py',cache)

    def country(self):
        us = self.root/'US'
        us.mkdir(exist_ok=True)
        cache = self.cache/'us'
        self.run('scripts/us-ranges.py',cache,us)
        self.initial('places')
        self.initial('stores')
        self.run('scripts/us-points.py',cache,us)
        self.run('scripts/us-report.py',us)

    def collections(self):
        for item in reversed(COLLECTIONS):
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

    def book_downloads(self):
        feed = 'https://www.gutenberg.org/cache/epub/feeds/'
        for f in ['pg_catalog.csv','rdf-files.tar.bz2']:
            download(feed+f,self.cache/f)

    def books(self):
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
            # Priority order among ready stages. Start the long network tails first.
            yield 'food-images',self.food_images
            yield 'sentinel',lambda:self.run('scripts/sentinel.py',self.cache/'sentinel',self.root)
            yield 'maps',self.maps
            yield 'archives',self.collections
            yield 'overture-download',lambda:self.run('scripts/update-overture.py',self.root,'--download')
            yield 'address-downloads',self.address_sources
            yield 'models',self.models
            yield 'world-download',self.world_download
            yield 'usda-download',self.usda_download
            yield 'book-downloads',self.book_downloads
            yield 'nationwide',self.country
            yield 'business',lambda:self.initial('business')
            yield 'overture',lambda:self.initial('overture')
            yield 'usda',lambda:self.run('scripts/food-catalog.py',self.cache/'usda.zip',self.root/'BrandedFoods.sqlite')
            yield 'world-foods',lambda:self.run('scripts/open-food-facts.py',self.cache/'products.tsv.gz',self.root/'OpenFoodFacts.sqlite')
            yield 'satellite',lambda:self.run('scripts/satellite.py',self.cache/'nasa',self.root)
            yield 'manuals',self.manuals
            yield 'outdoors',self.outdoors
            yield 'reference',lambda:self.run('scripts/reference.py',self.root,self.cache/'reference')
            yield 'wikimed',lambda:self.initial('wikimed')
            yield 'dailymed',lambda:self.initial('dailymed')
            yield 'search',self.searches
            yield 'factbook',lambda:self.initial('factbook')
            yield 'books',self.books
        yield 'phone-library', lambda:self.run('scripts/portable-library.py',self.work)


# Ordered by Build.stages. Only the coordinator writes the resume marker.
REQUIRES = {
    'nationwide': {'address-downloads'},
    'business': {'maps','nationwide'},
    'overture': {'business','overture-download'},
    'usda': {'usda-download'},
    'world-foods': {'world-download'},
    'manuals': {'models'},
    'outdoors': {'models'},
    'wikimed': {'archives'},
    'search': {'models','archives','manuals','outdoors','reference','wikimed','dailymed','business'},
    'books': {'models','reference','book-downloads','search'},
}
# These create large random-write databases or build memory-heavy indexes.
# Keep them serial while the network stages stream and batch their writes.
INDEXERS = {'maps','nationwide','business','overture','usda','world-foods','search','books',
            'satellite','outdoors','wikimed','dailymed'}


def schedule(stages, completed, finish, jobs):
    pending = {name:action for name,action in stages if name not in completed}
    done = set(completed)
    failed = {}
    active = {}
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        while pending or active:
            for name in list(pending):
                if len(active) >= jobs:
                    break
                if not REQUIRES.get(name,set()) <= done:
                    continue
                if name in INDEXERS and INDEXERS.intersection(active.values()):
                    continue
                print('Starting',name,flush=True)
                active[pool.submit(pending.pop(name))] = name
            if not active:
                if failed:
                    break
                raise RuntimeError('Unresolved dependencies: '+', '.join(pending))
            for future in wait(active,return_when=FIRST_COMPLETED).done:
                name = active.pop(future)
                try:
                    future.result()
                except Exception as error:
                    # Let independent work finish. Never publish a partial library.
                    failed[name] = error
                    print('Failed',name,error,flush=True)
                else:
                    finish(name)
                    done.add(name)
                    print('Completed',name,flush=True)
    if failed:
        raise RuntimeError('Resume failed stages: '+', '.join(failed)) from next(iter(failed.values()))


def initialize(kit, binaries, py_target, args):
    tools = kit/'Prepare Fieldbook'
    target = args.paths[0].resolve(strict=True) if args.paths else None
    work = target/'.fieldbook-init' if target else Path.cwd()
    build = Build(tools,binaries,target,work)
    smoke = args.action=='smoke'
    jobs = getattr(args,'jobs',4)
    if args.action=='plan':
        for name,_ in build.stages(False):
            print(name)
        print(f'Up to {jobs} concurrent stages, longest ready downloads first. One heavy indexer at a time.')
        return
    for item in binaries.values():
        if not item.exists():
            raise FileNotFoundError(item)
    os.environ.update(FIELD_IMPORT_CORE=str(binaries['core']),FIELD_PYTHON_TARGET=py_target,
                      FIELD_IMPORT_WORKER=str(build.worker),FIELD_TILE_BUILDER=str(binaries['builder']),
                      FIELD_TILE_ROUTER=str(binaries['router']),FIELD_ROUTING_NODE=str(binaries['node']),
                      FIELD_SHARED_USB='1' if jobs>1 else '0',FIELD_MAP_WORKERS='1',FIELD_GPU='0',FIELD_METAL='0',PYTHONUTF8='1')
    if args.action=='check':
        with tempfile.TemporaryDirectory() as tmp:
            build.work=Path(tmp)
            build.run('scripts/check_imports.py')
        return
    in_place = getattr(args,'in_place',False)
    if in_place and target != kit:
        raise ValueError('An in-place build must use the runtime drive')
    if not target.is_dir() or (target==kit and not in_place) or kit in target.parents or target in kit.parents:
        raise ValueError('Select a separate formatted destination')
    prep = runpy.run_path(str(tools/'prepare-drive.py'))
    manifest_path = kit/prep['MANIFEST']
    prep['check'](manifest_path)
    manifest = digest(manifest_path)
    marker = work/'build.json'
    identity = dict(kit=manifest,mode=args.action,data_only=args.data_only)
    if in_place:
        identity['in_place'] = True
    if any(os.path.lexists(target/name) for name in ('Personal.sqlite','Personal Documents','Fieldbook Personal.sparsebundle')):
        raise FileExistsError('Personal already exists at destination')
    if args.resume:
        prep['check'](work)
        prep['check'](marker)
    else:
        for name in prep['DATA'] if in_place else (*prep['KIT'],*prep['DATA'],prep['MANIFEST']):
            if os.path.lexists(target/name):
                raise FileExistsError(target/name)
    if in_place:
        print('Checking the existing runtime…',flush=True)
        platforms = prep['installed_platforms'](kit)
        if prep['expected_hashes'](kit,platforms) != prep['kit_hashes'](kit,platforms):
            raise ValueError('Runtime checksum mismatch. Use a trusted, intact kit.')
    if not args.resume:
        work.mkdir()
        state = dict(identity,completed=[])
        marker.write_text(json.dumps(state))
    with (work/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        state = json.loads(marker.read_text())
        if any(state.get(k)!=v for k,v in identity.items()):
            raise ValueError('Resume with the same kit and mode')
        if in_place:
            for name in prep['DATA']:
                if os.path.lexists(target/name) and name not in state['completed'] and state.get('publishing')!=name:
                    raise FileExistsError(target/name)
        elif not args.data_only:
            prep['prepare'](kit,kit,target,kit_only=True)
        def finish(name):
            state['completed'].append(name)
            tmp = marker.with_suffix('.tmp')
            tmp.write_text(json.dumps(state))
            tmp.replace(marker)
        stages = dict(build.stages(smoke))
        if not smoke:
            for name in ('dependencies','foundation'):
                action = stages.pop(name)
                if name not in state['completed']:
                    print('Starting',name,flush=True)
                    action()
                    finish(name)
            phone = stages.pop('phone-library')
            schedule(stages.items(),state['completed'],finish,jobs)
            stages = {'phone-library':phone}
        for name, action in stages.items():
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
