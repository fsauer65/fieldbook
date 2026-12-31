"""Fetch each US partition once and split the selected columns by state."""
from pathlib import Path
import sys
import time
import tempfile
from overture import RELEASE, STATES, US, files


def download(work,kind,extension=None):
    import duckdb
    db=duckdb.connect()
    db.execute("set threads=4; set memory_limit='1GB'; set http_timeout=120; set enable_progress_bar=false")
    ext=extension or work/'httpfs.duckdb_extension'
    if ext.exists():
        db.load_extension(str(ext.resolve()))
    else:
        db.execute('INSTALL httpfs; LOAD httpfs')
    places=kind=='places'
    state="replace(addresses[1].region,'US-','')" if places else "address_levels[1].value"
    valid="addresses[1].country='US' and operating_status='open' and confidence>=0.8" if places else "country='US' and number is not null and street is not null"
    cols='names.primary,addresses[1].freeform,addresses[1].locality,addresses[1].postcode,basic_category,confidence,id' if places else 'number,street,coalesce(address_levels[2].value,postal_city),postcode'
    folder=work/RELEASE/kind
    folder.mkdir(parents=True,exist_ok=True)
    parts=list(files(kind,US))
    for number,(i,url) in enumerate(parts,1):
        target=folder/str(i)
        print(f'Directory {kind.title()} · partition {number} of {len(parts)}',flush=True)
        if target.exists():continue
        query=f"""select {cols},round((bbox.ymin+bbox.ymax)*500000) as y,
            round((bbox.xmin+bbox.xmax)*500000) as x,{state} as st from read_parquet('{url}')
            where {valid} and {state} in {tuple(STATES)}"""
        for trial in range(5):
            try:
                with tempfile.TemporaryDirectory(dir=folder) as tmp:
                    dest=Path(tmp)/'part'
                    print('Reading',kind,i,flush=True)
                    db.execute("copy ("+query+") to '"+str(dest).replace("'","''")+"' (format csv,header false,partition_by(st))")
                    dest.rename(target)
                print('Done',kind,i,flush=True)
                break
            except Exception as exc:
                print(exc,flush=True)
                if trial==4:raise
                time.sleep(5*(trial+1))
    db.close()
    (folder/'complete').write_text(str(len(parts)))


if __name__=='__main__':
    download(Path(sys.argv[1]),sys.argv[2])
