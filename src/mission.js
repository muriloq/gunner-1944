const MISSION_ALTITUDE = 5150;
const G = 9.80665;
const STEP = 1/120;
const MAX_AMMO = 600;
const HEAT_PER_SHOT = .288*SHOT_INTERVAL;
const HEAT_LOSS_PER_SECOND = .105;
const HEAT_READY = .38;
const OVERHEAT_LOCK = 'LOCK · OVERHEAT';
const JAM_RELEASE_LOCK = 'JAM · RELEASE THE TRIGGER AND SWITCH STATIONS';
const TRANSFER_LOCK = 'LOCK · STATION TRANSFER';
const FRAME_LOCK = 'LOCK · FRAME / AIRFRAME';
const TRAVEL_LOCK = 'LOCK · TRAVEL LIMIT';
const JAM_TRANSFER_LOCK = 'JAM · SWITCH STATIONS AND RETURN';
const KILL_POINTS_PER_WAVE = 100;
const MULTIKILL_POINTS_PER_WAVE = 50;
const MULTIKILL_WINDOW = 1.25;
const HIT_POINTS_PER_WAVE = 25;
const WING_LOSS_POINTS = 200;
const ESCORT_LOSS_POINTS = 100;
const FIGHTER_SHOT_SPEED = 690;
const ENEMY_GUN_RANGE = 525;
const ENEMY_FIRE_CONE = radians(12);
const THREAT_LOOKAHEAD = 2;
const THREAT_TIE = .15;
const WAVES_PER_STAGE = 10;
const MISSION_START_HOUR = 6, STAGE_HOURS = 2, STAGE_TIME_LAPSE = 2.5;
const STATION_DWELL = 2;
const BOMBER_SCORE_BONUS = 200, ESCORT_SCORE_BONUS = 100;
const BOMBER_REPAIR_RATE = 10, ESCORT_REPAIR_RATE = 5, REPAIR_CAP = 50;
const bomberCallsign = id => [id,BOMBER_MARKINGS[id].name];
const FORTRESS_CALLSIGNS = [
  'shoo','lace','virginia','memphis','skippy','sandusky','alice','jeanie','youth','journey','jersey'
].map(bomberCallsign);
const LIBERATOR_CALLSIGNS = ['war','classy','witchcraft','strawberry','ronnie'].map(bomberCallsign);
const BOMBER_HANGAR_ROSTER = {B17G:[bomberCallsign('nine'),...FORTRESS_CALLSIGNS],B24J:LIBERATOR_CALLSIGNS};
const BOMB_LOADS = {B17G:12,B24J:8}; // Documented examples of 500 lb loads, not capacity limits.
const DEMO_RULES = Object.freeze({waveInterval:25,enemyImpact:4,tapWindow:.12,scoreAIKills:true});
const CAMPAIGN_RULES = Object.freeze({waveInterval:20,enemyImpact:5,tapWindow:.09});
const TRACER_AFTERGLOW = .14;
const DRAG_AT_SEA_LEVEL = .00105;
const DEFENSIVE_RANGE = 550;
const VISUAL_CONTACT_RANGE = 1000;
// AAF 43-37746 loaded climb at normal rated power, converted from ft and ft/min.
const B17_FORMATION_CLIMB = [[0,720],[10000,640],[15000,550],[25000,270]]
  .map(([height,climb])=>[height*.3048,climb*.3048/60]);
const B17_CRUISE_PRESSURE = airDensityRatio(MISSION_ALTITUDE)*FLIGHT.B17G.cruise**2;

// Approach and escape cues for the game's small bomber element.
const FIGHTER_PASSES = {
  flank: {entry:[650,12,-65], speed:147, lead:3.4, breakRange:155, peel:[360,-85]},
  'head-on': {entry:[320,42,740], speed:166, lead:1.8, breakRange:220, peel:[410,-165]},
  dive: {entry:[575,165,320], speed:177, lead:2.6, breakRange:345, peel:[165,-235]},
  'low-front': {entry:[420,-122,720], speed:166, lead:1.8, breakRange:185, peel:[400,-155]},
  stern: {entry:[160,24,-365], speed:164, lead:3.6, breakRange:165, peel:[425,-75]},
  'low-stern': {entry:[185,-180,-575], speed:132, lead:3.6, breakRange:255, peel:[425,-115]},
  jet: {entry:[540,125,-1230], speed:223, lead:6.5, breakRange:190, peel:[310,-145], passes:1},
  komet: {entry:[385,-330,-1180], speed:235, lead:6.1, breakRange:240, peel:[260,-280], passes:1},
  hornisse: {entry:[330,30,-620], speed:156, lead:4.5, breakRange:215, peel:[370,-95], passes:1}
};
const FIGHTER_WAVES = [
  ['flank','head-on'], ['low-front','dive'], ['stern','head-on'], ['flank','low-stern'],
  ['head-on','dive'], ['low-stern','stern']
];
const ME262_HIT_VOLUMES = [
  [[0,.28,0],[.73,.79,5.32]],
  [[0,-.17,.81],[6.3,.29,1.52]],
  [[-2.28,-.64,1.45],[.50,.50,1.94]],
  [[2.28,-.64,1.45],[.50,.50,1.94]]
];
// Jet flights reinforce selected waves. Regular piston groups spawn regardless.
function jetEncounterSize(stage,waveInStage) {
  if (stage<2) return 0;
  if (stage===2) return waveInStage===7?1:0;
  if (stage===3) return waveInStage===8?2:0;
  if (waveInStage===5 || waveInStage===9) return Math.min(5,Math.floor(stage/2)+1);
  if (stage>=6 && waveInStage===7) return Math.min(4,Math.floor(stage/2));
  if (stage>=8 && waveInStage===3) return 3;
  return 0;
}

function altitudeValue(points,height) {
  for (let i=1;i<points.length;i++) {
    const [a,x] = points[i-1], [b,y] = points[i];
    if (height <= b) return lerp(x,y,clamp((height-a)/(b-a),0,1));
  }
  return points[points.length-1][1];
}

function stallSpeed(profile,height,bank) {
  const density = airDensityRatio(height);
  return profile.stall / Math.sqrt(density*Math.cos(bank));
}

function turnRadius(speed,bank) {
  const lateral = G*Math.tan(Math.abs(bank));
  return lateral > 1e-8 ? speed*speed/lateral : Infinity;
}

function b17PitchTrim(height,speed,bank) {
  // Estimate the body angle needed for lift above the geometric flight path.
  const liftRatio=B17_CRUISE_PRESSURE/(airDensityRatio(height)*Math.max(speed,1)**2*Math.cos(bank));
  return radians(clamp(1.5+5*(liftRatio-1),-2.5,9));
}

function aircraft(id,key,pos,yaw,speed) {
  const pitch=key==='B17G'?b17PitchTrim(pos[1],speed,0):0;
  return {id,key,pos,previous:pos,vel:V.scale(direction(yaw,0),speed),yaw,speed,
    pitch,roll:0,climb:0,turnRate:0,hp:1,cooldown:0,burst:0,burstRest:0,rounds:0};
}

// All steering modes use the same bank, roll, load-factor and power envelope.
function fly(a,goal,speed,dt,limits = {}) {
  a.previousAttitude=[a.yaw,a.pitch,a.roll];
  a.attitudeDt=dt;
  const p = FLIGHT[a.key], height = a.pos[1], offset=V.sub(goal,a.pos);
  const fortress=a.key==='B17G';
  const headingError = wrapAngle(Math.atan2(offset[0],offset[2])-a.yaw);
  const vmax = altitudeValue(p.speed,height);
  const loadLimit = Math.acos(clamp((stallSpeed(p,height,0)*1.045/Math.max(a.speed,1))**2,0,1));
  const bank = radians(Math.min(p.bank,limits.bank ?? p.bank));
  const sharedBank=Math.atan(a.speed*(limits.turnRate ?? 0)/G);
  const availableBank=Math.min(bank,loadLimit);
  const wantedBank = clamp(sharedBank+headingError*1.8,-availableBank,availableBank);
  const commandedRoll=fortress?lerp(a.roll,wantedBank,-Math.expm1(-dt/.55)):wantedBank;
  a.roll = approach(a.roll,commandedRoll,radians(p.roll)*dt);
  const stall = stallSpeed(p,height,a.roll);
  const desiredSpeed = clamp(speed,Math.min(vmax,stall*1.045),vmax);
  a.speed = approach(a.speed,desiredSpeed,(desiredSpeed > a.speed ? p.acceleration : p.brake)*dt);
  const turn = Math.sign(a.roll)*a.speed/turnRadius(a.speed,a.roll);
  a.turnRate=turn;
  a.yaw = wrapAngle(a.yaw+turn*dt);
  const ceiling = Math.max(0,p.ceiling-height), floor = Math.max(0,height-25);
  const up = Math.min(altitudeValue(p.climb,height),ceiling/dt,limits.climb ?? Infinity);
  const down = Math.min(p.descent,floor/dt,limits.descent ?? Infinity);
  const desiredClimb = clamp(offset[1]*.42,-down,up);
  a.climb = clamp(approach(a.climb,desiredClimb,p.acceleration*3*dt),-down,up);
  const pathPitch=Math.asin(clamp(a.climb/a.speed,-.8,.8));
  if (fortress) {
    const trimmed=pathPitch+b17PitchTrim(height,a.speed,a.roll);
    a.pitch=approach(a.pitch,lerp(a.pitch,trimmed,-Math.expm1(-dt/.65)),radians(4)*dt);
  } else {
    a.pitch=pathPitch;
  }
  a.vel = V.scale(direction(a.yaw,pathPitch),a.speed);
  a.previous = a.pos;
  a.pos = V.add(a.pos,V.scale(a.vel,dt));
  a.cooldown = Math.max(0,a.cooldown-dt);
  a.burstRest = Math.max(0,a.burstRest-dt);
}

function leadVector(displacement,velocity,speed,drag=0,shooterVelocity=[0,0,0]) {
  const a=V.dot(velocity,velocity)-speed*speed, b=V.dot(displacement,velocity), c=V.dot(displacement,displacement);
  const d=b*b-a*c;
  let time = d >= 0 && a < 0 ? (-b-Math.sqrt(d))/a : Math.sqrt(c)/speed;
  if (!drag) return V.add(V.add(displacement,V.scale(velocity,time)),[0,.5*G*time*time,0]);
  let lead=displacement;
  for (let i=0;i<3;i++) {
    const airspeed=V.length(V.add(shooterVelocity,V.scale(V.unit(lead),speed)));
    const dragRate=drag*airspeed;
    const travel=Math.log1p(dragRate*time)/dragRate;
    const drift=V.add(V.scale(velocity,time),V.scale(shooterVelocity,time-travel));
    lead=V.add(V.add(displacement,drift),[0,.5*G*time*time,0]);
    const ballisticTime=V.length(lead)/speed;
    time=Math.min(3,Math.expm1(dragRate*ballisticTime)/dragRate);
  }
  return lead;
}

function projectileStep(pos,vel,dt) {
  const velocity=V.add(vel,[0,-.5*G*dt,0]);
  const rate=DRAG_AT_SEA_LEVEL*airDensityRatio(pos[1]+velocity[1]*dt*.5)*V.length(velocity);
  const decay=rate*dt;
  return {
    pos:V.add(pos,V.scale(velocity,rate>0?Math.log1p(decay)/rate:dt)),
    vel:V.add(V.scale(velocity,1/(1+decay)),[0,-.5*G*dt,0])
  };
}

function rhythmIntercept(position,velocity,turnRate,{from,inherited,drag}) {
  const displacement=V.sub(position,from);
  const targetAt=time=>{
    if (Math.abs(turnRate)<1e-5) return V.add(position,V.scale(velocity,time));
    const sweep=turnRate*time, along=Math.sin(sweep)/turnRate, across=(1-Math.cos(sweep))/turnRate;
    const [x,y,z]=velocity;
    return V.add(position,[x*along+z*across,y*time,z*along-x*across]);
  };
  let direction=V.unit(leadVector(displacement,V.sub(velocity,inherited),SHOT_SPEED,drag,inherited));
  let time=V.length(displacement)/SHOT_SPEED;
  // Correct the lead with the same drag and gravity integration as the fired round.
  for (let pass=0;pass<4;pass++) {
    let round={pos:from,vel:V.add(inherited,V.scale(direction,SHOT_SPEED))};
    const steps=Math.max(1,Math.ceil(time*40)), step=time/steps;
    for (let i=0;i<steps;i++) round=projectileStep(round.pos,round.vel,step);
    const target=targetAt(time), error=V.sub(target,round.pos);
    const along=V.dot(error,direction);
    const lateral=V.sub(error,V.scale(direction,along));
    const travel=Math.max(1,V.dot(V.sub(round.pos,from),direction));
    const targetVelocity=V.scale(V.sub(targetAt(time+.01),target),100);
    const closure=V.dot(V.sub(round.vel,targetVelocity),direction);
    direction=V.unit(V.add(direction,V.scale(lateral,1/travel)));
    time=clamp(time+along/Math.max(closure,SHOT_SPEED*.25),.001,2);
  }
  return direction;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    return state/4294967296;
  };
}

function modelMatrix(a,position = a.pos) {
  return attitude(a.yaw,a.pitch,a.roll,position);
}

function previousModelMatrix(a) {
  return attitude(...(a.previousAttitude || [a.yaw,a.pitch,a.roll]),a.previous);
}

function aircraftPointVelocity(a,point,root) {
  if (!a.attitudeDt) return a.vel;
  const previousPose=attitude(...a.previousAttitude,[0,0,0]);
  const rotation=V.sub(transform(root,point,0),transform(previousPose,point,0));
  return V.add(a.vel,V.scale(rotation,1/a.attitudeDt));
}

function formationOffset(heading,offset) {
  return transform(attitude(heading,0,0,[0,0,0]),offset,0);
}

function fighterApproach(fighter,target) {
  const delta=V.sub(target.pos,fighter.pos);
  const distance=V.length(delta), line=V.unit(delta);
  const closure=V.dot(V.sub(fighter.vel,target.vel),line);
  const alignment=V.dot(direction(fighter.yaw,fighter.pitch),line);
  return {delta,distance,closure,alignment};
}

function steerAxis(angle,velocity,target,dt,limits) {
  const distance = target-angle, accel = radians(300), speed = radians(88);
  const brakingSpeed = Math.sqrt(2*accel*Math.abs(distance));
  const nextSpeed = approach(velocity,Math.sign(distance)*Math.min(speed,brakingSpeed),accel*dt);
  const nextAngle = angle+(nextSpeed+velocity)*.5*dt;
  return [clamp(nextAngle,...limits),nextSpeed];
}

const CELEBRATIONS = [
  ['I got him!','Peguei ele!'], ['You got him!','Você pegou ele!'], ['Bogey down!','Bandido abatido!'],
  ['Scratch one!','Menos um!'], ['That’s one down!','Mais um abatido!'], ['He’s going down!','Ele está caindo!']
];
const MULTIKILL_NAMES = [
  ['krauts','Krauts','alemães'], ['bogeys','bogeys','bandidos'],
  ['enemies','enemies','inimigos'], ['adversaries','adversaries','adversários']
];
const MULTIKILL_MODELS = {
  FW190:'Fw 190s', BF109:'Bf 109s', FW190D9:'Fw 190 Doras', ME262:'Me 262 jets',
  ME163:'Me 163 Komets', ME410:'Me 410 Hornisses'
};

function radioNumberClips(count) {
  const clip=n=>`multi-number-${n}`;
  if (count<20 || count<100 && count%10===0) return [clip(count)];
  if (count<100) return [clip(count-count%10),clip(count%10)];
  if (count<1000) return [clip(Math.floor(count/100)),'multi-hundred',
    ...(count%100?radioNumberClips(count%100):[])];
  return String(count).split('').map(clip);
}
const ENEMY_CALLOUTS = [
  ['Bandits','Bandidos'], ['Enemy fighters','Caças inimigos'], ['Bogeys','Bandidos'],
  ['Enemies','Inimigos'], ['Krauts','Alemães'], ['Luftwaffe','Luftwaffe'], ['Hostiles','Hostis']
];
const ENEMY_TYPES = {
  FW190:['Focke-Wulf','Focke-Wulfs','Fw 190'],
  BF109:['Messerschmitt','Messerschmitts','Bf 109']
};
const ESCORT_TYPES = {P51D:['Mustang','P-51D Mustang'], SPITFIRE:['Spitfire','Spitfire Mk IX'],
  P47D:['Thunderbolt','P-47D Thunderbolt'], P38J:['Lightning','P-38J Lightning']};
const SPECIAL_CONTACTS = {FW190D9:['Fw 190 Dora','Fw 190 Dora'],
  ME163:['Komet rocket fighters','interceptadores Komet'], ME410:['Me 410 Hornisse','Me 410 Hornisse']};
const CLOCK_DIRECTIONS = [
  'ahead','starboard-bow','starboard-bow','starboard','starboard-quarter','starboard-quarter',
  'astern','port-quarter','port-quarter','port','port-bow','port-bow'
];
const NAUTICAL_DIRECTIONS = {
  ahead:['Dead ahead','Em frente'],
  'starboard-bow':['Starboard bow','Pela proa, a boreste'],
  starboard:['Starboard','A boreste'],
  'starboard-quarter':['Starboard quarter','Pela popa, a boreste'],
  astern:['Astern','Pela popa'],
  'port-quarter':['Port quarter','Pela popa, a bombordo'],
  port:['Port','A bombordo'],
  'port-bow':['Port bow','Pela proa, a bombordo']
};

function contactBearing(clock,mode) {
  if (mode===0) return [`contact-bearing-${clock}`,`${clock} o’clock`,`às ${clock} h`];
  if (mode===1) {
    const degrees=clock%12*30;
    return [`contact-degrees-${clock}`,`${degrees} degrees`,`a ${degrees}° relativos`];
  }
  const direction=CLOCK_DIRECTIONS[clock%12];
  return [`contact-nautical-${direction}`,...NAUTICAL_DIRECTIONS[direction]];
}

class RhythmFire {
  constructor(tapWindow=DEMO_RULES.tapWindow) {
    this.tapWindow=tapWindow;
    this.held=false;
    this.readyAt=0;
    this.earlyUntil=0;
    this.shotSide=null;
    this.shotMarker=null;
    this.burstUntil=0;
    this.reset();
  }

  reset() {
    this.target=null;
    this.side=null;
    this.progress=0;
    this.queued=false;
    this.remaining=Infinity;
    this.radius=1;
    this.overlap=false;
    this.offBeat=false;
    this.angles=null;
    this.marker=null;
  }

  get bursting() { return this.burstUntil>0; }

  get cue() { return this.remaining<=this.tapWindow; }

  advance(dt,time,side,aim,gun,wantsFire,automatic=false) {
    this.threat=aim?.threat ?? null;
    const pressed=wantsFire && !this.held;
    this.held=wantsFire;
    if (this.bursting) {
      if (gun.jam || gun.overheated || gun.ammo<=0 || turretDisabled(gun) ||
          (!wantsFire && time>=this.burstUntil)) {
        this.endBurst(time,gun.heat);
        return false;
      }
      if (aim) {
        this.angles=aim.angles;
        this.marker=aim.marker;
      }
      return true;
    }
    this.cooling=time<this.readyAt || gun.overheated || gun.cooldown>0;
    if (!aim || gun.jam || gun.ammo<=0) {
      this.reset();
      return false;
    }
    const distance=clamp(aim.range/DEFENSIVE_RANGE,0,1);
    const duration=lerp(.64,1.24,distance);
    const paused=this.cooling || aim.eligible===false;
    if (paused || this.target!==aim.id || this.side!==side || this.progress===1) {
      this.reset();
      this.target=aim.id;
      this.side=side;
    } else {
      this.progress=Math.min(1,this.progress+dt/duration);
    }
    this.remaining=paused?Infinity:(1-this.progress)*duration;
    this.angles=aim.angles;
    this.marker=aim.marker;
    this.offBeat=pressed && !paused && !this.cue;
    if ((wantsFire || automatic) && this.cue) this.queued=true;
    this.overlap=this.progress===1 && this.queued;
    if (this.progress===1 && !this.overlap) {
      this.progress=0;
      this.remaining=duration;
    }
    this.radius=this.overlap?1:1.16+lerp(.56,2.09,distance)*(1-this.progress);
    return this.overlap || this.offBeat;
  }

  penalize(time) {
    this.earlyUntil=this.readyAt=time+1;
    this.reset();
    this.cooling=true;
  }

  fired(time) {
    this.shotSide=this.side;
    this.shotMarker=this.marker;
    this.burstUntil=time+2;
    this.overlap=false;
    this.queued=false;
  }

  endBurst(time,heat) {
    this.burstUntil=0;
    this.readyAt=time+.40+heat*.60;
    this.reset();
    this.cooling=true;
  }
}

class Mission {
  constructor(cabin,sound,seed,rules=DEMO_RULES) {
    this.cabin=cabin; this.sound=sound; this.random=seededRandom(seed);
    this.rules=rules;
    this.jamRandom=seededRandom(seed ^ 0x6a09e667);
    this.time=0; this.wave=0; this.stage=1; this.nextWave=0; this.kills=0; this.escortKills=0;
    this.stageBonus=0; this.priorWingLosses=0; this.priorEscortLosses=0;
    this.stageReport=null; this.bombs=[];
    this.killPoints=0; this.hitPoints=0; this.multikillPoints=0; this.killSeries=[];
    this.integrity=100; this.shake=0; this.lastImpact=null;
    this.enemyImpacts=[];
    this.side=1; this.stationSince=0; this.cross=null; this.command=[0,0]; this.viewCommand=[0,0]; this.warning=''; this.blockTone=false;
    this.guns=Object.fromEntries(GUN_POSTS.map(s => [s,{yaw:0,pitch:POST_REST_PITCH[s]??0,rangeYards:400,
      yawRate:0,pitchRate:0,recoil:0,flash:0,belt:0,feedRemaining:0,cases:[],heat:0,overheated:false,jam:null,
      ammo:MAX_AMMO,cooldown:0,clearJamAt:0,directHits:0,ai:{command:[0,POST_REST_PITCH[s]??0],senseAt:0,reactAt:0,
        target:null,pending:null,burst:0,rest:.2,error:[0,0]}}]));
    this.triggerHeld=false; this.bullets=[]; this.tracerRemnants=[]; this.effects=[]; this.groups=[]; this.sequence=0;
    this.player=aircraft('player','B17G',[0,MISSION_ALTITUDE,0],0,86);
    this.player.callsign=BOMBER_HANGAR_ROSTER.B17G[0];
    this.flightInstruments=new FlightInstruments(this.player);
    this.evasion={order:null,next:0,count:0};
    this.formSquadron();
    this.history=[];
    this.crewRandom=seededRandom(seed ^ 0x3c6ef372);
    this.radio=[]; this.radioUntil=0;
    const radioRandom=seededRandom(seed ^ 0xbb67ae85);
    this.radioVariants={enemy:Math.floor(radioRandom()*ENEMY_CALLOUTS.length),
      escort:Math.floor(radioRandom()*2), bearing:Math.floor(radioRandom()*3), multi:0};
    this.telemetry={shots:0,blocked:0,missed:0,playerHits:0,ownHits:0,enemyHits:0,enemyTracers:0,escortTracers:0,wingHits:0,escortHits:0,jams:0};
    this.spawnWave();
    for (const e of this.escorts) this.contact([e],true);
  }

  get wingLosses() { return this.priorWingLosses+this.wingmen.filter(a=>a.hp<=0).length; }

  get escortLosses() { return this.priorEscortLosses+this.escorts.filter(a=>a.hp<=0).length; }

  get lossPoints() { return this.wingLosses*WING_LOSS_POINTS+this.escortLosses*ESCORT_LOSS_POINTS; }

  get score() { return this.killPoints+this.hitPoints+this.multikillPoints+this.stageBonus-this.lossPoints; }
  get stageHour() { return MISSION_START_HOUR+(this.stage-1)*STAGE_HOURS; }
  get timeLapse() {
    const start=this.stageReport?.timeLapseAt;
    return start===undefined?0:clamp((this.time-start)/STAGE_TIME_LAPSE,0,1);
  }
  get missionHour() { return this.stageHour+STAGE_HOURS*smooth(this.timeLapse); }

  get bombers() { return [this.player,...this.wingmen.filter(a=>a.hp>0)]; }

  get ammo() { return this.guns[this.side].ammo; }

  get enemies() { return this.groups.flatMap(g => g.members).filter(a => a.hp>0); }

  formSquadron() {
    const {pos,yaw}=this.player;
    const position=offset=>V.add(pos,formationOffset(yaw,offset));
    this.wingmen=Array.from({length:this.stage+1},(_,i)=>{
      const row=Math.floor(i/2), right=i%2===1;
      const slot=[(right?73:-70)+(right?1:-1)*row*50,(right?13:-9)+row*4,(right?-76:-59)-row*62];
      const id=this.stage===1?(right?'wing-high':'wing'):`wing-${this.stage}-${i+1}`;
      const bomber=aircraft(id,i===0?'B24J':'B17G',position(slot),yaw,86);
      bomber.slot=slot;
      bomber.hp=100;
      bomber.callsign=i===0?LIBERATOR_CALLSIGNS[(this.stage-1)%LIBERATOR_CALLSIGNS.length]:
        FORTRESS_CALLSIGNS[((this.stage-1)*3+i-1)%FORTRESS_CALLSIGNS.length];
      return bomber;
    });
    this.escorts=Array.from({length:this.stage+1},(_,i)=>{
      const right=i%2===1, row=Math.floor(i/2);
      const replacements=Math.floor(this.stage/2);
      const key=i>=this.stage+1-replacements?(this.stage===2 || (this.stage-i)%2===0?'P47D':'P38J'):
        i===1?'SPITFIRE':'P51D';
      const id=this.stage===1?(right?'spitfire':'mustang'):`escort-${this.stage}-${i+1}`;
      const escort=aircraft(id,key,position([(right?115:-84)+(right?1:-1)*row*52,
        (right?48:38)+row*12,(right?-45:-67)-row*36]),yaw+(right?-.03:.03),115);
      if (key==='P47D') {
        const index=this.stage-2+i-(this.stage+1-replacements);
        escort.livery=P47_LIVERY_ORDER[index%P47_LIVERY_ORDER.length];
      }
      escort.offset=[(right?108:-82)+(right?1:-1)*row*46,42+row*12,-65-row*36];
      escort.mode='cover';
      escort.hp=2;
      return escort;
    });
  }

  fightersPerGroup(waveInStage,stage=this.stage) {
    const base=2+(waveInStage-1)%3;
    return Math.round(base*(2*stage+3)/5);
  }

  completeStage() {
    if (this.stageReport) return;
    const bombers=this.bombers, escorts=this.escorts.filter(plane=>plane.hp>0).length;
    const scoreBonus=bombers.length*BOMBER_SCORE_BONUS+escorts*ESCORT_SCORE_BONUS;
    const repairRate=Math.min(REPAIR_CAP,bombers.length*BOMBER_REPAIR_RATE+escorts*ESCORT_REPAIR_RATE);
    const repair=Math.round((100-this.integrity)*repairRate/10)/10;
    this.stageBonus+=scoreBonus;
    this.stageReport={wave:this.wave,stage:this.stage+1,bombers,escorts,scoreBonus,repairRate,repair,
      before:this.integrity,after:this.integrity+repair,index:0,nextRelease:this.time+.4,ready:false,
      releasing:null};
    this.groups=[];
    this.bullets=[];
    this.tracerRemnants=[];
    this.evasion.order=null;
    this.rhythm=this.rhythm?new RhythmFire(this.rules.tapWindow):null;
    this.closeCombatRadio();
  }

  advanceBombRun(dt) {
    const report=this.stageReport;
    if (report.ready) return;
    if (this.radio.length && this.time>=this.radioUntil) {
      this.broadcast(this.radio.shift());
      report.nextRelease=Math.max(report.nextRelease,this.radioUntil);
    }
    if (this.call?.kill && this.time<this.radioUntil) {
      report.nextRelease=Math.max(report.nextRelease,this.radioUntil);
    }
    this.flyBomberElement(dt);
    for (const bomb of this.bombs) {
      bomb.velocity[1]-=G*dt;
      bomb.pos=V.add(bomb.pos,V.scale(bomb.velocity,dt));
    }
    this.bombs=this.bombs.filter(bomb=>this.time-bomb.releasedAt<5);
    if (this.time<report.nextRelease) return;
    const bomber=report.releasing?.bomber || report.bombers[report.index];
    if (!bomber) {
      report.timeLapseAt??=this.time;
      report.ready=this.timeLapse===1;
      return;
    }
    const release=report.releasing??={bomber,count:0,startedAt:this.time};
    const row=release.count++;
    const pose=modelMatrix(bomber);
    const local=[row%2===0?-.38:.38,-1.88,(row%4<2?.65:-.65)];
    this.bombs.push({pos:transform(pose,local),velocity:[...bomber.vel],yaw:bomber.yaw,releasedAt:this.time});
    if (release.count<BOMB_LOADS[bomber.key]) {
      report.nextRelease=this.time+.095;
      return;
    }
    const [callsign,name]=bomber.callsign;
    const type=bomber.key==='B24J'?'B-24':'B-17';
    this.broadcast({en:`${type} ${name}, bombs away!`,pt:`${type} ${name}, bombas lançadas!`,
      clips:[`bomber-${callsign}`,'bombs-0']});
    report.lastRelease=release;
    report.releasing=null;
    report.index++;
    report.nextRelease=this.radioUntil+.15;
  }

  startNextStage() {
    const report=this.stageReport;
    if (!report?.ready) return false;
    this.priorWingLosses=this.wingLosses;
    this.priorEscortLosses=this.escortLosses;
    this.integrity=report.after;
    this.stage=report.stage;
    this.stageReport=null;
    this.bombs=[];
    this.history=[];
    this.call=null;
    this.radio=[];
    this.radioUntil=0;
    this.evasion.next=this.time;
    this.nextEscortDecision=this.time;
    this.cross=null;
    for (const gun of Object.values(this.guns)) {
      Object.assign(gun,{ammo:MAX_AMMO,heat:0,overheated:false,jam:null,clearJamAt:0,cooldown:0,flash:0,recoil:0,
        cases:[],focusedBurst:null,ai:{...gun.ai,senseAt:this.time,target:null,pending:null,burst:0,rest:.2}});
    }
    this.acquirePost(turretDisabled(this.guns[this.side])?
      GUN_POSTS.find(side=>!turretDisabled(this.guns[side])) ?? this.side:this.side);
    this.formSquadron();
    this.spawnWave();
    for (const escort of this.escorts) this.contact([escort],true);
    return true;
  }

  queueCall(call,priority = false) {
    if (priority) this.radio.unshift(call);
    else this.radio.push(call);
  }

  broadcast(call) {
    this.call=call;
    const duration=call.clips?.length?(this.sound.radioCall(call.en,{clips:call.clips}) || 0):0;
    this.radioUntil=this.time+Math.max(call.en.length>32?3.6:2.1,duration+.16);
  }

  gunAlert(call) {
    this.sound.playFrameBlock();
    // Keep an audible call and its caption together until the call ends.
    if (this.call?.clips?.length && this.time<this.radioUntil) this.queueCall(call,true);
    else this.broadcast(call);
  }

  closeCombatRadio() {
    this.radio=this.radio.filter(call=>call.kill);
    this.updateKillCalls(true);
    if (!this.call?.kill || this.time>=this.radioUntil) {
      this.sound.endRadio?.();
      this.radioUntil=this.time;
      if (this.radio.length) this.broadcast(this.radio.shift());
    }
  }

  contact(group,ally = false) {
    const a=group[0], count=group.length;
    const delta=inversePoint(modelMatrix(this.player),a.pos);
    const rel=Math.atan2(delta[0],delta[2]);
    const clock=(Math.round(rel*6/Math.PI)+12)%12 || 12;
    const [height,heightPt]=delta[1]>32?['high','acima']:delta[1]<-32?['low','abaixo']:['level','no mesmo nível'];
    const [bearing,enBearing,ptBearing]=contactBearing(clock,this.radioVariants.bearing++%3);
    const tail=`${enBearing}, ${height}!`, tailClip=`${bearing}-${height}`;
    if (ally) {
      const variant=this.radioVariants.escort++%2, [name,namePt]=ESCORT_TYPES[a.key];
      const line=variant===0?`Friendly ${name}!`:`${name} escort in sight!`;
      this.queueCall({en:`${line} ${tail}`,pt:`Escolta! ${namePt}, ${ptBearing}, ${heightPt}.`});
      return;
    }
    if (a.key==='ME262') {
      const countWord=['','One','Two','Three','Four','Five'][count];
      this.queueCall({en:`${countWord} Me 262 ${count===1?'jet':'jets'}! ${tail}`,
        pt:`${count} × Me 262 a jato! ${ptBearing}, ${heightPt}.`,clips:[`jet-contact-${count}`,tailClip]});
      return;
    }
    if (SPECIAL_CONTACTS[a.key]) {
      const [en,pt]=SPECIAL_CONTACTS[a.key];
      this.queueCall({en:`${en}! ${tail}`,pt:`${pt}! ${ptBearing}, ${heightPt}.`,
        clips:[`contact-${a.key}`,tailClip]});
      return;
    }
    const variant=this.radioVariants.enemy++%ENEMY_CALLOUTS.length;
    const [singular,plural,namePt]=ENEMY_TYPES[a.key];
    const numbers=['','One','Two','Three','Four'];
    const [prefix,prefixPt]=ENEMY_CALLOUTS[variant];
    const en=`${prefix}! ${numbers[count] ?? count} ${count===1?singular:plural}! ${tail}`;
    this.queueCall({en,pt:`${prefixPt}! ${count} × ${namePt}, ${ptBearing}, ${heightPt}.`,
      clips:[count>4?`reinforcements-${a.key}`:`contact-approach-${variant}-${a.key}-${count}`,tailClip]});
  }

  spawnWave(forcedSize) {
    this.wave++;
    const waveInStage=(this.wave-1)%WAVES_PER_STAGE+1;
    const size=forcedSize ?? this.fightersPerGroup(waveInStage);
    const tactics=FIGHTER_WAVES[(waveInStage-1)%FIGHTER_WAVES.length];
    for (const [index,tactic] of tactics.entries()) {
      const side=index===0?1:-1;
      const regular=(this.wave+(side<0 ? 1:0))%2 ? 'FW190' : 'BF109';
      const doraWave=waveInStage===3 || (this.stage>=4 && waveInStage===6) ||
        (this.stage>=7 && waveInStage===10);
      const key=regular==='FW190' && this.stage>=2 && doraWave?'FW190D9':regular;
      this.spawnFighterGroup(key,tactic,side,size);
    }
    const jets=jetEncounterSize(this.stage,waveInStage);
    if (jets) this.spawnFighterGroup('ME262','jet',(this.stage+waveInStage)%2?1:-1,jets);
    if (this.stage===1 && waveInStage===6) this.spawnFighterGroup('ME410','hornisse',-1,2);
    if (this.stage>=2 && (waveInStage===4 || (this.stage>=5 && waveInStage===8))) {
      this.spawnFighterGroup('ME163','komet',1,this.stage>=4?2:1);
    }
    this.nextWave=this.time+this.rules.waveInterval;
  }

  spawnFighterGroup(key,tactic,side,size) {
    const {entry:[lateral,high,ahead],speed,lead}=FIGHTER_PASSES[tactic];
    const patrol=formationOffset(this.player.yaw,[side*lateral,high,ahead]);
    const waiting=V.add(this.player.pos,patrol);
    const target=this.pickBomber(waiting,tactic,side,null);
    const intercept=V.sub(V.add(target.pos,V.scale(target.vel,lead)),waiting);
    const heading=Math.atan2(intercept[0],intercept[2]);
    const g={side,tactic,target,members:[],stage:'attack',stageAge:0,born:this.time,passes:0};
    for (let i=0;i<size;i++) {
      const stagger=formationOffset(heading,[-side*i*24,i*5,-i*37]);
      const a=aircraft(++this.sequence,key,V.add(waiting,stagger),heading,speed-12+i);
      a.slot=i; a.hp=2; a.spawnWave=this.wave; g.members.push(a);
    }
    this.groups.push(g);
    this.contact(g.members);
  }

  pickBomber(from,tactic,side,group) {
    const candidates=this.bombers.map(a=>{
      const approaches=this.groups.filter(g=>g!==group && g.target===a && g.stage==='attack').length;
      const recent=Math.max(0,15-(this.time-(a.lastTargeted ?? -30)));
      const position=V.sub(a.pos,from);
      const range=V.length(position);
      const headOn=(tactic==='head-on' || tactic==='low-front') && a===this.player ? -72 : 0;
      const exposed=a===this.player ? 0 : -48;
      const damaged=a===this.player ? 100-this.integrity : 100-a.hp;
      const sameFlank=a.slot?.[0]*side>0 ? -24 : 0;
      return {a,cost:range+approaches*210+recent*7+headOn+exposed-damaged*.6+sameFlank};
    });
    const target=candidates.reduce((a,b)=>a.cost<b.cost?a:b).a;
    target.lastTargeted=this.time;
    return target;
  }

  targetImminence(a,g) {
    const approach=fighterApproach(a,g.target);
    return approach.distance/Math.max(28,approach.closure)+(1-approach.alignment)*8;
  }

  assignEscorts() {
    const tracks=this.groups.flatMap(g=>g.members.filter(a=>a.hp>0).map(a=>({a,g,
      eta:g.stage==='attack' && !a.breakaway ? this.targetImminence(a,g) : Infinity})));
    const assigned=new Set(), protectedBombers=new Set();
    for (const e of this.escorts) {
      if (e.hp<=0) continue;
      const available=[];
      for (const t of tracks) {
        if (assigned.has(t.a.id)) continue;
        const offset=V.sub(t.a.pos,e.pos), range=V.length(offset);
        const pursuing=e.target===t.a && this.time<=e.pursuitUntil && range<940 &&
          V.length(V.sub(t.a.pos,this.player.pos))<1650;
        if (t.eta>=17 && !pursuing) continue;
        const turn=1-V.dot(V.unit(offset),direction(e.yaw,e.pitch));
        const cost=Math.min(t.eta,14)+range/440+turn*1.3+(protectedBombers.has(t.g.target.id)?5:0)
          -(pursuing?4.3:0);
        available.push({...t,cost});
      }
      const choice=available.sort((a,b)=>a.cost-b.cost)[0];
      if (choice) {
        if (e.target!==choice.a) e.pursuitUntil=this.time+9;
        e.target=choice.a; e.protected=choice.g.target.id; e.mode='intercept';
        assigned.add(choice.a.id);
        protectedBombers.add(choice.g.target.id);
      } else {
        if (e.mode==='intercept') e.mode='return';
        e.target=null; e.protected=null;
      }
    }
  }

  pilotShot(a,target,team,trackThreat=false) {
    const matrix=modelMatrix(a);
    // The visual muzzle uses the original model centerline; wing emitters alternate.
    const wingGuns=['P51D','SPITFIRE','FW190','FW190D9','P47D'].includes(a.key);
    const muzzle=a.key==='ME262'?[(a.rounds%2?1:-1)*.24,.32,4.36]:
      wingGuns?[(a.rounds%2?1:-1)*(a.key==='FW190'?1.35:1.95),-.10,.75]:[0,.17,3.15];
    const from=transform(matrix,muzzle);
    const d=V.sub(target.pos,from), distance=V.length(d);
    const escort=team==='escort';
    const range=escort?600:ENEMY_GUN_RANGE;
    const cone=escort?radians(13):ENEMY_FIRE_CONE;
    if (distance<50 || distance>(trackThreat?range+330:range) || (!trackThreat && a.cooldown>0)) return;
    const drag=DRAG_AT_SEA_LEVEL*airDensityRatio(from[1]);
    const inherited=aircraftPointVelocity(a,muzzle,matrix);
    const relative=V.sub(target.vel,inherited);
    const aim=V.unit(leadVector(d,relative,FIGHTER_SHOT_SPEED,drag,inherited));
    const forward=direction(a.yaw,a.pitch);
    const alignment=V.dot(aim,forward);
    if (trackThreat) {
      const closing=-V.dot(relative,d)/distance;
      const excess=Math.max(0,distance-range);
      const rangeTime=excess===0?0:closing>0?excess/closing:Infinity;
      const angleGap=Math.max(0,Math.acos(clamp(alignment,-1,1))-cone);
      const aimTime=angleGap/.45;
      const eta=Math.max(rangeTime,aimTime,a.cooldown,a.burst?0:a.burstRest);
      if (eta<=THREAT_LOOKAHEAD && (!a.threat || eta<a.threat.eta)) a.threat={eta,target:target.id};
    }
    if (a.cooldown>0 || distance>range || alignment<Math.cos(cone)) return;
    if (!a.burst) {
      if (a.burstRest>0) return;
      a.burst=3+Math.floor(this.random()*4);
      a.burstBias=[(this.random()-.5)*.026,(this.random()-.5)*.021,0];
    }
    const jitter=escort?.018:.042;
    const spread=V.add(a.burstBias,[(this.random()-.5)*jitter,(this.random()-.5)*jitter,0]);
    // Convergence assist is deliberately small; pilots must put the guns on the target.
    const bore=V.unit(V.mix(forward,aim,escort?.89:.83));
    const scattered=V.unit(V.add(bore,transform(matrix,spread,0)));
    const tracer=a.rounds++%2===0;
    this.bullets.push({pos:from,previous:from,launch:from,vel:V.add(inherited,V.scale(scattered,FIGHTER_SHOT_SPEED)),
      team,life:1.35,owner:a.id,tracer});
    this.playGunAt(from,inherited);
    if (tracer) this.telemetry[escort?'escortTracers':'enemyTracers']++;
    a.cooldown=.098+this.random()*.05;
    if (--a.burst===0) a.burstRest=(escort?.48:.72)+this.random()*.65;
    return true;
  }

  flyBomberElement(dt) {
    const player=this.player, director=this.evasion;
    if (director.order && this.time>=director.order.until) {
      director.order=null;
      director.next=this.time+12;
    }
    if (!director.order && this.time>=director.next) {
      director.next=this.time+.16;
      const candidates=this.groups.flatMap(g=>g.stage==='attack'?g.members.flatMap(a=>{
        if (a.hp<=0 || a.breakaway) return [];
        const p=fighterApproach(a,g.target);
        const relative=inversePoint(modelMatrix(player),a.pos);
        const eta=p.distance/Math.max(1,p.closure);
        const frontal=relative[2]>0 && Math.abs(relative[0])<relative[2]*.95;
        if (p.distance>1020 || p.distance<220 || p.closure<48 || p.alignment<.88 || eta>5.2) return [];
        return [{eta,relative,frontal,tactic:g.tactic}];
      }):[]).sort((a,b)=>a.eta-b.eta);
      const threat=candidates[0];
      if (threat) {
        // Lead-crew doctrine favors a small turn made by the entire formation.
        const approachSide=Math.sign(threat.relative[0]) || (director.count%2===0?1:-1);
        const turnSide=threat.frontal?approachSide:-approachSide;
        const offset=radians(threat.frontal?20:13)*turnSide;
        const heading=clamp(player.yaw+offset,-radians(24),radians(24));
        director.order={heading,
          altitude:player.pos[1]-(threat.frontal?27:0),until:this.time+(threat.frontal?10:7.5),
          frontal:threat.frontal};
        director.count++;
      }
    }
    const order=director.order;
    const course=order?.heading ?? clamp(-player.pos[0]/2100,-radians(10),radians(10));
    const ahead=V.scale(direction(course,0),900);
    const target=[player.pos[0]+ahead[0],order?.altitude ?? MISSION_ALTITUDE,player.pos[2]+ahead[2]];
    // The formation trades airspeed for a climb, and banks add drag.
    const speed=FLIGHT.B17G.cruise+(order?.frontal?4:0)-player.climb*.95-20*(1-Math.cos(player.roll));
    const formationClimb=altitudeValue(B17_FORMATION_CLIMB,player.pos[1]);
    fly(player,target,speed,dt,{bank:18,climb:formationClimb,descent:4.3});
    this.flightInstruments.update(player,dt);

    for (const wing of this.wingmen) {
      if (wing.hp<=0) continue;
      const expected=V.add(player.pos,formationOffset(player.yaw,wing.slot));
      const error=V.sub(expected,wing.pos), turn=player.turnRate;
      const rotationVelocity=formationOffset(player.yaw,[turn*wing.slot[2],0,-turn*wing.slot[0]]);
      const correction=[clamp(error[0]*.24,-14,14),0,clamp(error[2]*.24,-14,14)];
      const velocity=V.add(V.add([player.vel[0],0,player.vel[2]],rotationVelocity),correction);
      const heading=Math.atan2(velocity[0],velocity[2]);
      const ahead=V.scale(direction(heading,0),360);
      const follow=[wing.pos[0]+ahead[0],expected[1]+player.climb/.42,wing.pos[2]+ahead[2]];
      const climb=wing.key==='B17G'?altitudeValue(B17_FORMATION_CLIMB,wing.pos[1])+.35:3;
      fly(wing,follow,Math.hypot(velocity[0],velocity[2],player.climb),dt,
        {bank:21,climb,descent:5,turnRate:turn});
    }
  }

  updateFlight(dt) {
    this.flyBomberElement(dt);
    for (const g of this.groups) {
      g.stageAge+=dt;
      const living=g.members.filter(a=>a.hp>0);
      const lead=living[0];
      if (!lead) continue;
      const profile=FIGHTER_PASSES[g.tactic];
      if (g.target.hp<=0) g.target=this.pickBomber(lead.pos,g.tactic,g.side,g);
      if (g.stage==='attack' && living.every(a=>a.breakaway)) {
        g.stage='egress'; g.stageAge=0; g.passes++;
      } else if (g.stage==='egress' && g.stageAge>=3.5) {
        g.stage=g.passes>=(profile.passes ?? Infinity)?'leave':'regroup'; g.stageAge=0;
        if (g.stage==='regroup') g.target=this.pickBomber(lead.pos,g.tactic,g.side,g);
      } else if (g.stage==='regroup' && (g.stageAge>15 || V.length(V.sub(this.fighterRally(g,lead),lead.pos))<205)) {
        g.stage=g.passes>=2?'leave':'attack'; g.stageAge=0;
        for (const a of living) a.breakaway=null;
      }
      for (const a of living) {
        a.threat=null;
        let aim, speed;
        const target=g.target;
        if (g.stage==='attack' || g.stage==='egress') {
          const pass=fighterApproach(a,target);
          if (!a.breakaway && (pass.distance<profile.breakRange || g.stageAge>17 ||
              (g.stageAge>4 && pass.distance<profile.breakRange+150 && pass.closure<0))) {
            const [out,drop]=profile.peel;
            const [x,,z]=formationOffset(a.yaw,[g.side*out,0,580]);
            a.breakaway={x,z,height:a.pos[1]+drop};
            a.burst=0;
          }
          if (a.breakaway) {
            const {x,z,height}=a.breakaway;
            aim=[a.pos[0]+x,height,a.pos[2]+z];
            speed=Math.max(161,profile.speed);
          } else {
            const trim=a.slot-(g.members.length-1)/2;
            const separation=clamp((pass.distance-410)/290,0,1);
            const height=g.tactic==='low-stern' ? -180*clamp((pass.distance-605)/100,0,1) : 0;
            const offset=formationOffset(target.yaw,[g.side*trim*34*separation,
              height+trim*5*separation,-trim*22*separation]);
            const leadSeconds=clamp(pass.distance/(pass.closure>60?pass.closure:220),.24,2.8);
            const atGunRange=leadVector(pass.delta,V.sub(target.vel,a.vel),FIGHTER_SHOT_SPEED);
            const intercept=V.add(target.pos,V.scale(target.vel,leadSeconds));
            aim=V.add(V.mix(V.add(a.pos,atGunRange),intercept,separation),offset);
            speed=profile.speed;
            if (!this.pilotShot(a,target,'enemy',true)) {
              this.escorts.some(e=>e.hp>0 && this.pilotShot(a,e,'enemy',true));
            }
          }
        } else if (g.stage==='regroup') {
          aim=this.fighterRally(g,a);
          speed=Math.max(155,profile.speed);
        } else {
          aim=V.add(a.pos,profile.passes ? V.scale(direction(a.yaw,0),1800) :
            formationOffset(target.yaw,[g.side*1800,72,-420]));
          speed=profile.passes?profile.speed:158;
        }
        if (a.key==='ME163' && a.breakaway) {
          // After the powered intercept, depart in a descending glide.
          aim[1]=a.pos[1]-160;
          fly(a,aim,125,dt,{climb:0,descent:22});
        } else fly(a,aim,speed,dt);
      }
    }
    if (this.time>=(this.nextEscortDecision ?? 0)) {
      this.assignEscorts();
      this.nextEscortDecision=this.time+.27;
    }
    for (const e of this.escorts) {
      if (e.hp<=0) continue;
      if (e.target?.hp>0) {
        const d=V.sub(e.target.pos,e.pos), range=V.length(d);
        const lead=leadVector(d,V.sub(e.target.vel,e.vel),FIGHTER_SHOT_SPEED);
        const intercept=V.add(e.target.pos,V.scale(e.target.vel,clamp(range/250,.32,2.8)));
        const aim=V.mix(V.add(e.pos,lead),intercept,clamp((range-405)/300,0,1));
        // Reduce closure near the target so the escort does not repeatedly overshoot.
        fly(e,aim,clamp(e.target.speed+(range-230)*.08,94,186),dt);
        this.pilotShot(e,e.target,'escort');
      } else {
        const cover=V.add(this.player.pos,formationOffset(this.player.yaw,e.offset));
        const delta=V.sub(cover,e.pos);
        if (V.length(delta)<165) e.mode='cover';
        const ahead=[e.mode==='cover'?Math.sin(this.time*.23)*95:0,0,120];
        const aim=V.add(cover,formationOffset(this.player.yaw,ahead));
        const along=V.dot(delta,direction(this.player.yaw,0));
        fly(e,aim,this.player.speed+clamp(along*.10,-12,44),dt);
      }
    }
    this.groups=this.groups.filter(g=>g.members.some(a=>a.hp>0) && this.time-g.born<65 &&
      !(g.stage==='leave' && g.stageAge>9));
    if (this.wave%WAVES_PER_STAGE===0) {
      if (!this.enemies.length || this.time>=this.nextWave) this.completeStage();
    } else if (this.time>=this.nextWave || (!this.groups.length && this.time>this.nextWave-16)) this.spawnWave();
  }

  fighterRally(g,a) {
    const [lateral,height,ahead]=FIGHTER_PASSES[g.tactic].entry;
    const offset=formationOffset(g.target.yaw,[g.side*(lateral+a.slot*26),height+a.slot*6,ahead-a.slot*36]);
    return V.add(V.add(g.target.pos,V.scale(g.target.vel,2)),offset);
  }

  audioListener(root) {
    const gun=this.guns[this.side], sight=this.cabin.sightLine(this.side,gun.yaw,gun.pitch);
    return {
      position:transform(root,sight.eye),
      velocity:aircraftPointVelocity(this.player,sight.eye,root),
      right:transform(root,V.unit(V.cross(sight.up??UP,sight.forward)),0),
      soundSpeed:SEA_LEVEL_SOUND_SPEED*Math.sqrt(instrumentAir(this.player.pos[1]).temperatureRatio)
    };
  }

  playGunAt(position,velocity,root=modelMatrix(this.player)) {
    const {distance,pan,doppler}=spatialFlightAudio(position,velocity,this.audioListener(root));
    this.sound.playFighterShot(distance,pan,doppler);
  }

  updateEnemyAudio() {
    if (!this.sound.ctx) return;
    const listener=this.audioListener(modelMatrix(this.player));
    const contacts=this.enemies.filter(a=>a.key!=='ME163' || !a.breakaway);
    this.sound.syncFighterEngines(contacts.map(({id,key,pos,vel,speed})=>
      ({id,key,speed,...spatialFlightAudio(pos,vel,listener)})));
  }

  observeTrigger(wantsFire) {
    this.triggerHeld=wantsFire;
    const gun=this.guns[this.side];
    if (!wantsFire && !this.cross && !gun.clearJamAt && gun.jam==='release') gun.jam='switch';
  }

  nextPost() {
    return GUN_POSTS.find(side=>side!==this.side && this.guns[side].jam==='return') ??
      GUN_POSTS[(GUN_POSTS.indexOf(this.side)+1)%GUN_POSTS.length];
  }

  acquirePost(to) {
    const gun=this.guns[to];
    this.side=to;
    this.stationSince=this.time;
    this.command=[gun.yaw,gun.pitch];
    this.viewCommand=this.command;
    this.warning='';
    this.blockTone=false;
  }

  selectPost(to,wantsFire=this.triggerHeld) {
    if (this.cross || this.rhythm?.bursting || !this.integrity || to===this.side) return false;
    this.observeTrigger(wantsFire);
    this.finishTransfer(this.side,to);
    return true;
  }

  finishTransfer(from,to) {
    const leaving=this.guns[from], arriving=this.guns[to];
    if (leaving.jam==='switch') leaving.jam='return';
    if (arriving.jam==='return') arriving.jam=null;
    this.acquirePost(to);
  }

  beginCross(wantsFire=this.triggerHeld,to=this.nextPost()) {
    if (this.cross || this.rhythm?.bursting || !this.integrity || to===this.side) return;
    this.observeTrigger(wantsFire);
    this.cross={from:this.side,to,duration:crossDuration(this.side,to),elapsed:0,command:this.viewCommand};
  }

  advanceGun(dt,human,crew=false) {
    const assisted=human && this.rhythm?.angles;
    const sway = human ? [Math.sin(this.time*8.7)*(assisted ? .018 : .0023),
      Math.sin(this.time*6.3+.4)*(assisted ? .013 : .0031)] : [0,0];
    for (const side of GUN_POSTS) {
      const g=this.guns[side], active=side===this.side && !this.cross;
      if (!turretDisabled(g) && (!human || side!==this.side || !this.cross)) {
        const [yawLimit,pitchLimit]=POST_LIMITS[side];
        const command=active && (human || !crew) ? assisted || (this.rhythm && crew?g.ai.command:this.command) :
          crew ? g.ai.command : [0,POST_REST_PITCH[side]??0];
        const yaw=command[0]+(active?sway[0]:0);
        const pitch=clamp(command[1]+(active?sway[1]:0),...pitchLimit);
        if (active && assisted && (this.rhythm.overlap || this.rhythm.bursting || this.rhythm.offBeat)) {
          // Use the settled lead for the shot and for the visible sight in the same step.
          g.yaw=isSperryPost(side)?wrapAngle(command[0]):clamp(command[0],...yawLimit);
          g.pitch=clamp(command[1],...pitchLimit);
          g.yawRate=g.pitchRate=0;
        } else {
          if (isSperryPost(side)) {
            const nearest=g.yaw+wrapAngle(yaw-g.yaw);
            [g.yaw,g.yawRate]=steerAxis(g.yaw,g.yawRate,nearest,dt,[-Infinity,Infinity]);
            g.yaw=wrapAngle(g.yaw);
          } else {
            [g.yaw,g.yawRate]=steerAxis(g.yaw,g.yawRate,clamp(yaw,...yawLimit),dt,yawLimit);
          }
          [g.pitch,g.pitchRate]=steerAxis(g.pitch,g.pitchRate,pitch,dt,pitchLimit);
        }
      }
      g.cooldown=g.cooldown<=dt+1e-9?0:g.cooldown-dt;
      if (g.clearJamAt && this.time>=g.clearJamAt) {
        g.jam=null;
        g.clearJamAt=0;
      }
      g.heat=Math.max(0,g.heat-dt*HEAT_LOSS_PER_SECOND);
      if (g.overheated && g.heat<=HEAT_READY) g.overheated=false;
      g.recoil=Math.max(0,g.recoil-dt*.37);
      g.flash=Math.max(0,g.flash-dt);
      g.feedRemaining=Math.max(0,g.feedRemaining-dt/BELT_FEED_TIME);
      for (const shell of g.cases) advanceSpentCase(shell,dt);
      g.cases=g.cases.filter(shell=>shell.age<CASE_LIFETIME);
    }
    if (this.cross) {
      this.cross.elapsed+=dt;
      if (this.cross.elapsed+1e-8>=this.cross.duration/2) this.side=this.cross.to;
      if (this.cross.elapsed+1e-8>=this.cross.duration) {
        this.finishTransfer(this.cross.from,this.cross.to);
        this.cross=null;
      }
    }
  }

  firingLock(guns,side,command,human) {
    if (human && this.cross) return TRANSFER_LOCK;
    const active=this.guns[side];
    if (active.jam) return active.jam==='release'?JAM_RELEASE_LOCK:JAM_TRANSFER_LOCK;
    if (active.overheated) return OVERHEAT_LOCK;
    if ((isWaistPost(side) && command[1]<WAIST_SILL_LIMIT) ||
        guns.every(gun=>this.cabin.blocked(gun))) return FRAME_LOCK;
    if (!isSperryPost(side) && (postAimRatio(side,command)>=1 ||
        postAimRatio(side,[active.yaw,active.pitch])>=.9997)) return TRAVEL_LOCK;
    return '';
  }

  crewBarrelClear(gun) {
    const end=V.add(gun.muzzle,V.scale(gun.direction,DEFENSIVE_RANGE));
    return !this.cabin.blocked(gun) && !this.cabin.structure.hit(gun.muzzle,end);
  }

  trigger(wantsFire,side=this.side,command=this.command,human=true,triggerInput=wantsFire,focused=human) {
    const active=this.guns[side];
    if (!wantsFire || !focused) active.focusedBurst=null;
    if (human) this.observeTrigger(triggerInput);
    else if (!wantsFire) return;
    if (turretDisabled(active)) {
      active.focusedBurst=null;
      if (human) this.warning='';
      return;
    }
    const stations=this.cabin.gunsAt(side);
    const guns=stations.map(station=>this.cabin.gun(station,active.yaw,active.pitch,active.recoil));
    const warning=this.firingLock(guns,side,command,human);
    if (human) {
      this.warning=warning;
      if (!wantsFire || !warning) this.blockTone=false;
    }
    if (!wantsFire || warning) {
      active.focusedBurst=null;
      if (human && wantsFire && warning!==OVERHEAT_LOCK && (!active.jam || this.cross) && !this.blockTone) {
        this.telemetry.blocked++;
        this.sound.playFrameBlock();
        this.blockTone=true;
      }
      return;
    }
    if (active.cooldown>0 || active.ammo<=0) return;
    const barrels=guns.flatMap((gun,i)=>
      (human ? guns.length===1 || !this.cabin.blocked(gun) : this.crewBarrelClear(gun)) ? [[i,gun]] : []);
    if (!barrels.length) return;
    const jamChance=.0018+.018*active.heat**3;
    if ((human?this.jamRandom():this.crewRandom())<jamChance) {
      active.jam='release';
      active.focusedBurst=null;
      if (!human) { active.clearJamAt=this.time+3; return; }
      this.warning=JAM_RELEASE_LOCK;
      this.telemetry.jams++;
      this.gunAlert({en:'Gun jammed! Release, switch posts, then return!',
        pt:'Pane na Browning! Solte o gatilho, troque de posto e volte.'});
      return;
    }
    let burst=null;
    if (focused) {
      burst=active.focusedBurst;
      if (!burst || this.time-burst.lastShot>SHOT_INTERVAL*2) active.focusedBurst=burst={};
      burst.lastShot=this.time;
    }
    const root=modelMatrix(this.player);
    for (const [i,gun] of barrels) {
      if (active.ammo<=0) break;
      const from=transform(root,gun.muzzle), d=transform(root,gun.direction,0);
      const inherited=aircraftPointVelocity(this.player,gun.muzzle,root);
      this.bullets.push({pos:from,previous:from,vel:V.add(inherited,V.scale(d,SHOT_SPEED)),
        team:'player',human,station:side,burst,life:2.4,fresh:true});
      active.belt++;
      if (isWaistPost(side)) active.cases.push(spentCase(stations[i],gun,active.recoil,active.belt));
      active.ammo--;
      this.telemetry.shots++;
    }
    active.feedRemaining=1;
    active.flash=.031; active.recoil=.035;
    active.cooldown=SHOT_INTERVAL;
    if (human) this.sound.playBrowningShot();
    else {
      const muzzle=barrels[0][1].muzzle;
      this.playGunAt(transform(root,muzzle),aircraftPointVelocity(this.player,muzzle,root),root);
    }
    active.heat=Math.min(1,active.heat+HEAT_PER_SHOT);
    if (active.heat>=1) {
      active.overheated=true;
      if (!human) return;
      this.warning=OVERHEAT_LOCK;
      const stationName={1:'boreste','-1':'bombordo',0:'cauda',[CHIN_POST]:'torre de queixo',
        [DORSAL_POST]:'torre dorsal',[BALL_POST]:'torre ventral'}[side];
      this.gunAlert({en:'Gun overheated! Let it cool!',pt:`Browning de ${stationName} superaquecida. Aguarde esfriar.`});
    }
  }

  damageStructure(damage,hit,source,point) {
    this.integrity=Math.max(0,this.integrity-damage);
    this.shake=Math.min(1.35,this.shake+.78);
    this.lastImpact={source,name:hit.name,time:this.time};
    if (source==='enemy') {
      if (point) this.enemyImpacts.push({point,time:this.time});
      if (hit.side!==undefined) {
        const gun=this.guns[hit.side];
        if (!turretDisabled(gun) && ++gun.directHits===TURRET_HIT_LIMIT) {
          gun.flash=gun.yawRate=gun.pitchRate=gun.ai.burst=0;
        }
      }
    }
    this.telemetry[source==='player'?'ownHits':'enemyHits']++;
    this.sound.playExplosion(false);
  }

  updateProjectiles(dt) {
    const player=this.player, root=modelMatrix(player), previousRoot=previousModelMatrix(player);
    const enemies=this.enemies, allies=[...this.wingmen,...this.escorts];
    this.tracerRemnants=this.tracerRemnants.filter(t=>this.time-t.ended<TRACER_AFTERGLOW);
    let turretParts;
    for (const b of this.bullets) {
      if (b.life<=0) continue;
      const from=b.pos, {pos:to,vel}=projectileStep(from,b.vel,dt);
      b.vel=vel;
      b.previous=from; b.pos=to; b.life-=dt;
      let nearest=Infinity, target=null, ownHit=null, localImpact;
      if (b.team!=='escort') {
        const localFrom=inversePoint(b.fresh?root:previousRoot,from), localTo=inversePoint(root,to);
        const hit=b.team==='enemy'?this.cabin.enemyImpact(localFrom,localTo,turretParts??=this.cabin.turretHitParts(this.guns)):
          this.cabin.structure.hit(localFrom,localTo);
        b.fresh=false;
        if (hit) {
          nearest=hit.t;
          ownHit=hit;
          if (b.team==='enemy') localImpact=V.mix(localFrom,localTo,hit.t);
        }
      }
      const others=b.team==='enemy' ? allies : enemies;
      for (const a of others) {
        if (a.hp<=0) continue;
        const localFrom=inversePoint(previousModelMatrix(a),from), localTo=inversePoint(modelMatrix(a),to);
        const radii=Array.isArray(a.slot)?[11,2.0,9]:[3.6,1.17,3.4];
        const t=a.key==='ME262'?Math.min(...ME262_HIT_VOLUMES.map(([center,axes])=>
          segmentEllipsoid(localFrom,localTo,center,axes))):segmentEllipsoid(localFrom,localTo,[0,0,0],radii);
        if (t<nearest) { nearest=t; target=a; ownHit=null; }
      }
      if (nearest===Infinity) {
        if (b.life<=0 && b.team==='player') this.telemetry.missed++;
        if (b.life<=0 && b.tracer) this.tracerRemnants.push({...b,ended:this.time});
        continue;
      }
      b.life=0;
      const hitPoint=V.mix(from,to,nearest);
      if (b.tracer) this.tracerRemnants.push({...b,pos:hitPoint,ended:this.time});
      this.effects.push({pos:hitPoint,age:0,color:b.team==='enemy'?1:0,large:false});
      if (ownHit) {
        this.damageStructure(b.team==='enemy'?this.rules.enemyImpact:3,ownHit,b.team,localImpact);
      } else if (target.hp>0) {
        if (b.team==='player') this.telemetry.playerHits++;
        if (b.team==='enemy') {
          this.damageAlly(target);
        } else {
          const range=V.length(V.sub(hitPoint,player.pos));
          const damage=b.team==='player'?clamp(1-(range-DEFENSIVE_RANGE)/600,.35,1):1;
          target.hp=Math.max(0,target.hp-damage);
          if (!target.hp) this.confirmKill(target,b,hitPoint);
          else {
            this.hitPoints+=HIT_POINTS_PER_WAVE*target.spawnWave;
            this.hitCall={label:b.human?'playerHit':b.team==='escort'?'escortHit':'crewHit',until:this.time+1};
          }
        }
      }
    }
    this.bullets=this.bullets.filter(b=>b.life>0);
  }

  damageAlly(target) {
    const bomber=Array.isArray(target.slot);
    this.telemetry[bomber?'wingHits':'escortHits']++;
    target.hp=Math.max(0,target.hp-(bomber?4:1));
    if (target.hp>0) return;
    this.effects.push({pos:target.pos,age:0,color:1,large:true,vel:target.vel});
    this.sound.playExplosion(true);
    this.queueCall({
      en:bomber?'We lost a bomber!':'Escort fighter down!',
      pt:bomber?'Perdemos um bombardeiro!':'Perdemos um caça da escolta!'
    });
  }

  confirmKill(target,bullet,point) {
    const scoresKill=bullet.human || this.rules.scoreAIKills;
    if (bullet.team==='player') this.kills++;
    else this.escortKills++;
    if (scoresKill) this.killPoints+=KILL_POINTS_PER_WAVE*target.spawnWave;
    this.lastKillAt=this.time;
    this.effects.push({pos:point,age:0,color:1,large:true,vel:target.vel});
    this.sound.playExplosion(true);
    const shooter=bullet.human?'player':bullet.burst?bullet.station:null;
    if (shooter===null) return;
    const burst=bullet.burst ?? bullet;
    let series=this.killSeries.find(s=>s.shooter===shooter && s.bursts.has(burst)) ??
      this.killSeries.findLast(s=>s.shooter===shooter && this.time-s.lastKill<=MULTIKILL_WINDOW);
    if (!series) {
      series={shooter,bursts:new Set(),model:target.key,count:0,bonus:0};
      this.killSeries.push(series);
    } else if (scoresKill) {
      const bonus=MULTIKILL_POINTS_PER_WAVE*target.spawnWave;
      this.multikillPoints+=bonus;
      series.bonus+=bonus;
    }
    if (series.model!==target.key) series.model=null;
    series.bursts.add(burst);
    series.count++;
    series.lastKill=this.time;
  }

  updateKillCalls(force=false) {
    if (!this.killSeries.length) return;
    const flying=force?null:new Set(this.bullets.map(b=>b.burst));
    const calls=[];
    this.killSeries=this.killSeries.filter(series=>{
      if (!force && (this.time-series.lastKill<=MULTIKILL_WINDOW ||
          [...series.bursts].some(burst=>flying.has(burst)))) return true;
      if (series.count===1) {
        const variant=series.shooter==='player'?1:2+(this.kills+this.escortKills-1)%(CELEBRATIONS.length-2);
        const [en,pt]=CELEBRATIONS[variant];
        calls.push({en,pt,clips:[`kill-${variant}`],kill:true});
      } else {
        const variant=this.radioVariants.multi++;
        const useModel=variant%5===4 && MULTIKILL_MODELS[series.model];
        const [noun,enName,ptName]=useModel?[series.model,useModel,useModel]:
          MULTIKILL_NAMES[variant%MULTIKILL_NAMES.length];
        const single=series.bursts.size===1;
        const suffix=single?(variant%2?'fire':'burst'):'quick';
        const finish={burst:'with a single burst',fire:'in a single burst of fire',quick:'in quick succession'}[suffix];
        const {count}=series;
        calls.push({en:`Nice kills, hotshot! ${count} ${enName} ${finish}!`,
          pt:`Bela pontaria! ${count} ${ptName} ${single?'numa só rajada':'em rápida sucessão'}!`,
          clips:['multi-praise',...radioNumberClips(count),`multi-${noun}`,`multi-${suffix}`],kill:true,bonus:series.bonus});
      }
      return false;
    });
    this.radio.unshift(...calls);
  }

  crewInput(side,dt,root,rhythm=false,support=false) {
    const g=this.guns[side], ai=g.ai, t=this.time;
    if (turretDisabled(g)) return false;
    const armed=g.ammo>0 && !g.jam && !g.overheated;
    if (!armed) ai.burst=0;
    ai.burst-=dt; ai.rest-=dt;
    const [yawLimit,pitchLimit]=POST_LIMITS[side];
    const inSector=angles=>postCanTraverse(side,angles);
    const observed=target=>V.add(target.pos,V.scale(target.vel,(t-target.time)*.90));
    const lookAt=target=>inversePoint(root,observed(target));
    const station=this.cabin.get(side);
    const launch=angles=>{
      const muzzle=this.cabin.gun(station,...angles).muzzle;
      const from=transform(root,muzzle);
      return {from,inherited:aircraftPointVelocity(this.player,muzzle,root),
        drag:DRAG_AT_SEA_LEVEL*airDensityRatio(from[1])};
    };
    let currentLaunch;
    const solution=(target,refine=false)=>{
      currentLaunch??=launch([g.yaw,g.pitch]);
      const position=observed(target);
      const predict=({from,inherited,drag})=>{
        const displacement=V.sub(position,from);
        const lead=leadVector(displacement,V.sub(target.vel,inherited),SHOT_SPEED,drag,inherited);
        return postAngles(side,inversePoint(root,V.add(this.player.pos,lead)));
      };
      const range=V.length(V.sub(position,currentLaunch.from));
      if (range>(refine?VIEW_DISTANCE:DEFENSIVE_RANGE)) return null;
      let angles=predict(currentLaunch);
      let marker;
      if (refine && inSector(angles)) {
        const bore=launch(angles);
        const leadDirection=range<=VISUAL_CONTACT_RANGE?
          rhythmIntercept(position,target.vel,target.turnRate || 0,bore):
          transform(root,direction(angles[0]+POST_HEADING[side],angles[1]),0);
        angles=postAngles(side,inversePoint(root,V.add(this.player.pos,leadDirection)));
        marker={id:target.id,aim:V.add(bore.from,V.scale(leadDirection,range)),contact:position};
      }
      if (!inSector(angles) || (!isSperryPost(side) && postAimRatio(side,angles)>=.9997)) return null;
      return {angles,range,marker};
    };
    if (t>=ai.senseAt) {
      ai.senseAt=t+.15+this.crewRandom()*.12;
      const frame=this.history.findLast(f=>f.time<=t-.23) || this.history[0];
      const stations=this.cabin.gunsAt(side);
      const {eye}=this.cabin.sightLine(side,g.yaw,g.pitch);
      let next, currentThreat, best=Infinity, earliest=Infinity;
      for (const contact of frame?.targets || []) {
        if (contact.aircraft.hp<=0) continue;
        const local=lookAt(contact);
        const range=V.length(V.sub(local,eye));
        if (range>(rhythm?VIEW_DISTANCE:VISUAL_CONTACT_RANGE)) continue;
        const visualAngles=postAngles(side,local);
        if (!inSector(visualAngles)) continue;
        const observer=rhythm?this.cabin.sightLine(side,...visualAngles).eye:eye;
        if (!this.cabin.visibleFrom(observer,local)) continue;
        const aim=armed?solution(contact):null;
        const clear=aim && stations.some(station=>this.crewBarrelClear(this.cabin.gun(station,...aim.angles)));
        const [yaw,pitch]=clear?aim.angles:visualAngles;
        if (!inSector([yaw,pitch])) continue;
        const travel=Math.hypot(wrapAngle(yaw-g.yaw)*Math.cos(pitch),pitch-g.pitch);
        const eta=rhythm && clear ? contact.aircraft.threat?.eta ?? Infinity : Infinity;
        if (Number.isFinite(eta) && contact.id===ai.pending?.id) currentThreat={...contact,clear,eta};
        if (rhythm && clear && side===this.side && contact.id===this.rhythm?.target) {
          next={...contact,clear};
          currentThreat=null;
          break;
        }
        const score=(clear?0:500)+range*.15+travel*145-(contact.id===ai.pending?.id?20:0);
        if (eta>earliest || (eta===earliest && score>=best)) continue;
        next={...contact,clear}; best=score; earliest=eta;
      }
      if (currentThreat && currentThreat.eta<=earliest+THREAT_TIE) next=currentThreat;
      if (next?.id!==ai.pending?.id) {
        ai.reactAt=t+.17+this.crewRandom()*.22;
        ai.error=[(this.crewRandom()-.5)*.018,(this.crewRandom()-.5)*.014];
        ai.burst=0;
        ai.command=[g.yaw,g.pitch];
      }
      ai.pending=next;
    }
    if (t>=ai.reactAt) ai.target=ai.pending;
    const a=rhythm?ai.pending:ai.target;
    if (!a || a.aircraft.hp<=0 || ai.pending?.id!==a.id) {
      if (!ai.pending) {
        ai.command=[Math.sin(t*.7+side)*.20,(POST_REST_PITCH[side]??0)+Math.sin(t*.45+side)*.08];
      }
      return false;
    }
    const aim=armed && (a.clear || rhythm)?solution(rhythm?{id:a.id,pos:a.aircraft.pos,vel:a.aircraft.vel,time:t,
      turnRate:a.aircraft.turnRate}:a,rhythm):null;
    const eligible=Boolean(aim && a.clear && aim.range<=DEFENSIVE_RANGE);
    const contact=rhythm && armed?{id:a.id,range:aim?.range ?? V.length(V.sub(a.aircraft.pos,this.player.pos)),
      angles:aim?.angles,marker:aim?.marker,eligible,threat:a.aircraft.threat,fire:false}:null;
    if (!aim) {
      const [yaw,pitch]=postAngles(side,lookAt(a));
      ai.command=[clamp(yaw,...yawLimit),clamp(pitch,...pitchLimit)];
      return contact || false;
    }
    const spread=support?3.5:1;
    const yaw=aim.angles[0]+spread*(ai.error[0]+Math.sin(t*6.7)*.004);
    const pitch=aim.angles[1]+spread*(ai.error[1]+Math.sin(t*4.3)*.004);
    ai.command=[clamp(yaw,...yawLimit),clamp(pitch,...pitchLimit)];
    const aligned=Math.hypot(wrapAngle(yaw-g.yaw),pitch-g.pitch)<.029;
    const canFire=eligible && a.id===ai.target?.id && aligned &&
      (isSperryPost(side) || postAimRatio(side,ai.command)<.9997);
    if (canFire && ai.burst<=0 && ai.rest<=0) {
      ai.burst=support ? .12+this.crewRandom()*.34 : .18+this.crewRandom()*.69;
      ai.rest=ai.burst+(support ? .76+this.crewRandom()*.85 : .26+this.crewRandom()*.55);
    }
    const fire=canFire && ai.burst>0;
    if (!contact) return fire;
    contact.fire=fire;
    return contact;
  }

  rhythmStation(contacts) {
    if (contacts.get(this.side)?.eligible || this.time-this.stationSince<STATION_DWELL) return this.side;
    let side=this.side, best=Infinity, earliest=Infinity;
    for (const [post,contact] of contacts) {
      if (!contact) continue;
      // Prefer a clear shot. Keep the current view when neighboring posts cover the same contact.
      const score=contact.range+(contact.eligible?0:VIEW_DISTANCE)+
        (contact.marker?0:VIEW_DISTANCE)-(post===this.side?55:0);
      const eta=contact.eligible?contact.threat?.eta ?? Infinity:Infinity;
      if (eta>earliest || (eta===earliest && score>=best)) continue;
      earliest=eta;
      best=score;
      side=post;
    }
    const current=contacts.get(this.side);
    if (current?.eligible && current.threat && current.threat.eta<=earliest+THREAT_TIE) return this.side;
    return side;
  }

  tick(dt,wantsFire,auto) {
    if (!this.integrity) return;
    this.time+=dt;
    this.shake=Math.max(0,this.shake-dt*2.1);
    if (this.stageReport) {
      this.advanceBombRun(dt);
      return;
    }
    this.updateFlight(dt);
    if (this.stageReport) return;
    if (!this.history.length || this.time-this.history.at(-1).time>.055) {
      this.history.push({time:this.time,targets:this.enemies.map(e=>({id:e.id,aircraft:e,pos:e.pos,vel:e.vel,time:this.time}))});
      if (this.history.length>18) this.history.shift();
    }
    const root=modelMatrix(this.player);
    const rhythm=this.rhythm;
    const contacts=rhythm?new Map(GUN_POSTS.map(side=>[side,this.crewInput(side,dt,root,true,!auto)])):null;
    const firingPosts=GUN_POSTS.filter(side=>rhythm?contacts.get(side)?.fire:
      (auto || side!==this.side) && this.crewInput(side,dt,root,false,!auto));
    const activeGun=this.guns[this.side];
    const heldLock=wantsFire && (activeGun.overheated || activeGun.jam==='release');
    if (rhythm && !rhythm.queued && !rhythm.bursting && !this.cross && !heldLock) {
      this.selectPost(this.rhythmStation(contacts),wantsFire);
    }
    const side=this.side;
    const contact=contacts?.get(side);
    const aim=rhythm && !this.cross && contact?.angles && contact;
    const demo=auto && !this.training;
    const attemptEarly=demo && !this.demoMissShown && rhythm?.progress>=.30 && rhythm.remaining>.20;
    const fire=rhythm && rhythm.advance(dt,this.time,side,aim,this.guns[side],wantsFire || attemptEarly,demo);
    if (rhythm?.offBeat) {
      const pitch=rhythm.angles[1], maxPitch=POST_LIMITS[side][1][1];
      rhythm.angles=[rhythm.angles[0],pitch+(pitch+.13<maxPitch ? .13 : -.13)];
    }
    if ((!auto || rhythm) && !this.cross) {
      const view=rhythm?(rhythm.angles || this.guns[side].ai.command):this.command;
      this.viewCommand=this.viewCommand.map((angle,i)=>approach(angle,view[i],radians(155)*dt));
    }
    this.advanceGun(dt,!auto || Boolean(rhythm),true);
    if (rhythm) {
      const ammo=this.guns[side].ammo;
      this.trigger(fire && side===this.side,this.side,rhythm.angles || this.command,!auto,wantsFire,true);
      if (rhythm.offBeat) {
        if (demo) this.demoMissShown=true;
        rhythm.penalize(this.time);
      }
      else if (!rhythm.bursting && this.guns[side].ammo<ammo) rhythm.fired(this.time);
    } else if (!auto) this.trigger(wantsFire);
    for (const side of firingPosts) {
      if ((auto && !rhythm) || side!==this.side) this.trigger(true,side,this.guns[side].ai.command,false,true,side===this.side);
    }
    this.updateProjectiles(dt);
    this.updateKillCalls();
    for (const e of this.effects) {
      e.age+=dt;
      if (e.vel) e.pos=V.add(e.pos,V.scale(e.vel,dt*.62));
    }
    this.effects=this.effects.filter(e=>e.age<(e.large?1.15:.30));
    if (this.time>=this.radioUntil && this.radio.length) this.broadcast(this.radio.shift());
  }
}

class GunneryTutorial extends Mission {
  constructor(cabin,sound) {
    super(cabin,sound,777);
    this.training=true;
    this.rhythm=new RhythmFire();
    this.player.pitch=0;
    this.target=aircraft('practice','BF109',V.add(this.player.pos,[730,0,34]),Math.atan2(-82,86),119);
    this.target.spawnWave=1;
    this.groups=[{members:[this.target]}];
    this.wingmen=[];
    this.escorts=[];
    this.radio=[];
    this.crewRandom=()=>.5;
    for (const side of GUN_POSTS) if (side!==this.side) this.guns[side].ammo=0;
    this.triedEarly=false;
    this.doneAt=10;
  }

  get lesson() {
    if (!this.target.hp) return 'lessonKill';
    if (this.rhythm.bursting) return 'lessonFire';
    if (this.time<this.rhythm.earlyUntil) return 'lessonEarly';
    if (this.rhythm.cue) return 'lessonCue';
    return this.triedEarly?'lessonRecover':this.rhythm.progress>0?'lessonTrack':'lessonApproach';
  }

  updateFlight(dt) {
    for (const plane of [this.player,this.target]) {
      plane.previous=plane.pos;
      plane.pos=V.add(plane.pos,V.scale(plane.vel,dt));
    }
  }

  tick(dt) {
    const early=!this.triedEarly && this.rhythm.progress>=.30;
    if (early) this.triedEarly=true;
    const onBeat=this.triedEarly && !this.rhythm.bursting && this.rhythm.cue;
    const alive=this.target.hp>0;
    super.tick(dt,early || onBeat,true);
    if (alive && !this.target.hp) this.doneAt=this.time+1.65;
  }
}
