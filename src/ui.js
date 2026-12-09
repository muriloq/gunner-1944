const UI = {
  'pt-BR': {
    subtitle:'B-17G FLYING FORTRESS · ARTILHARIA DEFENSIVA',
    controls:'CLIQUE OU TOQUE EM UM PAINEL OU USE 1–6 PARA ASSUMIR O POSTO · MOUSE / WASD / TOQUE PARA MIRAR · CLIQUE / ESPAÇO / RT / LT PARA ATIRAR · Q / A B X Y PARA TRANSFERIR · ESC LIBERA O MOUSE · H PARA O HANGAR · A PARA A DEMO NO HANGAR',
    role:'FUNÇÃO',span:'ENVERGADURA',speed:'VEL. MÁXIMA',weapons:'ARMAMENTO',mesh:'MALHA 3D',
    demoButton:'DEMO IA [A]',demo:'DEMO IA',start:'▶ INICIAR COMBATE',missionOver:'MISSÃO ENCERRADA',
    hangar:'HANGAR 3D',retry:'VOAR NOVAMENTE',switchPost:'⇄ TROCAR POSTO [Q]',fire:'🔥 FOGO .50 CAL',
    voice:'VOZ',on:'LIG.',off:'DESL.',voiceTitle:'Voz do rádio em inglês',triangles:'TRIÂNGULOS',propellers:'HÉLICES',
    wave:'ONDA',kills:'ABATES',gunnerKills:'ABATES DO ARTILHEIRO',escort:'ESCOLTA',escortShort:'ESC.',
    losses:'PERDAS',wing:'ALA',hits:'ACERTOS',penalties:'PENALIDADES',score:'PONTOS',hull:'FUSELAGEM',
    transfer:'INDO PARA',jam:'PANE',hot:'SUPERAQUECIDA',playerControl:'VOCÊ',aiControl:'IA',dive:'FORMAÇÃO · CURVA EM DESCIDA',turn:'FORMAÇÃO · GUINADA',
    topView:'PLANTA',profile:'PERFIL',attitude:'ATITUDE',airspeed:'VEL. IND.',heading:'RUMO',west:'O',up:'SOBE',down:'DESCE',fpm:'1000 PÉS/MIN',
    stations:{1:'BORESTE 090°','-1':'BOMBORDO 270°',0:'CAUDA CHEYENNE 180°',
      [CHIN_POST]:'QUEIXO BENDIX 000°',[DORSAL_POST]:'SPERRY DORSAL',[BALL_POST]:'SPERRY VENTRAL'},
    postCodes:{1:'BOR','-1':'BOM',0:'CAU',[CHIN_POST]:'NAR',[DORSAL_POST]:'SUP',[BALL_POST]:'INF'},
    heat:'CALOR',radar:'RADAR',radarEnemy:'INIMIGO',radarEscort:'CAÇA AL.',radarBomber:'BOMB. AL.',
    radarFront:'PROA',radarAltitude:'ALT. REL. AMPLIADA',
    visualScan:'BUSCA VISUAL',visualHostile:'INIMIGO',visualFriendly:'ALIADO',impacts:'IMPACTOS',turretDisabled:'INOPERANTE'
  },
  en: {
    subtitle:'B-17G FLYING FORTRESS · DEFENSIVE GUNNERY',
    controls:'CLICK OR TAP A PANEL OR PRESS 1–6 TO TAKE OVER · MOUSE / WASD / TOUCH TO AIM · CLICK / SPACE / RT / LT TO FIRE · Q / A B X Y TO TRANSFER · ESC RELEASES MOUSE · H FOR HANGAR · A FOR DEMO IN HANGAR',
    role:'ROLE',span:'WINGSPAN',speed:'TOP SPEED',weapons:'ARMAMENT',mesh:'3D MESH',
    demoButton:'AI DEMO [A]',demo:'AI DEMO',start:'▶ START COMBAT',missionOver:'MISSION OVER',
    hangar:'3D HANGAR',retry:'FLY AGAIN',switchPost:'⇄ SWITCH STATION [Q]',fire:'🔥 FIRE .50 CAL',
    voice:'VOICE',on:'ON',off:'OFF',voiceTitle:'English radio voice',triangles:'TRIANGLES',propellers:'PROPELLERS',
    wave:'WAVE',kills:'KILLS',gunnerKills:'GUNNER KILLS',escort:'ESCORT',escortShort:'ESC.',
    losses:'LOSSES',wing:'WING',hits:'HITS',penalties:'PENALTIES',score:'SCORE',hull:'AIRFRAME',
    transfer:'TRANSFERRING TO',jam:'JAM',hot:'OVERHEAT',playerControl:'YOU',aiControl:'AI',dive:'FORMATION · DESCENDING TURN',turn:'FORMATION · HEADING CHANGE',
    topView:'PLAN',profile:'PROFILE',attitude:'ATTITUDE',airspeed:'AIR SPEED',heading:'DIRECTION',west:'W',up:'UP',down:'DOWN',fpm:'1000 FT/MIN',
    stations:{1:'STARBOARD 090°','-1':'PORT 270°',0:'CHEYENNE TAIL 180°',
      [CHIN_POST]:'BENDIX CHIN 000°',[DORSAL_POST]:'UPPER SPERRY',[BALL_POST]:'SPERRY BALL TURRET'},
    postCodes:{1:'STB','-1':'PRT',0:'TAL',[CHIN_POST]:'CHN',[DORSAL_POST]:'UPR',[BALL_POST]:'BAL'},
    heat:'HEAT',radar:'RADAR',radarEnemy:'HOSTILE',radarEscort:'ALLY FTR',radarBomber:'ALLY BMB',
    radarFront:'NOSE',radarAltitude:'REL. ALT. EXAGGERATED',
    visualScan:'VISUAL SCAN',visualHostile:'HOSTILE',visualFriendly:'FRIENDLY',impacts:'IMPACTS',turretDisabled:'DISABLED'
  }
};

const ENGLISH_WARNINGS = {
  [OVERHEAT_LOCK]:'LOCK · OVERHEAT',
  [JAM_RELEASE_LOCK]:'JAM · RELEASE THE TRIGGER AND SWITCH STATIONS',
  [JAM_TRANSFER_LOCK]:'JAM · SWITCH STATIONS AND RETURN',
  'TRAVA · TRAVESSIA':'LOCK · STATION TRANSFER',
  'TRAVA · MOLDURA / FUSELAGEM':'LOCK · FRAME / AIRFRAME',
  'TRAVA · BATENTE':'LOCK · TRAVEL LIMIT'
};

const ENGLISH_AIRCRAFT = {
  FW190:['LUFTWAFFE INTERCEPTOR',
    'Armored BMW 801 radial engine, short nose with a yellow Western Front identification ring, and high-speed frontal and flank attacks on B-17 formations.',
    'A-8 Normaljäger, 13 Nov 1943 · 178.9 m/s at 6,300 m · test weight and power unspecified'],
  BF109:['ESCORT FIGHTER / INTERCEPTOR',
    'Narrow fuselage with an inverted Daimler-Benz DB 605, side-mounted supercharger intake, and fast diving attacks on bomber flanks.',
    'G-6 W.Nr. 16476 · 169.4 m/s at 6,420 m · 3,260 kg at takeoff for the ceiling test · combat power 2,600 RPM / 1.3 ata'],
  P51D:['USAAF ESCORT FIGHTER (EIGHTH AIR FORCE)',
    'Bubble canopy, laminar-flow wings, distinctive belly radiator and a natural-metal finish with a red nose.',
    '197.6 m/s at 7,925 m · 4,427 kg at takeoff · 3,000 RPM / 67 inHg, WEP'],
  SPITFIRE:['RAF INTERCEPTOR',
    'Elliptical wings, Rolls-Royce Merlin 61 with a four-bladed propeller, and RAF Dark Green and Ocean Grey camouflage.',
    'F Mk IX BF.274, Merlin 61 · 3,393 kg without a drop tank · 180.2 m/s at 8,352 m at 3,000 RPM / +15.2 psi'],
  B17G:['FOUR-ENGINE HEAVY BOMBER',
    'Four Wright R-1820 Cyclone radial engines, Bendix chin turret, upper and ball Sperry turrets, and staggered waist windows.',
    '128.3 m/s at 7,620 m · 10,851 m ceiling · test weight and power unpublished'],
  B24J:['LONG-RANGE HEAVY BOMBER',
    'High-aspect-ratio Davis wing, distinctive twin tail, and deep fuselage for strategic missions over Europe.',
    '129.6 m/s at 7,620 m · published gross weight of 29,484 kg · test power unpublished']
};
