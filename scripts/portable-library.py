"""Create readable, categorized copies of the original manuals on a Fieldbook drive."""
import sqlite3,sys,re,subprocess,shutil
from pathlib import Path
root=Path(sys.argv[1])
core=root/'Fieldbook.app/Contents/Resources/app/core'
dest=root/'Phone Library'
categories={'food-preparation':'Food','post-disaster':'Disaster preparedness','medicine':'Medical references','knots':'Knots','wilderness':'Outdoor skills','water':'Water'}
catalog=[]
seen=set()
def export(src,category,title):
    if not src.is_file():raise FileNotFoundError(src)
    if src.name in seen:return
    seen.add(src.name)
    folder=dest/category
    folder.mkdir(parents=True,exist_ok=True)
    name=re.sub(r'[\x00-\x1f/:*?"<>|]+',' - ',title).strip(' .')[:90]
    legacy=next((p for p in folder.glob('field-*'+src.suffix) if p.name.endswith(' - '+name+src.suffix)),None)
    out=legacy or folder/(name+src.suffix)
    if out.exists() and out.read_bytes()==src.read_bytes():
        catalog.append(str(out.relative_to(dest)))
        return
    if out.exists():out=folder/(name+' '+src.stem[:8]+src.suffix)
    if out.exists():raise FileExistsError(out)
    if subprocess.run(['cp','-c',src,out]).returncode:shutil.copyfile(src,out)
    if out.stat().st_size!=src.stat().st_size:raise IOError(out)
    catalog.append(str(out.relative_to(dest)))
for folder in [root/'Archives/Data/library',root/'Archives/Indexed']:
    for db in sorted(folder.glob('field-*.pdf.sqlite')):
        category=categories.get(db.name.split(' - ',1)[0][6:],'Other')
        with sqlite3.connect(db.resolve().as_uri()+'?mode=ro&immutable=1',uri=True) as con:
            for title,original in con.execute("select title, original from docs where original like '%.pdf' order by title"):
                if re.fullmatch(r'[a-f0-9]{64}\.pdf',original):export(folder/original,category,title)
for src in sorted((root/'Archives/Quick Guides').glob('*.txt')):
    export(src,'Quick guides',src.stem)
for src in sorted((root/'Archives/Data/guides').glob('*.txt')):
    export(src,'Guides',src.read_text().splitlines()[0])
(dest/'Start Here.txt').write_text("""FIELDBOOK   /   PHONE LIBRARY

In Files, open a subject folder and tap a PDF or text guide.
Copy essentials to On My iPhone before disconnecting the drive.
CDC materials are free on the agency website. No endorsement by CDC, ATSDR, HHS or the U.S. Government is implied. Some medical and technical material is historical.
Check publication dates and prefer current authoritative guidance.

For Wikipedia and other ZIM archives, install Kiwix in advance.
Open the Archives folder at the top level of the USB. Try a small ZIM first.
If Kiwix asks to import it, check available phone storage before continuing.
The full Wikipedia archive is about 119 GiB.

Download offline maps in your navigation app before leaving service.
Test the setup in airplane mode.

FILES

"""+'\n'.join(sorted(catalog))+'\n')
print(len(catalog),'files',flush=True)
