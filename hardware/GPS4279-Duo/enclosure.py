"""Fieldbook Duo • Adafruit 4279 USB-C | FreeCAD Python, millimetres."""
import FreeCAD as App, Part, MeshPart, math, zipfile
from FreeCAD import Vector as V
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
pilot=1.70 # M2 x 6 plastic thread-forming screw, check manufacturer's pilot
side_gap=.10  # per side
rail_gap=.11  # horizontal offset between matching 45 degree flanks
catch=.60     # free projection beyond groove at the spring nose
port=18.0
R=49.0 # half width
shift=-25.5 # PCB center relative to case
led_x=shift+3.65725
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
# Bed-supported eye on the positive X axis.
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
# Loop centered on the full 68 mm body.
base=base.fuse(lug).removeSplitter()
# The lanyard passage stays open.
assert base.common(hole(eye,0,-1,4.99,24)).Volume<.0001
posts=[(x-19.812+shift,y-12.7+15) for x in (2.794,37.084) for y in (2.54,22.86)]
for x,y in posts:
    post=lathe([(0,2.3),(3,2.3),(3,2.4),(2.2,3.2),(2.2,7.6),(0,7.6)])
    post.translate(V(x,y,0))
    base=base.fuse(post).cut(hole(x,y,1.8,pilot/2,7)).cut(Part.makeCone(pilot/2,1.25,.4,V(x,y,7.2)))
# Both covers print with their lettering against the plate. Lid y in [-34,3.75], slider y in [4.35,34].
lid=rounded(-49,-34,0,98,37.75,2.2,6)
lid=lid.fuse(box(-49,-20,0,98,23.75,2.2))
skirt=rounded(-49,-34,2,98,37.75,2.4,6).fuse(box(-49,-20,2,98,23.75,2.4))
lid=lid.fuse(skirt.cut(rounded(-45.9,-31.1,1,91.8,32.2,5,3)))
lid=lid.fuse(box(-48.8,-23.6,4.2,2.45,17.2,1.4))
for x in (-45.8,44.4):
    for y in (-27,-5):
        lid=lid.fuse(box(x,y,2,1.4,2,5))
half=43.3-side_gap
tip=44.8-rail_gap
slider=box(-half,4.35,0,2*half,29.65,4.8)
for sign in (-1,1):
    section=[(42.9,2.5-tip+42.9),(tip,2.5),(tip,2.7),(42.9,2.7+tip-42.9)]
    slider=slider.fuse(prism([(sign*x,z) for x,z in section],'Y',5.25,23.2))
# Keep the original base track and pocket for retrofit. Round the slot root.
slot=box(40.3,9.55,-1,1.1,20.45,7).fuse(hole(40.85,9.55,-1,.55,7))
slider=slider.cut(slot).cut(box(40.3,29,-1,6,1,7))
# An asymmetric tooth fills the existing pocket. The entry face cams in
# gently. The pull face rises quickly and remains removable without tools.
land=44.8
preload=.23 # nominal inward travel at both pocket edges
entry=.72
release=1.45
back=24.35-preload/entry
front=27.65+preload/release
def tooth_face(z):
    pts=[V(land+dx,y,z) for dx,y in [
        (-.32,back-.32/entry),(catch,back+catch/entry),
        (catch,front-catch/release),(-.32,front+.32/release)]]
    return Part.Face(Part.makePolygon(pts+pts[:1]))
mid=tooth_face(2.5).extrude(V(0,0,.2))
# Match the sloping sides of the pocket and taper into the existing V rail.
bump=mid.fuse(tooth_face(2.5).extrude(V(-2.25,0,-1.8)))
bump=bump.fuse(tooth_face(2.7).extrude(V(-2.25,0,1.8))).removeSplitter()
bump=bump.common(box(42.95,23,0,3,6,5))
rail_body=slider.copy()
slider=slider.fuse(bump)
# Recessed thumb grips.
for x in (-30,30):
    for y in (15,19,23):
        slider=slider.cut(rounded(x-5,y-1,-1,10,2,1.8,.95))
# Four separate lid posts. The lid pads bear directly on their ends.
mounts=[(-35.5,-.1),(-35.5,30.1),(38,4),(38,26)]
seat=2.0  # counterbore depth, leaves 2.4 mm of bearing material
for x,y in mounts:
    foot=3.7 if x<0 else 4
    boss=lathe([(0,2.3),(foot,2.3),(foot,2.4),(3.2,3.2),(3.2,17.2),(0,17.2)])
    boss.translate(V(x,y,0))
    # Flat on the board side keeps the PCB insertion path open.
    if x<0:boss=boss.cut(box(-41,1.8,2,11,26.4,17))
    base=base.fuse(boss).cut(hole(x,y,12.2,pilot/2,5.2))
    base=base.cut(Part.makeCone(pilot/2,1.15,.3,V(x,y,16.9)))
    lid=lid.fuse(hole(x,-y,2.1,3.2,2.3))
    lid=lid.cut(hole(x,-y,-1,1.2,6)).cut(hole(x,-y,-1,2.4,1+seat))
    lid=lid.cut(Part.makeCone(2.65,2.4,.25,V(x,-y,0)))
# Recessed lettering and emblem start at the bed plane. All coordinates are in print orientation.
from os import environ
font=Path(environ.get('FIELDBOOK_FONT','/System/Library/Fonts/Supplemental/Arial Bold.ttf'))
letters=Part.makeWireString('FIELDBOOK',str(font.parent)+'/',font.name,7)
depth=.6
ink=[]
for loops in letters:
    for face in Part.makeFace(loops,'Part::FaceMakerBullseye').Faces:
        ink.append(face.extrude(V(0,0,depth)))
word=Part.makeCompound(ink)
b=word.BoundBox
# Preserve the original capital F height. The round O extends slightly past it.
scale=6.0/letters[0][0].BoundBox.YLength
word=word.transformGeometry(App.Matrix(scale,0,0,-scale*b.Center.x,0,-scale,0,19.2+scale*b.Center.y,0,0,1,0,0,0,0,1))
# Bridge the counters as on the GPS lid. Use 1 mm ties for the smaller lettering.
ties=[]
for char,solid in zip('FIELDBOOK',word.Solids):
    if char not in 'DBO':continue
    face=max((f for f in solid.Faces if f.BoundBox.ZMax<.0001),key=lambda f:f.Area)
    assert len(face.Wires)==(3 if char=='B' else 2)
    for wire in sorted(face.Wires,key=lambda w:w.Length)[:-1]:
        c=wire.BoundBox.Center
        if char=='B' and c.y>solid.BoundBox.Center.y:
            # Open the two bowls vertically, keeping the curved right edge intact.
            ties.append(box(c.x-.5,c.y,-1,1,solid.BoundBox.YMax-c.y+.1,3))
        else:
            ties.append(box(c.x-.5,solid.BoundBox.YMin-.1,-1,1,c.y-solid.BoundBox.YMin+.1,3))
assert len(ties)==5
word=word.cut(Part.makeCompound(ties))
print('Word',word.BoundBox)
assert word.isValid() and len(word.Solids)==9
assert word.BoundBox.XMax<24.35 and word.BoundBox.XMin>-24.35
assert abs(slider.common(word).Volume-word.Volume)<.001
cy=(-34+3.75)/2 # midpoint of the full lid in print orientation
def ring(r,width):
    return hole(0,cy,0,r,depth).cut(hole(0,cy,-1,r-width,3))
# Leave four 1.6 mm ties across the ring so every quadrant prints with the face.
# Preserve equal arm lengths and clear the three LED holes.
arm,stroke=9.6,1.35
target=ring(arm*.60+stroke/2,stroke)
for angle in (45,135,225,315):
    gap=box(4,cy-.8,-1,4,1.6,3)
    gap.rotate(V(0,cy,0),Z,angle)
    target=target.cut(gap)
target=target.fuse(box(-arm,cy-stroke/2,0,2*arm,stroke,depth))
target=target.fuse(box(-stroke/2,cy-arm,0,stroke,2*arm,depth)).removeSplitter()
assert target.isValid() and len(target.Solids)==1
assert abs(target.Solids[0].CenterOfMass.y-cy)<.0001 and abs(target.Solids[0].CenterOfMass.x)<.0001
# Left and right refer to the assembled lid, with the slider below it.
target.translate(V(-37,0,0))
gps_faces=[]
for loops in Part.makeWireString('GPS',str(font.parent)+'/',font.name,7):
    for face in Part.makeFace(loops,'Part::FaceMakerBullseye').Faces:
        gps_faces.append(face.extrude(V(0,0,depth)))
gps=Part.makeCompound(gps_faces)
g=gps.BoundBox
k=26.0/g.XLength
gps=gps.transformGeometry(App.Matrix(k,0,0,10-k*g.Center.x,0,-k,0,cy+k*g.Center.y,0,0,1,0,0,0,0,1))
# Join the center of the P to the lid through the top stroke.
pface=max((f for f in gps.Solids[1].Faces if f.BoundBox.ZMax<.0001),key=lambda f:f.Area)
assert len(pface.Wires)==2
c=min(pface.Wires,key=lambda w:w.Length).BoundBox.Center
gps=gps.cut(box(c.x-.8,c.y-10,-1,1.6,10,3))
print('GPS',gps.BoundBox,'crosshair',target.BoundBox)
assert len(gps.Solids)==3 and gps.isValid()
for mark in (target,gps):
    assert mark.BoundBox.YMax<=2.2 and abs(mark.BoundBox.Center.y-cy)<.01
    assert abs(lid.common(mark).Volume-mark.Volume)<.001
    for x in (led_x-pitch,led_x,led_x+pitch):
        assert mark.distToShape(hole(x,-4.9,-1,1.55,5))[0]>3
accents=[target,gps]
leds=[(18.439,2.667),(23.622,2.54),(28.194,2.54)]
for x,(px,py) in zip((led_x-pitch,led_x,led_x+pitch),leds):
    assert math.hypot(px-19.812+shift-x,12.7-py-10.1)<.18
    lid=lid.cut(hole(x,-4.9,-1,1.55,5))
# Dark comb, open toward module. Tips stop 1.8 mm above the nominal PCB.
lid=lid.fuse(box(led_x-1.5*pitch-.6,-2.6,2.1,3*pitch+1.2,1.2,8.5))
for x in (-1.5*pitch,-pitch/2,pitch/2,1.5*pitch):
    lid=lid.fuse(box(led_x+x-.6,-6.7,2.1,1.2,4.3,8.5))
engraving=Part.makeCompound(accents)
lid=lid.cut(engraving)
assert engraving.isValid() and lid.common(engraving).Volume<.0001
slider=slider.cut(word).removeSplitter()
base=base.removeSplitter()
lid=lid.removeSplitter()
# No loose islands in the first three 0.20 mm layers.
for level in (.2,.4,.59):
    assert len(slider.common(box(-52,4,0,104,31,level)).Solids)==1
    skin=lid.common(box(-52,-40,0,104,48,level))
    print('connected face',level,len(skin.Solids))
    assert len(skin.Solids)==1
def assembled(shape):
    copy=shape.copy()
    copy.rotate(V(),V(1,0,0),180)
    copy.translate(V(0,0,21.6))
    return copy
closed=assembled(lid)
# Approximate the seated spring by shifting the contact nose alone for
# clearance checks and STEP. Export the free spring in the printable mesh.
seated=bump.copy()
seated.translate(V(-preload,0,0))
door=assembled(rail_body.fuse(seated).cut(word).removeSplitter())
assert door.isValid() and len(door.Solids)==1
def clear(a,b):
    overlap=a.common(b).Volume
    assert overlap<.0001,(overlap,a.common(b).BoundBox)
clear(base,closed)
clear(base,door)
clear(closed,door)
drive=box(-41.5,-29.5,7,83,21,9)
board=box(-19.812+shift,2.3,7.6,39.624,25.4,1.6)
cable=box(-55,8,6.4,34+shift,14,9)
# Insert from above with the lid off. Check the board corners, connector
# and driver access at all four fasteners over the entire insertion path.
yc=15
for env in (box(shift-19.812,yc-12.7,7.6,39.624,25.4,22),
            box(shift-21.5,yc-4.7,9.2,8,9.4,20)):
    assert base.common(env).Volume<.0001
for x,y in posts:
    assert base.common(hole(x,y,9.2,2.35,22)).Volume<.0001
    assert closed.common(hole(x,y,9.2,2.1,1.8)).Volume<.0001
print('USB-C setback',R+shift-21,'mm')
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
# Both shoulders meet at the same nominal deflection. Even with the
# slider at the far side of the track, there is no designed free travel.
assert side_gap<rail_gap and side_gap<preload<catch
for shift_x in (0,-side_gap,side_gap):
    for direction,slope in ((1,release),(-1,entry)):
        for distance in (0,.03,.1,.2,.3,.5,.8,1,2,4,6,7,8,9,10):
            travel=direction*distance
            deflection=min(catch,preload+distance*slope)+shift_x
            nose=assembled(bump)
            nose.translate(V(shift_x-deflection,-travel,0))
            clear(nose,base)
            if distance<=.2:
                nose.translate(V(.02,0,0))
                assert nose.common(base).Volume>1e-6
print('Seated spring deflection',preload,'full release travel',(catch-preload)/release)
# Test the full rail at small lateral and vertical offsets.
for dx,dz in ((side_gap-.01,0),(.01-side_gap,0),(0,rail_gap-.01),(0,-rail_gap+.01)):
    trial=rigid.copy()
    trial.translate(V(dx,0,dz))
    clear(trial,base)
    clear(trial,drive)
# Bracket first vertical contact on each V flank in the centered position.
for direction in (-1,1):
    trial=rigid.copy()
    trial.translate(V(0,0,direction*(rail_gap+.01)))
    assert trial.common(base).Volume>.0001
    print('Rail contact within 0.01 mm of',direction*rail_gap)
# The drive must also lift vertically without taking off the GPS lid.
lift=box(-41.5,-29.5,7,83,21,24)
clear(lift,base)
clear(lift,closed)
# Check screw head, clearance, bearing face, blind pilot and engraving.
for x,y in mounts:
    assert engraving.distToShape(hole(x,-y,-1,2.65,4))[0]>.45
    screw=hole(x,y,13.6,1,6).fuse(hole(x,y,19.6,2.1,1.8))
    assert closed.common(screw).Volume<.0001
    assert base.common(hole(x,y,12.21,.849,5)).Volume<.0001
    assert abs(base.common(hole(x,y,12.0,1,.2)).Volume-math.pi*.2)<.0001
    assert abs(closed.common(hole(x,y,17.2,2.1,2.4)).Volume-math.pi*(2.1**2-1.2**2)*2.4)<.0001
    for env in (board,cable):
        assert screw.distToShape(env)[0]>1
    assert all(math.hypot(x-a,y-b)>6 for a,b in posts)
Part.makeCompound([base,closed,door]).exportStep('Assembly.step')
# Parameter-only volume spanning the whole eye plus its root inside the wall.
# Keep it in the base's coordinate frame, outside the STL and STEP exports.
reinforcement=box(eye-12,-16,0,22,32,height)
assert lug.cut(reinforcement).Volume<.001
# Both covers start face down with connected stencil centers.
assert abs(slider.BoundBox.ZMin)<1e-5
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
# Retain the saved X1 Carbon print settings on regeneration.
import json
project=Path('Fieldbook-Duo.3mf')
profile=None
if project.exists():
    with zipfile.ZipFile(project) as old:
        saved=json.loads(old.read('Metadata/project_settings.config'))
        if saved.get('printer_model')=='Bambu Lab X1 Carbon' and len(saved.get('filament_type',[]))>=5:
            profile=saved
# Preserve the saved material and process settings during regeneration.
config=['<config>']
plate=['<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>']
for i,px,py in [(1,80,40),(2,80,115),(3,80,125)]:
    if profile: px,py=120,{1:79.5,2:160.5,3:173.5}[i]
    obj=base_id if i==1 else i
    name=parts[i-1][0]
    xml.append(f'<item objectid="{obj}" transform="1 0 0 0 1 0 0 0 1 {px} {py} 0"/>')
    config.append(f'<object id="{obj}"><metadata key="name" value="{name}"/>'
                  '<metadata key="wall_loops" value="4"/>'
                  f'<part id="{i}" subtype="normal_part"><metadata key="name" value="{name}"/></part>')
    overrides='<metadata key="extruder" value="1"/>'
    if name=='Base':
        overrides+=('<metadata key="outer_wall_speed" value="30,30"/>'
                    '<metadata key="inner_wall_speed" value="75,75"/>'
                    '<metadata key="top_surface_speed" value="50,50"/>')
    if name=='Slider':
        overrides+='<metadata key="brim_object_gap" value="0.32"/>'
    config[-1]=config[-1].replace('<part id=',overrides+'<part id=')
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
                  wall_loops='4',sparse_infill_density='10%',sparse_infill_pattern='gyroid',
                  top_shell_layers='5',bottom_shell_layers='5')
    f.writestr('Metadata/project_settings.config',json.dumps(profile or settings))
