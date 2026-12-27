"""Build a title and author index from Project Gutenberg's CSV catalog."""
import csv
import bz2
import html
import re
import tarfile
import sqlite3
import sys
from pathlib import Path


def file_formats(feed):
    formats = {}
    with bz2.open(feed) as stream, tarfile.open(fileobj=stream, mode='r|') as entries:
        for entry in entries:
            match = re.search(r'pg(\d+)\.rdf$', entry.name)
            if not match or not entry.isfile():
                continue
            number = match.group(1)
            data = entries.extractfile(entry).read()
            urls = re.findall(rb'<pgterms:file\s+rdf:about=["\x27]([^"\x27]+)', data)
            has_html = any(url.endswith(f'/pg{number}-h.zip'.encode()) for url in urls)
            text = any(url.endswith((f'/{number}.txt.utf-8'.encode(), f'/pg{number}.txt'.encode())) for url in urls)
            def field(key):
                match = re.search(rb'<'+key+rb'\b[^>]*>(.*?)</'+key+rb'>', data, re.S)
                return html.unescape(match[1].decode()).strip() if match else ''
            formats[int(number)] = (int(has_html) + 2 * int(text), field(b'pgterms:marc520'), field(b'dcterms:tableOfContents'))
    if not any(v[0] for v in formats.values()):
        raise ValueError('No Gutenberg file listings found')
    return formats


def index_topics(db, source):
    db.execute('CREATE TABLE topics(name TEXT, book INTEGER, PRIMARY KEY(name,book)) WITHOUT ROWID')
    with open(source, encoding='utf-8-sig', newline='') as f:
        rows = ((t.strip()[9:].strip(), int(r['Text#']))
                for r in csv.DictReader(f) if r['Type'] == 'Text' and r['Title'].strip()
                for t in r['Bookshelves'].split(';') if t.strip().startswith('Category:'))
        db.executemany('INSERT OR IGNORE INTO topics VALUES (?,?)', rows)
    db.execute('CREATE TABLE topic_counts AS SELECT name,count(*) AS total FROM topics GROUP BY name')


def build(source, destination, feed):
    formats = file_formats(feed)
    tmp = destination.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    try:
        db.execute('CREATE VIRTUAL TABLE books USING fts5(title, author, language UNINDEXED)')
        db.execute('CREATE TABLE formats(id INTEGER PRIMARY KEY, mask INTEGER, summary TEXT, contents TEXT)')
        db.executemany('INSERT INTO formats VALUES (?,?,?,?)', ((k,*v) for k,v in formats.items()))
        with open(source, encoding='utf-8-sig', newline='') as f:
            rows = ((int(r['Text#']), r['Title'].strip(), r['Authors'], r['Language'])
                    for r in csv.DictReader(f) if r['Type'] == 'Text' and r['Title'].strip())
            db.executemany('INSERT INTO books(rowid,title,author,language) VALUES(?,?,?,?)', rows)
        index_topics(db, source)
        count = db.execute('SELECT count(*) FROM books').fetchone()[0]
        if not count:
            raise ValueError('Empty book catalog')
        db.execute("INSERT INTO books(books) VALUES('optimize')")
        db.commit()
    finally:
        db.close()
    tmp.replace(destination)
    print(count, 'Gutenberg titles')
    for mask in (0, 1, 2, 3):
        print(mask, sum(v[0]==mask for v in formats.values()), 'RDF entries')


if __name__ == '__main__':
    build(sys.argv[1], Path(sys.argv[2]) / 'Gutenberg.sqlite', sys.argv[3])
