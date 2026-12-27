"""Store HTML and offline assets as data, never unpack archive paths to disk."""
import sqlite3
import sys
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit


class Images(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources = set()

    def handle_starttag(self, tag, attrs):
        src = dict(attrs).get('src')
        if tag == 'img' and src and not src.startswith('data:'):
            self.sources.add(src)


def convert(source, target):
    with zipfile.ZipFile(source) as archive, sqlite3.connect(target) as db:
        entries = archive.infolist()
        if len(entries) > 5000 or sum(i.file_size for i in entries) > 192*1024**2:
            raise ValueError('Book too large')
        db.execute('CREATE TABLE assets(path TEXT PRIMARY KEY, data BLOB)')
        pages = []
        names = set()
        for item in entries:
            path = item.filename
            if item.is_dir() or any(p in ('', '.', '..') for p in path.split('/')):
                continue
            if item.file_size > 32*1024**2:
                raise ValueError('Resource too large')
            if path.lower().endswith(('.htm', '.html')):
                pages.append(item)
            db.execute('INSERT INTO assets VALUES (?,?)', (path, archive.read(item)))
            names.add(path)
        main = max(pages, key=lambda i: i.file_size)
        parser = Images()
        parser.feed(archive.read(main).decode('utf-8-sig'))
        missing = sum(unquote(urlsplit(urljoin(main.filename, s)).path) not in names
                      for s in parser.sources)
        db.execute('CREATE TABLE edition(page TEXT, missing INTEGER)')
        db.execute('INSERT INTO edition VALUES (?,?)', (main.filename, missing))


if __name__ == '__main__':
    convert(*sys.argv[1:])
