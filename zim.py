"""Read embedded Kiwix indexes without extracting the encyclopedia."""
import json,sys,re,libzim
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from texts import read,lead
root=Path(sys.argv[1])
request=json.load(sys.stdin)
files={p.name:p for p in root.glob('*.zim') if not p.name.startswith('zimgit-')}
if 'file' in request:
    name,path=request['file'],request['path']
    archive=libzim.reader.Archive(str(files[name]))
    print(json.dumps(dict(title=archive.get_entry_by_path(path).title,source=name+' • '+path,body=read(archive,path),summary=lead(archive.get_entry_by_path(path)) if name.startswith("wikipedia_") else "")))
else:
    rows=[]
    terms=re.findall(r'\w+',request['q'].lower())[:10]
    scoring=request.get("terms",terms)
    medicine=max((n for n in files if n.startswith('wikipedia_en_medicine')),default='')
    for name,p in files.items():
        if name.startswith('wikipedia_en_medicine') and name!=medicine:continue
        if "names" in request and name not in request["names"]:continue
        try:
            z=libzim.reader.Archive(str(p))
            if not z.has_fulltext_index:continue
            query=libzim.search.Query().set_query(' '.join(terms))
            results=libzim.search.Searcher(z).search(query)
            count=0
            for hit in results.get_results(0,18):
                if hit.path.startswith(('Category:','Special:','File:','Template:')):continue
                if "names" in request:
                    rows.append(dict(title=hit.title,id=[name,hit.path]))
                    count+=1
                    if count>=10:break
                    continue
                body=read(z,hit.path)
                if not body:continue
                i=max(range(len(body)),key=lambda i:len(set(scoring).intersection(re.findall(r"\w+",body[i].lower())))+min(len(body[i]),150)/200)
                rows.append(dict(title=hit.title,doc=[name,hit.path],para=i,body=body[i][:850],kind='text'))
                count+=1
                if count>=3:break
        except Exception as e:print(name,str(e),file=sys.stderr)
    print(json.dumps(rows))
