# B‑17G and B‑24J flight decks

The bomber cockpit equipment, B‑17 window framing, and three-bladed propeller meshes come from Emmanuel Baranger's FlightGear B‑17 and B‑24 Liberator packages. Their source archives include the original contributor notes and GNU GPL version 2 license. The conversion retains the authored dial faces, lenses, yokes, seats, and controls. It fits the flight decks and rotating propellers to the supplied v7 bomber bodies. The B‑24J retains its nose turret, and the B‑17G retains the game's turret mounts, interior stations, and collision geometry. The FlightGear Liberator cockpit is a visual approximation of the B‑24J installation. [FlightGear aircraft mirror](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/) · [B‑24J cockpit photograph, National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Upcoming/Photos.aspx?igphoto=2000554354) · [B‑17G training manual](https://curioandrelic.com/fieldmanuals/misc-us-aircraft/b-17-pilot-training-manual-for-the-flying-fortress-b17.pdf#page=40)

The B‑24J exterior rebuild follows the supplied airframe's measured sections. The new windshield, recessed waist windows, A‑6-style nose and tail housings, Martin-style dorsal turret, and Sperry-style ball turret carry ten visible guns. Production aircraft carried several combinations of turrets, so the model represents a typical configuration. The exterior includes national markings, cowl fasteners, exhausts, and aerials. The cockpit adds a three-row engine control quadrant, pedals, lap belts, side consoles, and overhead switches. The skins and added cockpit equipment use authored UVs with procedural albedo and tangent-space normal textures. [B‑24 production variants](https://www.warbirdsresourcegroup.org/URG/b24liberator_USAAF_variants.html) · [Mighty Eighth Museum restoration](https://www.mightyeighth.org/b-24-liberator/)

The hangar puts the camera between the two pilot seats. Drag or swipe to look around, including aft, and use the mouse wheel to zoom. The B‑24J uses the same windshield and window frames inside and out. The fuselage skin remains visible from the cockpit, and the rear liner joins the cockpit to a modeled bulkhead and recessed crew passage. [B‑17G crew arrangement](https://npgallery.nps.gov/GetAsset/9a653f1e-3955-4a62-8a33-57bb87e400cf/#page=21) · [B‑24J crew compartments](https://electraforge.com/brooke/flightsims/b24_flights/b24_2005.html)

The B‑24J panel places the flight instruments on the pilot's side, the C‑1 autopilot and landing-gear indicators around the center, and paired engine gauges ahead of the copilot. The 20 dials have procedurally drawn faces, modeled bezels and glass covers. The cockpit displays an illustrative cruise reading for inspection. The layout and gauge artwork approximate the period equipment. [Annotated wartime cockpit photograph](https://461st.org/Liberaider/PDFs/June%202003.pdf#page=6) · [AAF pilot training manual](https://digitalcollections.museumofflight.org/nodes/view/2825) · [B‑24J cruise chart](https://media.edaddeplata.org/img/JMC_VIN/JMC_C17_01065_001_001.pdf#page=142)

The B‑17G panel models the pilot's flight and navigation instruments, paired engine instruments, and the copilot's starter and fire-extinguisher controls. The 32 dials have individually drawn faces, modeled bezels, and glass covers. Feathering switches and warning lamps sit beneath the flight gauges. The needles show a representative cruise setting for hangar inspection. Panel details varied among aircraft. [AAF B‑17 pilot training manual, instrument panel plate](https://mphildreth.com/wp-content/uploads/2024/01/B-17-Pilot-Training-Manual.pdf#page=40)

## Regenerate the assets

From the repository root, with Python, Pillow and the DejaVu Sans fonts installed:

```sh
unzip assets/bombers/b17g-source.zip -d /tmp/gunner-b17g-art
unzip assets/bombers/b24j-source.zip -d /tmp/gunner-b24j-art
python3 tools/convert_bomber_cockpit.py b17g /tmp/gunner-b17g-art assets/bombers/b17g-cockpit.glb
python3 tools/convert_bomber_cockpit.py b24j /tmp/gunner-b24j-art assets/bombers/b24j-cockpit.glb
python3 tools/convert_liberator.py B17G_Asset_Pack_v7.zip assets/bombers/b24j-exterior.glb
python3 build.py
```

The exterior converter audits triangle area, duplicate faces, winding, and welded edge incidence across material seams. Painted markings are open surface layers and the cockpit liner and glazing use intentionally open parts.
