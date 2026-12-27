import sqlite3

def records(folder,name,items):
    dest=folder/('ref-'+name+'.sqlite')
    if dest.exists():return
    tmp=dest.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp)
    db.executescript("""
      CREATE TABLE docs(id INTEGER PRIMARY KEY,title,source,original);
      CREATE TABLE gaps(item,reason);
      CREATE VIRTUAL TABLE passages USING fts5(doc UNINDEXED,para UNINDEXED,page UNINDEXED,kind UNINDEXED,body,tokenize='porter unicode61');
    """)
    count=0
    for title,source,blocks in items:
        doc=db.execute('insert into docs(title,source) values (?,?)',(title,source)).lastrowid
        n=0
        for block in blocks:
            words=block.split()
            for start in range(0,len(words),160):
                db.execute('insert into passages values(?,?,0,?,?)',(doc,n,'text',' '.join(words[start:start+160])))
                n+=1
        if not n or not title:raise ValueError((name,source))
        count+=1
    db.commit()
    if not count or db.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError(name)
    db.close()
    tmp.replace(dest)
    print(name,count,flush=True)

