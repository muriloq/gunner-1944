# Fighter airframes and cockpits

The game imports Detlef Faber's FlightGear art and includes the original contributor notes in each source archive. The FlightGear geometry and textures are distributed under the [GNU GPL version 2](../mustang/GPL-2.txt), as specified by the original aircraft packages. The conversion bakes the instrument and control placements into the cockpit, keeps the original exterior paint, scales the model to the game's wingspan, and sets up the spinning propeller and opening canopy.

- **Fw 190 A‑8** uses the FlightGear A‑8 airframe, instrument panel and sliding canopy. The art comes directly from the simulator's AC3D sources. [FlightGear aircraft](https://wiki.flightgear.org/Fw190) · [Pinned source](https://github.com/FGMEMBERS/fw190/tree/49575361d5700466329e73d083867da5983451cd)
- **Bf 109 G‑6** adapts FlightGear's G‑14 airframe and cockpit to represent a late G‑6 with an Erla canopy that hinges to the right. Some panel, equipment, and airframe details are inherited from the G‑14. The three propeller blades come from the printable G‑6 by Lemsko, trimmed and scaled to the simulator spinner. [FlightGear aircraft](https://wiki.flightgear.org/Messerschmitt_Bf_109) · [Pinned source](https://github.com/FGMEMBERS/bf109/tree/11bc9d86a24bf8295651414ab545976617761aa3) · [Lemsko STL](https://pinshape.com/items/105152-stamp-cookie-stamp) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Spitfire Mk IX** uses the FlightGear Mk IX fuselage, standard elliptical wingtips, cockpit, sliding canopy and hinged side door. The propeller blades come from Alex Ng1's scale STL. The converter joins the five printable segments, fits four blades to the simulator spinner and adds the yellow tip paint. [FlightGear aircraft](https://wiki.flightgear.org/Supermarine_Spitfire_Mk_IX) · [Pinned source](https://github.com/FGMEMBERS/spitfireIX/tree/ba26ee557514b34f46c549e790fb6b6f74431c76) · [Alex Ng1 STL](https://pinshape.com/items/35470) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Regenerate the assets

From the repository root, with Python and Pillow installed:

```sh
unzip assets/fighters/fw190-art.zip -d /tmp/gunner-fw190-art
unzip assets/fighters/bf109-art.zip -d /tmp/gunner-bf109-art
unzip assets/fighters/spitfire-art.zip -d /tmp/gunner-spitfire-art
python3 tools/convert_fighter.py fw190 /tmp/gunner-fw190-art assets/fighters/fw190.glb
python3 tools/convert_fighter.py bf109 /tmp/gunner-bf109-art assets/fighters/bf109.glb \
  --stl assets/fighters/bf109g_assembled.STL
python3 tools/convert_fighter.py spitfire /tmp/gunner-spitfire-art assets/fighters/spitfire.glb \
  --stl assets/fighters/spitfire-stl/*.stl
python3 build.py
```

The game build reads the checked-in GLBs and uses the Python standard library. All aircraft art is embedded in the generated HTML.
