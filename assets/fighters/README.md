# Fighter airframes and cockpits

The game imports FlightGear art and includes the original contributor notes and license in each source archive. The conversion bakes the instrument and control placements into the cockpit, keeps the original exterior paint, scales the models to their documented dimensions, and sets up the opening canopies and piston fighters' spinning propellers.

- **Fw 190 A‑8** uses the FlightGear A‑8 airframe, instrument panel and sliding canopy. The art comes directly from the simulator's AC3D sources. [FlightGear aircraft](https://wiki.flightgear.org/Fw190) · [Pinned source](https://github.com/FGMEMBERS/fw190/tree/49575361d5700466329e73d083867da5983451cd)
- **Bf 109 G‑6** adapts FlightGear's G‑14 airframe and cockpit to represent a late G‑6 with an Erla canopy that hinges to the right. Some panel, equipment, and airframe details are inherited from the G‑14. The three propeller blades come from the printable G‑6 by Lemsko, trimmed and scaled to the simulator spinner. [FlightGear aircraft](https://wiki.flightgear.org/Messerschmitt_Bf_109) · [Pinned source](https://github.com/FGMEMBERS/bf109/tree/11bc9d86a24bf8295651414ab545976617761aa3) · [Lemsko STL](https://pinshape.com/items/105152-stamp-cookie-stamp) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Spitfire Mk IX** uses the FlightGear Mk IX fuselage, standard elliptical wingtips, cockpit, sliding canopy and hinged side door. The propeller blades come from Alex Ng1's scale STL. The converter joins the five printable segments, fits four blades to the simulator spinner and adds the yellow tip paint. [FlightGear aircraft](https://wiki.flightgear.org/Supermarine_Spitfire_Mk_IX) · [Pinned source](https://github.com/FGMEMBERS/spitfireIX/tree/ba26ee557514b34f46c549e790fb6b6f74431c76) · [Alex Ng1 STL](https://pinshape.com/items/35470) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Me 262 A‑1a** uses Emmanuel Baranger's FlightGear airframe and cockpit with Laurent Hayvel's livery. The source credits Michael Koehne for flight dynamics. The import retains the airframe paint, cockpit lining, instrument panel, controls, seat, and hinged canopy. It uses a static gear-up configuration and the A‑1a's published span and length. The original models, textures, placement XML, contributor notes, and GPL license are in `me262-art.zip`. [FlightGear aircraft](https://wiki.flightgear.org/Messerschmitt_Me_262) · [FGAddon package](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/ME-262.zip) · [Me 262 A-1 aircraft handbook](https://www.andrekorporaal.nu/wp-content/uploads/2019/11/Me-262-A-1-Handbuch-Teil-0.pdf#page=7)

- **Fw 190 D‑9** adapts the A‑8 FlightGear donor with the elongated and tapered Jumo cowling, visible exhaust stacks, relocated propeller, and rear fuselage plug. Its panel and paint are inherited from the A‑8 source. [Smithsonian Dora](https://www.si.edu/object/nasm_A19600319000)
- **Me 163 B** uses Detlef Faber’s GPL FlightGear shell and texture. The game adds a simplified seat, cockpit panel, controls and instrument bezels. [FGAddon Komet](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/me163.zip) · [Smithsonian Komet](https://airandspace.si.edu/collection-objects/messerschmitt-me-163b-1a-komet/nasm_A19530072000)
- **Me 410 A‑1/U2** is an original procedural model with two nacelles, an instrumented two-seat cockpit, side barbettes and generated surface textures and normal maps. [RAF Museum survivor](https://www.rafmuseum.org.uk/research/collections/messerschmitt-me-410a-1-u2/) · [Factory aircraft handbook](https://stephentaylorhistorian.files.wordpress.com/2020/04/me-410a-1.pdf#page=6)
- **P‑47D** uses Syd Adams’s FlightGear P‑47D‑30 model with its textured airframe, instruments and working propeller and canopy animations. [FGAddon source package](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/P47.zip) [Generated livery maps and references](p47d-liveries/README.md)
- **P‑38J** adapts Emmanuel Baranger’s FlightGear P‑38, using its twin-boom airframe, chin intercoolers, cockpit, textured markings, and counter-rotating assemblies. [FGAddon source package](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/Lockheed-P38.zip)

## Regenerate the assets

From the repository root, with Python and Pillow installed:

```sh
unzip assets/fighters/fw190-art.zip -d /tmp/gunner-fw190-art
unzip assets/fighters/bf109-art.zip -d /tmp/gunner-bf109-art
unzip assets/fighters/spitfire-art.zip -d /tmp/gunner-spitfire-art
unzip assets/fighters/me262-art.zip -d /tmp/gunner-me262-art
python3 tools/convert_fighter.py fw190 /tmp/gunner-fw190-art assets/fighters/fw190.glb
python3 tools/convert_fighter.py bf109 /tmp/gunner-bf109-art assets/fighters/bf109.glb \
  --stl assets/fighters/bf109g_assembled.STL
python3 tools/convert_fighter.py spitfire /tmp/gunner-spitfire-art assets/fighters/spitfire.glb \
  --stl assets/fighters/spitfire-stl/*.stl
python3 tools/convert_fighter.py me262 /tmp/gunner-me262-art assets/fighters/me262.glb
python3 tools/convert_fighter.py fw190d9 /tmp/gunner-fw190-art assets/fighters/fw190d9.glb
for key in me163 p47d p38j; do
  unzip "assets/fighters/${key}-art.zip" -d "/tmp/gunner-${key}-art"
  python3 tools/convert_additional_fighters.py "$key" "assets/fighters/${key}.glb" \
    --source "/tmp/gunner-${key}-art"
done
python3 tools/convert_additional_fighters.py me410 assets/fighters/me410.glb
python3 build.py
```

The game build reads the checked-in GLBs and uses the Python standard library. All aircraft art is embedded in the generated HTML.
