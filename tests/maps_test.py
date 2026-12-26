import sys,unittest,json,tempfile,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import signal,routing_guard as rg
from unittest.mock import Mock,patch,call
from map_stage import building,local_scratch,RESERVE,GIB
from map_workers import adjust,capacity
from regions import CODES,FIPS,selection,county_order,nationwide_order

class MapSettings(unittest.TestCase):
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

    def test_route_overlaps_independent_state_and_validates_after_graph(self):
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

    def test_resumed_pack_runs_terrain_while_routing(self):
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
            self.assertEqual(events,['overview','metadata','graph','check'])

    def test_graph_only_skips_states_and_terrain(self):
        pipeline=self.maps['pipeline']
        with tempfile.TemporaryDirectory() as tmp,patch.dict(pipeline.__globals__,
                build_graph=Mock(),run=Mock(),terrain=Mock(),state_tasks=Mock()):
            pipeline([],Path(tmp),Path(tmp),'node',1,graph=True)
            pipeline.__globals__['build_graph'].assert_called_once()
            pipeline.__globals__['state_tasks'].assert_not_called()
            pipeline.__globals__['terrain'].assert_not_called()

class RoutingGuard(unittest.TestCase):
    def test_transient_warning(self):
        proc=Mock(returncode=0)
        proc.poll.side_effect=[None]*4+[0,0]
        with patch.object(rg,'pressure',side_effect=[2,1,1,1]),patch.object(rg.time,'monotonic',side_effect=[0,1,2,31]),patch.object(rg.os,'getloadavg',return_value=(1,1,1)):
            self.assertTrue(rg.supervise(proc,'.'))
        self.assertEqual(proc.send_signal.call_args_list,[call(signal.SIGSTOP),call(signal.SIGCONT)])
        proc.kill.assert_not_called()

    def test_warning_waits_indefinitely_and_restarts_healthy_timer(self):
        proc=Mock(returncode=0)
        levels=[2,2,1,1,2,1,1,1,1,1]
        proc.poll.side_effect=[None]*len(levels)+[0,0]
        with patch.object(rg,'pressure',side_effect=levels), \
             patch.object(rg.time,'monotonic',side_effect=[0,3600,3629,3800,3829,3830,3859,3860]) as clock, \
             patch.object(rg.os,'getloadavg',side_effect=[(v,0,0) for v in [1,1,1,7,6,6,6]]):
            self.assertTrue(rg.supervise(proc,'.'))
            self.assertEqual(clock.call_count,8)
        self.assertEqual(proc.send_signal.call_args_list,[call(signal.SIGSTOP),call(signal.SIGCONT)])
        proc.kill.assert_not_called()

    def test_critical_release_even_when_already_paused(self):
        for levels in ([4],[2,2,4]):
            proc=Mock()
            proc.poll.return_value=None
            with patch.object(rg,'pressure',side_effect=levels):
                self.assertFalse(rg.supervise(proc,'.'))
            proc.kill.assert_called_once()

    def test_long_wait(self):
        with patch.object(rg,'ready',side_effect=[False]*70+[True]*5+[False]+[True]*6),patch.object(rg.time,'sleep') as sleep:
            rg.recover('.')
            self.assertEqual(sleep.call_count,82)

    def test_thread_limits(self):
        self.assertEqual(rg.worker_limit('initialize',8,1,10),4)
        self.assertEqual(rg.worker_limit('initialize',8,5,35),3)
        self.assertEqual(rg.worker_limit('initialize',8,1,10,2),1)
        self.assertEqual(rg.worker_limit('initialize',8,5.6,45),1)
        self.assertEqual(rg.worker_limit('initialize',8,3,63),1)
        self.assertEqual(rg.worker_limit('build',8,5.6,35),2)
        self.assertEqual(rg.worker_limit('build',8,5,33),3)
        self.assertEqual(rg.worker_limit('build',8,3,80),1)
        self.assertEqual(rg.worker_limit('build',8,5,40,1),1)
        for first in ('parserelations','parsenodes','buildareas'):
            self.assertEqual(rg.worker_limit(first,8,1,10),4)
            self.assertEqual(rg.worker_limit(first,8,4.5,10),2)
            self.assertEqual(rg.worker_limit(first,8,3,50),2)
            self.assertEqual(rg.worker_limit(first,8,1,10,2),2)
        for load,busy,expected in [(2,40,4),(4,40,4),(5,40,3),(6,40,1),(1,92,1)]:
            self.assertEqual(rg.worker_limit('build',8,load,busy),expected)
        self.assertEqual(rg.worker_limit('enhance',2,1,10),1)

    def test_command_preserves_inputs(self):
        cmd=['valhalla','-j','1','-s','build','-e','build','us.pbf']
        with patch.object(rg.os,'cpu_count',return_value=8),patch.object(rg.os,'getloadavg',return_value=(1,)),patch.object(rg.subprocess,'check_output',return_value=b'50 30'):
            for ceiling in [4,2,1]:
                attempt,jobs=rg.stage_command(cmd,ceiling)
                self.assertEqual(jobs,ceiling)
                self.assertEqual(attempt,cmd[:2]+[str(ceiling)]+cmd[3:])
                self.assertEqual(cmd[2],'1')

    def test_monitor_timeout_holds_until_healthy(self):
        timeout=rg.subprocess.TimeoutExpired('sysctl',2)
        with patch.object(rg.shutil,'disk_usage',return_value=Mock(free=100*2**30)),patch.object(rg.subprocess,'check_output',side_effect=[timeout,b'1',timeout,b'4']):
            self.assertEqual([rg.pressure('.') for _ in range(4)],[2,1,2,4])

    def test_low_disk(self):
        with patch.object(rg.shutil,'disk_usage',return_value=Mock(free=1)):
            with self.assertRaisesRegex(RuntimeError,'50 GiB'):rg.pressure('.')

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
    def test_stage_retry(self):
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)/'roads.building'
            stage.mkdir()
            marker=stage/'.done-build'
            (stage/'config.json').write_text('{}')
            (stage/'data').write_text('original')
            attempts=[]
            def finish(proc,path):
                proc.wait()
                self.assertEqual((path/'data').read_text(),'original!')
                attempts.append(proc.args[-3])
                return len(attempts)==3
            with patch.object(rg,'ready',return_value=True),patch.object(rg,'supervise',side_effect=finish),patch.object(rg,'recover') as recover:
                with patch.object(rg.os,'cpu_count',return_value=8),patch.object(rg.os,'getloadavg',return_value=(1,)),patch.object(rg.subprocess,'check_output',return_value=b'50 30'):
                    rg.run_stage([sys.executable,'-c',"open('data','a').write('!')",'-j','1','-s','build'],stage,marker)
            self.assertTrue(marker.exists())
            self.assertEqual(attempts,["4","2","1"])
            self.assertEqual(recover.call_count,2)

if __name__=='__main__':unittest.main()
