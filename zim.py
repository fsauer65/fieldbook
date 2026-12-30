"""Read embedded Kiwix indexes without extracting the encyclopedia."""
import json,sys,re,libzim
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from texts import read,lead
root=Path(sys.argv[1])
files={p.name:p for p in root.glob('*.zim') if not p.name.startswith('._')}
if '--assets' in sys.argv:
    # Reuse an open archive for a burst of CSS, fonts and illustrations.
    import base64
    allowed={'image/jpeg','image/png','image/webp','image/gif','image/avif','image/svg+xml',
             'text/css','font/woff','font/woff2','font/ttf','font/otf','application/font-woff',
             'audio/ogg','audio/mpeg','audio/webm','audio/wav','video/webm','video/mp4','video/ogg'}
    current=None
    for line in sys.stdin:
        try:
            name,path=json.loads(line)
            if name!=current:
                archive=libzim.reader.Archive(str(files[name]))
                current=name
            item=archive.get_entry_by_path(path).get_item()
            if item.mimetype not in allowed or item.size>16*1024**2:raise ValueError()
            print(item.mimetype,base64.b64encode(item.content).decode('ascii'),flush=True)
        except Exception:
            print('-',flush=True)
    sys.exit()
request=json.load(sys.stdin)
if 'wiki' in request:
    name,path=request['wiki']
    if name not in files or not isinstance(path,str) or not path:
        raise ValueError('Unknown archive')
    names=[name]
    if name.startswith('wikipedia_en_medicine'):
        names.extend(sorted((k for k in files if k.startswith('wikipedia_en_all')),reverse=True))
    for name in names:
        archive=libzim.reader.Archive(str(files[name]))
        if archive.has_entry_by_path(path):break
    else:raise ValueError('Entry unavailable offline')
    entry=archive.get_entry_by_path(path)
    for _ in range(12):
        if not entry.is_redirect:break
        entry=entry.get_redirect_entry()
    else:raise ValueError('Redirect loop')
    item=entry.get_item()
    if item.mimetype!='text/html' or len(item.content)>12*1024**2:raise ValueError('Unsupported article')
    if request.get('photo'):
        from html.parser import HTMLParser

        class LeadPhoto(HTMLParser):
            src = None

            def handle_starttag(self, tag, attrs):
                if tag != 'img' or self.src:
                    return
                fields = dict(attrs)
                width = fields.get('width') or ''
                src = fields.get('src') or ''
                if width.isdecimal() and int(width) < 100:
                    return
                if (re.search(r'\.(svg|gif)(?:\.png)?$', src, re.I)
                        or 'icon' in (fields.get('class') or '').lower()):
                    return
                self.src = src

        parser = LeadPhoto()
        parser.feed(bytes(item.content).decode('utf8','replace'))
        print(json.dumps(dict(title=entry.title,doc=[name,entry.path],src=parser.src)))
        sys.exit()
    n=request.get('para')
    lines=read(archive,entry.path) if type(n)==int and n>=0 else []
    print(json.dumps(dict(title=entry.title,doc=[name,entry.path],
          passage=lines[n] if lines and n<len(lines) else '',
          html=bytes(item.content).decode('utf8','replace')),ensure_ascii=False))
elif 'file' in request:
    name,path=request['file'],request['path']
    archive=libzim.reader.Archive(str(files[name]))
    print(json.dumps(dict(title=archive.get_entry_by_path(path).title,source=name+' • '+path,body=read(archive,path),summary=lead(archive.get_entry_by_path(path)) if name.startswith("wikipedia_") else "")))
else:
    rows=[]
    terms=re.findall(r'\w+',request['q'].lower())[:10]
    scoring=request.get("terms",terms)
    passages=request.get('titlePassages',False)
    browse='names' in request or passages
    stop=set('a an the to do does i my can how what is are for of in on with from and please you your'.split())
    keywords=[t for t in terms if t not in stop] or terms
    def stem(t):
        if len(t)<5 or not t.isalpha():return t
        base=re.sub(r'(?:ments?|ing|ed|s)$','',t)
        return base[:-1] if len(base)>4 and base.endswith('e') else base
    wanted=set(map(stem,keywords))
    ranked={}
    guide_sizes={}
    opened={}
    def candidate(title,path,rank,exact=False):
        if '.stackexchange.' in name and not re.match(r'questions/\d+(?:/|$)',path):return
        if path.startswith(('Category:','Special:','File:','Template:','users/','tags/')):return
        words=re.findall(r'\w+',title.lower())
        matches=wanted.intersection(map(stem,words))
        if passages and not exact and matches!=wanted:return
        # Keep title coverage ahead of mentions in body text across archives.
        key=(name,path)
        if path.startswith('Guide/'):
            # Some guides have short placeholder copies under another ID.
            key=(name,'Guide/',title.casefold())
            size=z.get_entry_by_path(path).get_item().size
            if size<guide_sizes.get(key,0):return
            if size>guide_sizes.get(key,0):ranked.pop(key,None)
            guide_sizes[key]=size
        score=(exact or words==terms,len(matches),path.startswith('Guide/') and matches==wanted,
               -len(words) if matches==wanted else 0,-rank)
        if key not in ranked or ranked[key][0]<score:
            ranked[key]=(score,dict(title=title,id=[name,path]))
    medicine=max((n for n in files if n.startswith('wikipedia_en_medicine')),default='')
    for name,p in files.items():
        if name.startswith('zimgit-'):continue
        if name.startswith('wikipedia_en_medicine') and name!=medicine:continue
        if "names" in request and name not in request["names"]:continue
        try:
            z=libzim.reader.Archive(str(p))
            exact=None
            if passages:opened[name]=z
            if browse and name.startswith("wikipedia_"):
                title=' '.join(request['q'].replace('_',' ').split())
                for value in dict.fromkeys([title,title[:1].upper()+title[1:],title.capitalize(),title.title()]):
                    path=value.replace(' ','_')
                    if path and z.has_entry_by_path(path):
                        entry=z.get_entry_by_path(path)
                        if entry.get_item().mimetype=='text/html':
                            exact=entry.get_item().path
                            candidate(z.get_entry_by_path(exact).title,exact,0,True)
                            break
            if browse and keywords:
                try:
                    suggestions=libzim.suggestion.SuggestionSearcher(z).suggest(' '.join(keywords))
                    for rank,path in enumerate(suggestions.get_results(0,48)):
                        candidate(z.get_entry_by_path(path).title,path,rank)
                except Exception as e:print(name,str(e),file=sys.stderr)
            if passages or not z.has_fulltext_index:continue
            query=libzim.search.Query().set_query(' '.join(keywords if browse else terms))
            results=libzim.search.Searcher(z).search(query)
            count=int(exact is not None)
            for hit in results.get_results(0,18):
                if hit.path==exact:continue
                if hit.path.startswith(('Category:','Special:','File:','Template:')):continue
                if "names" in request:
                    candidate(hit.title,hit.path,count)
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
    if browse:
        ordered=sorted(ranked.values(),key=lambda pair:pair[0],reverse=True)
        strong=any(score[1]==len(wanted) for score,row in ordered)
        for score,row in ordered:
            if strong and not score[0] and score[1]<len(wanted):continue
            if not passages:
                rows.append(row)
                if len(rows)>=80:break
                continue
            if not score[0] and score[1]!=len(wanted):continue
            name,path=row['id']
            try:
                body=read(opened[name],path)
                # Prefer substantive introductions over navigation and tool lists.
                def quality(i):
                    line=body[i]
                    overlap=len(wanted.intersection(map(stem,re.findall(r'\w+',line.lower()))))
                    return overlap + min(len(line),240)/240 - min(i,100)/100
                choices=[i for i,line in enumerate(body) if len(line)>=55 and line!=row['title']]
                if not choices:continue
                i=max(choices,key=quality)
                rows.append(dict(title=row['title'],doc=row['id'],para=i,body=body[i][:850],kind='text'))
                if score[0] or len(rows)>=(4 if score[2] else 1):break
            except Exception as e:print(name,str(e),file=sys.stderr)
    print(json.dumps(rows))
