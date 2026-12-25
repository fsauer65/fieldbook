"""Fieldbook • Adafruit 4279 USB-C | FreeCAD Python, millimetres."""
import FreeCAD as App, Part, MeshPart, math, zipfile
from FreeCAD import Vector as V
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
pilot=1.70 # M2 x 6 plastic thread-forming screw, check manufacturer's pilot
bite=0.20 # radial detent interference
port=16.0
R=29.0
bore=26.4
Z=V(0,0,1)
def box(x,y,z,a,b,c):return Part.makeBox(a,b,c,V(x,y,z))
def lathe(points,arc=360,angle=0):
    vs=[V(r,0,z) for r,z in points]
    s=Part.Face(Part.makePolygon(vs+vs[:1])).revolve(V(),Z,arc)
    s.rotate(V(),Z,angle-arc/2)
    return s
def hole(x,y,z,r,h):return Part.makeCylinder(r,h,V(x,y,z))
base=lathe([(0,0),(28,0),(R,1),(R,17),(28.8,17.2),(26.8,17.2),(bore,16.8),
 (bore,11.8),(26.95,11.2),(26.95,10),(bore,9.4),(bore,3.2),(25.6,2.4),(0,2.4)])
base=base.cut(box(-32,-port/2,5.4,10,port,14))
# Tool recess opposite the cable for lifting the lid
base=base.cut(box(27.4,-4,16,4,8,3))
posts=[(x-19.812,y-12.7) for x in (2.794,37.084) for y in (2.54,22.86)]
for x,y in posts:
    post=lathe([(0,2.3),(3,2.3),(3,2.4),(2.2,3.2),(2.2,7.6),(0,7.6)])
    post.translate(V(x,y,0))
    base=base.fuse(post).cut(hole(x,y,1.8,pilot/2,7)).cut(Part.makeCone(pilot/2,1.25,.4,V(x,y,7.2)))
# Lid is built face down. Assembly transform flips around X at z=10.8.
lid=lathe([(0,0),(28,0),(R,1),(R,4.2),(28.8,4.4),(26.7,4.4),(26.7,3),(25.9,2.2),(0,2.2)])
# Key fills the top of the cable notch. All hooks grow from the roof.
lid=lid.fuse(hole(0,0,4.3,28.75,1.3).cut(hole(0,0,4,26.8,2)).common(box(-30,-port/2+.35,4,6,port-.7,3)))
for angle in (0,66,-66,114,-114):
    hook=lathe([(24.7,2.1),(26,2.1),(26,10.2),(bore+bite,10.9),(bore+bite,11.3),(25.7,12.4),(24.7,12.4)],16,angle)
    lid=lid.fuse(hook)
# White inlays share the bed plane. All coordinates are in print orientation.
from os import environ
font=Path(environ.get('FIELDBOOK_FONT','/System/Library/Fonts/Supplemental/Arial Bold.ttf'))
letters=Part.makeWireString('Fieldbook',str(font.parent)+'/',font.name,7)
ink=[]
for loops in letters:
    for face in Part.makeFace(loops,'Part::FaceMakerBullseye').Faces:
        ink.append(face.extrude(V(0,0,.8)))
word=Part.makeCompound(ink)
b=word.BoundBox
scale=38.8/b.XLength
word=word.transformGeometry(App.Matrix(scale,0,0,-scale*b.Center.x,0,-scale,0,16.25+scale*b.Center.y,0,0,1,0,0,0,0,1))
print('Word',word.BoundBox)
cy=-8
def ring(r,width):
    return hole(0,cy,0,r,.8).cut(hole(0,cy,-1,r-width,3))
target=ring(14,1.85)
for a in range(0,360,90):
    tick=box(10,cy-1,0,5.3 if a==90 else 8.4,2,.8)
    tick.rotate(V(0,cy,0),Z,a)
    target=target.fuse(tick)
accents=[word,target.removeSplitter(),ring(7.6,1.7),hole(0,cy,0,2.6,.8)]
for x,y in [(18.439,2.667),(23.622,2.54),(28.194,2.54)]:
    x,y=x-19.812,12.7-y
    lid=lid.cut(hole(x,y,-1,1.55,5))
# Dark comb, open toward module. Tips stop 1.8 mm above the nominal PCB.
lid=lid.fuse(box(-4.6,12.4,2.1,16.2,1.2,8.5))
for x in (-4,1.2185,6.096,11):
    lid=lid.fuse(box(x-.6,8.3,2.1,1.2,4.3,8.5))
white=Part.makeCompound(accents)
lid=lid.cut(white)
assert white.isValid() and lid.common(white).Volume<.0001
base=base.removeSplitter()
lid=lid.removeSplitter()
closed=Part.makeCompound([lid,white])
closed.rotate(V(),V(1,0,0),180)
closed.translate(V(0,0,21.6))
assert base.common(closed).Volume<.0001
board=box(-19.812,-12.7,7.6,39.624,25.4,1.6)
cable=box(-40,-7,6.4,19,14,9)
for part in (closed,base):
    for env in (board,cable,box(-4.952,-7.492,9.2,16,16,9.6),box(-4.8,-12.2,9.2,16.6,4.1,1.4),box(5.87,-6.7,3.2,13.4,13.4,4.39),box(10.77,-10.2,3.2,3.6,20.4,4.39)):
        assert part.common(env).Volume<.0001
Part.makeCompound([base,closed]).exportStep('Assembly.step')
xml=['<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">BambuStudio-02.07.01.62</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>']
for i,(name,part) in enumerate([('Base',base),('Lid',lid),('White',white)],1):
    assert part.isValid() and (i==3 or len(part.Solids)==1)
    mesh=MeshPart.meshFromShape(Shape=part,LinearDeflection=.025,AngularDeflection=.10,Relative=False)
    mesh.removeDuplicatedPoints()
    print(name,part.Volume,mesh.CountFacets,mesh.isSolid(),mesh.Volume,flush=True)
    assert mesh.isSolid() and mesh.Volume>0
    mesh.write(name+'.stl')
    points,faces=mesh.Topology
    xml.append(f'<object id="{i}" name="{name}" type="model"><mesh><vertices>')
    xml.extend(f'<vertex x="{v.x}" y="{v.y}" z="{v.z}"/>' for v in points)
    xml.append('</vertices><triangles>')
    xml.extend(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in faces)
    xml.append('</triangles></mesh></object>')
xml.append('<object id="4" type="model" name="Lid"><components><component objectid="2"/><component objectid="3"/></components></object></resources><build>')
for i,x in [(1,55),(4,125)]:
    xml.append(f'<item objectid="{i}" transform="1 0 0 0 1 0 0 0 1 {x} 90 0"/>')
xml.append('</build></model>')
with zipfile.ZipFile('Fieldbook-GPS.3mf','w',zipfile.ZIP_DEFLATED) as f:
    f.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    f.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    f.writestr('3D/3dmodel.model',''.join(xml))

    import json
    config=['<config>']
    for idx,title,parts in [(1,'Base',[(1,'Base',1)]),(4,'Lid',[(2,'Shell',1),(3,'White Fieldbook logo and lettering',2)])]:
        config.append(f'<object id="{idx}"><metadata key="name" value="{title}"/><metadata key="extruder" value="1"/>')
        for k,n,e in parts:
            config.append(f'<part id="{k}" subtype="normal_part"><metadata key="name" value="{n}"/><metadata key="extruder" value="{e}"/></part>')
        config.append('</object>')
    config.append('<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>')
    for obj in [1,4]:
        config.append(f'<model_instance><metadata key="object_id" value="{obj}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="{obj}"/></model_instance>')
    config.append('</plate>')
    f.writestr('Metadata/model_settings.config',''.join(config)+'</config>')
    f.writestr('Metadata/project_settings.config',json.dumps(dict(filament_density=['1.27','1.27'],single_extruder_multi_material='1',enable_prime_tower='1',wipe_tower_x=['15'],wipe_tower_y=['135'],filament_is_support=['0','0'],filament_diameter=['1.75','1.75'],flush_volumes_matrix=['0','650','350','0'],flush_volumes_vector=['140']*4,filament_ids=['GFG99','GFG99'],inherits_group=['','','',''],printable_area=['0x0','256x0','256x256','0x256'],printable_height='256',printer_settings_id='Bambu Lab X1 Carbon 0.4 nozzle',print_settings_id='0.20mm Standard @BBL X1C',printer_model='Bambu Lab X1 Carbon',filament_colour=['#18534E','#FFFFFF'],filament_type=['PETG','PETG'],filament_settings_id=['Generic PETG','Generic PETG'],nozzle_diameter=['0.4'],layer_height='0.2',initial_layer_print_height='0.2',wall_loops='4',top_shell_layers='5',bottom_shell_layers='5',sparse_infill_density='20%',initial_layer_line_width='0.42',wall_generator='arachne')))
