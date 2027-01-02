"""Check importer dependencies before transferring any data."""
import os
from pathlib import Path
import sqlite3
import subprocess
import sys

import bs4
import inflate64
import libzim
import numpy
import onnxruntime
import osmium
import pypdfium2
import rasterio
import requests
import shapefile
import shapely
import tokenizers
import zstandard
from PIL import Image
from valhalla import get_config

with sqlite3.connect(':memory:') as db:
    db.executescript('create virtual table t using fts5(title);create virtual table r using rtree(id,a,b,c,d)')
get_config(tile_dir='.',tile_extract='')
for var,flag in [('FIELD_ROUTING_NODE','--version'),('FIELD_TILE_BUILDER','--version')]:
    subprocess.run([os.environ[var],flag],check=True,timeout=45)
print('Importer dependencies available on',sys.platform,flush=True)
