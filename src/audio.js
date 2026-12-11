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
    this.radioGain = null;
    this.started = false;
    this.voice = true;
    this.musicEnabled = true;
    this.musicTrack = null;
    this.music = new Audio();
    this.music.loop = true;
    this.music.preload = 'none';
    this.music.volume = .20;
    this.closingClick = null;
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
    this.startRadioStaticBed();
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
    clearTimeout(this.closingClick);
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

  radioCall(text, {alarm = null, clips = []} = {}) {
    this.playRadioSquelch();
    clearTimeout(this.closingClick);
    const recorded=this.playRecordedRadio(alarm?[alarm]:clips);
    if (alarm && !this.voice) this.playFrameBlock();
    this.closingClick=setTimeout(()=>this.playRadioSquelch(.12,.10),
      recorded?recorded*1000:Math.min(3100,650+text.length*31));
    return recorded;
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

  startRadioStaticBed() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(4.0, 0.0035);
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 650;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 1.4;

    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = 0.055;

    src.connect(hp);
    hp.connect(bp);
    bp.connect(this.radioGain);
    this.radioGain.connect(this.master);
    src.start();
  }

  playRadioSquelch(boost = 0.16, duration = 0.14) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(duration + 0.05, 0.015);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2100;
    bp.Q.value = 2.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(boost, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + duration + 0.02);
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
