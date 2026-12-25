"""Ordered, bounded CPU transforms. The caller owns all database writes."""
from collections import deque
from read_ahead import prefetch
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
import os,subprocess,sys,time

def capacity(cores):
    # Leave one core for the reader/writer, and room for other active work.
    return max(1,min(6,int(cores*.85)))

def adjust(width,maximum,pressure,usage,load):
    if pressure!=1:return 1
    if usage>90 or load>5.5:return max(1,width-1)
    if usage<80 and load<5:return min(maximum,width+1)
    return width

def sample(width,maximum):
    if sys.platform!='darwin':return maximum
    try:
        pressure=int(subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],timeout=2))
        values=subprocess.check_output(['/bin/ps','-A','-o','%cpu='],timeout=2)
        usage=sum(map(float,values.split()))/(os.cpu_count() or 1)
        return adjust(width,maximum,pressure,usage,os.getloadavg()[0])
    except (OSError,ValueError,subprocess.SubprocessError):
        return 1

def batches(rows,weight):
    batch=[]
    size=0
    for row in rows:
        batch.append(row)
        size+=weight(row)
        if len(batch)>=256 or size>=8192:
            yield batch
            batch=[]
            size=0
    if batch:yield batch

def transform(fn,rows,weight):
    maximum=min(capacity(os.cpu_count() or 1),max(1,int(os.getenv('FIELD_MAP_WORKERS','6'))))
    groups=prefetch(batches(rows,weight))
    if maximum==1:
        for batch in groups:yield from fn(batch)
        return
    width=1
    check_at=0
    pending=deque()
    with ProcessPoolExecutor(max_workers=maximum,mp_context=get_context('spawn')) as pool:
        while True:
            if time.monotonic()>=check_at:
                width=sample(width,maximum)
                check_at=time.monotonic()+3
            while len(pending)<width:
                batch=next(groups,None)
                if batch is None:break
                if width==1:pending.append(fn(batch))
                else:pending.append(pool.submit(fn,batch))
            if not pending:break
            result=pending.popleft()
            yield from result if isinstance(result,list) else result.result()
