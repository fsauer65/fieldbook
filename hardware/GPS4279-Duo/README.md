# Fieldbook Duo · GPS and USB storage

![Press the center tab, slide the cover outward and lift out the drive](DuoPushInstructions.png)

This side-by-side enclosure fits the [Adafruit Ultimate GPS USB-C #4279](https://www.adafruit.com/product/4279) and has a separate sliding cover for a stored USB drive. **Print the base, GPS lid and USB slider as a matched set.** The center latch uses features on all three parts. Keep the [previous side-catch parts](https://github.com/fsauer65/fieldbook/tree/49c624c/hardware/GPS4279-Duo) together. The [round GPS case](../GPS4279/) is a separate design.

## Receiver and USB-C access

Use **plate 1** of the [project for your filament](#print). The four Phillips screws hold the receiver in place. The four tall posts take the lid screws. The first view shows the receiver and optional AirTag with the GPS lid removed. The overhead view shows the left battery cover closed and the right cover slid toward the center.

| AirTag installed | Empty cradle and acoustic grille | Assembled with USB-C |
|:---:|:---:|:---:|
| [![Duo with the GPS board and AirTag installed](DuoPushReceiver.png)](DuoPushReceiver.png) | [![Duo with the AirTag grille and two spare GPS battery pockets under the USB drive](DuoPushBase.png)](DuoPushBase.png) | [![Straight USB-C plug in the Duo case](DuoPushCable.png)](DuoPushCable.png) |

Select a render for the full-size view. The cable has a 14 × 9 mm housing. The board texture uses [Adafruit’s photo of the USB-C #4279](https://www.adafruit.com/product/4279). The components, fasteners and cable are illustrative. Check the fit with your own hardware.

## How to get your optional AirTag started

If your Duo arrived with an AirTag (2nd generation) installed, you can activate it with the case closed. Leave the plastic strip in place until you’re ready to pair the AirTag with your Apple Account.

1. **Get your iPhone or iPad ready.** Unlock it, turn on Bluetooth and connect to Wi-Fi or cellular data. You’ll need iOS or iPadOS 26.2.1 or later.
2. **Pull the strip.** Look for the plastic tab on the back of the Duo, opposite the USB storage compartment. Hold the case steady and pull the tab straight out in one smooth motion. You should hear a chime. If the strip catches, stop and check for a snag before pulling again.
3. **Pair the AirTag.** Hold the Duo next to your device and tap **Connect** when the prompt appears. Choose **Custom Name**, enter a name like **Fieldbook Duo**, then follow the prompts to link it to your Apple Account. Tap **Done**.
4. **Try it out.** Open **Find My → Items**, select your Duo and tap **Play Sound**. Listen for the chime through the grille underneath the case.

If the setup prompt doesn’t appear, open **Find My → Items → + → AirTag**. For more help, see [Apple’s setup and troubleshooting guide](https://support.apple.com/en-us/101602).

[![The strip exits through this narrow slot below the GPS lid, shown after removal](DuoPullTab.png)](DuoPullTab.png)

## Optional AirTag

The updated base includes a cradle for a 31.9 × 8 mm AirTag. If you already have the center-release Duo, reuse the GPS lid and USB slider. Print the new base and both battery covers together. Keep the same PCB mounts, lid, slider and screws. The tracker is optional and is excluded from the printable files.

Two curved pads on opposite walls limit side-to-side movement. Each follows a 16.0 mm radius across a 4 mm width, leaving 0.05 mm nominal clearance per side for the 31.9 mm AirTag. The upper and lower edges taper at 45°. The flexible clip sits 0.15 mm closer to the fixed lip to reduce movement along the length of the case. Check the fit before replacing the lid. If the tag binds, inspect the pads for stray filament and avoid forcing the tag.

1. Remove the GPS lid and slide the USB cover open. Hold the AirTag white side up, with the metal battery cover facing the floor.
2. Tilt the right edge under the fixed lip nearest the carry loop. Ease the left clip toward the GPS board and lower the AirTag onto the ring. Release the clip and check that both lips capture the rim.
3. To remove it, ease the clip toward the board, lift the left edge and slide the AirTag out from under the fixed lip. Avoid levering against the PCB.

### Install an AirTag for the buyer to activate

The Duo has an 18 × 1.6 mm slot in the back wall opposite the USB storage compartment. The lowered section of the cradle lines up with the slot. Only the base changes for this feature.

Before clipping in the AirTag, unwrap the loose film while leaving the battery tab seated. Point the tab toward the lowered section and feed the free end through the slot from inside. Leave enough slack to seat the AirTag without tugging on the tab. Check that the strip lies flat and leaves a grip outside before closing the lid.

For a Duo sold with an unactivated AirTag, leave the tab seated and the AirTag unpaired. If the strip doesn’t fit, supply the unopened AirTag separately. Include the [buyer’s setup instructions](#how-to-get-your-optional-airtag-started).

The CAD clearance check uses a 16 × 0.3 mm test strip. Actual wrapper fit and bridge quality need a physical test.

The cradle supports the outer shoulder and leaves the center open underneath. The design uses [Apple’s AirTag drawing](https://developer.apple.com/download/files/accessories/dimensional-drawings/airtag.pdf). CAD checks cover the seated fit and a sampled insertion path with an approximate clip deflection. Physical retention, sound, Find My range and GPS reception still need testing.

### Acoustic grille

[![Underside of the Duo showing the acoustic grille below the AirTag](DuoGrille.png)](DuoGrille.png)

The 19 holes under the AirTag give sound a path through the base. Each hole is 2.6 mm across with a small chamfer on the build plate side. Print the base flat as before. Check that all holes are open after printing.

Test **Play Sound** with the lid fitted and the grille clear. A flat surface can muffle the tone. The holes also let dust and moisture into the cradle.

## Center release

| Closed | Latch detail | Partly open |
|:---:|:---:|:---:|
| [![Duo with both covers installed](DuoPushClosed.png)](DuoPushClosed.png) | [![Three grooves on the center button and both shoulders engaged](DuoPushLatch.png)](DuoPushLatch.png) | [![Slider pulled clear of the two ledges on the GPS cover](DuoPushOpen.png)](DuoPushOpen.png) |

**To close**, slide the cover toward the GPS lid until both shoulders snap into place. The 45° ramps are designed to depress the spring automatically. Check that the center tab has sprung back up and that a gentle pull on the outer grips leaves the cover locked.

**To open**, press the three short grooves at the center seam straight down about 1.5 mm. Hold the button down while pulling the slider toward you for the first 6 mm. Release the button and pull the slider off. If the button binds, ease the slider toward the GPS lid to unload the shoulders. Avoid prying the spring.

The GPS lid has two ledges that capture the square shoulders. A stop on the base limits downward travel. The 11.2 mm wide spring is 2.2 mm thick along the beam and tapers to 1.8 mm at the pad before the grip grooves. The slider spans 86.40 mm across the tracks with 0.10 mm nominal clearance per side and 0.11 mm horizontal clearance at each 45° rail face. CAD checks cover engagement and release with the drive installed. The push-release design has been printed successfully in PCTG. Check the latch fit again with PETG HF. Release force and long-term spring life have not been measured.

## Spare GPS batteries

[![Left battery cover closed and right cover open with a CR1220 in the pocket](DuoBatteryPocket.png)](DuoBatteryPocket.png)

Each shelf holds one [CR1220](https://energy.panasonic.com/na/business/products/lithium/coin-cr-standard/models/CR1220). The sliding covers separate the cells from the USB drive. Each has two spring arms with hooks that engage stops in the rails. The covers are designed to stay captive after installation.

**Print and assemble**

1. Print the base and two identical covers separately on the same plate, with supports off. Both 3MF projects include the pair. If printing from STL, use two copies of [BatteryCover.stl](BatteryCover.stl), grooves up. The earlier base with exposed tabs cannot accept these covers.
2. Remove any strings from the rails and check that both spring slots on each cover are clear. Leave the small hooks intact.
3. Place one cover in the center recess with its grooves up and nearest the center. Feed the forked end outward into the shelf rails. Push evenly until the hooks pass the stops and the cover slides into its closed position. Rotate the second cover 180° and repeat on the other side.
4. Test each empty cover. Pull it toward the center until it stops, then slide it back outward until the catch engages. If it binds or pulls free, check the print before adding batteries.

**Change a battery**

Remove the USB slider and drive. Use the grooves to slide the small cover 17.6 mm toward the center. Lift the cell at the outer notch with a fingernail. Seat the replacement flat, slide the cover outward and confirm it stays closed. Close both covers before replacing the drive.

The 1.6 mm covers sit 0.4 mm below the drive support surface in CAD. The rails and stops have been checked in CAD and sliced without supports. Physical retention and spring life still need testing. These covers are not child-resistant. [Keep coin cells and the loaded case away from children](https://www.cpsc.gov/Safety-Education/Safety-Education-Centers/Button-Cell-Coin-Battery-Information-Center).

## Check the fit

- The rounded body is 98 × 68 × 21.6 mm. Including the 10 mm carry eye the length is about 114.1 mm.
- The storage bay measures 86.6 × 24.5 mm with 2 mm corner radii and 9.8 mm of vertical clearance above the shelves. The design was checked against an 83 × 21 × 9 mm rectangular envelope, based on [published YSUYVP-1TSN dimensions](https://item.rakuten.co.jp/vaps/6974095176480/). Measure the capped drive including its widest and thickest features. Allow for print tolerances and remove loose key rings before storing it.
- The USB-C socket sits about 2.5 mm inside the 18 × 10.6 mm opening. Use the revised base and lid together. The two left lid screws and LED holes have moved. A straight plug with a 14 × 9 mm housing was modeled. Test the plug before fitting the lid. Keep the drive disconnected while stored.
- The PCB uses the [Adafruit USB-C layout](https://github.com/adafruit/Adafruit-Ultimate-GPS/blob/master/Adafruit%20Ultimate%20GPS%20USB-C.brd) with four holes on a 34.29 × 20.32 mm pattern.

## LED tunnels

![Underside of the lid showing three cylindrical LED tunnels and four divider tips](LEDTunnels.png)

Each opening stays 3.1 mm in diameter through the lid and down to the round rim, 1.8 mm above the PCB. Four tapered fins extend between and beside the LEDs to reduce light bleed. Their tips stop 0.6 mm above the PCB to clear the surrounding components.

Print the lid face down without supports. Before tightening the screws, check that the lid rests on the posts without pressing on any components.

## Hardware

Use the matching screw-on base and lid together. The earlier snap-fit parts are incompatible. Each case takes **eight M2 × 6 mm Phillips pan-head thread-forming screws for plastic** (6 mm measured under the head). Four secure the PCB and four secure the lid. Check the head size against the tested CAD envelope of 4.2 mm diameter × 1.8 mm high.

The lid has 4.8 mm diameter recesses 2.0 mm deep and 2.4 mm through holes. Each screw reaches 3.6 mm into a 5.0 mm deep pilot. Both sets of posts use 1.70 mm pilots. Verify the screw supplier’s pilot recommendation before assembly. Stop if a post starts to split or the screw binds.

## Print

Choose the project for your spool. Each contains the same two plates for the X1 Carbon with a 0.4 mm nozzle and 0.20 mm layers. The individual case file uses Bambu PETG HF.

[Bambu PETG HF](../Fieldbook-Cases-Bambu-PETG-HF.3mf) · [QIDI PETG-GF](../Fieldbook-Cases-QIDI-PETG-GF.3mf) · [3D-Fuel Pro PCTG](../Fieldbook-Cases-3D-Fuel-Pro-PCTG.3mf)

Open the file **as a project** in Bambu Studio. Select **Plate 1 · Duo**, check your physical plate and spool, then slice and check Preview before choosing **Print plate**. All objects use filament 1. The saved High Temp Plate setting uses a 70°C bed.

| Filament | Nozzle, first / later layers | Max flow | Bridge speed |
|---|---:|---:|---:|
| Bambu PETG HF | 230 / 245°C | 21 mm³/s | 25 mm/s |
| QIDI PETG-GF, Macchiato Brown | 255 / 255°C | 9 mm³/s | 12.5 mm/s |
| 3D-Fuel Pro PCTG, Desert Tan | 260 / 260°C | 12 mm³/s | 12.5 mm/s |

The QIDI profile is a starting point for testing. Use a hardened nozzle and check flow and fit before printing a batch. Both the QIDI and 3D-Fuel projects use 5,000 mm/s² default acceleration and 30 mm/s outer walls on the base.

The balanced PETG HF profile prints outer walls first with no brim. First-layer acceleration is 250 mm/s². After the first layer, default acceleration is 10,000 mm/s² and outer wall acceleration is 2,500 mm/s². The base uses 60 mm/s outer walls, 150 mm/s inner walls and 100 mm/s top surfaces. The slicer limits extrusion to 21 mm³/s with the standard 0.4 mm nozzle.


Under **Objects → Duo - Base → Carry loop and shoulders**, check for six wall loops and 100% rectilinear infill. The ordinary parts use four walls and 10% gyroid infill. Inspect a middle layer of the loop in Preview. The hole should remain open. If you see a solid rectangular block around the loop, your import treated the modifier as printable geometry. Reopen as a Bambu Studio project.

Under **Objects → Duo - Slider → Central spring and root**, verify 100% rectilinear infill. Check that both slots are open and the center spring is solid in Preview. The STL files alone omit the reinforcement settings.

Start with a 0.4 mm nozzle, 0.20 mm layers, four walls, five top layers, three bottom layers, 10% gyroid infill and the matching spool profile. Print the GPS lid and USB slider **lettering side down** and both battery covers **grooves up**. Five 1 mm stencil bridges connect the centers of the D, B and both O letters to the first layer. No supports are intended. Check the V tracks, lid counterbores, finger recess and spring slots in slice preview. Clear any strings and first-layer flare from sliding surfaces.

### Stencil lid

Print the GPS lid **face down without supports**. Four intentional breaks in the ring join the quadrants to the surrounding face. Narrow breaks in the lettering keep the centers attached to the first layer. The engraving is 0.60 mm deep. The USB slider also prints **FIELDBOOK side down**.

![USB slider viewed from the build plate](DuoPushSliderFace.png)

All three projects use 15 mm/s for both first-layer walls and first-layer infill and 0.08 mm elephant foot compensation. Keep the supplied orientations. After slicing, check the first layer in **Preview → Speed**. Inner walls, outer walls, gap infill and bottom surfaces should all show 15 mm/s.

## Assemble and use

1. Orient the case with the USB-C port on the left, carry eye on the right and storage bay toward you. Check the rails for debris.
2. Install the optional CR1220, then mount the receiver antenna up and USB-C facing left. Use four M2 × 6 mm Phillips pan-head screws for plastic in the 1.70 mm pilot holes. Verify the pilot size with your screws and tighten by hand. Check USB-C access.
3. Align the USB-C key with the port and seat the lid flat. Start four more M2 × 6 mm screws in the tall posts and tighten lightly by hand in a diagonal sequence. To open, unplug the cable, remove all four lid screws and lift straight up. When reinstalling, turn each screw backward until it drops into the existing thread before tightening.
4. [Install the two battery covers](#spare-gps-batteries) and test the latch with the drive removed. Start the slider in the tracks with the grooved center button pointing toward the GPS lid and follow the [closing and opening instructions](#center-release). Once both shoulders engage and release reliably, lay the drive flat across the shelves and test again. Lift the drive through the central finger recess after removing the slider.
5. Thread a lanyard or split ring through the eye. Check the screws and drive retention before carrying. The eye has no tested load rating and the case is unsealed.

## Design files

[Fieldbook-Duo.3mf](Fieldbook-Duo.3mf) contains this case on one plate. The STEP assembly, STL meshes and FreeCAD script in this directory match the screw-on design. The [earlier snap-fit files](https://github.com/fsauer65/fieldbook/tree/3fb1d3b/hardware/GPS4279-Duo) are incompatible.

To regenerate the individual project, run `enclosure.py` with FreeCAD Python and the Part and MeshPart modules. Keep the existing 3MF beside the script to preserve its printer profile. The default lettering uses Arial Bold on macOS. Set `FIELDBOOK_FONT` to the font file on other systems and recheck clearances.
