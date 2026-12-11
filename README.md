# B-17 Gunner 1944

[Play B-17 Gunner 1944 in your browser](https://muriloq.github.io/gunner-1944/).

Serve the repository root over HTTP to play the web build. For a single file you can open offline, run `python3 build.py --offline` and open `dist/offline/index.html`. When the opening screen is ready, press Space or H, or click to enter the hangar. Run the Python development server to use the casual leaderboard. Drag to rotate aircraft in the hangar and use the mouse wheel to zoom. The arrow keys select aircraft, **C** opens the cockpit, **L** cycles liveries, **N** cycles bomber nose art, and **H** returns to the hangar. The mission starts at 5,150 m with the player's B‑17G leading a B‑24J and a second B‑17G, escorted by a P‑51D and a Spitfire F Mk IX.

Use **Livery** to compare the reference-based paint schemes with the original model finishes. The P‑47D includes three named schemes. [Paint references and generation prompts](assets/liveries/README.md)

**When the sight turns red, press Space, click the main view, or tap the screen to fire. Hold to extend the burst.**

From the hangar, press **Space**, click or tap the aircraft view, or use **Start Combat**. Drag the view to rotate the model. In the AI demo, **Space** or a click on the view returns you to the hangar.

### Rhythm gunnery

In combat, the view automatically focuses on a station that can engage a nearby enemy. The reticle tracks a visible contact before it is within firing range. Timing starts when the crew AI finds a clear line within range. The turret uses the crew AI to track the contact and leads it using both aircraft's motion, gravity, and projectile drag. When several stations can engage the same contact, the current view has priority to reduce switching.

The luminous outer ring contracts from green through yellow to red around the ballistic aim point. A thin line connects the aim point to the aircraft when the lead is visible. The prediction follows the fighter's current turn and climb and uses the projectile's drag and gravity simulation. **TAP NOW** appears in the last 90 ms before the beat in the campaign. The tutorial and demo use a 120 ms cue. A fresh press in that interval queues a burst for the beat. The circles meet in a white flash when the first rounds leave the gun. A tap gives a two-second burst. Holding the trigger extends the burst until release. A missed beat restarts the ring at its distance-based radius. An early press sends one shot wide and locks the trigger for one second. If you keep holding through the penalty, the next red cue starts a burst.

Ending a burst starts a cooldown of 0.40 s plus 0.60 s × the weapon's heat fraction, shared across player-operated posts. Ammunition limits, jams, overheating, and firing-arc locks can interrupt a burst. The demo and other crew positions continue to fire automatically.

During a mission, supporting gunners fire shorter, less accurate bursts and pause longer between them than the demo crews. The player's automatic lead remains available at the active station.

```text
on each fixed simulation step:
    track contacts with the crew AI and choose a station with a clear line
    compute the active turret's lead from the target and muzzle velocities
    while the weapon is ready, contract the outer ring toward the beat
    queue a burst if the trigger is pressed or held in the final 90 ms before the beat in the campaign
    when the beat arrives:
        if a press is queued:
            align the gun to the current lead and start the burst
            mark the overlap when the first rounds are fired
        else restart the contraction
    while firing, observe the gun's locks and continue for at least two seconds
    after two seconds, stop on release and start cooldown
```

The single-window tutorial follows an approaching fighter. It shows an early miss, the one-second penalty, and a timed burst that downs the fighter before the mission starts. Press Space or Enter, click or tap the view, or press a gamepad button to skip. The stage summary also accepts Space or a click to continue. The AI demo uses the same highlighted reticle in its largest view and explains each timing state on screen.

The reticle's triangles slide toward twelve and six as the tracked enemy nears a shot at the B-17 or an ally. Other visible enemies preparing to fire get their own closing triangles in the active view, including enemies lining up on allied bombers and escort fighters. The estimate accounts for aim, distance, closing speed, and gun cooldown. The main view holds a station that has a target in firing range. With no reachable target, it waits at least two seconds after the last station change before automatically prioritizing a reachable threat.

At the waist stations, the gunner can look along the fuselage between the 20° traverse stop and the 58° transfer threshold. The lower stop limits depression to 13° to keep the barrel above the sill. The game checks barrel clearance before each shot. A round that clears the window can still hit the aircraft. The window cutouts run from **Z = +0.05 to +1.25 m on starboard** and **−1.15 to +0.05 m on port**. Both GLBs share the origin used by the asset pack. The cabin datum is **game Z = 3.80 m − GLB Z**, with +Z pointing toward the nose.

The **PT/EN** button changes the language of the hangar, HUD, mission-end screen, and radio captions. The game opens in English and remembers your selection. **VOICE** toggles spoken enemy sightings, kills from the player or the focused demo gunner, and bomb-release calls in both the campaign and the demo. The embedded English recordings pass through a 350–3,200 Hz radio filter with compression and saturation. Enemy contact calls report aircraft type, count, direction and altitude. Bearings alternate between clock positions, degrees relative to the nose, and terms such as port and starboard. Friendly contacts and losses use captions. The browser may require an interaction before playing audio in the automatic demo.

The radar centers on the B‑17 with its nose at the top. The rings show horizontal distance out to 1 km. Each contact's stem rises or falls with its relative altitude. Near formation level, the vertical scale magnifies altitude differences about fourfold. The scale compresses larger differences to fit the display. Diamonds, chevrons, and wing silhouettes distinguish hostiles, friendly fighters, and friendly bombers.

The cameras use a 50° vertical field of view by default, and the aircraft are modeled in meters. In play and in the demo, the focused station fills the largest view while the other five remain visible in smaller panels. Every station has independent zoom up to 3.5× when a visible contact is near its reticle and within 550 m. Zoom transitions take 300 ms. Fighters retain their aircraft paint. The virtual sight identifies the tracked target, and distant friendly bombers have blue silhouettes.

Each station heats up while firing and cools independently, including during transfers. Sustained fire overheats a gun after about 5.3 seconds. It can fire again once the heat falls to 38%, roughly six seconds later. An alert tone and caption report the overheat. Each panel shows its station's heat.

A gun can jam on any firing attempt, with a higher chance as it heats up. To clear a jam in the game, release the trigger at the affected station, transfer to another station, then return. A jam triggers an alert tone and caption and uses no ammunition. The gun continues to cool during the transfer, and the overheat lock still applies if it is hot when you return.

Each shot advances the belt one link into the Browning. Spent cases eject from the active gun, spin, and bounce off the cabin floor. A blocked or jammed gun leaves the belt and cases in place.

Open **History** in the hangar for [wartime gunnery](docs/wartime-gunnery.md), the [turret photo gallery](docs/turret-references.html), and [wartime bomb runs](docs/wartime-bomb-runs.md). The standalone game includes these player-facing references and their images. Links to external archives and videos require internet access. For details on how the game was built, see the rest of this guide and the [project notes on bomb runs](docs/bombing.md).

## B‑17G defensive armament

The B‑17G had three powered turrets and a twin-gun tail position. Each held two .50-caliber Browning machine guns. [B‑17G flight operating instructions](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001+Attcacment+17+B-17G+Flight+Operating+Instructions_Redacted-Rel.pdf&ID=9896865#page=11)

| Station | Location and operation |
|---|---|
| **Bendix chin turret** | Mounted beneath the glazed nose, it was aimed remotely by the bombardier for forward defense. [USAAF armament history](https://www.ibiblio.org/hyperwar/AAF/AAFHS/AAFHS-6.pdf#page=122) |
| **Sperry upper turret** | The flight engineer operated the turret from under a clear dome behind the cockpit, covering the airspace above the aircraft. [National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Air Mobility Command Museum](https://www.amcmuseum.org/at-the-museum/aircraft/b-17g-flying-fortress/) |
| **Sperry ball turret** | Mounted below the fuselage behind the bomb bay. The gunner crouched between the guns inside the ball and rotated with it to cover the airspace below. [B‑17G 44‑83690 interior photos](https://hangarthirteen.org/visiting-the-museum-of-aviation/) |
| **Tail position** | The gunner knelt in a narrow compartment at the rear. Early B‑17Gs used a compact mount known as the *stinger*. The later Cheyenne installation widened the field of fire and added a reflector sight. [390th Memorial Museum](https://www.390th.org/exhibit/tail-turret/) · [B‑17 production variants](https://en.wikipedia.org/wiki/List_of_Boeing_B-17_Flying_Fortress_variants) |

The flexible single-gun stations included two nose cheek guns, two waist guns, and, on some aircraft, an upward-firing gun in the radio room. With all stations fitted, the aircraft carried 13 machine guns. [B‑17G flight operating instructions](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001+Attcacment+17+B-17G+Flight+Operating+Instructions_Redacted-Rel.pdf&ID=9896865#page=11)

### Turrets and ballistics in the game

The waist guns and Cheyenne mount are aimed by hand. The twin tail guns use an N‑8 reflector sight with a ring and a center dot. The sight has a lower guard and a reflector hood above the glass. Traverse of 30° and elevation of 25° in either direction are game approximations. The pair shares heat and jam state. [Period Cheyenne photograph](https://hangarthirteen.org/update-2026-11-4/) · [1944 armament catalog, N‑8 sight](https://legacy.maritime.org/doc/pdf/Index-of-Aeronautical-Equipment-5-Armament-1944.pdf#page=179)

The Bendix chin turret is controlled remotely from the bombardier's position. The ceiling-mounted N‑6 sight shows two rings, and the controller sits on a separate arm to the right. The rounded housing traverses with the Brownings and has covers over the barrel slots. The muzzles are 38.1 cm apart. The game follows the manual's limits of 86° to either side and 46° below to 26° above horizontal. The sight and slot covers use simplified geometry. The pair shares heat and jam state. [Bendix Model D manual](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=7)

The **Sperry A‑1A upper turret** has a glazed dome and a K‑3 sight. The **Sperry A‑2A ball turret** has a **44-inch (1.12 m)** sphere, a round viewport, a K‑4 sight, and footrests. Both traverse 360°. The upper turret elevates from the horizon to 85° above it, and the ball turret depresses from the horizon to 90° below it. The Sperry reticles use a horizontal line and two adjustable bars that frame the target. The range setting changes the space between the bars for a reference wingspan of 10 m. The player still aims manually. [Sperry A‑1A at the National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Sperry ball turret handbook, fig. 36](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45G-1-Handbook-for-Sperry-Lower-Ball-Turrets-A-2-A-2A-A-13.pdf#page=34) · [K‑3 and K‑4 sight handbook](https://hangarthirteen.org/wp-content/uploads/2020/08/11-35A-1-Operation-Service-Instructions-for-K-3-K-4.pdf#page=16)

All six cameras are visible during a mission. Click or tap a panel or use a station shortcut to take over immediately. The AI takes over the previous station and operates all stations in the demo. Each has 600 rounds and its own heat and jam state. Use **Q** or the on-screen switch button to transfer in sequence, with priority given to returning to a jammed station. A sequential transfer takes **2 seconds** between waist stations and **1 second** with a fade between other stations. The plan and profile views highlight the player's station.

Each AI station picks its own target based on range, traverse and elevation limits, line of fire, and how far the gun must turn. It can favor a clear shot at a farther aircraft over a closer one.

Rounds leave the muzzle and inherit the aircraft's velocity, including its vertical motion and the motion of the barrel as the aircraft rotates. Aircraft attitude sets the firing direction. Gravity and quadratic drag, calculated from air density along the path, affect both sides' rounds. Defensive hits beyond **550 m** do progressively less damage and still earn points. The demo opens fire within that distance, close to the 600 yards used in USAAF training. [History of USAAF gunnery training](https://www.ibiblio.org/hyperwar/AAF/AAFHS/AAFHS-31/AAFHS-31-4.html)

### Visual references for the gun stations

The [reference gallery](docs/turret-references.html) includes expandable illustrations and links to the source photographs of the waist Brownings, Bendix, Cheyenne, and the upper and ball Sperry turrets.

#### Wartime aerial gunnery films on YouTube

- **Position Firing (1944)** follows the animated B‑17 waist gunner Trigger Joe. The U.S. National Archives identifies it as Army Air Forces training film TF I‑3366. [Watch on YouTube](https://www.youtube.com/watch?v=mXbCbpPQPVc) · [National Archives catalog](https://catalog.archives.gov/id/5687780)
- **Flexible Aerial Gunnery: Making a Gunner (1943)** follows recruit Sam Brady through the Army Air Forces gunner training program. [Watch on YouTube](https://www.youtube.com/watch?v=Ts5gsZy8JH0)
- **Aerial Gunner: Flexible Gunnery (1942)** is a Wright Field film introducing recruits to the gunnery school and its training equipment. [Watch on YouTube](https://www.youtube.com/watch?v=CBA8pIhWySk)

#### Station references

| Station | Videos and documentation |
|---|---|
| **Waist** | The USAAF training film shows the metal ring sight at **5:16**. The lead demonstration starts at **11:34**. [*Position Firing*, National Archives](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=316s) · [Lead demonstration](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=694s) |
| **Bendix chin** | The modern *Sentimental Journey* tour shows the bombardier's compartment at **16:38**. The period manual includes a cutaway, and the 1944 yearbook shows the turret in flight. [YouTube tour](https://www.youtube.com/watch?v=RjIdlCpm3g0&t=998s) · [Bendix manual cutaway](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=5) · [1944 yearbook photograph](https://www.aviation-history.com/acyb/1944/ACYB1944.pdf#page=32) |
| **Cheyenne tail** | The *Sentimental Journey* tour shows the inoperative station at **30:45**. A period photograph and the sight catalog complement the interior view. [YouTube tour](https://www.youtube.com/watch?v=RjIdlCpm3g0&t=1845s) · [Period photograph](https://hangarthirteen.org/update-2026-11-4/) · [1944 N‑8 sight catalog](https://legacy.maritime.org/doc/pdf/Index-of-Aeronautical-Equipment-5-Armament-1944.pdf#page=179) |
| **Upper Sperry** | The official training film **TF 1‑817** shows the turret on a bench and in a B‑17. A modern walkthrough covers the station and its K‑3 sight. [Australian War Memorial film](https://www.awm.gov.au/collection/F02315) · [YouTube walkthrough](https://www.youtube.com/watch?v=EhgZ8Uc9Udo) |
| **Sperry ball** | The modern demonstration shows operation from inside the ball at **4:48**. Veteran John Day describes the station under a B‑17. [Inside the turret at 4:48](https://www.youtube.com/watch?v=MUUF_LPeTfs&t=288s) · [John Day interview](https://www.youtube.com/watch?v=yF-JDlb4KaQ) |

### Factory drawings, photographs, and scale models

Factory drawings establish dimensions and positions for detailing the v7 interior. Period photographs document fittings, and exploded kit diagrams show how the parts fit together.

Cutaway illustrations omit parts of the skin to show the interior. In the game, frames and stringers follow the internal contour inside the skin, with openings where the aircraft has them.

![Boeing B-17F fuselage cutaway and interior views](boeing-b-17f-cutaway-and-interior-views.webp)

Boeing B-17F cutaway used as a comparison for the interior layout.

| Assembly | Modeling references |
|---|---|
| **Fuselage and interior** | The side cutaway identifies compartments and crew stations. The three-view drawing provides an exterior outline. AirCorps Library indexes Boeing drawings by part number and lists the August 1944 erection and maintenance manual. Full access requires a subscription. [B‑17G side cutaway, NPS](https://npgallery.nps.gov/GetAsset/9a653f1e-3955-4a62-8a33-57bb87e400cf/#page=21) · [Three-view drawing, NTSB, fig. 3](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=pdf&FileName=ERA20MA001_+ADS-B_Study_C-Rel.pdf&ID=11431616#page=28) · [Boeing drawing archive](https://app.aircorpslibrary.com/aircraft/b-17) · [AN 01‑20EG‑2 manual](https://app.aircorpslibrary.com/document/viewer/emb17g0120eg2) |
| **Bendix A‑16** | The period cutaway shows the housing under the floor, the suspended N‑6 sight, and the separate controller. The factory photo shows how the mount fits the nose. Photos of the surviving controller show the grip. [Bendix manual cutaway](https://www.airwar.ru/other/manuals/%5Baviation%5D%20-%20%5Bmanuals%5D%20-%20Bendix%20Chin%20Turret.pdf#page=5) · [Boeing installation photo](https://secure.boeingimages.com/archive/Installation-of-B-17G-Flying-Fortress-Chin-Turret-2F3XC5B7M_Q.html) · [Controller photos](https://hangarthirteen.org/a-visit-to-fred-bieser/) |
| **Sperry A‑1A upper turret** | The museum's original turret shows the dome framing and mounting structure. The manuals document the mechanism under the dome and the K‑3 sight assembly. [Turret at the National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196223/AFmuseum/b-17-upper-machine-gun-turret-type-a-1a/) · [Sperry upper turret drawings](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45C-1-Handbook-for-Sperry-Turrets-Pt-1-Upper-Turret.pdf#page=8) · [K‑3 and K‑4 sight handbook](https://hangarthirteen.org/wp-content/uploads/2020/08/11-35A-1-Operation-Service-Instructions-for-K-3-K-4.pdf#page=15) |
| **Sperry A‑2A ball turret** | The 1944 manual and photos of B‑17G 44‑83690 show the glazing panels, hatch, suspension, seat, and pedals. The A‑2/A‑2A comparison drawings help identify side covers and oxygen fittings. [1944 Sperry handbook](https://hangarthirteen.org/wp-content/uploads/2020/08/11-45G-1-Handbook-for-Sperry-Lower-Ball-Turrets-A-2-A-2A-A-13.pdf#page=6) · [44‑83690 interior photos](https://hangarthirteen.org/visiting-the-museum-of-aviation/) · [A‑2/A‑2A comparison](https://hangarthirteen.org/odds-ends-16/) |
| **Cheyenne** | The 1944 installation photos and period interior photo show the fairing, glazing, and armor. The restored turret shows the seat and gunner's clearance. [Cheyenne modification center photos, 1944](https://www.warbirdinformationexchange.org/phpBB3/viewtopic.php?f=3&t=70794) · [Period interior photograph](https://hangarthirteen.org/update-2026-11-4/) · [Restored turret at the 390th Memorial Museum](https://www.390th.org/exhibit/tail-turret/) |

- **HK Models 1:32 late-production B‑17G, kit 01E030.** The manufacturer's instructions include the Cheyenne tail. The IPMS build photos cover the area from the ball turret ring to the tail. Eduard's instructions help locate fittings in the nose and waist. [HK Models kit and manual](https://www.hk-models.com/hkm/shop/wwii/1-32-scale/b-17g-flying-fortress-late-production-01e030/) · [IPMS build photos](https://reviews.ipmsusa.org/review/b-17g-waist-interior-and-fuselage-assembly) · [Eduard nose interior](https://www.eduard.com/eduard/photo-etched-parts/photo-etched-set/aircraft/1-48/b-17g-nose-interior-1-48-1.html) · [Eduard waist interior](https://www.eduard.com/out/media/32780.pdf)
- **Scratch-built 1:20 Cheyenne and 3D-printed prototypes.** Martin Foster's gallery shows the seat, sight, and fittings before the fairing was installed. Hangar Thirteen documents printed models based on scans of a Sperry ball turret and an upper turret base. [Martin Foster gallery](https://craftsmanshipmuseum.com/artisan/martin-foster-2/martin-foster-photos/) · [Scan-based models](https://hangarthirteen.org/odds-ends-16/)

B‑17G 44‑83690 provides photo references for the A‑2A. Its restoration record identifies the displayed Bendix as a fiberglass replica, so the Boeing factory photo guides the game's nose exterior. Hangar Thirteen's comparison of the aircraft and the kits helps check proportions and detail. [44‑83690 restoration record](https://npgallery.nps.gov/GetAsset/9a653f1e-3955-4a62-8a33-57bb87e400cf/#page=7) · [Kit-to-aircraft comparison](https://hangarthirteen.org/monograms-1-48-b-17g-plastic-vs-reality/)

The model includes nose compartment bracing and mounts, radio-room wiring and panels, Bendix grips and linkages, a Cheyenne saddle seat and footrests, an upper Sperry platform and bins, and the ball turret's suspension, seat, and pedals. These details are sized to fit the v7 geometry.

The upper dome has longitudinal framing around the barrel slots and a roof mounting ring. The Cheyenne has rear and side glazing above the rounded gun shield and two ammunition chutes. The Sperry ball has a riveted ring around the center viewport, and the Bendix has an access panel on its housing. [Surviving Sperry dome](https://www.twinbeech.com/sperryturretforsale.htm) · [Period Cheyenne installation photograph](https://warbirdsresourcegroup.org/pix_for_wix/cheyenne_mods/WRG-000056369.jpg)

The Browning meshes include perforated barrel jackets, recessed muzzles, and receiver fittings such as cover hinges and fasteners. Smaller turret details include fasteners around the Sperry glazing and mounting ring, rivets on the Cheyenne ammunition trays, and hardware on the Bendix sight frame.

### Interior finishes

Bare aluminum on the shell and bulkheads, selective chromate on framing, and bronze-green cockpit fittings follow period photographs and surviving parts. The combination represents a period-appropriate interior with some Douglas-style primer use. Finishes varied by factory and production block. The plywood grain and pyramid-pattern rubber flooring draw on surviving B‑17 floor finishes. [Interior paint and period photographs](https://hangarthirteen.org/interior-paint-colors/) · [Douglas framing finishes](https://hangarthirteen.org/asheville-metal-finishing/) · [Surviving cockpit and floor material](https://hangarthirteen.org/karl-on-b-17-cockpit-colors/)

The game generates repeating color, height-slope, and roughness maps on startup. It wraps seams and flush rivets around the fuselage with cylindrical UVs, projects textures along three axes on other parts, and retains the GLBs' existing UVs for markings and instrument artwork. Wear and panel spacing are approximations. The maps run offline without external downloads.

## Instruments, evasion, and combat

The gunner's HUD uses period-style instruments for approximate indicated airspeed in mph, heading in degrees from map north, vertical speed in thousands of feet per minute, and an artificial horizon showing pitch and bank. Fighters fire in bursts, with blue tracers for escorts and orange tracers for interceptors. Tracers follow the rounds in 3D and disappear behind the airframe and other surfaces. Gunfire is spatialized in stereo and becomes quieter and more muffled at a distance. [B‑17 training manual, instrument panel](https://curioandrelic.com/fieldmanuals/misc-us-aircraft/b-17-pilot-training-manual-for-the-flying-fortress-b17.pdf#page=40)

The game derives indicated airspeed from true airspeed and pitot-static pressure in a standard atmosphere. The gauge also shows the rounded value in mph. The B‑17G gains speed in a descent and loses speed in a climb or turn within the flight model's limits. Both the artificial horizon and the 3D diagram follow aircraft attitude. Pitch trim increases as dynamic pressure falls or the aircraft banks. The flight path and vertical-speed indicator follow the actual rate of climb or descent. The pneumatic indicator takes about six to seven seconds to settle near a new steady rate. [FAA instrument flying handbook](https://www.faa.gov/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/phak/10_phak_ch8.pdf)

The pilot's manual describes gentle turns in normal flight and calls for gradual elevator inputs. The AAF training manual also notes the B‑17's slow response to changes in power and control input in formation. The game uses a gradual response, estimated limits of 12°/s in roll and 4°/s in pitch, and a nominal cruise trim of 1.5°. Formation climb uses the curve measured on B‑17G AAF 43‑37746 in June 1945 at 57,650 lb takeoff weight, normal power, and 138 mph calibrated airspeed. The test recorded 550 ft/min at 15,000 ft and 270 ft/min at 25,000 ft. [AN 01‑20EF‑1 manual, flight characteristics](https://www.militaryhistory.info/wp-content/uploads/2019/11/Pilots-Manual-for-Boeing-B-17-Flying-Fortress.pdf#page=35) · [AAF training manual, formation flying](https://hawesescapes.com/b-17-training-manual/) · [B‑17G AAF 43‑37746 flight test](https://www.wwiiaircraftperformance.org/B-17/B-17.html)

The synthesized Fw 190 and Bf 109 engines have distinct sounds, and the Me 262 has a turbine whine and exhaust noise. Engine and gunfire pitch shift with the relative speed of the fighters and B‑17 along their line of sight. Stereo sound gets quieter and more muffled with distance.

The B‑17 pilot holds course while an attack is still distant. An imminent flank pass prompts a small formation turn. A head-on threat may prompt a heading change of up to 20° and a shallow descent. Both wingmen adjust speed and position through the turn, and the formation resumes course after the pass. Manual 50‑1 describes a small formation heading change against head-on attacks. The shallow descent echoes earlier accounts of descending turns against threats approaching from ahead. The leader's 18° bank and 4.3 m/s descent limits are gameplay choices. These passes occur outside the bomb run. [Manual 50‑1, `82g](https://upload.wikimedia.org/wikipedia/commons/1/15/NDL4009265_Manual_50-1%2C_lead_crew%2C_revised%2C_3_February_1945._Report_No._1-a%286%29%2C_USSBS_Index_Section_6.pdf#page=19) · [Haywood Hansell interview, 1943](https://www.8af.org/brigadier-general-hansell-august-1943.cfm) · [Official USAAF history, vol. II, ch. 8](https://ibiblio.net/hyperwar/AAF/II/AAF-II-8.html)

German groups alternate flank, head-on, tail, and diving passes. Low head-on passes break away downward, and attacks from below the tail climb late in the approach. Diving fighters cross below the formation before departing. Routes, distances, and wave sequences are tuned for the game's three-bomber formation. [3rd Bomb Division report, 11 November 1943](https://wartimearchive.com/document/german-fighter-tactics-against-flying-fortresses-1943) · [Maneuver report transcription](https://www.combatsim.com/printer.php?action=review&id=561&page=1)

The attackers choose among the three bombers based on the approach, exposure, existing damage, and attacks underway. They reassess during regrouping and when a bomber is lost. Escorts split coverage based on urgency and their own position. [U.S. War Department handbook on German forces, fighter operations](https://www.ibiblio.org/hyperwar/Germany/HB/HB-10.html)

Between 5:16 and 5:21, the film shows a metal sight ring that moves with the Browning. The pale circles at 11:34–11:38 illustrate how far ahead of a target to aim. At the waist stations, the camera and RADS follow the line between the rear ring and front post. At the Cheyenne, they follow the axis of the reflector glass. The muzzle remains below that line and is where the rounds originate. The game uses about 35 milliradians per reticle ring radius, following the contemporary U.S. Navy reference. [*Position Firing*, National Archives, 5:16](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=316s) · [Lead demonstration at 11:34](https://www.youtube.com/watch?v=mXbCbpPQPVc&t=694s) · [U.S. Navy aerial gunnery manual](https://www.ibiblio.org/hyperwar/USN/ref/AirGunnery/SIGHTS2.html)

## Scoring

Each nonlethal hit from a gunner or escort earns 25 points. In the campaign, only the player's confirmed kills earn the 100-point kill award. The demo shows the formation's score, including AI kills. Hit and kill awards are multiplied by the wave in which the enemy appeared. Losing a bomber wingman costs 200 points, and losing an escort fighter costs 100. The score can go negative. The HUD updates the total in flight, and the mission report itemizes hits, kills, and losses.

Hit captions and kill credit follow the original shooter, including rounds that land after the player switches stations. The player or focused demo gunner earns an extra **50 points × the target's spawn wave** for each additional fighter destroyed in the same burst or within **1.25 seconds** of their previous kill. The radio reports the final count and the mission summary itemizes the bonus.

At the end of a campaign run, enter a name with your keyboard or use the on-screen keyboard. **Top 10** saves the score and final wave and displays the best result for each name, ordered by score, final wave, and earliest submission. GitHub Pages and the offline edition store scores in the current browser. The Python server shares its leaderboard across players and stores self-reported results in SQLite.

## Campaign stages

Campaign waves can overlap after 20 seconds, and enemy rounds that hit the player's airframe deal five points of hull damage.

The [bombing references](docs/bombing.md) document the crew calls, the loads used by each bomber, and the wartime photos shown during release.

After every tenth wave, the surviving bombers make a flyby and release their bombs. Each release caption identifies the aircraft by its documented wartime or restoration name. The demo returns to the hangar after the last “bombs away” call. [B-17G Shoo Shoo Shoo Baby](https://www.nationalmuseum.af.mil/Upcoming/Photos/igphoto/2000554570/) · [447th Bomb Group roster](https://447bombgroup.org/aircraft/aclist_1.html) · [Nine-O-Nine](https://en.wikipedia.org/wiki/Nine-O-Nine) · [War Goddess](https://www.b24.net/2ndADA-Newsletters/1975-Mar.pdf#page=3) · [Ronnie](https://www.b24.net/2ndADA-Newsletters/2004-Spring.pdf#page=12)

The release camera moves to the painted side of the bomber. Its crew card shows the aircraft name, serial, unit and the matching nose-art photograph, recreation or lettering. The same art is painted onto the 3D model, along with tail markings. [Nose-art gallery and credits](assets/bombers/nose-art/README.md)

The mission begins at 06:00. After the last bomb-release call in each stage, a short time-lapse advances the clock by two hours. The sun moves from east to west with warm horizons at sunrise and sunset. Glare and canopy reflections follow its position, and the sky, clouds and aircraft lighting darken after sunset.

The New Stage window shows the survival bonus and partial repair. Each surviving bomber, including yours, gives **200 points** and **10%** toward the repair rate. Each surviving escort gives **100 points** and **5%** toward the rate. The rate is capped at **50%** and applies to missing hull health. For example, two bombers and one escort earn **500 points** and repair **25% of the damage**, taking a hull at 44% to 58%.

Stages keep the wave number and cumulative score, add one bomber and one escort to a fresh formation, and restart the same ten-wave pattern. Enemy group size is rounded from the original group size multiplied by the new allied formation size divided by five. Ammunition is replenished and turret damage carries over. Continue from the stage window or wait 12 seconds for the next wave.

Fw 190s and Bf 109s form the two regular groups in every wave. From stage 2, the long-nosed Fw 190 D-9 replaces an A-8 group on selected waves. A single Me 262 reinforces one wave in stage 2, and a pair reinforces one wave in stage 3. Jet encounters grow to two waves per stage in stages 4–5, three in stages 6–7, and four from stage 8 onward, with up to five jets per encounter. The jets start farther out and make one fast pass before leaving. The progression is tuned for play. It reflects the Me 262's limited introduction as an interceptor in autumn 1944 and its use in larger formations in 1945. [RAF historical study](https://www.raf.mod.uk/what-we-do/centre-for-air-and-space-power-studies/aspr/apr-vol4-iss2-4-pdf/#page=8)

The Me 410 Hornisse appears in one opening-stage encounter, reflecting its earlier daylight bomber-destroyer role. The Me 163 Komet starts from below the formation in selected later stages, makes one powered pass, and glides away. The P-47D Thunderbolt joins the escort in stage 2, and the P-38J Lightning joins from stage 3. Larger stages carry more of both, with the P-51D still making up much of the escort. This is a composite campaign with aircraft from different months of the bombing offensive. [RAF Museum on the Me 410](https://www.rafmuseum.org.uk/research/collections/messerschmitt-me-410a-1-u2/) · [Smithsonian on the Me 163](https://airandspace.si.edu/collection-objects/messerschmitt-me-163b-1a-komet/nasm_A19530072000) · [USAAF escort history](https://www.dafhistory.af.mil/Portals/16/documents/Studies/101-150/AFD-090529-044.pdf#page=196)

## Flight profiles

Speeds are true airspeed (TAS). Flight controllers use meters and seconds, interpolate linearly by altitude, and apply the same limits in formation, interception, attack passes, and regrouping. Turn radius is `V² / (g × tan(|bank|))`. The minimum speed increases with altitude and with the load factor in a coordinated turn. The reference service ceiling sets the operating limit.

| Variant | Reference speed used in the game | Test conditions |
|---|---|---|
| B‑17G | 128.3 m/s at 7,620 m | Published ceiling of 10,851 m. The open sources consulted omit weight and power for the speed figure. [390th Memorial Museum](https://www.390th.org/stories/b-17-the-flying-fortress/) · [AN 01‑20EF‑1 manual](https://app.aircorpslibrary.com/document/viewer/12d6d566-3e69-48b6-b680-a5ba00106fb7) |
| B‑24J | 129.6 m/s at 7,620 m | The Canadian data sheet lists a gross weight of 29,484 kg and a ceiling of 8,534 m. Weight and power for the speed test are unavailable. [RCAF B‑24J data sheet](https://publications.gc.ca/collections/collection_2024/mdn-dnd/D2-657-2024-eng.pdf#page=137) · [B‑24J speed and altitude data](https://www.aviation-history.com/consolidated/b24.html) |
| P‑51D‑15NA | 197.6 m/s at 7,925 m | 4,427 kg at takeoff with bomb racks and without external stores. WEP at 3,000 RPM and 67 inHg. Climbed at 18.288 m/s at 1,463 m and 16.256 m/s at 5,791 m. Ceiling of 12,680 m. [Wright Field, 44‑15342](https://www.wwiiaircraftperformance.org/mustang/p51d-15342.html) |
| Spitfire F Mk IX | 180.2 m/s at 8,352 m | BF.274, Merlin 61, 3,393 kg without a drop tank. 3,000 RPM and +15.2 psi at that altitude. Climbed at 19.61 m/s at 3,840 m and 15.34 m/s at 7,681 m. Combat-power ceiling of 13,228 m. [A&AEE BF.274 test](https://wwiiaircraftperformance.com/org/spitcom/mk9/spitFmkIX_BF274.html) |
| Fw 190 A‑8 | 178.9 m/s at 6,300 m | Standard fighter configuration (*Normaljäger*), 13 November 1943. Climbed at 13.4 m/s at sea level and 13.6 m/s at 900 m. The summary omits weight and power at the speed point. Estimated ceiling of 11,100 m. [Focke-Wulf performance curves](https://www.wwiiaircraftperformance.com/org/fw190/a8/fw190a8.html) |
| Bf 109 G‑6 | 169.4 m/s at 6,420 m | W.Nr. 16476, DB 605 A, tropical configuration. Climbed at 2,600 RPM and 1.3 ata. Took off at 3,260 kg for the 11,130 m ceiling test. The report lists 3,360 kg in full operational configuration. [Messerschmitt report 109 10 L 43](https://wwiiaircraftperformance.com/org/me109/g/me109g-16476.html) · [RAF tactical trials](https://www.wwiiaircraftperformance.com/org/me109/g/me109g6-tactical.html) |
| Me 262 A‑1a | 236 m/s at 7,000 m | Captured-aircraft test, rounded from 850 km/h. The game estimates sustained climb, acceleration, and handling limits. [Captured-aircraft test summary](https://electronicsandbooks.com/edt/manual/Publischer/G/German%20Miltary%20WW2/Messerschmitt%20Me%20262%20Walk%20Around%20c20081209%20%5B82%5D.pdf#page=64) · [Smithsonian Me 262 A‑1a](https://airandspace.si.edu/collection-objects/messerschmitt-me-262-a-1a-schwalbe-swallow/nasm_A19600328000) |

Acceleration, braking, descent, stall, roll, bank limits, and intermediate points without published measurements are game estimates in [src/aircraft.js](src/aircraft.js). The B‑17G, B‑24J, and Bf 109 climb profiles include estimates. The bomber formation of three and dynamic escort coverage are mission adaptations. [National WWII Museum](https://www.nationalww2museum.org/war/articles/eighth-air-force-vs-luftwaffe) · [National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/1519676/fighter-escort-little-friends/)

AI gunners scan their station's sector and track visible contacts up to 1 km. They favor enemies in range with a clear line of fire and keep watching through a jam or overheat. Their tracking includes a reaction delay, tracking error, and bursts of varying length. [*Position Firing*, U.S. National Archives](https://www.youtube.com/watch?v=mXbCbpPQPVc) · [*Sperry Upper Turrets: Operation and Servicing*, Australian War Memorial](https://www.awm.gov.au/collection/F02315)

Each window labels a visible aircraft by type and shows distance to the nearest 50 m and relative altitude (↑, ↓, or ↔). The labels use amber for enemies and blue for friendlies. The cue draws on aircraft recognition featured in period training films. [*Focke-Wulf 190*, Imperial War Museums](https://film.iwmcollections.org.uk/r/856)

The top, side, and attitude views plot enemy impacts on the B‑17. The markers flash on impact and remain red for the rest of the mission. Both cloud layers are generated locally in shared world coordinates, so they line up across all views.

Radio dialogue references include the [303rd Bomb Group](https://www.303rdbg.com/hanl/1991-03.pdf#page=7) and [Charles Getty's oral history](https://oralhistory.sas.rutgers.edu/images/PDFs/getty_charles.pdf#page=42).

## Build and test

The repository tracks the static `index.html` and its cacheable `web-assets/` bundles. See the [release guide](docs/release.md) for packaging and the [third-party notices](docs/third-party-notices.html) for credits.

```sh
python3 build.py
python3 server.py --port 8017
```

Open `http://127.0.0.1:8017/` to play with the leaderboard. The database defaults to `var/scores.sqlite3`. Use `--database` to select a different file for testing. With Playwright and Chromium installed, `python3 tests/leaderboard_browser.py` exercises the HTTP game with a temporary database.

The soundtrack begins after the first interaction. **Music** controls the soundtrack independently of the radio. The hangar plays *The U.S. Air Force Blue*. Combat starts with *Royal Air Force March Past* and cycles to *The Liberty Bell* and Holst's *March* on new stages. [Music credits and source playback](assets/music/README.md)

The [v7 asset pack](B17G_Asset_Pack_v7.zip) includes the original geometry, an offline model viewer, and its own English documentation and validation reports.

The Mustang asset combines FlightGear's P‑51D‑25‑NA exterior and cockpit with the wingtips adapted from a free 3DLabPrint STL. The converted GLB, original STL, FlightGear model sources, attribution and regeneration steps are in [assets/mustang](assets/mustang/README.md).

The Fw 190 A‑8, Bf 109 G‑6, Spitfire Mk IX, and Me 262 A‑1a use converted FlightGear art in the hangar and in flight. The Bf 109 uses a G‑14 cockpit as an approximation of a late G‑6. The Bf 109 and Spitfire also use propeller blades converted from CC BY 4.0 STLs. [Fighter asset sources, credits, and regeneration steps](assets/fighters/README.md)

The Dora, Komet, Hornisse, Thunderbolt and Lightning have dedicated exterior models and hangar cockpits. Their flight envelopes are gameplay approximations. [Aircraft sources and regeneration](assets/fighters/README.md)

The B‑17G and B‑24J use FlightGear flight-deck and propeller geometry fitted to the existing v7 bomber airframes. [Bomber asset sources, credits, and regeneration steps](assets/bombers/README.md)

Run `python3 build.py` to regenerate the root web build and `dist/offline/index.html` without external Python packages. With Playwright and Chromium installed, run `python3 tests/offline_browser.py`. The suite opens the standalone game via `file://` with the network disabled and checks WebGL, cutout geometry, the ammunition belt, collisions, flight profiles, escorts, the demo, and controls. Use `?seed=777` to reproduce randomized mission decisions. Radio calls use Kokoro‑82M's `am_michael` voice and are embedded as 16-bit mono PCM at 12 kHz. [Kokoro‑82M, Apache 2.0](https://huggingface.co/hexgrad/Kokoro-82M)

<details>
<summary>Original prototype brief</summary>

# Position Firing — B‑17 Waist Gunner 1944

Build a standalone 3D air-combat game (`index.html`) with native WebGL, an HTML5 Canvas 2D HUD, and the Web Audio API. The inspiration is the WWII U.S. Army Air Forces film *Position Firing* (1943–44, Training Film 1‑3347), which introduces B‑17 gunners to the concentric sight and the concept of leading a moving target. [*Position Firing* on YouTube](https://www.youtube.com/watch?v=aoHOVUKOc0M)

---

## 1. Visual design and WebGL rendering
- **Tactical CRT and WWII camouflage**
  - Use a 1940s vector-monitor aesthetic with green phosphor (`#3dff7f`), amber alerts (`#ff7b1c`), subtle scanlines, and a vignette.
  - **Per-fragment Phong shading, rim lighting, and procedural camouflage**
    - Use two directional lights and sky/ground hemisphere lighting, with metallic highlights and Fresnel edges.
    - Use fragment shaders for Luftwaffe RLM 74/75 with yellow noses and wingtips, natural-metal P-51Ds with red noses, RAF Dark Green and Ocean Grey, and USAAF natural-metal or olive finishes. Include panel seams.
  - **Crease-angle edge filtering**
    - Draw silhouettes and structural creases above 32° to keep diagonal mesh edges out of the linework.

---

## 2. Three-view CAD models and GLB/ZIP support
- **Procedural models based on plan, front, and side drawings**
  - **Luftwaffe interceptors** — *Focke-Wulf Fw 190 A‑8 Würger* and *Messerschmitt Bf 109 G‑6*.
  - **Allied escorts** — *North American P‑51D Mustang* and *Supermarine Spitfire Mk IX* with its elliptical wings.
  - **Heavy bombers** — *Boeing B‑17G Flying Fortress* with a Bendix chin turret and upper and ball Sperry turrets, and *Consolidated B‑24J Liberator* with a high-mounted Davis wing and twin oval tail.
  - Give all aircraft NACA airfoils and animated propellers with translucent motion-blur discs.
- **Native GLB and ZIP importer**
  - Put the importer in the interactive 3D recognition hangar, alongside aircraft data cards and orbit controls.

---

## 3. B‑17G interior and exterior from cutaway drawings
- **Staggered waist windows**
  - Use a smoothly curved opaque fuselage with window cutouts from `Z = +0.05` to `+1.25` at starboard (090°) and from `Z = −1.15` to `+0.05` at port (270°).
  - Show circular frames, the central walkway, front and rear bulkheads, yellow Type G-1 oxygen bottles, .50-caliber ammunition boxes, and curved window frames with K‑5 mounts during the transfer.
- **The player's B‑17G exterior**
  - Keep the wing, four Wright R‑1820 Cyclone nacelles with spinning propellers, and the vertical and horizontal tail visible outside. Check for collisions when the player fires toward the wing.
- **Browning M2 .50-caliber guns**
  - Show the perforated barrel tip and front sight projecting from the window, with visible recoil on each shot.

---

## 4. Combat, station transfers, and controls
- **180° transfer between waist guns**
  - Looking 58° past the window or pressing `Q` triggers a smooth 1.85-second camera move through the cabin between starboard (090°) and port (270°).
- **Window-frame lockout and concentric reticle**
  - Block shots when the sight leaves the clear arc of the window and give a visual and audible alert.
  - Use a concentric reticle inspired by *Position Firing* for moving targets.
- **Attacks from both flanks, escort fighters, and game modes**
  - Send successive waves of Fw 190s and Bf 109s in from both flanks while the bomber wingman and P‑51D/Spitfire escorts fly in formation.
  - Support mouse input with Pointer Lock and fallback, keyboard controls (WASD/arrows, Space, Q, H), and mobile touch. Include an AI demo and a mission-end screen.

---

## 5. Procedural audio with the Web Audio API
- **Radio static**
  - Combine filtered atmospheric static with carbon-microphone squelch clicks before and after crew calls. Leave out low alternator hum.
- **Gunfire and impacts**
  - Synthesize the Browning's low thump and sharp crack, the metallic window-frame lockout sound, and layered sounds for enemy losses.
  - Use varied period crew calls and an urgent delivery, with a band-pass filter, overdrive, static bursts, and squelch clicks. Keep radio effects audible when browser speech is unavailable or muted.
  - On sighting enemy fighters, report the aircraft count and type, bearing relative to the B‑17's nose, and relative altitude. Use the selected English or Brazilian Portuguese caption and an optional spoken call controlled by the voice button.
</details>
