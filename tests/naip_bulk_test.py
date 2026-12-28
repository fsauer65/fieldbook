"""Offline seam test for the app's packaged NAIP runtime."""
import os
import runpy
import tempfile
import unittest
from pathlib import Path

core=Path(os.environ['FIELD_TEST_APP'])/'core' if os.environ.get('FIELD_TEST_APP') else Path(__file__).resolve().parents[1]
worker=runpy.run_path(str(core/'scripts/naip-bulk.py'))
rio=worker['rasterio']
np=worker['np']

class BulkTest(unittest.TestCase):
    def test_concurrent_fetch_bounded_and_cleaned(self):
        from threading import Barrier
        rendezvous=Barrier(2,timeout=4)
        def transfer(url,path):
            path.touch()
            if url<2:rendezvous.wait()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            scenes=[('2025',i,[]) for i in range(6)]
            files=[]
            for _,_,file in worker['pipeline'](scenes,root,transfer):
                self.assertTrue(file.exists())
                self.assertLessEqual(len(list(root.iterdir())),3)
                files.append(file)
            self.assertEqual(len(set(files)),6)
            self.assertFalse(list(root.iterdir()))

    def test_resume_across_scratch_directories(self):
        cell=(-11200,3300)
        scene=('2025','photo.tif',((-112,33,-111.98,33.01),True))
        with tempfile.TemporaryDirectory() as tmp,tempfile.TemporaryDirectory() as old:
            root=Path(tmp)
            _,todo=worker['resume_plan'](root,Path(old),{cell},[scene])
            for path,mode in zip(worker['pieces'](Path(old),cell),('RGBA','LA')):
                worker['Image'].new(mode,(1536,1536)).save(path)
            worker['save_partial'](root,Path(old),cell,{todo[0][0]})
            def pending(cells,source=scene):
                with tempfile.TemporaryDirectory() as new:
                    seen,jobs=worker['resume_plan'](root,Path(new),cells,[source])
                    if seen[cell]:
                        self.assertTrue(all(p.exists() for p in worker['pieces'](Path(new),cell)))
                    return len(jobs)
            self.assertEqual(pending({cell}),0)
            self.assertEqual(pending({cell,(-11199,3300)}),1)
            self.assertEqual(pending({cell},('2026',*scene[1:])),1)
            worker['checkpoint'](root,cell).write_bytes(b'truncated')
            self.assertEqual(pending({cell}),1)

    def test_extra_edges_and_corners(self):
        from unittest.mock import patch
        from contextlib import redirect_stdout
        import io
        extra=worker['extras']
        with tempfile.TemporaryDirectory() as tmp,tempfile.TemporaryDirectory() as cache:
            root=Path(tmp)
            def warp(src,x,y,nir):
                pixels=np.full((5,1536,1536),75,dtype='uint8')
                pixels[3]=255
                pixels[3,0]=0
                return pixels,True
            with patch.dict(extra.__globals__,warp=warp,guard=lambda root:None),redirect_stdout(io.StringIO()):
                extra(root,None,(-112.009,32.991,-111.981,33.019),True,
                      (-11200,3300,-11199,3301),Path(cache))
            for folder in (root,root/'NIR'):
                self.assertEqual(len(list(folder.glob('*.png'))),8)
                self.assertFalse((folder/'-11200_3300.png').exists())
                with worker['Image'].open(folder/'-11201_3299.png') as edge:
                    self.assertEqual(edge.getchannel('A').getextrema(),(0,255))

    def test_edge_is_published_only_after_both_sources(self):
        for band in (rio.enums.ColorInterp.alpha,rio.enums.ColorInterp.undefined):
            with self.subTest(band=band),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                target=root/'-11200_3300.jpg'
                for i in (0,1):
                    transform=worker['from_bounds'](-112+i*.005,33,-111.995+i*.005,33.01,100,200)
                    with rio.io.MemoryFile() as mem:
                        with mem.open(driver='GTiff',count=4,width=100,height=200,dtype='uint8',
                                      crs='EPSG:4326',transform=transform) as f:
                            f.colorinterp=(*f.colorinterp[:3],band)
                            arr=np.full((4,200,100),55+100*i,dtype='uint8')
                            if band==rio.enums.ColorInterp.alpha:arr[3]=255
                            f.write(arr)
                        with mem.open() as f:
                            saved=worker['convert'](f,(-11200,3300),root,root,True)
                        self.assertEqual(saved,bool(i))
                        self.assertEqual(target.exists(),bool(i))
                nir=root/'NIR'/target.name
                self.assertEqual(nir.exists(),band!=rio.enums.ColorInterp.alpha)
                if nir.exists():
                    with worker['Image'].open(nir) as image:
                        self.assertEqual(image.mode,'L')
                        self.assertEqual(image.getpixel((1500,25)),155)
                with worker['Image'].open(target) as image:
                    self.assertEqual(image.size,(1536,1536))
                    self.assertEqual(image.getpixel((25,25)),(55,55,55))
                    self.assertEqual(image.getpixel((1500,25)),(155,155,155))

if __name__=='__main__':unittest.main()
