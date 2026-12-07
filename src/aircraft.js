function airDensityRatio(altitude) {
  return Math.max(.25,(1-clamp(altitude,0,14000)*2.25577e-5)**4.25588);
}

const AIRCRAFT_SPECS = {
  FW190: {
    key: 'FW190',
    name: 'FW 190 A-8 WÜRGER',
    role: 'CAÇA INTERCEPTADOR LUFTWAFFE',
    span: '10.51 m',
    weapons: '4× MG 151/20mm + 2× MG 131',
    camoId: 1,
    desc: 'Motor radial BMW 801 blindado, nariz curto com anel amarelo de frente ocidental e ataque frontal/lateral em alta velocidade contra formações de B-17.'
  },
  BF109: {
    key: 'BF109',
    name: 'MESSERSCHMITT BF 109 G-6',
    role: 'CAÇA DE ESCOLTA / INTERCEPTAÇÃO',
    span: '9.92 m',
    weapons: '1× MG 151/20 + 2× MG 131',
    camoId: 2,
    desc: 'Fuselagem estreita com motor invertido Daimler-Benz DB 605, tomada de ar lateral do supercompressor e mergulhos rápidos nos flancos do bombardeiro.'
  },
  P51D: {
    key: 'P51D',
    name: 'NORTH AMERICAN P-51D MUSTANG',
    role: 'CAÇA DE ESCOLTA USAAF (8TH AF)',
    span: '11.28 m',
    weapons: '6× Browning M2 .50 Cal',
    camoId: 3,
    desc: 'Canopy em bolha de visão total, asa de fluxo laminar, radiador ventral característico e acabamento em alumínio natural com nariz vermelho.'
  },
  SPITFIRE: {
    key: 'SPITFIRE',
    name: 'SUPERMARINE SPITFIRE MK.IX',
    role: 'CAÇA INTERCEPTADOR RAF',
    span: '11.23 m',
    weapons: '2× Hispano 20mm + 4× .303',
    camoId: 4,
    desc: 'Inconfundível asa elíptica, motor Rolls-Royce Merlin 61 com hélice quadripá e camuflagem RAF Dark Green / Ocean Grey.'
  },
  B17G: {
    key: 'B17G',
    name: 'BOEING B-17G FLYING FORTRESS',
    role: 'BOMBARDEIRO PESADO QUADRI-MOTOR',
    span: '31.62 m',
    weapons: '13× Browning M2 .50 Cal',
    camoId: 5,
    desc: 'Quatro motores radiais Wright R-1820 Cyclone, torre de queixo Bendix, torre dorsal Sperry, Ball Turret ventral e janelas laterais escalonadas.'
  },
  B24J: {
    key: 'B24J',
    name: 'CONSOLIDATED B-24J LIBERATOR',
    role: 'BOMBARDEIRO PESADO DE LONGO ALCANCE',
    span: '33.53 m',
    weapons: '10× Browning M2 .50 Cal',
    camoId: 6,
    desc: 'Asa alta Davis de grande alongamento, empenagem dupla oval característica e fuselagem profunda para missões estratégicas sobre a Europa.'
  }
};

// Speed points are TAS in m/s at a geometric altitude in meters. Game estimates
// are identified in the hangar and in the performance notes in README.md.
const FLIGHT = {
  B17G: {
    speed: [[0,104],[7620,128.3],[10851,111]], climb: [[0,7],[7620,4],[10851,.508]],
    ceiling:10851, stall:46, cruise:86, acceleration:1.75, brake:2.4, descent:16, roll:22, bank:32,
    reference:'128,3 m/s a 7.620 m · 10.851 m de teto · peso/potência do ensaio de velocidade não publicados'
  },
  B24J: {
    speed: [[0,105],[7620,129.6],[8534,123]], climb: [[0,5.8],[5000,4.0],[8534,.508]],
    ceiling:8534, stall:49, cruise:87, acceleration:1.65, brake:2.5, descent:15, roll:20, bank:30,
    reference:'129,6 m/s a 7.620 m · 29.484 kg brutos publicados · potência do ensaio não publicada'
  },
  P51D: {
    speed: [[0,167.64],[3048,186.41],[7925,197.59],[12680,157]], climb: [[0,17],[1463,18.288],[5791,16.256],[12680,.508]],
    ceiling:12680, stall:43, cruise:132, acceleration:5.2, brake:7, descent:58, roll:95, bank:66,
    reference:'197,6 m/s a 7.925 m · 4.427 kg na decolagem · 3.000 RPM / 67 inHg, WEP'
  },
  SPITFIRE: {
    speed: [[0,150],[4694,170.10],[8352,180.15],[13228,137]], climb: [[0,17],[3840,19.61],[7681,15.34],[13228,.508]],
    ceiling:13228, stall:36, cruise:123, acceleration:5.45, brake:6.5, descent:50, roll:81, bank:67,
    reference:'F Mk IX BF.274, Merlin 61 · 3.393 kg sem tanque externo · 180,2 m/s a 8.352 m a 3.000 RPM / +15,2 psi'
  },
  FW190: {
    speed: [[0,154.72],[6300,178.89],[11100,137]], climb: [[0,13.4],[900,13.6],[11100,.508]],
    ceiling:11100, stall:43, cruise:132, acceleration:5.7, brake:7.8, descent:63, roll:118, bank:65,
    reference:'Normaljäger A-8 de 13/11/1943 · 178,9 m/s a 6.300 m · peso/potência do resumo não declarados'
  },
  BF109: {
    speed: [[0,136.34],[6420,169.43],[11130,135]], climb: [[0,16.5],[4000,15],[11130,.508]],
    ceiling:11130, stall:40, cruise:126, acceleration:6, brake:7.2, descent:57, roll:86, bank:64,
    reference:'G-6 W.Nr. 16476 · 169,4 m/s a 6.420 m · 3.260 kg na decolagem do ensaio de teto · potência de combate 2.600 RPM / 1,3 ata'
  }
};
