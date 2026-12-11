function airDensityRatio(altitude) {
  return Math.max(.25,(1-clamp(altitude,0,14000)*2.25577e-5)**4.25588);
}

const P47_LIVERY_ORDER=['hairless-joe','anamosa-ii','eileen'];

function aircraftLiveryOptions(key) {
  return key==='P47D'?P47_LIVERY_ORDER:AIRFRAME_LIVERIES[key]?[key]:[];
}

const AIRCRAFT_SPECS = {
  FW190: {
    key: 'FW190',
    name: 'FW 190 A-8 WÜRGER',
    role: 'LUFTWAFFE INTERCEPTOR',
    span: '10.51 m',
    weapons: '4× MG 151/20mm + 2× MG 131',
    camoId: 1,
    description: 'Armored BMW 801 radial engine, short radial cowling, and high-speed frontal and flank attacks on B-17 formations.'
  },
  BF109: {
    key: 'BF109',
    name: 'MESSERSCHMITT BF 109 G-6',
    role: 'ESCORT FIGHTER / INTERCEPTOR',
    span: '9.92 m',
    weapons: '1× MG 151/20 + 2× MG 131',
    camoId: 2,
    description: 'Narrow fuselage with an inverted Daimler-Benz DB 605, side-mounted supercharger intake, and fast diving attacks on bomber flanks.'
  },
  ME262: {
    key: 'ME262',
    name: 'MESSERSCHMITT ME 262 A-1a SCHWALBE',
    role: 'LUFTWAFFE JET INTERCEPTOR',
    span: '12.51 m',
    weapons: '4× MK 108 30 mm',
    camoId: 2,
    description: 'Swept wings, two wing-mounted Junkers Jumo 004 turbojets, and four nose-mounted cannon. Appears in small jet flights after stage one.'
  },
  FW190D9: {
    key:'FW190D9', name:'FOCKE-WULF FW 190 D-9 DORA', role:'LUFTWAFFE INTERCEPTOR',
    span:'10.51 m', weapons:'2× MG 151/20 + 2× MG 131', camoId:1,
    description:'The long nose houses an inline Jumo 213 with an annular radiator. An extended rear fuselage balances the longer engine.'
  },
  ME163: {
    key:'ME163', name:'MESSERSCHMITT ME 163 B KOMET', role:'LUFTWAFFE ROCKET INTERCEPTOR',
    span:'9.33 m', weapons:'2× MK 108 30 mm', camoId:2,
    description:'A tailless rocket interceptor that makes a short powered pass and departs in a glide.'
  },
  ME410: {
    key:'ME410', name:'MESSERSCHMITT ME 410 A-1/U2 HORNISSE', role:'LUFTWAFFE HEAVY INTERCEPTOR',
    span:'16.35 m', weapons:'4× MG 151/20 + 4× machine guns', camoId:2,
    description:'A twin-engine heavy fighter with a two-seat glazed cockpit and remote rear-facing barbettes.'
  },
  P47D: {
    key:'P47D', name:'REPUBLIC P-47D THUNDERBOLT', role:'USAAF ESCORT FIGHTER',
    span:'12.43 m', weapons:'8× Browning M2 .50 Cal', camoId:3,
    description:'A turbo-supercharged R-2800 radial, eight wing guns, and the late P-47D bubble canopy.'
  },
  P38J: {
    key:'P38J', name:'LOCKHEED P-38J LIGHTNING', role:'USAAF ESCORT FIGHTER',
    span:'15.85 m', weapons:'4× Browning M2 .50 Cal + 1× Hispano 20 mm', camoId:3,
    description:'Twin Allison engines, chin intercoolers, and centerline guns concentrated in the nose.'
  },
  P51D: {
    key: 'P51D',
    name: 'NORTH AMERICAN P-51D MUSTANG',
    role: 'USAAF ESCORT FIGHTER (EIGHTH AIR FORCE)',
    span: '11.28 m',
    weapons: '6× Browning M2 .50 Cal',
    camoId: 3,
    description: 'Bubble canopy, laminar-flow wings, distinctive belly radiator and a natural-metal finish with a red nose.'
  },
  SPITFIRE: {
    key: 'SPITFIRE',
    name: 'SUPERMARINE SPITFIRE MK.IX',
    role: 'RAF INTERCEPTOR',
    span: '11.23 m',
    weapons: '2× Hispano 20mm + 4× .303',
    camoId: 4,
    description: 'Elliptical wings, Rolls-Royce Merlin 61 with a four-bladed propeller, and RAF Dark Green and Ocean Grey camouflage.'
  },
  B17G: {
    key: 'B17G',
    name: 'BOEING B-17G FLYING FORTRESS',
    role: 'FOUR-ENGINE HEAVY BOMBER',
    span: '31.62 m',
    weapons: '13× Browning M2 .50 Cal',
    camoId: 5,
    description: 'Four Wright R-1820 Cyclone radial engines, Bendix chin turret, upper and ball Sperry turrets, and staggered waist windows.'
  },
  B24J: {
    key: 'B24J',
    name: 'CONSOLIDATED B-24J LIBERATOR',
    role: 'LONG-RANGE HEAVY BOMBER',
    span: '33.53 m',
    weapons: '10× Browning M2 .50 Cal',
    camoId: 6,
    description: 'High-aspect-ratio Davis wing, distinctive twin tail, and deep fuselage for strategic missions over Europe.'
  }
};

// Speed points are TAS in m/s at a geometric altitude in meters. Game estimates
// are identified in the hangar and in the performance notes in README.md.
const FLIGHT = {
  B17G: {
    speed: [[0,104],[7620,128.3],[10851,111]], climb: [[0,7],[7620,4],[10851,.508]],
    ceiling:10851, stall:46, cruise:86, acceleration:1.75, brake:2.4, descent:16, roll:12, bank:32,
    reference:'128.3 m/s at 7,620 m · 10,851 m ceiling · test weight and power unpublished'
  },
  B24J: {
    speed: [[0,105],[7620,129.6],[8534,123]], climb: [[0,5.8],[5000,4.0],[8534,.508]],
    ceiling:8534, stall:49, cruise:87, acceleration:1.65, brake:2.5, descent:15, roll:20, bank:30,
    reference:'129.6 m/s at 7,620 m · published gross weight of 29,484 kg · test power unpublished'
  },
  P51D: {
    speed: [[0,167.64],[3048,186.41],[7925,197.59],[12680,157]], climb: [[0,17],[1463,18.288],[5791,16.256],[12680,.508]],
    ceiling:12680, stall:43, cruise:132, acceleration:5.2, brake:7, descent:58, roll:95, bank:66,
    reference:'197.6 m/s at 7,925 m · 4,427 kg at takeoff · 3,000 RPM / 67 inHg, WEP'
  },
  SPITFIRE: {
    speed: [[0,150],[4694,170.10],[8352,180.15],[13228,137]], climb: [[0,17],[3840,19.61],[7681,15.34],[13228,.508]],
    ceiling:13228, stall:36, cruise:123, acceleration:5.45, brake:6.5, descent:50, roll:81, bank:67,
    reference:'F Mk IX BF.274, Merlin 61 · 3,393 kg without a drop tank · 180.2 m/s at 8,352 m at 3,000 RPM / +15.2 psi'
  },
  FW190: {
    speed: [[0,154.72],[6300,178.89],[11100,137]], climb: [[0,13.4],[900,13.6],[11100,.508]],
    ceiling:11100, stall:43, cruise:132, acceleration:5.7, brake:7.8, descent:63, roll:118, bank:65,
    reference:'A-8 Normaljäger, 13 Nov 1943 · 178.9 m/s at 6,300 m · test weight and power unspecified'
  },
  BF109: {
    speed: [[0,136.34],[6420,169.43],[11130,135]], climb: [[0,16.5],[4000,15],[11130,.508]],
    ceiling:11130, stall:40, cruise:126, acceleration:6, brake:7.2, descent:57, roll:86, bank:64,
    reference:'G-6 W.Nr. 16476 · 169.4 m/s at 6,420 m · 3,260 kg at takeoff for the ceiling test · combat power 2,600 RPM / 1.3 ata'
  },
  ME262: {
    speed:[[0,217],[7000,236],[11450,208]], climb:[[0,17],[7000,9],[11450,.508]],
    ceiling:11450, stall:53, cruise:200, acceleration:3.2, brake:5.1, descent:68, roll:68, bank:57,
    reference:'Me 262 A-1a · 236 m/s at 7,000 m in captured-aircraft testing · other flight parameters are game estimates'
  },
  FW190D9: {
    speed:[[0,165],[6500,190],[11500,151]], climb:[[0,17],[6500,11],[11500,.508]],
    ceiling:11500, stall:44, cruise:146, acceleration:5.9, brake:7.6, descent:64, roll:108, bank:65,
    reference:'Jumo 213A · game flight envelope'
  },
  ME163: {
    speed:[[0,218],[6000,248],[12000,230]], climb:[[0,48],[6500,37],[12000,.508]],
    ceiling:12000, stall:48, cruise:209, acceleration:11, brake:6.6, descent:65, roll:78, bank:60,
    reference:'Walter HWK 109-509 · powered pass and glide approximated for play'
  },
  ME410: {
    speed:[[0,145],[6700,172],[10000,140]], climb:[[0,10],[6000,6],[10000,.508]],
    ceiling:10000, stall:48, cruise:130, acceleration:4, brake:5.5, descent:54, roll:56, bank:53,
    reference:'Twin DB 603A · game flight envelope'
  },
  P47D: {
    speed:[[0,153],[9100,193],[12500,163]], climb:[[0,13],[7500,11],[12500,.508]],
    ceiling:12500, stall:50, cruise:136, acceleration:4.8, brake:6.8, descent:72, roll:90, bank:64,
    reference:'R-2800 Double Wasp · game flight envelope'
  },
  P38J: {
    speed:[[0,152],[7600,187],[12200,147]], climb:[[0,16],[7000,12],[12200,.508]],
    ceiling:12200, stall:43, cruise:132, acceleration:5.4, brake:6.3, descent:55, roll:68, bank:62,
    reference:'Twin Allison V-1710 · game flight envelope'
  }
};
