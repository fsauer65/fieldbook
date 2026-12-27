"""Index only catalog descriptions, never individual downloads."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from embedding import encoder, np, MODEL


def passages(title, author, summary, contents):
    prefix = title[:140] + ' ' + author[:75] + '\n'
    for field in (summary, contents):
        words = field.split()
        for start in range(0, len(words), 165):
            yield prefix + ' '.join(words[start:start+165])


def build(root):
    encode = encoder(4)
    with sqlite3.connect(root/'Gutenberg.sqlite') as catalog, sqlite3.connect(root/'BookVectors.sqlite') as db:
        db.execute('CREATE TABLE IF NOT EXISTS vectors(id INTEGER PRIMARY KEY, version TEXT, digest TEXT, data BLOB)')
        cached = dict(db.execute('SELECT id,digest FROM vectors WHERE version=?', (MODEL,)))
        rows = catalog.execute("""SELECT books.rowid,title,author,summary,contents FROM books
            JOIN formats ON id=books.rowid WHERE summary!='' OR contents!=''""")
        pending = []
        count = 0

        def flush():
            texts = [s for _,_,group in pending for s in group]
            if not texts:
                return
            matrix = np.concatenate([encode(texts[i:i+16]) for i in range(0,len(texts),16)])
            offset = 0
            for number, digest, group in pending:
                data = np.rint(matrix[offset:offset+len(group)] * 127).astype('i1').tobytes()
                db.execute('INSERT OR REPLACE INTO vectors VALUES(?,?,?,?)', (number,MODEL,digest,data))
                offset += len(group)
            db.commit()
            pending.clear()

        for number, *fields in rows:
            group = list(passages(*fields))
            digest = hashlib.sha256('\0'.join(group).encode()).hexdigest()
            if cached.get(number) == digest:
                continue
            pending.append((number,digest,group))
            count += 1
            if len(pending) >= 128:
                flush()
                if count % 1024 == 0:
                    print(count, 'books indexed', flush=True)
        flush()
        print(count, 'books updated')


def search(root, query):
    q = encoder(2)(['Represent this sentence for searching relevant passages: '+query])[0]
    scores = {}
    with sqlite3.connect((root/'BookVectors.sqlite').as_uri()+'?mode=ro', uri=True) as db:
        rows = db.execute('SELECT id,data FROM vectors WHERE version=?', (MODEL,))
        while batch := rows.fetchmany(2048):
            ids = np.repeat([r[0] for r in batch], [len(r[1])//384 for r in batch])
            matrix = np.frombuffer(b''.join(r[1] for r in batch),dtype='i1').reshape(-1,384).astype('f')
            similarities = (matrix @ q)/np.maximum(np.linalg.norm(matrix,axis=1),1e-8)
            for i in np.argsort(similarities)[-40:]:
                key = int(ids[i])
                scores[key] = max(scores.get(key,0),float(similarities[i]))
    return sorted(scores,key=scores.get,reverse=True)[:20]


if __name__ == '__main__':
    root = Path(sys.argv[2]).resolve()
    if sys.argv[1]=='build':
        build(root)
    else:
        print(json.dumps(search(root,sys.stdin.read())))
