"""Materialize simplified low zoom layers so regional views avoid scanning local streets."""
import sqlite3, json
from pathlib import Path
root=Path('runtime')
src=sqlite3.connect('file:runtime/map.sqlite?mode=ro',uri=True)
db=sqlite3.connect(root/'overview.sqlite')
db.executescript('DROP TABLE IF EXISTS layer; CREATE TABLE layer(z,minx,maxx,miny,maxy,level,name,path);')
for level,name,raw in src.execute('select level,name,path from roads where level<=3'):
    path=json.loads(raw)
    for z,limit,precision in [(0,1,100),(1,2,700),(2,3,4000)]:
        if level>limit:continue
        line=[]
        for x,y in path:
            p=round(x*precision)/precision,round(y*precision)/precision
            if not line or p!=line[-1]:line.append(p)
        if len(line)<2:continue
        xs,ys=zip(*line)
        db.execute('insert into layer values(?,?,?,?,?,?,?,?)',(z,min(xs),max(xs),min(ys),max(ys),level,name if len(name)<12 or z==2 else '',json.dumps(line,separators=(',',':'))))
db.execute('create index zoom on layer(z,minx)')
db.commit()
print(db.execute('select z,count(*) from layer group by z').fetchall())
