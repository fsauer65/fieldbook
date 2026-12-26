"""Run with the prepared build Python and PYTHONPATH containing nav and modules."""
import tempfile,osmium,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import roads,routing_guard as rg
from unittest.mock import patch
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp)
 source=root/'mini.osm.pbf'
 with osmium.SimpleWriter(str(source)) as writer:
  for i in range(30):
   writer.add_node(osmium.osm.mutable.Node(id=i+1,location=(-112.17+i*.02,33.4),version=1,changeset=1))
  for i in range(1,30):
   writer.add_way(osmium.osm.mutable.Way(id=30+i,nodes=[i,i+1],tags={'highway':'residential','name':'Testing'},version=1,changeset=1))
 original=rg.supervise
 saved=[]
 def interrupt(proc,stage):
  success=original(proc,stage)
  if '-s' in proc.args and proc.args[proc.args.index('-s')+1]=='build' and not saved:
   files=sorted((stage/'tiles').rglob('*.gph'))
   assert len(files)>1
   saved.append(files[0].read_bytes())
   files[-1].write_bytes(b'interrupted')
   return False
  return success
 with patch.object(rg,'supervise',interrupt):
  roads.build(root/'roads',[source],True)
 assert saved and (root/'roads/.done-validate').exists()
 print('Validated across recovery',len(list((root/'roads/tiles').rglob('*.gph'))))
