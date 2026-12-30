"""Build Archives/BrandedFoods.sqlite from the USDA FoodData Central branded CSV zip."""
import argparse
import csv
import io
import os
from pathlib import Path
import sqlite3
import tempfile
import zipfile


def rows(archive, name):
    path, = [p for p in archive.namelist() if p.split('/')[-1] == name]
    with io.TextIOWrapper(archive.open(path), encoding='utf-8-sig', newline='') as file:
        yield from csv.DictReader(file)


def product_rows(archive):
    foods = {r['fdc_id']: r['description'].strip() for r in rows(archive, 'food.csv')}
    for row in rows(archive, 'branded_food.csv'):
        code = row['gtin_upc'].strip()
        name = foods.get(row['fdc_id'])
        if not name or not code.isascii() or not code.isdigit() or len(code) not in (8, 12, 13, 14):
            continue
        if sum(int(d)*(1 if i % 2 == 0 else 3) for i, d in enumerate(reversed(code))) % 10:
            continue
        yield (code.zfill(14), name[:160], row['brand_name'][:80], row['package_weight'][:100],
               row['branded_food_category'][:100], row['modified_date'], int(row['fdc_id']),
               float(row['serving_size'] or 0) or None, row['serving_size_unit'].lower(),
               row['household_serving_fulltext'][:120],row.get('brand_owner','')[:120], row.get('ingredients') or None)


def add_nutrition(db, archive):
    # FDC branded nutrient amounts are per 100 g or 100 mL, not per serving.
    ids = {str(fdc) for fdc, in db.execute('SELECT fdc FROM products')}
    fields = {'1008': 0, '1003': 1, '1005': 2, '1004': 3}
    data = {}
    path, = [p for p in archive.namelist() if p.endswith('/food_nutrient.csv') or p == 'food_nutrient.csv']
    with io.TextIOWrapper(archive.open(path), encoding='utf-8-sig', newline='') as file:
        reader = csv.reader(file)
        columns = next(reader)
        fi, ni, ai = map(columns.index, ('fdc_id', 'nutrient_id', 'amount'))
        for row in reader:
            if row and row[ni] in fields and row[fi] in ids and row[ai]:
                data.setdefault(row[fi], [None]*4)[fields[row[ni]]] = float(row[ai])
    db.execute('CREATE UNIQUE INDEX by_fdc ON products(fdc)')
    db.executemany('UPDATE products SET calories=?,protein=?,carbs=?,fat=? WHERE fdc=?',
                   ((*values, fdc) for fdc, values in data.items()))
    db.execute('DROP INDEX by_fdc')
    db.execute('PRAGMA user_version=4')


def build(source, dest):
    with tempfile.TemporaryDirectory(dir=dest.parent) as folder:
        temp = Path(folder) / 'catalog.sqlite'
        db = sqlite3.connect(temp)
        try:
            db.executescript('''PRAGMA cache_size=-180000;
                CREATE TABLE products(code TEXT PRIMARY KEY, name TEXT, brand TEXT, package TEXT,
                  category TEXT, modified TEXT, fdc INTEGER, serving REAL, servingUnit TEXT, household TEXT, owner TEXT, ingredients TEXT,
                  calories REAL, protein REAL, carbs REAL, fat REAL) WITHOUT ROWID;''')
            with zipfile.ZipFile(source) as archive:
                db.executemany('''INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL)
                    ON CONFLICT(code) DO UPDATE SET name=excluded.name, brand=excluded.brand,
                    package=excluded.package, category=excluded.category, modified=excluded.modified,
                    fdc=excluded.fdc, serving=excluded.serving, servingUnit=excluded.servingUnit,
                    household=excluded.household,owner=excluded.owner,ingredients=excluded.ingredients WHERE (excluded.modified,excluded.fdc)>(modified,fdc)''', product_rows(archive))
                add_nutrition(db, archive)
            count = db.execute('SELECT count(*) FROM products').fetchone()[0]
            if not count:
                raise ValueError('No valid products')
            db.commit()
            db.execute('VACUUM')
        finally:
            db.close()
        os.replace(temp, dest)
        print(f'{count:,} barcodes, {dest.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.zip, args.output)
