"""Sample the running Fieldbook downloader without injecting into workers."""
import os, subprocess, time, json
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler
from collections import Counter
from statistics import median
from argparse import ArgumentParser
parser=ArgumentParser(description=__doc__)
parser.add_argument('port',type=int)
parser.add_argument('--seconds',type=int,default=180)
args=parser.parse_args()
origin=f'http://127.0.0.1:{args.port}'
request=Request(origin+'/naip',b'{"action":"status"}',{'Origin':origin,'Content-Type':'application/json'})
local=build_opener(ProxyHandler({}))
start=time.monotonic()
samples=[]
def summary(rows):
    if len(rows)<2:return
    times=Counter()
    peak=Counter()
    transferred=0
    first={}
    durations=[]
    for a,b in zip(rows,rows[1:]):
        dt=b['at']-a['at']
        times['elapsed']+=dt
        if a['level']!=1:times['pressure']+=dt
        if 'Waiting for normal' in a['progress']:times['displayWait']+=dt
        for value in a['worker']:
            peak['NAIP']=max(peak['NAIP'],value[0]/1024)
        for size,pid,name,cpu in a['top']:
            peak[name]=max(peak[name],size/1024)
        for scene in b['files'].keys()-a['files'].keys():first[scene]=b['at']
        for scene in a['files'].keys()-b['files'].keys():
            if scene in first:durations.append(b['at']-first.pop(scene))
        transferred+=sum(max(0,size-a['files'].get(k,0)) for k,size in b['files'].items())
    print(json.dumps({'seconds':dict(times),'tilesAdded':rows[-1]['tiles']-rows[0]['tiles'],
        'sampledSceneCount':len(durations),'medianSceneLifetime':median(durations) if durations else None,
        'observedBytes':transferred,'sampledPeakRSSMiB':dict(peak.most_common(12))}),flush=True)
def run(*args):
    return subprocess.check_output(args,text=True).strip()
while time.monotonic()-start<args.seconds:
    with local.open(request,timeout=5) as response:data=json.load(response)
    level=int(run('/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'))
    procs=[]
    for line in run('ps','-axo','pid=,rss=,%cpu=,command=').splitlines():
        fields=line.split(None,3)
        if len(fields)<4:continue
        pid,kib,cpu,cmd=fields
        category=next((label for pattern,label in [('naip-bulk.py','NAIP'),('vectors.py','Wikipedia'),('sentinel.py','Sentinel'),('basemap.py','Basemap'),('valhalla','Routing'),('Fieldbook.app','Fieldbook'),('ChatGPT.app','ChatGPT')] if pattern in cmd),Path(cmd.split()[0]).name[:32])
        procs.append((int(kib),int(pid),category,float(cpu)))
    files={}
    for file in Path(os.environ['TMPDIR']).glob('Fieldbook-NAIP-*/*.tif'):
        try:files[file.name]=file.stat().st_size
        except FileNotFoundError:pass
    row=dict(at=time.time(),level=level,progress=data['progress'],tiles=(data.get('coverage') or {}).get('bits','').count('1'),
        metrics=data.get('metrics'),files=files,top=sorted(procs,reverse=True)[:8],worker=[p for p in procs if p[2]=='NAIP'])
    print(json.dumps(row),flush=True)
    samples.append(row)
    if not data['busy']:break
    time.sleep(2)

summary(samples)
