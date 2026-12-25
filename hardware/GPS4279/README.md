# Fieldbook GPS puck

Round snap-fit enclosure for the [Adafruit Ultimate GPS GNSS USB-C #4279](https://www.adafruit.com/product/4279). Outside dimensions are 58 mm diameter by 21.6 mm high. Check the connector and mounting pattern before printing. The UART breakout #746 and older Micro-B versions have different layouts.

![CAD preview of closed case, base and lid](Preview.png)

## Print on a Bambu Lab printer

Open **Fieldbook-GPS.3mf** in Bambu Studio as geometry. Select your printer, plate and filament. The file has two objects in print orientation and no machine settings. Alternatively import **Base.stl** and **Lid.stl** as separate objects in millimeters, at 100%. The base floor and lid emblem both face the bed. Leave the five tabs upright.

- Start with plain PETG, a 0.4 mm nozzle, 0.20 mm layers, four walls, five top and bottom layers, and 20% infill. Supports off. Preview the sliced screw holes, snaps and groove. A smooth plate gives the emblem a clean surface.
- Keep the seam away from the snap surfaces. Avoid metal or carbon filled filament over the GPS antenna. Colors in the illustration are optional.
- This is a CAD-checked prototype. Test the lid on the empty base first. Stop if the tabs need excessive force. Print tolerances and screw pilot sizes vary by material and printer.

## Assembly

1. Check the four 2.5 mm mounting holes against the posts. Center distances are 34.29 × 20.32 mm. Install the optional CR1220 before mounting. Allow up to 5.2 mm below the board and 10.2 mm above a 1.6 mm PCB.
2. Place the board antenna up with the USB-C connector facing the slot. Use four M2 × 6 mm pan-head thread-forming screws for plastic. The posts have 1.70 mm pilots. Check the fastener supplier's pilot recommendation and tighten gently by hand. Keep screw heads clear of components.
3. Test the cable before closing. The 16 × 10.6 mm opening allows the plug housing to enter the shell about 9 mm. The CAD test used a 14 × 9 mm housing. Bulky or angled plugs may need a wider opening.
4. Align the short curved lip with the USB slot and press around the rim until the five tabs engage. The three holes above the LEDs are viewing ports. To open, unplug and use a plastic pick in the small recess opposite the USB slot.
5. Check the receiver and satellite fix outdoors with the emblem facing up. The case is unsealed. Keep it dry.

## Design files

**Assembly.step** contains the closed shells as separate solids. **enclosure.py** regenerates STEP, STL and 3MF with FreeCAD 0.21 Python and the Part and MeshPart modules. Adjust pilot, bite or port in millimeters. The radial snap interference is 0.20 mm. Change it in 0.05 mm increments if needed. Regeneration overwrites the CAD and print files.

Dimensions follow the [Adafruit USB-C Eagle board](https://github.com/adafruit/Adafruit-Ultimate-GPS/blob/master/Adafruit%20Ultimate%20GPS%20USB-C.brd). The PCB outline is 39.624 × 25.4 mm. The product's overall dimensions include protruding hardware. The CAD clearance tests use simplified envelopes. No physical fit, retention, signal or print test has been performed.
