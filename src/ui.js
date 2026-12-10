const UI = {
  'pt-BR': {
    playerHit:'VOCÊ ACERTOU',crewHit:'TRIPULAÇÃO ACERTOU',escortHit:'ESCOLTA ACERTOU',
    rhythmFire:'TOQUE AGORA',rhythmQueued:'DISPARO NO PRÓXIMO TEMPO',rhythmShot:'NO RITMO',rhythmBurst:'RAJADA',rhythmCooling:'RESFRIANDO',rhythmEarly:'CEDO DEMAIS',
    rhythmSearch:'BUSCANDO ALVO',rhythmWait:'AGUARDE O ENCAIXE',
    subtitle:'B-17G FLYING FORTRESS · ARTILHARIA DEFENSIVA',
    controls:'CLIQUE OU TOQUE EM UM PAINEL OU USE 1–6 PARA ASSUMIR O POSTO · MIRA E POSTO AUTOMÁTICOS · ESPAÇO PARA RAJADA QUANDO O CÍRCULO FICAR VERMELHO · Q PARA TRANSFERIR · A/B/X/Y/RB/LB SELECIONAM POSTO · L3 MAIS PRÓXIMO · R3 MAIS INIMIGOS · ESC LIBERA O MOUSE · H PARA O HANGAR · A PARA A DEMO NO HANGAR',
    role:'FUNÇÃO',span:'ENVERGADURA',speed:'VEL. MÁXIMA',weapons:'ARMAMENTO',mesh:'MALHA 3D',cockpitView:'VISTA DO COCKPIT',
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
    playerHit:'YOU SCORED A HIT',crewHit:'CREW HIT',escortHit:'ESCORT HIT',
    rhythmFire:'TAP NOW',rhythmQueued:'SHOT ON THE BEAT',rhythmShot:'ON BEAT',rhythmBurst:'BURST',rhythmCooling:'COOLING',rhythmEarly:'TOO EARLY',
    rhythmSearch:'SCANNING FOR A TARGET',rhythmWait:'WAIT FOR THE RINGS',
    subtitle:'B-17G FLYING FORTRESS · DEFENSIVE GUNNERY',
    controls:'CLICK OR TAP A PANEL OR PRESS 1–6 TO TAKE OVER · AUTO AIM AND STATION SELECTION · SPACE FOR A BURST WHEN THE OUTER RING TURNS RED · Q TO TRANSFER · A/B/X/Y/RB/LB SELECT STATIONS · L3 CLOSEST ENEMY · R3 MOST ENEMIES · ESC RELEASES MOUSE · H FOR HANGAR · A FOR DEMO IN HANGAR',
    role:'ROLE',span:'WINGSPAN',speed:'TOP SPEED',weapons:'ARMAMENT',mesh:'3D MESH',cockpitView:'COCKPIT VIEW',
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

const PORTUGUESE_WARNINGS = {
  [OVERHEAT_LOCK]:'TRAVA · SUPERAQUECIMENTO',
  [JAM_RELEASE_LOCK]:'PANE · SOLTE O GATILHO E TROQUE DE POSTO',
  [JAM_TRANSFER_LOCK]:'PANE · TROQUE DE POSTO E VOLTE',
  [TRANSFER_LOCK]:'TRAVA · TRAVESSIA',
  [FRAME_LOCK]:'TRAVA · MOLDURA / FUSELAGEM',
  [TRAVEL_LOCK]:'TRAVA · BATENTE'
};

const PORTUGUESE_AIRCRAFT = {
  FW190:['CAÇA INTERCEPTADOR LUFTWAFFE',
    'Motor radial BMW 801 blindado, capô curto e ataques frontais e laterais em alta velocidade contra formações de B-17.',
    'Normaljäger A-8 de 13/11/1943 · 178,9 m/s a 6.300 m · peso/potência do resumo não declarados'],
  BF109:['CAÇA DE ESCOLTA / INTERCEPTAÇÃO',
    'Fuselagem estreita com motor invertido Daimler-Benz DB 605, tomada de ar lateral do supercompressor e mergulhos rápidos nos flancos do bombardeiro.',
    'G-6 W.Nr. 16476 · 169,4 m/s a 6.420 m · 3.260 kg na decolagem do ensaio de teto · potência de combate 2.600 RPM / 1,3 ata'],
  P51D:['CAÇA DE ESCOLTA USAAF (8TH AF)',
    'Canopy em bolha de visão total, asa de fluxo laminar, radiador ventral característico e acabamento em alumínio natural com nariz vermelho.',
    '197,6 m/s a 7.925 m · 4.427 kg na decolagem · 3.000 RPM / 67 inHg, WEP'],
  SPITFIRE:['CAÇA INTERCEPTADOR RAF',
    'Inconfundível asa elíptica, motor Rolls-Royce Merlin 61 com hélice quadripá e camuflagem RAF Dark Green / Ocean Grey.',
    'F Mk IX BF.274, Merlin 61 · 3.393 kg sem tanque externo · 180,2 m/s a 8.352 m a 3.000 RPM / +15,2 psi'],
  B17G:['BOMBARDEIRO PESADO QUADRI-MOTOR',
    'Quatro motores radiais Wright R-1820 Cyclone, torre de queixo Bendix, torres Sperry dorsal e ventral e janelas laterais escalonadas.',
    '128,3 m/s a 7.620 m · 10.851 m de teto · peso/potência do ensaio de velocidade não publicados'],
  B24J:['BOMBARDEIRO PESADO DE LONGO ALCANCE',
    'Asa alta Davis de grande alongamento, empenagem dupla oval característica e fuselagem profunda para missões estratégicas sobre a Europa.',
    '129,6 m/s a 7.620 m · 29.484 kg brutos publicados · potência do ensaio não publicada']
};
