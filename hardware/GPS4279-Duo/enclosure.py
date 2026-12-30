"""Fieldbook Duo • Adafruit 4279 USB-C | FreeCAD Python, millimetres."""
import FreeCAD as App, Part, MeshPart, math, zipfile
from FreeCAD import Vector as V
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
pilot=1.70 # M2 x 6 plastic thread-forming screw, check manufacturer's pilot
side_gap=.10  # per side
rail_gap=.11  # horizontal offset between matching 45 degree flanks
# Seam latch dimensions in print orientation, positive z points into case.
beam=2.2
keeper=1.4
half_stem=5.6
ear=8.0
root=22.5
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
# Captive CR1220 covers. Local coordinates on the right shelf, then
# rotate 180 degrees for the other side. The wide face prints on the bed.
seat_cell=2.6
travel=17.6
spares=[]
def in_bay(part,side,opened=0):
    p=part.copy()
    p.translate(V(-opened,0,0))
    if side<0:p.rotate(V(),Z,180)
    p.translate(V(0,-19,0))
    return p

def flanks(edge,inner,top):
    # Straight lower band, then a 45 degree dovetail. Sliding the profile
    # inward while extruding preserves the two ramps of the side detent.
    parts=[]
    for sign in (-1,1):
        poly=[(edge[0][0],inner)]+edge+[(edge[-1][0],inner)]
        pts=[V(x,sign*y,5) for x,y in poly]
        face=Part.Face(Part.makePolygon(pts+pts[:1]))
        foot=face.extrude(V(0,0,.4))
        face.translate(V(0,0,.4))
        parts.append(foot.fuse(face.extrude(V(0,-sign*(top-5.4),top-5.4))))
    return parts[0].fuse(parts[1]).removeSplitter()

# Square shoulder at x=22 captures the barbs. A shallow constriction
# near the closed position lets the cover click shut in either pocket.
base=base.cut(box(-19,-30.4,5,38,22.8,3))
channel=flanks([(18,10.4),(22,10.4),(22,11.2),(37.1,11.2),
                (38.25,10.48),(39.45,11.2),(41.9,11.2)],-2,7.2)
blank=flanks([(20.2,10.15),(39.6,10.15),(39.6,10.95),
              (40.2,10.95),(41.6,10.15)],-2,6.6)
for sign in (-1,1):
    slit=rounded(24,sign*7.65-.55,4.9,18.4,1.1,2,.54)
    blank=blank.cut(slit)
for x in (22.8,25.6,28.4):
    blank=blank.cut(rounded(x-.75,-4.5,6,1.5,9,1,.74))
blank=blank.removeSplitter()
for side in (-1,1):
    cx,cy=side*31.15,-19
    pocket=hole(cx,cy,seat_cell,6.5,3)
    notch=hole(cx+side*6.65,cy,1.8,2.45,4)
    base=base.cut(in_bay(channel,side)).cut(pocket.fuse(notch))
    spares.append(hole(cx,cy,seat_cell,6.25,2))
# Full-height track cheeks. V-grooves open toward the front.
for side in [-1,1]:
    cheek=box(43.3 if side==1 else -49,-28,17.1,5.7,24,4.5)
    corner=hole(side*43,-28,17.1,6,4.5).common(box(43.3 if side==1 else -49,-34,17,5.7,6,5))
    base=base.fuse(cheek).fuse(corner)
    base=base.cut(prism([(side*x,z) for x,z in [(43,17.1),(44.8,18.9),(44.8,19.1),(43,20.9)]],'Y',-36,31.7))
# Reinforce the divider under the button to limit downward travel.
base=base.fuse(box(-5.1,-3.9,16,10.2,2.45,1.4))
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
# Two ledges over a clearance channel in the screw-on GPS cover.
lid=lid.cut(box(-8.6,-2.05,-1,17.2,7,9))
for x in (-9,6.2):
    lid=lid.fuse(prism([(2,0),(3.75,0),(3.75,.65),(3.2,keeper),(2,keeper)],'X',x,2.8))
# Leave a 1.25 mm relief slot on each side of the 11.2 mm leaf.
# Radius both slot tips and blend the underside into the thick plate.
slider=slider.cut(box(-6.85,3,-1,13.7,root-3,7))
for x in (-6.225,6.225):
    slider=slider.cut(hole(x,root,-1,.625,7))
# Keep the pad thin for travel, with a stiffer 2.2 mm spring toward the root.
leaf=prism([(-1.65,0),(root+.5,0),(root+.5,beam),(7,beam),(3.4,1.8),(-1.65,1.8)],'X',-half_stem,2*half_stem)
leaf=leaf.fuse(prism([(20.3,beam),(22.5,3.8),(22.5,beam)],'X',-half_stem,11.2))
slider=slider.fuse(leaf).removeSplitter()
blend=[e for e in slider.Edges if abs(e.CenterOfMass.y-20.3)<.001 and abs(e.CenterOfMass.z-beam)<.001 and e.Length>10]
assert len(blend)==1
slider=slider.makeFillet(2.0,blend)
# Flush pressure pad with three shallow grip grooves over the free end.
for y in (1.35,3.4,5.45):
    slider=slider.cut(rounded(-3.5,y-.55,-.5,7,1.1,.9,.5))
# Ramped ears cam below the ledges during insertion. Square rear faces lock.
wings=[]
for x in (-ear,half_stem):
    wing=prism([(-1.65,1.65),(0,0),(1.75,0),(1.75,2.0),(-1.65,2.0)],'X',x,ear-half_stem)
    wings.append(wing)
    slider=slider.fuse(wing)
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
# Optional AirTag, white face up. Coordinates from Apple's AirTag drawing.
# A narrow annulus seats the plastic shoulder clear of the battery cover.
tx,ty=20.0,15
seat_z=10.4
cradle=lathe([(13.2,2.3),(14.65,2.3),(14.65,10),(14.25,seat_z),(13.2,seat_z)])
cradle.translate(V(tx,ty,0))
# Route the factory battery strip toward the back wall (+Y). Relieve
# only the upper edge of the seat so the film can pass under the tag.
slot_width=18.0
cradle=cradle.cut(box(tx-slot_width/2-.5,ty+8,8.4,slot_width+1,8,3))
# A short horizontal bridge with 45-degree lower lead-ins and a flat roof.
slot=prism([(31,8),(31.8,8.8),(33.6,8.8),(34.4,8),
            (34.4,10.4),(31,10.4)],
           'X',tx-slot_width/2,slot_width)
base=base.cut(slot)
# Low fixed hook toward the eye, long compliant arm toward the PCB.
# Both lips grow inward at 45 degrees and bear only on the rounded edge.
def retainer(side):
    if side==1:
        section=[(16.25,2.3),(20,2.3),(20,12.8),(18,15.2),(15.05,15.2),
                 (15.05,14.3),(16.25,13.1)]
    else:
        section=[(16.25,2.3),(18.5,2.3),(17.5,3.4),(17.5,13.4),
                 (19.6,15.5),(19.6,16.5),(16.65,16.5),(15.05,14.9),
                 (15.05,14.3),(16.25,13.1)]
    return prism([(tx+side*r,z) for r,z in section],'Y',ty-3.2,6.4)
fixed=retainer(1)
arm=retainer(-1)
# Take up play along the long axis while retaining the original beam thickness.
arm.translate(V(.15,0,0))
base=base.fuse(cradle).fuse(fixed)
# Short-axis locating pads. Taper into the walls above and below the
# widest part of the tag, leaving 0.05 mm nominal clearance per side.
pad_gap=.05
pad_radius=15.95+pad_gap
# Concentric arcs keep the same radial clearance across the 4 mm chord.
# Revolve the lead-ins too, so the top and bottom remain 45 degrees.
for side in (-1,1):
    pad=lathe([(16.8,10.4),(pad_radius,11.2),(pad_radius,14),(16.8,14.8)],
              arc=20,angle=side*90)
    pad.translate(V(tx,ty,0))
    pad=pad.common(box(tx-2,ty+side*16-2,10,4,4,5))
    base=base.fuse(pad)
# Reference only. Revolve the edge profile, never export the tracker for printing.
tag=lathe([(0,0),(11.55,.88),(12.78,.94),(12.78,1.84),(11.55,1.84),
           (11.55,2.29),(14.47,2.29),(15.18,2.75),(15.71,3.38),(15.95,4.17),
           (15.82,4.98),(15.37,5.67),(14.72,6.18),(13.98,6.55),(13.20,6.82),
           (12.4,7.03),(11.59,7.20),(10.77,7.33),(9.95,7.44),(9.12,7.54),
           (8.3,7.62),(7.47,7.69),(6.65,7.75),(5.82,7.81),(4.99,7.85),
           (4.17,7.89),(3.34,7.92),(2.51,7.95),(1.68,7.96),(.85,7.97),(0,7.98)])
tag.translate(V(tx,ty,seat_z-2.29))
assert math.hypot(38-tx,26-ty)-2.1>37.31/2
assert base.common(tag).Volume<.0001 and arm.common(tag).Volume<.0001
# Check both lateral limits against the actual wall features.
for side in (-1,1):
    probe=tag.copy()
    probe.translate(V(0,side*(pad_gap-.01),0))
    assert base.common(probe).Volume<.0001
    probe.translate(V(0,side*.03,0))
    assert base.common(probe).Volume>.0001
# Rock the left edge up with the release arm held toward the PCB.
def tilted(deg,dx,dz):
    trial=tag.copy()
    trial.rotate(V(tx+15.95,ty,12.28),V(0,1,0),deg)
    trial.translate(V(dx,0,dz))
    return trial
# Geometric approximation of an arm pulled back 1.6 mm at the lip.
pulled=arm.transformGeometry(App.Matrix(1,0,-1.6/11.9,2.4*1.6/11.9,0,1,0,0,0,0,1,0,0,0,0,1))
path=[tilted(d,-.05*d,.005*d) for d in range(17)]
path.extend(tilted(16,-.8-i*.1,.08) for i in range(1,9))
path.extend(tilted(16,-1.6,.08+i*.5) for i in range(1,18))
for i,trial in enumerate(path):
    for part in (base,pulled):
        hit=trial.common(part)
        assert hit.Volume<.0001,(i,hit.BoundBox)
base=base.fuse(arm)
# Gauge the clear path from just beyond the metal cap to outside.
strip=box(tx-8,ty+12.9,9.45,16,9,.3)
assert strip.distToShape(base)[0]>.4 and strip.distToShape(tag)[0]>.1

# Through vents inside the cradle. The bed-side flare shrinks at 45 degrees
# to protect the bore from first-layer spread without bridging the grille.
vents=[]
for radius,count in ((0,1),(5,6),(10,12)):
    for i in range(count):
        angle=2*math.pi*i/count
        vent=lathe([(0,-.1),(1.7,-.1),(1.3,.3),(1.3,2.5),(0,2.5)])
        vent.translate(V(tx+radius*math.cos(angle),ty+radius*math.sin(angle),0))
        vents.append(vent)
grille=Part.makeCompound(vents)
assert grille.distToShape(cradle)[0]>1.8
floor_volume=base.Volume
base=base.cut(grille)
removed=math.pi*(2.1*1.3**2+.1*(1.6**2+1.6*1.3+1.3**2))
assert abs(floor_volume-base.Volume-19*removed)<.001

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
word=word.transformGeometry(App.Matrix(scale,0,0,-scale*b.Center.x,0,-scale,0,28.5+scale*b.Center.y,0,0,1,0,0,0,0,1))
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
# Three continuous circular light tunnels. Print face down so the bores
# grow vertically. Trim only the module-facing exterior for antenna clearance.
pcb_x=shift-19.812
pcb_y=2.3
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
engraving=Part.makeCompound(accents)
lid=lid.cut(engraving)
assert engraving.isValid() and lid.common(engraving).Volume<.0001
slider=slider.cut(word).removeSplitter()
base=base.removeSplitter()
lid=lid.removeSplitter()
# No loose islands in the first three 0.20 mm layers.
for level in (.2,.4,.59):
    assert len(slider.common(box(-52,-3,0,104,38,level)).Solids)==1
    skin=lid.common(box(-52,-40,0,104,48,level))
    print('connected face',level,len(skin.Solids))
    assert len(skin.Solids)==1
def assembled(shape):
    copy=shape.copy()
    copy.rotate(V(),V(1,0,0),180)
    copy.translate(V(0,0,21.6))
    return copy
closed=assembled(lid)
door=assembled(slider)
assert door.isValid() and len(door.Solids)==1
def clear(a,b):
    overlap=a.common(b).Volume
    assert overlap<.0001,(overlap,a.common(b).BoundBox)
clear(base,closed)
for item in (closed,door,base):clear(item,tag)
clear(base,door)
clear(closed,door)
drive=box(-41.5,-29.5,7,83,21,9)
covers=[]
for side,cell in zip((-1,1),spares):
    clear(base,cell)
    c=cell.BoundBox.Center
    clear(base,hole(c.x,c.y,seat_cell,6.25,21))
    parked=in_bay(blank,side)
    covers.append(parked)
    clear(base,parked)
    clear(drive,parked)
    assert parked.distToShape(cell)[0]>.39
    opened=in_bay(blank,side,travel)
    clear(opened,base)
    clear(opened,hole(c.x,c.y,seat_cell,6.5,20))
    for travel_test in (-.5,travel+.25):
        assert in_bay(blank,side,travel_test).common(base).Volume>.01
clear(in_bay(blank,1,travel),in_bay(blank,-1,travel))
# Side clearances are constant through the sloping part of the dovetail.
# Sample the two identical spring arms at their unloaded and flexed limits.
# Allow 0.68 mm inward travel at the barb, increasing past the tip.
for i in range(241):
    stroke=i/10
    for j in range(41):
        u=39.6+j*.05
        x=u-stroke
        if x<19:continue
        wall=10.4 if x<22 else min(11.2,10.48+abs(x-38.25)*.6)
        reach=10.95-max(0,u-40.2)*.8/1.4
        flex=.68*(1+1.5*(u-39.6)/(39.6-24.55))
        assert reach-flex<wall and flex<1.1
        if 3.2<=stroke<=travel and x>=22:assert reach<=wall+.0001
board=box(-19.812+shift,2.3,7.6,39.624,25.4,1.6)
cable=box(-55,8,6.4,34+shift,14,9)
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
yc=15
for env in (box(shift-19.812,yc-12.7,7.6,39.624,25.4,22),
            box(shift-21.5,yc-4.7,9.2,8,9.4,20)):
    assert base.common(env).Volume<.0001
for x,y in posts:
    assert base.common(hole(x,y,9.2,2.35,22)).Volume<.0001
    assert closed.common(hole(x,y,9.2,2.1,1.8)).Volume<.0001
print('USB-C setback',R+shift-21,'mm')
for part in (closed,base,door):
    for env in (drive,board,cable,box(-4.952+shift,7.508,9.2,16,16,9.6),box(5.87+shift,8.3,3.2,13.4,13.4,4.39),box(10.77+shift,4.8,3.2,3.6,20.4,4.39)):
        clear(part,env)
# The unpressed latch must block extraction even at the bottom of the rail play.
for dx in (-side_gap,side_gap):
    for w in wings:
        hook=assembled(w)
        hook.translate(V(dx,-.4,-rail_gap))
        assert hook.common(closed).Volume>.15
# Outside the flexing tip, the rigid slider clears the entire withdrawal path.
rigid=door.cut(box(-8.2,-7,15,16.4,10,8))
for travel in (0,.25,.5,1,2,3,4,5,6,8,12,18,25,29,32):
    trial=rigid.copy()
    trial.translate(V(0,-travel,0))
    for env in (base,drive,closed):clear(trial,env)
# Approximate local displacement with a cantilever under a point force.
# Check conservative upper and lower bounds for each longitudinal strip.
def flex(y):
    length=20.3-3.4
    t=(20.3-y)/length
    return (t*t*(3-t)/2 if t<1 else 1+1.5*(t-1))*1.45
for k in range(24):
    y=-1.65+k*.15
    # Only the ears cross the ledges. The center moves through the 12.4 mm gap.
    assert flex(y+.15)-rail_gap>keeper
    assert 21.6-2.0-flex(y)-rail_gap>17.2
assert 21.6-1.8-flex(-1.65)-rail_gap>17.4
assert 21.6-2.0-flex(-1.65)-rail_gap>16
# Check the ear sliding past the keeper at each increment of release.
for travel in (.35,1,2,3,4,5,5.5,6):
    for shift_x in (-side_gap,side_gap):
        for w in wings:
            hook=assembled(w)
            hook.translate(V(shift_x,-travel,rail_gap-flex(1.75)))
            clear(hook,closed)
            hook.translate(V(0,0,flex(1.75)-flex(-1.65)-2*rail_gap))
            clear(hook,base)
            clear(hook,drive)
print('Nominal pad stroke 1.45 mm. Shoulder stroke',flex(1.75))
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
Part.makeCompound([base,closed,door]+covers).exportStep('Assembly.step')
# Parameter-only volume spanning the whole eye plus its root inside the wall.
# Keep it in the base's coordinate frame, outside the STL and STEP exports.
reinforcement=box(eye-12,-16,0,22,32,height)
assert lug.cut(reinforcement).Volume<.001
# Both covers start face down with connected stencil centers.
assert abs(slider.BoundBox.ZMin)<1e-5
cover_print=blank.copy()
cover_print.translate(V(-30.9,0,-5))
parts=[('Base',base),('Lid',lid),('Slider',slider)]
xml=['<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">BambuStudio-02.07.01.62</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>']
spring_zone=box(-8.1,-1.65,0,16.2,26.55,4.8)
export_parts=parts+[('BatteryCover',cover_print),('BatteryCover',cover_print)]
for i,(name,part) in zip((1,2,3,12,13,4,5),export_parts+[('Loop reinforcement',reinforcement),('Spring reinforcement',spring_zone)]):
    assert part.isValid() and len(part.Solids)==1
    mesh=MeshPart.meshFromShape(Shape=part,LinearDeflection=.025,AngularDeflection=.10,Relative=False)
    mesh.removeDuplicatedPoints()
    print(name,part.Volume,mesh.CountFacets,mesh.isSolid(),mesh.Volume,flush=True)
    assert mesh.isSolid() and mesh.Volume>0
    if i<=len(parts) or i==12:mesh.write(name+'.stl')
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
spring_id=modifier_id+1
base_id=spring_id+1
slider_id=base_id+1
xml.append(f'<object id="{base_id}" name="Base" type="model"><components><component objectid="1"/><component objectid="{modifier_id}"/></components></object>')
xml.append(f'<object id="{slider_id}" name="Slider" type="model"><components><component objectid="3"/><component objectid="{spring_id}"/></components></object></resources><build>')
# Retain the saved X1 Carbon print settings on regeneration.
import json
project=Path('Fieldbook-Duo.3mf')
profile=None
if project.exists():
    with zipfile.ZipFile(project) as old:
        saved=json.loads(old.read('Metadata/project_settings.config'))
        if saved.get('printer_model')=='Bambu Lab X1 Carbon' and saved.get('filament_type'):
            profile=saved
# Preserve the saved material and process settings during regeneration.
config=['<config>']
plate=['<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>']
for i,px,py in [(1,80,40),(2,80,115),(3,80,125),(12,150,103),(13,150,143)]:
    if profile and i>=12: px,py=200,148+(i-12)*34
    elif profile: px,py=120,{1:79.5,2:160.5,3:181.5}[i]
    obj={1:base_id,2:2,3:slider_id}.get(i,i)
    name=parts[i-1][0] if i<12 else 'Battery cover '+str(i-11)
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
    if i==3:
        config.append(f'<part id="{spring_id}" subtype="modifier_part">'
                      '<metadata key="name" value="Central spring and root"/>'
                      '<metadata key="sparse_infill_density" value="100%"/>'
                      '<metadata key="sparse_infill_pattern" value="zig-zag"/></part>')
    config.append('</object>')
    plate.append(f'<model_instance><metadata key="object_id" value="{obj}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="{obj}"/></model_instance>')
config.extend(plate+['</plate></config>'])
xml.append('</build></model>')
with zipfile.ZipFile(project,'w',zipfile.ZIP_DEFLATED) as f:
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
