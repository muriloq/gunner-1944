# Bomb runs

## Crew calls

“Bombs away!” is documented for both bombers. B‑17 bombardier James Haas recalled saying it after the last bomb in a train. The Taylor crew of the 450th Bomb Group recalled hearing their B‑24 bombardier make the same call. These accounts describe crew communication. The game shows the call and the aircraft's historical name in a caption after the last bomb leaves the aircraft. Both the campaign and the demo play the recorded call when voice is enabled. [Haas interview](https://wp.398th.org/History/Veterans/Voices/Transcriptions/Interview_Haas_Jim.html) · [450th Bomb Group crew account](https://www.450thbg.com/real/crews/taylor.shtml)

## Loads used in the game

Bomb count varied with the type of bomb, the mission and the fuel load. The game uses two documented examples of 500-pound loads.

| Aircraft | Game load | Evidence |
|---|---:|---|
| B‑17G Flying Fortress | 12 × 500 lb = 6,000 lb | Ben Core recorded a load of twelve 500-pound bombs. The U.S. Air Force gives 6,000 lb as the B‑17G's normal bomb load. [Core diary](https://wp.398th.org/History/Diaries/Core/Diary_Core.html) · [U.S. Air Force history](https://www.aetc.af.mil/Portals/88/Documents/history/AFD-070130-081.pdf#page=54) |
| B‑24J Liberator | 8 × 500 lb = 4,000 lb | A Fifteenth Air Force B‑24 crew's February 1945 sortie is documented with eight 500-pound bombs. The RCAF's B‑24J specifications give a capacity of up to 8,000 lb, depending on the stores and configuration. [Congressional Record](https://www.govinfo.gov/content/pkg/CREC-2005-07-18/pdf/CREC-2005-07-18.pdf#page=99) · [RCAF aircraft history](https://publications.gc.ca/collections/collection_2024/mdn-dnd/D2-657-2024-eng.pdf#page=137) |

## Image and model references

The game uses the textured 500-pound visual model from Emmanuel Baranger and contributors' FlightGear B‑17 package. Both FlightGear bombers share this geometry. The conversion preserves the UVs and paint and rotates the model into the game's axes. The original AC3D source, texture, and GPL license are in [assets/bomb-run](../assets/bomb-run). The archival inset shows each bomber family on a separate historical mission. [FlightGear aircraft packages](https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/)

To regenerate the GLB from the repository root with Python and Pillow installed, run `python3 tools/convert_bomb.py assets/bomb-run/bomb.ac assets/bomb-run/bomb-500.glb` and then `python3 build.py`.

![Bombs falling from a B-17 formation at Ploiești](../assets/bomb-run/b17-release.jpg)

B‑17 formation over Ploiești, 15 July 1944. U.S. Army Air Forces, National Archives, 85174AC, public domain. [Archive record](https://catalog.archives.gov/id/204918598) · [Photograph](https://commons.wikimedia.org/wiki/File:Bombs_falling_on_the_target_from_a_B-17_formation.jpg)

![B-24s dropping a train of bombs near Bologna](../assets/bomb-run/b24-release.jpg)

B‑24 formation near Bologna. This photograph shows 100-pound bombs. U.S. Army Air Forces, public domain. [Photograph and credits](https://commons.wikimedia.org/wiki/File:B-24_Liberators_of_the_15th_Air_Force_drop_%22a_stick%22_of_100_pound_bombs_on_Bologna,_Italy.jpg)

At 5,150 m (about 16,900 ft), a clear view can reveal smoke or dust over a target. Clouds, haze and the viewing angle affect visibility. The game renders the release in the air. [B‑17 crew account](https://www.aviatorsdatabase.com/wp-content/uploads/2013/07/B-17-account.pdf#page=7) · [National Archives photo from 18,000 ft](https://www.archives.gov/files/calendar/know-your-records/handouts-presentations/2017_11_16-arthur_enriquez-presentation.pdf#page=31)
