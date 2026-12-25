# Fieldbook GPS puck

Round snap-fit enclosure for the [Adafruit Ultimate GPS GNSS USB-C #4279](https://www.adafruit.com/product/4279). The body is 64 mm in diameter and 21.6 mm high. Including the attachment eye, the footprint is 80.1 × 64 mm. Check the connector and mounting pattern before printing. The UART breakout #746 and older Micro-B versions have different layouts.

![CAD preview of closed case, base and lid](Preview.png)

## Print on a Bambu Lab printer

Open **Fieldbook-GPS.3mf** as a **project** in Bambu Studio to preserve the local print settings. Select your actual printer, plate and spool-specific PCTG preset before slicing. The project uses a Bambu Lab A1 mini 0.4 mm reference profile and one PCTG slot.

Under **Objects → Base → Carry loop and shoulders**, check for six wall loops and 100% rectilinear infill. The ordinary parts use four walls and 30% gyroid infill. Inspect a middle layer of the loop in Preview. The hole should remain open. If you see a solid rectangular block around the loop, your import treated the modifier as printable geometry. Reopen as a Bambu Studio project or use the STLs and recreate the modifier manually.

The modifier covers the full 6.4 mm thickness of the eye and extends into the base wall. STL and STEP files contain only geometry. The reinforcement has no tested load rating.

Print the lid face down. The 38.8 mm Fieldbook lettering and 32.4 mm wide logo are recessed 0.60 mm (three layers at 0.20 mm). The lid remains 1.60 mm thick beneath the recesses. No inlay, filament change or AMS is needed. Three open LED ports have 1.2 mm internal dividers to reduce light bleed.

- Start with opaque PCTG, a 0.4 mm nozzle, 0.20 mm layers, four walls, five top and bottom layers, and 30% gyroid infill. Supports off. Preview the sliced screw holes, snaps and groove. A smooth plate gives the emblem a clean surface.
- Keep the seam away from the snap surfaces. Avoid metal or carbon filled filament over the GPS antenna. Use an opaque shell material for light isolation.
- This is a CAD-checked prototype. Test the lid on the empty base first. Stop if the tabs need excessive force. Print tolerances and screw pilot sizes vary by material and printer.

The PCB sits 3.66 mm toward the USB port. The three 3.1 mm viewing holes form a centered row at 4.88 mm pitch. Each nominal LED center is within 0.18 mm of its hole center. Use the matching 64 mm base and lid together.

## Carry loop

The base has a 6.4 mm thick integral tab opposite USB-C with a 10 mm through-hole. Thread a lanyard or split ring through the opening, or use a small accessory clip. If the clip gate is too large, use a split ring between it and the case. The eye prints flat and needs no supports. Keep a continuous perimeter around the opening. Move the ring aside to access the lid release. The earlier 64 mm lid still fits. The eye is for carrying the GPS only and has no tested load rating.

## Assembly

1. Check the four 2.5 mm mounting holes against the posts. Center distances are 34.29 × 20.32 mm. Install the optional CR1220 before mounting. Allow up to 5.2 mm below the board and 10.2 mm above a 1.6 mm PCB.
2. Place the board antenna up with the USB-C connector facing the slot. Use four M2 × 6 mm pan-head thread-forming screws for plastic. The posts have 1.70 mm pilots. Check the fastener supplier's pilot recommendation and tighten gently by hand. Keep screw heads clear of components.
3. Test the cable before closing. The 16 × 10.6 mm opening allows the plug housing to enter the shell about 9 mm. The CAD test used a 14 × 9 mm housing. Bulky or angled plugs may need a wider opening.
4. Align the short curved lip with the USB slot and press around the rim until the five tabs engage. The three holes above the LEDs are viewing ports. To open, unplug and use a plastic pick in the small recess opposite the USB slot.
5. Check the receiver and satellite fix outdoors with the emblem facing up. The case is unsealed. Keep it dry.

## Design files

**Assembly.step** contains the closed shells as separate solids. **enclosure.py** regenerates STEP, STL and 3MF with FreeCAD 0.21 Python and the Part and MeshPart modules. The lettering uses Arial Bold from macOS. Set FIELDBOOK_FONT to override the font path and recheck letter clearances. Adjust pilot, bite or port in millimeters. The radial snap interference is 0.20 mm. Change it in 0.05 mm increments if needed. Regeneration overwrites the CAD and print files.

Dimensions follow the [Adafruit USB-C Eagle board](https://github.com/adafruit/Adafruit-Ultimate-GPS/blob/master/Adafruit%20Ultimate%20GPS%20USB-C.brd). The PCB outline is 39.624 × 25.4 mm. The product's overall dimensions include protruding hardware. The CAD clearance tests use simplified envelopes. No physical fit, retention, signal or print test has been performed.
