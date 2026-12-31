import sys,unittest,json,tempfile,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import routing_guard as rg
import build_pressure as bp
import struct
from unittest.mock import Mock,patch
from map_stage import building,local_scratch,RESERVE,GIB
from map_workers import adjust,capacity
from regions import CODES,FIPS,selection,county_order,nationwide_order

class MapSettings(unittest.TestCase):
    def test_base_map_shapes_and_road_metadata(self):
        from basemap import encode,area_kind
        outer=[(0,0),(2,0),(2,2),(0,0)]
        hole=[(.5,.1),(.8,.1),(.8,.3),(.5,.1)]
        park,road=encode([(7,None,area_kind({'leisure':'park'}),[outer,hole],None,None),
                          (8,0,'Exit',[outer[:2]],2,'ramp')])
        self.assertEqual(park[1][:2],(7,'park'))
        self.assertEqual(json.loads(park[1][2]),json.loads(json.dumps([outer,hole])))
        self.assertEqual(park[2],(7,0,2,0,2))
        self.assertEqual(area_kind({'natural':'water'}),'water')
        self.assertIsNone(area_kind({'natural':'rock'}))
        self.assertEqual(road[1][4:],(2,'ramp',None))
        self.assertEqual(json.loads(road[1][3]),[[0,0],[2,0]])

    def test_offline_map_feature_tags(self):
        from basemap import road_style,landmark,area_kind
        self.assertEqual(area_kind({'building':'yes'}),'building')
        self.assertEqual(area_kind({'landuse':'forest'}),'wood')
        self.assertEqual(area_kind({'amenity':'parking'}),'parking')
        self.assertEqual(area_kind({'natural':'wetland'}),'wetland')
        self.assertEqual(landmark({'highway':'motorway_junction','ref':'7'}),('exit','Exit 7'))
        self.assertEqual(landmark({'natural':'spring'})[0],'sources')
        self.assertEqual(landmark({'emergency':'defibrillator'})[0],'emergency')
        self.assertEqual(landmark({'barrier':'gate'})[0],'obstacles')
        self.assertEqual(landmark({'tourism':'camp_site'})[0],'backcountry')
        style=road_style({'oneway':'-1','layer':'2','bridge':'yes','access':'private','surface':'dirt'})
        self.assertEqual(json.loads(style),dict(one=-1,layer=2,bridge=1,restricted=1,dirt=1))

    def test_pedestrian_crossing_signals(self):
        from basemap import pedestrian_crossing
        for tags in ({'highway':'traffic_signals','button_operated':'yes'},
                     {'highway':'traffic_signals','button_operated':'only'},
                     {'highway':'crossing','crossing':'unmarked'},
                     {'crossing:signals':'yes'},{'traffic_signals':'pedestrian_crossing'}):
            self.assertTrue(pedestrian_crossing(tags,True))
        for tags in ({'highway':'traffic_signals'}, {'amenity':'vending_machine','button_operated':'yes'},
                     {'highway':'crossing','foot':'no'}, {'highway':'elevator','button_operated':'yes'},
                     {'railway':'level_crossing','crossing:signals':'yes'},
                     {'highway':'traffic_signals','button_operated':'only','crossing':'no'}):
            self.assertFalse(pedestrian_crossing(tags,True))
        self.assertTrue(pedestrian_crossing({'highway':'path','crossing:signals':'yes'},False))
        self.assertFalse(pedestrian_crossing({'highway':'primary','crossing:signals':'yes'},False))

    def test_scratch_reserve(self):
        with patch('map_stage.sys.platform','darwin'),patch.dict(os.environ,FIELD_MAP_SCRATCH='1'),patch('map_stage.Path.stat',side_effect=[Mock(st_dev=1),Mock(st_dev=2)]),patch('map_stage.shutil.disk_usage',return_value=Mock(free=RESERVE+GIB)):
            self.assertIsNone(local_scratch(Path('test.sqlite'),[]))

    def test_incomplete_database_not_published(self):
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/'test.sqlite'
            with building(file) as db:db.execute('create table previous(id)')
            original=file.read_bytes()
            with self.assertRaisesRegex(RuntimeError,'failure'):
                with building(file) as db:
                    db.execute('create table partial(id)')
                    raise RuntimeError('failure')
            self.assertEqual(original,file.read_bytes())
            self.assertEqual(list(file.parent.iterdir()),[file])

    def test_worker_limits(self):
        self.assertEqual(capacity(8),6)
        self.assertEqual(adjust(3,6,1,55,3),4)
        self.assertEqual(adjust(4,6,1,85,3),4)
        self.assertEqual(adjust(4,6,1,95,3),3)
        self.assertEqual(adjust(4,6,1,45,6),3)
        self.assertEqual(adjust(6,6,2,55,3),1)

    def test_us_and_regional(self):
        before=os.getcwd()
        with tempfile.TemporaryDirectory() as temp:
            try:
                os.chdir(temp)
                def read(names):
                    Path('fieldbook.json').write_text(json.dumps({'detailedMaps':names}))
                    return selection()
                self.assertEqual(len(set(read(['US']))),51)
                self.assertEqual(read(['US']),CODES)
                self.assertEqual(nationwide_order(),CODES)
                self.assertEqual(nationwide_order(us_first=['VT'])[:2],['VT','AL'])
                self.assertEqual(len(set(FIPS.values())),51)
                counties=[f+'001' for f in reversed(list(FIPS.values()))]+['41003','72001']
                self.assertEqual(county_order(counties),sorted(counties[:-1]))
                self.assertEqual(read(['WA','or']),['WA','OR'])
                self.assertEqual(nationwide_order(us_first=['VT']),nationwide_order())
                self.assertEqual(nationwide_order(),['WA','OR']+[c for c in CODES if c not in ('WA','OR')])
                self.assertEqual(county_order(counties)[:4],['53001','41001','41003','01001'])
                self.assertEqual(sorted(county_order(counties)),sorted(counties[:-1]))
                with self.assertRaises(ValueError):read(['US','OR'])
                with self.assertRaises(ValueError):read(['FL','fl'])
            finally:os.chdir(before)

class Scheduling(unittest.TestCase):
    def setUp(self):
        import runpy
        self.maps=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/us-maps.py'))

    def test_national_example_uses_nearby_available_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            trips=[[[45,-120],[45,-119]],[[39,-97],[39,-96]],[]]
            for i,code in enumerate(CODES):
                (root/code).mkdir()
                (root/code/'region.json').write_text(json.dumps(dict(boxes=[[i,1,2,3]],example=trips[min(i,2)])))
            self.maps['metadata'](root)
            meta=json.loads((root/'region.json').read_text())
            self.assertEqual(meta['states'],CODES)
            self.assertEqual([b[0] for b in meta['boxes']],list(range(51)))
            self.assertEqual(meta['example'],trips[1])

    def test_assist_avoids_active_and_complete_states(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'CA').mkdir()
            (root/'CA/ready').touch()
            (root/'state-CT').mkdir()
            self.assertEqual(self.maps['pending'](['CA','CT','TX','VT','VT'],root,root),['TX','VT'])

    @patch('routing_storage.prepare_route_cache')
    def test_route_overlaps_independent_state_and_validates_after_graph(self,prepare_cache):
        from threading import Barrier
        pipeline=self.maps['pipeline']
        pair=Barrier(2,timeout=3)
        events=[]
        def build(*args):
            pair.wait()
            events.append('graph')
        def state(tasks,code,*args):
            tasks[code]=((),lambda:pair.wait())
        with tempfile.TemporaryDirectory() as tmp,patch.dict(pipeline.__globals__,
                state_tasks=state,build_graph=build,run=lambda *args:events.append('check')):
            pipeline(['VT'],Path(tmp),Path(tmp),'node',2,graph=True)
            prepare_cache.assert_called_once_with(Path(tmp))
            self.assertEqual(events,['graph','check'])

    def test_dependency_failure_blocks_only_descendants(self):
        done=[]
        def fail():raise ValueError('fixture failure')
        tasks={'VT':((),fail),'overview':(('VT',),lambda:done.append('bad')),
               'publish':(('overview',),lambda:done.append('bad')),
               'WY':((),lambda:done.append('WY'))}
        with self.assertRaisesRegex(RuntimeError,'VT'):
            self.maps['schedule'](tasks,1)
        self.assertEqual(done,['WY'])

    def test_invalid_plan_rejected_before_work(self):
        from graphlib import CycleError
        work=Mock()
        with self.assertRaises(CycleError):
            self.maps['schedule']({'a':(('b',),work),'b':(('a',),work)},2)
        with self.assertRaises(ValueError):
            self.maps['schedule']({'a':(('missing',),work)},2)
        work.assert_not_called()

    def test_state_branches_and_publish(self):
        from threading import Barrier
        pipeline=self.maps['pipeline']
        pair=Barrier(2,timeout=3)
        done=set()
        def execute(args,work):
            script=Path(args[2] if args[1]=='-B' else args[1]).name
            if script in ('basemap.py','addresses.py'):
                pair.wait()
                (work/'runtime'/('map.sqlite' if script=='basemap.py' else 'addresses.sqlite')).touch()
            elif script=='aliases.js':self.assertIn('addresses.py',done)
            else:self.assertIn('basemap.py',done)
            done.add(script)
        with tempfile.TemporaryDirectory() as tmp,patch.dict(pipeline.__globals__,
                acquire=Mock(),check=Mock(),run=execute,validate=Mock()):
            root=Path(tmp)
            pipeline(['VT'],root,root,'node',2)
            self.assertEqual(done,{'basemap.py','addresses.py','aliases.js','overview.py','regions.py'})
            self.assertTrue((root/'VT/ready').exists())
            pipeline(['VT'],root,root,'node',2)
            pipeline.__globals__['acquire'].assert_called_once()

    @patch('routing_storage.prepare_route_cache')
    def test_resumed_pack_runs_terrain_while_routing(self,prepare_cache):
        from threading import Event
        pipeline=self.maps['pipeline']
        ready=Event()
        events=[]
        def graph(*args):
            self.assertTrue(ready.wait(4))
            events.append('graph')
        def terrain(*args):
            self.assertIn('metadata',events)
            ready.set()
        with tempfile.TemporaryDirectory() as tmp,patch.dict(pipeline.__globals__,
                build_graph=graph,run=lambda *a:events.append('check'),terrain=terrain,
                metadata=lambda *a:events.append('metadata'),overview=lambda *a:events.append('overview')):
            pipeline([],Path(tmp),Path(tmp),'node',2,graph=True,full=True)
            prepare_cache.assert_called_once_with(Path(tmp))
            self.assertEqual(events,['overview','metadata','graph','check'])

    @patch('routing_storage.prepare_route_cache')
    def test_graph_only_skips_states_and_terrain(self,prepare_cache):
        pipeline=self.maps['pipeline']
        with tempfile.TemporaryDirectory() as tmp,patch.dict(pipeline.__globals__,
                build_graph=Mock(),run=Mock(),terrain=Mock(),state_tasks=Mock()):
            pipeline([],Path(tmp),Path(tmp),'node',1,graph=True)
            prepare_cache.assert_called_once_with(Path(tmp))
            pipeline.__globals__['build_graph'].assert_called_once()
            pipeline.__globals__['state_tasks'].assert_not_called()
            pipeline.__globals__['terrain'].assert_not_called()

class RoutingGuard(unittest.TestCase):
    def test_only_confirmed_critical(self):
        with patch.object(bp.sys,'platform','darwin'),patch.object(bp.subprocess,'check_output',side_effect=[b'1',b'2',b'4',OSError()]):
            self.assertEqual([bp.critical() for _ in range(4)],[False,False,True,False])

    def test_one_worker(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.assertFalse(bp.imagery_active(root))
            with (root/'.sentinel-supervisor.lock').open('a') as lock:
                bp.fcntl.flock(lock,bp.fcntl.LOCK_EX)
                self.assertTrue(bp.imagery_active(root))
                proc=Mock(returncode=0)
                proc.poll.side_effect=[None,0]
                with patch.object(rg,'critical',return_value=True),patch.object(rg,'terminate') as stop:
                    self.assertTrue(rg.supervise(proc,root/'maps/roads'))
                    stop.assert_not_called()
            proc=Mock()
            proc.poll.return_value=None
            with patch.object(rg,'critical',return_value=True),patch.object(rg,'terminate') as stop:
                self.assertFalse(rg.supervise(proc,root/'maps/roads'))
                stop.assert_called_once_with(proc)

    def test_image_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            first,second=Mock(),Mock(returncode=0)
            first.poll.return_value=None
            second.poll.return_value=0
            with patch.object(bp,'critical',side_effect=[False,True,True,False,False]),patch.object(bp.time,'sleep'),patch.object(bp,'terminate') as stop,patch.object(bp.subprocess,'Popen') as spawn:
                spawn.return_value.__enter__.side_effect=[first,second]
                bp.monitor_images(Path(tmp),['worker'])
                self.assertEqual(spawn.call_count,2)
                stop.assert_any_call(first)

    def test_restore_after_interruption(self):
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)/'roads.building'
            backup=Path(tmp)/'roads.building.before-.done-build'
            backup.mkdir()
            (backup/'config.json').write_text('{}')
            (backup/'.done-parsenodes').touch()
            stage.mkdir()
            (stage/'partial').touch()
            rg.restore(stage)
            self.assertTrue((stage/'.done-parsenodes').exists())
            self.assertFalse((stage/'partial').exists())

    @unittest.skipUnless(sys.platform=='darwin','APFS clone')
    def test_reuse_completed_tiles(self):
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)/'roads.guarded'
            backup=Path(tmp)/'roads.guarded.before-.done-build'
            (backup/'tiles').mkdir(parents=True)
            (backup/'config.json').write_text('{}')
            (backup/'.done-constructedges').touch()
            rows=[dict(graphid=dict(level=2,tile_id=i,value=i*8+2),node_index=i) for i in (1,2)]
            manifest=json.dumps({'tiles':rows})
            (backup/'tiles/tile_manifest.json').write_text(manifest)
            def write(row,partial=False):
                t=rg.tile_path(stage/'tiles',row)
                t.parent.mkdir(parents=True,exist_ok=True)
                data=bytearray(280)
                struct.pack_into('<Q',data,0,row['graphid']['value'])
                data[16:21]=b'3.9.3'
                struct.pack_into('<I',data,224,280)
                t.write_bytes(data[:275] if partial else data)
            write(rows[0])
            write(rows[1],True)
            rg.restore(stage)
            def finish(proc,path):
                proc.wait()
                self.assertEqual(json.loads((path/'tiles/tile_manifest.json').read_text())['tiles'],rows[1:])
                write(rows[1])
                return True
            with patch.object(rg,'supervise',side_effect=finish),patch.object(rg,'wait_for_clear'):
                rg.run_stage([sys.executable,'-c','pass'],stage,stage/'.done-build')
            self.assertTrue((stage/'.done-build').exists())
            self.assertEqual((stage/'tiles/tile_manifest.json').read_text(),manifest)

if __name__=='__main__':unittest.main()
