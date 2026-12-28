import sys
from PIL import Image

with Image.open(sys.argv[2]) as image:
    image.thumbnail((int(sys.argv[1]),) * 2)
    image.convert('RGB').save(sys.argv[3], format='JPEG', quality=90)
