"""Generate offline Valhalla graph and portable configuration from adjacent PBF files."""
import valhalla,json,subprocess,sys,shutil
from pathlib import Path
folder=Path(sys.argv[1])
folder.mkdir(parents=True,exist_ok=True)
tiles=folder/'tiles'
tiles.mkdir()
cfg=valhalla.get_config(tile_dir=tiles,tile_extract='')
cfg['mjolnir'].update(max_cache_size=160000000,include_construction=False)
cfg['mjolnir']['admin']=str((folder/'admins.sqlite').resolve())
cfg['mjolnir']['timezone']=str((folder/'timezones.sqlite').resolve())
config=folder/'config.json'
config.write_text(json.dumps(cfg))
bin=Path(valhalla.__file__).parent/'bin'
files=sys.argv[2:]
subprocess.run([bin/'valhalla_build_tiles','-c',config,'-j','2',*files],check=True)
cfg['mjolnir'].update(tile_dir='tiles',admin='admins.sqlite',timezone='timezones.sqlite')
config.write_text(json.dumps(cfg))
shutil.copy2(bin/'valhalla_service',folder/'router')
(folder/'sources.json').write_text(json.dumps([Path(i).name for i in files]))

shutil.copytree(bin.parent/'.dylibs',folder.parent/'.dylibs',dirs_exist_ok=True)
