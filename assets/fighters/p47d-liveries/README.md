# P-47D liveries

Choose **P-47D** in the hangar and press **Livery** to cycle through the three historical schemes and the original FlightGear paint. The campaign rotates the liveries among Thunderbolt escorts. All three share Syd Adams's P-47D-30 airframe and UV layout. Earlier bubbletop production blocks are represented by that common mesh.

| Livery | Reference |
|---|---|
| **Hairless Joe**, 42-26641, LM-S | 62nd Fighter Squadron, 56th Fighter Group. Dark Green and Ocean Grey, red cowling trim, a yellow rudder and a small Schilling nose emblem. [Wartime photo](https://www.worldwarphotos.info/gallery/usa/aircrafts-2-3/p-47-thunderbolt/p-47-hairless-joe-62nd-fs-56th-fg/) · [Marking chart](https://cdn.simba-dickie-group.de/downloads/550048009/550048009_P-47D-25RE_Thunderbolt_Basis_Kit.pdf#page=14) |
| **Anamosa II**, 42-26466, UN-B | 63rd Fighter Squadron, 56th Fighter Group. Olive upper paint, a partly bare metal canopy frame, a red cowl ring, a round nose emblem and lower invasion stripes. [Wartime color photograph](https://inchhighguy.wordpress.com/2024/06/19/republic-p-47-thunderbolt-color-photographs-56th-fighter-group-part-iv/) |
| **Eileen**, 42-28878, WZ-S | 84th Fighter Squadron, 78th Fighter Group. Dark green over gray, black-and-white checkered cowl, black rudder, lower stripes and an original reconstruction of the wasp nose art. [Aircraft and paint references](https://imodeler.com/2024/06/invasion-stripes-flight-19-1-48-tamiya-republic-p-47d-28ra-thunderbolt-eileen-d-day-mini-group-build/) · [USAF unit history](https://www.robins.af.mil/Portals/59/documents/History/Lineage%20and%20honors%20of%20the%2078th%20ABW.pdf#page=4) |

The color fields and two emblem approximations were created with the built-in image generator. The UV baker positions the codes, serials, insignia, stripes and checkers on the actual mesh. Fine camouflage boundaries, small artwork details and colors inferred from monochrome photos are approximate. The shipped maps use the FlightGear base, generated paint, and separately drawn markings.

## Rebuild the textures

Install Python, NumPy, Pillow and the DejaVu Sans fonts. Run from the repository root.

```sh
unzip assets/fighters/p47d-art.zip -d /tmp/gunner-p47d-art
python3 tools/paint_p47_liveries.py /tmp/gunner-p47d-art assets/fighters/p47d-liveries
python3 build.py
```

The generator inputs are the `*-generated.jpg` and `*-badge.png` files. The game embeds the baked `*-paint1.jpg`, `*-paint1-starboard.jpg`, and `*-cowl.jpg` maps. The donor reuses fuselage and fin UVs across both sides. A separate starboard map keeps lettering readable and port-only artwork on the correct side. The game displays the squadron code first on both sides, with the national insignia between the squadron code and the aircraft letter.

## Generation prompts

The three albedo prompts shared this opening.

> Generate a square edge-to-edge raster material swatch for the diffuse/albedo texture of a WWII P-47D game model, reference-informed newly created texture. Perfectly front-on flat aircraft aluminum paint surface, zero perspective, zero lighting/shading, no highlights or shadows, no text, no insignia, no lines, no rivets, no objects, no backdrop, no frame. Subtle worn paint with very fine scuffs and mild feathered transitions, plausible in 1944. This is a reusable color field sampled across a UV mesh.

- **Hairless Joe.** Reconstruct the paint appearance for David Schilling's Hairless Joe 42-26641, 62nd Fighter Squadron at Boxted. Broad irregular mid-scale patches of muted British Dark Green and bluish gray Ocean Grey, with green roughly 60 percent, gently feathered airbrushed boundaries. Comparable to his period side photos and MiniArt 48009 painting guide. No clear skin showing; no yellow or red in this field because cowling and rudder markings are composited at their actual mesh positions.
- **Anamosa II.** Reconstruct a restrained dark olive-green upper coat for Russell Westfall's Anamosa II 42-26466 at Boxted, informed by the RAF/IWM color frame of the 63rd Fighter Squadron Thunderbolts preparing for takeoff. Very subdued scattered olive and green-grey spray passes mostly invisible from a distance, with understated mottled texture; early style, no blue camouflage, no red in the base coat.
- **Eileen.** Reconstruct the weathered field-applied olive finish on the upper skin of Frank Oiler's Eileen, 42-28878 WZ-S of the 78th Fighter Group in 1944. Muted green-brown olive drab, soft variation from freshly repainted olive panels and aged tan-olive, with restrained microscopic wear. The lower metal and the black-and-white checkered cowl are to be composited separately, so no checkerboard or stripes in this material.

The **Hairless Joe emblem** prompt was:

> Create a single standalone wartime aircraft nose-art decal on a fully transparent background, for a painted P-47 cowling. A small off-white circular painted disk with a very simple original humorous 1940s American comic caricature of a scruffy bald hill man in rough ochre clothes clutching an old wooden club. Profile, bent knees, bold black outline, a few colors and flat opaque enamel fill, legible very tiny, as a historically inspired reconstruction of Schilling's Hairless Joe emblem. No letters, no signs, no lettering, no additional disks, no shaded 3D, no aircraft.

The **Anamosa II emblem** prompt used the wartime color photo as a reference.

> Create a single tiny 1944-era fighter nose-art decal, isolated on a fully transparent background. Interpret only the small round amber/gold motif on the closest P-47's cowl just behind the red ring in the wartime reference. A round muted ochre disk, an original tiny retro cartoon figure silhouette picked out in dark umber and a lighter ivory, slightly hand-painted outline. Faithful to the broad circular color and period enamel style in the distant photo, invent as little detail as possible. No aircraft, no words, no numbers, no shading, no backdrop.
