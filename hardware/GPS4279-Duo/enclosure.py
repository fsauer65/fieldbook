"""Fieldbook Duo • Adafruit 4279 USB-C | FreeCAD Python, millimetres."""
import FreeCAD as App, Part, MeshPart, math, zipfile
from FreeCAD import Vector as V
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
pilot=1.70 # M2 x 6 plastic thread-forming screw, check manufacturer's pilot
bite=0.20 # radial detent interference
port=18.0
R=49.0 # half width
shift=-3.65725 # balance the unequal LED spacings around the new port centers
pitch=4.88
Z=V(0,0,1)
def box(x,y,z,a,b,c):return Part.makeBox(a,b,c,V(x,y,z))
def lathe(points,arc=360,angle=0):
    vs=[V(r,0,z) for r,z in points]
    s=Part.Face(Part.makePolygon(vs+vs[:1])).revolve(V(),Z,arc)
    s.rotate(V(),Z,angle-arc/2)
    return s
def hole(x,y,z,r,h):return Part.makeCylinder(r,h,V(x,y,z))
def rounded(x,y,z,w,h,t,r):
    s=box(x,y,z,w,h,t)
    return s.makeFillet(r,[e for e in s.Edges if e.BoundBox.ZLength>t-.01])
def prism(coords,axis,start,length):
    pts=[V(start,u,v) if axis=='X' else V(u,start,v) for u,v in coords]
    return Part.Face(Part.makePolygon(pts+pts[:1])).extrude(V(length,0,0) if axis=='X' else V(0,length,0))
# Board cavity and USB storage separated by a solid divider.
base=rounded(-49,-34,0,98,68,17.2,6)
base=base.cut(rounded(-46.2,-1.4,2.4,92.4,32.8,16,3))
base=base.cut(box(-51,15-port/2,5.4,7,port,14))
base=base.cut(box(47.5,11,16,3,8,3))
# Raised end shelves leave a shallow finger well under the middle of the drive.
base=base.cut(rounded(-43.3,-31.25,7,86.6,24.5,12,2))
base=base.cut(rounded(-19,-31.25,2.4,38,24.5,9,3))
base=base.cut(box(-43.3,-36,16.4,86.6,32,2))
base=base.cut(box(-12,-36,6.8,24,10,12))
# Full-height track cheeks. V-grooves open toward the front.
for side in [-1,1]:
    cheek=box(43.3 if side==1 else -49,-28,17.1,5.7,24,4.5)
    corner=hole(side*43,-28,17.1,6,4.5).common(box(43.3 if side==1 else -49,-34,17,5.7,6,5))
    base=base.fuse(cheek).fuse(corner)
    base=base.cut(prism([(side*x,z) for x,z in [(43,17.1),(44.8,18.9),(44.8,19.1),(43,20.9)]],'Y',-36,31.7))
# Side pocket for slider leaf detent
base=base.cut(prism([(43.2,17),(45.4,18.8),(45.4,19.2),(43.2,21)],'Y',-27.65,3.3))
# Snap recesses run along both long faces of the GPS bay.
for x in [-31,31]:
    for sign in [-1,1]:
        base=base.cut(prism([(15+sign*r,z) for r,z in [(16,9.2),(17,10.2),(17,11.1),(16,12.1)]],'X',x-5,10))
# Bed-supported eye on the positive X axis, below the release notch.
# Concave shoulders spread the root into the sidewall. Leave the GPS bay clear.
eye=56.25
radius=8.8
height=6.4
lug=box(46.7,-17,0,eye-46.7,34,height)
for side in (-1,1):
    lug=lug.cut(hole(eye,side*(radius+12),-1,12,height+2))
lug=lug.fuse(hole(eye,0,0,radius,height)).removeSplitter()
lug=lug.cut(hole(eye,0,-1,5,height+2))
lug=lug.makeFillet(1.0,[e for e in lug.Edges if e.BoundBox.ZMin>height-.01])
lug=lug.makeChamfer(.6,[e for e in lug.Edges if e.BoundBox.ZMax<.01])
lug.translate(V(0,15,0))
base=base.fuse(lug).removeSplitter()
# Check the full opening and a straight insertion path for a release pick.
assert base.common(hole(eye,15,-1,4.99,24)).Volume<.0001
assert base.common(box(47.6,11.5,16.1,21,7,.9)).Volume<.0001
posts=[(x-19.812+shift,y-12.7+15) for x in (2.794,37.084) for y in (2.54,22.86)]
for x,y in posts:
    post=lathe([(0,2.3),(3,2.3),(3,2.4),(2.2,3.2),(2.2,7.6),(0,7.6)])
    post.translate(V(x,y,0))
    base=base.fuse(post).cut(hole(x,y,1.8,pilot/2,7)).cut(Part.makeCone(pilot/2,1.25,.4,V(x,y,7.2)))
# Both covers modelled face down. Lid y in [-34,3.75], slider y in [4.35,34].
lid=rounded(-49,-34,0,98,37.75,2.2,6)
lid=lid.fuse(box(-49,-20,0,98,23.75,2.2))
skirt=rounded(-49,-34,2,98,37.75,2.4,6).fuse(box(-49,-20,2,98,23.75,2.4))
lid=lid.fuse(skirt.cut(rounded(-45.9,-31.1,1,91.8,32.2,5,3)))
lid=lid.fuse(box(-48.8,-23.6,4.2,2.45,17.2,1.4))
for x in (-31,31):
    for sign in [-1,1]:
        # Free-standing beams flex inward during assembly.
        lid=lid.fuse(prism([(-15+sign*r,z) for r,z in [(14.6,2),(16,2),(16,10.2),(16.4+bite,10.9),(16.4+bite,11.3),(15.7,12.4),(14.6,12.4)]],'X',x-4,8))
for x in (-45.8,44.4):
    for y in (-27,-5):
        lid=lid.fuse(box(x,y,2,1.4,2,5))
slider=box(-43,4.35,0,86,29.65,4.8)
for sign in (-1,1):
    slider=slider.fuse(prism([(sign*x,z) for x,z in [(42.9,1.2),(44.2,2.5),(44.2,2.7),(42.9,4)]],'Y',5.25,23.2))
# Cantilever is part of the cover. Rounded bump cams into the track pocket.
slider=slider.cut(box(40.3,9,-1,1.1,21,7)).cut(box(40.3,29,-1,6,1,7))
bump=lathe([(0,.5),(.05,.5),(2.1,2.55),(2.1,2.65),(.05,4.7),(0,4.7)])
bump.translate(V(42.95,26,0))
rail_body=slider.copy()
slider=slider.fuse(bump.common(box(42.6,23,0,3,6,5)))
# Recessed thumb grips.
for x in (-30,30):
    for y in (15,19,23):
        slider=slider.cut(rounded(x-5,y-1,-1,10,2,1.8,.95))
# Recessed lettering and emblem start at the bed plane. All coordinates are in print orientation.
from os import environ
font=Path(environ.get('FIELDBOOK_FONT','/System/Library/Fonts/Supplemental/Arial Bold.ttf'))
letters=Part.makeWireString('Fieldbook',str(font.parent)+'/',font.name,7)
depth=.6
ink=[]
for loops in letters:
    for face in Part.makeFace(loops,'Part::FaceMakerBullseye').Faces:
        ink.append(face.extrude(V(0,0,depth)))
word=Part.makeCompound(ink)
b=word.BoundBox
scale=38.8/b.XLength
word=word.transformGeometry(App.Matrix(scale,0,0,-scale*b.Center.x,0,-scale,0,19.2+scale*b.Center.y,0,0,1,0,0,0,0,1))
print('Word',word.BoundBox)
cy=-19.5
def ring(r,width):
    return hole(0,cy,0,r,depth).cut(hole(0,cy,-1,r-width,3))
logo_scale=.64
target=ring(14*logo_scale,1.85*logo_scale)
for a in range(0,360,90):
    tick=box(10*logo_scale,cy-logo_scale,0,(5.3 if a==90 else 8.4)*logo_scale,2*logo_scale,depth)
    tick.rotate(V(0,cy,0),Z,a)
    target=target.fuse(tick)
accents=[target.removeSplitter(),ring(7.6*logo_scale,1.7*logo_scale),hole(0,cy,0,2.6*logo_scale,depth)]
leds=[(18.439,2.667),(23.622,2.54),(28.194,2.54)]
for x,(px,py) in zip((-pitch,0,pitch),leds):
    assert math.hypot(px-19.812+shift-x,12.7-py-10.1)<.18
    lid=lid.cut(hole(x,-4.9,-1,1.55,5))
# Dark comb, open toward module. Tips stop 1.8 mm above the nominal PCB.
lid=lid.fuse(box(-1.5*pitch-.6,-2.6,2.1,3*pitch+1.2,1.2,8.5))
for x in (-1.5*pitch,-pitch/2,pitch/2,1.5*pitch):
    lid=lid.fuse(box(x-.6,-6.7,2.1,1.2,4.3,8.5))
engraving=Part.makeCompound(accents)
lid=lid.cut(engraving)
assert engraving.isValid() and lid.common(engraving).Volume<.0001
slider=slider.cut(word).removeSplitter()
base=base.removeSplitter()
lid=lid.removeSplitter()
def assembled(shape):
    copy=shape.copy()
    copy.rotate(V(),V(1,0,0),180)
    copy.translate(V(0,0,21.6))
    return copy
closed=assembled(lid)
door=assembled(slider)
def clear(a,b):
    overlap=a.common(b).Volume
    assert overlap<.0001,(overlap,a.BoundBox,b.BoundBox)
clear(base,closed)
clear(base,door)
clear(closed,door)
drive=box(-41.5,-29.5,7,83,21,9)
board=box(-19.812+shift,2.3,7.6,39.624,25.4,1.6)
cable=box(-55,8,6.4,34+shift,14,9)
for part in (closed,base,door):
    for env in (drive,board,cable,box(-4.952+shift,7.508,9.2,16,16,9.6),box(-4.8+shift,2.8,9.2,16.6,4.1,1.4),box(5.87+shift,8.3,3.2,13.4,13.4,4.39),box(10.77+shift,4.8,3.2,3.6,20.4,4.39)):
        clear(part,env)
# Only the detent may deflect during travel.
rigid=assembled(rail_body)
for travel in (1,3,10,18,25,29,32):
    trial=rigid.copy()
    trial.translate(V(0,-travel,0))
    clear(trial,base)
    clear(trial,drive)
    clear(trial,closed)
# Confirm engagement and test a conservative flex envelope for the tip.
nose=assembled(bump)
nose.translate(V(0,-4,0))
assert nose.common(base).Volume>0
nose.translate(V(-.35,0,0))
clear(nose,base)
# The drive must also lift vertically without taking off the GPS lid.
lift=box(-41.5,-29.5,7,83,21,24)
clear(lift,base)
clear(lift,closed)
Part.makeCompound([base,closed,door]).exportStep('Assembly.step')
# Parameter-only volume spanning the whole eye plus its root inside the wall.
# Keep it in the base's coordinate frame, outside the STL and STEP exports.
reinforcement=box(eye-12,0,0,22,30,height)
assert lug.cut(reinforcement).Volume<.001
parts=[('Base',base),('Lid',lid),('Slider',slider)]
xml=['<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">BambuStudio-02.07.01.62</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>']
for i,(name,part) in enumerate(parts+[('Loop reinforcement',reinforcement)],1):
    assert part.isValid() and len(part.Solids)==1
    mesh=MeshPart.meshFromShape(Shape=part,LinearDeflection=.025,AngularDeflection=.10,Relative=False)
    mesh.removeDuplicatedPoints()
    print(name,part.Volume,mesh.CountFacets,mesh.isSolid(),mesh.Volume,flush=True)
    assert mesh.isSolid() and mesh.Volume>0
    if i<=len(parts):mesh.write(name+'.stl')
    points,faces=mesh.Topology
    from collections import Counter
    edges=Counter(edge for a,b,c in faces for edge in [(a,b),(b,c),(c,a)])
    assert all(n==1 and edges[b,a]==1 for (a,b),n in edges.items())
    xml.append(f'<object id="{i}" name="{name}" type="model"><mesh><vertices>')
    xml.extend(f'<vertex x="{v.x}" y="{v.y}" z="{v.z}"/>' for v in points)
    xml.append('</vertices><triangles>')
    xml.extend(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in faces)
    xml.append('</triangles></mesh></object>')
# Bambu Studio uses the component IDs to associate each mesh with its settings.
modifier_id=len(parts)+1
base_id=modifier_id+1
xml.append(f'<object id="{base_id}" name="Base" type="model"><components><component objectid="1"/><component objectid="{modifier_id}"/></components></object></resources><build>')
config=['<config>']
plate=['<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>']
for i,px,py in [(1,80,40),(2,80,115),(3,80,125)]:
    obj=base_id if i==1 else i
    name=parts[i-1][0]
    xml.append(f'<item objectid="{obj}" transform="1 0 0 0 1 0 0 0 1 {px} {py} 0"/>')
    config.append(f'<object id="{obj}"><metadata key="name" value="{name}"/>'
                  '<metadata key="wall_loops" value="4"/><metadata key="sparse_infill_density" value="30%"/><metadata key="sparse_infill_pattern" value="gyroid"/>'
                  f'<part id="{i}" subtype="normal_part"><metadata key="name" value="{name}"/></part>')
    if i==1:
        config.append(f'<part id="{modifier_id}" subtype="modifier_part">'
                      '<metadata key="name" value="Carry loop and shoulders"/>'
                      '<metadata key="wall_loops" value="6"/>'
                      '<metadata key="sparse_infill_density" value="100%"/>'
                      '<metadata key="sparse_infill_pattern" value="zig-zag"/></part>')
    config.append('</object>')
    plate.append(f'<model_instance><metadata key="object_id" value="{obj}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="{obj}"/></model_instance>')
config.extend(plate+['</plate></config>'])
xml.append('</build></model>')
with zipfile.ZipFile('Fieldbook-Duo.3mf','w',zipfile.ZIP_DEFLATED) as f:
    f.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    f.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    f.writestr('3D/3dmodel.model',''.join(xml))

    f.writestr('Metadata/model_settings.config',''.join(config))
    import json
    settings=dict(printer_settings_id='Bambu Lab A1 mini 0.4 nozzle',print_settings_id='0.20mm Standard @BBL A1M',printer_model='Bambu Lab A1 mini',
                  printable_area=['0x0','180x0','180x180','0x180'],printable_height='180',inherits_group=['','',''],nozzle_diameter=['0.4'],
                  filament_type=['PCTG'],filament_settings_id=['Generic PCTG'],
                  filament_colour=['#18534E'],filament_is_support=['0'],
                  filament_diameter=['1.75'],filament_density=['1.27'],
                  layer_height='0.2',initial_layer_print_height='0.2',
                  wall_loops='4',sparse_infill_density='30%',sparse_infill_pattern='gyroid',
                  top_shell_layers='5',bottom_shell_layers='5')
    f.writestr('Metadata/project_settings.config',json.dumps(settings))
