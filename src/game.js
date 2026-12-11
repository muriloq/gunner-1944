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
