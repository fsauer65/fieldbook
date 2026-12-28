"""Windowed Blue Marble import with bounded memory, using the bundled NAIP tools."""
from pathlib import Path


def build(image, dest, tile=675, levels=5):
    import rasterio
    from rasterio.windows import Window
    from PIL import Image
    side = tile * (2**levels)
    with rasterio.Env(GDAL_CACHEMAX=40*1024**2), rasterio.open(image) as src:
        if src.shape != (side, side) or src.count < 3:
            raise ValueError('Unexpected satellite dimensions')
        for z in range(levels, -1, -1):
            for y in range(2**z):
                folder = Path(dest)/str(z)/str(y)
                folder.mkdir(parents=True, exist_ok=True)
                for x in range(2**z):
                    if z == levels:
                        pixels = src.read([1,2,3], window=Window(x*tile,y*tile,tile,tile))
                        im = Image.fromarray(pixels.transpose(1,2,0))
                    else:
                        parent = Image.new('RGB',(2*tile,2*tile))
                        for dy in range(2):
                            for dx in range(2):
                                child = Path(dest)/str(z+1)/str(2*y+dy)/f'{2*x+dx}.jpg'
                                with Image.open(child) as part:
                                    parent.paste(part,(tile*dx,tile*dy))
                        im = parent.resize((tile,tile),Image.Resampling.LANCZOS)
                    im.save(folder/f'{x}.jpg',quality=88)
