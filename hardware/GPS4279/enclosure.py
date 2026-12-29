"""Fieldbook • Adafruit 4279 USB-C | FreeCAD Python, millimetres."""
import FreeCAD as App, Part, MeshPart, math, zipfile
from FreeCAD import Vector as V
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
pilot=1.70 # M2 x 6 plastic thread-forming screw, check manufacturer's pilot
port=18.0
R=32.0
bore=R-2.6
shift=-7.45 # PCB center relative to case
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
base=lathe([(0,0),(R-1,0),(R,1),(R,17),(R-.2,17.2),(bore+.4,17.2),(bore,16.8),
(bore,3.2),(bore-.8,2.4),(0,2.4)])
base=base.cut(box(-R-2,-port/2,5.4,10,port,14))
# Local clearance for the two USB-side PCB corners during insertion.
base=base.cut(hole(0,0,6.6,30.65,12).common(box(-32,-13.35,6,12,26.7,13)))
# Bed-supported eye on the positive X axis.
# Concave shoulders spread the root into the sidewall. Preserve the inner bore.
eye=39.25
radius=8.8
height=6.4
lug=box(26,-15,0,eye-26,30,height)
for side in (-1,1):
    lug=lug.cut(hole(eye,side*(radius+12),-1,12,height+2))
lug=lug.fuse(hole(eye,0,0,radius,height)).removeSplitter()
lug=lug.cut(hole(0,0,-1,30.35,height+2)).cut(hole(eye,0,-1,5,height+2))
lug=lug.makeFillet(1.0,[e for e in lug.Edges if e.BoundBox.ZMin>height-.01])
lug=lug.makeChamfer(.6,[e for e in lug.Edges if e.BoundBox.ZMax<.01])
base=base.fuse(lug).removeSplitter()
# The lanyard passage stays open.
assert base.common(hole(eye,0,-1,4.99,24)).Volume<.0001
posts=[(x-19.812+shift,y-12.7) for x in (2.794,37.084) for y in (2.54,22.86)]
for x,y in posts:
    post=lathe([(0,2.3),(3,2.3),(3,2.4),(2.2,3.2),(2.2,7.6),(0,7.6)])
    post.translate(V(x,y,0))
    base=base.fuse(post).cut(hole(x,y,1.8,pilot/2,7)).cut(Part.makeCone(pilot/2,1.25,.4,V(x,y,7.2)))
# Lid is built face down. Assembly transform flips around X at z=10.8.
lid=lathe([(0,0),(R-1,0),(R,1),(R,4.2),(R-.2,4.4),(bore+.3,4.4),(bore+.3,3),(bore-.5,2.2),(0,2.2)])
# Key fills the top of the cable notch.
lid=lid.fuse(hole(0,0,4.3,R-.25,1.3).cut(hole(0,0,4,bore+.4,2)).common(box(-R-1,-port/2+.35,4,6,port-.7,3)))
# Four separate lid posts. The lid pads bear directly on their ends.
mounts=[(x,y) for x in (-11,11) for y in (-23.3,23.3)]
seat=2.0  # counterbore depth, leaves 2.4 mm of bearing material
for x,y in mounts:
    boss=lathe([(0,2.3),(4,2.3),(4,2.4),(3.2,3.2),(3.2,17.2),(0,17.2)])
    boss.translate(V(x,y,0))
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
# Set each letter tangent to a circular baseline inside the screw recesses.
# The lid prints face down, so positive Y becomes the bottom in assembly.
baseline=21.9
cap=5.8
scale=cap/letters[0][0].BoundBox.YLength
width_scale=46.0/Part.makeCompound(ink).BoundBox.XLength
inner=baseline-cap
half=[math.atan2(.5*width_scale*f.BoundBox.XLength,inner) for f in ink]
# Optical spacing gives curved letters less extra space than flat sides.
gaps=[g/inner for g in (.78,.78,.75,-.20,.54,.28,.30,.45)]
span=2*sum(half)+sum(gaps)
cursor=-span/2
def stencil(glyph,letter):
    if letter not in "DBOP":return glyph
    face=max((f for f in glyph.Faces if f.BoundBox.ZMax<.0001),key=lambda f:f.Area)
    loops=sorted(face.Wires,key=lambda w:w.Length,reverse=True)[1:]
    assert len(loops)==(2 if letter=='B' else 1)
    for w in loops:
        c=w.BoundBox.Center
        for sign in ((-1,1) if letter=='O' else ((1,) if letter=='B' and c.y>baseline-cap/2 else (-1,))):
            glyph=glyph.cut(box(c.x-.62,c.y if sign>0 else c.y-9,-1,1.24,9,3))
    return glyph
glyphs=[]
for i,f in enumerate(ink):
    center=f.BoundBox.Center.x
    glyph=f.transformGeometry(App.Matrix(width_scale,0,0,-width_scale*center,
                    0,-scale,0,baseline,0,0,1,0,0,0,0,1))
    glyph=stencil(glyph,"FIELDBOOK"[i])
    glyph.rotate(V(),Z,-math.degrees(cursor+half[i]))
    cursor+=2*half[i]+(gaps[i] if i<len(gaps) else 0)
    glyphs.append(glyph)
word=Part.makeCompound(glyphs)
spaces=[a.distToShape(b)[0] for a,b in zip(glyphs,glyphs[1:])]
print('Arc degrees, gaps',math.degrees(span),spaces)
assert min(spaces)>.5
print('Word',word.BoundBox)
assert word.isValid() and len(word.Solids)==11
assert word.cut(hole(0,0,-1,30.1,3)).Volume<.0001
assert abs(lid.common(word).Volume-word.Volume)<.001
cy=-6.8
def ring(r,width):
    return hole(0,cy,0,r,depth).cut(hole(0,cy,-1,r-width,3))
# Four ties keep the quadrants of the crosshair attached during printing.
# Preserve equal arm lengths and clear the three LED holes.
arm,stroke=14.45,1.5
target=ring(arm*.60+stroke/2,stroke)
for angle in (45,135,225,315):
    gap=box(7,cy-.8,-1,4,1.6,3)
    gap.rotate(V(0,cy,0),Z,angle)
    target=target.cut(gap)
target=target.fuse(box(-arm,cy-stroke/2,0,2*arm,stroke,depth))
target=target.fuse(box(-stroke/2,cy-arm,0,stroke,2*arm,depth)).removeSplitter()
assert target.isValid() and len(target.Solids)==1
assert abs(target.Solids[0].CenterOfMass.y-cy)<.0001 and abs(target.Solids[0].CenterOfMass.x)<.0001
# Top arc: the letter tops face the rim. Rotate rigid glyphs about the lid center.
gps_letters=Part.makeWireString('GPS',str(font.parent)+'/',font.name,7)
gps_scale=4.9/gps_letters[1][0].BoundBox.YLength
gps_base=23.5
top=[]
for loops,angle in zip(gps_letters,(-11.25,0,10.75)):
    face=Part.makeFace(loops,'Part::FaceMakerBullseye')
    center=face.BoundBox.Center.x
    glyph=face.extrude(V(0,0,depth)).transformGeometry(App.Matrix(
        .74,0,0,-.74*center,0,-gps_scale,0,-gps_base,0,0,1,0,0,0,0,1))
    glyph=stencil(glyph,"GPS"[len(top)])
    glyph.rotate(V(),Z,angle)
    top.append(glyph)
gps=Part.makeCompound(top)
assert gps.isValid() and len(gps.Solids)==3
assert gps.cut(hole(0,0,-1,30,3)).Volume<.0001
assert abs(lid.common(gps).Volume-gps.Volume)<.001
gaps=[a.distToShape(b)[0] for a,b in zip(top,top[1:])]
clearances=[gps.distToShape(hole(x,-23.3,-1,2.65,4))[0] for x in (-11,11)]
print('GPS spacing, screw gaps, logo gap:',gaps,clearances,gps.distToShape(target)[0])
assert min(gaps)>.55 and min(clearances)>1 and gps.distToShape(target)[0]>1.5
accents=[word,target,gps]
leds=[(18.439,2.667),(23.622,2.54),(28.194,2.54)]
# Three continuous circular light tunnels. Print face down so the bores
# grow vertically. Trim only the module-facing exterior for antenna clearance.
pcb_x=shift-19.812
pcb_y=-12.7
row_y=-pcb_y-2.6
axes=(led_x-pitch,led_x,led_x+pitch)
tube_z=10.6                          # 1.8 mm above the PCB
tip_z=21.6-9.2-.6                    # 0.6 mm above the PCB
for x,(px,py) in zip(axes,leds):
    assert math.hypot(pcb_x+px-x,pcb_y+py+row_y)<.18
    tube=hole(x,row_y,2.1,2.7,tube_z-2.1)
    tube=tube.cut(box(x-3,row_y-3,2,6,.75,9))
    lid=lid.fuse(tube)
# Below the round rims only extend between components. The outer fins
# start inside the tube walls and flare gradually to clear the resistors.
for start,end,width in [(16.55,15.63,.9),(20.8,20.65,.9),
                        (25.65,25.435,.81),(30.25,30.55,.9)]:
    a,b=pcb_x+start,pcb_x+end
    r=width/2
    profile=[(a-r,8.6),(a+r,8.6),(b+r,10.2),(b+r,tip_z),
             (b-r,tip_z),(b-r,10.2)]
    pts=[V(x,row_y-1.7,z) for x,z in profile]
    fin=Part.Face(Part.makePolygon(pts+pts[:1])).extrude(V(0,3.4,0))
    # Start within the curved wall to avoid a horizontal ledge.
    sweep=[(-.7,8.6),(.7,8.6),(1.7,10.2),(1.7,tip_z),(-1.7,tip_z),(-1.7,10.2)]
    q=[V(a-3,row_y+y,z) for y,z in sweep]
    fin=fin.common(Part.Face(Part.makePolygon(q+q[:1])).extrude(V(6,0,0)))
    lid=lid.fuse(fin)
for x in axes:
    lid=lid.cut(hole(x,row_y,-1,1.55,14))
for x in (led_x-pitch,led_x,led_x+pitch):
    assert word.distToShape(hole(x,10.1,-1,1.55,5))[0]>1
engraving=Part.makeCompound(accents)
lid=lid.cut(engraving)
assert engraving.isValid() and lid.common(engraving).Volume<.0001
base=base.removeSplitter()
lid=lid.removeSplitter()
for level in (.2,.4,.59):
    skin=lid.common(box(-40,-40,0,80,80,level))
    print('connected face',level,len(skin.Solids))
    assert len(skin.Solids)==1
closed=lid.copy()
closed.rotate(V(),V(1,0,0),180)
closed.translate(V(0,0,21.6))
assert base.common(closed).Volume<.0001
board=box(-19.812+shift,-12.7,7.6,39.624,25.4,1.6)
cable=box(-40,-7,6.4,19+shift,14,9)
# Check actual component locations in place of the continuous keep-out
# across the LED row. Include solder lands and 1.4 mm of component height.
for px,py in leds+[(16.915,2.667),(22.098,2.54),(26.67,2.54)]:
    w,h=(1.3,3.3) if (px,py) in leds else (1.0,2.8)
    package=box(pcb_x+px-w/2,pcb_y+py-h/2,9.2,w,h,1.4)
    for part in (base,closed):
        assert part.distToShape(package)[0]>.30,(px,py,part.distToShape(package)[0])
for i in (-1,0,1):
    light=hole(led_x+i*pitch,pcb_y+2.6,9.2,1.549,13)
    assert closed.common(light).Volume<.0001
assert abs(closed.distToShape(board)[0]-.6)<.001
# Insert from above with the lid off. Check the board corners, connector
# and driver access at all four fasteners over the entire insertion path.
yc=0
for env in (box(shift-19.812,yc-12.7,7.6,39.624,25.4,22),
            box(shift-21.5,yc-4.7,9.2,8,9.4,20)):
    assert base.common(env).Volume<.0001
for x,y in posts:
    assert base.common(hole(x,y,9.2,2.35,22)).Volume<.0001
    assert closed.common(hole(x,y,9.2,2.1,1.8)).Volume<.0001
print('USB-C setback',R+shift-21,'mm')
for part in (closed,base):
    for env in (board,cable,box(-4.952+shift,-7.492,9.2,16,16,9.6),box(5.87+shift,-6.7,3.2,13.4,13.4,4.39),box(10.77+shift,-10.2,3.2,3.6,20.4,4.39)):
        assert part.common(env).Volume<.0001
# Check screw head, clearance, bearing face, blind pilot and engraving.
for x,y in mounts:
    print('Screw clearance',word.distToShape(hole(x,-y,-1,2.65,4))[0])
    assert engraving.distToShape(hole(x,-y,-1,2.65,4))[0]>.9
    screw=hole(x,y,13.6,1,6).fuse(hole(x,y,19.6,2.1,1.8))
    assert closed.common(screw).Volume<.0001
    assert base.common(hole(x,y,12.21,.849,5)).Volume<.0001
    assert abs(base.common(hole(x,y,12.0,1,.2)).Volume-math.pi*.2)<.0001
    assert abs(closed.common(hole(x,y,17.2,2.1,2.4)).Volume-math.pi*(2.1**2-1.2**2)*2.4)<.0001
    for env in (board,cable):
        assert screw.distToShape(env)[0]>1
    assert all(math.hypot(x-a,y-b)>6 for a,b in posts)
Part.makeCompound([base,closed]).exportStep('Assembly.step')
# Parameter-only volume spanning the whole eye plus its root inside the wall.
# Keep it in the base's coordinate frame, outside the STL and STEP exports.
reinforcement=box(eye-14,-16,0,24,32,height)
assert lug.cut(reinforcement).Volume<.001
parts=[('Base',base),('Lid',lid)]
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
project=Path('Fieldbook-GPS.3mf')
profile=None
if project.exists():
    with zipfile.ZipFile(project) as old:
        saved=json.loads(old.read('Metadata/project_settings.config'))
        if saved.get('printer_model')=='Bambu Lab X1 Carbon' and saved.get('filament_type'):
            profile=saved
# Preserve the saved material and process settings during regeneration.
config=['<config>']
plate=['<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>']
for i,px,py in [(1,40,90),(2,133,90)]:
    if profile: px,py=px+38,128
    obj=base_id if i==1 else i
    name=parts[i-1][0]
    xml.append(f'<item objectid="{obj}" transform="1 0 0 0 1 0 0 0 1 {px} {py} 0"/>')
    config.append(f'<object id="{obj}"><metadata key="name" value="{name}"/>'
                  '<metadata key="wall_loops" value="4"/>'
                  f'<part id="{i}" subtype="normal_part"><metadata key="name" value="{name}"/></part>')
    overrides='<metadata key="extruder" value="1"/>'
    if name=='Base':
        overrides+=('<metadata key="outer_wall_speed" value="60,60"/>'
                    '<metadata key="inner_wall_speed" value="150,150"/>'
                    '<metadata key="top_surface_speed" value="100,100"/>')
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
with zipfile.ZipFile('Fieldbook-GPS.3mf','w',zipfile.ZIP_DEFLATED) as f:
    f.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    f.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    f.writestr('3D/3dmodel.model',''.join(xml))

    f.writestr('Metadata/model_settings.config',''.join(config))
    import json
    settings=dict(printer_settings_id='Bambu Lab A1 mini 0.4 nozzle',print_settings_id='0.20mm Standard @BBL A1M',printer_model='Bambu Lab A1 mini',
                  printable_area=['0x0','180x0','180x180','0x180'],printable_height='180',inherits_group=['','',''],nozzle_diameter=['0.4'],
                  filament_type=['PETG'],filament_settings_id=['Bambu PETG HF @BBL A1M'],
                  filament_colour=['#18534E'],filament_is_support=['0'],
                  filament_diameter=['1.75'],filament_density=['1.28'],
                  layer_height='0.2',initial_layer_print_height='0.2',
                  brim_type='no_brim',brim_width='0',
                  wall_loops='4',sparse_infill_density='10%',sparse_infill_pattern='gyroid',
                  top_shell_layers='5',bottom_shell_layers='5')
    f.writestr('Metadata/project_settings.config',json.dumps(profile or settings))
