"use strict";
const STATIC_HOST = typeof LOCAL_LEADERBOARD === 'undefined';
const radians = degrees => degrees * Math.PI / 180;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t*t*(3-2*t);
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const approach = (value, target, step) => value + clamp(target - value, -step, step);
const V = {
  add: (a, b) => a.map((x, i) => x + b[i]),
  sub: (a, b) => a.map((x, i) => x - b[i]),
  scale: (a, s) => a.map(x => x * s),
  mix: (a, b, t) => a.map((x, i) => lerp(x, b[i], t)),
  dot: (a, b) => a.reduce((s, x, i) => s + x * b[i], 0),
  cross: ([x, y, z], [a, b, c]) => [y*c-z*b, z*a-x*c, x*b-y*a],
  length: a => Math.hypot(...a),
  unit: a => V.scale(a, 1 / (V.length(a) || 1))
};
const UP = [0, 1, 0];
const quaternion = (axis, angle) => [...V.scale(axis, Math.sin(angle/2)), Math.cos(angle/2)];

function direction(yaw, pitch) {
  return [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
}

function axes(right, up, forward, position) {
  return new Float32Array([...right, 0, ...up, 0, ...forward, 0, ...position, 1]);
}

const identity = () => axes([1,0,0], UP, [0,0,1], [0,0,0]);

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c*4+r] = a[r]*b[c*4] + a[r+4]*b[c*4+1] + a[r+8]*b[c*4+2] + a[r+12]*b[c*4+3];
    }
  }
  return out;
}

function trs({translation: p = [0,0,0], rotation: [x,y,z,w] = [0,0,0,1], scale: [a,b,c] = [1,1,1]}) {
  return axes(
    [a*(1-2*(y*y+z*z)), a*2*(x*y+z*w), a*2*(x*z-y*w)],
    [b*2*(x*y-z*w), b*(1-2*(x*x+z*z)), b*2*(y*z+x*w)],
    [c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*(x*x+y*y))], p
  );
}

function transform(m, [x,y,z], point = 1) {
  return [
    m[0]*x+m[4]*y+m[8]*z+m[12]*point,
    m[1]*x+m[5]*y+m[9]*z+m[13]*point,
    m[2]*x+m[6]*y+m[10]*z+m[14]*point
  ];
}

function inversePoint(m, p) {
  const d = V.sub(p, [m[12], m[13], m[14]]);
  return [V.dot(d, m.subarray(0,3)), V.dot(d, m.subarray(4,7)), V.dot(d, m.subarray(8,11))];
}

function attitude(yaw, pitch, roll, position) {
  const forward = direction(yaw, pitch);
  const horizontal = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const vertical = V.cross(forward, horizontal);
  const right = V.add(V.scale(horizontal, Math.cos(roll)), V.scale(vertical, -Math.sin(roll)));
  return axes(right, V.cross(forward, right), forward, position);
}

// Game axes are X starboard, Y up, Z forward. GLB uses -Z toward the nose.
const nativeToGame = z => axes([1,0,0], UP, [0,0,-1], [0,0,z]);

function viewMatrix(eye, forward, up) {
  const right = V.unit(V.cross(up, forward));
  const vertical = V.cross(forward, right);
  const back = V.scale(forward, -1);
  return axes([right[0], vertical[0], back[0]], [right[1], vertical[1], back[1]],
    [right[2], vertical[2], back[2]], [-V.dot(right, eye), -V.dot(vertical, eye), -V.dot(back, eye)]);
}

const FOV = radians(50);
const HANGAR_FOV = radians(60);
const VIEW_DISTANCE = 6500;
function projection(aspect,fov=FOV) {
  const f = 1 / Math.tan(fov/2), near = .035, far = VIEW_DISTANCE;
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0]);
}

function project(matrix, [x,y,z]) {
  const w = matrix[3]*x + matrix[7]*y + matrix[11]*z + matrix[15];
  if (w <= .001) return null;
  return [
    (matrix[0]*x + matrix[4]*y + matrix[8]*z + matrix[12]) / w,
    (matrix[1]*x + matrix[5]*y + matrix[9]*z + matrix[13]) / w
  ];
}

function slabEntry(min, max, start, delta, limit) {
  let near = 0, far = limit;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(delta[i]) < 1e-10) {
      if (start[i] < min[i] || start[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i]-start[i])/delta[i], b = (max[i]-start[i])/delta[i];
    near = Math.max(near, Math.min(a,b));
    far = Math.min(far, Math.max(a,b));
    if (near > far) return Infinity;
  }
  return near;
}

function triangleBVH(triangles) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for(const tri of triangles) for(let i=0;i<3;i++) {
    min[i]=Math.min(min[i],tri.min[i]);
    max[i]=Math.max(max[i],tri.max[i]);
  }
  if (triangles.length<=12) return {min,max,triangles};
  const extent=V.sub(max,min), axis=extent.indexOf(Math.max(...extent));
  triangles.sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis]));
  const split=triangles.length>>1;
  return {min,max,left:triangleBVH(triangles.slice(0,split)),right:triangleBVH(triangles.slice(split))};
}

// The hierarchy prunes the search. The final hit is on a rendered triangle.
class TriangleCollider {
  constructor(items) {
    this.parts = items.map(({positions,matrix=identity(),name})=>{
      const triangles=[];
      for (let i=0;i<positions.length;i+=9) {
        const a=transform(matrix,positions.subarray(i,i+3));
        const b=transform(matrix,positions.subarray(i+3,i+6));
        const c=transform(matrix,positions.subarray(i+6,i+9));
        const min=a.map((v,k)=>Math.min(v,b[k],c[k])), max=a.map((v,k)=>Math.max(v,b[k],c[k]));
        triangles.push({a,e:V.sub(b,a),f:V.sub(c,a),min,max});
      }
      return {name,tree:triangleBVH(triangles)};
    });
  }

  hit(from,to,include=null) {
    const d=V.sub(to,from);
    let t=1, name=null;
    function visit(node,part) {
      if (slabEntry(node.min,node.max,from,d,t)===Infinity) return;
      if (!node.triangles) {
        visit(node.left,part);
        visit(node.right,part);
        return;
      }
      for (const {a,e,f} of node.triangles) {
        const p=V.cross(d,f), det=V.dot(e,p);
        if (Math.abs(det)<1e-9) continue;
        const v=V.sub(from,a), u=V.dot(v,p)/det;
        if (u<0 || u>1) continue;
        const q=V.cross(v,e), w=V.dot(d,q)/det;
        if (w<0 || u+w>1) continue;
        const time=V.dot(f,q)/det;
        if (time>1e-6 && time<=t) {
          t=time;
          name=part;
        }
      }
    }
    for (const part of this.parts) if (!include || include(part.name)) visit(part.tree,part.name);
    return name ? {t,name} : null;
  }
}

function segmentEllipsoid(from, to, center, radii) {
  const a = V.sub(from,center).map((x,i) => x/radii[i]);
  const b = V.sub(to,from).map((x,i) => x/radii[i]);
  const c = V.dot(a,a)-1, aa = V.dot(b,b), ab = V.dot(a,b);
  if (c <= 0) return 0;
  const discriminant = ab*ab-aa*c;
  if (discriminant < 0 || !aa) return Infinity;
  const t = (-ab-Math.sqrt(discriminant))/aa;
  return t >= 0 && t <= 1 ? t : Infinity;
}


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


const RADIO_PHRASE_GAP = .10;
const FIGHTER_ENGINE_RANGE = 1500;
const FIGHTER_ENGINE_SOUND = {
  FW190:{pulse:43,harmonics:[0,.69,.40,.16,.22,.10,.07,.05]},
  BF109:{pulse:49,harmonics:[0,.47,.27,.32,.15,.20,.08,.07]},
  ME262:{pulse:418,harmonics:[0,.8,.10,.05],jet:true},
  FW190D9:{pulse:50,harmonics:[0,.52,.34,.23,.16,.08]},
  ME410:{pulse:54,harmonics:[0,.62,.22,.35,.18,.12]},
  ME163:{pulse:147,harmonics:[0,.3,.22,.44,.16],jet:true},
  P47D:{pulse:46,harmonics:[0,.72,.42,.26,.11,.08]},
  P38J:{pulse:51,harmonics:[0,.58,.36,.18,.21,.11]}
};

function spatialFlightAudio(position,velocity,listener) {
  const offset=V.sub(position,listener.position);
  const direction=V.unit(offset);
  const radial=v=>clamp(V.dot(v,direction),-listener.soundSpeed*.85,listener.soundSpeed*.85);
  return {
    distance:V.length(offset),
    pan:V.dot(direction,listener.right),
    doppler:(listener.soundSpeed+radial(listener.velocity))/(listener.soundSpeed+radial(velocity))
  };
}

function createRadioBus(ctx, destination = ctx.destination) {
  const highpass=ctx.createBiquadFilter();
  highpass.type='highpass';
  highpass.frequency.value=350;

  const compressor=ctx.createDynamicsCompressor();
  compressor.threshold.value=-24;
  compressor.knee.value=12;
  compressor.ratio.value=6;
  compressor.attack.value=.003;
  compressor.release.value=.12;

  const distortion=ctx.createWaveShaper();
  const drive=2.5;
  distortion.curve=Float32Array.from({length:4096},(_,i)=>{
    const x=i/4095*2-1;
    return Math.tanh(drive*x)/Math.tanh(drive);
  });
  distortion.oversample='2x';

  const lowpass=ctx.createBiquadFilter();
  lowpass.type='lowpass';
  lowpass.frequency.value=3200;

  const output=ctx.createGain();
  output.gain.value=.5;
  highpass.connect(compressor).connect(distortion).connect(lowpass).connect(output);
  output.connect(destination);
  return {input:highpass,output};
}

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.started = false;
    this.voice = true;
    this.musicEnabled = true;
    this.musicTrack = null;
    this.music = new Audio();
    this.music.loop = true;
    this.music.preload = 'none';
    this.music.volume = .20;
    this.recordedSource = null;
    this.radioClips = {};
    this.fighterEngines = new Map();
    this.engineWaves = new Map();
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.72;
    this.master.connect(this.ctx.destination);
    this.started = true;
    this.ctx.resume().catch(() => {});
  }

  setVoice(enabled) {
    this.voice = enabled;
    if (!enabled) this.stopRecordedRadio();
  }

  setMusic(track) {
    if (this.musicTrack!==track) {
      this.musicTrack=track;
      this.pauseMusic();
      if (track) this.music.src=`data:audio/mpeg;base64,${SOUNDTRACKS[track]}`;
      else {
        this.music.removeAttribute('src');
        this.music.load();
      }
    }
    this.resumeMusic();
  }

  setMusicEnabled(enabled) {
    this.musicEnabled=enabled;
    if (enabled) this.resumeMusic();
    else this.pauseMusic();
  }

  resumeMusic() {
    if (this.musicEnabled && this.musicTrack && this.music.paused && document.visibilityState==='visible') {
      this.music.play().catch(()=>{});
    }
  }

  pauseMusic() {
    this.music.pause();
  }

  endRadio() {
    this.stopRecordedRadio();
  }

  stopRecordedRadio() {
    if (!this.recordedSource) return;
    this.recordedSource.stop();
    this.recordedSource = null;
    this.music.volume=.20;
  }

  recordedClip(key) {
    if (!this.radioClips[key]) {
      const pcm=atob(RADIO_VOICES[key]);
      const samples=new Float32Array(pcm.length/2);
      for (let i=0;i<samples.length;i++) {
        const sample=pcm.charCodeAt(i*2)|(pcm.charCodeAt(i*2+1)<<8);
        samples[i]=(sample<<16>>16)/32768;
      }
      this.radioClips[key]=samples;
    }
    return this.radioClips[key];
  }

  playRecordedRadio(keys) {
    if (!this.ctx || !this.voice || !keys.length) return 0;
    this.stopRecordedRadio();
    const clips=keys.map(key=>this.recordedClip(key));
    const gap=Math.round(RADIO_PHRASE_GAP*12000);
    const length=clips.reduce((sum,clip)=>sum+clip.length,0)+gap*(clips.length-1);
    const buffer=this.ctx.createBuffer(1,length,12000);
    const samples=buffer.getChannelData(0);
    let offset=0;
    for (const clip of clips) {
      samples.set(clip,offset);
      offset+=clip.length+gap;
    }
    const src=this.ctx.createBufferSource();
    src.buffer=buffer;
    this.voiceRadio ??= createRadioBus(this.ctx,this.master);
    src.connect(this.voiceRadio.input);
    src.onended=()=>{
      src.disconnect();
      if (this.recordedSource===src) {
        this.recordedSource=null;
        this.music.volume=.20;
      }
    };
    this.recordedSource=src;
    this.music.volume=.075;
    src.start(this.ctx.currentTime+.10);
    return buffer.duration+.10;
  }

  radioCall(_text, {alarm = null, clips = []} = {}) {
    if (alarm && !this.voice) this.playFrameBlock();
    return this.playRecordedRadio(alarm?[alarm]:clips);
  }

  createNoiseBuffer(durationSec = 2.0, crackleProb = 0.002) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      let sample = (Math.random() * 2 - 1) * 0.22;
      if (Math.random() < crackleProb) {
        sample += (Math.random() > 0.5 ? 1 : -1) * (0.65 + Math.random() * 0.35);
      }
      data[i] = Math.max(-1, Math.min(1, sample));
    }
    return buf;
  }

  playBrowningShot() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Heavy .50 Cal Concussion Punch
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145 + Math.random() * 20, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.09);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(oscGain);
    oscGain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);

    // 2. Supersonic Muzzle Crack & Receiver Clack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.12, 0.01);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 0.9;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.48, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.12);
  }

  playFighterShot(distance,pan,doppler=1) {
    const ctx=this.ctx;
    const range=1200;
    if (!ctx || distance>=range) return;

    const now=ctx.currentTime, duration=.10/Math.sqrt(clamp(doppler,.5,2));
    const level=.70*(1-distance/range)/(1+(distance/310)**1.5);
    const source=ctx.createBufferSource();
    this.fighterNoise ??= this.createNoiseBuffer(.35,.018);
    source.buffer=this.fighterNoise;
    source.playbackRate.value=(.9+Math.random()*.2)*doppler;

    const filter=ctx.createBiquadFilter();
    filter.type='lowpass';
    filter.frequency.value=lerp(2500,520,distance/range);
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(.001,now);
    gain.gain.linearRampToValueAtTime(level,now+.004);
    gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=clamp(pan,-1,1);
    source.connect(filter).connect(gain).connect(stereo).connect(this.master);
    source.onended=()=>{
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      stereo.disconnect();
    };
    source.start(now,Math.random()*Math.max(0,source.buffer.duration-duration*source.playbackRate.value));
    source.stop(now+duration);
  }

  startFighterEngine(key) {
    const ctx=this.ctx, profile=FIGHTER_ENGINE_SOUND[key];
    if (!this.engineWaves.has(key)) {
      this.engineWaves.set(key,ctx.createPeriodicWave(
        new Float32Array(profile.harmonics.length),Float32Array.from(profile.harmonics)));
    }
    const prop=ctx.createOscillator(), filter=ctx.createBiquadFilter();
    const gain=ctx.createGain(), pan=ctx.createStereoPanner();
    prop.setPeriodicWave(this.engineWaves.get(key));
    prop.frequency.value=profile.pulse;
    filter.type='lowpass';
    filter.frequency.value=900;
    gain.gain.value=0;
    prop.connect(filter).connect(gain).connect(pan).connect(this.master);
    let exhaust, mix;
    if (profile.jet) {
      this.jetExhaust ??= this.createNoiseBuffer(2,.12);
      exhaust=ctx.createBufferSource();
      exhaust.buffer=this.jetExhaust;
      exhaust.loop=true;
      mix=ctx.createGain();
      mix.gain.value=2.6;
      exhaust.connect(mix).connect(filter);
      exhaust.start();
    }
    prop.onended=()=>{
      prop.disconnect();
      exhaust?.disconnect();
      mix?.disconnect();
      filter.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
    prop.start();
    return {prop,exhaust,filter,gain,pan,base:profile.pulse};
  }

  stopFighterEngine(id,engine) {
    const now=this.ctx.currentTime;
    engine.gain.gain.setTargetAtTime(0,now,.045);
    engine.prop.stop(now+.24);
    engine.exhaust?.stop(now+.24);
    this.fighterEngines.delete(id);
  }

  stopFighterEngines() {
    for (const [id,engine] of this.fighterEngines) this.stopFighterEngine(id,engine);
  }

  syncFighterEngines(contacts) {
    if (!this.ctx) return;
    const nearest=contacts.filter(a=>FIGHTER_ENGINE_SOUND[a.key] && a.distance<FIGHTER_ENGINE_RANGE)
      .sort((a,b)=>a.distance-b.distance).slice(0,4);
    const audible=new Set(nearest.map(a=>a.id)), now=this.ctx.currentTime;
    for (const [id,engine] of this.fighterEngines) {
      if (!audible.has(id)) this.stopFighterEngine(id,engine);
    }
    for (const {id,key,speed,distance,pan,doppler} of nearest) {
      let engine=this.fighterEngines.get(id);
      if (!engine) {
        engine=this.startFighterEngine(key);
        engine.prop.frequency.value=engine.base*doppler;
        this.fighterEngines.set(id,engine);
      }
      const relativeRange=distance/FIGHTER_ENGINE_RANGE;
      const level=.33*(1-relativeRange)/(1+(distance/240)**1.4);
      engine.gain.gain.setTargetAtTime(level,now,.09);
      engine.prop.frequency.setTargetAtTime(engine.base*doppler*clamp(.8+speed/800,.8,1.12),now,.055);
      if (engine.exhaust) engine.exhaust.playbackRate.setTargetAtTime(doppler,now,.055);
      const cutoff=engine.exhaust?lerp(3600,680,relativeRange):lerp(1750,370,relativeRange);
      engine.filter.frequency.setTargetAtTime(cutoff,now,.12);
      engine.pan.pan.setTargetAtTime(clamp(pan,-1,1),now,.055);
    }
  }

  playFrameBlock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playExplosion(big = true) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = big ? 1.15 : 0.45;

    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(big ? 92 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + dur);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(big ? 0.65 : 0.35, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + dur);
    sub.connect(subG);
    subG.connect(this.master);
    sub.start(now);
    sub.stop(now + dur);

    const blast = this.ctx.createBufferSource();
    blast.buffer = this.createNoiseBuffer(dur, 0.02);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(big ? 950 : 1400, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + dur);
    const bG = this.ctx.createGain();
    bG.gain.setValueAtTime(big ? 0.58 : 0.32, now);
    bG.gain.exponentialRampToValueAtTime(0.001, now + dur);
    blast.connect(lp);
    lp.connect(bG);
    bG.connect(this.master);
    blast.start(now);
    blast.stop(now + dur);
  }
}


// Tile size (m), bump strength, roughness, metalness, and optional base tint.
const CABIN_FINISHES = {
  skin: {map:'skin', values:[.76,.33,.37,.71], tint:[.66,.68,.65], cylindrical:true},
  aluminum: {map:'metal', values:[.62,.18,.33,.74], tint:[.66,.68,.65]},
  primer: {map:'paint', values:[.34,.22,.68,.07], tint:[.51,.52,.30]},
  bronzeGreen: {map:'paint', values:[.29,.24,.60,.08], tint:[.19,.27,.24]},
  enamel: {map:'paint', values:[.25,.18,.47,.06]},
  rubber: {map:'rubber', values:[.16,.58,.84,0], tint:[.27,.26,.24]},
  plywood: {map:'wood', values:[.49,.28,.55,0], tint:[.55,.40,.25]},
  fabric: {map:'fabric', values:[.12,.32,.91,0]},
  steel: {map:'metal', values:[.16,.20,.39,.67]},
  brass: {map:'metal', values:[.11,.11,.30,.72]}
};

const HANGAR_FINISHES = {
  airframeMetal: {map:'aircraft', values:[1.12,.44,.31,.73]},
  airframePaint: {map:'aircraft', values:[1.03,.36,.58,.13]},
  fuselageMetal: {map:'aircraft', values:[1.12,.43,.34,.73], cylindrical:true},
  fuselagePaint: {map:'aircraft', values:[1.03,.34,.58,.13], cylindrical:true}
};

function finishCabinMesh(mesh,finish) {
  mesh.material.finish=finish;
  return mesh;
}

function cabinFinish(node,material) {
  if (material==='flash') return null;
  if (/^(?:Waist|Radio)_floor$/.test(node)) return 'rubber';
  if (material==='wood') return /^(?:Cockpit|Nose)_floor$/.test(node)?'aluminum':'plywood';
  if (material==='cushion') return 'fabric';
  if (material==='brass') return 'brass';
  if (material==='frame') {
    return /^(?:Bulkhead|Interior_Waist)/.test(node)?'aluminum':'primer';
  }
  if (node==='Interior_lining') return 'aluminum';
  if (/^(?:Pilot_seat|Copilot_seat|Cockpit_center_console|Control_yoke)/.test(node)) return 'bronzeGreen';
  if (material==='interior' || material==='panel' || material==='dark' || material==='bomb_proxy') return 'enamel';
  return 'steel';
}

function cabinSurfacePixels(type,size) {
  const heights=new Float32Array(size*size);
  const pixels=new Uint8Array(size*size*4);
  const wrap=x=>(x%size+size)%size;
  const square=x=>x*x;
  const random=(x,y)=>{
    let hash=Math.imul(wrap(x)+17,1597334677)^Math.imul(wrap(y)+53,3812015801);
    hash=Math.imul(hash^(hash>>>16),2246822519);
    return ((hash^(hash>>>13))>>>0)/4294967295;
  };
  const noise=(x,y,columns,rows=columns)=>{
    const u=x*columns/size, v=y*rows/size, i=Math.floor(u), j=Math.floor(v);
    const a=u-i,b=v-j, sx=a*a*(3-2*a),sy=b*b*(3-2*b);
    const cell=(dx,dy)=>random((i+dx)%columns,(j+dy)%rows);
    return lerp(lerp(cell(0,0),cell(1,0),sx),lerp(cell(0,1),cell(1,1),sx),sy);
  };
  const toByte=value=>Math.round(clamp(value,0,1)*255);
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const i=y*size+x, fine=random(x,y), broad=noise(x,y,5), grain=noise(x,y,57,8);
      let height, tone, roughness;
      switch (type) {
        case 'aircraft':
        case 'skin':
        case 'metal': {
          const scuff=Math.max(0,(grain-.67)*2.3)*noise(x,y,11);
          height=.45*broad+.16*grain+.045*fine+.23*scuff;
          tone=.50+.25*(broad-.5)+.21*scuff+.05*(fine-.5);
          roughness=.48+.22*(broad-.5)+.16*scuff;
          if (type==='skin') {
            // A shallow lap joint with a row of flush fasteners in the skin.
            const u=(x+.5)/size, v=(y+.5)/size;
            const dx=(((u*11)%1)-.5)/11;
            const rivet=square(Math.max(0,1-Math.hypot(dx,v-.035)/.012));
            const seam=Math.max(0,1-Math.min(v,1-v)/.009);
            height+=.55*rivet-.31*seam;
            tone+=.21*rivet-.15*seam;
            roughness+=.21*seam;
          }
          if (type==='aircraft') {
            const u=(x+.5)/size, v=(y+.5)/size;
            const edgeU=Math.min(u,1-u), edgeV=Math.min(v,1-v);
            const joint=Math.max(0,1-Math.min(edgeU,edgeV)/.007);
            const along=(value,count)=>Math.abs((value*count)%1-.5)/count;
            const rivetU=Math.hypot(edgeU-.016,along(v,16));
            const rivetV=Math.hypot(edgeV-.016,along(u,16));
            const rivet=square(Math.max(0,1-Math.min(rivetU,rivetV)/.009));
            height+=.47*rivet-.34*joint;
            tone+=.16*rivet-.16*joint+.054*(noise(x,y,2)-.5);
            roughness+=.14*joint-.12*rivet;
          }
          break;
        }
        case 'paint': {
          const mottling=noise(x,y,19), chipped=Math.max(0,(fine-.95)*11)*Math.max(0,(broad-.45)*2);
          height=.58*mottling+.12*fine-.32*chipped;
          tone=.48+.25*(broad-.5)+.11*(mottling-.5)+.24*chipped;
          roughness=.54+.28*(mottling-.5)-.14*chipped;
          break;
        }
        case 'rubber': {
          // Rounded pyramids on the floor mat, spaced roughly two centimeters apart.
          const cellX=((x+.5)*8/size)%1, cellY=((y+.5)*8/size)%1;
          const tread=square(Math.max(0,1-2*Math.max(Math.abs(cellX-.5),Math.abs(cellY-.5))));
          height=.83*tread+.035*fine;
          tone=.43+.29*tread+.12*(broad-.5)+.06*(fine-.5);
          roughness=.68+.13*(broad-.5)-.26*tread;
          break;
        }
        case 'wood': {
          const fiber=.5+.5*Math.sin(2*Math.PI*(19*x/size+2.3*noise(x,y,7,3)+.35*grain));
          height=.38*fiber+.32*grain+.045*fine;
          tone=.38+.19*fiber+.20*grain+.12*broad;
          roughness=.52+.19*(grain-.5);
          break;
        }
        case 'fabric': {
          const strandX=Math.sin(2*Math.PI*28*x/size), strandY=Math.sin(2*Math.PI*28*y/size);
          const weave=.5+.5*strandX*strandY;
          height=.30*weave+.24*broad+.10*fine;
          tone=.41+.17*weave+.16*(broad-.5);
          roughness=.58+.20*weave;
          break;
        }
      }
      heights[i]=height;
      pixels[i*4]=toByte(tone);
      pixels[i*4+3]=toByte(roughness);
    }
  }
  const sample=(x,y)=>heights[wrap(y)*size+wrap(x)];
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const i=(y*size+x)*4;
      pixels[i+1]=toByte(.5+(sample(x+1,y)-sample(x-1,y))*1.65);
      pixels[i+2]=toByte(.5+(sample(x,y+1)-sample(x,y-1))*1.65);
    }
  }
  return pixels;
}


const $ = id => document.getElementById(id);
function unpack(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
  const binary=atob(data), bytes=new Uint8Array(binary.length);
  for (let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}

function solarLighting(hour) {
  // Stylized mid-latitude arc. East is +X and north is +Z.
  const angle=radians((hour%24-12)*15);
  const direction=[-Math.sin(angle),.82*Math.cos(angle),-Math.sqrt(1-.82**2)*Math.cos(angle)];
  const elevation=direction[1];
  const daylight=smooth(clamp((elevation+.19)/.38,0,1));
  const warmth=(1-smooth(clamp(Math.abs(elevation)/.32,0,1)))*smooth(clamp((elevation+.21)/.17,0,1));
  return {direction,daylight,warmth,direct:smooth(clamp((elevation+.016)/.12,0,1))};
}
const DAYLIGHT = solarLighting(12);

function animationPose(pose, channels, time) {
  for (const {times, values, node, path} of channels) {
    const t = time % times[times.length-1];
    let next = 1;
    while (next < times.length-1 && times[next] < t) next++;
    const width = path === 'rotation' ? 4 : 3;
    const a = values.subarray((next-1)*width, next*width), b = values.subarray(next*width, (next+1)*width);
    const fraction = (t-times[next-1])/(times[next]-times[next-1]);
    const sign = path === 'rotation' && V.dot(a,b) < 0 ? -1 : 1;
    const value = Array.from(a, (v,i) => lerp(v, sign*b[i], fraction));
    pose[node][path] = path === 'rotation' ? V.unit(value) : value;
  }
}

function nodeMatrices(doc, pose) {
  const world = [], visible = [];
  function visit(i, parent, show) {
    const state = pose[i];
    world[i] = multiply(parent, trs(state));
    visible[i] = show && (!state.scale || state.scale.every(n => Math.abs(n) > 1e-7));
    for (const child of doc.nodes[i].children || []) visit(child, world[i], visible[i]);
  }
  for (const i of doc.scenes[doc.scene].nodes) visit(i, identity(), true);
  return {world, visible};
}

function meshBounds(mesh) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  const p=mesh.positions;
  for (let i=0;i<p.length;i+=3) {
    for (let axis=0;axis<3;axis++) {
      const value=p[i+axis];
      min[axis]=Math.min(min[axis],value);
      max[axis]=Math.max(max[axis],value);
    }
  }
  return {center:V.mix(min,max,.5),half:V.scale(V.sub(max,min),.5)};
}

class V7Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl', {antialias: true, alpha: false});
    if (!gl) throw Error('WebGL is unavailable.');
    const uvNormals=this.uvNormals=Boolean(gl.getExtension('OES_standard_derivatives'));
    const vertex = `
      attribute vec3 position, normal;
      attribute vec2 uv;
      uniform mat4 world, vp;
      varying vec3 N, P, local, localNormal;
      varying vec2 UV;
      void main() {
        vec4 p = world * vec4(position, 1.0);
        P = p.xyz;
        vec3 x=world[0].xyz, y=world[1].xyz, z=world[2].xyz;
        vec3 first=cross(y,z);
        mat3 cofactors=mat3(first,cross(z,x),cross(x,y));
        N=cofactors*normal*sign(dot(x,first));
        localNormal=normal;
        UV = uv;
        local = position;
        gl_Position = vp * p;
      }`;
    const fragment = (uvNormals?'#extension GL_OES_standard_derivatives : enable\n#define UV_NORMALS\n':'')+`
      precision highp float;
      varying vec3 N, P, local, localNormal;
      varying vec2 UV;
      uniform vec4 color;
      uniform vec3 eye, emissive, sunDirection;
      uniform vec3 solar; // daylight, warmth, direct light
      uniform sampler2D tex, finishMap, normalMap, liveryMap;
      uniform mat4 world;
      uniform vec4 finish, liveryCoat;
      uniform vec2 liveryProjection;
      uniform bool textured, crt, cylindricalFinish, hangarView, cockpitView;
      uniform float glass, normalScale;
      uniform int paint, contactMark;

      vec2 mirroredTile(vec2 uv) {
        return 1.0-abs(mod(uv,2.0)-1.0);
      }

      vec3 sampleLivery(vec3 base, vec3 donor) {
        vec3 normal=normalize(localNormal);
        vec3 weights=pow(abs(normal),vec3(5.0));
        weights/=max(dot(weights,vec3(1.0)),.0001);
        vec3 uv=local*liveryProjection.x+vec3(.17,.61,.37);
        vec3 coat=texture2D(liveryMap,mirroredTile(uv.zy)).rgb*weights.x
          +texture2D(liveryMap,mirroredTile(uv.xz)).rgb*weights.y
          +texture2D(liveryMap,mirroredTile(uv.xy)).rgb*weights.z;
        float luminosity=dot(coat,vec3(.299,.587,.114));
        if (liveryProjection.y>.5) {
          // The same generated wear can be used on unpainted bomber skins.
          coat=vec3(.62,.64,.65)+(luminosity-.36)*.33;
        } else {
          coat=mix(liveryCoat.rgb,coat,smoothstep(-.72,-.08,normal.y));
        }
        // Keep high-contrast insignia, stripes and trim from the donor UVs.
        float chroma=max(max(donor.r,donor.g),donor.b)-min(min(donor.r,donor.g),donor.b);
        float luminance=dot(donor,vec3(.299,.587,.114));
        float contrast=textured ? max(smoothstep(.72,.88,luminance),1.0-smoothstep(.065,.15,luminance)) : 0.0;
        float trim=max(contrast,smoothstep(.28,.43,chroma));
        if ((paint==1 || paint==2 || paint==3) && local.z<(paint==3?-3.2:-3.3)) trim=1.0;
        return mix(base,coat,liveryCoat.a*(1.0-trim));
      }

      // Project the same tile along the three mesh axes. GB stores the two
      // signed height slopes, R is tone, and A is roughness variation.
      vec2 sampleFinish(inout vec3 n) {
        if (cylindricalFinish) {
          // Keep the angular wrap under the fuselage and tile ten times around it.
          float angle=atan(-local.x,local.y);
          vec2 uv=vec2(angle*1.59154943,local.z/finish.x);
          vec4 grain=texture2D(finishMap,uv);
          vec2 slope=grain.gb*2.0-1.0;
          vec2 tangent=vec2(-local.y,local.x)/max(length(local.xy),.001);
          vec3 gradient=mat3(world)*vec3(tangent*slope.x,slope.y);
          n=normalize(n-finish.y*(gradient-n*dot(gradient,n)));
          return grain.ra;
        }
        vec3 weight=pow(abs(normalize(localNormal)),vec3(6.0));
        weight/=max(dot(weight,vec3(1.0)),.0001);
        vec3 uv=local/finish.x;
        vec4 x=texture2D(finishMap,uv.yz);
        vec4 y=texture2D(finishMap,uv.zx);
        vec4 z=texture2D(finishMap,uv.xy);
        vec2 dx=x.gb*2.0-1.0, dy=y.gb*2.0-1.0, dz=z.gb*2.0-1.0;
        vec3 slope=vec3(0.0,dx)*weight.x+vec3(dy.y,0.0,dy.x)*weight.y+vec3(dz,0.0)*weight.z;
        slope=mat3(world)*slope;
        n=normalize(n-finish.y*(slope-n*dot(slope,n)));
        return x.ra*weight.x+y.ra*weight.y+z.ra*weight.z;
      }

      void main() {
        vec3 n = normalize(N), v = normalize(eye-P);
        if (dot(n,v)<0.0) n = -n;
        #ifdef UV_NORMALS
        if (normalScale>0.0) {
          vec3 px=dFdx(P), py=dFdy(P);
          vec2 ux=dFdx(UV), uy=dFdy(UV);
          vec3 tangent=cross(py,n)*ux.x+cross(n,px)*uy.x;
          vec3 bitangent=cross(py,n)*ux.y+cross(n,px)*uy.y;
          float scale=inversesqrt(max(max(dot(tangent,tangent),dot(bitangent,bitangent)),1e-16));
          vec3 bump=texture2D(normalMap,UV).rgb*2.0-1.0;
          n=normalize(n*max(bump.z,.1)+normalScale*scale*(tangent*bump.x+bitangent*bump.y));
        }
        #endif
        vec3 sun = hangarView?normalize(vec3(-.62,.79,.32)):sunDirection;
        float direct=hangarView?1.0:solar.z;
        vec3 sunlight=mix(vec3(1.0),vec3(1.0,.69,.44),solar.y*.63);
        bool surfaced=finish.x>0.0;
        vec2 grain=vec2(.5);
        if (surfaced && normalScale==0.0) grain=sampleFinish(n);
        float lit = mix(.18,.48,solar.x)+.53*direct*max(0.0,dot(n,sun))
          +mix(.06,.13,solar.x)*max(0.0,dot(n,normalize(vec3(.8,-.4,-.4))));
        if (hangarView) {
          vec3 rimLight=normalize(vec3(.71,.37,-.83));
          lit=.32+.58*max(0.0,dot(n,sun))+.24*max(0.0,dot(n,rimLight))
            +.12*smoothstep(-1.0,1.0,n.y);
        }
        if (cockpitView) lit+=.33+.13*max(0.0,dot(n,v));
        float sheen = pow(max(0.0,dot(n,normalize(sun+v))),26.0)*.15*direct;
        vec3 c = color.rgb;
        float pattern = smoothstep(-.12,.22, sin(local.x*1.9 + sin(local.z*1.7))*sin(local.z*2.4-local.x*.6));
        if (hangarView && (paint==1 || paint==2 || paint==4)) {
          // Broad, soft-edged paint patches on the upper surfaces.
          vec2 uv=local.xz*.077;
          float field=texture2D(finishMap,uv+vec2(.19,.07)).r;
          float second=texture2D(finishMap,uv*.64+vec2(.51,.38)).r;
          float boundary=smoothstep(.465,.535,mix(field,second,.37));
          vec3 lightPaint=paint==4?vec3(.38,.42,.44):vec3(.43,.45,.42);
          vec3 darkPaint=paint==4?vec3(.25,.32,.24):vec3(.29,.33,.31);
          c=mix(mix(lightPaint,darkPaint,boundary),vec3(.53,.58,.59),smoothstep(.17,.77,-localNormal.y)*.9);
          if ((paint==1 || paint==2) && local.z < -3.3) c=vec3(.76,.61,.12);
        } else if (paint==1 || paint==2) {
          c = mix(vec3(.28,.34,.32),vec3(.44,.48,.46),pattern);
          if (local.z < -3.3) c = vec3(.76,.61,.12);
        } else if (paint==3) {
          c = local.z < -3.2 ? vec3(.65,.15,.12) : vec3(.61,.65,.67);
        } else if (paint==4) {
          c = mix(vec3(.26,.34,.42),vec3(.22,.32,.22),pattern);
        } else if ((paint==5 || (hangarView && paint==6)) && (!surfaced || hangarView)) c = vec3(.62,.65,.64);
        else if (paint==7) {
          c=mix(vec3(.38,.38,.23),vec3(.55,.55,.50),smoothstep(.04,.71,-localNormal.y));
        } else if (paint==8) {
          c=mix(vec3(.82,.62,.44),vec3(.62,.63,.61),smoothstep(.04,.71,-localNormal.y));
        }
        vec4 sampleColor = textured ? texture2D(tex,UV) : vec4(1.0);
        c *= sampleColor.rgb;
        if (liveryCoat.a>0.0) c=sampleLivery(c,textured?sampleColor.rgb:c);
        if (surfaced) {
          float roughness=clamp(finish.z+(grain.y-.5)*.52,.12,.96);
          float metal=finish.w;
          float halfAngle=max(0.0,dot(n,normalize(sun+v)));
          float sparkle=pow(halfAngle,mix(104.0,6.0,roughness))*direct;
          vec3 reflected=reflect(-v,n);
          float reflection=smoothstep(-.32,.85,reflected.y);
          if (hangarView) {
            float strip=smoothstep(.78,.94,dot(reflected,normalize(vec3(-.58,.82,.18))));
            reflection+=strip*.65;
          }
          c*=mix(.71,1.27,grain.x);
          vec3 specular=mix(vec3(.06),c,metal*.83);
          c=c*lit*(1.0-metal*.51)
            +specular*(sparkle*(1.14-.61*roughness)+metal*(.18+.46*reflection));
        } else {
          c=c*lit+vec3(sheen);
        }
        c=c*sunlight+emissive;
        float alpha = color.a * sampleColor.a;
        if (glass>0.0) {
          vec3 reflected = reflect(-v,n);
          float facing = clamp(dot(n,v),0.0,1.0);
          float fresnel = .04+.96*pow(1.0-facing,5.0);
          float sunAngle = max(0.0,dot(reflected,sun));
          float halo = pow(sunAngle,18.0)*direct;
          float glint = pow(sunAngle,105.0)*direct;
          float horizon = pow(max(0.0,1.0-abs(reflected.y)),11.0);
          vec3 skyReflection = mix(vec3(.78,.83,.80),vec3(.30,.53,.76),smoothstep(-.2,.75,reflected.y));
          skyReflection *= mix(vec3(.20,.28,.48),sunlight,solar.x);
          c = mix(c,skyReflection,.35+fresnel*.48)
            + glass*(vec3(.59,.70,.78)*(.23*horizon*solar.x)+sunlight*vec3(1.0,.88,.70)*(.40*halo+glint));
          alpha = clamp(alpha*.58+glass*(.27*fresnel+.07*horizon+.11*halo+.35*glint),0.0,.69);
        }
        float distance = length(P-eye);
        float fog = smoothstep(210.0,3400.0,distance);
        c = mix(c,mix(vec3(.07,.11,.21),vec3(.46,.60,.67),solar.x)*sunlight,fog*.83);
        if (crt) c = vec3(.16,1.0,.43)*(dot(c,vec3(.2126,.7152,.0722))*.86);
        if (contactMark==2) {
          c=mix(c,vec3(.12,.47,1.0),smoothstep(130.0,255.0,distance));
        }
        gl_FragColor = vec4(c,alpha);
      }`;
    this.program = this.compile(vertex, fragment);
    this.skyProgram = this.compile(
      'attribute vec2 p; varying vec2 screen; void main(){screen=p;gl_Position=vec4(p,0.,1.);}',
      `precision highp float;
       varying vec2 screen;
       uniform vec3 forward, right, up, cloudEye, sunDirection;
       uniform vec3 solar;
       uniform float aspect, time, halfView;
       uniform bool crt, hangar;
       uniform sampler2D cloudField;

       vec4 cloudLayer(vec3 ray,float altitude,vec2 phase,float coverage) {
         float distance=(altitude-cloudEye.y)/ray.y;
         if (distance<=0. || distance>=58000.) return vec4(0.);
         vec2 flow=time*vec2(12.,-5.);
         vec2 uv=(cloudEye.xz+ray.xz*distance-flow)/18400.+phase;
         float density=texture2D(cloudField,uv).r;
         float depth=smoothstep(coverage-.04,coverage+.13,density);
         // Dense cloud tops sit above the base plane and carry the finer relief.
         uv-=ray.xz*depth*(240./(18400.*max(.16,abs(ray.y))));
         density=mix(density,texture2D(cloudField,uv).r,.70);
         float swell=smoothstep(coverage-.035,coverage+.105,density);
         float towardSun=texture2D(cloudField,uv+sunDirection.xz*.012).r;
         float light=clamp(.70+(density-towardSun)*4.9,0.,1.);
         vec3 color=mix(vec3(.53,.64,.73),vec3(1.,.985,.94),light);
         float haze=smoothstep(5000.,42000.,distance);
         color=mix(color,vec3(.76,.82,.85),haze*.80);
         color*=mix(vec3(.19,.26,.46),vec3(1.),solar.x);
         color=mix(color,color*vec3(1.22,.68,.47),solar.y*(.46+light*.49));
         return vec4(color,swell*(1.-smoothstep(15000.,58000.,distance)));
       }

       void main(){
         vec3 d=normalize(forward+halfView*(screen.x*aspect*right+screen.y*up));
         vec3 c=mix(vec3(.54,.64,.69),vec3(.76,.82,.86),smoothstep(-.86,-.045,d.y));
         c=mix(c,vec3(.20,.41,.65),smoothstep(-.02,.73,d.y));
         if(!hangar){
           c=mix(mix(vec3(.073,.098,.19),vec3(.016,.027,.068),
             smoothstep(-.10,.76,d.y)),c,solar.x);
           float facing=clamp(dot(d,sunDirection),0.,1.);
           float horizon=exp(-6.5*abs(d.y));
           vec3 amber=vec3(1.,.36,.13);
           c=mix(c,amber,solar.y*horizon*(.16+.59*pow(facing,3.)));
           vec3 sunColor=mix(vec3(1.,.96,.81),vec3(1.,.56,.23),solar.y*.76);
           float aboveHorizon=smoothstep(-.012,.002,sunDirection.y);
           float disc=smoothstep(.99989,.99996,facing);
           float glare=.56*pow(facing,410.)+.24*pow(facing,30.);
           c+=sunColor*(glare+2.2*disc)*aboveHorizon;
           if(abs(d.y)>.002){
             vec4 lower=cloudLayer(d,1900.,vec2(.26,.53),.41);
             vec4 upper=cloudLayer(d,3400.,vec2(.71,.12),.50);
             if (d.y<0.) {
               c=mix(c,lower.rgb,lower.a);
               c=mix(c,upper.rgb,upper.a);
             } else {
               c=mix(c,upper.rgb,upper.a);
               c=mix(c,lower.rgb,lower.a);
             }
           }
         }
         if(hangar)c=mix(vec3(.035,.066,.062),vec3(.23,.36,.32),max(0.,1.-length(screen*vec2(.63,.72))));
         if(crt)c=vec3(.13,.79,.34)*dot(c,vec3(.22,.70,.08));
         gl_FragColor=vec4(c,1.);
       }`);
    this.a = Object.fromEntries(['position','normal','uv'].map(k => [k,gl.getAttribLocation(this.program,k)]));
    this.u = Object.fromEntries(['vp','world','eye','color','emissive','tex','textured','crt','paint','glass','normalMap','normalScale',
      'contactMark','finish','finishMap','cylindricalFinish','hangarView','cockpitView',
      'liveryMap','liveryCoat','liveryProjection','sunDirection','solar'].map(k => [k,gl.getUniformLocation(this.program,k)]));
    this.skyA = gl.getAttribLocation(this.skyProgram, 'p');
    this.skyU = Object.fromEntries(['forward','right','up','cloudEye','cloudField','aspect','time','halfView','crt','hangar',
      'sunDirection','solar'].map(k => [k,gl.getUniformLocation(this.skyProgram,k)]));
    this.skyTriangle = this.buffer(new Float32Array([-1,-1,3,-1,-1,3]));
    this.cloudField = this.cloudTexture();
    const finishes={...CABIN_FINISHES,...HANGAR_FINISHES};
    this.finishTextures = Object.fromEntries(Array.from(new Set(Object.values(finishes).map(f=>f.map)),
      name=>[name,this.finishTexture(name)]));
    this.assets = {};
    this.sharedTextures = new Map();
    this.textureReady = [];
    this.liveryMaps = new Map();
    this.surfaceLiveries = new Map();
    this.decal = this.labelTexture();
  }

  compile(vs, fs) {
    const gl = this.gl, program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  }

  buffer(values, target = this.gl.ARRAY_BUFFER) {
    const gl = this.gl, buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, values, gl.STATIC_DRAW);
    return buffer;
  }

  texture() {
    const gl = this.gl, texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, mode, gl.LINEAR);
    for (const mode of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, mode, gl.CLAMP_TO_EDGE);
    return texture;
  }

  upload(texture, image) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  }

  finishTexture(name) {
    const gl=this.gl, texture=gl.createTexture(), size=256;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,cabinSurfacePixels(name,size));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  cloudTexture() {
    const gl=this.gl, size=256;
    const pixels=new Uint8Array(size*size);
    const cell=(x,y,period)=>{
      const col=(x%period+period)%period, row=(y%period+period)%period;
      let hash=Math.imul(col+913,374761393)+Math.imul(row+period*41,668265263);
      hash=Math.imul(hash^(hash>>>13),1274126177);
      return ((hash^(hash>>>16))>>>0)/4294967295;
    };
    const noise=(u,v,period)=>{
      const x=Math.floor(u*period), y=Math.floor(v*period);
      const a=u*period-x, b=v*period-y;
      const sx=a*a*(3-2*a), sy=b*b*(3-2*b);
      return lerp(lerp(cell(x,y,period),cell(x+1,y,period),sx),
        lerp(cell(x,y+1,period),cell(x+1,y+1,period),sx),sy);
    };
    for (let j=0;j<size;j++) {
      for (let i=0;i<size;i++) {
        const u=(i+.5)/size, v=(j+.5)/size;
        const x=u+(noise(u,v,5)-.5)*.12, y=v+(noise(u+.43,v+.31,5)-.5)*.12;
        const density=.53*noise(x,y,7)+.26*noise(x,y,15)+.14*noise(x,y,34)+.07*noise(x,y,71);
        pixels[j*size+i]=Math.round(density*255);
      }
    }
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,size,size,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,pixels);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  labelTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#626945';
    ctx.fillRect(0,0,256,96);
    ctx.fillStyle = '#efe0a4';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('.50 CAL',128,43);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('AMMUNITION',128,72);
    const tex = this.texture();
    this.upload(tex,canvas);
    return tex;
  }

  primitive(positions, normals, uv, material, texture = null, indices = null) {
    return {positions, count: indices?.length ?? positions.length/3, material, texture,
      indices: indices && this.buffer(indices,this.gl.ELEMENT_ARRAY_BUFFER),
      p: this.buffer(positions), n: this.buffer(normals), uv: this.buffer(uv || new Float32Array(positions.length/3*2))};
  }

  generated(data, rgb) {
    const packed = new Float32Array(unpack(data).buffer), p = [], n = [];
    for (let i = 0; i < packed.length; i += 6) {
      p.push(packed[i], packed[i+1], packed[i+2]);
      n.push(packed[i+3], packed[i+4], packed[i+5]);
    }
    return this.primitive(new Float32Array(p),new Float32Array(n),null,{color: [...rgb,1]});
  }

  model(key) {
    if (this.assets[key]) return this.assets[key];
    // Embedded GLB with float attributes, optional uint16 indices, and native TRS.
    const bytes = unpack(V7_MODELS[key]), header = new DataView(bytes.buffer);
    const size = header.getUint32(12,true), binary = size+28;
    const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+size)));
    const access = index => {
      const a = doc.accessors[index], view = doc.bufferViews[a.bufferView];
      const size = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
      const Type = a.componentType===5123 ? Uint16Array : Float32Array;
      return new Type(bytes.buffer,binary+(view.byteOffset || 0)+(a.byteOffset || 0),a.count*size);
    };
    const textures=doc.textures.map(({source,sampler})=>
      this.sharedModelTexture(doc.images[source].uri,doc.samplers?.[sampler]?.wrapS===10497));
    const meshes = doc.meshes.map(mesh => mesh.primitives.map(primitive => {
      const a = primitive.attributes, m = doc.materials[primitive.material], pbr = m.pbrMetallicRoughness;
      const textureIndex = pbr.baseColorTexture?.index;
      const texture = textures[textureIndex] ?? null;
      const starboard=m.name==='painted_airframe_starboard';
      const authoredPaint=m.name==='painted_airframe' || starboard;
      const textureName = starboard?'paint1-starboard.png':doc.images[doc.textures[textureIndex]?.source]?.name;
      return this.primitive(access(a.POSITION),access(a.NORMAL),access(a.TEXCOORD_0),
        {name:m.name,color:pbr.baseColorFactor,emissive:m.emissiveFactor,blend:m.alphaMode==='BLEND',
          airframe:m.name==='airframe' || authoredPaint,authoredPaint,textureName,
          normalMap:this.uvNormals && m.normalTexture ? textures[m.normalTexture.index] : null,
          normalScale:m.normalTexture?.scale ?? 1,
          glass:m.alphaMode==='BLEND' && /glass|glazing/i.test(m.name)?1:0},texture,
        primitive.indices===undefined ? null : access(primitive.indices));
    }));
    const props = (doc.animations || []).find(a => a.name === 'Propellers');
    const channels = props ? props.channels.map(channel => {
      const s = props.samplers[channel.sampler];
      return {node: channel.target.node, path: channel.target.path, times: access(s.input), values: access(s.output)};
    }) : [];
    let items = doc.nodes.flatMap((n,i) => n.mesh === undefined ? [] :
      meshes[n.mesh].map(mesh => ({i, name:n.name, mesh,
        finish:key==='CABIN'?cabinFinish(n.name,mesh.material.name):undefined})));
    const rest = nodeMatrices(doc,doc.nodes);
    const fallbackRotors = new Map();
    if (!channels.length) {
      const bladeGroups = new Map();
      for (const i of items) {
        const match = i.name.match(/^(Exterior_(?:propeller|engine_[^_]+))_blade[0-9]+$/);
        if (!match) continue;
        if (!bladeGroups.has(match[1])) bladeGroups.set(match[1],[]);
        bladeGroups.get(match[1]).push(i);
      }
      for (const [group,blades] of bladeGroups) {
        const hub = items.find(i => i.name===group+'_hub');
        const coordinates = hub.mesh.positions;
        const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
        for (let k=0;k<coordinates.length;k++) {
          min[k%3]=Math.min(min[k%3],coordinates[k]);
          max[k%3]=Math.max(max[k%3],coordinates[k]);
        }
        const center = doc.extras?.propellerCenter ?? V.mix(min,max,.5);
        const rotor = {center,radius:0,direction:doc.extras?.rotorSpin?.[group] ?? 1};
        for (const i of blades) {
          const p=i.mesh.positions;
          for (let k=0;k<p.length;k+=3) rotor.radius=Math.max(rotor.radius,Math.hypot(p[k]-center[0],p[k+1]-center[1]));
          fallbackRotors.set(i.i,rotor);
        }
      }
    }
    const rotors = channels.length ? channels.map(c=>({node:c.node,radius:1.77})) : Array.from(new Set(fallbackRotors.values()));
    const cockpitKey = key+'_COCKPIT';
    const flightDeck = V7_MODELS[cockpitKey] ? this.model(cockpitKey) : null;
    const replacement = flightDeck?.items.find(item=>item.name==='Bomber_propeller');
    if (replacement) {
      items = items.flatMap(item=>{
        const blade=item.name.match(/^Exterior_(?:prop|engine)_[^_]+_blade([0-9]+)$/);
        if (!blade) return [item];
        if (blade[1]!=='0') return [];
        const rotor=fallbackRotors.get(item.i);
        return [{...item,mesh:replacement.mesh,offset:rotor?.center}];
      });
    }
    const cockpit = flightDeck?.cockpit ?? doc.extras?.cockpit ?? (key==='P51D' ?
      {center:[0,.23,-.65],open:{Sliding_canopy:{translation:[0,.06,.56]}}} : null);
    const openParts = new Map();
    for (const [name,{translation,pivot,roll,axis=[0,0,1]}] of Object.entries(cockpit?.open ?? {})) {
      const opening = pivot ?
        multiply(trs({translation:pivot,rotation:quaternion(axis,roll)}),trs({translation:V.scale(pivot,-1)})) :
        trs({translation});
      openParts.set(name,opening);
    }
    return this.assets[key] = {doc, items, channels, rotors, fallbackRotors, rest, cockpit, flightDeck, openParts,
      count: items.reduce((n,i) => n+i.mesh.count/3,0)};
  }

  loadImage(url,upload) {
    const image=new Image();
    this.textureReady.push(new Promise(resolve=>{
      image.onload=()=>{
        if (this.retired) { resolve(null); return; }
        try { upload(image); }
        catch (error) { resolve(error); return; }
        resolve(null);
      };
      image.onerror=()=>resolve(new Error('A texture could not be decoded.'));
      image.src=url;
    }));
  }

  sharedModelTexture(uri,repeat) {
    const key=uri+(repeat?':repeat':':clamp');
    if (this.sharedTextures.has(key)) return this.sharedTextures.get(key);
    const [mime,data]=MODEL_IMAGES[Number(uri.slice('gunner-image:'.length))];
    const texture=this.texture();
    this.sharedTextures.set(key,texture);
    this.loadImage('data:'+mime+';base64,'+data,image=>{
      this.upload(texture,image);
      if (repeat && (image.width & (image.width-1))===0 && (image.height & (image.height-1))===0) {
        const gl=this.gl;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    });
    return texture;
  }

  async waitForTextures() {
    const errors=await Promise.all(this.textureReady);
    const failure=errors.find(Boolean);
    if (failure) throw failure;
  }

  liveryTextures(key) {
    const livery=P47_LIVERIES[key];
    if (!livery) return null;
    if (!this.liveryMaps.has(key)) {
      const maps={};
      for (const [name,data] of Object.entries(livery.textures)) {
        const texture=this.texture();
        this.loadImage('data:image/jpeg;base64,'+data,image=>{
          this.upload(texture,image);
          maps[name]=texture;
        });
      }
      this.liveryMaps.set(key,maps);
    }
    return this.liveryMaps.get(key);
  }

  surfaceLivery(key,paint) {
    const livery=AIRFRAME_LIVERIES[key];
    if (!livery || (livery.bomber && paint===8)) return null;
    if (!this.surfaceLiveries.has(key)) {
      const texture=this.texture();
      this.surfaceLiveries.set(key,{painted:null,unpainted:null});
      this.loadImage('data:image/jpeg;base64,'+livery.texture,image=>{
        this.upload(texture,image);
        const gl=this.gl;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        const painted={texture,lower:livery.lower,strength:livery.strength,scale:livery.scale,metal:false};
        const unpainted={...painted,strength:.42,metal:true};
        this.surfaceLiveries.set(key,{painted,unpainted});
      });
    }
    const coats=this.surfaceLiveries.get(key);
    return livery.bomber && paint!==7?coats.unpainted:coats.painted;
  }

  queueModel(asset, root, time, {filter = () => true, pose = null, paint = 0, blur = true, canopyOpen = false, livery = null} = {}) {
    if (time !== null && asset.channels.length) {
      pose = asset.doc.nodes.map(n => ({...n}));
      animationPose(pose,asset.channels,time);
    }
    const cached = pose ? nodeMatrices(asset.doc,pose) : asset.rest;
    const liveryMaps=livery && this.liveryTextures(livery);
    const coat=livery && this.surfaceLivery(livery,paint);
    const rotors = new Map();
    if (time !== null) {
      for (const rotor of asset.rotors) {
        if (rotor.node !== undefined) {
          rotors.set(rotor,{disc:cached.world[rotor.node]});
          continue;
        }
        const rotation = trs({translation:rotor.center,rotation:quaternion([0,0,1],rotor.direction*(time%1)*Math.PI*2)});
        rotors.set(rotor,{disc:rotation, blades:multiply(rotation,trs({translation:V.scale(rotor.center,-1)}))});
      }
    }
    for (const {i,name,mesh,finish,offset} of asset.items) {
      if (cached.visible[i] && filter(name,mesh.material)) {
        const rotor=rotors.get(asset.fallbackRotors.get(i));
        let matrix=rotor ? multiply(rotor.blades,cached.world[i]) : cached.world[i];
        if (offset) matrix=multiply(matrix,trs({translation:offset}));
        const opened=canopyOpen && asset.openParts.get(name);
        if (opened) matrix=multiply(opened,matrix);
        let surface=finish;
        if (this.hangarView && mesh.material.airframe) {
          const metal=!liveryMaps && (coat?.metal || paint===5 || paint===6 || (paint===3 && livery!=='P38J'));
          surface=name==='Exterior_fuselage'?(metal?'fuselageMetal':'fuselagePaint'):
            (metal?'airframeMetal':'airframePaint');
        }
        const scheme=mesh.material.airframe && (!mesh.material.authoredPaint || paint===7 || paint===8)?paint:0;
        const texture=mesh.material.authoredPaint ? liveryMaps?.[mesh.material.textureName] : undefined;
        const exteriorPaint=mesh.material.airframe && !/prop|rotor|blade|spinner/i.test(name);
        this.queue(mesh,multiply(root,matrix),scheme,surface,texture,exteriorPaint?coat:null);
      }
    }
    if (blur && rotors.size) {
      this.disc ??= shape(this, [.33,.39,.42,.15], b => b.disc());
      for (const [rotor,state] of rotors) {
        const m = multiply(root,state.disc), radius=rotor.radius;
        this.queue(this.disc,multiply(m,trs({translation:[0,0,-.025],scale:[radius,radius,1]})));
      }
    }
  }

  queue(mesh, matrix, paint = 0, finish=mesh.material.finish, texture=mesh.texture, livery=null) {
    if (this.hangarView && paint===5) {
      finish=finish==='skin' || mesh.material.cylindrical?'fuselageMetal':'airframeMetal';
    } else if (this.hangarView && paint===7 && (!finish || finish==='skin')) {
      finish=finish==='skin' || mesh.material.cylindrical?'fuselagePaint':'airframePaint';
    }
    const item = {mesh, matrix, paint, finish, texture, livery, contactMark:this.contactMark};
    if (this.frustum) {
      const {center,half}=mesh.bounds ??= meshBounds(mesh);
      item.center=transform(matrix,center);
      item.half=[0,1,2].map(i=>
        Math.abs(matrix[i])*half[0]+Math.abs(matrix[i+4])*half[1]+Math.abs(matrix[i+8])*half[2]);
    }
    (mesh.material.blend ? this.alpha : this.opaque).push(item);
  }

  attribute(index, buffer, size) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.vertexAttribPointer(index,size,gl.FLOAT,false,0,0);
    gl.enableVertexAttribArray(index);
  }

  begin(eye, forward, up, crt, time, hangar, panel=null, reuseScene=false,cloudEye=eye,lighting=DAYLIGHT) {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1,2,
      Math.sqrt(3000000/Math.max(1,c.clientWidth*c.clientHeight)));
    const w = Math.max(1,Math.round(c.clientWidth*dpr)), h = Math.max(1,Math.round(c.clientHeight*dpr));
    if (c.width !== w || c.height !== h) { c.width=w; c.height=h; }
    if (!reuseScene) { this.opaque = []; this.alpha = []; this.contactMark = 0; }
    this.eye = eye;
    this.hangarView=hangar;
    const x=panel?Math.round(panel.x*dpr):0, y=panel?h-Math.round((panel.y+panel.h)*dpr):0;
    const viewWidth=panel?Math.max(1,Math.round((panel.x+panel.w)*dpr)-x):w;
    const viewHeight=panel?Math.max(1,h-Math.round(panel.y*dpr)-y):h;
    gl.viewport(x,y,viewWidth,viewHeight);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x,y,viewWidth,viewHeight);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.skyProgram);
    const right = V.unit(V.cross(up,forward)), vertical = V.cross(forward,right);
    const u = this.skyU, fov=panel?.fov ?? (hangar?HANGAR_FOV:FOV);
    gl.uniform3fv(u.forward,forward); gl.uniform3fv(u.right,right); gl.uniform3fv(u.up,vertical);
    gl.uniform3fv(u.cloudEye,cloudEye);
    gl.uniform3fv(u.sunDirection,lighting.direction);
    gl.uniform3f(u.solar,lighting.daylight,lighting.warmth,lighting.direct);
    gl.bindTexture(gl.TEXTURE_2D,this.cloudField);
    gl.uniform1i(u.cloudField,0);
    gl.uniform1f(u.aspect,viewWidth/viewHeight); gl.uniform1f(u.time,time); gl.uniform1i(u.crt,crt); gl.uniform1i(u.hangar,hangar);
    gl.uniform1f(u.halfView,Math.tan(fov/2));
    this.attribute(this.skyA,this.skyTriangle,2);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.program);
    const vp = this.vp = multiply(projection(viewWidth/viewHeight,fov),viewMatrix(eye,forward,up));
    this.frustum=panel?[0,1,2].flatMap(i=>[-1,1].map(sign=>
      [0,4,8,12].map(col=>vp[3+col]+sign*vp[i+col]))):null;
    gl.uniformMatrix4fv(this.u.vp,false,vp);
    gl.uniform3fv(this.u.eye,eye);
    gl.uniform3fv(this.u.sunDirection,lighting.direction);
    gl.uniform3f(this.u.solar,lighting.daylight,lighting.warmth,lighting.direct);
    gl.uniform1i(this.u.crt,crt);
    gl.uniform1i(this.u.hangarView,hangar);
    gl.uniform1i(this.u.tex,0);
    gl.uniform1i(this.u.finishMap,1);
    if (this.u.normalMap) gl.uniform1i(this.u.normalMap,2);
    gl.uniform1i(this.u.liveryMap,3);
    return vp;
  }

  draw(cockpitView=false) {
    const gl = this.gl, u = this.u, a = this.a;
    gl.uniform1i(u.cockpitView,cockpitView);
    const visible = ({center,half})=>!this.frustum || this.frustum.every(([x,y,z,d])=>
      x*center[0]+y*center[1]+z*center[2]+d+
        Math.abs(x)*half[0]+Math.abs(y)*half[1]+Math.abs(z)*half[2]>=0);
    let boundFinish=null, boundMap=null, boundNormal=null, boundLivery;
    const draw = ({mesh,matrix,paint,finish,texture,contactMark,livery}) => {
      const m = mesh.material;
      const surface=CABIN_FINISHES[finish] ?? HANGAR_FINISHES[finish];
      gl.uniformMatrix4fv(u.world,false,matrix);
      if (surface?.tint) gl.uniform4f(u.color,...surface.tint,m.color[3]);
      else gl.uniform4fv(u.color,m.color);
      if (surface!==boundFinish) {
        boundFinish=surface;
        gl.uniform1i(u.cylindricalFinish,Boolean(surface?.cylindrical));
        if (surface) gl.uniform4fv(u.finish,surface.values);
        else gl.uniform4f(u.finish,0,0,0,0);
      }
      if (surface && surface.map!==boundMap) {
        boundMap=surface.map;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,this.finishTextures[boundMap]);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform3fv(u.emissive,m.emissive || [0,0,0]);
      gl.uniform1i(u.paint,paint);
      gl.uniform1i(u.contactMark,contactMark);
      gl.uniform1f(u.glass,m.glass??0);
      gl.uniform1i(u.textured,Boolean(texture));
      if (texture) gl.bindTexture(gl.TEXTURE_2D,texture);
      if (u.normalScale) gl.uniform1f(u.normalScale,m.normalMap?m.normalScale:0);
      if (m.normalMap && m.normalMap!==boundNormal) {
        boundNormal=m.normalMap;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D,boundNormal);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (livery!==boundLivery) {
        boundLivery=livery;
        if (livery) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D,livery.texture);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform4f(u.liveryCoat,...livery.lower,livery.strength);
          gl.uniform2f(u.liveryProjection,1/livery.scale,Number(livery.metal));
        } else gl.uniform4f(u.liveryCoat,0,0,0,0);
      }
      this.attribute(a.position,mesh.p,3); this.attribute(a.normal,mesh.n,3); this.attribute(a.uv,mesh.uv,2);
      if (mesh.indices) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
      } else gl.drawArrays(gl.TRIANGLES,0,mesh.count);
    };
    for (const item of this.opaque) if (visible(item)) draw(item);
    const distance = item => V.length(V.sub(this.eye,[item.matrix[12],item.matrix[13],item.matrix[14]]));
    const transparent=this.alpha.filter(visible).sort((a,b) => distance(b)-distance(a));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    transparent.forEach(draw);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

class Geometry {
  constructor() { this.p = []; this.n = []; this.uv = []; }
  triangle(a,b,c, uv = [[0,0],[0,0],[0,0]], normals) {
    if (!normals) {
      const n=V.unit(V.cross(V.sub(b,a),V.sub(c,a)));
      normals=[n,n,n];
    }
    this.p.push(...a,...b,...c); this.n.push(...normals.flat()); this.uv.push(...uv.flat());
  }
  quad(a,b,c,d) {
    this.triangle(a,b,c,[[0,0],[1,0],[1,1]]);
    this.triangle(a,c,d,[[0,0],[1,1],[0,1]]);
  }
  smoothQuad([a,b,c,d],[na,nb,nc,nd]) {
    this.triangle(a,b,c,undefined,[na,nb,nc]);
    this.triangle(a,c,d,undefined,[na,nc,nd]);
  }
  beam(a,b,width,depth = width) {
    const f = V.unit(V.sub(b,a));
    const r = V.scale(V.unit(V.cross(Math.abs(f[1]) > .95 ? [1,0,0] : UP,f)),width/2);
    const u = V.scale(V.cross(f,V.unit(r)),depth/2);
    const corners = p => [V.add(V.add(p,r),u),V.add(V.sub(p,r),u),V.sub(V.sub(p,r),u),V.sub(V.add(p,r),u)];
    const s = corners(a), e = corners(b);
    for (let i=0;i<4;i++) this.quad(s[i],s[(i+1)%4],e[(i+1)%4],e[i]);
    this.quad(...s); this.quad(...e);
  }
  cylinder(a,b,radius,steps = 20,r2 = radius) {
    const axis=V.sub(b,a), f=V.unit(axis), r=V.unit(V.cross(Math.abs(f[1]) > .95 ? [1,0,0] : UP,f));
    const u = V.cross(f,r);
    const slope=(radius-r2)/V.length(axis);
    const offset = t => V.add(V.scale(r,Math.cos(t)),V.scale(u,Math.sin(t)));
    for (let i=0;i<steps;i++) {
      const p=offset(i/steps*Math.PI*2), q=offset((i+1)/steps*Math.PI*2);
      const c=V.add(a,V.scale(p,radius)), d=V.add(a,V.scale(q,radius));
      const e=V.add(b,V.scale(q,r2)), g=V.add(b,V.scale(p,r2));
      const np=V.unit(V.add(p,V.scale(f,slope))), nq=V.unit(V.add(q,V.scale(f,slope)));
      this.smoothQuad([c,d,e,g],[np,nq,nq,np]);
      this.triangle(a,c,d); this.triangle(b,e,g);
    }
  }
  disc() {
    for (let i=0;i<32;i++) {
      const p = n => [Math.cos(n*Math.PI/16),Math.sin(n*Math.PI/16),0];
      this.triangle([0,0,0],p(i),p(i+1));
    }
  }
}

function shape(renderer, color, fill, texture = null, emissive = null, glass = 0) {
  const g = new Geometry();
  fill(g);
  return renderer.primitive(new Float32Array(g.p),new Float32Array(g.n),new Float32Array(g.uv),
    {color,blend:color[3]<1,emissive,glass},texture);
}


const GUN_LIMIT = radians(20);
const WAIST_SILL_LIMIT = radians(-13);
const CROSS_LIMIT = radians(58);
const CROSS_TIME = 2;
const FADE_CROSS_TIME = 1;
const SHOT_INTERVAL = .250;
const BELT_FEED_TIME = .058;
const CASE_LIFETIME = 1.2;
const SHOT_SPEED = 780;
const BARREL_LINE = [[0,.015,.14], [0,.015,-.95]]; // In the v7 inboard-offset node.
const WAIST_REAR_SIGHT = [0,.19,.080];
const WAIST_FRONT_SIGHT = [0,.19,-.873];
const TAIL_REFLECTOR = [0,.202,.15];
const TAIL_GLASS_HALF_HEIGHT = .039;
const DOWNRANGE = [0,0,-1];
const B17_ROOT = nativeToGame(V7_CABIN.waistOrigin);
const AIRCRAFT_ROOT = nativeToGame(0);
const CHIN_POST = 2;
const DORSAL_POST = 3;
const BALL_POST = 4;
const SPERRY_POSTS = [DORSAL_POST,BALL_POST];
const SPERRY_PIVOT = {[DORSAL_POST]:[0,1.27,8.75],[BALL_POST]:V7_CABIN.ballMount.center};
const SPERRY_GUN_SPACING = {[DORSAL_POST]:.31,[BALL_POST]:.356};
const BALL_RADIUS = 44*.0254/2;
const POST_REST_PITCH = {[DORSAL_POST]:radians(18),[BALL_POST]:radians(-48)};
const CHIN_GUN_SPACING = .381; // Bendix Model D, 15 inches between bores.
const CHIN_SIGHT_CENTER = [0,.26,14.50];
const CHIN_SIGHT_DISTANCE = .38;
const CHIN_HOUSING_ORIGIN = [0,-.82,13.40];
const GUN_POSTS = [1,-1,0,CHIN_POST,DORSAL_POST,BALL_POST];
const TURRET_HIT_LIMIT = 2;
const turretDisabled = gun => gun.directHits>=TURRET_HIT_LIMIT;
const POST_LIMITS = {
  1:[[-GUN_LIMIT,GUN_LIMIT],[WAIST_SILL_LIMIT,GUN_LIMIT]],
  '-1':[[-GUN_LIMIT,GUN_LIMIT],[WAIST_SILL_LIMIT,GUN_LIMIT]],
  0:[[-30,30].map(radians),[-25,25].map(radians)],
  [CHIN_POST]:[[-86,86].map(radians),[-46,26].map(radians)],
  [DORSAL_POST]:[[-Math.PI,Math.PI],[0,radians(85)]],
  [BALL_POST]:[[-Math.PI,Math.PI],[-Math.PI/2,0]]
};
const POST_HEADING = {1:Math.PI/2,'-1':-Math.PI/2,0:Math.PI,[CHIN_POST]:0,[DORSAL_POST]:0,[BALL_POST]:0};
const isWaistPost = side => Math.abs(side)===1;
const crossDuration = (from,to) => isWaistPost(from) && isWaistPost(to) ? CROSS_TIME : FADE_CROSS_TIME;
const isSperryPost = side => SPERRY_POSTS.includes(side);
const exteriorSperryPart = name=>/^Exterior(?:Gun_(Dorsal|Ball)_|_turret_(-4\.9852|-0\.9064)$)/.test(name);

function postAngles(side,d) {
  return [wrapAngle(Math.atan2(d[0],d[2])-POST_HEADING[side]),Math.atan2(d[1],Math.hypot(d[0],d[2]))];
}

function postCanTraverse(side,[yaw,pitch]) {
  const [[minYaw,maxYaw],[minPitch,maxPitch]]=POST_LIMITS[side];
  return yaw>=minYaw && yaw<=maxYaw && pitch>=minPitch && pitch<=maxPitch;
}

function postAimRatio(side,angles) {
  if (isSperryPost(side)) {
    const [low,high]=POST_LIMITS[side][1], pitch=angles[1];
    if (pitch<low || pitch>high) return 1+Math.min(Math.abs(pitch-low),Math.abs(pitch-high))/radians(12);
    return Math.abs(pitch-POST_REST_PITCH[side])/Math.max(POST_REST_PITCH[side]-low,high-POST_REST_PITCH[side]);
  }
  return Math.max(...angles.map((angle,i)=>angle/POST_LIMITS[side][i][angle<0?0:1]));
}

function smoothProfile(profile,t) {
  const index=clamp(t,0,1)*(profile.length-1), i=Math.min(Math.floor(index),profile.length-2);
  const f=index-i, f2=f*f, f3=f2*f, first=profile[i], second=profile[i+1];
  return first.map((a,k)=>{
    const b=second[k], previous=profile[Math.max(i-1,0)][k], next=profile[Math.min(i+2,profile.length-1)][k];
    const tangentA=(b-previous)/2, tangentB=(next-a)/2;
    return clamp((2*f3-3*f2+1)*a+(f3-2*f2+f)*tangentA+
      (-2*f3+3*f2)*b+(f3-f2)*tangentB,Math.min(a,b),Math.max(a,b));
  });
}

function revolvedSkin(g,point,rings,sectors) {
  const rows=Array.from({length:rings+1},(_,j)=>Array.from({length:sectors},(_,i)=>{
    const t=j/rings, angle=i*2*Math.PI/sectors, dt=.0005;
    const sample=clamp(t,dt,1-dt);
    const tangent=V.sub(point(sample,angle+dt),point(sample,angle-dt));
    const slope=V.sub(point(clamp(t+dt,0,1),angle),point(clamp(t-dt,0,1),angle));
    return {p:point(t,angle),n:V.unit(V.cross(tangent,slope))};
  }));
  for (let j=0;j<rings;j++) for (let i=0;i<sectors;i++) {
    const next=(i+1)%sectors, corners=[rows[j][i],rows[j][next],rows[j+1][next],rows[j+1][i]];
    g.smoothQuad(corners.map(v=>v.p),corners.map(v=>v.n));
  }
}

function ellipsoidSkin(g,center,radius,rings,sectors,include=()=>true) {
  const rows=Array.from({length:rings+1},(_,j)=>Array.from({length:sectors},(_,i)=>{
    const theta=j*Math.PI/rings, phi=i*2*Math.PI/sectors;
    const v=[Math.sin(theta)*Math.cos(phi),Math.sin(theta)*Math.sin(phi),Math.cos(theta)];
    return {p:v.map((a,k)=>center[k]+a*radius[k]),n:V.unit(v.map((a,k)=>a/radius[k]))};
  }));
  for (let j=0;j<rings;j++) for (let i=0;i<sectors;i++) {
    if (!include(j,i)) continue;
    const next=(i+1)%sectors, corners=[rows[j][i],rows[j][next],rows[j+1][next],rows[j+1][i]];
    g.smoothQuad(corners.map(v=>v.p),corners.map(v=>v.n));
  }
}

function roundedFrame(g,path,guide,width,depth=width,closed=false) {
  const sides=12;
  const at=i=>path[closed?(i+path.length)%path.length:clamp(i,0,path.length-1)];
  const rows=path.map((point,i)=>{
    const tangent=V.unit(V.sub(at(i+1),at(i-1)));
    const right=V.unit(V.cross(guide,tangent)), up=V.cross(tangent,right);
    return Array.from({length:sides},(_,j)=>{
      const angle=j*2*Math.PI/sides, x=Math.cos(angle), y=Math.sin(angle);
      const offset=V.add(V.scale(right,x*width/2),V.scale(up,y*depth/2));
      return {p:V.add(point,offset),n:V.unit(V.add(V.scale(right,x/width),V.scale(up,y/depth)))};
    });
  });
  for (let i=0;i<path.length-(closed?0:1);i++) for (let j=0;j<sides;j++) {
    const end=rows[(i+1)%path.length], next=(j+1)%sides;
    const corners=[rows[i][j],rows[i][next],end[next],end[j]];
    g.smoothQuad(corners.map(v=>v.p),corners.map(v=>v.n));
  }
  if (!closed) for (let i=0;i<sides;i++) {
    const next=(i+1)%sides;
    g.triangle(path[0],rows[0][i].p,rows[0][next].p);
    g.triangle(path.at(-1),rows.at(-1)[next].p,rows.at(-1)[i].p);
  }
}

// Cut actual openings while preserving the interpolated normals on each cut edge.
// Every plane is positive on the inside of the opening.
function cutMeshOpenings(g, openings) {
  const {p,n}=g;
  g.p=[]; g.n=[]; g.uv=[];
  for (let i=0;i<p.length;i+=9) {
    let faces=[[0,3,6].map(j=>({point:p.slice(i+j,i+j+3),normal:n.slice(i+j,i+j+3)}))];
    for (const planes of openings) {
      faces=faces.flatMap(face=>{
        if (planes.some(distance=>face.every(v=>distance(v.point)<=0))) return [face];
        const outside=[];
        for (const distance of planes) {
          const inner=[], outer=[];
          for (let j=0;j<face.length;j++) {
            const a=face[j], b=face[(j+1)%face.length], da=distance(a.point), db=distance(b.point);
            if (da>=0) inner.push(a);
            if (da<=0) outer.push(a);
            if (da*db<0) {
              const t=da/(da-db);
              const edge={point:V.mix(a.point,b.point,t),normal:V.mix(a.normal,b.normal,t)};
              inner.push(edge);
              outer.push(edge);
            }
          }
          if (outer.length>=3) outside.push(outer);
          if (inner.length<3) break;
          face=inner;
        }
        return outside;
      });
    }
    for (const face of faces) for (let j=1;j<face.length-1;j++) {
      const vertices=[face[0],face[j],face[j+1]];
      const [a,b,c]=vertices.map(v=>v.point);
      if (V.length(V.cross(V.sub(b,a),V.sub(c,a)))>1e-10) {
        g.triangle(a,b,c,undefined,vertices.map(v=>v.normal));
      }
    }
  }
}

function twinGunPorts(spacing, halfWidth, ...planes) {
  return [-spacing,spacing].map(x=>[p=>p[0]-x+halfWidth,p=>x+halfWidth-p[0],...planes]);
}

function meshPanel(g,point,horizontal,vertical) {
  for (let i=0;i<horizontal;i++) for (let j=0;j<vertical;j++) {
    const u=i/horizontal, nextU=(i+1)/horizontal, v=j/vertical, nextV=(j+1)/vertical;
    g.quad(point(u,v),point(nextU,v),point(nextU,nextV),point(u,nextV));
  }
}

function makeCheyenne(renderer) {
  const metal=[.43,.46,.41,1], dark=[.19,.21,.18,1];
  const rear=(u,v)=>{
    const across=u*2-1;
    return [across*lerp(.252,.186,v),lerp(.718,.893,v)+.012*(1-across*across)*v,
      lerp(-7.018,-6.973,v)+.034*across*across];
  };
  const side=(sign,u,v)=>V.mix(rear(sign>0?1:0,v),[sign*lerp(.326,.215,v),lerp(.718,.913,v),-6.624],u);
  const glazing=shape(renderer,[.34,.57,.65,.21],g=>{
    meshPanel(g,rear,46,33);
    for (const sign of [-1,1]) meshPanel(g,(u,v)=>side(sign,u,v),30,25);
  },null,null,1);
  const frame=shape(renderer,metal,g=>{
    for (const level of [0,1]) {
      roundedFrame(g,Array.from({length:33},(_,i)=>rear(i/32,level)),UP,.025,.022);
      for (const sign of [-1,1]) {
        g.beam(side(sign,0,level),side(sign,1,level),.023,.022);
      }
    }
    for (const sign of [-1,1]) {
      const edge=sign>0?1:0;
      g.beam(rear(edge,0),rear(edge,1),.024,.026);
      g.beam(side(sign,.53,0),side(sign,.53,1),.018,.018);
      g.beam(side(sign,1,0),side(sign,1,1),.028,.025);
    }
    for (let i=0;i<19;i++) {
      const p=rear(i/18,0);
      g.cylinder(p,V.add(p,[0,0,-.010]),.004,10);
    }
    for (const sign of [-1,1]) for (let i=1;i<9;i++) {
      const p=side(sign,i/9,1);
      g.cylinder(p,V.add(p,[sign*.009,.005,0]),.0036,10);
    }
  });
  const fairing=shape(renderer,metal,g=>{
    for (const sign of [-1,1]) {
      meshPanel(g,(u,v)=>V.mix(side(sign,u,0),[sign*lerp(.28,.335,u),lerp(.642,.617,u),lerp(-6.949,-6.624,u)],v),
        32,12);
    }
  });
  const backing=shape(renderer,dark,g=>{
    const panel=(u,v)=>{
      const across=u*2-1;
      return [across*lerp(.12,.19,v),lerp(.29,.647,v),-6.16+.025*across*across];
    };
    meshPanel(g,panel,36,12);
  });
  const shield=shape(renderer,metal,g=>{
    ellipsoidSkin(g,[0,-.125,-.172],[.278,.214,.254],48,96);
    const slots=twinGunPorts(.12,.070,p=>-.065-p[2],p=>p[1]+.304);
    cutMeshOpenings(g,[[p=>p[2]+.110],...slots]);
  });
  const shieldRim=shape(renderer,dark,g=>{
    const z=-.126, scale=Math.sqrt(1-((z+.172)/.254)**2);
    const rim=Array.from({length:96},(_,i)=>{
      const a=i*Math.PI/48;
      return [.278*scale*Math.cos(a),-.125+.214*scale*Math.sin(a),z];
    });
    roundedFrame(g,rim,[0,0,1],.027,.024,true);
    cutMeshOpenings(g,twinGunPorts(.12,.070,p=>-.065-p[2]));
    // The flange behind the face joins all three shield panels.
    meshPanel(g,(u,v)=>{
      const a=u*2*Math.PI;
      return [lerp(.269,.293,v)*Math.cos(a),-.088+lerp(.244,.276,v)*Math.sin(a),lerp(-.116,-.077,v)];
    },112,5);
  });
  const trays=shape(renderer,[.26,.26,.20,1],g=>{
    for (const hand of [-1,1]) {
      const x=hand*.129;
      g.beam([x,.322,-6.05],[x,.322,-6.59],.093,.032);
      for (const side of [-1,1]) {
        const edge=x+side*.046;
        g.beam([edge,.344,-6.05],[edge,.344,-6.59],.013,.035);
        for (let i=0;i<10;i++) {
          const z=-6.075-i*.052;
          g.cylinder([edge,.358,z],[edge,.364,z],.0038,10);
        }
      }
    }
  });
  const feeds=shape(renderer,[.45,.36,.22,1],g=>{
    for (const side of [-1,1]) for (let i=0;i<19;i++) {
      const x=side*.129, z=-6.06-i*.029;
      g.cylinder([x-.045,.341,z],[x+.027,.341,z],.008,10,.008);
      g.cylinder([x+.027,.341,z],[x+.045,.341,z],.008,10,.003);
    }
  });
  const floor=shape(renderer,dark,g=>{
    g.beam([0,.292,-6.07],[0,.292,-6.66],.275,.037);
    g.beam([0,.309,-6.54],[0,.397,-6.78],.038);
    g.beam([-.096,.397,-6.78],[.096,.397,-6.78],.022,.024);
  });
  return {glazing,frame,fairing,backing,shield,shieldRim,trays,feeds,floor};
}

function barrelJacket(g,radius,start,end) {
  const rings=42, sectors=48, y=BARREL_LINE[0][1];
  const point=(j,i,r)=>[r*Math.cos(i*2*Math.PI/sectors),y+r*Math.sin(i*2*Math.PI/sectors),lerp(start,end,j/rings)];
  for (let j=0;j<rings;j++) for (let i=0;i<sectors;i++) {
    const a=i%12, b=j%5;
    if (j>2 && j<rings-2 && (b===1 || b===2) && (a===4 || a===5 || a===6)) continue;
    const normal=i=>[Math.cos(i*2*Math.PI/sectors),Math.sin(i*2*Math.PI/sectors),0];
    g.smoothQuad([point(j,i,radius),point(j,i+1,radius),point(j+1,i+1,radius),point(j+1,i,radius)],
      [normal(i),normal(i+1),normal(i+1),normal(i)]);
  }
  g.cylinder([0,y,start],[0,y,end],radius*.51,32);
}

function barrelTip(g,radius,start,end) {
  const y=BARREL_LINE[0][1], bore=radius*.51;
  const lip=end+.012, recess=end+.023, sectors=48;
  g.cylinder([0,y,start],[0,y,lip],radius*.81,sectors);
  const point=(a,r,z)=>[Math.cos(a)*r,y+Math.sin(a)*r,z];
  for (let i=0;i<sectors;i++) {
    const a=i*2*Math.PI/sectors, b=(i+1)*2*Math.PI/sectors;
    g.quad(point(a,radius,lip),point(b,radius,lip),point(b,radius,end),point(a,radius,end));
    g.quad(point(a,radius,end),point(b,radius,end),point(b,bore,end),point(a,bore,end));
    g.quad(point(a,bore,end),point(b,bore,end),point(b,bore,recess),point(a,bore,recess));
  }
}

function receiverFittings(renderer,compact=false) {
  const width=compact?.054:.0825, cover=compact?.065:.097, rear=compact?.212:.22;
  const mesh=shape(renderer,[.33,.34,.32,1],g=>{
    for (const side of [-1,1]) {
      const x=side*width;
      for (const z of [-.102,-.053,.132,.179]) {
        g.cylinder([x,.012,z],[x+side*.004,.012,z],.006,12);
      }
      g.beam([x,.036,-.088],[x,.036,.206],.008,.006);
      const hinge=x*.89;
      g.cylinder([hinge,cover-.016,.151],[hinge,cover-.016,.197],.010,16);
      g.beam([x,.029,rear-.021],[x,.029,rear+.007],.017,.018);
    }
    // Keep the top cover detail outside the sight axis.
    g.beam([-.032,cover,.12],[-.032,cover,.189],.014,.008);
    g.beam([.032,cover,.12],[.032,cover,.189],.014,.008);
  });
  return finishCabinMesh(mesh,'steel');
}

function makeSperryModels(renderer) {
  const steel=[.32,.36,.31,1], glazing=[.38,.60,.65,.24], dark=[.16,.19,.17,1];
  const domeRings=[[.646,0],[.639,.118],[.576,.275],[.424,.419],[.224,.508],[0,.538]];
  const domePoint=(ring,a)=>[ring[0]*Math.sin(a),ring[1],ring[0]*Math.cos(a)];
  const domeProfile=(t,a)=>domePoint(smoothProfile(domeRings,t),a);
  const dorsalPorts=twinGunPorts(SPERRY_GUN_SPACING[DORSAL_POST],.055,p=>p[2]+.045,p=>p[1]-.17);
  const dome=shape(renderer,glazing,g=>{
    revolvedSkin(g,domeProfile,40,112);
    cutMeshOpenings(g,dorsalPorts);
  },null,null,1);
  const domeFrame=shape(renderer,steel,g=>{
    const base=[.66,0];
    roundedFrame(g,Array.from({length:96},(_,i)=>domePoint(base,i*Math.PI/48)),UP,.047,.057,true);
    for (const x of [-.31,.31]) {
      // Longitudinal glazing bands follow the dome on each side of the gun slots.
      const [left,right]=[x-.074,x+.074].map(u=>{
        let low=0, high=1;
        for (let i=0;i<18;i++) {
          const middle=(low+high)*.5;
          if (smoothProfile(domeRings,middle)[0]>=Math.abs(u)) low=middle;
          else high=middle;
        }
        return angle=>{
          const [rad,y]=smoothProfile(domeRings,low*Math.sin(angle));
          return [u,y+.004,Math.sign(Math.cos(angle))*Math.sqrt(Math.max(0,rad*rad-u*u))];
        };
      });
      for (let i=0;i<56;i++) {
        const a=i*Math.PI/56,b=(i+1)*Math.PI/56;
        g.quad(left(a),right(a),right(b),left(b));
      }
    }
    for (const a of [-2.50,-1.51,1.51,2.50]) {
      roundedFrame(g,Array.from({length:36},(_,i)=>domeProfile(i/56,a)),
        [Math.cos(a),0,-Math.sin(a)],.025,.023);
    }
    for (const x of [-.47,.47]) {
      g.beam([x,-.60,0],[x,0,0],.051,.052);
      g.beam([x,-.27,-.20],[x,-.27,.26],.085,.11);
    }
    cutMeshOpenings(g,dorsalPorts);
    for (const side of [-1,1]) for (const edge of [-.059,.059]) {
      const x=side*SPERRY_GUN_SPACING[DORSAL_POST]+edge, path=[];
      for (let i=0;i<=80;i++) {
        const [radius,y]=smoothProfile(domeRings,i/80);
        if (y>=.17 && radius>Math.abs(x)) path.push([x,y,Math.sqrt(radius**2-x**2)+.003]);
      }
      roundedFrame(g,path,[1,0,0],.015,.017);
    }
  });
  const dorsalSkirt=shape(renderer,[.42,.46,.40,1],g=>{
    const track=(y,a)=>[.651*Math.sin(a),y,.651*Math.cos(a)];
    revolvedSkin(g,(t,a)=>track(lerp(-.135,-.012,t),a),5,112);
    for (const y of [-.129,-.021]) {
      roundedFrame(g,Array.from({length:96},(_,i)=>track(y,i*Math.PI/48)),UP,.019,.018,true);
    }
    for (let i=0;i<40;i++) {
      const a=i*Math.PI/20, p=track(-.052,a);
      g.cylinder(p,V.add(p,[.006*Math.sin(a),0,.006*Math.cos(a)]),.006,10);
    }
    for (const a of [-2.45,-1.62,-.75,.75,1.62,2.45]) {
      const low=track(-.113,a), high=track(-.073,a);
      g.beam(low,high,.027,.014);
      g.cylinder(high,V.add(high,[.009*Math.sin(a),0,.009*Math.cos(a)]),.006,12);
    }
  });
  const sphere=(c,phi,r=BALL_RADIUS)=>[r*Math.sin(c)*Math.cos(phi),r*Math.sin(c)*Math.sin(phi),r*Math.cos(c)];
  const ballPorts=twinGunPorts(SPERRY_GUN_SPACING[BALL_POST],.048,p=>p[1]+.034,p=>.064-p[1],p=>p[2]-.25);
  const ballSkin=(g,transparent)=>{
    ellipsoidSkin(g,[0,0,0],[BALL_RADIUS,BALL_RADIUS,BALL_RADIUS],44,80,(row,column)=>{
      const j=Math.floor(row/2), i=Math.floor(column/2);
      const glass=j<3 || (j>=4 && j<=7 && ((i>=4 && i<=14) || (i>=24 && i<=34)));
      return glass===transparent;
    });
    cutMeshOpenings(g,ballPorts);
  };
  const ball=shape(renderer,[.50,.53,.49,1],g=>ballSkin(g,false));
  const ballGlass=shape(renderer,glazing,g=>ballSkin(g,true),null,null,1);
  const ballBezel=shape(renderer,[.61,.63,.57,1],g=>{
    const rimTheta=3*Math.PI/22;
    meshPanel(g,(u,v)=>sphere(lerp(rimTheta-.012,rimTheta+.030,v),u*2*Math.PI,BALL_RADIUS+.007),96,3);
    for (let i=0;i<24;i++) {
      const p=sphere(rimTheta+.013,i*Math.PI/12,BALL_RADIUS+.007);
      g.cylinder(p,V.scale(p,1.012),.0048,10);
    }
    // The narrow metal borders meet the round sight window and follow the side panes.
    for (const col of [8,30,48,70]) {
      const phi=col*Math.PI/40;
      roundedFrame(g,Array.from({length:19},(_,i)=>sphere(lerp(8,16,i/18)*Math.PI/44,phi,BALL_RADIUS+.003)),
        [0,0,1],.011,.010);
      for (let i=0;i<6;i++) {
        const p=sphere(lerp(8.2,15.8,i/5)*Math.PI/44,phi,BALL_RADIUS+.007);
        g.cylinder(p,V.scale(p,1.008),.0035,10);
      }
    }
  });
  const ballWindow=shape(renderer,dark,g=>{
    for (const x of [-.27,.27]) {
      g.beam([x,-.18,-.31],[x,-.18,.31],.046);
      g.beam([x,-.17,.27],[x,-.034,.31],.035);
      g.beam([x,-.23,.39],[x,-.15,.39],.085,.030);
    }
    g.beam([-.20,-.29,-.21],[.20,-.29,-.21],.15,.069);
    g.beam([-.36,.23,-.11],[.36,.23,-.11],.062,.062);
    g.beam([-.24,-.163,.15],[.24,-.163,.15],.035,.030);
    for (const x of [-SPERRY_GUN_SPACING[BALL_POST],SPERRY_GUN_SPACING[BALL_POST]]) {
      const rim=Array.from({length:48},(_,i)=>{
        const a=i*Math.PI/24, px=x+.064*Math.cos(a), y=.015+.064*Math.sin(a);
        return [px,y,Math.sqrt(BALL_RADIUS**2-px**2-y**2)+.005];
      });
      roundedFrame(g,rim,[0,0,1],.031,.023,true);
    }
  });
  const ballBearing=shape(renderer,steel,g=>{
    const rim=t=>[.624*Math.cos(t),.27,.624*Math.sin(t)];
    roundedFrame(g,Array.from({length:96},(_,i)=>rim(i*Math.PI/48)),UP,.060,.038,true);
  });
  const ballAccess=shape(renderer,steel,g=>{
    const {radius,sides}=V7_CABIN.ballMount;
    const rim=Array.from({length:sides},(_,i)=>{
      const a=i*Math.PI*2/sides;
      return [radius*Math.cos(a),.610,radius*Math.sin(a)];
    });
    roundedFrame(g,rim,UP,.083,.064,true);
    for (const x of [-.624,.624]) for (const z of [-.11,.11]) {
      g.beam([x,.27,z],[x,.60,z],.030,.035);
    }
  });
  const dorsalStand=shape(renderer,[.29,.31,.23,1],g=>{
    for (const side of [-1,1]) {
      const x=side*.42;
      g.beam([x,-.60,-.13],[x,-.60,.24],.24,.048);
      g.beam([x,-.56,-.14],[x,-.23,-.14],.037);
      g.beam([x,-.56,.21],[x,-.26,.21],.037);
      g.beam([x,-.57,-.20],[x,-.10,.06],.042,.050);
    }
    g.beam([-.48,-.60,-.14],[.48,-.60,-.14],.070,.045);
    g.beam([-.45,-.60,.23],[.45,-.60,.23],.075,.046);
    g.cylinder([0,-.62,-.03],[0,-.35,-.03],.091,32);
  });
  const dorsalBins=shape(renderer,[.51,.51,.43,1],g=>{
    for (const side of [-1,1]) for (let i=0;i<3;i++) {
      const x=side*(.37+i*.027), y=-.537+i*.143, z=-.19+i*.08;
      g.beam([x,y,z-.125],[x,y,z+.125],.151,.119);
      g.beam([x,y+.063,z-.127],[x,y+.063,z+.127],.163,.016);
      g.beam([x-side*.084,y+.049,z-.048],[x-side*.084,y+.049,z+.048],.014,.015);
    }
  });
  const dorsalControls=shape(renderer,dark,g=>{
    g.beam([-.25,-.17,.07],[.25,-.17,.07],.027);
    for (const x of [-.23,.23]) {
      g.cylinder([x,-.19,.07],[x,-.084,.07],.022,18);
      g.beam([x,-.11,.07],[x,-.11,.104],.018);
    }
  });
  const ballHanger=shape(renderer,dark,g=>{
    for (const side of [-1,1]) {
      const x=side*.624;
      g.beam([x,.27,0],[x,0,0],.088,.058);
      g.cylinder([side*BALL_RADIUS,0,0],[side*.668,0,0],.058,40);
    }
  });
  const ballInterior=shape(renderer,dark,g=>{
    g.beam([-.165,-.195,-.275],[.165,-.195,-.275],.175,.057);
    g.beam([-.146,-.17,-.34],[.146,-.17,-.34],.104,.057);
    for (const side of [-1,1]) {
      const x=side*.22;
      g.beam([x,-.235,-.26],[x,-.19,.21],.027);
      g.beam([x,-.18,.21],[x,-.166,.34],.069,.025);
      g.beam([x,-.152,.04],[x,-.092,.16],.030);
      g.cylinder([x,-.152,.04],[x,-.050,.04],.022,18);
      g.beam([side*.15,.305,-.32],[side*.15,.375,-.30],.023);
      g.beam([side*.15,.375,-.30],[side*.28,.375,-.22],.024);
    }
  });
  const gunBody=shape(renderer,dark,g=>{
    g.beam([0,.015,.22],[0,.015,-.13],.108,.100);
    g.beam([0,.015,.10],[0,.075,.05],.058);
    barrelJacket(g,.027,-.08,-.66);
    barrelTip(g,.017,-.66,-.95);
    g.beam([-.063,-.04,.13],[-.063,-.04,-.07],.021);
  });
  const optic=shape(renderer,dark,g=>{
    g.beam([0,-.16,.02],[0,-.048,.02],.031,.037);
    for (const x of [-.047,.047]) g.beam([x,-.048,0],[x,.048,0],.009,.017);
    for (const y of [-.048,.048]) g.beam([-.047,y,0],[.047,y,0],.009,.019);
  });
  const opticGlass=shape(renderer,glazing,g=>
    g.quad([-.043,-.044,0],[.043,-.044,0],[.043,.044,0],[-.043,.044,0]),null,null,.45);
  const flash=shape(renderer,[1,.62,.17,.75],g=>{
    g.quad([-.08,0,0],[.08,0,0],[.025,0,-.18],[-.025,0,-.18]);
    g.quad([0,-.08,0],[0,.08,0],[0,.025,-.18],[0,-.025,-.18]);
  },null,[.9,.48,.14]);
  return {dome,domeFrame,dorsalSkirt,dorsalStand,dorsalBins,dorsalControls,ball,ballGlass,ballBezel,ballWindow,ballBearing,
    ballAccess,ballHanger,ballInterior,gunBody,optic,opticGlass,flash};
}

function quaternionFromFrame(x,y,z) {
  const trace = x[0]+y[1]+z[2];
  if (trace > 0) {
    const s = 2*Math.sqrt(trace+1);
    return [(y[2]-z[1])/s,(z[0]-x[2])/s,(x[1]-y[0])/s,s/4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2*Math.sqrt(1+x[0]-y[1]-z[2]);
    return [s/4,(y[0]+x[1])/s,(z[0]+x[2])/s,(y[2]-z[1])/s];
  }
  if (y[1] > z[2]) {
    const s = 2*Math.sqrt(1+y[1]-x[0]-z[2]);
    return [(y[0]+x[1])/s,s/4,(z[1]+y[2])/s,(z[0]-x[2])/s];
  }
  const s = 2*Math.sqrt(1+z[2]-x[0]-y[1]);
  return [(z[0]+x[2])/s,(z[1]+y[2])/s,s/4,(x[1]-y[0])/s];
}

// v7's curved, arc-length-sampled route, evaluated in the fixed station's axes.
function beltRoute(feed,supply,count) {
  const points = [], arc = [0];
  for (let i=0;i<count;i++) {
    const u = i/(count-1), h = (Math.cosh(1.6*u)-1)/(Math.cosh(1.6)-1);
    points.push([lerp(feed[0],supply[0],u),lerp(feed[1],supply[1],h),
      lerp(feed[2],supply[2],u*u*(3-2*u))]);
    if (i) arc.push(arc[i-1]+V.length(V.sub(points[i],points[i-1])));
  }
  return {points,arc};
}

function placeBelt(pose,rig,gun,phase) {
  const feed = transform(gun,rig.feed), {points,arc}=beltRoute(feed,rig.supply,rig.samples);
  const n=rig.belt_nodes.length;
  for (const [i,id] of rig.belt_nodes.entries()) {
    const f=((i+.5+phase)/n)%1, distance=(1-f)*arc[arc.length-1];
    // Hide each cartridge inside the feed mouth and box as it wraps to the far end.
    const visibility=clamp(Math.min(f,1-f)*n*3,0,1);
    pose[id].scale=[visibility,visibility,visibility];
    let k = 0;
    while (k < arc.length-2 && arc[k+1] < distance) k++;
    const x = V.unit(V.sub(points[k],points[k+1]));
    const z = V.unit(V.sub([0,0,1],V.scale(x,x[2])));
    pose[id].translation = V.mix(points[k],points[k+1],(distance-arc[k])/(arc[k+1]-arc[k]));
    pose[id].rotation = quaternionFromFrame(x,V.cross(z,x),z);
  }
  return points;
}

function beltPhase(gun) {
  const remaining=gun.feedRemaining;
  return gun.belt-remaining*remaining*(3-2*remaining);
}

function spentCase(station,gun,recoil,round) {
  const eject=multiply(station.toGame,gun.rotation);
  const spread=round%5-2;
  return {
    age:0,
    pos:transform(eject,V.add(station.rig.eject,[0,0,recoil])),
    velocity:transform(eject,[1.38+spread*.11,.16+spread*.08,.55-spread*.04],0),
    axis:V.unit([1,.22+spread*.14,.52]),
    spin:26+spread*3,
    angle:round*.82
  };
}

function advanceSpentCase(shell,dt) {
  shell.age+=dt;
  shell.velocity[1]-=9.81*dt;
  shell.pos=V.add(shell.pos,V.scale(shell.velocity,dt));
  shell.angle+=shell.spin*dt;
  const radius=.013, halfLength=.048;
  const tilt=Math.abs(transform(trs({rotation:quaternion(shell.axis,shell.angle)}),[0,0,1],0)[1]);
  const floor=(Math.abs(shell.pos[0])<.19?-.3955:-.4425)+Math.max(radius,tilt*halfLength);
  if (shell.pos[1]>=floor) return;
  shell.pos[1]=floor;
  shell.velocity[1]=shell.velocity[1]<-.65?-shell.velocity[1]*.23:0;
  const drag=1/(1+dt*24);
  shell.velocity[0]*=drag;
  shell.velocity[2]*=drag;
  shell.spin*=drag;
}

function emptyBrass(renderer) {
  return shape(renderer,[.67,.48,.24,1],g=>{
    const sections=[[-.048,.010],[-.046,.010],[-.035,.013],[.037,.014],[.042,.012],[.048,.014]];
    const ring=(i,z,r)=>[Math.cos(i*Math.PI/8)*r,Math.sin(i*Math.PI/8)*r,z];
    for(let i=0;i<16;i++) {
      for(let j=0;j<sections.length-1;j++) {
        const [az,ar]=sections[j], [bz,br]=sections[j+1];
        g.quad(ring(i,az,ar),ring(i+1,az,ar),ring(i+1,bz,br),ring(i,bz,br));
      }
      g.quad(ring(i,-.048,.010),ring(i+1,-.048,.010),ring(i+1,-.048,.008),ring(i,-.048,.008));
      g.quad(ring(i,-.048,.008),ring(i+1,-.048,.008),ring(i+1,-.027,.008),ring(i,-.027,.008));
      g.triangle([0,0,.048],ring(i,.048,.014),ring(i+1,.048,.014));
    }
  });
}

function createCabinDetails(r) {
  const {ribs,bulkheads,stringers,floor}=V7_CABIN.waistFraming;
  const {center,radius:openingRadius,sides}=V7_CABIN.ballMount;
  const apothem=openingRadius*Math.cos(Math.PI/sides);
  const ballOpening=Array.from({length:sides},(_,i)=>{
    const angle=(i+.5)*Math.PI*2/sides, x=Math.cos(angle), z=Math.sin(angle);
    return p=>apothem-x*(p[0]-center[0])-z*(p[2]-center[2]);
  });
  const lowerBallOpening=[p=>-.45-p[1],...ballOpening];
  const waistOpenings=V7_CABIN.stations.map(({side,opening:[z0,z1,y0,y1]})=>
    [p=>side*p[0]-.35,p=>p[2]-z0+.023,p=>z1+.023-p[2],p=>p[1]-y0+.023,p=>y1+.023-p[1]]);
  const bottleSupports=[[-.56,1.44],[-.56,1.75],[.41,-1.58],[.37,-1.91]];
  const finish=(name,color,fill)=>finishCabinMesh(shape(r,color,fill),name);
  return [
    finish('primer',[.38,.42,.29,1],g => {
      for (const rib of ribs) {
        for (let i=0;i<rib.length;i++) g.beam(rib[i],rib[(i+1)%rib.length],.051,.045);
      }
      for (const path of stringers) {
        for (let i=0;i<path.length-1;i++) g.beam(path[i],path[i+1],.026,.021);
      }
      cutMeshOpenings(g,[...waistOpenings,lowerBallOpening]);
    }),
    finish('aluminum',[.22,.26,.17,1],g => {
      for (const bulkhead of bulkheads) {
        for (let i=0;i<bulkhead.length;i++) {
          const a=bulkhead[i], b=bulkhead[(i+1)%bulkhead.length];
          const door = p => {
            const lowerEdge=p[2]<0?.405:.49;
            const t = Math.max(Math.abs(p[0])/.31, p[1] > 0 ? p[1]/.66 : -p[1]/lowerEdge);
            return [p[0]/Math.max(1,t),p[1]/Math.max(1,t),p[2]];
          };
          const c=door(b), d=door(a);
          g.quad(a,b,c,d);
          g.beam(c,d,.045);
        }
      }
      cutMeshOpenings(g,[lowerBallOpening]);
    }),
    finish('rubber',[.32,.26,.16,1],g => {
      for (let x=-.58;x<.58;x+=.115) {
        const faces=floor.map(([z,left,right])=>{
          const a=clamp(x-.056,left,right), b=clamp(x+.056,left,right);
          return [[a,-.4425,z],[b,-.4425,z],[b,-.4975,z],[a,-.4975,z]];
        });
        for (let i=0;i<faces.length-1;i++) {
          if (faces[i][0][0]===faces[i][1][0] && faces[i+1][0][0]===faces[i+1][1][0]) continue;
          for (let j=0;j<4;j++) {
            const next=(j+1)%4;
            g.quad(faces[i][j],faces[i][next],faces[i+1][next],faces[i+1][j]);
          }
        }
        g.quad(...faces[0]);
        g.quad(...faces.at(-1));
      }
      g.beam([0,-.42,-2.44],[0,-.42,2.25],.38,.049);
      cutMeshOpenings(g,[ballOpening]);
    }),
    finish('enamel',[.83,.64,.11,1],g => {
      for (const [x,z] of bottleSupports) {
        const y=-.43;
        g.cylinder([x,y,z],[x,y+.07,z],.06,18,.106);
        g.cylinder([x,y+.07,z],[x,y+.53,z],.106);
        g.cylinder([x,y+.53,z],[x,y+.62,z],.106,18,.043);
      }
    }),
    finish('steel',[.22,.24,.18,1],g => {
      for (const [x,z] of bottleSupports) {
        for (const y of [-.29,-.06]) g.cylinder([x,y,z],[x,y+.034,z],.11);
        g.cylinder([x,.19,z],[x,.235,z],.031);
        g.beam([x-.043,.222,z],[x+.043,.222,z],.019);
        g.beam([x,.225,z],[x,.35,z+.11],.016);
      }
    }),
    finish('primer',[.31,.34,.27,1],g=>{
      for (const side of [-1,1]) {
        for (const z of [12.54,13.02,13.49,13.95]) {
          g.beam([side*.54,-.42,z],[side*.65,-.26,z],.027);
          g.beam([side*.65,-.26,z],[side*.68,-.10,z],.027);
        }
        g.beam([side*.53,-.439,12.47],[side*.53,-.439,14.48],.056,.032);
        g.beam([side*.55,.256,-5.39],[side*.29,.256,-6.99],.038);
        const pad=[side*.205,.29,-6.60];
        g.beam(pad,[pad[0],.29,-6.88],.13,.052);
      }
      g.beam([-.30,-.045,13.24],[-.30,-.045,13.77],.026);
      g.beam([-.30,-.045,13.76],[-.65,-.045,13.76],.026);
      g.beam([-.63,-.11,13.57],[-.63,-.43,13.57],.026);
      g.beam([-.28,-.44,2.25],[.28,-.44,2.25],.097,.048);
      g.beam([-.39,-.16,2.22],[-.39,-.07,2.22],.047,.066);
      g.beam([0,.25,-6.20],[0,.442,-6.26],.048);
      g.cylinder([0,.258,-6.20],[0,.291,-6.20],.077,20);
    }),
    finish('fabric',[.24,.20,.14,1],g=>{
      ellipsoidSkin(g,[0,.469,-6.205],[.151,.041,.119],16,32);
      ellipsoidSkin(g,[0,.46,-6.308],[.061,.032,.122],14,28);
    }),
    finish('enamel',[.13,.16,.13,1],g=>{
      // Keep the cable bundles against the sides, clear of the central passage.
      for (const side of [-1,1]) {
        for (const y of [.27,.297]) {
          g.beam([side*.804,y,2.23],[side*.804,y,3.83],.012);
          g.beam([side*.82,y,-2.34],[side*.82,y,-1.33],.012);
          g.beam([side*.585,y-.30,12.50],[side*.585,y-.30,14.03],.011);
        }
        for (const z of [2.36,2.82,3.27,3.73]) {
          g.beam([side*.79,.253,z],[side*.79,.312,z],.016);
        }
      }
      for (const z of [3.01,3.30,3.58]) {
        g.beam([.475,.05,z-.115],[.475,.05,z+.115],.145,.033);
        for (const dz of [-.08,.017,.085]) {
          g.cylinder([.466,.022,z+dz],[.443,.022,z+dz],.018,14);
        }
        for (const y of [.067,.081,.095]) g.beam([.453,y,z-.095],[.453,y,z+.055],.006);
      }
    }),
    finish('aluminum',[.64,.65,.53,1],g=>{
      for (const side of [-1,1]) {
        for (const z of [12.54,13.02,13.49,13.95]) {
          g.cylinder([side*.645,-.255,z],[side*.632,-.255,z],.007,12);
        }
        for (const z of [-6.63,-6.68,-6.73,-6.78,-6.83]) {
          g.beam([side*.156,.319,z],[side*.253,.319,z],.009);
        }
      }
    })
  ];
}

class WaistCabin {
  constructor(renderer) {
    this.renderer = renderer;
    this.interior = renderer.model('CABIN');
    this.exterior = renderer.model('B17G');
    const surface=(data,color,finish)=>finishCabinMesh(renderer.generated(data,color),finish);
    this.shell = surface(V7_CABIN.shell,[.56,.60,.55],'skin');
    this.liner = surface(V7_CABIN.liner,[.33,.40,.28],'skin');
    this.frames = surface(V7_CABIN.frames,[.44,.49,.36],'aluminum');
    this.tailFin = renderer.generated(V7_CABIN.tailFin,[.56,.60,.55]);
    this.tailplanes = renderer.generated(V7_CABIN.tailplanes,[.56,.60,.55]);
    this.outerFuselage = renderer.generated(V7_CABIN.outerFuselage,[.56,.60,.55]);
    this.outerFuselage.material.cylindrical=true;
    this.ballCollar = surface(V7_CABIN.ballCollar,[.35,.39,.35],'primer');
    this.dorsalCollar = surface(V7_CABIN.dorsalCollar,[.35,.39,.35],'primer');
    this.details = createCabinDetails(renderer);
    this.emptyCase = emptyBrass(renderer);
    this.label = shape(renderer,[1,1,1,1],g => {
      g.quad([-.90,-.30,.781],[-.66,-.30,.781],[-.66,-.43,.781],[-.90,-.43,.781]);
    },renderer.decal);
    this.frontSight = shape(renderer,[.19,.22,.23,1],g => {
      const surface = (ring,band) => {
        const theta=ring/64*Math.PI*2;
        return [.035*Math.cos(theta),.015+.035*Math.sin(theta),-.779-band*.022];
      };
      const normal=ring=>[Math.cos(ring*Math.PI/32),Math.sin(ring*Math.PI/32),0];
      for (let ring=0;ring<64;ring++) for (let band=0;band<7;band++) {
        if (band%2===1 && Math.floor(ring/2)%4===(band%4===1?1:3)) continue;
        const a=normal(ring), b=normal(ring+1);
        g.smoothQuad([surface(ring,band),surface(ring+1,band),surface(ring+1,band+1),surface(ring,band+1)],[a,b,b,a]);
      }
      const [x,y,z]=WAIST_FRONT_SIGHT;
      g.beam([x,.035,z],[x,y-.007,z],.012);
      g.cylinder([x,y,z-.004],[x,y,z+.004],.007,12);
      g.cylinder([0,.015,-.951],[0,.015,-.948],.020,16);
    });
    this.rearSight = shape(renderer,[.15,.17,.17,1],g => {
      const point = (segment,radius,depth) => {
        const a=segment/80*Math.PI*2;
        return V.add(WAIST_REAR_SIGHT,[Math.cos(a)*radius,Math.sin(a)*radius,depth]);
      };
      for (let i=0;i<80;i++) {
        const z=-.002, depth=.004;
        const a=point(i,.027,z), b=point(i+1,.027,z);
        const c=point(i+1,.023,z), d=point(i,.023,z);
        g.quad(a,b,c,d);
        const e=point(i,.027,z+depth), f=point(i+1,.027,z+depth);
        const h=point(i+1,.023,z+depth), j=point(i,.023,z+depth);
        g.quad(e,j,h,f);
        g.quad(a,e,f,b);
        g.quad(d,c,h,j);
      }
      g.beam([0,.092,.08],[0,.165,.08],.014,.012);
    });
    const shellParts = [{positions:this.liner.positions,matrix:B17_ROOT,name:'lining'},
      {positions:this.frames.positions,matrix:B17_ROOT,name:'frame'}];
    this.windowCollider = new TriangleCollider(shellParts);
    const cheyenne=makeCheyenne(renderer);
    const exteriorParts = this.exterior.items.filter(({name,i,mesh}) =>
      (this.showExterior(name) || name==='Exterior_chin_fairing') &&
      this.exterior.rest.visible[i] && !name.startsWith('Exterior_prop_') && mesh.count)
      .map(({name,i,mesh}) => ({name,positions:mesh.positions,matrix:multiply(B17_ROOT,this.exterior.rest.world[i])}));
    this.structure = new TriangleCollider([...exteriorParts,
      {name:'Exterior_fuselage',positions:this.shell.positions,matrix:B17_ROOT},
      {name:'Exterior_fin',positions:this.tailFin.positions,matrix:B17_ROOT},
      {name:'Exterior_tailplanes',positions:this.tailplanes.positions,matrix:B17_ROOT},
      {name:'Cheyenne_glazing',positions:cheyenne.glazing.positions},
      {name:'Cheyenne_frame',positions:cheyenne.frame.positions},
      {name:'Cheyenne_fairing',positions:cheyenne.fairing.positions}]);
    const {nodes,extras} = this.interior.doc;
    this.starboardAmmoBox = nodes.findIndex(node=>node.name==='Waist_starboard_ammo_box');
    this.stations = V7_CABIN.stations.map(info => {
      const name = info.side > 0 ? 'Waist_starboard' : 'Waist_port';
      const rig = extras.belt_rigs.find(r => r.name === name);
      const child = suffix => nodes.findIndex(n => n.name === name+suffix);
      const base = {...nodes[rig.base],translation:info.base};
      return {...info,name,rig,base,toGame:multiply(B17_ROOT,trs(base)),offset:child('_inboard_offset'),
        flash:child('_flash'), support:child('_sill_support'), collar:child('_window_collar')};
    });
    const twinStations=(prefix,side)=>['left','right'].map(hand => {
      const name=prefix+'_'+hand;
      const baseIndex=nodes.findIndex(n=>n.name===name), base={...nodes[baseIndex]};
      if (side===CHIN_POST) {
        const [,y,z]=base.translation;
        base.translation=[(hand==='left'?-1:1)*CHIN_GUN_SPACING/2,y,z];
      }
      const child = suffix => nodes.findIndex(n=>n.name===name+suffix);
      return {side,base,baseIndex,toGame:multiply(B17_ROOT,trs(base)),offset:child('_inboard_offset'),
        traverse:child('_traverse'),elevation:child('_elevation'),flash:child('_flash'),
        receiver:child('_receiver'),grips:child('_grips')};
    });
    this.tail=twinStations('Tail',0);
    this.chin=twinStations('Chin',CHIN_POST);
    this.sperry=makeSperryModels(renderer);
    this.sperryStations=Object.fromEntries(SPERRY_POSTS.map(side=>
      [side,[-1,1].map(hand=>({side,hand}))]));
    this.turretBarrel = shape(renderer,[.145,.15,.15,1],g=>{
      barrelJacket(g,.028,-.085,-.79);
      g.cylinder([0,.015,-.081],[0,.015,-.103],.031,48);
      barrelTip(g,.019,-.79,-.95);
    });
    this.waistBarrel = finishCabinMesh(shape(renderer,[.16,.16,.15,1],g=>{
      barrelJacket(g,.044,-.135,-.665);
      for (const z of [-.136,-.653]) g.cylinder([0,.015,z+.011],[0,.015,z-.011],.045,48);
      barrelTip(g,.024,-.665,-.95);
    }),'steel');
    this.receiverFittings=receiverFittings(renderer);
    this.sperryReceiverFittings=receiverFittings(renderer,true);
    this.chinBarrel = shape(renderer,[.13,.14,.14,1],g=>{
      const [,y,muzzle]=BARREL_LINE[1];
      g.cylinder([0,y,-.085],[0,y,-.49],.023,40);
      g.cylinder([0,y,-.49],[0,y,-.55],.020,40,.015);
      g.cylinder([0,y,-.55],[0,y,muzzle+.016],.015,40);
      for (let i=0;i<40;i++) {
        const a=i*Math.PI/20, b=(i+1)*Math.PI/20;
        const point=(angle,r,z)=>[r*Math.cos(angle),y+r*Math.sin(angle),z];
        g.quad(point(a,.015,muzzle+.016),point(b,.015,muzzle+.016),
          point(b,.015,muzzle),point(a,.015,muzzle));
        g.quad(point(a,.015,muzzle),point(b,.015,muzzle),
          point(b,.007,muzzle),point(a,.007,muzzle));
      }
    });
    const tub=[[.402,0,.403],[.452,-.065,.458],[.466,-.17,.490],[.468,-.42,.500],
      [.446,-.55,.477],[.389,-.64,.418],[.249,-.686,.298],[0,-.70,0]];
    const skin=(t,a,offset=0)=>{
      const [x,y,z]=smoothProfile(tub,t);
      return [(x+offset)*Math.sin(a),y,(z+offset)*Math.cos(a)];
    };
    const chinPorts=twinGunPorts(CHIN_GUN_SPACING/2,.055,p=>p[2],p=>-.16-p[1]);
    this.chinHousing=shape(renderer,[.52,.54,.51,1],g=>{
      revolvedSkin(g,skin,48,128);
      cutMeshOpenings(g,chinPorts);
    });
    this.chinCovers=shape(renderer,[.19,.21,.18,1],g=>{
      for (const side of [-1,1]) for (const offset of [-.057,.057]) {
        const x=side*CHIN_GUN_SPACING/2+offset, path=[];
        for (let i=0;i<=64;i++) {
          const t=i/64, [radius,y,depth]=smoothProfile(tub,t);
          if (y<-.16 && radius>Math.abs(x)) {
            path.push([x,y,depth*Math.sqrt(1-(x/radius)**2)+.004]);
          }
        }
        roundedFrame(g,path,[1,0,0],.014,.017);
      }
    });
    this.chinPanel=shape(renderer,[.45,.47,.43,1],g=>{
      const panel=(u,v)=>{
        const curve=Math.sin(Math.PI*clamp((v-.005)*1.01,0,1));
        return skin(lerp(.32,.60,v),(u*2-1)*(.125+.046*curve),.005);
      };
      meshPanel(g,panel,16,20);
      for (const u of [.03,.97]) for (const v of [.09,.46,.83]) {
        const p=panel(u,v);
        g.cylinder(p,V.add(p,[0,0,.006]),.005,10);
      }
    });
    this.chinFlange=shape(renderer,[.34,.37,.33,1],g=>{
      const rim=Array.from({length:96},(_,i)=>skin(.055,i*Math.PI/48,.011));
      roundedFrame(g,rim,UP,.034,.031,true);
      for (let i=0;i<24;i++) {
        const a=i*Math.PI/12, p=skin(.087,a,.006);
        g.cylinder(p,V.add(p,[.008*Math.sin(a),0,.008*Math.cos(a)]),.008,12);
      }
    });
    this.chinSight = shape(renderer,[.21,.22,.18,1],g=>{
      g.beam([0,.052,0],[0,.135,0],.040,.044);
      g.beam([-.065,.059,0],[.065,.059,0],.025,.047);
      for (const x of [-.065,.065]) {
        g.beam([x,-.056,0],[x,.060,0],.010,.018);
        g.cylinder([x,.056,-.024],[x,.056,-.010],.009,12);
        g.cylinder([x,-.047,-.015],[x,-.047,-.009],.006,12);
        g.cylinder([x,-.043,.016],[x,-.043,.022],.004,10);
      }
      g.beam([-.073,-.060,.014],[.073,-.060,.014],.013,.019);
      g.beam([-.053,.069,.011],[.053,.069,.011],.009,.021);
    });
    this.chinGlass = shape(renderer,[.40,.62,.56,.23],g=>
      g.quad([-.059,-.048,0],[.059,-.048,0],[.059,.05,0],[-.059,.05,0]),null,null,.45);
    this.chinSightSuspension = shape(renderer,[.19,.21,.17,1],g=>{
      const [x,y,z]=CHIN_SIGHT_CENTER;
      g.beam([x,.80,13.93],[x,.68,z],.05,.055);
      g.beam([x,.68,z],[x,y+.105,z],.039,.049);
      g.cylinder([x,y+.08,z],[x,y+.139,z],.033,16);
    });
    this.chinController = shape(renderer,[.19,.21,.17,1],g=>{
      const hinge=[.48,-.45,14.04], elbow=[.32,-.28,14.31], control=[0,-.13,14.55];
      g.cylinder(hinge,[hinge[0],-.391,hinge[2]],.056,16);
      g.beam(hinge,elbow,.041,.045);
      g.beam(elbow,control,.046,.048);
      g.beam([-.16,control[1],control[2]],[.16,control[1],control[2]],.028);
      g.cylinder([.48,-.392,14.04],[.48,-.373,14.04],.040,24);
      g.cylinder([0,-.162,14.55],[0,-.096,14.55],.035,24);
      for (const x of [-.16,.16]) {
        g.cylinder([x,-.175,control[2]],[x,-.062,control[2]],.023,24);
        for (const y of [-.158,-.141,-.124,-.107,-.090]) {
          g.cylinder([x,y,control[2]],[x,y+.005,control[2]],.025,24);
        }
        g.beam([x,-.090,14.528],[x,-.116,14.515],.012);
      }
      roundedFrame(g,[[.462,-.398,14.075],[.367,-.369,14.20],[.266,-.279,14.33],[.177,-.192,14.44],
        [.087,-.157,14.512],[0,-.162,14.55]],[1,0,0],.012);
    });
    this.tailSight = shape(renderer,[.18,.19,.18,1],g => {
      const [,y,z]=TAIL_REFLECTOR, foot=y-TAIL_GLASS_HALF_HEIGHT-.010;
      g.beam([-.12,-.06,z],[.12,-.06,z],.024);
      g.beam([0,-.06,z],[0,foot,z],.022);
      g.beam([-.056,foot,z],[.056,foot,z],.024,.047);
      g.beam([-.056,y+.054,z],[.056,y+.054,z],.026,.057);
      for (const x of [-.054,.054]) g.beam([x,foot,z],[x,y+.054,z],.010,.015);
    });
    this.tailGlass = shape(renderer,[.42,.65,.63,.25],g=>{
      const [,y,z]=TAIL_REFLECTOR, low=y-TAIL_GLASS_HALF_HEIGHT, high=y+TAIL_GLASS_HALF_HEIGHT;
      g.quad([-.052,low,z],[.052,low,z],[.052,high,z],[-.052,high,z]);
    },null,null,.45);
    this.cheyenneGlazing=cheyenne.glazing;
    this.tailFrame=cheyenne.frame;
    this.tailFairing=cheyenne.fairing;
    this.tailBacking=cheyenne.backing;
    this.tailShield=cheyenne.shield;
    this.tailShieldRim=cheyenne.shieldRim;
    this.tailTrays=cheyenne.trays;
    this.tailFeeds=cheyenne.feeds;
    this.tailFloor=cheyenne.floor;
    this.supports = this.stations.map(s => shape(renderer,[.32,.35,.27,1],g => {
      const x = s.side*Math.abs(s.base.translation[0]), z = V7_CABIN.waistOrigin-s.base.translation[2];
      const wallX = x+s.side*.49, supportY=s.base.translation[1]-.19, innerX=wallX-s.side*.048;
      g.beam([wallX,-.232,z-.24],[wallX,-.232,z+.24],.072,.061);
      g.beam([wallX,-.237,z],[x,supportY,z],.052,.050);
      g.beam([wallX,-.237,z-.20],[x,supportY,z],.036);
      g.beam([wallX,-.237,z+.20],[x,supportY,z],.036);
      g.beam([x,supportY-.053,z],[x,supportY+.043,z],.085);
      g.cylinder([x,supportY+.021,z],[x,supportY+.038,z],.061,26);
      g.cylinder([x,supportY-.057,z],[x,supportY+.024,z],.047,28);
      g.quad([wallX,-.253,z-.125],[wallX,-.342,z-.125],[x,-.276,z-.061],[x,-.234,z-.061]);
      g.quad([wallX,-.253,z+.125],[x,-.234,z+.061],[x,-.276,z+.061],[wallX,-.342,z+.125]);
      for (const dz of [-.20,.20]) {
        g.beam([wallX,-.20,z+dz],[wallX,-.31,z+dz],.077,.046);
        for (const y of [-.213,-.294]) {
          g.cylinder([wallX,y,z+dz],[innerX,y,z+dz],.011,12);
        }
      }
    }));
    for (const mesh of [this.tailFrame,this.tailFairing,this.tailShield,this.chinHousing,this.chinPanel,
      this.sperry.domeFrame,this.sperry.dorsalSkirt,this.sperry.ball,this.sperry.ballBezel]) finishCabinMesh(mesh,'aluminum');
    for (const mesh of [this.tailBacking,this.tailShieldRim,this.tailTrays,this.chinCovers,this.chinFlange,
      this.chinSight,this.chinSightSuspension,this.chinController,this.tailSight,this.frontSight,this.rearSight,
      this.turretBarrel,this.chinBarrel,this.sperry.dorsalStand,this.sperry.dorsalControls,
      this.sperry.ballBearing,this.sperry.ballHanger,this.sperry.ballInterior,this.sperry.gunBody,
      this.sperry.optic,...this.supports]) finishCabinMesh(mesh,'steel');
    finishCabinMesh(this.tailFloor,'rubber');
    finishCabinMesh(this.tailFeeds,'brass');
    finishCabinMesh(this.emptyCase,'brass');
    finishCabinMesh(this.sperry.dorsalBins,'enamel');
  }

  showExterior(name) {
    return !name.startsWith('ExteriorGun_') && name !== 'Exterior_fuselage' && name!=='Exterior_chin_fairing' &&
      !exteriorSperryPart(name) && name !== 'Exterior_tail_glass' &&
      name !== 'Exterior_fin' && !name.startsWith('Exterior_tailplane_') && !name.startsWith('Exterior_Waist_');
  }

  showInterior(name) {
    return name !== 'Interior_lining' && name !== 'Interior_ribs' &&
      name !== 'Pilot_seat' && name !== 'Copilot_seat' &&
      name !== 'Cockpit_instrument_panel' && name !== 'Cockpit_center_console' &&
      name !== 'Interior_longitudinal_stringers' && name !== 'Waist_floor' && name !== 'Tail_gunner_seat' &&
      name !== 'BallTurret_access_ring' && name !== 'Tail_floor' &&
      !/^Tail_(left|right)_(barrel|yoke)$/.test(name) &&
      !/^Waist_(starboard|port)_barrel$/.test(name) &&
      !/^Chin_(left|right)_(barrel|grips|yoke)$/.test(name) && !/^(Dorsal|Ball)_(left|right)(_|$)/.test(name) &&
      !name.startsWith('Interior_Waist_') && !name.startsWith('Bulkhead_doorframe_1.55') &&
      !name.startsWith('Bulkhead_doorframe_5.55');
  }

  get(side) {
    if (isSperryPost(side)) return this.sperryStations[side][0];
    if (side===0) return this.tail[0];
    if (side===CHIN_POST) return this.chin[0];
    return this.stations[side > 0 ? 0 : 1];
  }

  gunsAt(side) {
    if (isSperryPost(side)) return this.sperryStations[side];
    if (side===0) return this.tail;
    if (side===CHIN_POST) return this.chin;
    return [this.get(side)];
  }

  tailSightPose([left,right]) {
    const pose=left.slice();
    for (let i=12;i<15;i++) pose[i]=(left[i]+right[i])*.5;
    return pose;
  }

  sightLine(side,yaw,pitch) {
    if (isSperryPost(side)) {
      const frame=attitude(yaw,pitch,0,SPERRY_PIVOT[side]);
      const eye=transform(frame,side===BALL_POST?[0,.025,-.13]:[0,.125,-.24]);
      if (side===DORSAL_POST) eye[1]=Math.max(eye[1],1.105);
      return {eye,forward:direction(yaw,pitch),up:transform(frame,UP,0)};
    }
    if (side===CHIN_POST) {
      const forward=direction(yaw,pitch);
      return {eye:V.sub(CHIN_SIGHT_CENTER,V.scale(forward,CHIN_SIGHT_DISTANCE)),forward};
    }
    const mounts=this.gunsAt(side).map(station=>this.gun(station,yaw,pitch).mount);
    const pose=side===0 ? this.tailSightPose(mounts) : mounts[0];
    const reference=side===0 ? TAIL_REFLECTOR : WAIST_REAR_SIGHT;
    const distance=side===0 ? .33 : .74;
    const localForward=side===0 ? DOWNRANGE : V.unit(V.sub(WAIST_FRONT_SIGHT,WAIST_REAR_SIGHT));
    return {
      eye:transform(pose,V.sub(reference,V.scale(localForward,distance))),
      forward:transform(pose,localForward,0)
    };
  }

  gun(s, yaw, pitch, recoil = 0) {
    if (isSperryPost(s.side)) {
      const frame=attitude(yaw,pitch,0,SPERRY_PIVOT[s.side]);
      const separation=SPERRY_GUN_SPACING[s.side];
      const mount=multiply(frame,nativeToGame(0));
      const bore=multiply(mount,trs({translation:[s.hand*separation,0,recoil]}));
      const [origin,muzzle]=BARREL_LINE.map(p=>transform(bore,p));
      return {side:s.side,bore,origin,muzzle,direction:direction(yaw,pitch)};
    }
    // Relative yaw follows screen right at either window. The GLB pitch axis points downrange.
    const ry = quaternion(UP,-yaw), rp = quaternion([1,0,0],pitch);
    const rotation = multiply(trs({rotation:ry}),trs({rotation:rp}));
    const offset = this.interior.doc.nodes[s.offset].translation;
    // The Bendix traverses as a pair around a single vertical axis.
    let basePosition=s.base.translation, base=s.toGame;
    if (s.side===CHIN_POST) {
      const [x,y,z]=basePosition;
      basePosition=V.add([0,y,z],transform(trs({rotation:ry}),[x,0,0],0));
      base=multiply(B17_ROOT,trs({...s.base,translation:basePosition}));
    }
    const mount = multiply(multiply(base,rotation),trs({translation:offset}));
    const bore = recoil ? multiply(mount,trs({translation:[0,0,recoil]})) : mount;
    const [origin,muzzle] = BARREL_LINE.map(p => transform(bore,p));
    return {ry,rp,rotation,mount,bore,basePosition,origin,muzzle,direction:V.unit(V.sub(muzzle,origin)),side:s.side};
  }

  blocked(gun) {
    if (!isWaistPost(gun.side)) {
      // The barrels already occupy the opening in the fairing.
      return this.structure.hit(gun.muzzle,V.add(gun.muzzle,V.scale(gun.direction,1.32)));
    }
    // Begin behind the muzzle: a tip already outside cannot bypass the sill.
    return this.windowCollider.hit(gun.origin,V.add(gun.origin,V.scale(gun.direction,1.32)));
  }

  visibleFrom(eye,point) {
    return !this.structure.hit(eye,point,name=>!/glass|glazing/i.test(name));
  }

  turretHousingPose(side,yaw,pitch) {
    if (side===CHIN_POST) return attitude(yaw,0,0,CHIN_HOUSING_ORIGIN);
    const pivot=SPERRY_PIVOT[side];
    return side===DORSAL_POST?attitude(yaw,0,0,V.add(pivot,[0,-.23,0])):attitude(yaw,pitch,0,pivot);
  }

  turretHitParts(state) {
    if (!this.turretColliders) {
      const meshCollider=(name,meshes)=>new TriangleCollider(meshes.map(({positions})=>({name,positions})));
      const s=this.sperry;
      this.turretColliders={
        [CHIN_POST]:meshCollider('Bendix',[this.chinHousing,this.chinCovers,this.chinFlange,this.chinPanel]),
        [DORSAL_POST]:meshCollider('Sperry_dorsal',[s.dome,s.domeFrame,s.dorsalSkirt]),
        [BALL_POST]:meshCollider('Sperry_ventral',[s.ball,s.ballGlass,s.ballBezel,s.ballWindow]),
        ballMount:meshCollider('Sperry_ventral_mount',[s.ballBearing,s.ballHanger]),
        waist:meshCollider('Waist_Browning',[this.waistBarrel,this.frontSight,this.rearSight]),
        tail:meshCollider('Cheyenne_Browning',[this.turretBarrel]),
        tailShield:meshCollider('Cheyenne_shield',[this.tailShield,this.tailShieldRim]),
        chinBarrel:meshCollider('Bendix_Browning',[this.chinBarrel]),
        sperryBarrel:meshCollider('Sperry_Browning',[s.gunBody])
      };
    }
    const colliders=this.turretColliders;
    return GUN_POSTS.flatMap(side=>{
      const {yaw,pitch,recoil}=state[side];
      const barrel=isWaistPost(side)?colliders.waist:side===0?colliders.tail:
        side===CHIN_POST?colliders.chinBarrel:colliders.sperryBarrel;
      const parts=this.gunsAt(side).map(station=>({side,collider:barrel,matrix:this.gun(station,yaw,pitch,recoil).bore}));
      if (colliders[side]) parts.push({side,collider:colliders[side],matrix:this.turretHousingPose(side,yaw,pitch)});
      if (side===0) parts.push({side,collider:colliders.tailShield,matrix:this.tailShieldPose(yaw)});
      if (side===BALL_POST) parts.push({side,collider:colliders.ballMount,matrix:this.turretHousingPose(side,yaw,0)});
      return parts;
    });
  }

  enemyImpact(from,to,turrets) {
    let hit=this.structure.hit(from,to,name=>name!=='Exterior_chin_fairing');
    if (hit?.name.startsWith('Cheyenne_')) hit.side=0;
    for (const {side,matrix,collider} of turrets) {
      const localFrom=inversePoint(matrix,from), localTo=inversePoint(matrix,to);
      const contact=collider.hit(localFrom,localTo);
      if (contact && (!hit || contact.t<hit.t)) hit={...contact,side};
    }
    return hit;
  }

  draw(root, state, time) {
    const r = this.renderer, native = multiply(root,B17_ROOT), nodes=this.interior.doc.nodes;
    r.queueModel(this.exterior,native,time,{filter:name => this.showExterior(name),paint:5});
    r.queueModel(this.exterior.flightDeck,native,null,{filter:name=>name==='Cockpit'});
    r.queue(this.shell,native,5);
    r.queue(this.liner,native);
    r.queue(this.frames,native);
    r.queue(this.tailFin,native,5);
    r.queue(this.tailplanes,native,5);
    r.queue(this.ballCollar,native);
    r.queue(this.dorsalCollar,native);
    r.queue(this.cheyenneGlazing,root);
    r.queue(this.tailFrame,root);
    r.queue(this.tailFairing,root,5);
    r.queue(this.tailBacking,root);
    r.queue(this.tailTrays,root);
    r.queue(this.tailFeeds,root);
    r.queue(this.tailFloor,root);
    this.details.forEach(mesh => r.queue(mesh,root));
    this.supports.forEach(mesh => r.queue(mesh,root));
    const pose = nodes.map(n => ({...n}));
    // Shorten the bottom of the box while keeping its feed mouth at the belt's supply point.
    const boxTop=-.286, boxHeightScale=.52;
    Object.assign(pose[this.starboardAmmoBox],{
      scale:[1,boxHeightScale,1],translation:[0,boxTop*(1-boxHeightScale),0]
    });
    for (const station of this.stations) {
      const {rig,support,collar,flash,offset,base,side,toGame} = station, g = state[side];
      const gun = this.gun(station,g.yaw,g.pitch,g.recoil);
      pose[rig.base] = base;
      pose[rig.yaw].rotation = gun.ry;
      pose[rig.pitch].rotation = gun.rp;
      pose[offset].translation = V.add(nodes[offset].translation,[0,0,g.recoil]);
      pose[flash].scale = g.flash > 0 ? [1,1,1] : [0,0,0];
      pose[support].scale = pose[collar].scale = [0,0,0];
      const flex = multiply(gun.rotation,trs({translation:[0,0,g.recoil]}));
      placeBelt(pose,rig,flex,beltPhase(g));
      for (const shell of g.cases) {
        const casePose=trs({translation:shell.pos,rotation:quaternion(shell.axis,shell.angle)});
        r.queue(this.emptyCase,multiply(root,casePose));
      }
      const bore=multiply(root,gun.bore);
      r.queue(this.waistBarrel,bore);
      r.queue(this.receiverFittings,bore);
      r.queue(this.frontSight,bore);
      r.queue(this.rearSight,bore);
      r.queue(this.label,multiply(root,toGame));
    }
    const animateTwin=(station,g)=>{
      const gun=this.gun(station,g.yaw,g.pitch,g.recoil);
      pose[station.baseIndex].translation=gun.basePosition;
      pose[station.traverse].rotation=gun.ry;
      pose[station.elevation].rotation=gun.rp;
      pose[station.offset].translation=[0,0,g.recoil];
      pose[station.flash].scale=g.flash>0?[1,1,1]:[0,0,0];
      r.queue(station.side===CHIN_POST?this.chinBarrel:this.turretBarrel,multiply(root,gun.bore));
      const receiver=multiply(gun.bore,trs(pose[station.receiver]));
      r.queue(this.receiverFittings,multiply(root,receiver));
      return gun.mount;
    };
    const tailMounts=this.tail.map(station=>{
      // Keep the blockout receiver lower around the bore so it clears the sight picture.
      pose[station.receiver].scale=[.56,.58,.61];
      pose[station.receiver].translation=[0,BARREL_LINE[0][1]*(1-.58),0];
      pose[station.grips].scale=[.40,.60,.50];
      pose[station.grips].translation=[0,.023,0];
      return animateTwin(station,state[0]);
    });
    const sight=this.tailSightPose(tailMounts);
    r.queue(this.tailSight,multiply(root,sight));
    r.queue(this.tailGlass,multiply(root,sight));
    this.drawTailShield(root,state[0].yaw);
    const chin=state[CHIN_POST];
    for (const station of this.chin) animateTwin(station,chin);
    this.drawChinHousing(root,chin.yaw);
    const remoteSight=multiply(root,attitude(chin.yaw,chin.pitch,0,CHIN_SIGHT_CENTER));
    r.queue(this.chinSight,remoteSight);
    r.queue(this.chinGlass,remoteSight);
    r.queue(this.chinSightSuspension,root);
    r.queue(this.chinController,root);
    for (const side of SPERRY_POSTS) this.drawSperry(root,side,state[side],true);
    r.queueModel(this.interior,native,null,{filter:name => this.showInterior(name),pose});
  }

  drawSperry(root,side,g,interior) {
    const r=this.renderer, parts=this.sperry;
    const pivot=SPERRY_PIVOT[side];
    if (side===DORSAL_POST) {
      const dome=multiply(root,this.turretHousingPose(side,g.yaw,g.pitch));
      r.queue(parts.dome,dome);
      r.queue(parts.domeFrame,dome);
      r.queue(parts.dorsalSkirt,dome);
      r.queue(parts.dorsalStand,dome);
      r.queue(parts.dorsalBins,dome);
    } else {
      const ball=multiply(root,this.turretHousingPose(side,g.yaw,g.pitch));
      r.queue(parts.ball,ball);
      r.queue(parts.ballGlass,ball);
      r.queue(parts.ballBezel,ball);
      r.queue(parts.ballWindow,ball);
      const bearing=multiply(root,this.turretHousingPose(side,g.yaw,0));
      r.queue(parts.ballBearing,bearing);
      r.queue(parts.ballHanger,bearing);
      if (interior) {
        r.queue(parts.ballAccess,multiply(root,trs({translation:pivot})));
        r.queue(parts.ballInterior,ball);
      }
    }
    for (const station of this.gunsAt(side)) {
      const gun=this.gun(station,g.yaw,g.pitch,g.recoil);
      r.queue(parts.gunBody,multiply(root,gun.bore));
      r.queue(this.sperryReceiverFittings,multiply(root,gun.bore));
      if (g.flash>0) {
        r.queue(parts.flash,multiply(root,multiply(gun.bore,trs({translation:BARREL_LINE[1]}))));
      }
    }
    if (interior || side===DORSAL_POST) {
      if (side===DORSAL_POST) r.queue(parts.dorsalControls,multiply(root,attitude(g.yaw,g.pitch,0,pivot)));
      const sight=this.sightLine(side,g.yaw,g.pitch);
      const center=V.add(sight.eye,V.scale(sight.forward,side===BALL_POST?.32:.24));
      const optic=multiply(root,attitude(g.yaw,g.pitch,0,center));
      r.queue(parts.optic,optic);
      r.queue(parts.opticGlass,optic);
    }
  }

  drawChinHousing(root,yaw) {
    const housing=multiply(root,this.turretHousingPose(CHIN_POST,yaw,0));
    this.renderer.queue(this.chinHousing,housing,5);
    this.renderer.queue(this.chinCovers,housing);
    this.renderer.queue(this.chinFlange,housing);
    this.renderer.queue(this.chinPanel,housing);
  }

  tailShieldPose(yaw) {
    const mounts=this.tail.map(station=>this.gun(station,yaw,0).mount);
    return this.tailSightPose(mounts);
  }

  drawTailShield(root,yaw) {
    const shield=multiply(root,this.tailShieldPose(yaw));
    this.renderer.queue(this.tailShield,shield,5);
    this.renderer.queue(this.tailShieldRim,shield);
  }

  drawExternalTurrets(root,paint=5,livery=null) {
    const cabinRoot=multiply(root,trs({translation:[0,0,-V7_CABIN.waistOrigin]}));
    const native=multiply(root,AIRCRAFT_ROOT);
    const coat=livery && this.renderer.surfaceLivery(livery,paint);
    this.renderer.queue(this.outerFuselage,native,paint,undefined,undefined,coat);
    this.renderer.queue(this.ballCollar,native);
    this.renderer.queue(this.dorsalCollar,native);
    this.renderer.queue(this.tailFin,native,paint,undefined,undefined,coat);
    this.renderer.queue(this.tailplanes,native,paint,undefined,undefined,coat);
    this.drawChinHousing(cabinRoot,0);
    this.renderer.queue(this.cheyenneGlazing,cabinRoot);
    this.renderer.queue(this.tailFrame,cabinRoot);
    this.renderer.queue(this.tailFairing,cabinRoot,paint,undefined,undefined,coat);
    this.renderer.queue(this.tailBacking,cabinRoot);
    this.drawTailShield(cabinRoot,0);
    const tailSight=multiply(cabinRoot,this.tailSightPose(this.tail.map(station=>this.gun(station,0,0).mount)));
    this.renderer.queue(this.tailSight,tailSight);
    this.renderer.queue(this.tailGlass,tailSight);
    for (const station of this.tail) {
      this.renderer.queue(this.turretBarrel,multiply(cabinRoot,this.gun(station,0,0).bore));
    }
    for (const station of this.chin) {
      this.renderer.queue(this.chinBarrel,multiply(cabinRoot,this.gun(station,0,0).bore));
    }
    for (const side of SPERRY_POSTS) {
      this.drawSperry(cabinRoot,side,{yaw:0,pitch:POST_REST_PITCH[side],recoil:0,flash:0},false);
    }
  }
}


const SEA_LEVEL_SOUND_SPEED = 340.294;
const SEA_LEVEL_PRESSURE = 101325;
const FEET_PER_MINUTE = 60/.3048;
const MPS_PER_MPH = .44704;
const ASI_RESPONSE = .25;
const VSI_RESPONSE = 2.2;

// Standard atmosphere throughout the bomber's operating altitude range.
function instrumentAir(altitude) {
  const temperatureRatio=1-2.25577e-5*clamp(altitude,0,11000);
  return {
    temperatureRatio,
    pressure:SEA_LEVEL_PRESSURE*temperatureRatio**5.25588,
    density:1.225*temperatureRatio**4.25588
  };
}

function pitotAirspeed(trueSpeed,air) {
  const machSquared=(trueSpeed/SEA_LEVEL_SOUND_SPEED)**2/air.temperatureRatio;
  const impactPressureRatio=(air.pressure/SEA_LEVEL_PRESSURE)*Math.expm1(3.5*Math.log1p(.2*machSquared));
  const indicatedMachSquared=5*Math.expm1(Math.log1p(impactPressureRatio)/3.5);
  return SEA_LEVEL_SOUND_SPEED*Math.sqrt(indicatedMachSquared)/MPS_PER_MPH;
}

class FlightInstruments {
  constructor(plane) {
    const air=instrumentAir(plane.pos[1]);
    this.indicatedMph=pitotAirspeed(plane.speed,air);
    this.casePressure=air.pressure;
    this.verticalFpm=0;
    this.pitch=plane.pitch;
    this.roll=plane.roll;
  }

  update(plane,dt) {
    const air=instrumentAir(plane.pos[1]);
    this.indicatedMph=lerp(this.indicatedMph,pitotAirspeed(plane.speed,air),-Math.expm1(-dt/ASI_RESPONSE));
    // The leak in the case lets its pressure catch up with the static line.
    const pressureDifference=this.casePressure-air.pressure;
    this.verticalFpm=pressureDifference/(VSI_RESPONSE*air.density*G)*FEET_PER_MINUTE;
    this.casePressure=lerp(this.casePressure,air.pressure,-Math.expm1(-dt/VSI_RESPONSE));
    this.pitch=plane.pitch;
    this.roll=plane.roll;
  }
}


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


function markingImage(data) {
  if (!data) return null;
  const image=new Image();
  image.src=`data:image/png;base64,${data}`;
  return image;
}

function bomberPaint(key,id) {
  const marking=BOMBER_MARKINGS[id];
  if (marking?.desertSand) return 8;
  return marking?.olive?7:AIRCRAFT_SPECS[key].camoId;
}

class BomberMarkings {
  constructor(renderer) {
    this.renderer=renderer;
    this.assets=new Map();
    this.skins=Object.fromEntries(Object.entries(BOMBER_DECAL_SKINS).map(([key,parts])=>
      [key,parts.map(data=>{
        const points=new Float32Array(unpack(data).buffer);
        const positions=[], normals=[], uv=[];
        for (let i=0;i<points.length;i+=8) {
          positions.push(...points.subarray(i,i+3));
          normals.push(...points.subarray(i+3,i+6));
          uv.push(...points.subarray(i+6,i+8));
        }
        return [new Float32Array(positions),new Float32Array(normals),new Float32Array(uv)];
      })]));
    this.portraits=Object.fromEntries(Object.entries(BOMBER_MARKINGS).map(([id,info])=>
      [id,markingImage(info.portrait)]));
    this.decals=Object.fromEntries(Object.entries(BOMBER_MARKINGS).map(([id,info])=>
      [id,info.artIncludesName?this.portraits[id]:markingImage(info.decal)]));
  }

  get(key,id) {
    const cacheKey=key+'-'+id;
    if (this.assets.has(cacheKey)) return this.assets.get(cacheKey);
    const info=BOMBER_MARKINGS[id];
    const textures=[this.renderer.texture(),this.renderer.texture()];
    const patch=(width,height)=>{
      const canvas=document.createElement('canvas');
      Object.assign(canvas,{width,height});
      const ctx=canvas.getContext('2d');
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.lineJoin='round';
      return ctx;
    };

    const nose=patch(768,300);
    const art=this.decals[id];
    const paintNose=()=>{
      nose.clearRect(0,0,768,300);
      const illustrated=art?.complete && art.naturalWidth;
      if (illustrated) {
        const space=info.artIncludesName?290:209;
        const scale=Math.min(660/art.naturalWidth,space/art.naturalHeight);
        const width=art.naturalWidth*scale, height=art.naturalHeight*scale;
        nose.drawImage(art,(768-width)/2,4+(space-height)/2,width,height);
        if (info.artIncludesName) {
          this.renderer.upload(textures[0],nose.canvas);
          return;
        }
      }
      nose.font=info.block?'900 82px system-ui':`bold italic ${illustrated?61:77}px Georgia, serif`;
      nose.strokeStyle='#342a19';
      nose.lineWidth=8;
      nose.fillStyle='#ffe3ad';
      const y=illustrated?254:145;
      const title=info.alias || info.name;
      nose.strokeText(title,384,y,688);
      nose.fillText(title,384,y,688);
      this.renderer.upload(textures[0],nose.canvas);
    };
    if (art && !art.complete) art.addEventListener('load',paintNose,{once:true});
    paintNose();

    const tail=patch(512,320);
    if (info.tailBand) {
      tail.fillStyle='#242922';
      tail.fillRect(0,192,512,105);
    }
    tail.fillStyle='#edd4a0';
    tail.strokeStyle='#323225';
    tail.lineWidth=6;
    tail.font='bold 68px monospace';
    tail.strokeText(info.tail,256,151,454);
    tail.fillText(info.tail,256,151,454);
    if (info.code) {
      tail.font='bold 84px monospace';
      const letter=info.code.split('-').at(-1);
      tail.strokeText(letter,256,245,410);
      tail.fillText(letter,256,245,410);
    }
    if (info.lateTail) {
      tail.fillStyle='#e1b84e';
      tail.fillRect(197,8,118,105);
      tail.font='bold 83px monospace';
      tail.fillStyle='#201e17';
      tail.fillText(info.lateTail,256,63);
    }
    this.renderer.upload(textures[1],tail.canvas);

    const material={name:'bomber markings',color:[1,1,1,1],blend:true};
    const noseIndex=info.side===1?1:0;
    const meshes=this.skins[key].flatMap(([positions,normals,uv],i)=>i>=2 || i===noseIndex?
      [this.renderer.primitive(positions,normals,uv,material,textures[i<2?0:1])]:[]);
    const markings={meshes,nameplate:nose.canvas};
    this.assets.set(cacheKey,markings);
    return markings;
  }

  draw(key,id,matrix) {
    if (id && BOMBER_MARKINGS[id]) {
      for (const mesh of this.get(key,id).meshes) this.renderer.queue(mesh,matrix);
    }
  }

  drawCard(ctx,bomber,w,labels) {
    const [id]=bomber.callsign;
    const info=BOMBER_MARKINGS[id], photo=this.portraits[id];
    const hasPhoto=photo?.complete && photo.naturalWidth;
    const artwork=hasPhoto?photo:this.get(bomber.key,id).nameplate;
    const imageRatio=hasPhoto?photo.naturalHeight/photo.naturalWidth:artwork.height/artwork.width;
    const cardWidth=Math.min(w*.39,246), x=w-cardWidth-10, y=61;
    const photoHeight=Math.min(178,cardWidth*imageRatio);
    const boxHeight=photoHeight+70;
    ctx.textAlign='left';
    ctx.fillStyle='#091612ed';
    ctx.fillRect(x,y,cardWidth,boxHeight);
    ctx.strokeStyle='#cead6f';
    ctx.strokeRect(x+.5,y+.5,cardWidth-1,boxHeight-1);
    ctx.fillStyle='#f6deae';
    ctx.font='bold 12px system-ui';
    ctx.fillText(info.name,x+7,y+14,cardWidth-14);
    const width=photoHeight/imageRatio;
    ctx.drawImage(artwork,x+(cardWidth-width)/2,y+20,width,photoHeight);
    ctx.fillStyle='#d9ffe8';
    ctx.font='bold 10px system-ui';
    ctx.fillText([info.variant,info.serial,info.group,info.code].filter(Boolean).join(' · '),x+7,y+photoHeight+35,cardWidth-14);
    ctx.fillText(labels.noseArt[hasPhoto?info.caption:'lettering'],x+7,y+photoHeight+48,cardWidth-14);
    const credit=info.credit || info.alias;
    if (credit && hasPhoto) ctx.fillText(credit,x+7,y+photoHeight+61,cardWidth-14);
  }
}


const UI = {
  'pt-BR': {
    stageContinue:'CONTINUAR',stageScoreLabel:'BÔNUS DA ETAPA',multikillBonus:'BÔNUS POR ABATES EM SÉRIE',
    stageClock:(from,to)=>`Hora da missão  ${from} → ${to}`,
    stageAccomplished:wave=>`Missão cumprida na onda ${wave}`,
    stageBombing:(count,total)=>`BOMBARDEIO · ${count}/${total} LANÇAMENTOS`,
    bombRelease:(count,total)=>`${count}/${total} BOMBAS DE 500 lb`,archivePhoto:'FOTO DE ÉPOCA · USAAF',
    noseArt:{illustration:'ARTE DE NARIZ · RECONSTITUIÇÃO',restoration:'ARTE DE NARIZ · RESTAURAÇÃO',
      archive:'ARTE DE NARIZ · FOTO DE ÉPOCA',lettering:'PINTURA COM O NOME'},
    stageSurvivors:(b,e)=>`Sobreviventes · ${b} bombardeiros · ${e} caças de escolta`,
    stageScore:(b,e,bonus,bp,ep)=>`Bônus de pontos  (${b} × ${bp}) + (${e} × ${ep}) = +${bonus}`,
    stageRepair:(b,e,rate,cap,br,er)=>`Reparo  (${b} × ${br}%) + (${e} × ${er}%), limite de ${cap}% = ${rate}% do dano`,
    stageIntegrity:(before,damage,rate,repair,after)=>`Fuselagem  ${before}% + (${damage} × ${rate}% = ${repair} p.p.) → ${after}%`,
    stageNext:stage=>`Nova etapa · ${stage}`,
    stageFormation:(b,e,f)=>`${b} bombardeiros · ${e} caças de escolta\n${f} caças inimigos na primeira onda`,
    playerHit:'VOCÊ ACERTOU',crewHit:'TRIPULAÇÃO ACERTOU',escortHit:'ESCOLTA ACERTOU',
    rhythmFire:'TOQUE AGORA',rhythmQueued:'DISPARO NO PRÓXIMO TEMPO',rhythmShot:'NO RITMO',rhythmBurst:'RAJADA',rhythmCooling:'RESFRIANDO',rhythmEarly:'CEDO DEMAIS',
    rhythmSearch:'BUSCANDO ALVO',rhythmTracking:'RASTREANDO · AGUARDE O ALCANCE',
    tutorial:'TUTORIAL DE ARTILHARIA',tutorialSkip:'ESPAÇO, ENTER, CLIQUE OU TOQUE PARA PULAR',
    rhythmInstructions:'Quando a mira ficar vermelha, pressione Espaço, clique na janela principal ou toque na tela. Segure para prolongar a rajada.',
    lessonScan:['BUSCANDO ALVO','A janela principal segue o posto com a melhor visão de um inimigo.'],
    lessonApproach:['ALVO À VISTA','A mira acompanha o caça desde longe. Espere uma oportunidade de tiro.'],
    lessonTrack:['ESPERE O VERMELHO','O círculo conta o tempo até o disparo. Atirar antes desvia o tiro e atrasa a próxima chance.'],
    lessonEarly:['FORA DO TEMPO · TIRO PERDIDO','O tiro passou longe. A próxima tentativa fica bloqueada por um segundo.'],
    lessonRecover:['PREPARE A PRÓXIMA RAJADA','Espere a mira ficar vermelha.'],
    lessonCue:['AGORA · MIRA VERMELHA','Pressione Espaço, clique na janela principal ou toque na tela.'],
    lessonFire:['RAJADA NO RITMO','A mira aponta à frente do caça para que as balas o alcancem em movimento.'],
    lessonKill:['ALVO ABATIDO','Atire quando a mira ficar vermelha. Segure para prolongar a rajada.'],
    subtitle:'B-17G FLYING FORTRESS · ARTILHARIA DEFENSIVA',
    role:'FUNÇÃO',span:'ENVERGADURA',speed:'VEL. MÁXIMA',weapons:'ARMAMENTO',mesh:'MALHA 3D',cockpitView:'COCKPIT [C]',
    livery:'Pintura [L]',noseMarking:'Pintura do bombardeiro [N]',originalLivery:'Original',modelKeys:'← ↑ ↓ → Selecionar aeronave',hangarKey:'[H] Voltar ao hangar e ao início.',
    musicPreview:'Marcha da RAF · MIDI',
    trainingFilms:'INSPIRADO NOS FILMES DE TREINAMENTO DE ARTILHARIA AÉREA DA ÉPOCA DA GUERRA:',
    history:'História',
    openingLoading:'Carregando aeronaves e texturas…', openingReady:'Pressione Espaço ou H, ou clique para entrar.',
    openingContinue:'ENTRAR NO HANGAR', openingFailed:'Falha ao carregar o jogo. Recarregue a página para tentar de novo.',
    openingArt:'Sentimental Journey · arte de nariz do B-17G',
    graphicsPaused:'Gráficos pausados. Restaurando a imagem…', graphicsFailed:'Não foi possível restaurar a imagem. Recarregue a página.',
    releaseCredits:'Créditos', scoreCasual:'As pontuações da comunidade são informadas pelo próprio jogo.',
    historyGunnery:'Treinamento de artilheiros',
    historyGunneryText:'Em Position Firing (1944), o artilheiro Trigger Joe demonstra como mirar à frente de um caça em movimento. A mira preditiva do jogo usa esse princípio.',
    historyGunneryLink:'Artilharia aérea na guerra (em inglês)',
    historyStations:'Postos de tiro do B-17G',
    historyStationsText:'As Brownings laterais cobriam os flancos. A Bendix ficava sob o nariz e era operada pelo bombardeiro. As Sperry superior e ventral cobriam o espaço acima e abaixo do avião, e o posto Cheyenne defendia a cauda.',
    historyGallery:'Galeria de fotos das torretas (em inglês)',
    historyBombing:'Bombardeios do B-17 e do B-24',
    historyBombingText:'Tripulantes dos dois bombardeiros registraram o aviso “Bombs away!” O jogo usa dois exemplos documentados, com doze bombas de 500 libras no B-17G e oito no B-24J.',
    historyBombingNotes:'Fontes e notas sobre os bombardeios (em inglês)',
    topScores:'10 MELHORES',player:'JOGADOR',playerName:'Nome para o placar',close:'FECHAR',saveScore:'SALVAR',
    screenKeyboard:'TECLADO NA TELA',keyboardSpace:'ESPAÇO',keyboardDelete:'APAGAR',
    scoreLoading:'Carregando placar…',scoreEmpty:'Nenhuma pontuação registrada.',
    scoreLocal:'Placar deste navegador.',scoreSession:'Placar desta sessão.',
    scoreError:'Placar indisponível. Tente novamente.',scoreSaving:'Salvando…',scoreSaved:'Resultado registrado. O placar mantém seu melhor resultado.',
    scoreSavedSession:'Resultado registrado nesta sessão.',
    demoButton:'DEMO IA [A]',demo:'DEMO IA',start:'▶ INICIAR COMBATE [ESPAÇO]',missionOver:'MISSÃO ENCERRADA',
    hangar:'HANGAR [H]',retry:'VOAR NOVAMENTE',switchPost:'⇄ TROCAR POSTO [Q]',fire:'🔥 FOGO .50 CAL',
    voice:'VOZ',music:'MÚSICA',on:'LIG.',off:'DESL.',voiceTitle:'Voz do rádio em inglês',triangles:'TRIÂNGULOS',propellers:'HÉLICES',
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
    stageContinue:'CONTINUE',stageScoreLabel:'STAGE BONUS',multikillBonus:'MULTI-KILL BONUS',
    stageClock:(from,to)=>`Mission time  ${from} → ${to}`,
    stageAccomplished:wave=>`Mission accomplished at wave ${wave}`,
    stageBombing:(count,total)=>`BOMB RUN · ${count}/${total} RELEASED`,
    bombRelease:(count,total)=>`${count}/${total} BOMBS · 500 lb EACH`,archivePhoto:'WARTIME PHOTO · USAAF',
    noseArt:{illustration:'NOSE ART · RECONSTRUCTION',restoration:'NOSE ART · RESTORATION',
      archive:'NOSE ART · WARTIME PHOTO',lettering:'PAINTED NAME'},
    stageSurvivors:(b,e)=>`Survivors · ${b} bombers · ${e} escort fighters`,
    stageScore:(b,e,bonus,bp,ep)=>`Score bonus  (${b} × ${bp}) + (${e} × ${ep}) = +${bonus}`,
    stageRepair:(b,e,rate,cap,br,er)=>`Repair  (${b} × ${br}%) + (${e} × ${er}%), capped at ${cap}% = ${rate}% of damage`,
    stageIntegrity:(before,damage,rate,repair,after)=>`Hull  ${before}% + (${damage} × ${rate}% = ${repair} pts) → ${after}%`,
    stageNext:stage=>`New stage · ${stage}`,
    stageFormation:(b,e,f)=>`${b} bombers · ${e} escort fighters\n${f} enemy fighters in the opening wave`,
    playerHit:'YOU SCORED A HIT',crewHit:'CREW HIT',escortHit:'ESCORT HIT',
    rhythmFire:'TAP NOW',rhythmQueued:'SHOT ON THE BEAT',rhythmShot:'ON BEAT',rhythmBurst:'BURST',rhythmCooling:'COOLING',rhythmEarly:'TOO EARLY',
    rhythmSearch:'SCANNING FOR A TARGET',rhythmTracking:'TRACKING · WAIT FOR RANGE',
    tutorial:'GUNNERY TUTORIAL',tutorialSkip:'SPACE, ENTER, CLICK OR TAP TO SKIP',
    rhythmInstructions:'When the sight turns red, press Space, click the main view, or tap the screen. Hold to extend the burst.',
    lessonScan:['SCANNING FOR A TARGET','The large window follows the station with the best view of an enemy.'],
    lessonApproach:['TARGET IN SIGHT','The sight tracks the fighter at a distance. Wait for a firing opportunity.'],
    lessonTrack:['WAIT FOR RED','The ring counts down to the shot. Firing early throws off the shot and delays the next chance.'],
    lessonEarly:['OFF BEAT · MISSED SHOT','The shot went wide. The next attempt is locked for one second.'],
    lessonRecover:['GET READY FOR THE NEXT BURST','Wait for the sight to turn red.'],
    lessonCue:['NOW · RED SIGHT','Press Space, click the main view, or tap the screen.'],
    lessonFire:['ON-BEAT BURST','The sight leads the fighter so the rounds can meet it in flight.'],
    lessonKill:['TARGET DOWN','Fire when the sight turns red. Hold to extend the burst.'],
    subtitle:'B-17G FLYING FORTRESS · DEFENSIVE GUNNERY',
    role:'ROLE',span:'WINGSPAN',speed:'TOP SPEED',weapons:'ARMAMENT',mesh:'3D MESH',cockpitView:'COCKPIT [C]',
    livery:'Livery [L]',noseMarking:'Bomber Livery [N]',originalLivery:'Original',modelKeys:'← ↑ ↓ → Select aircraft',hangarKey:'[H] Return to the hangar and start over.',
    musicPreview:'RAF March · MIDI',
    trainingFilms:'INSPIRED BY THE WARTIME AERIAL GUNNERY FILMS:',
    history:'History',
    openingLoading:'Loading aircraft and textures…', openingReady:'Press Space or H, or click to enter.',
    openingContinue:'ENTER HANGAR', openingFailed:'The game could not load. Reload this page to try again.',
    openingArt:'Sentimental Journey · B-17G nose art',
    graphicsPaused:'Graphics paused. Restoring the display…', graphicsFailed:'The display could not be restored. Reload this page.',
    releaseCredits:'Credits', scoreCasual:'Community scores are self-reported.',
    historyGunnery:'Gunnery training',
    historyGunneryText:'In Position Firing (1944), waist gunner Trigger Joe demonstrates how to aim ahead of a moving fighter. The game’s predictive sight uses that principle.',
    historyGunneryLink:'Wartime gunnery (English)',
    historyStations:'B-17G gun stations',
    historyStationsText:'The waist Brownings covered the flanks. The bombardier operated the Bendix chin turret from inside the nose. The upper and ball Sperry turrets covered the airspace above and below, and the Cheyenne station defended the tail.',
    historyGallery:'Turret photo gallery (English)',
    historyBombing:'B-17 and B-24 bomb runs',
    historyBombingText:'Crews of both aircraft recorded the “Bombs away!” call. The game uses two documented loads of 500-pound bombs, twelve for the B-17G and eight for the B-24J.',
    historyBombingNotes:'Bombing sources and notes (English)',
    topScores:'TOP 10',player:'PLAYER',playerName:'Leaderboard name',close:'CLOSE',saveScore:'SAVE',
    screenKeyboard:'ON-SCREEN KEYBOARD',keyboardSpace:'SPACE',keyboardDelete:'DELETE',
    scoreLoading:'Loading leaderboard…',scoreEmpty:'No scores yet.',
    scoreLocal:'Leaderboard for this browser.',scoreSession:'Leaderboard for this session.',
    scoreError:'Leaderboard unavailable. Try again.',scoreSaving:'Saving…',scoreSaved:'Result saved. The leaderboard keeps your best run.',
    scoreSavedSession:'Result saved for this session.',
    demoButton:'AI DEMO [A]',demo:'AI DEMO',start:'▶ START COMBAT [SPACE]',missionOver:'MISSION OVER',
    hangar:'HANGAR [H]',retry:'FLY AGAIN',switchPost:'⇄ SWITCH STATION [Q]',fire:'🔥 FIRE .50 CAL',
    voice:'VOICE',music:'MUSIC',on:'ON',off:'OFF',voiceTitle:'English radio voice',triangles:'TRIANGLES',propellers:'PROPELLERS',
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
  ME262:['INTERCEPTADOR A JATO DA LUFTWAFFE',
    'Asas enflechadas, dois turbojatos Junkers Jumo 004 sob as asas e quatro canhões no nariz. Aparece em pequenos grupos após o primeiro estágio.',
    'Me 262 A-1a · 236 m/s a 7.000 m em ensaio com aeronave capturada · demais parâmetros de voo estimados para o jogo'],
  FW190D9:['INTERCEPTADOR DA LUFTWAFFE',
    'O nariz longo abriga um Jumo 213 em linha com radiador anular. A fuselagem traseira foi alongada para equilibrar o motor.',
    'Jumo 213A · desempenho estimado para o jogo'],
  ME163:['INTERCEPTADOR-FOGUETE DA LUFTWAFFE',
    'Interceptador sem cauda que executa uma passagem curta com motor-foguete e sai em voo planado.',
    'Walter HWK 109-509 · voo propulsado e planeio aproximados para o jogo'],
  ME410:['INTERCEPTADOR PESADO DA LUFTWAFFE',
    'Bimotor com cabine envidraçada de dois lugares e metralhadoras traseiras controladas à distância.',
    'Dois DB 603A · desempenho estimado para o jogo'],
  P47D:['CAÇA DE ESCOLTA DA USAAF',
    'Radial R-2800 com turbocompressor, oito metralhadoras nas asas e cabine em bolha.',
    'R-2800 Double Wasp · desempenho estimado para o jogo'],
  P38J:['CAÇA DE ESCOLTA DA USAAF',
    'Dois motores Allison, radiadores sob os motores e armamento concentrado no nariz.',
    'Dois Allison V-1710 · desempenho estimado para o jogo'],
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


const GAUGE_INK = '#e5e1cc';
const ASI_SCALE = [[0,-145],[50,-117],[100,-78],[150,-33],[200,10],[250,49],
  [300,80],[350,105],[400,125],[450,143],[500,158]];
const VSI_SCALE = [[0,0],[500,34],[1000,65],[2000,108],[4000,151],[6000,174]];

const SCHEMATIC_CAMERA = viewMatrix([20,26,22],V.unit([-20,-26,-22]),UP);
const SCHEMATIC_CENTER = [0,0,4];
const PLAN_PROJECTION = {x:[3.86,0,0],y:[0,0,-4.40],depth:UP,origin:[80,72.6]};
const PROFILE_PROJECTION = {x:[0,0,6.28],y:[0,-4.30,0],depth:[-1,0,0],origin:[54.88,141]};
const OUTLINE_DIRECTIONS = Array.from({length:24},(_,i)=>{
  const angle=i*Math.PI/12;
  return [Math.cos(angle),Math.sin(angle)];
});

function airframeSupport(tree,axis) {
  const positive=axis.map(value=>value>=0);
  const bound=node=>
    axis[0]*(positive[0]?node.max[0]:node.min[0])+
    axis[1]*(positive[1]?node.max[1]:node.min[1])+
    axis[2]*(positive[2]?node.max[2]:node.min[2]);
  let best=-Infinity;
  function visit(node,limit) {
    if (limit<=best) return;
    if (node.triangles) {
      for (const {a,e,f} of node.triangles) {
        const first=V.dot(a,axis);
        best=Math.max(best,first,first+V.dot(e,axis),first+V.dot(f,axis));
      }
      return;
    }
    const left=bound(node.left), right=bound(node.right);
    if (left>=right) {
      visit(node.left,left);
      visit(node.right,right);
    } else {
      visit(node.right,right);
      visit(node.left,left);
    }
  }
  visit(tree,bound(tree));
  return best;
}

function projectDamageAirframe(parts,{x,y,depth,origin}) {
  const project=point=>[origin[0]+V.dot(point,x),origin[1]+V.dot(point,y)];
  const axes=OUTLINE_DIRECTIONS.map(([a,b])=>V.add(V.scale(x,a),V.scale(y,b)));
  const silhouette=new Path2D();
  const layers=parts.map(({tree,name})=>{
    // Intersect adjacent supporting lines. Every collision triangle lies inside
    // its part's projected outline, including points at the extreme edges.
    const edges=axes.map(axis=>airframeSupport(tree,axis));
    const outline=new Path2D();
    for (const [i,[a,b]] of OUTLINE_DIRECTIONS.entries()) {
      const j=(i+1)%edges.length, [c,d]=OUTLINE_DIRECTIONS[j];
      const det=a*d-b*c;
      const px=origin[0]+(edges[i]*d-b*edges[j])/det;
      const py=origin[1]+(a*edges[j]-edges[i]*c)/det;
      if (i===0) outline.moveTo(px,py);
      else outline.lineTo(px,py);
    }
    outline.closePath();
    silhouette.addPath(outline);
    const center=V.mix(tree.min,tree.max,.5);
    const color=/glass|glazing|cockpit/.test(name)?'#648780':
      /wing|tailplane|fin/.test(name)?'#709881':/engine/.test(name)?'#a3b59c':'#8ba994';
    return {outline,color,z:V.dot(center,depth)};
  });
  layers.sort((a,b)=>a.z-b.z);
  return {layers,silhouette,project};
}

function drawAirframeOutline(ctx,view,shaded) {
  ctx.lineWidth=shaded?.65:.7;
  ctx.strokeStyle=shaded?'#354f40':'#71967d';
  for (const {outline,color} of view.layers) {
    ctx.fillStyle=shaded?color:'#324c3d';
    ctx.fill(outline);
    ctx.stroke(outline);
  }
}

function damageAirframeViews(parts) {
  return {parts,plan:projectDamageAirframe(parts,PLAN_PROJECTION),
    profile:projectDamageAirframe(parts,PROFILE_PROJECTION)};
}

function drawImpactMarks(ctx,impacts,time,{project,silhouette}) {
  ctx.save();
  ctx.clip(silhouette);
  ctx.lineWidth=1;
  for (const {point,time:hitTime} of impacts) {
    const [x,y]=project(point);
    const recent=clamp(1-(time-hitTime)/1.2,0,1);
    if (recent>0) {
      ctx.strokeStyle=`rgba(255,106,74,${recent*.75})`;
      dialCircle(ctx,x,y,3+4*(1-recent));
      ctx.stroke();
    }
    ctx.fillStyle=recent>0?'#ffe0ac':'#fa6a5b';
    ctx.strokeStyle='#50201d';
    dialCircle(ctx,x,y,2.1+recent);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawAttitudeModel(ctx,views,plane,x,y,w,h,label,impacts=[],time=0) {
  const scale=Math.min(w-8,(h-14)*1.20)/32;
  // Subpixel attitude changes need no new outline at the instrument's size.
  const step=radians(.5);
  const angles=[plane.yaw,plane.pitch,plane.roll].map(angle=>Math.round(angle/step)*step);
  const key=[scale,...angles].join(',');
  if (views.attitude?.key!==key) {
    const view=multiply(SCHEMATIC_CAMERA,attitude(...angles,[0,0,0]));
    const horizontal=V.scale([view[0],view[4],view[8]],scale);
    const vertical=V.scale([view[1],view[5],view[9]],-scale);
    const projected=projectDamageAirframe(views.parts,{x:horizontal,y:vertical,depth:[view[2],view[6],view[10]],
      origin:[-V.dot(SCHEMATIC_CENTER,horizontal),-V.dot(SCHEMATIC_CENTER,vertical)]});
    views.attitude={key,projected};
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#102018';
  ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#476255';
  ctx.lineWidth=1;
  ctx.strokeRect(.5,.5,w-1,h-1);
  ctx.font='bold 9px monospace';
  ctx.textAlign='left';
  ctx.textBaseline='alphabetic';
  ctx.fillStyle='#b4d8ba';
  ctx.fillText(label,5,12,w-10);
  ctx.beginPath();
  ctx.rect(1,14,w-2,h-15);
  ctx.clip();
  ctx.translate(w*.5,14+(h-14)*.5);
  drawAirframeOutline(ctx,views.attitude.projected,true);
  drawImpactMarks(ctx,impacts,time,views.attitude.projected);
  ctx.restore();
}

const STATION_DIAGRAM = [
  {side:CHIN_POST,plan:[80,13],profile:[145,147]},
  {side:DORSAL_POST,plan:[80,31],profile:[113,126]},
  {side:BALL_POST,plan:[80,62],profile:[82,155]},
  {side:1,plan:[88,73],profile:[69,138]},
  {side:-1,plan:[72,77],profile:[63,141]},
  {side:0,plan:[80,100],profile:[17,142]}
];

function drawStationDiagram(ctx,views,active,width,y,height,labels,
  scale=Math.min(width<590?.81:1,Math.max(.58,(height-y-20)/172)),x=width-14-160*scale,impacts=[],time=0) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.fillStyle='rgba(7,19,13,.86)';
  ctx.fillRect(0,0,160,169);
  ctx.strokeStyle='#597765';
  ctx.strokeRect(.5,.5,159,168);
  ctx.font='bold 8px monospace';
  ctx.textAlign='left';
  ctx.textBaseline='alphabetic';
  ctx.fillStyle='#91bc9a';
  ctx.fillText(labels.topView,7,13); ctx.fillText(labels.profile,7,121);
  ctx.beginPath();
  ctx.moveTo(6,109); ctx.lineTo(154,109);
  ctx.strokeStyle='#365343';
  ctx.stroke();

  drawAirframeOutline(ctx,views.plan,false);
  drawAirframeOutline(ctx,views.profile,false);
  ctx.beginPath();
  ctx.moveTo(106,135); ctx.quadraticCurveTo(113,120,120,131);
  ctx.moveTo(76,147); ctx.bezierCurveTo(76,160,88,160,88,147);
  ctx.strokeStyle='#71967d';
  ctx.stroke();
  for (const marker of STATION_DIAGRAM) {
    const current=marker.side===active;
    ctx.fillStyle=current?'#ffca78':'#9fc6aa';
    ctx.strokeStyle=current?'#ffca78':'#7b9c86';
    for (const [x,py] of [marker.plan,marker.profile]) {
      ctx.beginPath();
      ctx.arc(x,py,current?3.6:2.2,0,Math.PI*2);
      if (current) ctx.fill();
      else ctx.stroke();
    }
    const [x,py]=marker.plan;
    const left=marker.side===-1;
    const label=labels.postCodes[marker.side];
    ctx.fillText(label,left?x-20:x+6,py+3);
    if (isSperryPost(marker.side)) {
      const [px,sy]=marker.profile;
      ctx.fillText(label,px+7,sy+3);
    }
  }
  drawImpactMarks(ctx,impacts,time,views.plan);
  drawImpactMarks(ctx,impacts,time,views.profile);
  if (impacts.length) {
    ctx.fillStyle='#fa6a5b';
    ctx.fillText(labels.impacts,7,164);
  }
  ctx.restore();
}

function dialPoint(radius,angle) {
  return [Math.sin(angle)*radius,-Math.cos(angle)*radius];
}

function dialLine(ctx,from,to,color=GAUGE_INK,width=1) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.stroke();
}

function dialText(ctx,text,x,y,size=12,color=GAUGE_INK) {
  ctx.font=`bold ${size}px Arial, sans-serif`;
  ctx.fillStyle=color;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText(text,x,y);
}

function dialCircle(ctx,x,y,radius) {
  ctx.beginPath();
  ctx.arc(x,y,radius,0,2*Math.PI);
}

function dialTick(ctx,angle,inner,outer=44,width=1) {
  dialLine(ctx,dialPoint(inner,angle),dialPoint(outer,angle),GAUGE_INK,width);
}

function dialNeedle(ctx,angle,length) {
  ctx.save();
  ctx.rotate(angle);
  ctx.fillStyle=GAUGE_INK;
  ctx.beginPath();
  ctx.moveTo(0,-length);
  ctx.lineTo(2.4,-14);
  ctx.lineTo(2.0,7);
  ctx.lineTo(-2.0,7);
  ctx.lineTo(-2.4,-14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  dialCircle(ctx,0,0,3.7);
  ctx.fillStyle='#6d7168';
  ctx.fill();
}

function airspeedDial(ctx,ias,labels) {
  const angle=value=>radians(altitudeValue(ASI_SCALE,value));
  for(let value=0;value<=500;value+=10) {
    const major=value%50===0;
    dialTick(ctx,angle(value),major?38:41,44,major?1.5:.8);
    if (major && (value<=300 || value%100===0)) {
      const [x,y]=dialPoint(31,angle(value));
      dialText(ctx,String(value),x,y,9.7);
    }
  }
  dialText(ctx,labels.airspeed,0,-14,8.5);
  dialText(ctx,'MPH',0,12,9);
  dialNeedle(ctx,angle(ias),38);
  ctx.fillStyle='#0c100e';
  ctx.fillRect(-13,19,26,12);
  dialText(ctx,String(Math.round(ias)),0,25,11,'#ffd395');
}

function headingDial(ctx,yaw,labels) {
  const heading=(yaw*180/Math.PI+360)%360;
  ctx.fillStyle='#101411';
  ctx.fillRect(-39,-16,78,32);
  ctx.strokeStyle='#555d53';
  ctx.lineWidth=1;
  ctx.strokeRect(-39,-16,78,32);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-38,-15,76,30);
  ctx.clip();
  for (let mark=Math.ceil((heading-64)/5)*5;mark<=heading+64;mark+=5) {
    const x=(mark-heading)*.66;
    const major=mark%30===0;
    dialLine(ctx,[x,8],[x,major?1:5],GAUGE_INK,major?1.2:.7);
    if (major) {
      const h=(mark+360)%360;
      const cardinal={0:'N',90:'E',180:'S',270:labels.west};
      dialText(ctx,cardinal[h]??String(h/10),x,-6,10);
    }
  }
  ctx.restore();
  dialLine(ctx,[0,-21],[0,12],'#ffd395',1.6);
  dialText(ctx,labels.heading,0,-29,9);
  dialText(ctx,`${String(Math.round(heading)%360).padStart(3,'0')}° T`,0,27,11);
}

function verticalDial(ctx,verticalFpm,labels) {
  const angle=value=>radians(-90+Math.sign(value)*altitudeValue(VSI_SCALE,Math.abs(value)));
  for(const value of [0,250,500,750,1000,1500,2000,3000,4000,5000,6000]) {
    for(const sign of value===0?[1]:[1,-1]) {
      const a=angle(value*sign);
      const major=[0,1000,2000,4000,6000].includes(value);
      dialTick(ctx,a,major?38:41,44,major?1.45:.8);
      if (major && !(value===6000 && sign<0)) {
        const [x,y]=dialPoint(31,a);
        dialText(ctx,String(value/1000),x,y,10);
      }
    }
  }
  dialText(ctx,labels.up,0,-13,8.5);
  dialText(ctx,labels.down,0,13,8.5);
  dialNeedle(ctx,angle(verticalFpm),37);
  dialText(ctx,labels.fpm,0,21,6.8);
}

function horizonDial(ctx,pitch,roll) {
  const pixelsPerDegree=1.45;
  ctx.save();
  dialCircle(ctx,0,0,42);
  ctx.clip();
  ctx.fillStyle='#2a3331';
  ctx.fillRect(-43,-43,86,86);
  ctx.rotate(-roll);
  ctx.translate(0,clamp(pitch*180/Math.PI*pixelsPerDegree,-46,46));
  ctx.fillStyle='#626151';
  ctx.fillRect(-90,0,180,100);
  dialLine(ctx,[-100,0],[100,0],'#ddd9c0',1.7);
  for(const degrees of [-25,-20,-15,-10,-5,5,10,15,20,25]) {
    const y=-degrees*pixelsPerDegree, long=degrees%10===0, width=long?13:7;
    dialLine(ctx,[-width,y],[width,y],GAUGE_INK,long?1.1:.75);
    if (long) dialText(ctx,String(Math.abs(degrees)),width+7,y,6.6);
  }
  ctx.restore();
  for(const bank of [-60,-45,-30,-20,-10,0,10,20,30,45,60]) {
    dialTick(ctx,radians(bank),bank%30===0?37:40,44,bank%30===0?1.4:.8);
  }
  ctx.save();
  ctx.rotate(-roll);
  ctx.fillStyle='#efdfae';
  ctx.beginPath();
  ctx.moveTo(0,-34); ctx.lineTo(-3.8,-27); ctx.lineTo(3.8,-27);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  dialLine(ctx,[-24,0],[-10,0],'#ffcf77',2.25);
  dialLine(ctx,[-10,0],[-7,4],'#ffcf77',2.25);
  dialLine(ctx,[24,0],[10,0],'#ffcf77',2.25);
  dialLine(ctx,[10,0],[7,4],'#ffcf77',2.25);
  dialCircle(ctx,0,0,2.1);
  ctx.fillStyle='#ffcf77';
  ctx.fill();
}

function instrumentFace(ctx,x,y,radius,paint) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(radius/50,radius/50);
  dialCircle(ctx,0,0,49.8);
  ctx.fillStyle='#262d28';
  ctx.fill();
  ctx.strokeStyle='#8b9180';
  ctx.lineWidth=1.15;
  ctx.stroke();
  dialCircle(ctx,0,0,46);
  ctx.fillStyle='#0c100e';
  ctx.fill();
  ctx.strokeStyle='#51564c';
  ctx.lineWidth=1.2;
  ctx.stroke();
  paint(ctx);
  ctx.restore();
}

function drawFlightInstruments(ctx,mission,x,top,width,labels,columns=4) {
  const {indicatedMph,verticalFpm,pitch,roll}=mission.flightInstruments;
  const pack=width, gap=4, diameter=(pack-(columns-1)*gap)/columns;
  const radius=diameter/2, rows=4/columns, height=rows*diameter+(rows-1)*gap+6;
  const y=top+3+radius;
  ctx.save();
  ctx.fillStyle='rgba(10,17,13,.86)';
  ctx.fillRect(x,top,pack,height);
  const draw=[
    c=>airspeedDial(c,indicatedMph,labels),
    c=>horizonDial(c,pitch,roll),
    c=>headingDial(c,mission.player.yaw,labels),
    c=>verticalDial(c,verticalFpm,labels)
  ];
  draw.forEach((paint,i)=>instrumentFace(ctx,x+radius+(i%columns)*(diameter+gap),
    y+Math.floor(i/columns)*(diameter+gap),radius,paint));
  ctx.restore();
}


const RADAR_RANGE = 1000;
const RADAR_ALTITUDE_SCALE = .16;
const RADAR_MARKS = {
  enemy: {color:'#ff9b77',edge:'#ff5679',label:'radarEnemy'},
  escort: {color:'#a0f5ff',edge:'#53b9dc',label:'radarEscort'},
  bomber: {color:'#ffe3a0',edge:'#dca95f',label:'radarBomber'}
};

function radarPlot(player, contact, rx, ry) {
  const [x,height,z]=V.sub(contact.pos,player.pos);
  const cos=Math.cos(player.yaw), sin=Math.sin(player.yaw);
  const right=x*cos-z*sin, forward=x*sin+z*cos;
  if (Math.hypot(right,forward)>RADAR_RANGE) return null;
  const y=-forward*ry/RADAR_RANGE;
  const available=height>=0?y+58:54-y;
  // Amplify nearby differences and compress large ones within the display.
  const lift=available*Math.tanh(height*RADAR_ALTITUDE_SCALE/available);
  return {x:right*rx/RADAR_RANGE,y,lift};
}

function radarMark(ctx,kind,x,y) {
  ctx.save();
  ctx.translate(x,y);
  const {color,edge}=RADAR_MARKS[kind];
  const points=kind==='enemy' ? [[0,-5],[5,0],[0,5],[-5,0]] :
    kind==='escort' ? [[0,-5],[5,4],[0,1],[-5,4]] :
      [[-6,-2],[-2,-2],[0,-5],[2,-2],[6,-2],[6,1],[2,1],[1,4],[-1,4],[-2,1],[-6,1]];
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  points.slice(1).forEach(point=>ctx.lineTo(...point));
  ctx.closePath();
  ctx.fillStyle=kind==='escort'?'#122d3c':color;
  ctx.fill();
  ctx.strokeStyle=kind==='escort'?color:edge;
  ctx.lineWidth=1.2;
  ctx.stroke();
  ctx.restore();
}

function drawRadar(ctx,mission,x,y,scale,labels) {
  const panelWidth=254, panelHeight=170;
  const rx=108, ry=39, cx=panelWidth/2, cy=81;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.textAlign='left';
  ctx.textBaseline='alphabetic';
  const plate=ctx.createLinearGradient(0,0,0,panelHeight);
  plate.addColorStop(0,'rgba(9,21,34,.94)');
  plate.addColorStop(.65,'rgba(15,33,42,.92)');
  plate.addColorStop(1,'rgba(28,24,35,.95)');
  ctx.fillStyle=plate;
  ctx.fillRect(0,0,panelWidth,panelHeight);
  ctx.strokeStyle='#527784';
  ctx.lineWidth=1;
  ctx.strokeRect(.5,.5,panelWidth-1,panelHeight-1);
  ctx.font='bold 10px monospace';
  ctx.fillStyle='#c0e6db';
  ctx.fillText(labels.radar,10,15);
  ctx.textAlign='right';
  ctx.fillStyle='#f3d697';
  ctx.fillText(`${RADAR_RANGE/1000} km`,panelWidth-10,15);
  ctx.textAlign='center';
  ctx.fillStyle='#91cfc6';
  ctx.fillText(labels.radarFront,cx,34);
  ctx.font='9px monospace';
  ctx.fillText('± '+labels.radarAltitude,cx,144);
  ctx.translate(cx,cy);
  const glow=ctx.createRadialGradient(0,0,1,0,0,rx);
  glow.addColorStop(0,'#284952');
  glow.addColorStop(1,'#142331');
  ctx.beginPath(); ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);
  ctx.fillStyle=glow; ctx.fill();
  for (const ring of [.25,.5,.75,1]) {
    ctx.beginPath(); ctx.ellipse(0,0,rx*ring,ry*ring,0,0,Math.PI*2);
    ctx.strokeStyle=ring===1?'#7bb09e':'#436979';
    ctx.stroke();
  }
  ctx.beginPath();
  for (let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    ctx.moveTo(0,0); ctx.lineTo(rx*Math.cos(a),ry*Math.sin(a));
  }
  ctx.strokeStyle='#3c626e'; ctx.stroke();
  const contacts=[
    ['enemy',mission.enemies],['escort',mission.escorts],['bomber',mission.wingmen]
  ].flatMap(([kind,planes])=>planes.filter(plane=>plane.hp>0).flatMap(plane=>{
    const plot=radarPlot(mission.player,plane,rx,ry);
    return plot?[{kind,...plot}]:[];
  })).sort((a,b)=>a.y-b.y);
  for (const {kind,x,y,lift} of contacts) {
    const {color,edge}=RADAR_MARKS[kind];
    const top=y-lift;
    ctx.beginPath(); ctx.ellipse(x,y,4,2.1,0,0,Math.PI*2);
    ctx.strokeStyle=edge; ctx.stroke();
    if (Math.abs(lift)>1.4) {
      ctx.setLineDash(lift<0?[2.5,2]:[]);
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,top);
      ctx.strokeStyle=color; ctx.lineWidth=1.35; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath();
      const sign=Math.sign(lift);
      ctx.moveTo(x-2.5,top+sign*8); ctx.lineTo(x,top+sign*5); ctx.lineTo(x+2.5,top+sign*8);
      ctx.stroke();
      ctx.lineWidth=1;
    }
    radarMark(ctx,kind,x,top);
  }
  ctx.fillStyle='#e5fff2';
  ctx.beginPath();
  ctx.moveTo(0,-6); ctx.lineTo(4,3); ctx.lineTo(0,1); ctx.lineTo(-4,3);
  ctx.closePath(); ctx.fill();
  ctx.textAlign='left';
  ctx.font='bold 9px monospace';
  Object.entries(RADAR_MARKS).forEach(([kind,mark],i)=>{
    const x=-111+i*77;
    radarMark(ctx,kind,x,77);
    ctx.fillStyle=mark.color;
    ctx.fillText(labels[mark.label],x+9,80);
  });
  ctx.restore();
}


const LOCAL_SCORE_KEY = 'b17-gunner-scores';

class Leaderboard {
  constructor(language) {
    this.language=language;
    const staticBuild=typeof STATIC_HOST!=='undefined' && STATIC_HOST;
    this.hosted=!staticBuild && ['http:','https:'].includes(location.protocol);
    this.dialog=$('score-board');
    this.form=$('score-form');
    this.name=$('player-name');
    this.keyboard=$('score-keyboard');
    this.rows=[];
    this.dialogStatus='';
    this.saveStatus='';
    this.result=null;
    this.sessionScores=false;

    for (const button of document.querySelectorAll('[data-score-board]')) button.onclick=()=>this.open();
    this.form.onsubmit=event=>{ event.preventDefault(); this.save(); };
    $('score-keyboard-toggle').onclick=()=>this.showKeyboard(this.keyboard.hidden);
    for (const value of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -⌫') {
      const button=document.createElement('button');
      button.className='action-small';
      button.type='button';
      button.textContent=value===' '?'␣':value;
      button.onclick=()=>this.enterKey(value);
      if (value===' ') button.dataset.scoreLabel='keyboardSpace';
      if (value==='⌫') button.dataset.scoreLabel='keyboardDelete';
      this.keyboard.append(button);
    }
  }

  get isOpen() { return this.dialog.open; }

  showKeyboard(show) {
    this.keyboard.hidden=!show;
    $('score-keyboard-toggle').setAttribute('aria-expanded',String(show));
  }

  enterKey(value) {
    const input=this.name;
    if (value==='⌫') {
      const last=[...input.value].at(-1);
      if (last) input.value=input.value.slice(0,-last.length);
    } else if (input.value.length+value.length<=input.maxLength) input.value+=value;
  }

  prepare(result) {
    this.result=result;
    this.form.hidden=!result;
    this.saveStatus='';
    $('score-submit').disabled=false;
    this.showKeyboard(false);
    this.render();
  }

  async request(options) {
    const response=await fetch('./api/scores',options);
    if (!response.ok) throw new Error('Score request failed');
    const {scores}=await response.json();
    if (!Array.isArray(scores)) throw new Error('Invalid leaderboard');
    return scores;
  }

  localScores() {
    if (this.sessionScores) return this.rows;
    try {
      const scores=JSON.parse(localStorage.getItem(LOCAL_SCORE_KEY));
      if (scores===null) return [];
      if (Array.isArray(scores)) {
        return scores.filter(row=>row && typeof row.name==='string' && row.name.length>0 &&
          Number.isSafeInteger(row.score) && Number.isSafeInteger(row.wave) && row.wave>0);
      }
    } catch { /* Use the current board when storage is unavailable. */ }
    return this.rows;
  }

  saveLocal(result) {
    const rows=this.localScores().slice();
    const key=result.name.toLowerCase();
    const previous=rows.findIndex(row=>row.name.toLowerCase()===key);
    if (previous===-1 || result.score>rows[previous].score ||
        (result.score===rows[previous].score && result.wave>rows[previous].wave)) {
      if (previous!==-1) rows.splice(previous,1);
      rows.push(result);
    }
    const best=rows.sort((a,b)=>b.score-a.score || b.wave-a.wave).slice(0,10);
    try {
      localStorage.setItem(LOCAL_SCORE_KEY,JSON.stringify(best));
      this.sessionScores=false;
    } catch {
      this.sessionScores=true;
    }
    return best;
  }

  async open() {
    if (this.isOpen) return;
    this.dialog.showModal();
    if (!this.hosted) this.rows=this.localScores();
    this.dialogStatus=this.hosted?'scoreLoading':this.rows.length?'':'scoreEmpty';
    this.render();
    if (!this.hosted) return;
    try {
      this.rows=await this.request();
      this.dialogStatus=this.rows.length?'':'scoreEmpty';
    } catch {
      this.dialogStatus='scoreError';
    }
    this.render();
  }

  async save() {
    const result=this.result, name=this.name.value.trim().replace(/\s+/g,' ').normalize('NFC');
    if (!result || $('score-submit').disabled) return;
    if (!name) {
      this.name.value='';
      this.name.reportValidity();
      return;
    }
    $('score-submit').disabled=true;
    this.saveStatus='scoreSaving';
    this.render();
    try {
      const entry={...result,name};
      this.rows=this.hosted?await this.request({method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(entry)}):this.saveLocal(entry);
      this.dialogStatus='';
      if (this.result===result) this.saveStatus=this.sessionScores?'scoreSavedSession':'scoreSaved';
    } catch {
      if (this.result===result) {
        this.saveStatus='scoreError';
        $('score-submit').disabled=false;
      }
    }
    this.render();
  }

  render() {
    const language=this.language(), labels=UI[language], format=new Intl.NumberFormat(language);
    const rows=this.rows.map(({name,score,wave},index)=>{
      const row=document.createElement('tr');
      for (const value of [index+1,name,format.format(score),format.format(wave)]) row.insertCell().textContent=value;
      return row;
    });
    $('score-rows').replaceChildren(...rows);
    $('score-board-status').textContent=labels[this.dialogStatus] ?? '';
    $('score-board-notice').textContent=labels[this.hosted?'scoreCasual':this.sessionScores?'scoreSession':'scoreLocal'];
    $('score-save-status').textContent=labels[this.saveStatus] ?? '';
    for (const button of this.keyboard.querySelectorAll('[data-score-label]')) {
      button.setAttribute('aria-label',labels[button.dataset.scoreLabel]);
    }
  }
}


const URL_OPTIONS = new URLSearchParams(location.search);
const RING_RAD = .035; // Small-angle approximation to the period 35-mil reference.
const AUTO_ZOOM = 3.5;
const ZOOM_DURATION = .300;
const ZOOM_ACQUIRE = Math.cos(radians(4));
const ZOOM_RELEASE = Math.cos(radians(6));
const CONTACT_NAMES = {BF109:'Bf 109',FW190:'Fw 190',FW190D9:'Fw 190 D-9',ME262:'Me 262',
  ME163:'Me 163',ME410:'Me 410',P51D:'P-51D',P47D:'P-47D',P38J:'P-38J',SPITFIRE:'Spitfire',B17G:'B-17G',B24J:'B-24J'};
const STATION_PANEL_ORDER = [1,CHIN_POST,-1,DORSAL_POST,0,BALL_POST];
const HANGAR_MODELS=Object.keys(AIRCRAFT_SPECS);
const STAGE_MUSIC=['raf-march','liberty-bell','holst-march'];
const CONTROLLER_STATION_BUTTONS = [0,1,2,3,5,4]; // A, B, X, Y, RB, LB

function missionClock(hour) {
  const minutes=Math.floor(hour*60+1e-6)%1440;
  return [Math.floor(minutes/60),minutes%60].map(value=>String(value).padStart(2,'0')).join(':');
}
const CONTROLLER_STATION_LABELS = ['A','B','X','Y','RB','LB'];
const THREAT_TRIANGLE_ANGLES = [-.75,-.25,.25,.75];

function stationLayout(width,height,touch,active=null) {
  const columns=width>=700 || width>height ? 3 : 2;
  const rows=STATION_PANEL_ORDER.length/columns, gap=4, top=51;
  const footer=Math.min(165,Math.max(72,height*.23))+(touch?60:0);
  if (active!==null) {
    const usableHeight=Math.max(1,height-top-footer-gap);
    const landscape=columns===3;
    const largeWidth=landscape?(width-gap*3)*.67:width-gap*2;
    const largeHeight=landscape?usableHeight:usableHeight*.58;
    const previewX=landscape?largeWidth+gap*2:gap;
    const previewY=landscape?top:top+largeHeight+gap;
    const previewWidth=width-previewX-gap;
    const previewHeight=landscape?usableHeight:usableHeight-largeHeight-gap;
    const across=landscape?2:3, down=landscape?3:2;
    const h=Math.max(1,(previewHeight-gap*(down-1))/down);
    let preview=0;
    return STATION_PANEL_ORDER.map(side=>{
      if (side===active) return {side,x:gap,y:top,w:largeWidth,h:largeHeight};
      const col=preview%across, row=Math.floor(preview++/across);
      const count=row===down-1?5-row*across:across;
      const w=(previewWidth-gap*(count-1))/count;
      return {side,x:previewX+col*(w+gap),y:previewY+row*(h+gap),w,h};
    });
  }
  const w=(width-gap*(columns+1))/columns;
  const h=Math.max(1,(height-top-footer-gap*rows)/rows);
  return STATION_PANEL_ORDER.map((side,i)=>({side,x:gap+(i%columns)*(w+gap),y:top+Math.floor(i/columns)*(h+gap),w,h}));
}

const keepExternalPart = name => name!=='Exterior_fuselage' && name!=='Exterior_fin' && name!=='Exterior_chin_fairing' &&
  name!=='Exterior_tail_glass' && !name.startsWith('Exterior_tailplane_') && !/^ExteriorGun_(Chin|Tail)_/.test(name) &&
  !/^ExteriorGun_Waist_(port|starboard)_ammo_box$/.test(name) &&
  !exteriorSperryPart(name);
const flightDeckEquipment = name => name==='Cockpit' || name==='Fortress_panel_plate';

class Game {
  constructor() {
    this.canvas=$('glCanvas');
    this.hud=$('hudCanvas');
    this.ctx=this.hud.getContext('2d');
    this.sound=new SoundEngine();
    this.state='opening';
    this.openingReady=false;
    this.graphicsLost=false;
    $('title-screen').style.display='none';
    this.key='FW190';
    this.hangarLiveries=new Map();
    this.hangarMarkings=new Map();
    this.orbit=[-.72,.29,1];
    this.cockpitOrbit=null;
    this.crt=false;
    this.keys=new Set();
    this.padButtons=[];
    this.padFire=false;
    this.mouseFire=false;
    this.mouseTap=false;
    this.mousePointer=null;
    this.touchFire=false;
    this.touchTap=false;
    this.drag=null;
    this.hangarDragged=false;
    this.idle=0;
    this.accumulator=0;
    this.time=0;
    this.voice=true;
    this.language='en';
    try {
      const saved=localStorage.getItem('b17-gunner-language');
      if (saved==='pt-BR') this.language=saved;
    } catch { /* The standalone file can run without storage. */ }
    this.leaderboard=new Leaderboard(()=>this.language);
    this.setup();
    this.applyLanguage();
    this.updateOpening();
    this.loadGraphics();
  }

  buildGraphics() {
    this.renderer=new V7Renderer(this.canvas);
    this.cabin=new WaistCabin(this.renderer);
    this.damageViews=damageAirframeViews(this.cabin.structure.parts);
    const beam=g=>g.beam([0,0,0],[0,0,-1],1);
    this.tracers={
      player:{core:shape(this.renderer,[1,.84,.35,1],beam,null,[.68,.36,.08])},
      enemy:{
        core:shape(this.renderer,[1,.32,.10,1],beam,null,[1.1,.26,.08]),
        halo:shape(this.renderer,[1,.19,.06,.26],beam,null,[.8,.10,.01])
      },
      escort:{
        core:shape(this.renderer,[.35,.82,1,1],beam,null,[.13,.59,1.1]),
        halo:shape(this.renderer,[.20,.62,1,.26],beam,null,[.07,.29,.85])
      }
    };
    this.spark=shape(this.renderer,[1,.58,.14,1],g=>g.beam([0,0,-.5],[0,0,.5],1),null,[.65,.24,.02]);
    this.bombPayload=this.renderer.model('BOMB_500');
    this.bomberMarkings=new BomberMarkings(this.renderer);
    this.bombPhotos=Object.fromEntries(Object.entries(BOMB_RUN_PHOTOS).map(([key,data])=>{
      const image=new Image();
      image.src=`data:image/jpeg;base64,${data}`;
      return [key,image];
    }));
    if (this.mission) this.mission.cabin=this.cabin;
  }

  async loadGraphics() {
    const progress=$('opening-progress');
    const keys=Object.keys(V7_MODELS);
    progress.max=keys.length+1;
    progress.value=0;
    // Let the cover paint before creating WebGL resources.
    await new Promise(resolve=>setTimeout(resolve,0));
    if (this.graphicsLost) return;
    let renderer;
    try {
      this.buildGraphics();
      renderer=this.renderer;
      for (const key of keys) {
        if (this.graphicsLost || this.renderer!==renderer) return;
        renderer.model(key);
        progress.value++;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      for (const key of Object.keys(AIRFRAME_LIVERIES)) renderer.surfaceLivery(key,0);
      for (const key of Object.keys(P47_LIVERIES)) renderer.liveryTextures(key);
      const images=[$('opening-art'),...Object.values(this.bombPhotos),
        ...Object.values(this.bomberMarkings.portraits),...Object.values(this.bomberMarkings.decals)];
      await Promise.all([renderer.waitForTextures(),...images.filter(Boolean).map(image=>image.decode())]);
      if (this.graphicsLost || this.renderer!==renderer) return;
      this.openingReady=true;
      this.last=null;
      $('render-error').hidden=true;
      progress.value=progress.max;
      this.updateOpening();
      this.updateAircraftCard();
    } catch (error) {
      if (this.graphicsLost || (renderer && this.renderer!==renderer)) return;
      this.openingReady=false;
      $('render-error').hidden=false;
      $('render-error').textContent=this.state==='opening'?this.labels.openingFailed:this.labels.graphicsFailed;
      console.error(error);
    }
  }

  updateOpening() {
    $('opening-status').textContent=this.openingReady?this.labels.openingReady:this.labels.openingLoading;
    $('btn-opening').disabled=!this.openingReady;
  }

  dismissOpening() {
    if (this.state!=='opening' || !this.openingReady) return;
    $('opening-screen').hidden=true;
    this.sound.init();
    this.last=null;
    this.hangar();
    $('btn-start').focus({preventScroll:true});
  }

  setup() {
    $('music-preview').hidden=!this.leaderboard.hosted;
    $('opening-screen').onclick=event=>{
      if (!event.target.closest('a')) this.dismissOpening();
    };
    $('release-credits').href=URL.createObjectURL(new Blob([RELEASE_CREDITS],{type:'text/html;charset=utf-8'}));
    this.canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      this.graphicsLost=true;
      if (this.renderer) this.renderer.retired=true;
      this.openingReady=false;
      this.release();
      this.accumulator=0;
      this.sound.endRadio();
      this.sound.stopFighterEngines();
      this.sound.pauseMusic();
      $('render-error').hidden=false;
      $('render-error').textContent=this.labels.graphicsPaused;
      this.updateOpening();
    });
    this.canvas.addEventListener('webglcontextrestored',async ()=>{
      this.graphicsLost=false;
      await this.loadGraphics();
      if (this.openingReady) this.sound.resumeMusic();
    });
    for (const spec of Object.values(AIRCRAFT_SPECS)) {
      const button=document.createElement('button');
      button.className='tab-btn';
      button.dataset.aircraft=spec.key;
      button.textContent=spec.key==='SPITFIRE'?'SPITFIRE IX':CONTACT_NAMES[spec.key];
      button.addEventListener('click',()=>this.select(spec.key));
      $('hangar-tabs').append(button);
    }
    $('btn-start').onclick=()=>this.start(false,true);
    $('btn-demo').onclick=()=>this.start(true,true);
    $('btn-go-retry').onclick=()=>this.start(false,true);
    $('btn-stage-continue').onclick=()=>this.continueStage();
    $('stage-screen').onclick=e=>{
      if (!e.target.closest('button')) this.continueStage();
    };
    $('btn-go-hangar').onclick=()=>this.hangar();
    $('btn-history').onclick=()=>{
      const panel=$('history-panel');
      if (!this.historyURL) {
        this.historyURL=URL.createObjectURL(new Blob([HISTORY_PAGE],{type:'text/html;charset=utf-8'}));
        for (const link of panel.querySelectorAll('[data-history-doc]')) {
          link.href=this.historyURL+'#'+link.dataset.historyDoc;
        }
      }
      panel.showModal();
    };
    $('btn-cockpit-view').onclick=()=>{
      const {cockpit}=this.renderer.model(this.key);
      if (!cockpit) return;
      this.cockpitOrbit=this.cockpitOrbit ? null : [...(cockpit.orbit ?? [2.85,1.13,.95])];
      this.updateAircraftCard();
    };
    $('btn-livery').onclick=()=>{
      const index=this.hangarLiveries.get(this.key) ?? 0;
      this.hangarLiveries.set(this.key,(index+1)%(aircraftLiveryOptions(this.key).length+1));
      this.updateAircraftCard();
    };
    $('btn-nose-art').onclick=()=>{
      const roster=BOMBER_HANGAR_ROSTER[this.key];
      if (!roster) return;
      const index=((this.hangarMarkings.get(this.key) ?? 0)+1)%roster.length;
      this.hangarMarkings.set(this.key,index);
      this.orbit[0]=(BOMBER_MARKINGS[roster[index][0]].side ?? -1)*1.15;
      this.updateAircraftCard();
    };
    $('language-control').onclick=()=>{
      this.language=this.language==='en'?'pt-BR':'en';
      try {
        localStorage.setItem('b17-gunner-language',this.language);
      } catch { /* Keep the language selected for this session. */ }
      this.applyLanguage();
    };
    $('voice-control').onclick=()=>{
      this.sound.init();
      this.voice=!this.voice;
      this.sound.setVoice(this.voice);
      $('voice-control').setAttribute('aria-pressed',this.voice);
      this.updateInterfaceToggles();
    };
    $('music-control').onclick=()=>{
      this.sound.setMusicEnabled(!this.sound.musicEnabled);
      this.updateInterfaceToggles();
    };

    const activity=()=>{this.idle=0;};
    for (const event of ['pointerdown','pointermove','wheel','keydown']) window.addEventListener(event,activity,{passive:true});
    for (const event of ['click','keydown']) window.addEventListener(event,e=>{
      if (this.openingReady && e.isTrusted && !$('music-control').contains(e.target)) this.sound.resumeMusic();
    });
    document.addEventListener('visibilitychange',()=>{
      this.last=null;
      this.accumulator=0;
      this.release();
      if (document.visibilityState==='visible' && this.openingReady) this.sound.resumeMusic();
      else {
        this.sound.pauseMusic();
        this.sound.stopFighterEngines();
      }
    });
    window.addEventListener('blur',()=>this.release());
    window.addEventListener('gamepaddisconnected',e=>{
      if (e.gamepad.index===this.padIndex) {
        this.padIndex=null;
        this.padFire=false;
        this.padButtons=[];
      }
    });
    document.addEventListener('pointerlockchange',()=>{
      if (document.pointerLockElement!==this.canvas && this.mousePointer==null) this.mouseFire=false;
    });

    window.addEventListener('keydown',e=>{
      if (this.dialogOpen || e.isComposing || e.ctrlKey || e.altKey || e.metaKey ||
          e.target?.matches?.('input, textarea, select, [contenteditable=true]')) return;
      if (this.state==='opening') {
        if (e.code==='Space' || e.code==='KeyH') {
          e.preventDefault();
          if (!e.repeat) this.dismissOpening();
        }
        return;
      }
      if (!this.openingReady) return;
      if (e.code==='Space' && e.target===$('btn-history')) return;
      if (e.code==='Space' && e.repeat) {
        e.preventDefault();
        return;
      }
      if (e.code==='Space' && (this.state==='hangar' || this.state==='demo')) {
        e.preventDefault();
        if (this.state==='demo') this.hangar();
        else this.start(false,true);
        return;
      }
      if (this.state==='hangar') {
        const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.code];
        if (step) {
          const length=HANGAR_MODELS.length;
          e.preventDefault();
          this.select(HANGAR_MODELS[(HANGAR_MODELS.indexOf(this.key)+step+length)%length]);
          return;
        }
        const button={KeyC:'btn-cockpit-view',KeyL:'btn-livery',KeyN:'btn-nose-art'}[e.code];
        if (button && !e.repeat && !$(button).hidden) {
          e.preventDefault();
          $(button).click();
          return;
        }
      }
      if (!e.repeat && ((e.code==='KeyA' && (this.state==='hangar' || this.state==='over')) ||
          (e.code==='KeyM' && this.state==='hangar'))) {
        e.preventDefault();
        this.start(true,true);
        return;
      }
      if (e.code==='KeyH' && !e.repeat && this.state!=='hangar') {
        e.preventDefault();
        this.hangar();
        return;
      }
      if (this.state==='stage' && !e.repeat && ['Enter','Space'].includes(e.code)) {
        e.preventDefault();
        this.continueStage();
        return;
      }
      if (this.state==='tutorial' && !e.repeat && ['Enter','Escape','Space'].includes(e.code)) {
        e.preventDefault();
        this.finishTutorial();
        return;
      }
      if (!this.live()) return;
      if (this.state==='play' && !e.repeat) {
        if (e.code==='KeyQ') this.mission.beginCross(this.firingInput());
        const index=/^Digit([1-6])$/.exec(e.code);
        if (index) this.jumpToPost(STATION_PANEL_ORDER[Number(index[1])-1]);
      }
      if (e.code==='BracketLeft' || e.code==='BracketRight') {
        if (this.changeSightRange(e.code==='BracketLeft'?-50:50)) e.preventDefault();
      }
      if (e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.sound.init();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));

    this.canvas.addEventListener('click',()=>{
      if (this.dialogOpen) return;
      if (this.state==='tutorial') this.finishTutorial();
      else if (this.state==='demo') this.hangar();
      else if (this.state==='hangar' && !this.hangarDragged) this.start(false,true);
    });
    this.canvas.addEventListener('pointerdown',e=>{
      this.sound.init();
      if (e.button!==0 || this.dialogOpen) return;
      if (this.state==='play' && this.mission.rhythm && !this.mission.stageReport) {
        if (e.pointerType==='touch') {
          if (this.touchPointer!=null) return;
          this.touchPointer=e.pointerId;
          this.touchFire=this.touchTap=true;
        } else {
          const panel=this.panelAt(e);
          if (panel && panel.side!==this.mission.side) {
            this.jumpToPost(panel.side);
            return;
          }
          if (this.mousePointer!=null) return;
          this.mousePointer=e.pointerId;
          this.mouseFire=this.mouseTap=true;
        }
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (this.state==='play' && document.pointerLockElement!==this.canvas) {
        const panel=this.panelAt(e);
        if (!panel) return;
        if (panel.side!==this.mission.side) {
          this.jumpToPost(panel.side);
          return;
        }
      }
      if (this.state==='hangar' || (this.state==='play' && e.pointerType==='touch')) {
        this.hangarDragged=false;
        this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY};
        this.canvas.setPointerCapture(e.pointerId);
      } else if (this.state==='play') {
        this.mouseFire=true;
        this.lock();
      }
    });
    window.addEventListener('pointermove',e=>{
      if (this.drag && this.drag.id===e.pointerId) {
        const dx=e.clientX-this.drag.x, dy=e.clientY-this.drag.y;
        Object.assign(this.drag,{x:e.clientX,y:e.clientY});
        if (this.state==='hangar') {
          this.hangarDragged ||= Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY)>5;
          const orbit=this.cockpitOrbit ?? this.orbit;
          orbit[0]-=dx*.009;
          orbit[1]=clamp(orbit[1]+dy*.008,-1.25,1.25);
          if (this.cockpitOrbit && this.renderer.model(this.key).flightDeck) {
            orbit[0]=Math.atan2(Math.sin(orbit[0]),Math.cos(orbit[0]));
            orbit[1]=clamp(orbit[1],-.85,.55);
          }
        } else this.bumpAim(dx*.005,-dy*.005);
        return;
      }
      if (this.state!=='play' || this.mission.rhythm || this.mission.cross || e.pointerType==='touch') return;
      if (document.pointerLockElement===this.canvas) {
        this.bumpAim(e.movementX*.0027,-e.movementY*.0025);
      } else if (e.target===this.canvas) {
        const panel=this.panelAt(e);
        if (panel?.side!==this.mission.side) return;
        const side=panel.side, chin=side===CHIN_POST, sperry=isSperryPost(side);
        const y=1-panel.py/panel.h*2;
        this.mission.command=[(panel.px/panel.w*2-1)*radians(sperry?180:chin?89:35),
          sperry?lerp(...POST_LIMITS[side][1],clamp((y+1)/2,0,1)):y*radians(chin?(y<0?49:29):30)];
      }
    });
    for (const event of ['pointerup','pointercancel']) window.addEventListener(event,e=>{
      if (this.drag && this.drag.id===e.pointerId) {
        if (this.state==='hangar') {
          this.hangarDragged ||= event==='pointercancel' ||
            Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY)>5;
        }
        this.drag=null;
      }
      if (this.touchPointer===e.pointerId) {
        this.touchPointer=null;
        this.touchFire=false;
        if (event==='pointercancel') this.touchTap=false;
      }
      if (this.mousePointer===e.pointerId || (this.mousePointer==null && e.pointerType!=='touch')) {
        this.mousePointer=null;
        this.mouseFire=false;
        if (event==='pointercancel') this.mouseTap=false;
      }
    });
    this.canvas.addEventListener('lostpointercapture',e=>{
      if (this.mousePointer!==e.pointerId) return;
      this.mousePointer=null;
      this.mouseFire=this.mouseTap=false;
    });
    this.canvas.addEventListener('wheel',e=>{
      if (this.state==='hangar') {
        e.preventDefault();
        const orbit=this.cockpitOrbit ?? this.orbit;
        orbit[2]=clamp(orbit[2]*Math.exp(e.deltaY*.001),.57,2.3);
      } else if (this.changeSightRange(Math.sign(e.deltaY)*50)) e.preventDefault();
    },{passive:false});
    $('touch-switch').onclick=()=>{if(this.state==='play')this.mission.beginCross(this.firingInput());};
    const fire=$('touch-fire');
    fire.addEventListener('pointerdown',e=>{
      e.preventDefault();
      this.sound.init();
      fire.setPointerCapture(e.pointerId);
      this.touchFire=this.touchTap=true;
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) fire.addEventListener(event,()=>{this.touchFire=false;});
  }

  get labels() { return UI[this.language]; }

  updateInterfaceToggles() {
    const {voice,music,on,off}=this.labels;
    $('voice-control').textContent=`${voice}: ${this.voice?on:off}`;
    $('voice-control').title=this.labels.voiceTitle;
    $('music-control').textContent=`${music}: ${this.sound.musicEnabled?on:off}`;
    $('music-control').setAttribute('aria-pressed',this.sound.musicEnabled);
  }

  get dialogOpen() { return this.leaderboard.isOpen || $('history-panel').open; }

  applyLanguage() {
    document.documentElement.lang=this.language;
    for (const item of document.querySelectorAll('[data-ui]')) item.textContent=this.labels[item.dataset.ui];
    const english=this.language==='en', toggle=$('language-control');
    toggle.textContent=english?'PT':'EN';
    toggle.lang=english?'pt-BR':'en';
    toggle.setAttribute('aria-label',english?'Ler interface em português':'Read interface in English');
    this.updateInterfaceToggles();
    this.updateOpening();
    if (this.renderer) this.updateAircraftCard();
    this.leaderboard.render();
    if (this.state==='over') this.updateSummary();
    if (this.state==='stage') this.updateStageReport();
  }

  select(key) {
    this.key=key; this.orbit[2]=1;
    this.cockpitOrbit=null;
    this.updateAircraftCard();
  }

  hangarLivery() {
    return aircraftLiveryOptions(this.key)[this.hangarLiveries.get(this.key) ?? 0];
  }

  hangarMarking() {
    return BOMBER_HANGAR_ROSTER[this.key]?.[this.hangarMarkings.get(this.key) ?? 0];
  }

  updateAircraftCard() {
    const key=this.key, labels=this.labels;
    const spec=AIRCRAFT_SPECS[key], profile=FLIGHT[key], model=this.renderer.model(key);
    const cockpit=$('btn-cockpit-view');
    cockpit.hidden=!model.cockpit;
    cockpit.setAttribute('aria-pressed',Boolean(this.cockpitOrbit));
    const liveryButton=$('btn-livery');
    liveryButton.hidden=!aircraftLiveryOptions(key).length;
    const selected=this.hangarLivery();
    const livery=P47_LIVERIES[selected] ?? AIRFRAME_LIVERIES[selected];
    const liveryName=(this.language==='pt-BR'?livery?.namePt:undefined) ?? livery?.name;
    liveryButton.textContent=`${labels.livery} · ${liveryName ?? labels.originalLivery}`;
    const marking=this.hangarMarking();
    const noseArtButton=$('btn-nose-art');
    noseArtButton.hidden=!marking;
    noseArtButton.textContent=marking?`${labels.noseMarking} · ${marking[1]}`:'';
    const [role,description,reference]=this.language==='pt-BR'?PORTUGUESE_AIRCRAFT[key]:[spec.role,spec.description,profile.reference];
    document.querySelectorAll('.tab-btn').forEach(b=>{
      b.classList.toggle('active',b.dataset.aircraft===key);
      b.setAttribute('aria-pressed',b.dataset.aircraft===key);
    });
    $('spec-name').textContent=spec.name;
    $('spec-role').textContent=role;
    $('spec-span').textContent=Number.parseFloat(spec.span).toLocaleString(this.language,{minimumFractionDigits:2})+' m';
    $('spec-speed').textContent=Math.round(Math.max(...profile.speed.map(p=>p[1]))*3.6)+' km/h TAS';
    $('spec-weapons').textContent=spec.weapons;
    $('spec-poly').textContent=`${model.count.toLocaleString(this.language)} ${labels.triangles} · ${model.rotors.length} ${labels.propellers}`;
    $('spec-desc').textContent=`${description} ${reference}.`;
  }

  release() {
    this.keys.clear();
    this.mouseFire=this.touchFire=this.padFire=false;
    this.mousePointer=null;
    this.mouseTap=false;
    this.touchTap=false;
    this.touchPointer=null;
    this.drag=null;
    if (this.mission?.rhythm) this.mission.rhythm.queued=false;
  }

  lock() {
    if (!this.canvas.requestPointerLock || matchMedia('(pointer: coarse)').matches ||
        document.pointerLockElement===this.canvas) return;
    try { this.canvas.requestPointerLock()?.catch(()=>{}); } catch {}
  }

  live() { return this.state==='play' || this.state==='demo' || this.state==='tutorial'; }

  start(demo,gesture = false) {
    if (!this.openingReady) return;
    if (gesture) this.sound.init();
    this.sound.endRadio();
    this.sound.stopFighterEngines();
    this.release();
    this.releaseFireAfterJump=false;
    this.stationZoom=Object.fromEntries(STATION_PANEL_ORDER.map(side=>[side,{level:1,move:null,target:null}]));
    this.state=demo?'demo':gesture?'tutorial':'play';
    this.leaderboard.prepare(null);
    this.sound.setMusic(STAGE_MUSIC[0]);
    if (this.state==='tutorial') this.mission=new GunneryTutorial(this.cabin,this.sound);
    else {
      const rules=demo?DEMO_RULES:CAMPAIGN_RULES;
      this.mission=new Mission(this.cabin,this.sound,Number(URL_OPTIONS.get('seed') || (Date.now()>>>0)),rules);
      this.mission.rhythm=new RhythmFire(rules.tapWindow);
    }
    this.accumulator=0;
    $('title-screen').style.display='none';
    $('gameover-screen').style.display='none';
    $('stage-screen').style.display='none';
    $('touch-bar').classList.toggle('active',this.state==='play');
  }

  finishTutorial() {
    const triggerHeld=this.padFire;
    this.start(false);
    this.padFire=triggerHeld;
    this.releaseFireAfterJump=triggerHeld;
  }

  hangar() {
    this.state='hangar'; this.idle=0;
    this.hangarDragged=false;
    this.release();
    this.sound.endRadio();
    this.sound.stopFighterEngines();
    this.sound.setMusic('usaf-blue');
    if (document.pointerLockElement) document.exitPointerLock();
    $('title-screen').style.display='flex';
    $('gameover-screen').style.display='none';
    $('stage-screen').style.display='none';
    $('touch-bar').classList.remove('active');
  }

  finish() {
    this.leaderboard.prepare(this.state==='play'?{score:this.mission.score,wave:this.mission.wave}:null);
    this.state='over';
    this.mission.closeCombatRadio();
    this.release();
    this.sound.stopFighterEngines();
    this.sound.setMusic(null);
    if (document.pointerLockElement) document.exitPointerLock();
    $('touch-bar').classList.remove('active');
    $('gameover-screen').style.display='flex';
    this.updateSummary();
  }

  updateSummary() {
    const m=this.mission, l=this.labels;
    $('go-stats').innerText=[
      `${l.wave} ${m.wave}`,
      `${l.gunnerKills} ${m.kills} · ${l.escort} ${m.escortKills}`,
      `${l.losses} · ${l.wing} ${m.wingLosses} · ${l.escort} ${m.escortLosses}`,
      `${l.kills} +${m.killPoints} · ${l.hits} +${m.hitPoints}`,
      ...(m.multikillPoints?[`${l.multikillBonus} +${m.multikillPoints}`]:[]),
      `${l.penalties} −${m.lossPoints}`,
      ...(m.stageBonus?[`${l.stageScoreLabel} +${m.stageBonus}`]:[]),
      `${l.score} ${m.score}`
    ].join('\n');
  }

  showStageReport() {
    this.stageMode=this.state;
    this.state='stage';
    this.stageAdvanceAt=this.time+12;
    this.release();
    this.sound.stopFighterEngines();
    if (document.pointerLockElement) document.exitPointerLock();
    $('touch-bar').classList.remove('active');
    $('stage-screen').style.display='flex';
    this.updateStageReport();
  }

  updateStageReport() {
    const m=this.mission, report=m.stageReport, l=this.labels, bombers=report.bombers.length;
    const format=value=>value.toLocaleString(this.language,{maximumFractionDigits:1});
    $('stage-title').textContent=l.stageAccomplished(report.wave);
    $('stage-results').textContent=[
      l.stageClock(missionClock(m.stageHour),missionClock(m.missionHour)),
      l.stageSurvivors(bombers,report.escorts),
      l.stageScore(bombers,report.escorts,format(report.scoreBonus),BOMBER_SCORE_BONUS,ESCORT_SCORE_BONUS),
      l.stageRepair(bombers,report.escorts,report.repairRate,REPAIR_CAP,BOMBER_REPAIR_RATE,ESCORT_REPAIR_RATE),
      l.stageIntegrity(format(report.before),format(100-report.before),report.repairRate,format(report.repair),format(report.after)),
      `${l.score} ${format(m.score)}`
    ].join('\n');
    $('stage-next').textContent=l.stageNext(report.stage);
    $('stage-formation').textContent=l.stageFormation(report.stage+2,report.stage+1,
      m.fightersPerGroup(1,report.stage)*FIGHTER_WAVES[0].length);
  }

  continueStage() {
    if (this.state!=='stage' || !this.mission.startNextStage()) return;
    this.releaseFireAfterJump=this.firingInput();
    this.state=this.stageMode;
    this.sound.setMusic(STAGE_MUSIC[(this.mission.stage-1)%STAGE_MUSIC.length]);
    this.accumulator=0;
    $('stage-screen').style.display='none';
    $('touch-bar').classList.toggle('active',this.state==='play');
  }

  bumpAim(x,y) {
    const m=this.mission;
    if (m.rhythm || m.cross || turretDisabled(m.guns[m.side])) return;
    const chin=m.side===CHIN_POST, sperry=isSperryPost(m.side), traverse=chin?radians(89):CROSS_LIMIT;
    const pitch=sperry?POST_LIMITS[m.side][1]:[radians(chin?-49:-35),radians(chin?29:35)];
    const magnification=this.stationZoom[m.side].level;
    const yaw=m.command[0]+x/magnification;
    m.command=[sperry?wrapAngle(yaw):clamp(yaw,-traverse,traverse),clamp(m.command[1]+y/magnification,...pitch)];
  }

  changeSightRange(delta) {
    const m=this.mission;
    if (this.state!=='play' || m.cross || !isSperryPost(m.side) || turretDisabled(m.guns[m.side])) return false;
    const gun=m.guns[m.side];
    gun.rangeYards=clamp(gun.rangeYards+delta,200,800);
    return true;
  }

  pollGamepad(dt) {
    const pads=Array.from(navigator.getGamepads?.() || []);
    const previous=pads[this.padIndex];
    const pad=previous?.connected?previous:pads.find(p=>p?.connected && p.mapping==='standard') ||
      pads.find(p=>p?.connected);
    if (!pad?.connected) {
      this.padIndex=null; this.padFire=false; this.padButtons=[];
      return;
    }
    const same=this.padIndex===pad.index;
    this.padIndex=pad.index;
    const buttons=Array.from(pad.buttons,b=>Boolean(b?.pressed || b?.value>.28));
    const analog=value=>Math.sign(value)*Math.max(0,Math.abs(value)-.17)/.83;
    const x=analog(pad.axes[0]||0), y=analog(pad.axes[1]||0);
    const interacted=buttons.some(Boolean)||x||y;
    if (interacted) this.idle=0;
    const pressed=index=>buttons[index] && (!same || !this.padButtons[index]);
    const anyPressed=buttons.some((_,index)=>pressed(index));
    const station=CONTROLLER_STATION_BUTTONS.findIndex(pressed);
    const closest=pressed(10), most=pressed(11);
    this.padButtons=buttons;
    this.padFire=Boolean(buttons[6]||buttons[7]);
    if (this.dialogOpen) return;
    if (anyPressed && this.state==='stage') {
      this.continueStage();
      return;
    }
    if (anyPressed && this.state==='demo') {
      this.hangar();
      return;
    }
    if (anyPressed && this.state==='tutorial') {
      this.finishTutorial();
      return;
    }
    if (anyPressed && this.state==='hangar') {
      const triggerHeld=this.padFire;
      this.start(false,true);
      // A trigger used to start the game must be released before firing.
      this.padFire=triggerHeld;
      this.releaseFireAfterJump=triggerHeld;
      return;
    }
    if (this.state!=='play') return;
    if (station>=0) this.jumpToPost(STATION_PANEL_ORDER[station]);
    else if (closest || most) this.jumpToPost(this.threatStation(!closest));
    this.bumpAim(x*dt*1.61,-y*dt*1.52);
  }

  threatStation(byCount) {
    const m=this.mission, root=modelMatrix(m.player);
    const enemies=m.enemies.map(enemy=>inversePoint(root,enemy.pos));
    let station=m.side, bestCount=0, bestRange=Infinity;
    for (const side of [m.side,...STATION_PANEL_ORDER.filter(side=>side!==m.side)]) {
      const gun=m.guns[side];
      if (turretDisabled(gun) || gun.ammo<=0) continue;
      const {eye}=this.cabin.sightLine(side,gun.yaw,gun.pitch);
      let count=0, closest=Infinity;
      for (const enemy of enemies) {
        const offset=V.sub(enemy,eye), range=V.length(offset);
        const angles=postAngles(side,offset);
        if (range>VISUAL_CONTACT_RANGE || !postCanTraverse(side,angles)) continue;
        const aimedEye=this.cabin.sightLine(side,...angles).eye;
        if (!this.cabin.visibleFrom(aimedEye,enemy)) continue;
        count++;
        closest=Math.min(closest,range);
      }
      const better=byCount && count!==bestCount?count>bestCount:closest<bestRange;
      if (!better) continue;
      station=side;
      bestCount=count;
      bestRange=closest;
    }
    return station;
  }

  panelAt(event) {
    const {left,top,width,height}=this.canvas.getBoundingClientRect();
    const x=event.clientX-left, y=event.clientY-top;
    const panel=stationLayout(width,height,matchMedia('(pointer: coarse)').matches,this.mission.side).find(p=>
      x>=p.x && x<p.x+p.w && y>=p.y && y<p.y+p.h);
    return panel && {...panel,px:x-panel.x,py:y-panel.y};
  }

  jumpToPost(side) {
    const firing=this.firingInput();
    if (this.mission.selectPost(side,firing)) this.releaseFireAfterJump=firing;
  }

  firingInput() {
    return this.keys.has('Space') || this.mouseFire || this.touchFire || this.padFire;
  }

  frame(now) {
    const dt=this.last==null?0:Math.max(0,(now-this.last)/1000);
    this.last=now;
    if (document.visibilityState!=='visible' || this.state==='opening' || !this.openingReady) return;
    this.time+=Math.min(dt,.25);
    this.pollGamepad(Math.min(dt,.13));
    if (this.state==='stage' && this.time>=this.stageAdvanceAt) this.continueStage();
    if (this.state==='hangar') {
      this.idle=this.dialogOpen?0:this.idle+dt;
      if (this.idle>=20) this.start(true);
      if (this.dialogOpen) return;
      if (!this.drag) this.orbit[0]+=Math.min(dt,.10)*.13;
    }
    if (this.live()) {
      this.accumulator+=Math.min(dt,.25);
      while (this.accumulator>=STEP && this.live()) {
        if (this.state==='play') {
          const pressed=(a,b)=>this.keys.has(a)||this.keys.has(b);
          const x=Number(pressed('KeyD','ArrowRight'))-Number(pressed('KeyA','ArrowLeft'));
          const y=Number(pressed('KeyW','ArrowUp'))-Number(pressed('KeyS','ArrowDown'));
          if (x||y) this.bumpAim(x*STEP*1.55,y*STEP*1.2);
        }
        const firing=this.firingInput() || this.touchTap || this.mouseTap;
        this.touchTap=this.mouseTap=false;
        if (!firing) this.releaseFireAfterJump=false;
        this.mission.tick(STEP,this.state==='play' && firing && !this.releaseFireAfterJump,this.state==='demo');
        this.accumulator-=STEP;
        if (this.mission.stageReport) $('touch-bar').classList.remove('active');
        if (this.state==='tutorial' && this.mission.time>=this.mission.doneAt) this.finishTutorial();
        else if (this.mission.stageReport?.ready) {
          if (this.state==='demo') this.hangar();
          else this.showStageReport();
        }
        else if (!this.mission.integrity) this.finish();
      }
      if (this.live()) this.mission.updateEnemyAudio();
    }
    this.render(dt);
  }

  renderBombRun() {
    const m=this.mission, report=m.stageReport, r=this.renderer, l=this.labels;
    const hour=m.missionHour, lighting=solarLighting(hour);
    const ctx=this.ctx, w=this.hud.clientWidth, h=this.hud.clientHeight, dpr=devicePixelRatio||1;
    const origin=m.player.pos;
    const formation=report.bombers.map(plane=>V.sub(plane.pos,origin));
    const release=report.releasing || report.lastRelease;
    const clockRunning=report.timeLapseAt!==undefined;
    const center=V.scale(formation.reduce(V.add),1/formation.length);
    const span=Math.max(25,...formation.map(point=>V.length(V.sub(point,center))));
    const distance=80+span*(w<h?4.0:2.35);
    // Pull back after the final call and frame the horizon behind the formation.
    const [sunX,,sunZ]=lighting.direction;
    const shift=smooth(clamp(m.timeLapse*4,0,1));
    const wideDirection=V.mix(V.unit([-1,.58,.8]),V.unit([-sunX,.13,-sunZ]),shift);
    const wideEye=V.add(center,V.scale(wideDirection,distance));
    const close=release?modelMatrix(release.bomber,formation[report.bombers.indexOf(release.bomber)]):null;
    const follow=release?smooth(clamp((m.time-release.startedAt)/.35,0,1))*(1-shift):0;
    const paintedSide=release?BOMBER_MARKINGS[release.bomber.callsign[0]].side ?? -1:-1;
    const closeOffset=w<h?[paintedSide*51,-6,22]:[paintedSide*25,-3,12];
    const eye=close?V.mix(wideEye,transform(close,closeOffset),follow):wideEye;
    const look=close?V.mix(center,transform(close,[0,-3,0]),follow):center;
    r.begin(eye,V.unit(V.sub(look,eye)),UP,this.crt,this.time,false,null,false,V.add(origin,eye),lighting);
    for (const [i,plane] of report.bombers.entries()) {
      const pose=modelMatrix(plane,formation[i]);
      const filter=plane.key==='B17G'?keepExternalPart:undefined;
      const paint=bomberPaint(plane.key,plane.callsign[0]);
      r.queueModel(r.model(plane.key),multiply(pose,AIRCRAFT_ROOT),this.time*5.35,
        {paint,filter,livery:plane.key});
      if (plane.key==='B17G') this.cabin.drawExternalTurrets(pose,paint,plane.key);
      this.bomberMarkings.draw(plane.key,plane.callsign[0],multiply(pose,AIRCRAFT_ROOT));
    }
    for (const bomb of m.bombs) {
      const pitch=Math.atan2(bomb.velocity[1],Math.hypot(bomb.velocity[0],bomb.velocity[2]));
      const pose=attitude(bomb.yaw,pitch,0,V.sub(bomb.pos,origin));
      r.queueModel(this.bombPayload,pose);
    }
    r.draw();
    if (this.hud.width!==Math.round(w*dpr) || this.hud.height!==Math.round(h*dpr)) {
      this.hud.width=Math.round(w*dpr);
      this.hud.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#091612e8';
    ctx.fillRect(0,0,w,52);
    ctx.fillRect(0,h-66,w,66);
    ctx.textAlign='left';
    ctx.font='bold 17px system-ui';
    ctx.fillStyle='#d9ffe8';
    const titleWidth=Math.max(1,w-$('interface-controls').offsetWidth-28);
    ctx.fillText(l.stageAccomplished(report.wave),12,23,titleWidth);
    ctx.fillText(clockRunning?l.stageClock(missionClock(m.stageHour),missionClock(hour)):
      l.stageBombing(report.index,report.bombers.length),12,45,titleWidth);
    if (release && !clockRunning) {
      ctx.textAlign='center';
      ctx.font='bold 19px system-ui';
      ctx.fillStyle='#ffd2a2';
      const load=BOMB_LOADS[release.bomber.key];
      const caption=report.releasing?release.bomber.callsign[1]:this.language==='en'?m.call.en:m.call.pt;
      ctx.fillText(caption,w/2,h-39,w-20);
      ctx.font='600 13px system-ui';
      ctx.fillText(l.bombRelease(release.count,load),w/2,h-16,w-20);
      this.bomberMarkings.drawCard(ctx,release.bomber,w,l);
      const photo=this.bombPhotos[release.bomber.key];
      if (photo.complete && photo.naturalWidth) {
        const photoWidth=Math.min(w*.29,190), photoHeight=photoWidth*photo.naturalHeight/photo.naturalWidth;
        const x=10, y=h-photoHeight-91;
        ctx.fillStyle='#091612ed';
        ctx.fillRect(x-2,y-2,photoWidth+4,photoHeight+22);
        ctx.drawImage(photo,x,y,photoWidth,photoHeight);
        ctx.font='bold 10px system-ui';
        ctx.textAlign='left';
        ctx.fillStyle='#d9ffe8';
        ctx.fillText(l.archivePhoto,x+4,y+photoHeight+13,photoWidth-8);
      }
    }
  }

  camera(root,side=this.mission.side) {
    const m=this.mission, cabin=this.cabin, gun=m.guns[side];
    const sight=cabin.sightLine(side,gun.yaw,gun.pitch);
    let yaw=Math.atan2(sight.forward[0],sight.forward[2]), pitch=Math.asin(sight.forward[1]);
    let eye=sight.eye, glance=0;
    if (isWaistPost(side) && side===m.side && this.state==='play') {
      const command=m.cross ? (m.cross.from===side ? m.cross.command : [gun.yaw,gun.pitch]) : m.viewCommand;
      glance=smooth(clamp((Math.abs(command[0])-GUN_LIMIT)/(CROSS_LIMIT-GUN_LIMIT),0,1));
      const s=cabin.get(side), z=V7_CABIN.waistOrigin-s.base.translation[2];
      const aft=command[0]*side>0;
      eye=V.mix(eye,[s.base.translation[0]+side*.56,.255,z+side*.015],glance);
      yaw+=Math.sign(command[0])*glance*radians(aft?72:64);
      pitch=lerp(pitch,clamp(command[1]+(aft?.13:0),-.42,.50),glance);
    }
    const cross=m.cross;
    let fade=0;
    if (cross?.duration===FADE_CROSS_TIME) {
      const progress=clamp(cross.elapsed/cross.duration,0,1);
      if (side===cross.from && progress<=.5) fade=smooth(progress*2);
      if (side===cross.to && progress>=.5) fade=smooth((1-progress)*2);
    }
    const forward=direction(yaw,pitch);
    const aim=V.add(sight.eye,V.scale(sight.forward,90));
    const flutter=m.shake*glance, tick=m.time;
    const jolt=[Math.sin(tick*78)*flutter*.038,Math.sin(tick*103)*flutter*.028,Math.sin(tick*83)*flutter*.017];
    const offset=V.sub(eye,jolt);
    return {eye:transform(root,offset),forward:transform(root,forward,0),up:transform(root,sight.up??UP,0),
      reticle:transform(root,aim),fade};
  }

  stationFieldOfView(side,root,camera,contacts,dt) {
    const m=this.mission;
    const zoom=this.stationZoom[side];
    const reticleDirection=V.unit(V.sub(camera.reticle,camera.eye));
    let nearest=null, best=ZOOM_ACQUIRE;
    const eye=inversePoint(root,camera.eye);
    if (!turretDisabled(m.guns[side]) && !(m.cross && (side===m.side || camera.fade>0)) &&
        V.dot(reticleDirection,camera.forward)>Math.cos(radians(12))) {
      for (const {position,plane} of contacts) {
        const offset=V.sub(position,camera.eye), range=V.length(offset);
        if (range>DEFENSIVE_RANGE || range<1) continue;
        const alignment=V.dot(V.scale(offset,1/range),reticleDirection);
        const tracked=plane.id===zoom.target;
        if (alignment<(tracked?ZOOM_RELEASE:best)) continue;
        if (!this.cabin.visibleFrom(eye,inversePoint(root,position))) continue;
        nearest=plane.id;
        best=alignment;
        if (tracked) break;
      }
    }
    zoom.target=nearest;
    const target=nearest===null?1:AUTO_ZOOM;
    if (target!==(zoom.move?.to??zoom.level)) zoom.move={from:zoom.level,to:target,elapsed:0};
    if (zoom.move) {
      const move=zoom.move;
      move.elapsed=Math.min(ZOOM_DURATION,move.elapsed+dt);
      zoom.level=lerp(move.from,move.to,smooth(move.elapsed/ZOOM_DURATION));
      if (move.elapsed>=ZOOM_DURATION) zoom.move=null;
    }
    return 2*Math.atan(Math.tan(FOV/2)/zoom.level);
  }

  stationContact(panel,matrix,root,contacts) {
    const {camera,side}=panel;
    if (camera.fade>0) return null;
    const tracked=this.state==='demo' || side!==this.mission.side?this.mission.guns[side].ai.target?.id:null;
    const eye=inversePoint(root,camera.eye);
    let best=Infinity, contact=null;
    for (const {position,plane,mark} of contacts) {
      const range=V.length(V.sub(position,camera.eye));
      if (range>VISUAL_CONTACT_RANGE) continue;
      const p=project(matrix,position);
      if (!p || Math.abs(p[0])>.96 || Math.abs(p[1])>.86) continue;
      const score=plane.id===tracked?-1:Math.hypot(...p)+range/VISUAL_CONTACT_RANGE*.14;
      if (score>=best || !this.cabin.visibleFrom(eye,inversePoint(root,position))) continue;
      best=score;
      contact={name:CONTACT_NAMES[plane.key],hostile:mark===1,range:Math.max(50,Math.round(range/50)*50),
        altitude:position[1]>25?'↑':position[1]<-25?'↓':'↔'};
    }
    return contact;
  }

  visibleThreats(panel,matrix,root,contacts) {
    const {camera,w,h}=panel;
    if (camera.fade>0) return [];
    const eye=inversePoint(root,camera.eye);
    const targets=new Set(contacts.filter(({mark})=>mark!==1).map(({plane})=>plane.id));
    targets.add(this.mission.player.id);
    const threats=[];
    for (const {plane,position,mark} of contacts) {
      const threat=plane.threat;
      if (mark!==1 || !threat || threat.eta>=THREAT_LOOKAHEAD || !targets.has(threat.target) ||
          V.length(V.sub(position,camera.eye))>VIEW_DISTANCE) continue;
      const p=project(matrix,position);
      if (!p || Math.abs(p[0])>=1 || Math.abs(p[1])>=1) continue;
      const y=h*(.5-p[1]/2);
      if (y<=21 || y>=h-16 || !this.cabin.visibleFrom(eye,inversePoint(root,position))) continue;
      threats.push({id:plane.id,x:w*(.5+p[0]/2),y,eta:threat.eta});
    }
    return threats;
  }

  render(dt=0) {
    if (this.state==='opening' || !this.openingReady) return;
    const r=this.renderer;
    if (this.state==='hangar') {
      const asset=r.model(this.key), {center,range}=asset.doc.extras.camera;
      const inspect=Boolean(this.cockpitOrbit);
      const inside=inspect && asset.flightDeck;
      const target=transform(AIRCRAFT_ROOT,inspect && !inside?asset.cockpit.center:center);
      const [az,el,zoom]=this.cockpitOrbit ?? this.orbit;
      const portrait=this.canvas.clientWidth<this.canvas.clientHeight;
      const eye=inside?transform(AIRCRAFT_ROOT,asset.cockpit.eye):
        V.add(target,V.scale(direction(az,el),(inspect?(portrait?2.65:1.65):range*1.03)*zoom));
      let forward=inside?direction(az,el):V.unit(V.sub(target,eye));
      if (this.canvas.clientWidth>=900) {
        // Frame the aircraft beside the specification card on wider displays.
        const right=V.unit(V.cross(UP,forward));
        forward=V.unit(V.sub(forward,V.scale(right,.19)));
      } else if (inspect && portrait) {
        const cameraUp=V.unit(V.cross(forward,V.cross(UP,forward)));
        forward=V.unit(V.sub(forward,V.scale(cameraUp,.14)));
      }
      const viewport=inside?{x:0,y:0,w:this.canvas.clientWidth,h:this.canvas.clientHeight,
        fov:radians(clamp((portrait?93:74)*zoom,41,105))}:null;
      r.begin(eye,forward,UP,this.crt,this.time,true,viewport);
      const fortress=this.key==='B17G';
      const marking=this.hangarMarking()?.[0];
      const paint=bomberPaint(this.key,marking);
      const filter=fortress?(inside?name=>name!=='Exterior_cockpit' && keepExternalPart(name):keepExternalPart):undefined;
      const livery=this.hangarLivery();
      r.queueModel(asset,AIRCRAFT_ROOT,this.time*5.35,{paint,filter,canopyOpen:inspect,livery});
      if (asset.flightDeck) {
        r.queueModel(asset.flightDeck,AIRCRAFT_ROOT,null,{filter:inside?name=>name!=='Bomber_propeller':flightDeckEquipment});
      }
      if (fortress) this.cabin.drawExternalTurrets(identity(),paint,livery);
      this.bomberMarkings.draw(this.key,marking,AIRCRAFT_ROOT);
      r.draw(inspect);
      this.ctx.clearRect(0,0,this.hud.width,this.hud.height);
      return;
    }
    if (this.mission.stageReport) {
      this.renderBombRun();
      return;
    }
    const m=this.mission, origin=m.player.pos;
    const lighting=solarLighting(m.missionHour);
    const flex=m.shake*Math.sin(m.time*91);
    const root=attitude(m.player.yaw,m.player.pitch+flex*.005,m.player.roll+flex*.011,[0,0,0]);
    const width=this.hud.clientWidth, height=this.hud.clientHeight;
    const touch=this.state==='play' && matchMedia('(pointer: coarse)').matches;
    const panels=this.state==='tutorial'?[{side:m.side,x:4,y:51,w:width-8,h:Math.max(1,height-55)}]:
      stationLayout(width,height,touch,m.side);
    const contacts=[[m.wingmen,2],[m.escorts,0],[m.enemies,1]].flatMap(([planes,mark])=>
      planes.filter(plane=>plane.hp>0).map(plane=>({plane,mark,position:V.sub(plane.pos,origin)})));
    for (const panel of panels) {
      panel.camera=this.camera(root,panel.side);
      if (this.live()) panel.fov=this.stationFieldOfView(panel.side,root,panel.camera,contacts,dt);
    }
    const first=panels[0], camera=first.camera;
    const matrices=[r.begin(camera.eye,camera.forward,camera.up,this.crt,this.time,false,first,false,V.add(origin,camera.eye),lighting)];
    for (const {plane:a,mark,position} of contacts) {
      r.contactMark=mark===2?2:0;
      const airframe=modelMatrix(a,position);
      const matrix=multiply(airframe,AIRCRAFT_ROOT);
      const asset=r.model(a.key);
      const paint=bomberPaint(a.key,a.callsign?.[0]);
      const livery=a.livery ?? a.key;
      r.queueModel(asset,matrix,this.time*5.35,
        {paint,livery,filter:a.key==='B17G'?keepExternalPart:
          asset.cockpit && V.length(position)>45?name=>name!=='Cockpit':undefined});
      if (asset.flightDeck && V.length(position)<45) {
        r.queueModel(asset.flightDeck,matrix,null,{filter:flightDeckEquipment});
      }
      if (a.key==='B17G') this.cabin.drawExternalTurrets(airframe,paint,livery);
      if (a.callsign && V.length(position)<420) this.bomberMarkings.draw(a.key,a.callsign[0],matrix);
    }
    r.contactMark=0;
    this.cabin.draw(root,m.guns,this.time*5.35);
    this.drawTracers(origin);
    for (const e of m.effects) {
      const radius=(e.large?7:1.3)*e.age;
      for (let i=0;i<(e.large?13:5);i++) {
        const d=direction(i*2.399,e.large?Math.sin(i*4)*1.32:Math.sin(i*4)*.8);
        const p=V.add(V.sub(e.pos,origin),V.scale(d,radius*(1+i*.15)));
        const size=(e.large?.95:.11)*Math.max(.06,1-e.age/(e.large?1.15:.3));
        r.queue(this.spark,trs({translation:p,scale:[size,size,size*1.8]}));
      }
    }
    r.draw();
    for (const panel of panels.slice(1)) {
      const view=panel.camera;
      matrices.push(r.begin(view.eye,view.forward,view.up,this.crt,this.time,false,panel,true,V.add(origin,view.eye),lighting));
      r.draw();
    }
    for (const [i,panel] of panels.entries()) {
      panel.contact=this.stationContact(panel,matrices[i],root,contacts);
      if (panel.side===m.side) panel.threats=this.visibleThreats(panel,matrices[i],root,contacts);
    }
    this.drawHud(panels,matrices,touch);
  }

  drawTracers(origin) {
    const m=this.mission, r=this.renderer;
    for (const b of [...m.bullets,...m.tracerRemnants]) {
      if (b.team!=='player' && !b.tracer) continue;
      const extent=b.launch?V.length(V.sub(b.pos,b.launch)):Infinity;
      const length=Math.min(extent,b.team==='player'?6:24);
      if (length<.08) continue;
      const d=V.unit(b.vel), right=V.unit(V.cross(Math.abs(d[1])>.96?[1,0,0]:UP,d));
      const up=V.cross(d,right), pos=V.sub(b.pos,origin);
      const range=V.length(pos), fade=b.ended===undefined?1:Math.max(.12,1-(m.time-b.ended)/TRACER_AFTERGLOW);
      const width=clamp(range*(b.team==='player'?.0027:.0038),.030,2)*fade;
      const matrix=(x,y)=>axes(V.scale(right,width*x),V.scale(up,width*y),V.scale(d,length),pos);
      const tracer=this.tracers[b.team];
      r.queue(tracer.core,matrix(1,1));
      if (tracer.halo) r.queue(tracer.halo,matrix(3.1,3.1));
    }
  }

  drawHud(panels,matrices,touch) {
    const c=this.hud, ctx=this.ctx, dpr=devicePixelRatio||1;
    const w=c.clientWidth, h=c.clientHeight;
    if (c.width!==Math.round(w*dpr) || c.height!==Math.round(h*dpr)) { c.width=Math.round(w*dpr); c.height=Math.round(h*dpr); }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    if (this.state==='over') return;
    const m=this.mission, l=this.labels, demo=this.state==='demo', tutorial=this.state==='tutorial';
    const footer=Math.max(...panels.map(panel=>panel.y+panel.h))+3;
    ctx.fillStyle='#091612';
    ctx.fillRect(0,0,w,48);
    ctx.fillRect(0,footer,w,h-footer);
    ctx.fillStyle='#b4e3c5';
    ctx.font='bold 12px monospace';
    const infoWidth=Math.max(10,w-$('interface-controls').offsetWidth-34);
    ctx.fillText(tutorial?l.tutorial:`${demo?l.demo+'  ·  ':''}${l.wave} ${m.wave}  ·  ${l.score} ${m.score}  ·  ${l.hull} ${Math.round(m.integrity*10)/10}%`,
      10,20,infoWidth);
    ctx.font='10px monospace';
    const status=m.cross?`${l.transfer} ${l.stations[m.cross.to]}`:
      m.evasion.order ? (m.evasion.order.frontal?l.dive:l.turn) :
        `${l.kills} ${m.kills}+${m.escortKills}  ·  ${l.wing} ${m.bombers.length-1}/${m.wingmen.length}  ·  ${l.escortShort} ${m.escorts.filter(plane=>plane.hp>0).length}/${m.escorts.length}`;
    ctx.fillText(tutorial?l.tutorialSkip:`${missionClock(m.missionHour)}  ·  ${status}`,10,37,infoWidth);
    for (const [i,panel] of panels.entries()) this.drawPanel(panel,matrices[i],i,panel.side===m.side);
    if (m.rhythm) {
      m.rhythm.shotSide=null;
      m.rhythm.shotMarker=null;
    }
    if (tutorial) return;

    const room=h-footer-(touch?58:0);
    const radioActive=m.call && m.time<m.radioUntil;
    const radioSpace=radioActive?20:0;
    const instrumentRoom=room-radioSpace-6;
    const scale=Math.min(1,instrumentRoom/170,w/790);
    if (scale>.12) {
      const top=footer+3;
      drawRadar(ctx,m,6,top,scale,l);
      const dialX=13+254*scale, diagramX=w-4-160*scale;
      const columns=w<620?2:4;
      const space=diagramX-dialX-12;
      const modelWidth=Math.min(148,Math.max(54,space*.39));
      const dialWidth=Math.min(386,space-modelWidth,(instrumentRoom-8)*columns*columns/4);
      if (dialWidth>30) drawFlightInstruments(ctx,m,dialX,top,dialWidth,l,columns);
      const modelHeight=Math.min(instrumentRoom,modelWidth*.88);
      if (modelHeight>=32 && dialWidth>30) {
        drawAttitudeModel(ctx,this.damageViews,m.player,dialX+dialWidth+6,top,modelWidth,modelHeight,l.attitude,m.enemyImpacts,m.time);
      }
      ctx.save();
      ctx.translate(diagramX,top);
      ctx.scale(scale,scale);
      drawStationDiagram(ctx,this.damageViews,demo?null:m.side,590,0,195,l,1,0,m.enemyImpacts,m.time);
      ctx.restore();
    }
    if (radioActive) {
      ctx.fillStyle='#ffd097';
      ctx.textAlign='center';
      ctx.font='bold 11px monospace';
      const caption=this.language==='en'?m.call.en:m.call.pt;
      const bonus=m.call.bonus?`  ·  +${m.call.bonus}`:'';
      ctx.fillText(caption+bonus,w/2,h-(touch?58:0)-5,w-18);
      ctx.textAlign='left';
    }
  }

  drawAimTriangles(cx,cy,radius,urgency,color,size=1) {
    const ctx=this.ctx;
    ctx.fillStyle=color;
    for (const angle of THREAT_TRIANGLE_ANGLES) {
      ctx.save();
      ctx.translate(cx,cy);
      ctx.rotate(Math.PI*lerp(angle,Math.sign(angle)*.5,urgency));
      ctx.beginPath();
      ctx.moveTo(radius-5*size,0);
      ctx.lineTo(radius+12*size,-8*size);
      ctx.lineTo(radius+12*size,8*size);
      ctx.closePath();
      ctx.lineWidth=3*size;
      ctx.strokeStyle='#081019';
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
  }

  drawPanel({side,x,y,w,h,camera,contact,threats=[],fov=FOV},matrix,index,selected) {
    const ctx=this.ctx, m=this.mission, l=this.labels, gun=m.guns[side];
    const disabled=turretDisabled(gun);
    const p=project(matrix,camera.reticle);
    const look=V.sub(camera.reticle,camera.eye), right=V.unit(V.cross(camera.up,camera.forward));
    const ndcX=p?p[0]:Math.sign(V.dot(look,right))*2;
    const ndcY=p?p[1]:Math.sign(V.dot(look,camera.up))*.48;
    const focal=h*.5/Math.tan(fov/2), waist=isWaistPost(side), sperry=isSperryPost(side);
    const px=clamp(w*(.5+ndcX/2),6,w-6), py=clamp(h*(.5-ndcY/2),22,Math.max(22,h-17));
    const player=selected && this.state==='play';
    const warning=player && m.warning;
    const rhythm=selected && m.rhythm;
    ctx.save();
    ctx.translate(x,y);
    ctx.beginPath();
    ctx.rect(0,0,w,h);
    ctx.clip();
    ctx.globalAlpha=disabled?0:1;
    ctx.strokeStyle=ctx.fillStyle=warning?'#ffa451':'#b9ffd1';
    ctx.lineWidth=1;
    const rings=rhythm?[]:waist?[1,2,3]:side===CHIN_POST?[1,2]:sperry?[]:[1];
    for (const ring of rings) {
      const radius=focal*Math.tan(ring*RING_RAD);
      ctx.setLineDash(waist && ring>1?[2,2]:[]);
      ctx.beginPath();
      ctx.arc(px,py,radius,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (waist || side===0) ctx.fillRect(px-1,py-1,2,2);
    if (sperry) {
      const half=focal*5/(gun.rangeYards*.9144), height=focal*.031, width=focal*.072;
      ctx.beginPath();
      ctx.moveTo(px-width,py); ctx.lineTo(px+width,py);
      for (const x of [px-half,px+half]) {
        ctx.moveTo(x,py-height); ctx.lineTo(x,py+height);
      }
      ctx.stroke();
      if (w>210) {
        ctx.font='9px monospace';
        ctx.fillText(`${side===BALL_POST?'K-4':'K-3'} · ${gun.rangeYards} yd`,px+width+5,py+3);
      }
    } else if (waist && !rhythm && w>210) {
      ctx.font='9px monospace';
      ctx.fillText('RADS',px+focal*Math.tan(3*RING_RAD)+5,py+3);
    }
    let markedThreat;
    if (rhythm && !disabled && !m.cross) {
      const shot=rhythm.shotSide===side;
      const cue=!shot && !rhythm.bursting && rhythm.cue;
      const marker=shot?rhythm.shotMarker:rhythm.marker;
      const onPanel=point=>{
        const p=point && project(matrix,V.sub(point,m.player.pos));
        return p && [w*(.5+p[0]/2),h*(.5-p[1]/2)];
      };
      const center=marker?onPanel(marker.aim):[px,py];
      const [cx,cy]=center || [px,py];
      const radius=clamp(Math.min(w,h)*.085,20,44);
      const outer=radius*(shot?1:rhythm.radius);
      const hue=cue?355:lerp(140,0,rhythm.progress);
      const urgency=smooth(clamp(1-(rhythm.threat?.eta ?? Infinity)/THREAT_LOOKAHEAD,0,1));
      if (center && (shot || (marker && (!rhythm.bursting || urgency>0)))) {
        const contact=onPanel(marker?.contact);
        if (contact && Math.hypot(contact[0]-cx,contact[1]-cy)>10) {
          ctx.lineWidth=1.5;
          ctx.strokeStyle='#affaffb8';
          ctx.beginPath();
          ctx.moveTo(cx,cy);
          ctx.lineTo(...contact);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(...contact,3.5,0,2*Math.PI);
          ctx.stroke();
        }
        const color=shot?'#eeffff':`hsl(${hue} 100% 61%)`;
        if (shot || !rhythm.bursting) {
          ctx.beginPath();
          ctx.arc(cx,cy,outer,0,2*Math.PI);
          ctx.lineWidth=shot?10:7;
          ctx.strokeStyle='#070e18e6';
          ctx.stroke();
          ctx.shadowColor=color;
          ctx.shadowBlur=shot?26:cue?20:13;
          ctx.lineWidth=shot?5:3.5;
          ctx.strokeStyle=color;
          ctx.stroke();
          ctx.shadowBlur=0;
          ctx.lineWidth=1;
          ctx.strokeStyle=shot?'#ffffff':`hsl(${hue} 100% 90%)`;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx,cy,radius,0,2*Math.PI);
          ctx.stroke();
        }
        const arrowRadius=!shot && rhythm.bursting?radius*1.3:outer;
        this.drawAimTriangles(cx,cy,arrowRadius,urgency,urgency>0 && !shot?`hsl(${lerp(50,4,urgency)} 100% 65%)`:color);
        if (urgency>0 && cx>=0 && cx<=w && cy>21 && cy<h-16) markedThreat=marker?.id;
        ctx.fillStyle='#ffffff';
        ctx.beginPath();
        ctx.arc(cx,cy,shot?3:2,0,2*Math.PI);
        ctx.fill();
      }
      const prompt=shot?l.rhythmShot:rhythm.bursting?l.rhythmBurst:m.time<rhythm.earlyUntil?
        `${l.rhythmEarly} · ${(rhythm.earlyUntil-m.time).toFixed(1)} s`:
        rhythm.cooling?l.rhythmCooling:rhythm.queued?l.rhythmQueued:cue?l.rhythmFire:
        rhythm.target===null?l.rhythmSearch:Number.isFinite(rhythm.remaining)?`${rhythm.remaining.toFixed(1)} s`:l.rhythmTracking;
      ctx.font='bold 15px monospace';
      ctx.textAlign='center';
      ctx.fillStyle=shot?'#eeffff':cue?'#ff788f':'#fff1cc';
      ctx.strokeStyle='#071019';
      ctx.lineWidth=3;
      const labelX=clamp(cx,58,Math.max(58,w-58));
      const labelY=clamp(cy+(marker?outer:radius)+17,49,Math.max(49,h-35));
      ctx.strokeText(prompt,labelX,labelY,w-12);
      ctx.fillText(prompt,labelX,labelY,w-12);
    }
    if (selected && !disabled && !m.cross) for (const threat of threats) {
      if (threat.id===markedThreat) continue;
      const urgency=smooth(clamp(1-threat.eta/THREAT_LOOKAHEAD,0,1));
      this.drawAimTriangles(threat.x,threat.y,lerp(28,11,urgency),urgency,
        `hsl(${lerp(50,4,urgency)} 100% 65%)`,.65);
    }
    ctx.globalAlpha=1;
    if (disabled) {
      ctx.fillStyle='rgba(39,9,8,.60)';
      ctx.fillRect(0,0,w,h);
      ctx.strokeStyle='rgba(255,160,142,.58)';
      ctx.lineWidth=1;
      const cracks=[
        [[.25,.60],[.37,.49],[.51,.51],[.57,.41],[.75,.31],[.84,.18]],
        [[.51,.51],[.42,.65],[.46,.75],[.27,.86]],
        [[.57,.41],[.55,.28],[.65,.16]],
        [[.51,.51],[.67,.57],[.73,.73],[.88,.81]],
        [[.37,.49],[.30,.40],[.17,.38]]
      ];
      ctx.beginPath();
      for (const [[startX,startY],...points] of cracks) {
        ctx.moveTo(startX*w,startY*h);
        for (const [endX,endY] of points) ctx.lineTo(endX*w,endY*h);
      }
      ctx.stroke();
    }
    if (camera.fade>0) {
      ctx.fillStyle=`rgba(0,0,0,${camera.fade})`;
      ctx.fillRect(0,0,w,h);
    }
    ctx.fillStyle='rgba(5,15,11,.88)';
    ctx.fillRect(0,0,w,21);
    ctx.fillRect(0,h-16,w,16);
    ctx.textBaseline='alphabetic';
    ctx.font='bold 10px monospace';
    ctx.fillStyle=selected?'#b9ffd1':'#d4ded8';
    const zoom=this.stationZoom[side].level, operator=player?l.playerControl:l.aiControl;
    const status=disabled?l.turretDisabled:zoom>1.1?`${zoom.toFixed(1)}× · ${operator}`:operator;
    ctx.textAlign='left';
    const shortcut=this.padIndex==null?index+1:CONTROLLER_STATION_LABELS[index];
    ctx.fillText(`${shortcut} ${l.stations[side]}`,6,14,Math.max(8,w-18-ctx.measureText(status).width));
    ctx.textAlign='right';
    if (disabled) ctx.fillStyle='#ffc0aa';
    ctx.fillText(status,w-6,14,w-12);
    ctx.fillStyle=gun.jam || gun.overheated?'#ffad65':'#a6d6b6';
    ctx.fillText(gun.jam?l.jam:gun.overheated?l.hot:`${l.heat} ${Math.round(gun.heat*100)}%`,w-6,h-4,w*.5);
    ctx.textAlign='left';
    ctx.fillText(`.50  ${gun.ammo}`,6,h-4);
    if (player && m.hitCall && m.time<m.hitCall.until) {
      ctx.textAlign='center';
      ctx.fillStyle='#e1ffee';
      ctx.fillText(l[m.hitCall.label],w/2,h-4,w*.55);
      ctx.textAlign='left';
    }
    if (!disabled && camera.fade===0 && w>=76 && h>=72) {
      ctx.font='10px monospace';
      const affiliation=contact?.hostile?l.visualHostile:l.visualFriendly;
      const detail=contact?`${contact.name}  ${contact.altitude} ~${contact.range} m`:l.visualScan;
      const full=contact?`${affiliation} · ${detail}`:detail;
      const label=ctx.measureText(full).width<=w-16?full:detail;
      ctx.fillStyle='rgba(5,15,11,.87)';
      ctx.fillRect(4,23,Math.min(w-8,ctx.measureText(label).width+8),15);
      ctx.fillStyle=contact?(contact.hostile?'#ffc183':'#9ce3ff'):'#adbdaf';
      ctx.fillText(label,8,34,w-16);
    }
    if (!disabled && warning && w>110) {
      ctx.fillStyle='#ffa451';
      ctx.textAlign='center';
      ctx.fillText(this.language==='pt-BR'?PORTUGUESE_WARNINGS[warning]:warning,w/2,h-23,w-10);
    }
    ctx.strokeStyle=disabled?'#c65b50':selected?'#8cffa8':'#476457';
    ctx.lineWidth=selected?2:1;
    ctx.strokeRect(1,1,w-2,h-2);
    if (selected && this.state!=='play' && m.rhythm) {
      const rhythm=m.rhythm;
      const lesson=m.lesson || (m.time-m.lastKillAt<1.2?'lessonKill':m.time<rhythm.earlyUntil?'lessonEarly':rhythm.bursting?'lessonFire':
        rhythm.cooling?'lessonRecover':rhythm.cue?'lessonCue':
          Number.isFinite(rhythm.remaining)?'lessonTrack':rhythm.marker?'lessonApproach':'lessonScan');
      this.drawLesson(w,h,l[lesson]);
    }
    ctx.restore();
  }

  drawLesson(w,h,[title,explanation]) {
    const ctx=this.ctx, size=clamp(w*.042,17,25), lineHeight=size+4, maxWidth=w-44;
    const lines=[];
    ctx.font=`600 ${size}px system-ui`;
    for (const word of explanation.split(' ')) {
      const last=lines.at(-1);
      if (last && ctx.measureText(last+' '+word).width<=maxWidth) lines[lines.length-1]+=' '+word;
      else lines.push(word);
    }
    const boxHeight=(lines.length+1)*lineHeight+14, top=Math.max(40,h-boxHeight-26);
    ctx.fillStyle='rgba(4,13,19,.94)';
    ctx.fillRect(8,top,w-16,boxHeight);
    ctx.textAlign='center';
    ctx.fillStyle='#aaffce';
    ctx.font=`bold ${size}px system-ui`;
    ctx.fillText(title,w/2,top+size+5,maxWidth);
    ctx.fillStyle='#f5fbff';
    ctx.font=`600 ${size}px system-ui`;
    for (const [index,line] of lines.entries()) ctx.fillText(line,w/2,top+size+5+(index+1)*lineHeight,maxWidth);
  }

}

try {
  const game=new Game();
  if (URL_OPTIONS.has('verify')) window.positionFiring=game;
  const loop=now=>{game.frame(now); requestAnimationFrame(loop);};
  requestAnimationFrame(loop);
} catch (error) {
  $('render-error').hidden=false;
  $('render-error').textContent=error.message;
  console.error(error);
}
