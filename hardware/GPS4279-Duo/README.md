# Fieldbook Duo · GPS and USB storage

![Closed case, drive access and open base](Preview.png)

This side-by-side enclosure fits the [Adafruit Ultimate GPS USB-C #4279](https://www.adafruit.com/product/4279) and has a separate sliding cover for a stored USB drive. The amber block in the preview represents the drive. The model has three printable parts. All are specific to Duo. The [round GPS case](../GPS4279/) is a separate design.

## Check the fit

- The rounded body is 98 × 68 × 21.6 mm. Including the 10 mm carry eye the length is about 114.1 mm.
- The storage bay measures 86.6 × 24.5 mm with 2 mm corner radii and 9.8 mm of vertical clearance above the shelves. The design was checked against an 83 × 21 × 9 mm rectangular envelope, based on [published YSUYVP-1TSN dimensions](https://item.rakuten.co.jp/vaps/6974095176480/). Measure the capped drive including its widest and thickest features. Allow for print tolerances and remove loose key rings before storing it.
- The receiver's USB-C socket sits roughly 25 mm inside the opening. The cable must reach it through the 18 × 10.6 mm slot. A straight plug with a 14 × 9 mm housing was modeled. Test the plug before fitting the lid. Keep the drive disconnected while stored.
- The PCB uses the [Adafruit USB-C layout](https://github.com/adafruit/Adafruit-Ultimate-GPS/blob/master/Adafruit%20Ultimate%20GPS%20USB-C.brd) with four holes on a 34.29 × 20.32 mm pattern. The three open LED ports have internal dividers.

## Print

Open **Fieldbook-Duo.3mf** as a **project** in Bambu Studio to preserve the local print settings. Select your actual printer, plate and spool-specific PCTG preset before slicing. The project uses a Bambu Lab A1 mini 0.4 mm reference profile and one PCTG slot.

Under **Objects → Base → Carry loop and shoulders**, check for six wall loops and 100% rectilinear infill. The ordinary parts use four walls and 30% gyroid infill. Inspect a middle layer of the loop in Preview. The hole should remain open. If you see a solid rectangular block around the loop, your import treated the modifier as printable geometry. Reopen as a Bambu Studio project or use the STLs and recreate the modifier manually.

The modifier covers the full 6.4 mm thickness of the eye and extends into the base wall. STL and STEP files contain only geometry. The reinforcement has no tested load rating.

Start with a 0.4 mm nozzle, 0.20 mm layers, four walls, five top and bottom layers, 30% gyroid infill and opaque PCTG with your spool's profile. Use a compatible smooth plate for the recessed lettering. No supports are intended. Check the V tracks, snap tabs, finger recess and narrow spring slot in slice preview. Clear any strings and first-layer flare from sliding surfaces. Use no brim inside the slot.

## Assemble and use

1. Fit the slider to the empty base first. With the USB-C port at left and carry eye at right, the storage bay faces you. Hold the lettering upright, spring slot on the right. Start the rails at the front and push away from you until the detent engages. Pull toward you using the grip grooves to remove the cover. If it binds, stop and check the rails for debris or excess material.
2. Install the optional CR1220, then mount the receiver antenna up and USB-C facing left. Use four M2 × 6 mm pan-head screws for plastic in the 1.70 mm pilot holes. Verify the pilot size with your screws and tighten by hand. Check USB-C access.
3. Align the lid's short key with the port and the LED holes toward the slider. Press the four clips in. To remove the lid, unplug first and lift at the recess above the loop with a plastic pick.
4. Lay the drive flat across both shelves. Slide the cover closed. To retrieve the drive, slide the cover completely off and lift the drive through the central finger recess. The GPS compartment stays closed. The slider is removable and has no captive stop.
5. Thread a lanyard or split ring through the eye. Check the snaps and drive retention before carrying. The eye has no tested load rating and the case is unsealed.

## CAD and verification

Assembly.step contains three closed-position solids. Run enclosure.py with FreeCAD Python (tested with FreeCAD 0.21 and Part and MeshPart) to regenerate the STEP, STL and 3MF files beside the script. Set FIELDBOOK_FONT to the path of Arial Bold if it is outside the default macOS location. Recheck clearances when changing fonts or dimensions.

The script checks closed solids, mesh edges, simplified component envelopes, vertical drive removal, sampled rail travel and nominal engagement of the spring tip. These checks do not model material stiffness or shrinkage. This prototype has not been physically printed, fitted or load tested.
