const URL_OPTIONS = new URLSearchParams(location.search);
const RING_RAD = .035; // Small-angle approximation to the period 35-mil reference.
const smooth = t => t*t*(3-2*t);
const keepExternalPart = name => name!=='Exterior_fuselage' && name!=='Exterior_fin' && name!=='Exterior_chin_fairing' &&
  name!=='Exterior_tail_glass' && !/^ExteriorGun_(Chin|Tail)_/.test(name) &&
  !/^ExteriorGun_Waist_(port|starboard)_ammo_box$/.test(name) &&
  !exteriorSperryPart(name);

class Game {
  constructor() {
    this.canvas=$('glCanvas');
    this.hud=$('hudCanvas');
    this.ctx=this.hud.getContext('2d');
    this.sound=new SoundEngine();
    this.renderer=new V7Renderer(this.canvas);
    this.cabin=new WaistCabin(this.renderer);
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
    this.state='hangar';
    this.key='FW190';
    this.orbit=[-.72,.29,1];
    this.crt=false;
    this.keys=new Set();
    this.padButtons=[];
    this.padFire=false;
    this.mouseFire=false;
    this.touchFire=false;
    this.drag=null;
    this.idle=0;
    this.accumulator=0;
    this.time=0;
    this.voice=true;
    this.language='pt-BR';
    try {
      const saved=localStorage.getItem('b17-gunner-language');
      if (saved==='en') this.language=saved;
    } catch { /* The standalone file can run without storage. */ }
    this.setup();
    this.applyLanguage();
  }

  setup() {
    for (const spec of Object.values(AIRCRAFT_SPECS)) {
      const button=document.createElement('button');
      button.className='tab-btn';
      button.dataset.aircraft=spec.key;
      button.textContent=spec.key==='SPITFIRE'?'SPITFIRE IX':spec.key;
      button.addEventListener('click',()=>this.select(spec.key));
      $('hangar-tabs').append(button);
    }
    $('btn-start').onclick=()=>this.start(false,true);
    $('btn-demo').onclick=()=>this.start(true,true);
    $('btn-go-retry').onclick=()=>this.start(false,true);
    $('btn-go-hangar').onclick=()=>this.hangar();
    $('language-control').onclick=()=>{
      this.language=this.language==='en'?'pt-BR':'en';
      try {
        localStorage.setItem('b17-gunner-language',this.language);
      } catch { /* Keep the language selected for this session. */ }
      this.applyLanguage();
    };
    $('btn-toggle-camo').onclick=()=>{
      this.crt=!this.crt;
      $('game-wrap').classList.toggle('crt',this.crt);
      this.updateInterfaceToggles();
      $('btn-toggle-camo').setAttribute('aria-pressed',this.crt);
    };
    $('voice-control').onclick=()=>{
      this.sound.init();
      this.voice=!this.voice;
      this.sound.setVoice(this.voice);
      $('voice-control').setAttribute('aria-pressed',this.voice);
      this.updateInterfaceToggles();
    };

    const activity=()=>{this.idle=0;};
    for (const event of ['pointerdown','pointermove','wheel','keydown']) window.addEventListener(event,activity,{passive:true});
    document.addEventListener('visibilitychange',()=>{
      this.last=null;
      this.accumulator=0;
      this.release();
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
      if (document.pointerLockElement!==this.canvas) this.mouseFire=false;
    });

    window.addEventListener('keydown',e=>{
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey &&
          ((e.code==='KeyA' && (this.state==='hangar' || this.state==='over')) ||
          (e.code==='KeyM' && this.state==='hangar'))) {
        e.preventDefault();
        this.start(true,true);
        return;
      }
      if (e.code==='KeyH' && !e.repeat && this.state!=='hangar') this.hangar();
      if (!this.live()) return;
      if (e.code==='KeyQ' && !e.repeat) this.mission.beginCross(this.firingInput());
      if (e.code==='BracketLeft' || e.code==='BracketRight') {
        if (this.changeSightRange(e.code==='BracketLeft'?-50:50)) e.preventDefault();
      }
      if (e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.sound.init();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));

    this.canvas.addEventListener('pointerdown',e=>{
      this.sound.init();
      if (e.button!==0) return;
      if (this.state==='hangar' || (this.state==='play' && e.pointerType==='touch')) {
        this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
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
          this.orbit[0]-=dx*.009;
          this.orbit[1]=clamp(this.orbit[1]+dy*.008,-1.25,1.25);
        } else this.bumpAim(dx*.005,-dy*.005);
        return;
      }
      if (this.state!=='play' || this.mission.cross || e.pointerType==='touch') return;
      if (document.pointerLockElement===this.canvas) {
        this.bumpAim(e.movementX*.0027,-e.movementY*.0025);
      } else if (e.target===this.canvas && !this.awaitMouseCenter) {
        const side=this.mission.side;
        const chin=side===CHIN_POST, sperry=isSperryPost(side);
        const y=1-e.clientY/innerHeight*2;
        this.mission.command=[(e.clientX/innerWidth*2-1)*radians(sperry?180:chin?89:61),
          sperry?lerp(...POST_LIMITS[side][1],clamp((y+1)/2,0,1)):y*radians(chin?(y<0?49:29):30)];
        if (!chin && !sperry && Math.abs(this.mission.command[0])>=CROSS_LIMIT) this.awaitMouseCenter=true;
      } else if (e.clientX/innerWidth>.12 && e.clientX/innerWidth<.88) this.awaitMouseCenter=false;
    });
    for (const event of ['pointerup','pointercancel']) window.addEventListener(event,e=>{
      if (this.drag && this.drag.id===e.pointerId) this.drag=null;
      if (e.pointerType!=='touch') this.mouseFire=false;
    });
    this.canvas.addEventListener('wheel',e=>{
      if (this.state==='hangar') {
        e.preventDefault();
        this.orbit[2]=clamp(this.orbit[2]*Math.exp(e.deltaY*.001),.57,2.3);
      } else if (this.changeSightRange(Math.sign(e.deltaY)*50)) e.preventDefault();
    },{passive:false});
    $('touch-switch').onclick=()=>{if(this.live())this.mission.beginCross(this.firingInput());};
    const fire=$('touch-fire');
    fire.addEventListener('pointerdown',e=>{
      e.preventDefault();
      this.sound.init();
      fire.setPointerCapture(e.pointerId);
      this.touchFire=true;
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) fire.addEventListener(event,()=>{this.touchFire=false;});
  }

  get labels() { return UI[this.language]; }

  updateInterfaceToggles() {
    const {voice,on,off}=this.labels;
    $('voice-control').textContent=`${voice}: ${this.voice?on:off}`;
    $('voice-control').title=this.labels.voiceTitle;
    $('btn-toggle-camo').textContent=`CRT: ${this.crt?on:off}`;
  }

  applyLanguage() {
    document.documentElement.lang=this.language;
    for (const item of document.querySelectorAll('[data-ui]')) item.textContent=this.labels[item.dataset.ui];
    const english=this.language==='en', toggle=$('language-control');
    toggle.textContent=english?'PT':'EN';
    toggle.lang=english?'pt-BR':'en';
    toggle.setAttribute('aria-label',english?'Ler interface em português':'Read interface in English');
    this.updateInterfaceToggles();
    this.updateAircraftCard();
    if (this.state==='over') this.updateSummary();
  }

  select(key) {
    this.key=key; this.orbit[2]=1;
    this.updateAircraftCard();
  }

  updateAircraftCard() {
    const key=this.key, labels=this.labels;
    const spec=AIRCRAFT_SPECS[key], profile=FLIGHT[key], model=this.renderer.model(key);
    const [role,description,reference]=this.language==='en'?ENGLISH_AIRCRAFT[key]:[spec.role,spec.desc,profile.reference];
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
    this.drag=null;
  }

  lock() {
    if (!this.canvas.requestPointerLock || matchMedia('(pointer: coarse)').matches ||
        document.pointerLockElement===this.canvas) return;
    try { this.canvas.requestPointerLock()?.catch(()=>{}); } catch {}
  }

  live() { return this.state==='play' || this.state==='demo'; }

  start(demo,gesture = false) {
    if (gesture) this.sound.init();
    this.sound.endRadio();
    this.release();
    this.awaitMouseCenter=false;
    this.state=demo?'demo':'play';
    this.mission=new Mission(this.cabin,this.sound,Number(URL_OPTIONS.get('seed') || (Date.now()>>>0)));
    this.accumulator=0;
    $('title-screen').style.display='none';
    $('gameover-screen').style.display='none';
    $('touch-bar').classList.toggle('active',!demo);
    if (!demo && gesture) this.lock();
  }

  hangar() {
    this.state='hangar'; this.idle=0;
    this.release();
    this.sound.endRadio();
    if (document.pointerLockElement) document.exitPointerLock();
    $('title-screen').style.display='flex';
    $('gameover-screen').style.display='none';
    $('touch-bar').classList.remove('active');
  }

  finish() {
    this.state='over';
    this.release();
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
      `${l.penalties} −${m.lossPoints}`,
      `${l.score} ${m.score}`
    ].join('\n');
  }

  bumpAim(x,y) {
    const m=this.mission;
    if (m.cross) return;
    const chin=m.side===CHIN_POST, sperry=isSperryPost(m.side), traverse=chin?radians(89):CROSS_LIMIT;
    const pitch=sperry?POST_LIMITS[m.side][1]:[radians(chin?-49:-35),radians(chin?29:35)];
    const yaw=m.command[0]+x;
    m.command=[sperry?wrapAngle(yaw):clamp(yaw,-traverse,traverse),clamp(m.command[1]+y,...pitch)];
  }

  changeSightRange(delta) {
    const m=this.mission;
    if (this.state!=='play' || m.cross || !isSperryPost(m.side)) return false;
    const gun=m.guns[m.side];
    gun.rangeYards=clamp(gun.rangeYards+delta,200,800);
    return true;
  }

  pollGamepad(dt) {
    const pads=Array.from(navigator.getGamepads?.() || []);
    const pad=pads[this.padIndex] || pads.find(p=>p?.connected);
    if (!pad?.connected) {
      this.padIndex=null; this.padFire=false; this.padButtons=[];
      return;
    }
    const same=this.padIndex===pad.index;
    this.padIndex=pad.index;
    const buttons=Array.from(pad.buttons,b=>b.pressed || b.value>.28);
    const analog=value=>Math.sign(value)*Math.max(0,Math.abs(value)-.17)/.83;
    const x=analog(pad.axes[0]||0), y=analog(pad.axes[1]||0);
    const interacted=buttons.some(Boolean)||x||y;
    if (interacted) this.idle=0;
    if (this.state==='play') this.bumpAim(x*dt*1.61,-y*dt*1.52);
    const pressed=buttons.slice(0,4).some((on,i)=>on && (!same || !this.padButtons[i]));
    this.padButtons=buttons;
    this.padFire=Boolean(buttons[6]||buttons[7]);
    if (pressed && this.live()) this.mission.beginCross(this.firingInput());
  }

  firingInput() {
    return this.keys.has('Space') || this.mouseFire || this.touchFire || this.padFire;
  }

  frame(now) {
    const dt=this.last==null?0:Math.max(0,(now-this.last)/1000);
    this.last=now;
    if (document.visibilityState!=='visible') return;
    this.time+=Math.min(dt,.25);
    this.pollGamepad(Math.min(dt,.13));
    if (this.state==='hangar') {
      this.idle+=dt;
      if (this.idle>=20) this.start(true);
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
        this.mission.tick(STEP,this.firingInput(),this.state==='demo');
        this.accumulator-=STEP;
        if (!this.mission.integrity) this.finish();
      }
    }
    this.render();
  }

  camera(root) {
    const m=this.mission, cabin=this.cabin;
    const viewpoint=(side,command) => {
      const g=m.guns[side], sight=cabin.sightLine(side,g.yaw,g.pitch);
      const yaw=Math.atan2(sight.forward[0],sight.forward[2]);
      const pitch=Math.asin(sight.forward[1]);
      if (!isWaistPost(side)) return {sight,eye:sight.eye,yaw,pitch,glance:0};
      // Above the pintle stop the gun stays put and the gunner looks along the skin.
      const glance=smooth(clamp((Math.abs(command[0])-GUN_LIMIT)/(CROSS_LIMIT-GUN_LIMIT),0,1));
      const s=cabin.get(side), z=V7_CABIN.waistOrigin-s.base.translation[2];
      const aft=command[0]*side>0;
      const outside=[s.base.translation[0]+side*.56,.255,z+side*.015];
      return {sight,eye:V.mix(sight.eye,outside,glance),glance,
        yaw:yaw+Math.sign(command[0])*glance*radians(aft?72:64),
        pitch:lerp(pitch,clamp(command[1]+(aft?.13:0),-.42,.50),glance)};
    };
    const cross=m.cross;
    const fadeTransfer=cross?.duration===FADE_CROSS_TIME;
    const progress=cross ? clamp((cross.elapsed+1e-8)/cross.duration,0,1) : 0;
    const midpoint=progress>=.5;
    const active=fadeTransfer
      ? viewpoint(midpoint?cross.to:cross.from,midpoint?[0,0]:cross.command)
      : viewpoint(m.side,m.viewCommand);
    const {sight}=active;
    let eye=active.eye, forward=direction(active.yaw,active.pitch);
    if (cross && !fadeTransfer) {
      const t=smooth(progress);
      const from=viewpoint(cross.from,cross.command);
      const to=viewpoint(cross.to,[0,0]);
      const turn=wrapAngle(to.yaw-from.yaw);
      const walkTurn=turn<=0 ? turn : turn-2*Math.PI;
      const pitch=lerp(from.pitch,to.pitch,t)-Math.sin(Math.PI*t)*.18;
      forward=direction(from.yaw+walkTurn*t,pitch);
      const arc=Math.sin(Math.PI*t);
      eye=V.add(V.mix(from.eye,to.eye,t),[0,.10*arc,-.18*arc]);
    }
    const aim=V.add(sight.eye,V.scale(sight.forward,90));
    const flutter=m.shake*((cross && !fadeTransfer)?1:active.glance), tick=m.time;
    const jolt=[Math.sin(tick*78)*flutter*.038,Math.sin(tick*103)*flutter*.028,Math.sin(tick*83)*flutter*.017];
    const offset=V.sub(eye,jolt);
    return {eye:transform(root,offset),forward:transform(root,forward,0),up:transform(root,sight.up??UP,0),
      reticle:transform(root,aim),fade:fadeTransfer?smooth(1-Math.abs(2*progress-1)):0};
  }

  render() {
    const r=this.renderer;
    if (this.state==='hangar') {
      const asset=r.model(this.key), {center,range}=asset.doc.extras.camera;
      const target=transform(AIRCRAFT_ROOT,center);
      const [az,el,zoom]=this.orbit;
      const eye=V.add(target,V.scale(direction(az,el),range*1.03*zoom));
      r.begin(eye,V.unit(V.sub(target,eye)),UP,this.crt,this.time,true);
      r.queueModel(asset,AIRCRAFT_ROOT,this.time*5.35,
        {paint:AIRCRAFT_SPECS[this.key].camoId,filter:this.key==='B17G'?keepExternalPart:undefined});
      if (this.key==='B17G') this.cabin.drawExternalTurrets(identity());
      r.draw();
      this.ctx.clearRect(0,0,this.hud.width,this.hud.height);
      return;
    }
    const m=this.mission, origin=m.player.pos;
    const flex=m.shake*Math.sin(m.time*91);
    const root=attitude(m.player.yaw,m.player.pitch+flex*.005,m.player.roll+flex*.011,[0,0,0]);
    const camera=this.camera(root);
    r.begin(camera.eye,camera.forward,camera.up,this.crt,this.time,false);
    const planes=[...m.wingmen,...m.escorts,...m.enemies];
    for (const a of planes) {
      if (a.hp<=0) continue;
      const airframe=modelMatrix(a,V.sub(a.pos,origin));
      const matrix=multiply(airframe,AIRCRAFT_ROOT);
      r.queueModel(r.model(a.key),matrix,this.time*5.35,
        {paint:AIRCRAFT_SPECS[a.key].camoId,filter:a.key==='B17G'?keepExternalPart:undefined});
      if (a.key==='B17G') this.cabin.drawExternalTurrets(airframe);
    }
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
    this.drawHud(camera);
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
      const width=clamp(range*(b.team==='player'?.0017:.00235),.023,2)*fade;
      const matrix=(x,y)=>axes(V.scale(right,width*x),V.scale(up,width*y),V.scale(d,length),pos);
      const tracer=this.tracers[b.team];
      r.queue(tracer.core,matrix(1,1));
      if (tracer.halo) r.queue(tracer.halo,matrix(3.1,3.1));
    }
  }

  drawHud(camera) {
    const c=this.hud, ctx=this.ctx, dpr=Math.min(devicePixelRatio||1,1.5);
    const w=c.clientWidth, h=c.clientHeight;
    if (c.width!==Math.round(w*dpr) || c.height!==Math.round(h*dpr)) { c.width=Math.round(w*dpr); c.height=Math.round(h*dpr); }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    if (this.state==='over') return;
    if (camera.fade>0) {
      ctx.fillStyle=`rgba(0,0,0,${camera.fade})`;
      ctx.fillRect(0,0,w,h);
    }
    const m=this.mission, l=this.labels;
    ctx.font=`bold ${w<640?11:13}px monospace`;
    ctx.fillStyle='rgba(4,14,8,.82)';
    const headerWidth=Math.max(0,w-$('interface-controls').offsetWidth-38);
    ctx.fillRect(12,12,headerWidth,44);
    ctx.fillStyle='#80ffac';
    ctx.fillText((m.cross?`${l.transfer} ${l.stations[m.cross.to]}`:l.stations[m.side])+
      (this.state==='demo'?` · ${l.demo}`:''),22,29,headerWidth-18);
    ctx.fillText(`${l.wave} ${m.wave} · ${l.kills} ${m.kills}+${m.escortKills} · .50 ${m.ammo}`,22,48,headerWidth-18);
    const instrumentBottom=drawFlightInstruments(ctx,m,w,l);
    const statusY=w<590?instrumentBottom+16:72;
    ctx.fillStyle=m.integrity<36?'#ff8a43':'#c6ffd2';
    ctx.textAlign='right';
    ctx.fillText(`${l.score} ${m.score}`,w-22,statusY);
    ctx.fillText(`${l.hull} ${m.integrity}%`,w-22,statusY+18);
    ctx.fillText(`${l.wing} ${m.wingmen.length-m.wingLosses}/${m.wingmen.length} · ${l.escortShort} ${m.escorts.length-m.escortLosses}/${m.escorts.length}`,
      w-22,statusY+36);

    const compact=w<590, heatX=compact?15:w-192, heatY=compact?statusY+10:statusY+56;
    ctx.font='bold 10px monospace';
    ctx.textAlign='left';
    for (const [i,side] of GUN_POSTS.entries()) {
      const g=m.guns[side], y=heatY+i*18, barWidth=compact?62:80;
      ctx.fillStyle=(g.overheated || g.jam)?'#ff8349':g.heat>=.72?'#ffbc78':'#a7ffd0';
      ctx.fillText(`${l.heat} ${l.postCodes[side]}`,heatX,y);
      const barX=heatX+65;
      ctx.fillRect(barX,y-7,g.heat*barWidth,6);
      ctx.strokeStyle=side===m.side?ctx.fillStyle:'#7d9384';
      ctx.lineWidth=1;
      ctx.strokeRect(barX-.5,y-7.5,barWidth+1,7);
      ctx.fillText(g.jam?l.jam:`${Math.round(g.heat*100)}%`,barX+barWidth+5,y);
    }
    drawStationDiagram(ctx,m.side,w,compact?statusY+46:heatY+GUN_POSTS.length*18+6,h,l);
    const radioActive=m.call && m.time<m.radioUntil;
    const touch=matchMedia('(pointer: coarse)').matches;
    const radioBottom=touch?116:44;
    drawRadar(ctx,m,w,h,l,radioBottom+6);

    if (m.evasion.order) {
      ctx.textAlign='left';
      ctx.fillStyle='#ffbc78';
      ctx.fillText(m.evasion.order.frontal?l.dive:l.turn,18,
        w<590?heatY+GUN_POSTS.length*18+8:instrumentBottom+16);
    }

    const p=project(this.renderer.vp,camera.reticle);
    const look=V.sub(camera.reticle,camera.eye), right=V.unit(V.cross(camera.up,camera.forward));
    const x=p ? p[0] : Math.sign(V.dot(look,right))*2;
    const y=p ? p[1] : Math.sign(V.dot(look,camera.up))*.48;
    const pad=Math.min(w,h)*.13;
    const px=clamp(w*(.5+x/2),pad,w-pad), py=clamp(h*(.5-y/2),pad+46,h-pad-46);
    const focal=h*.5/Math.tan(FOV/2), lock=Boolean(m.warning);
    ctx.strokeStyle=lock?'#ffa451':'#b9ffd1';
    ctx.fillStyle=ctx.strokeStyle;
    ctx.lineWidth=1.15;
    const waist=isWaistPost(m.side), sperry=isSperryPost(m.side);
    const ringsToDraw=waist?[1,2,3]:m.side===CHIN_POST?[1,2]:sperry?[]:[1];
    for (const rings of m.cross?[]:ringsToDraw) {
      const r=focal*Math.tan(rings*RING_RAD);
      ctx.setLineDash(waist && rings>1?[2.5,3]:[]);
      ctx.beginPath(); ctx.arc(px,py,r,0,Math.PI*2); ctx.stroke();
      if (!waist) continue;
      ctx.beginPath();
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4, cos=Math.cos(a), sin=Math.sin(a);
        ctx.moveTo(px+(r-3)*cos,py+(r-3)*sin);
        ctx.lineTo(px+(r+3)*cos,py+(r+3)*sin);
      }
      ctx.stroke();
    }
    if (!m.cross && (waist || m.side===0)) ctx.fillRect(px-1.5,py-1.5,3,3);
    if (!m.cross && sperry) {
      const range=m.guns[m.side].rangeYards, half=focal*5/(range*.9144);
      const height=focal*.031, width=focal*.072;
      ctx.beginPath();
      ctx.moveTo(px-width,py); ctx.lineTo(px+width,py);
      for (const x of [px-half,px+half]) {
        ctx.moveTo(x,py-height); ctx.lineTo(x,py+height);
      }
      ctx.stroke();
      ctx.font='10px monospace';
      ctx.textAlign='left';
      ctx.fillText(`${m.side===BALL_POST?'K-4':'K-3'} · ${range} yd`,px+width+8,py+4);
    }
    ctx.font='10px monospace';
    const radius=focal*Math.tan((ringsToDraw.at(-1)??2)*RING_RAD);
    const labelSide=px+radius+104 < w ? 1 : -1;
    ctx.textAlign=labelSide>0?'left':'right';
    const labelX=px+labelSide*(radius+6);
    if (!m.cross && waist) ctx.fillText('RADS',labelX,py+4);
    if (!m.cross && waist && w>=500) ctx.fillText('1 / 2 / 3',labelX,py+17);
    if (lock) {
      ctx.font='bold 13px monospace';
      ctx.textAlign='center';
      ctx.fillText(this.language==='en'?ENGLISH_WARNINGS[m.warning]:m.warning,
        w/2,clamp(py+radius+26,105,h-148),w-28);
    }
    if (radioActive) {
      const y=h-radioBottom;
      ctx.fillStyle='rgba(5,13,9,.87)';
      ctx.fillRect(12,y,w-24,29);
      ctx.fillStyle='#ffd097'; ctx.textAlign='center'; ctx.font='bold 12px monospace';
      ctx.fillText(this.language==='en'?m.call.en:m.call.pt,w/2,y+19,w-34);
    }
    ctx.textAlign='left';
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
