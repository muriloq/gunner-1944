# P‑51D Mustang art

The cockpit, exterior, canopy, propeller, and textures come from the FlightGear P‑51D‑25‑NA by Jim Wilson, Hal V. Engel, and contributors under GPL‑2.0-or-later. The model conversion applies static mounts from the aircraft's XML, converts the textures, removes visible extended landing gear, and exports the model in meters. The hangar slides the canopy aft for inspection. [FlightGear aircraft and license](https://wiki.flightgear.org/P-51D_Mustang) · [Pinned upstream mirror](https://github.com/FGMEMBERS/p51d/tree/cb3bcd6ef41182f6b1bae91395f38d0dadd974e5) · [GPL version 2 text](GPL-2.txt)

The removable wingtip surfaces use `P51D_wingL_tip.STL` from **RC printable P51-D Mustang** by **3DLabPrint**, licensed CC BY 4.0. The conversion trims the printable tip, fits it to the left airfoil, mirrors it for the right wing, and supplies normals and UVs. These wingtip surfaces retain their CC BY 4.0 attribution. [Source listing](https://pinshape.com/items/11057-rc-printable-p51-d-mustang) · [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/)

## Regenerate the asset

From the repository root, with Python and Pillow installed:

```sh
unzip assets/mustang/flightgear-source.zip -d /tmp/gunner-mustang-source
python3 tools/convert_mustang.py /tmp/gunner-mustang-source \
  assets/mustang/P51D_wingL_tip.STL assets/mustang/p51d.glb
python3 build.py
```

The [source archive](flightgear-source.zip) contains the meshes, maps, XML placement files, original contributor notes and license used by the converter. The game build reads the checked-in GLB and works with the Python standard library. The game opens directly from `index.html` and makes no network requests.
