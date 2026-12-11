# Aircraft liveries

The hangar opens each aircraft with its reference-based paint scheme. **Livery** cycles through the available schemes and the original model finish. The generated schemes also appear in flight. Named bombers retain their nose-art decals and use olive drab or bare metal according to their roster entry.

| Aircraft | Paint reference |
|---|---|
| Fw 190 A-8 | Grey-green RLM 74 and grey-violet RLM 75 splinter over light RLM 76. [RAF Museum aircraft history](https://www.rafmuseum.org.uk/documents/press_releases/cosford/Focke-Wulf%20Fw%20190.pdf#page=1) · [Reference aircraft paint](https://airmuseums.co.uk/hangar/focke-wulf-fw-190) |
| Bf 109 G-6 | Grey-green and grey-violet with a mottled transition to light blue-grey. [Surviving G-6 at the Australian War Memorial](https://collection.awm.gov.au/C111579) · [Smithsonian G-6/R3](https://airandspace.si.edu/collection-objects/messerschmitt-bf-109-g-6r3/nasm_A19600327000) |
| Fw 190 D-9 | Representative late-war RLM 81/82 splinter in brown-olive and green. [Smithsonian D-9](https://www.si.edu/object/nasm_A19600319000) |
| Me 262 A-1a | Soft-edged late-war green camouflage. [Smithsonian Schwalbe](https://airandspace.si.edu/collection-objects/messerschmitt-me-262-a-1a-schwalbe-swallow/nasm_A19600328000) |
| Me 163 B-1a | Late-war angular dark and olive greens. [Smithsonian Komet](https://airandspace.si.edu/collection-objects/messerschmitt-me-163b-1a-komet/nasm_A19530072000) |
| Me 410 A-1/U2 | Grey-green and grey-violet day-fighter splinter. [RAF Museum Hornisse](https://www.rafmuseum.org.uk/research/collections/messerschmitt-me-410a-1-u2/) |
| Spitfire Mk IX | RAF Day Fighter Scheme in Dark Green and Ocean Grey over Medium Sea Grey. [MH779 paint guide](https://www.eduard.com/out/media/R0008.pdf#page=17) |
| P-38J | European-theater Olive Drab over Neutral Gray. [P-38J paint guide](https://www.eduard.com/out/media/1170.pdf#page=9) |
| P-47D | *Hairless Joe*, *Anamosa II* and *Eileen*. [References, UVs, and prompts](../fighters/p47d-liveries/README.md) |
| P-51D | Natural aluminum with the 4th Fighter Group’s red nose. [Debden profiles](https://info.eduard.com/en/08-2019-1) |
| B-17G | Faded Olive Drab and Neutral Gray as on *Nine-O-Nine*. [Wartime color photographs](https://inchhighguy.wordpress.com/2023/08/16/boeing-b-17-flying-fortresses-of-the-91st-bomb-group-color-photographs-part-ii/) |
| B-24J | Olive Drab and Neutral Gray as on *War Goddess*. [93rd Bomb Group photograph](https://www.b24.net/Newsletters/consoldatedB-24J.pdf#page=8) · [Paint guide](https://www.largescaleplanes.com/reviews/review.php?rid=2170) |

The built-in image generator created the diffuse paint fields. The shader projects them onto the model and blends them with the original surface textures. The sources guided the palettes and camouflage styles. Patch placement, wear and small markings vary from the reference aircraft. The P-47D uses a model-specific atlas with decals placed in UV space.

## Generation prompts

Both sheets used this common opening.

> Create a rectangular 3 columns by 2 rows grid of six equally sized square sample tiles, edge-to-edge flush, six distinct WWII aircraft historical paint swatches for 3D game textures. Grid layout matters, each tile fills exactly its entire cell, no border, margin, gutters, lettering, panels, rivets, seams, insignia, or illustration. Flat orthographic view, diffuse albedo no shading or depth. Each cell shows only quiet paint and micrograin and fills one third of width and one half of height. Colors and patterns in reading order.

**Luftwaffe sheet**

> Top-left Fw 190 A-8 RLM 74 dark grey-green and 75 grey-violet muted angular day fighter splinter. Top-center Bf 109 G-6 RLM 74 charcoal grey-green and 75 medium grey-violet with diffused mottling. Top-right Fw 190 D-9 olive-brown RLM 81 and medium green RLM 82 angular splinter. Bottom-left Me 262 A-1a late-war RLM 81 olive-green and RLM 82 medium-green broad soft edged mottling. Bottom-center Me 163 B-1a deep grey-green and olive green angular late-war splinter. Bottom-right Me 410 A-1/U2 muted RLM 74 gray-green and RLM 75 gray-violet broad splinter.

**Allied sheet**

> Top-left RAF Spitfire Mk IX 1944 soft-edge British Dark Green and Ocean Grey dark contrasting sweeping disruptive camouflage. Top-center P-38J Lightning 1944 upper USAAF Dark Olive Drab 41 gray-green and olive-brown plain with slight tonality. Top-right P-51D Mustang 4th Fighter Group bare natural Alclad brushed gray silver, neutral monochrome, no specular stripes. Bottom-left B-17G Nine-O-Nine warm matte faded Olive Drab 41 with fine paint grain. Bottom-center B-24J War Goddess slightly darker gray-olive drab with subtle green oxidation. Bottom-right spare neutral unpainted gray aluminum reference with very subtle metal grain.

Each sheet was split into 512 × 512 tiles, cropped by four pixels per edge and resized to 512 × 512 for WebGL mipmapping. The bottom-right Allied sample was unused. `python3 build.py` embeds the JPEGs in the offline game.
