"""Build a separate offline barcode index from the Open Food Facts TSV gzip.
Data © Open Food Facts contributors, ODbL 1.0. See NOTICE.md.
"""
import argparse
import gzip
import math
import os
from pathlib import Path
import re
import sqlite3
import tempfile

FIELDS = ('code', 'product_name', 'brands', 'quantity', 'main_category_en',
          'serving_quantity', 'serving_size', 'energy-kcal_100g', 'proteins_100g',
          'carbohydrates_100g', 'fat_100g', 'image_url', 'image_ingredients_url',
          'image_nutrition_url')
VOLUME = re.compile(r'(?<![a-z])(?:ml|cl|dl|l|millilit(?:er|re)s?|lit(?:er|re)s?)\b', re.I)
MASS = re.compile(r'(?<![a-z])(?:g|kg|gr|grams?)\b', re.I)


def number(value, limit):
    try:
        n = float(value)
        return n if math.isfinite(n) and 0 <= n <= limit else None
    except ValueError:
        return None


def records(file):
    header = next(file).rstrip('\r\n').split('\t')
    indexes = [header.index(field) for field in FIELDS]
    store = header.index('stores') if 'stores' in header else None
    optional = {name: header.index(name) for name in ('ingredients_text', 'ingredients_text_en', 'ingredients_tags', 'lang', 'allergens_en', 'traces_en') if name in header}
    for line in file:
        row = line.rstrip('\r\n').split('\t')
        if len(row) != len(header):
            continue
        (code, name, brand, package, category, portion, label, kcal, protein,
         carbs, fat, front, ingredients, nutrition) = (row[i].strip() for i in indexes)
        if not name or len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
            continue
        if not code.strip('0') or sum(int(v)*(3 if i%2 else 1) for i, v in enumerate(code[::-1])) % 10:
            continue
        # Missing or conflicting serving units must not imply grams or a serving count.
        volume, mass = bool(VOLUME.search(label)), bool(MASS.search(label))
        unit = '' if volume == mass else ('ml' if volume else 'g')
        flags = bool(front) + 2*bool(ingredients) + 4*bool(nutrition)
        # The worldwide TSV can omit lang. English taxonomy tags also occur
        # on non-English labels, so they only supply extra exclusion signals.
        extra = {key: row[index].strip() for key, index in optional.items()}
        original = extra.get('ingredients_text') or None
        text = extra.get('ingredients_text_en') or (original if extra.get('lang') == 'en' else None)
        tags = ', '.join(tag[3:].replace('-', ' ') for tag in extra.get('ingredients_tags', '').split(',')
                         if tag.startswith('en:'))
        warnings = ' '.join(extra.get(field, '') for field in ('allergens_en', 'traces_en')).strip()
        yield (code.zfill(14), name[:160], brand[:80], package[:100], category[:100],
               (number(portion, 100000) or None) if unit else None, unit, label[:120],
               number(kcal, 1000), number(protein, 100), number(carbs, 100), number(fat, 100), flags, row[store].strip()[:240] if store is not None else '', text, warnings,
               original if not text else None, tags or None)


def build(source, output):
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        temp = Path(folder) / 'catalog.sqlite'
        db = sqlite3.connect(temp)
        try:
            db.executescript('''PRAGMA cache_size=-650000;
                PRAGMA user_version=3;
                CREATE TABLE products(code TEXT PRIMARY KEY, name TEXT, brand TEXT, package TEXT,
                    category TEXT, serving REAL, servingUnit TEXT, household TEXT, calories REAL,
                    protein REAL, carbs REAL, fat REAL, imageFlags INTEGER, stores TEXT, ingredients TEXT, warnings TEXT,
                    originalIngredients TEXT, ingredientTags TEXT) WITHOUT ROWID;''')
            with gzip.open(source, 'rt', encoding='utf-8-sig', newline='') as file:
                db.executemany('INSERT OR IGNORE INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', records(file))
            count = db.execute('SELECT count(*) FROM products').fetchone()[0]
            if not count:
                raise ValueError('No usable barcodes')
            db.commit()
            db.execute('VACUUM')
        finally:
            db.close()
        os.replace(temp, output)
        print(f'{count:,} Open Food Facts barcodes, {output.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tsv_gz')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.tsv_gz, args.output)
