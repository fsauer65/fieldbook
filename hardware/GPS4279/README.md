# Fieldbook GPS puck

Round screw-on enclosure for the [Adafruit Ultimate GPS GNSS USB-C #4279](https://www.adafruit.com/product/4279). The body is 64 mm in diameter and 21.6 mm high. Including the attachment eye, the footprint is 80.1 × 64 mm. Check the connector and mounting pattern before printing. The UART breakout #746 and older Micro-B versions have different layouts.

![CAD preview of closed case, base and lid](Screw-on.png)

## Receiver and USB-C access

Use **plate 2** of the [project for your filament](#print-on-a-bambu-lab-printer). The four Phillips screws hold the receiver in place. The four empty posts take the lid screws. The overhead view shows how the board fits against the curved wall.

| Receiver installed | Overhead | Cable connected |
|:---:|:---:|:---:|
| [![Round with the GPS board installed](Round.png)](Round.png) | [![Round with the covers removed](RoundTop.png)](RoundTop.png) | [![Straight USB-C plug in the Round case](RoundCable.png)](RoundCable.png) |

Select a render for the full-size view. The cable has a 14 × 9 mm housing. The board texture uses [Adafruit’s photo of the USB-C #4279](https://www.adafruit.com/product/4279). The components, fasteners and cable are illustrative. Check the fit with your own hardware.

## LED tunnels

![Underside of the lid showing three cylindrical LED tunnels and four divider tips](LEDTunnels.png)

Each opening stays 3.1 mm in diameter through the lid and down to the round rim, 1.8 mm above the PCB. Four tapered fins extend between and beside the LEDs to reduce light bleed. Their tips stop 0.6 mm above the PCB to clear the surrounding components.

Print the lid face down without supports. Before tightening the screws, check that the lid rests on the posts without pressing on any components.

## Hardware

Use the matching screw-on base and lid together. The earlier snap-fit parts are incompatible. Each case takes **eight M2 × 6 mm Phillips pan-head thread-forming screws for plastic** (6 mm measured under the head). Four secure the PCB and four secure the lid. Check the head size against the tested CAD envelope of 4.2 mm diameter × 1.8 mm high.

The lid has 4.8 mm diameter recesses 2.0 mm deep and 2.4 mm through holes. Each screw reaches 3.6 mm into a 5.0 mm deep pilot. Both sets of posts use 1.70 mm pilots. Verify the screw supplier’s pilot recommendation before assembly. Stop if a post starts to split or the screw binds.

## Print on a Bambu Lab printer

Choose the project for your spool. Each contains the same two plates for the X1 Carbon with a 0.4 mm nozzle and 0.20 mm layers. The individual case file uses Bambu PETG HF.

[Bambu PETG HF](../Fieldbook-Cases-Bambu-PETG-HF.3mf) · [QIDI PETG-GF](../Fieldbook-Cases-QIDI-PETG-GF.3mf) · [3D-Fuel Pro PCTG](../Fieldbook-Cases-3D-Fuel-Pro-PCTG.3mf)

Open the file **as a project** in Bambu Studio. Select **Plate 2 · Round GPS**, check your physical plate and spool, then slice and check Preview before choosing **Print plate**. All objects use filament 1. The saved High Temp Plate setting uses a 70°C bed.

| Filament | Nozzle, first / later layers | Max flow | Bridge speed |
|---|---:|---:|---:|
| Bambu PETG HF | 230 / 245°C | 21 mm³/s | 25 mm/s |
| QIDI PETG-GF, Macchiato Brown | 255 / 255°C | 9 mm³/s | 12.5 mm/s |
| 3D-Fuel Pro PCTG, Desert Tan | 260 / 260°C | 12 mm³/s | 12.5 mm/s |

The QIDI profile is a starting point for testing. Use a hardened nozzle and check flow and fit before printing a batch. Both the QIDI and 3D-Fuel projects use 5,000 mm/s² default acceleration and 30 mm/s outer walls on the base.

The balanced PETG HF profile prints outer walls first with no brim. First-layer acceleration is 250 mm/s². After the first layer, default acceleration is 10,000 mm/s² and outer wall acceleration is 2,500 mm/s². The base uses 60 mm/s outer walls, 150 mm/s inner walls and 100 mm/s top surfaces. The slicer limits extrusion to 21 mm³/s with the standard 0.4 mm nozzle.


Under **Objects → Round GPS - Base → Carry loop and shoulders**, check for six wall loops and 100% rectilinear infill. The ordinary parts use four walls and 10% gyroid infill. Inspect a middle layer of the loop in Preview. The hole should remain open. If you see a solid rectangular block around the loop, your import treated the modifier as printable geometry. Reopen as a Bambu Studio project.

The modifier covers the full 6.4 mm thickness of the eye and extends into the base wall. The reinforcement has no tested load rating.

Print the lid face down. The curved FIELDBOOK lettering (5.8 mm capitals on a 21.9 mm radius), curved GPS lettering (4.9 mm capitals), and 28.9 mm wide logo are recessed 0.60 mm (three layers at 0.20 mm). The lid remains 1.60 mm thick beneath the recesses. No inlay, filament change or AMS is needed.

- Start with Bambu PETG HF, a 0.4 mm nozzle, 0.20 mm layers, four walls, five top layers, three bottom layers, and 10% gyroid infill. Supports off. Preview the sliced screw holes and head recesses. A smooth plate gives the emblem a clean surface.
- Avoid metal or carbon filled filament over the GPS antenna. Use an opaque shell material for light isolation.
- This is a CAD-checked prototype. Test the lid on the empty base first. Print tolerances and screw pilot sizes vary by material and printer.

The PCB sits 7.45 mm toward the USB port. The three 3.1 mm viewing holes follow the board toward the port in a row at 4.88 mm pitch. Each nominal LED center is within 0.18 mm of its hole center. Use the matching 64 mm base and lid together.

## Carry loop

The base has a 6.4 mm thick integral tab opposite USB-C with a 10 mm through-hole. Thread a lanyard or split ring through the opening, or use a small accessory clip. If the clip gate is too large, use a split ring between it and the case. The eye prints flat and needs no supports. Keep a continuous perimeter around the opening. The eye is for carrying the GPS only and has no tested load rating.

### Stencil lid

Print the GPS lid **face down without supports**. Four intentional breaks in the ring join the quadrants to the surrounding face. Narrow breaks in the lettering keep the centers attached to the first layer. The engraving is 0.60 mm deep. Check the centers of the P, D, B and both O letters in Preview.

All three projects use 15 mm/s for both first-layer walls and first-layer infill and 0.08 mm elephant foot compensation. Keep the supplied orientations. After slicing, check the first layer in **Preview → Speed**. Inner walls, outer walls, gap infill and bottom surfaces should all show 15 mm/s. The stencil design has been checked in Bambu Studio and still needs a physical test.

## Assembly

1. Check the four 2.5 mm mounting holes against the posts. Center distances are 34.29 × 20.32 mm. Install the optional CR1220 before mounting. Allow up to 5.2 mm below the board and 10.2 mm above a 1.6 mm PCB.
2. Place the board antenna up with the USB-C connector facing the slot. Use four M2 × 6 mm Phillips pan-head thread-forming screws for plastic. The posts have 1.70 mm pilots. Check the fastener supplier's pilot recommendation and tighten gently by hand. Keep screw heads clear of components.
3. Test the cable before closing. The socket sits about 3.6 mm inside the 18 × 10.6 mm opening. Use the matching revised lid so its LED holes line up. The CAD test used a 14 × 9 mm housing. Bulky or angled plugs may need a wider opening.
4. Align the USB-C key with the port and seat the lid flat. Start four more M2 × 6 mm screws in the tall posts and tighten lightly by hand in a diagonal sequence. To open, unplug the cable, remove all four lid screws and lift straight up. When reinstalling, turn each screw backward until it drops into the existing thread before tightening.
5. Check the receiver and satellite fix outdoors with the emblem facing up. The case is unsealed. Keep it dry.

## Design files

[Fieldbook-GPS.3mf](Fieldbook-GPS.3mf) contains this case on one plate. The STEP assembly, STL meshes and FreeCAD script in this directory match the screw-on design. The [earlier snap-fit files](https://github.com/fsauer65/fieldbook/tree/3fb1d3b/hardware/GPS4279) are incompatible.

To regenerate the individual project, run `enclosure.py` with FreeCAD Python and the Part and MeshPart modules. Keep the existing 3MF beside the script to preserve its printer profile. The default lettering uses Arial Bold on macOS. Set `FIELDBOOK_FONT` to the font file on other systems and recheck clearances.
