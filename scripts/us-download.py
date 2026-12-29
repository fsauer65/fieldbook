"""Cache official county ZIPs independently for resumable nationwide builds."""
import concurrent.futures,os,re,subprocess,sys,zipfile
from pathlib import Path
from regions import county_order
if hasattr(os,'nice'):os.nice(12)
root=Path(sys.argv[1])
root.mkdir(exist_ok=True,parents=True)
base='https://www2.census.gov/geo/tiger/TIGER2025/ADDRFEAT/'
def fetch(url,path):
    if path.is_file():return
    temp=path.with_suffix('.part')
    subprocess.run(['curl','--fail','--silent','--show-error','--location','--retry','3','--max-time','300',url,'-o',str(temp)],check=True)
    if path.suffix=='.zip':
        with zipfile.ZipFile(temp) as z:
            if not z.namelist():raise ValueError('Empty ZIP')
    temp.replace(path)
fetch(base,root/'list')
fetch('https://download.geonames.org/export/zip/US.zip',root/'US.zip')
codes=county_order(set(re.findall(r'href="tl_2025_(\d{5})_addrfeat.zip"',(root/'list').read_text())))
if len(codes)<3100:raise RuntimeError('Incomplete Census directory')
def county(code):
    try:
        fetch(base+'tl_2025_'+code+'_addrfeat.zip',root/(code+'.zip'))
    except Exception as e:
        print('Failed',code,e,flush=True)
        return code
if __name__=='__main__':
    failures=[]
    with concurrent.futures.ThreadPoolExecutor(2 if os.getenv("FIELD_SHARED_USB")=="1" else 4) as pool:
        for i,failed in enumerate(pool.map(county,codes),1):
            if failed:failures.append(failed)
            if i%50==0:print(i,'/',len(codes),flush=True)
    if failures:raise SystemExit('Retry failed counties: '+' '.join(failures))
    print('Complete',len(codes))
