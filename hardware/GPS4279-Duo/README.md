# Fieldbook Duo · GPS and USB storage

![Closed case, drive access and open base](Screw-on.png)

This side-by-side enclosure fits the [Adafruit Ultimate GPS USB-C #4279](https://www.adafruit.com/product/4279) and has a separate sliding cover for a stored USB drive. The amber block in the preview represents the drive. The model has three printable parts. All are specific to Duo. The [round GPS case](../GPS4279/) is a separate design.

## Receiver and USB-C access

Use **plate 1** of the [combined print project](../Fieldbook-Cases.3mf). The four Phillips screws hold the receiver in place. The four empty posts take the lid screws. The overhead view shows the storage bay with the slider removed.

| Receiver installed | Overhead | Cable connected |
|:---:|:---:|:---:|
| [![Duo with the GPS board installed](Duo.png)](Duo.png) | [![Duo with the covers removed](DuoTop.png)](DuoTop.png) | [![Straight USB-C plug in the Duo case](DuoCable.png)](DuoCable.png) |

Select a render for the full-size view. The cable has a 14 × 9 mm housing. The board texture uses [Adafruit’s photo of the USB-C #4279](https://www.adafruit.com/product/4279). The components, fasteners and cable are illustrative. Check the fit with your own hardware.

## Slider fit

The carry loop is centered on the 68 mm side. The revised slider has closer-fitting rails and a wider catch to reduce movement while latched. The base pocket and rails are unchanged.

The slider body spans 86.40 mm across the tracks, with 0.10 mm nominal clearance per side. Each 45° rail face has 0.11 mm horizontal clearance, giving 0.22 mm total vertical play when centered. The catch projects 0.60 mm beyond the groove when free. Its spring flexes inward about 0.23 mm in the centered, latched position, keeping both shoulders in contact with the original 3.30 mm pocket. The entry ramp is shallower than the release ramp. These figures describe the CAD geometry. The slot root is rounded. Try the empty case first and check that the cover stays closed when tilted. Do not force a binding slider. The CAD checks do not predict printed friction, release force or fatigue.

## Check the fit

- The rounded body is 98 × 68 × 21.6 mm. Including the 10 mm carry eye the length is about 114.1 mm.
- The storage bay measures 86.6 × 24.5 mm with 2 mm corner radii and 9.8 mm of vertical clearance above the shelves. The design was checked against an 83 × 21 × 9 mm rectangular envelope, based on [published YSUYVP-1TSN dimensions](https://item.rakuten.co.jp/vaps/6974095176480/). Measure the capped drive including its widest and thickest features. Allow for print tolerances and remove loose key rings before storing it.
- The USB-C socket sits about 2.5 mm inside the 18 × 10.6 mm opening. Use the revised base and lid together. The two left lid screws and LED holes have moved. A straight plug with a 14 × 9 mm housing was modeled. Test the plug before fitting the lid. Keep the drive disconnected while stored.
- The PCB uses the [Adafruit USB-C layout](https://github.com/adafruit/Adafruit-Ultimate-GPS/blob/master/Adafruit%20Ultimate%20GPS%20USB-C.brd) with four holes on a 34.29 × 20.32 mm pattern. The three open LED ports have internal dividers.

## Hardware

Use the matching screw-on base and lid together. The earlier snap-fit parts are incompatible. Each case takes **eight M2 × 6 mm Phillips pan-head thread-forming screws for plastic** (6 mm measured under the head). Four secure the PCB and four secure the lid. Check the head size against the tested CAD envelope of 4.2 mm diameter × 1.8 mm high.

The lid has 4.8 mm diameter recesses 2.0 mm deep and 2.4 mm through holes. Each screw reaches 3.6 mm into a 5.0 mm deep pilot. Both sets of posts use 1.70 mm pilots. Verify the screw supplier’s pilot recommendation before assembly. Stop if a post starts to split or the screw binds.

## Print

Open [Fieldbook-Cases.3mf](../Fieldbook-Cases.3mf) as a **project** in Bambu Studio. Select **Plate 1 · Duo** and use **Print plate** after slicing and checking the preview. Both cases use the saved settings for the X1 Carbon with a 0.4 mm nozzle and 0.20 mm layers. All parts use slot 1, 3D-Fuel Pro PCTG. The saved High Temp Plate setting uses a 70°C bed and 260°C nozzle. Check the physical plate and spool before printing. If you change either preset, slice again and verify the temperatures in Preview.

The project uses outer walls first and a 5 mm outer brim. Remove the brim before test fitting. Default print acceleration is 5,000 mm/s², outer wall acceleration is 2,500 mm/s² and first-layer acceleration is 250 mm/s². The base uses 30 mm/s outer walls, 75 mm/s inner walls and 50 mm/s top surfaces.


Under **Objects → Duo - Base → Carry loop and shoulders**, check for six wall loops and 100% rectilinear infill. The ordinary parts use four walls and 10% gyroid infill. Inspect a middle layer of the loop in Preview. The hole should remain open. If you see a solid rectangular block around the loop, your import treated the modifier as printable geometry. Reopen as a Bambu Studio project.

The modifier covers the full 6.4 mm thickness of the eye and extends into the base wall. The reinforcement has no tested load rating.

Start with a 0.4 mm nozzle, 0.20 mm layers, four walls, five top layers, three bottom layers, 10% gyroid infill and the matching spool profile. Print both covers **lettering side down**. Five 1 mm stencil bridges connect the centers of the D, B and both O letters to the first layer. No supports are intended. Check the V tracks, lid counterbores, finger recess and narrow spring slot in slice preview. Clear any strings and first-layer flare from sliding surfaces. The slider uses a 0.32 mm brim gap to keep the spring slot clear.

### Stencil lid

Print the GPS lid **face down without supports**. Four intentional breaks in the ring join the quadrants to the surrounding face. Narrow breaks in the lettering keep the centers attached to the first layer. The engraving is 0.60 mm deep. The USB slider also prints **FIELDBOOK side down**.

![USB slider viewed from the build plate](SliderFace.png)

The saved X1 Carbon profile uses 15 mm/s for both first-layer walls and first-layer infill, 12.5 mm/s for bridges and 0.08 mm elephant foot compensation. These settings apply across the project. Keep the supplied orientations. After slicing, check the first layer in **Preview → Speed**. Both the walls and the diagonal fill should show 15 mm/s. A PCTG test print confirmed the revised slider fit.

## Assemble and use

1. Fit the slider to the empty base first. With the USB-C port at left and carry eye at right, the storage bay faces you. Hold the lettering upright, spring slot on the right. Start the rails at the front and push away from you until the detent engages. Pull toward you using the grip grooves to remove the cover. If it binds, stop and check the rails for debris or excess material.
2. Install the optional CR1220, then mount the receiver antenna up and USB-C facing left. Use four M2 × 6 mm Phillips pan-head screws for plastic in the 1.70 mm pilot holes. Verify the pilot size with your screws and tighten by hand. Check USB-C access.
3. Align the USB-C key with the port and seat the lid flat. Start four more M2 × 6 mm screws in the tall posts and tighten lightly by hand in a diagonal sequence. To open, unplug the cable, remove all four lid screws and lift straight up. When reinstalling, turn each screw backward until it drops into the existing thread before tightening.
4. Lay the drive flat across both shelves. Slide the cover closed. To retrieve the drive, slide the cover completely off and lift the drive through the central finger recess. The GPS compartment stays closed. The slider is removable and has no captive stop.
5. Thread a lanyard or split ring through the eye. Check the screws and drive retention before carrying. The eye has no tested load rating and the case is unsealed.

## Design files

[Fieldbook-Duo.3mf](Fieldbook-Duo.3mf) contains this case on one plate. The STEP assembly, STL meshes and FreeCAD script in this directory match the screw-on design. The [earlier snap-fit files](https://github.com/fsauer65/fieldbook/tree/3fb1d3b/hardware/GPS4279-Duo) are incompatible.

To regenerate the individual project, run `enclosure.py` with FreeCAD Python and the Part and MeshPart modules. Keep the existing 3MF beside the script to preserve its printer profile. The default lettering uses Arial Bold on macOS. Set `FIELDBOOK_FONT` to the font file on other systems and recheck clearances.
