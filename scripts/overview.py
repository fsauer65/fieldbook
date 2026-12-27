"""Materialize simplified low zoom layers without scanning local streets at query time."""
import json,sqlite3
from pathlib import Path
from map_workers import transform
from map_stage import building

def overview_label(name,z):
    if z==2 or len(name)<12:return name
    _,sep,ref=name.rpartition(' (')
    if sep and ref.endswith(')') and any(c.isdigit() for c in ref):return ref[:-1]
    return ''

def simplify(rows):
    result=[]
    for level,name,raw in rows:
        path=json.loads(raw)
        for z,limit,precision in [(0,1,100),(1,2,700),(2,3,4000)]:
            if level>limit:continue
            line=[]
            for x,y in path:
                p=round(x*precision)/precision,round(y*precision)/precision
                if not line or p!=line[-1]:line.append(p)
            if len(line)<2:continue
            xs,ys=zip(*line)
            result.append((z,min(xs),max(xs),min(ys),max(ys),level,overview_label(name,z),json.dumps(line,separators=(',',':'))))
    return result

def roads():
    src=sqlite3.connect('file:runtime/map.sqlite?mode=ro',uri=True)
    try:yield from src.execute('select level,name,path from roads where level<=3')
    finally:src.close()

def main():
    root=Path('runtime')
    with building(root/'overview.sqlite',[root/'map.sqlite']) as db:
        db.executescript('PRAGMA temp_store=FILE; DROP TABLE IF EXISTS layer; CREATE TABLE layer(z,minx,maxx,miny,maxy,level,name,path);')
        db.executemany('insert into layer values(?,?,?,?,?,?,?,?)',transform(simplify,roads(),lambda r:len(r[2])//20))
        db.execute('create index zoom on layer(z,minx)')
        db.commit()
        print(db.execute('select z,count(*) from layer group by z').fetchall())

if __name__=='__main__':main()
