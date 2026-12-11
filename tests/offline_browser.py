"""Run with Python Playwright and its Chromium installed."""
from pathlib import Path
import json
from shutil import copyfile
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

FILE = Path(__file__).resolve().parents[1] / 'dist' / 'offline' / 'index.html'

CORE = r"""() => {
  const g=positionFiring, c=g.cabin, r=g.renderer;
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  check(g.language==='en' && document.documentElement.lang==='en' &&
    $('language-control').textContent==='PT' && $('btn-start').textContent.includes('START COMBAT') &&
    $('spec-role').textContent==='LUFTWAFFE INTERCEPTOR','the game opens in English on a fresh profile');
  check(c.shell.material.finish==='skin' && CABIN_FINISHES.skin.cylindrical &&
    c.interior.items.some(i=>i.name==='Radio_floor' && i.finish==='rubber') &&
    c.interior.items.some(i=>i.name==='Engineer_floor' && i.finish==='plywood') &&
    Object.keys(r.finishTextures).every(name=>r.gl.isTexture(r.finishTextures[name])),
    'generated cabin materials use the intended surfaces and uploaded maps');
  const close=(a,b,tol=1e-6)=>Math.abs(a-b)<tol;
  const sounds={alert:0,shot:0,impact:0,lines:[],fighterShots:[],playFrameBlock(){this.alert++},
    playFighterShot(distance,pan){this.fighterShots.push({distance,pan});},
    playBrowningShot(){this.shot++},playExplosion(){this.impact++},radioCall(s){this.lines.push(s)}};
  const setAim=(m,yaw,pitch)=>{
    const a=m.guns[m.side];
    m.command=[radians(yaw),radians(pitch)];
    [a.yaw,a.pitch]=m.command; a.yawRate=a.pitchRate=0;
    return a;
  };

  const models=[];
  for (const el of document.querySelectorAll('.tab-btn')) {
    el.click();
    const asset=r.model(g.key);
    if (g.key==='ME262') {
      const nacelles=asset.items.find(item=>item.name==='Exterior_nacelles');
      check(!asset.rotors.length && nacelles?.mesh.texture &&
        asset.items.some(item=>item.name==='Cockpit' && item.mesh.texture),'jet nacelles and cockpit retain their textures');
    } else if (asset.rotors.length) {
      const blade=asset.items.find(i=>i.name.includes('blade0')).mesh;
      const modelAt=t=>{
        r.begin([0,4,24],V.unit([0,-4,-24]),UP,g.crt,t,true);
        r.queueModel(asset,AIRCRAFT_ROOT,t);
        return [...r.opaque,...r.alpha].find(i=>i.mesh===blade).matrix;
      };
      check(modelAt(0).some((value,i)=>!close(value,modelAt(.18)[i])),'stationary propeller '+g.key);
    }
    g.render();
    check(r.gl.getError()===0,'WebGL failure '+g.key);
    check(r.opaque.some(item=>HANGAR_FINISHES[item.finish]?.cylindrical) &&
      r.opaque.some(item=>HANGAR_FINISHES[item.finish]?.map==='aircraft' && !HANGAR_FINISHES[item.finish].cylindrical),
      'hangar renders cylindrical and planar airframe finishes '+g.key);
    const cockpitButton=$('btn-cockpit-view');
    const fighter=g.key!=='B17G' && g.key!=='B24J';
    check(!cockpitButton.hidden,'cockpit inspection is available for '+g.key);
    if (fighter) {
      const glazing=asset.items.find(item=>item.name==='Sliding_canopy' && item.mesh.material.glass);
      check(glazing?.mesh.indices && asset.items.some(item=>item.name==='Cockpit'),
        'fighter has indexed geometry, separate glazing and cockpit meshes '+g.key);
      if (g.key==='P51D') check(asset.items.some(item=>item.name==='Exterior_STL_wingtips'),'Mustang STL tips');
      const closed=[...r.alpha].find(item=>item.mesh===glazing.mesh).matrix;
      cockpitButton.click();
      g.render();
      const open=[...r.alpha].find(item=>item.mesh===glazing.mesh).matrix;
      check(cockpitButton.getAttribute('aria-pressed')==='true' && open.some((v,i)=>Math.abs(v-closed[i])>.3) &&
        r.gl.getError()===0,'cockpit inspection opens the canopy and renders offline '+g.key);
      if (g.key==='BF109') check(Math.abs(open[0]-closed[0])>.7,'Bf 109 canopy hinges to the side');
      cockpitButton.click();
    } else {
      const desk=asset.flightDeck;
      const panel=desk.items.find(item=>item.name==='Cockpit' && item.mesh.texture && item.mesh.indices);
      const propeller=desk.items.find(item=>item.name==='Bomber_propeller');
      const glass=g.key==='B24J'?asset.items.find(item=>item.name==='Exterior_fuselage' && item.mesh.material.glass):
        desk.items.find(item=>item.name==='Flight_deck_glass');
      check(panel && glass &&
        asset.items.filter(item=>item.mesh===propeller.mesh).length===4,'bomber has a flight deck and four upgraded propellers');
      if (g.key==='B24J') check(!desk.items.some(item=>item.name==='Flight_deck_glass') &&
        r.alpha.some(item=>item.mesh===glass.mesh),'the Liberator uses the exterior glazing in the hangar');
      if (g.key==='B24J') {
        const armed=['nose','dorsal','ball','tail','waist'];
        check(armed.every(station=>asset.items.some(item=>item.name==='Liberator_'+station+'_guns')) &&
          asset.items.some(item=>item.name==='Liberator_insignia'),
          'B-24J hangar asset has five detailed gun stations and painted markings');
        const skin=asset.doc.materials.find(m=>m.name==='painted_airframe' && m.normalTexture);
        check(skin?.pbrMetallicRoughness.baseColorTexture && desk.doc.materials.some(m=>m.normalTexture) &&
          (!r.uvNormals || asset.items.some(item=>item.mesh.material.normalMap && item.mesh.texture)),
          'B-24J airframe and flight-deck materials carry base and normal maps');
        const faces=desk.items.find(item=>item.name==='Liberator_instrument_faces');
        const lenses=desk.items.find(item=>item.name==='Liberator_instrument_glass');
        check(faces?.mesh.texture && faces.mesh.count===20*40*3 && lenses?.mesh.material.glass &&
          lenses.mesh.count===faces.mesh.count && desk.items.some(item=>item.name==='Liberator_autopilot_controls'),
          'B-24J panel has twenty textured gauges with individual glass covers and C-1 controls');
      } else {
        const faces=desk.items.find(item=>item.name==='Fortress_instrument_faces');
        const lenses=desk.items.find(item=>item.name==='Fortress_instrument_glass');
        check(faces?.mesh.texture && faces.mesh.count===32*40*3 && lenses?.mesh.material.glass &&
          lenses.mesh.count===faces.mesh.count && desk.items.some(item=>item.name==='Fortress_feathering_switches') &&
          desk.items.some(item=>item.name==='Fortress_panel_plate' && item.mesh.texture),
          'B-17G panel has thirty-two textured dials, individual glass covers and feathering switches');
      }
      cockpitButton.click();
      g.render();
      check(r.eye.every((v,i)=>close(v,transform(AIRCRAFT_ROOT,asset.cockpit.eye)[i])) &&
        r.opaque.some(item=>item.mesh===panel.mesh) && r.alpha.some(item=>item.mesh===glass.mesh) && r.gl.getError()===0,
        'bomber inspection places the camera and gauges inside the flight deck '+g.key);
      const bulkhead=desk.items.find(item=>item.name==='Flight_deck_aft');
      g.cockpitOrbit=[Math.PI,-.13,1];
      g.render();
      const fuselage=g.key==='B17G'?c.outerFuselage:
        asset.items.find(item=>item.name==='Exterior_fuselage' && !item.mesh.material.glass).mesh;
      check(r.opaque.some(item=>item.mesh===fuselage) && r.opaque.some(item=>item.mesh===bulkhead.mesh),
        'the rear cockpit view retains both the airframe skin and aft compartment '+g.key);
      const pixel=()=>{
        const rgba=new Uint8Array(4);
        r.gl.readPixels(g.canvas.width>>1,g.canvas.height>>1,1,1,r.gl.RGBA,r.gl.UNSIGNED_BYTE,rgba);
        return Array.from(rgba);
      };
      const before=pixel();
      const probe=shape(r,[1,0,1,1],geo=>geo.quad([-2,-2,0],[2,-2,0],[2,2,0],[-2,2,0]));
      const draw=r.draw;
      r.draw=function(...args) {
        this.queue(probe,trs({translation:[0,this.eye[1],this.eye[2]-3]}));
        draw.apply(this,args);
      };
      try {
        g.render();
        check(pixel().every((v,i)=>Math.abs(v-before[i])<=1),'aft walls occlude geometry behind the cockpit '+g.key);
      } finally {
        r.draw=draw;
      }
      cockpitButton.click();
    }
    models.push([g.key,asset.rotors.length]);
  }
  check(Object.entries({FW190:1,BF109:1,ME262:0,FW190D9:1,ME163:0,ME410:2,P47D:1,P38J:2,
    P51D:1,SPITFIRE:1,B17G:4,B24J:4}).every(([key,rotors])=>new Map(models).get(key)===rotors),'rotor counts');
  check(!document.querySelector('input[type=file]'),'importer present');
  check(!$('btn-toggle-camo') && !g.crt,'the hangar has no CRT toggle');
  check(c.sperry.dome.count/3>5000 && (c.sperry.ball.count+c.sperry.ballGlass.count)/3>6000 &&
    c.chinHousing.count/3>8000 && c.cheyenneGlazing.count/3>5000,'dense curved skins on all four turrets');
  check([c.sperry.dome,c.sperry.ballGlass,c.sperry.opticGlass,c.chinGlass,c.tailGlass,c.cheyenneGlazing]
    .every(mesh=>mesh.material.glass>0 && mesh.material.blend) &&
    !c.chinHousing.material.glass && !c.sperry.flash.material.glass,
    'glass is distinct from opaque metal and translucent flash');
  const turretShells=new Map([
    [CHIN_POST,[c.chinHousing,c.chinCovers,c.chinFlange,c.chinPanel]],
    [DORSAL_POST,[c.sperry.dome,c.sperry.domeFrame,c.sperry.dorsalSkirt,c.sperry.dorsalStand,
      c.sperry.dorsalBins,c.dorsalCollar,c.shell,c.liner]],
    [BALL_POST,[c.sperry.ball,c.sperry.ballGlass,c.sperry.ballBezel,c.sperry.ballWindow,c.sperry.ballBearing,
      c.sperry.ballHanger,c.sperry.ballAccess,c.ballCollar,c.shell,c.liner,...c.details]],
    [0,[c.cheyenneGlazing,c.tailFrame,c.tailFairing,c.tailBacking,c.tailShield,c.tailShieldRim,
      c.tailTrays,c.tailFeeds,c.tailFloor,c.shell,c.liner]]
  ]);
  const clearanceGunState=Object.fromEntries(GUN_POSTS.map(side=>[side,{
    yaw:0,pitch:POST_REST_PITCH[side]??0,recoil:0,cases:[]
  }]));
  for (const [side,meshes] of turretShells) {
    const colliders=new Map(meshes.map((mesh,i)=>[mesh,new TriangleCollider([{name:String(i),positions:mesh.positions}])]));
    const [[left,right],[low,high]]=POST_LIMITS[side];
    for (const yaw of [left,0,right]) for (const pitch of [low,(low+high)/2,high]) {
      const recoil=.035;
      Object.assign(clearanceGunState[side],{yaw,pitch,recoil});
      r.begin([0,0,0],[0,0,1],UP,false,0,false);
      c.draw(identity(),clearanceGunState,0);
      const parts=[...r.opaque,...r.alpha].filter(({mesh})=>colliders.has(mesh));
      check(parts.length===meshes.length,'all gun port surfaces are drawn '+side);
      for (const station of c.gunsAt(side)) {
        const gun=c.gun(station,yaw,pitch,recoil);
        for (const [x,y] of [[0,0],[.026,0],[-.026,0],[0,.026],[0,-.026]]) {
          const start=transform(gun.bore,[x,.015+y,-.09]);
          const end=transform(gun.bore,[x,.015+y,-.95]);
          for (const {mesh,matrix} of parts) {
            check(!colliders.get(mesh).hit(inversePoint(matrix,start),inversePoint(matrix,end)),
              'barrel clearance '+[side,yaw,pitch]);
          }
        }
      }
    }
  }
  const tailAirframe=[c.shell,c.liner,c.outerFuselage,c.tailFin,c.tailplanes]
    .map((mesh,i)=>({name:'airframe '+i,positions:mesh.positions,matrix:B17_ROOT}));
  const tailFixed=[c.cheyenneGlazing,c.tailFrame,c.tailFairing,c.tailBacking,c.tailTrays,c.tailFeeds,c.tailFloor];
  const tailExterior=new TriangleCollider(tailAirframe);
  const tailSurroundings=new TriangleCollider([...tailAirframe,...tailFixed.map((mesh,i)=>
    ({name:'Cheyenne housing '+i,positions:mesh.positions}))]);
  const clearTailMesh=(mesh,matrix,collider,label)=>{
    for (let i=0;i<mesh.positions.length;i+=9) {
      const triangle=[0,3,6].map(offset=>transform(matrix,mesh.positions.subarray(i+offset,i+offset+3)));
      for (let edge=0;edge<3;edge++) {
        const hit=collider.hit(triangle[edge],triangle[(edge+1)%3]);
        if (hit) throw Error(label+' intersects '+hit.name);
      }
    }
  };
  for (const [i,mesh] of tailFixed.entries()) clearTailMesh(mesh,identity(),tailExterior,'stationary Cheyenne '+i);
  const tailMoving=new Set([c.tailShield,c.tailShieldRim,c.tailSight,c.tailGlass,c.turretBarrel,
    ...c.interior.items.filter(({name})=>/^Tail_(left|right)_(receiver|grips)$/.test(name)).map(({mesh})=>mesh)]);
  for (const yaw of [-30,-20,-15,-10,0,10,15,20,30]) {
    for (const pitch of [-25,0,20,25]) {
      Object.assign(clearanceGunState[0],{yaw:radians(yaw),pitch:radians(pitch),recoil:.035});
      r.begin([0,0,0],[0,0,1],UP,false,0,false);
      c.draw(identity(),clearanceGunState,0);
      for (const {mesh,matrix} of [...r.opaque,...r.alpha]) {
        if (tailMoving.has(mesh) && matrix[14]<-6) {
          clearTailMesh(mesh,matrix,tailSurroundings,'moving Cheyenne at '+yaw+'/'+pitch);
        }
      }
    }
  }
  // A stationary triangle can intrude even when its vertices and both bores clear the ball.
  const clearanceFromBall=(mesh,matrix)=>{
    const center=SPERRY_PIVOT[BALL_POST];
    let nearest=Infinity;
    for (let i=0;i<mesh.positions.length;i+=9) {
      const [a,b,d]=[0,3,6].map(j=>transform(matrix,mesh.positions.subarray(i+j,i+j+3)));
      const e=V.sub(b,a), f=V.sub(d,a), p=V.sub(center,a);
      const ee=V.dot(e,e), ef=V.dot(e,f), ff=V.dot(f,f), ep=V.dot(e,p), fp=V.dot(f,p);
      const determinant=ee*ff-ef*ef;
      const u=(ff*ep-ef*fp)/determinant, v=(ee*fp-ef*ep)/determinant;
      if (u>=0 && v>=0 && u+v<=1) {
        nearest=Math.min(nearest,V.length(V.sub(p,V.add(V.scale(e,u),V.scale(f,v)))));
      } else {
        for (const [start,end] of [[a,b],[b,d],[d,a]]) {
          const edge=V.sub(end,start), offset=V.sub(center,start);
          const t=clamp(V.dot(edge,offset)/(V.dot(edge,edge)||1),0,1);
          nearest=Math.min(nearest,V.length(V.sub(offset,V.scale(edge,t))));
        }
      }
    }
    return nearest;
  };
  const obsoleteMount=c.interior.items.filter(({name})=>name==='BallTurret_access_ring');
  const ammoBox=c.interior.items.filter(({name})=>name==='Waist_starboard_ammo_box').map(({mesh})=>mesh);
  r.begin([0,0,0],[0,0,1],UP,false,0,false);
  c.draw(identity(),clearanceGunState,0);
  const ballStructure=[c.shell,c.liner,c.ballCollar,c.sperry.ballBearing,c.sperry.ballHanger,
    c.sperry.ballAccess,...c.details,...ammoBox];
  check(r.opaque.every(({mesh})=>!obsoleteMount.some(item=>item.mesh===mesh)),'old ball mount hidden');
  const drawnStructure=r.opaque.filter(({mesh})=>ballStructure.includes(mesh));
  check(drawnStructure.length===ballStructure.length && drawnStructure.every(({mesh,matrix})=>
    clearanceFromBall(mesh,matrix)>=BALL_RADIUS-.0001),'stationary structure clears the ball with only trunnion contact');
  check(clearanceFromBall(c.outerFuselage,B17_ROOT)>=BALL_RADIUS+.06,'outside fuselage has the matching ball opening');
  const skin=new TriangleCollider([{name:'skin',positions:c.shell.positions,matrix:B17_ROOT}]);
  const externalSkin=new TriangleCollider([{name:'skin',positions:c.outerFuselage.positions,matrix:B17_ROOT}]);
  for (const hull of [skin,externalSkin]) {
    check(!hull.hit([0,.8,8.75],[0,1.35,8.75]),'roof opening clears the dorsal assembly');
    check(!hull.hit([0,.75,-7.40],[0,.75,-6.20]),'tail opening clears the Cheyenne window');
  }
  // Test against the actual skin at each vertex's longitudinal station.
  for (const detail of c.details.slice(0,5)) {
    for (let i=0;i<detail.positions.length;i+=3) {
      const point=detail.positions.subarray(i,i+3);
      const hit=skin.hit([0,0,point[2]],point);
      check(!hit || hit.t>=.9999,'waist framing and fittings stay inside the fuselage');
    }
  }
  const shine=(normal,glare)=>{
    const center=[0,0,8], x=V.unit(V.cross(UP,normal)), y=V.cross(normal,x);
    const at=(a,b)=>V.add(center,V.add(V.scale(x,a),V.scale(y,b)));
    const pane=shape(r,[.32,.58,.62,.22],g=>g.quad(at(-2,-2),at(2,-2),at(2,2),at(-2,2)),null,null,glare);
    r.begin([0,0,0],[0,0,1],UP,false,0,false);
    r.queue(pane,identity()); r.draw();
    const pixel=new Uint8Array(4);
    r.gl.readPixels(g.canvas.width>>1,g.canvas.height>>1,1,1,r.gl.RGBA,r.gl.UNSIGNED_BYTE,pixel);
    return pixel[0]+pixel[1]+pixel[2];
  };
  const sunNormal=V.unit(V.add([0,0,-1],DAYLIGHT.direction));
  check(shine(sunNormal,1)>shine(sunNormal,0)+50 && shine(sunNormal,1)>shine([0,0,-1],1)+50,
    'glass produces a stronger reflection only at the specular angle');
  const silhouette=shape(r,[.3,.3,.3,1],geo=>geo.quad([-8,-8,0],[8,-8,0],[8,8,0],[-8,8,0]));
  const contactPixel=(range,mark)=>{
    r.begin([0,0,0],[0,0,1],UP,false,0,false);
    r.contactMark=mark;
    r.queue(silhouette,trs({translation:[0,0,range]}));
    r.draw();
    const pixel=new Uint8Array(4);
    r.gl.readPixels(g.canvas.width>>1,g.canvas.height>>1,1,1,r.gl.RGBA,r.gl.UNSIGNED_BYTE,pixel);
    return pixel;
  };
  for (const range of [50,280,1200]) {
    const hostile=contactPixel(range,1), natural=contactPixel(range,0);
    check(hostile.every((channel,i)=>channel===natural[i]),'enemy airframes keep their materials at '+range+' m');
  }
  const bomberContact=contactPixel(420,2);
  check(bomberContact[2]>240 && bomberContact[0]<65,'distant friendly bombers retain their blue tint');

  const reports=[];
  const contacts=new Mission(c,{...sounds,radioCall(text,options){reports.push({text,...options});}},777);
  const [first,sibling,escortReport]=contacts.radio;
  check([first,sibling].every(call=>call.clips?.length===2 && call.clips.every(key=>RADIO_VOICES[key])) &&
    !escortReport.clips?.length,'enemy contacts use embedded recordings and friendly contacts use captions');
  check(first.clips[0].endsWith('-FW190-2') && first.clips[1].startsWith('contact-'),
    'contact retains type and number');
  contacts.broadcast(first);
  contacts.broadcast(escortReport);
  check(reports.length===1 && reports[0].clips===first.clips && contacts.call===escortReport,
    'only the enemy call reaches the sound engine');

  contacts.radio=[];
  contacts.radioVariants.enemy=0;
  contacts.radioVariants.bearing=0;
  const starboardContact=aircraft('radio-test','FW190',V.add(contacts.player.pos,[500,0,0]),0,130);
  for(let i=0;i<ENEMY_CALLOUTS.length;i++) contacts.contact([starboardContact]);
  check(contacts.radio.map(c=>c.en.split('!')[0]).join('|')===ENEMY_CALLOUTS.map(([prefix])=>prefix).join('|'),
    'enemy vocabulary cycles without skipping or repeating an opening');
  check(contacts.radio[0].en.includes('3 o’clock') && contacts.radio[1].en.includes('90 degrees') &&
    contacts.radio[2].en.includes('Starboard') && contacts.radio[2].pt.includes('boreste'),
    'one starboard contact has equivalent clock, degrees and nautical calls');
  for(let cry=0;cry<ENEMY_CALLOUTS.length;cry++) for(const key of ['FW190','BF109']) for(let count=1;count<=4;count++) {
    check(RADIO_VOICES[`contact-approach-${cry}-${key}-${count}`],'missing size/type call');
  }
  for(let hour=1;hour<=12;hour++) for(let mode=0;mode<3;mode++) for(const height of ['low','level','high']) {
    check(RADIO_VOICES[`${contactBearing(hour,mode)[0]}-${height}`],'missing bearing/altitude call');
  }
  for(const key of ['P51D','SPITFIRE']) for(let i=0;i<2;i++) {
    check(RADIO_VOICES[`friendly-${key}-${i}`],'missing escort call');
  }
  for(let i=0;i<CELEBRATIONS.length;i++) check(RADIO_VOICES[`kill-${i}`],'missing kill call');

  const measured=[];
  for (const s of c.stations) {
    const [min,max,low,high]=s.opening, start=[s.side*.2,.32,0];
    const wallAt=(z,y=.32)=>c.windowCollider.hit([start[0],y,z],[s.side*1.4,y,z]);
    check(!wallAt(min+.002) && !wallAt(max-.002),'opening interior');
    check(wallAt(min-.002) && wallAt(max+.002),'opening edges');
    check(wallAt((min+max)/2,low-.002) && wallAt((min+max)/2,high+.002),'sill/lintel');
    check(close(min,s.side>0?.05:-1.15) && close(max,s.side>0?1.25:.05),'game Z coordinates');
    check(c.blocked(c.gun(s,0,radians(-19.9)))?.name==='frame','physical sill');
    for (const yaw of [-GUN_LIMIT,0,GUN_LIMIT]) {
      check(!c.blocked(c.gun(s,yaw,WAIST_SILL_LIMIT)),'waist gun stops above sill');
    }
    check(!c.blocked(c.gun(s,0,0)),'neutral bore');
    let beltPaths=0;
    const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    for (const yaw of [-20,-15,-10,-5,0,5,10,15,20]) for (const pitch of [-20,-15,-10,-5,0,5,10,15,20]) {
      for (const kick of [0,.035]) {
        const gun=c.gun(s,radians(yaw),radians(pitch),kick);
        const feed=transform(gun.rotation,V.add(s.rig.feed,[0,0,kick]));
        const route=beltRoute(feed,s.rig.supply,65).points.map(p=>transform(s.toGame,p));
        for (const [i,p] of route.entries()) {
          check(p[1]-.095>-.398,'belt crosses floor');
          for (const d of dirs) check(!c.windowCollider.hit(p,V.add(p,V.scale(d,.095))),'belt crosses wall');
          if (i) check(!c.windowCollider.hit(route[i-1],p),'belt route crosses shell');
        }
        beltPaths++;
      }
    }
    measured.push({side:s.side,opening:[min,max],beltPaths});
  }

  const hits=[];
  for(const side of [1,-1]) for(const dt of [1/120,.125]) {
    const lock=new Mission(c,sounds,777);
    lock.side=side;
    const gun=setAim(lock,0,-19.9);
    lock.advanceGun(STEP,false);
    check(close(gun.pitch,WAIST_SILL_LIMIT),'waist mount cannot rotate into the sill');
    const ammo=lock.ammo;
    const alerts=sounds.alert;
    lock.trigger(true);
    for(let i=0;i<40;i++)lock.trigger(true);
    check(sounds.alert===alerts+1 && lock.warning===FRAME_LOCK,'single lock alert');
    check(lock.ammo===ammo && !lock.bullets.length && !gun.belt && !gun.cases.length && !gun.heat,'blocked shot created effects');
    lock.trigger(false);

    const m=new Mission(c,sounds,777);
    m.side=side;
    const running=setAim(m,-side*19.9,3);
    check(!c.blocked(c.gun(c.get(side),running.yaw,running.pitch)),'wing test alignment intersects frame');
    m.trigger(true);
    check(m.ammo===599 && running.belt===1 && running.cases.length===1 && running.flash && running.recoil,
      'accepted shot effects');
    check(!m.guns[-side].belt && m.bullets.length===1,'inactive Browning moved');
    for(let i=0;i<12 && m.bullets.length;i++) m.updateProjectiles(dt);
    check(!m.bullets.length && m.integrity===97 && m.shake>0 && m.lastImpact.name.includes('wing'),'continuous wing impact');
    check(m.enemyImpacts.length===0,'friendly fire is excluded from enemy impact markers');
    const phase=running.belt;
    for(let i=0;i<Math.ceil(CASE_LIFETIME/STEP)+1;i++)m.advanceGun(STEP,false);
    check(running.belt===phase && !running.flash && !running.cases.length && !running.recoil,'idle Browning effects');
    hits.push([side,dt,m.lastImpact.name]);
  }

  g.start(false);
  const brass=g.mission, station=brass.guns[1], otherStation=brass.guns[-1];
  brass.jamRandom=()=>1;
  const deck=()=>{
    g.render();
    check(r.gl.getError()===0,'case animation WebGL frame');
    return r.opaque.filter(item=>item.mesh===c.emptyCase);
  };
  check(!deck().length,'idle gun has no rendered cases');
  const mustang=r.model('P51D');
  check(r.opaque.some(item=>item.contactMark===0 && item.paint===3 &&
    mustang.items.some(node=>node.name==='Exterior_STL_wingtips' && node.mesh===item.mesh)),
    'the Mustang escort uses its own paint in combat');
  for (const [key, team] of [['SPITFIRE',0],['FW190',0],['BF109',0],['B24J',2]]) {
    const model=r.model(key);
    check(r.opaque.some(item=>item.contactMark===team &&
      model.items.some(node=>node.name==='Exterior_fuselage' && node.mesh===item.mesh)),
      'the upgraded airframe is queued in combat '+key);
  }
  brass.trigger(true);
  const shell=station.cases[0], ejectPos=shell.pos, ejectAngle=shell.angle;
  check(beltPhase(station)===0 && deck().length===1,'first shot starts feed travel and renders one case');
  for(let i=0;i<3;i++) brass.advanceGun(STEP,false);
  const midway=beltPhase(station);
  check(midway>0 && midway<1 && beltPhase(otherStation)===0,'animated belt moves only at the firing post');
  check(deck()[0].matrix[12]!==ejectPos[0] && shell.angle!==ejectAngle,'spent case moves and tumbles');
  let falling=false, bounced=false;
  for(let i=0;i<66;i++) {
    brass.advanceGun(STEP,false);
    falling ||= shell.velocity[1]<-1;
    bounced ||= falling && shell.velocity[1]>.05;
  }
  check(beltPhase(station)===1 && bounced && deck().length===1,'belt settles and ejected case bounces');
  const shotSteps=Math.round(.25/STEP);
  for(let round=0;round<9;round++) {
    const fired=station.belt;
    brass.trigger(true);
    check(station.belt===fired+1,'the turret fires when the 250 ms interval expires');
    if (round===8) break;
    for(let i=1;i<shotSteps;i++) brass.advanceGun(STEP,false);
    brass.trigger(true);
    check(station.belt===fired+1,'the turret cannot fire one step before the 250 ms interval');
    brass.advanceGun(STEP,false);
  }
  check(station.cases.length===5 && deck().length===station.cases.length,'full burst keeps recent cases visible');
  brass.beginCross(false);
  for(let i=0;i<94;i++) brass.advanceGun(STEP,false);
  check(deck().length>0 && !otherStation.cases.length,'brass remains visible in the cabin during the crossing');
  for(let i=94;i<CROSS_TIME/STEP;i++) brass.advanceGun(STEP,false);
  check(!deck().length,'spent cases eventually clear the cabin');
  brass.trigger(true);
  check(otherStation.cases.length===1 && deck().length===1,'port gun animates independently');
  g.hangar();

  const alarms=[];
  const hot=new Mission(c,{...sounds,playFrameBlock(){alarms.push('tone');},
    radioCall(){throw Error('overheat must not use voice');}},777);
  hot.jamRandom=()=>1;
  const starboard=hot.guns[1], port=hot.guns[-1];
  const stepHeat=(fire=true)=>{
    hot.time+=STEP;
    hot.advanceGun(STEP,false);
    hot.trigger(fire);
  };
  while (!starboard.overheated && hot.time<8) stepHeat();
  check(starboard.overheated && starboard.heat===1 && alarms.length===1 && hot.call?.en.includes('overheated'),
    'sustained fire overheats and triggers a tone and a caption');
  const heatAt=hot.time, ammo=hot.ammo, belt=starboard.belt;
  for(let i=0;i<130;i++) stepHeat();
  check(hot.warning===OVERHEAT_LOCK && hot.ammo===ammo && starboard.belt===belt &&
    alarms.length===1 && hot.time<hot.radioUntil,'held trigger stays locked without repeated alarms');
  hot.beginCross(false,-1);
  for(let i=0;i<CROSS_TIME/STEP;i++) stepHeat(false);
  check(hot.side===-1 && !hot.cross && starboard.overheated && port.heat===0,'independent station cooling');
  stepHeat();
  check(port.belt===1 && port.heat>0 && hot.ammo===599 && starboard.ammo===ammo,'other station remains usable');
  while (starboard.overheated && hot.time<heatAt+8) stepHeat(false);
  const cooledAfter=hot.time-heatAt;
  check(!starboard.overheated && starboard.heat<=HEAT_READY && cooledAfter>5.8 && cooledAfter<6.1,
    'thermal lock clears at the safe threshold');
  hot.beginCross(false,1);
  for(let i=0;i<CROSS_TIME/STEP;i++) stepHeat(false);
  stepHeat();
  check(starboard.belt===belt+1 && alarms.length===1,'cooled Browning fires again');

  const jamAlarms=[];
  const jammed=new Mission(c,{...sounds,playFrameBlock(){jamAlarms.push('tone');},
    radioCall(){throw Error('a jam must not use voice');}},777);
  const jamGun=jammed.guns[1], goodGun=jammed.guns[-1];
  const transfer=(fire)=>{
    jammed.beginCross(fire,-jammed.side);
    for(let i=0;i<CROSS_TIME/STEP;i++) jammed.advanceGun(STEP,false);
  };
  jammed.jamRandom=()=>.01;
  jammed.trigger(true);
  check(jamGun.belt===1 && !jamGun.jam,'same roll passes with a cool gun');
  jammed.bullets=[];
  jamGun.cooldown=0;
  jamGun.heat=.85;
  const jamAmmo=jammed.ammo;
  jammed.trigger(true);
  for(let i=0;i<120;i++) jammed.trigger(true);
  check(jammed.warning===JAM_RELEASE_LOCK && jammed.telemetry.jams===1 && jamAlarms.length===1 && jammed.call?.en.includes('jammed') &&
    jammed.ammo===jamAmmo && jamGun.belt===1 && !jammed.bullets.length,
    'jam failure produces one alert and no shot');
  jammed.jamRandom=()=>1;
  transfer(true);
  jammed.trigger(false);
  transfer(false);
  check(jamGun.jam==='release' && jammed.side===1,'switching away with the trigger held fails');
  jammed.trigger(false);
  jammed.trigger(true);
  check(jamGun.jam==='switch' && jammed.warning===JAM_TRANSFER_LOCK && jammed.ammo===jamAmmo,
    'trigger release alone does not clear the jam');
  transfer(false);
  check(jamGun.jam==='return' && jammed.side===-1 && !goodGun.jam,'jam stays with the departed post');
  jammed.trigger(true);
  check(goodGun.belt===1 && jammed.ammo===599 && jamGun.ammo===jamAmmo,'the second gun is usable');
  jammed.beginCross(false);
  for(let i=0;i<110;i++) jammed.advanceGun(STEP,false);
  check(jamGun.jam==='return','the return must finish');
  for(let i=110;i<CROSS_TIME/STEP;i++) jammed.advanceGun(STEP,false);
  jammed.trigger(true);
  check(!jamGun.jam && jamGun.belt===2 && jammed.ammo===jamAmmo-1,'return to the affected post clears the jam');
  check(jamAlarms.length===1,'jam call plays once for the entire sequence');

  const aiJam=new Mission(c,sounds,777);
  aiJam.guns[1].jam='release';
  aiJam.guns[1].clearJamAt=3;
  aiJam.time=3;
  aiJam.advanceGun(STEP,false,true);
  check(!aiJam.guns[1].jam && aiJam.side===1,'AI clears its jam in place');

  const incoming=new Mission(c,sounds,777);
  const pos=V.add(incoming.player.pos,[20,.12,4.1]);
  incoming.bullets=[{pos,previous:pos,vel:[-780,0,0],team:'enemy',life:1}];
  incoming.updateProjectiles(.125);
  check(incoming.integrity===96 && incoming.shake>0 && incoming.lastImpact.source==='enemy','enemy structure impact');
  const [damageMark]=incoming.enemyImpacts;
  check(incoming.enemyImpacts.length===1 && damageMark.time===incoming.time &&
    V.length(V.sub(transform(modelMatrix(incoming.player),damageMark.point),incoming.effects.at(-1).pos))<1e-3,
    'the displayed enemy impact uses the collision point in airframe coordinates');

  const enemyStrike=(mission,from,to)=>{
    const root=modelMatrix(mission.player);
    const pos=transform(root,from);
    const vel=transform(root,V.scale(V.unit(V.sub(to,from)),780),0);
    mission.bullets.push({pos,previous:pos,vel,team:'enemy',life:1,owner:'test-fighter',fresh:true});
    mission.updateProjectiles(.03);
  };
  const hitBudget=new Mission(c,sounds,777);
  for (let i=0;i<24;i++) enemyStrike(hitBudget,[20,.12,4.1],[0,.12,4.1]);
  check(hitBudget.integrity===4 && GUN_POSTS.every(side=>hitBudget.guns[side].directHits===0),
    '24 hull hits leave 4 integrity and cause no direct turret damage');
  enemyStrike(hitBudget,[20,.12,4.1],[0,.12,4.1]);
  check(hitBudget.integrity===0 && hitBudget.telemetry.enemyHits===25,'the 25th enemy impact ends the mission');
  const harderMission=new Mission(c,sounds,777,CAMPAIGN_RULES);
  check(harderMission.nextWave===20,'the campaign schedules reinforcements after 20 seconds');
  harderMission.time=20;
  harderMission.updateFlight(STEP);
  check(harderMission.wave===2 && harderMission.groups.some(group=>group.members[0].spawnWave===1),
    'reinforcements arrive while aircraft from the previous wave remain');
  for (let i=0;i<19;i++) enemyStrike(harderMission,[20,.12,4.1],[0,.12,4.1]);
  check(harderMission.integrity===5,'19 campaign hull hits leave five integrity');
  enemyStrike(harderMission,[20,.12,4.1],[0,.12,4.1]);
  check(harderMission.integrity===0,'the 20th enemy impact ends a campaign mission');

  for (const side of GUN_POSTS) {
    const damaged=new Mission(c,sounds,777);
    const gun=damaged.guns[side];
    const barrel=c.gun(c.get(side),gun.yaw,gun.pitch).bore;
    const from=transform(barrel,[1,.015,-.65]), to=transform(barrel,[-1,.015,-.65]);
    if (side===-1) {
      enemyStrike(damaged,transform(barrel,[0,1,-.65]),transform(barrel,[0,-1,-.65]));
      check(gun.directHits===0 && damaged.integrity===96,'fuselage shields the port station from an overhead impact');
    }
    enemyStrike(damaged,from,to);
    check(gun.directHits===1 && !turretDisabled(gun),'first direct hit leaves station operational '+side);
    enemyStrike(damaged,from,to);
    check(turretDisabled(gun) && GUN_POSTS.every(other=>other===side || damaged.guns[other].directHits===0),
      'second direct hit disables only the struck station '+side);
    const ammo=gun.ammo, yaw=gun.yaw, pitch=gun.pitch;
    damaged.selectPost(side,false);
    damaged.command=[yaw+.2,pitch+.1];
    damaged.trigger(true);
    damaged.trigger(true,side,damaged.command,false);
    damaged.advanceGun(.1,true,true);
    check(gun.ammo===ammo && gun.yaw===yaw && gun.pitch===pitch && !damaged.bullets.length,
      'disabled station cannot turn or fire in manual or AI control '+side);
    damaged.selectPost(side===1?-1:1,false);
    damaged.selectPost(side,false);
    check(turretDisabled(gun),'transferring away and back does not repair the station '+side);
  }
  const damageHud=document.createElement('canvas');
  damageHud.width=160; damageHud.height=120;
  const damageInk=damageHud.getContext('2d'), previousInk=g.ctx, previousMission=g.mission;
  const damageLabels=[];
  const drawDamageLabel=damageInk.fillText.bind(damageInk);
  damageInk.fillText=(label,...args)=>{
    damageLabels.push(label);
    drawDamageLabel(label,...args);
  };
  g.ctx=damageInk;
  g.mission=new Mission(c,sounds,777);
  const paintPost=side=>{
    damageInk.clearRect(0,0,160,120);
    const camera=g.camera(modelMatrix(g.mission.player,[0,0,0]),side);
    const matrix=multiply(projection(4/3),viewMatrix(camera.eye,camera.forward,camera.up));
    g.drawPanel({side,x:0,y:0,w:160,h:120,camera},matrix,0,false);
    return damageInk.getImageData(10,75,1,1).data[3];
  };
  const healthyAlpha=paintPost(1);
  g.mission.guns[1].directHits=TURRET_HIT_LIMIT;
  g.mission.time=900;
  const disabledAlpha=paintPost(1), otherAlpha=paintPost(-1);
  check(disabledAlpha>healthyAlpha && otherAlpha===healthyAlpha &&
    damageLabels.filter(label=>label===g.labels.turretDisabled).length===1,
    'the permanent damage effect and status are confined to the disabled panel');
  g.ctx=previousInk;
  g.mission=previousMission;

  const switching=new Mission(c,sounds,777);
  setAim(switching,58,0);
  switching.beginCross(false,-1);
  switching.advanceGun(STEP,false);
  check(switching.cross,'manual waist transfer');
  for(let i=1;i<CROSS_TIME/STEP-1;i++){switching.advanceGun(STEP,false);switching.trigger(true);}
  check(switching.cross && switching.side===-1 && switching.ammo===600,'crossing duration or lock');
  switching.advanceGun(STEP,false);
  check(!switching.cross && switching.side===-1,'two-second transfer');

  const tail=new Mission(c,sounds,777);
  tail.jamRandom=()=>1;
  const behind=aircraft('behind','FW190',V.add(tail.player.pos,[0,0,-320]),0,tail.player.speed);
  tail.groups=[{members:[behind]}];
  tail.beginCross(false,0);
  check(tail.cross?.to===0,'selected Cheyenne transfer');
  for(let i=0;i<1/STEP;i++) tail.advanceGun(STEP,false);
  check(!tail.cross && tail.side===0,'transfer into the Cheyenne takes one second');
  tail.trigger(true);
  check(tail.ammo===598 && tail.bullets.length===2 && tail.bullets.every(b=>b.vel[2]<0) &&
    V.length(V.sub(tail.bullets[0].pos,tail.bullets[1].pos))>.20,'separate aft-facing muzzles');
  tail.groups=[];
  tail.player.previous=V.sub(tail.player.pos,V.scale(tail.player.vel,STEP));
  const start=tail.bullets[0].pos;
  const launchSpeed=V.length(tail.bullets[0].vel);
  for(let i=0;i<60;i++) tail.updateProjectiles(STEP);
  check(tail.bullets.length===2 && V.length(tail.bullets[0].vel)<launchSpeed &&
    tail.bullets[0].pos[1]<start[1] && V.length(V.sub(tail.bullets[0].pos,start))<launchSpeed*.5,
    'rounds slow through the air and fall under gravity');
  const maneuverShot=new Mission(c,sounds,777);
  maneuverShot.jamRandom=()=>1;
  maneuverShot.side=0;
  const movingPlane=maneuverShot.player;
  const oldPose=modelMatrix(movingPlane);
  fly(movingPlane,V.add(movingPlane.pos,[400,-20,900]),95,STEP);
  const pose=modelMatrix(movingPlane);
  const movingGun=c.gun(c.get(0),0,POST_REST_PITCH[0]??0,0);
  maneuverShot.trigger(true);
  const [maneuverRound]=maneuverShot.bullets;
  const expectedMuzzle=transform(pose,movingGun.muzzle);
  const expectedMotion=V.add(movingPlane.vel,V.scale(V.sub(
    transform(pose,movingGun.muzzle,0),transform(oldPose,movingGun.muzzle,0)),1/STEP));
  const inheritedMotion=V.sub(maneuverRound.vel,transform(pose,V.scale(movingGun.direction,SHOT_SPEED),0));
  check(close(V.length(V.sub(maneuverRound.pos,expectedMuzzle)),0) &&
    close(V.length(V.sub(inheritedMotion,expectedMotion)),0) &&
    V.length(V.sub(inheritedMotion,movingPlane.vel))>.1 &&
    movingPlane.vel[1]<0,'a round launched during a bank and dive inherits motion at the muzzle');
  const dragProbe=new Mission(c,sounds,777);
  const probe={pos:[1000,3000,0],vel:[0,30,100],life:1,team:'player'};
  dragProbe.bullets=[probe];
  dragProbe.updateProjectiles(STEP);
  const lowerSpeed=V.length(probe.vel);
  Object.assign(probe,{pos:[1000,6000,0],vel:[0,30,100]});
  dragProbe.updateProjectiles(STEP);
  check(lowerSpeed<V.length(probe.vel),'the same in-flight round loses more speed in denser air');
  for (const side of [1,-1]) {
    const flanker=aircraft('flank','BF109',V.add(tail.player.pos,[side*300,0,0]),0,tail.player.speed);
    tail.groups=[{members:[flanker]}];
    tail.time+=.5;
    tail.beginCross(false,side);
    check(tail.cross?.to===side,'selected waist transfer '+side);
    const duration=tail.cross.duration;
    for(let i=0;i<duration/STEP;i++) tail.advanceGun(STEP,false);
  }

  const chin=new Mission(c,sounds,777);
  chin.jamRandom=()=>1;
  const headOn=aircraft('head-on','FW190',V.add(chin.player.pos,[0,0,620]),Math.PI,135);
  chin.groups=[{members:[headOn]}];
  chin.beginCross(false,CHIN_POST);
  check(chin.cross?.to===CHIN_POST,'selected Bendix transfer');
  for(let i=0;i<1/STEP-1;i++) chin.advanceGun(STEP,false);
  chin.trigger(true);
  check(chin.ammo===600,'Bendix transfer blocks fire until one second');
  chin.advanceGun(STEP,false);
  check(!chin.cross && chin.side===CHIN_POST,'transfer into the Bendix takes one second');
  const chinGun=setAim(chin,19,-8);
  const chinBarrels=c.chin.map(post=>c.gun(post,chinGun.yaw,chinGun.pitch));
  const chinSight=c.sightLine(CHIN_POST,chinGun.yaw,chinGun.pitch);
  chin.trigger(true);
  check(chin.ammo===598 && chin.bullets.length===2 && chin.bullets.every(b=>b.vel[2]>0),
    'two Bendix rounds launch forward and consume two cartridges');
  check(chinBarrels.every((barrel,i)=>V.length(V.sub(chin.bullets[i].pos,
    transform(modelMatrix(chin.player),barrel.muzzle)))<1e-5 &&
    V.dot(barrel.direction,chinSight.forward)>.999 && barrel.muzzle[1]<chinSight.eye[1]-1),
    'Bendix sight and muzzle direction agree while the barrels sit below the bombardier');
  check(close(V.length(V.sub(chinBarrels[0].muzzle,chinBarrels[1].muzzle)),.381,1e-5),
    'Bendix bore spacing matches the manual');
  chin.groups=[]; chin.nextWave=1000;
  chin.command=[radians(70),radians(-40)];
  for(let i=0;i<240;i++) chin.tick(STEP,false,false);
  check(chin.side===CHIN_POST && !chin.cross && chinGun.yaw>radians(68) && chinGun.pitch<radians(-38),
    'Bendix reaches its wider manual sector without triggering a waist transfer');
  for (const side of SPERRY_POSTS) {
    const upper=side===DORSAL_POST, turret=new Mission(c,sounds,777);
    turret.jamRandom=()=>1;
    const target=aircraft('vertical','BF109',
      V.add(turret.player.pos,[15,upper?330:-330,130]),0,turret.player.speed);
    turret.groups=[{members:[target]}];
    turret.beginCross(false,side);
    check(turret.cross?.to===side,'selected Sperry transfer');
    for(let i=0;i<1/STEP;i++) turret.advanceGun(STEP,false);
    turret.trigger(true);
    check(turret.side===side && turret.ammo===598 && turret.bullets.length===2 &&
      turret.bullets.every(b=>upper?b.vel[1]>0:b.vel[1]<0),'both Sperry guns point into their assigned hemisphere');
    const nearSeam=turret.guns[side];
    nearSeam.yaw=radians(179); nearSeam.yawRate=0;
    turret.command=[radians(-178),nearSeam.pitch];
    turret.advanceGun(STEP,false);
    check(nearSeam.yawRate>0,'Sperry traverses across the aft seam along the short arc');
  }

  const measuredFlight=[];
  for(const [key,p] of Object.entries(FLIGHT)) {
    const [height,tas]=p.speed.reduce((a,b)=>a[1]>b[1]?a:b);
    const a=aircraft('flight',key,[0,height,0],0,tas*.85);
    const hold=(x,y)=>[x,y,a.pos[2]+20000];
    for(let i=0;i<30/STEP;i++)fly(a,hold(0,height),300,STEP);
    check(close(a.speed,tas) && close(a.pos[1],height),'level TAS '+key);
    const first={...a};
    fly(a,hold(100000,height+11000),0,STEP);
    check(close((first.speed-a.speed)/STEP,p.brake) &&
      close(Math.abs(a.roll)/STEP,radians(p.roll)),'brake / roll rate '+key);
    check(close(a.yaw/STEP,a.speed/turnRadius(a.speed,a.roll)),'turn radius '+key);

    const mark=p.climb.reduce((a,b)=>a[1]>b[1]?a:b);
    const climb=aircraft('flight',key,[0,mark[0],0],0,tas*.74);
    climb.climb=mark[1];
    fly(climb,[0,p.ceiling+3000,10000],tas,STEP);
    check(close(climb.climb,mark[1]),'rated climb '+key);
    const ceiling=aircraft('ceiling',key,[0,p.ceiling-.002,0],0,tas*.75);
    ceiling.climb=.508;
    fly(ceiling,[0,p.ceiling+3000,10000],tas,STEP);
    check(ceiling.pos[1]<=p.ceiling+1e-8,'ceiling '+key);
    const diving=aircraft('dive',key,[0,5000,0],0,tas*.74);
    diving.climb=-p.descent;
    fly(diving,[0,0,10000],tas,STEP);
    check(close(diving.climb,-p.descent),'descent '+key);
    const stall=aircraft('stall',key,[0,5000,0],0,tas*.78);
    for(let i=0;i<30/STEP;i++)fly(stall,[0,5000,stall.pos[2]+10000],0,STEP);
    check(close(stall.speed,stallSpeed(p,5000,0)*1.045),'stall floor '+key);
    measuredFlight.push([key,height,Number(first.speed.toFixed(2)),mark[0],Number(climb.climb.toFixed(3))]);
  }

  const escort=[];
  for(const size of [2,3,4]) {
    const m=new Mission(c,sounds,100);
    m.groups=[];m.wave=size-2;m.spawnWave(size);
    m.assignEscorts();
    check(m.groups.every(g=>g.members.length===size) && m.groups[0].side!==m.groups[1].side,'bilateral group size');
    check(new Set(m.escorts.map(e=>e.protected)).size===2 && m.escorts.every(e=>e.target),'escort split');
    m.groups.forEach(g=>{g.stage='regroup';});
    for (const escort of m.escorts) escort.pursuitUntil=m.time-1;
    m.assignEscorts();
    check(m.escorts.every(e=>e.mode==='return' && !e.target),'escort returns');
    escort.push([size,m.groups.map(g=>g.tactic)]);
  }

  // Actual projectile crossings against each wingman, with an unhit lead bomber.
  for (const wing of incoming.wingmen) {
    const start=V.add(wing.pos,[27,0,0]);
    incoming.bullets=[{pos:start,previous:start,vel:[-630,0,0],team:'enemy',life:1}];
    incoming.updateProjectiles(.13);
    check(wing.hp===96 && incoming.integrity===96,'enemy round hits '+wing.id);
  }

  const points=new Mission(c,sounds,777,CAMPAIGN_RULES);
  const firstEnemy=points.enemies[0];
  points.spawnWave();
  const secondEnemy=points.enemies.find(a=>a.spawnWave===2);
  const shot=(target,team,count=1,human=team==='player')=>{
    const start=V.add(target.pos,[23,0,0]);
    points.bullets=Array.from({length:count},()=>({pos:start,previous:start,vel:[-600,0,0],team,human,life:1}));
    points.updateProjectiles(.065);
  };
  const wing=points.wingmen[0], escortCraft=points.escorts[0];
  wing.hp=4;
  shot(wing,'enemy',2);
  check(points.score===-200 && points.wingLosses===1,'wing penalty once, even below zero');
  shot(escortCraft,'enemy',1);
  check(points.escortLosses===0 && points.score===-200,'damage alone does not reduce score');
  shot(escortCraft,'enemy',2);
  check(escortCraft.hp===0 && points.score===-300 && points.escortLosses===1,'escort penalty once');
  points.assignEscorts();
  check(points.escorts[1].target?.hp>0 || points.escorts[1].mode!=='intercept','surviving escort still assigned');

  firstEnemy.pos=firstEnemy.previous=[160,MISSION_ALTITUDE+32,138];
  secondEnemy.pos=secondEnemy.previous=[-155,MISSION_ALTITUDE+35,155];
  shot(firstEnemy,'player');
  check(firstEnemy.hp===1 && points.kills===0 && points.hitPoints===25 && points.score===-275,
    'nonlethal gunner hit counts at the target spawn wave');
  check(points.hitCall.label==='playerHit','a human projectile gets a player hit caption');
  shot(firstEnemy,'player',2);
  check(firstEnemy.hp===0 && points.kills===1 && points.killPoints===100 && points.hitPoints===25,
    'killing shot does not also award a hit');
  points.updateKillCalls(true);
  check(points.radio[0].clips[0]==='kill-1' && points.radio[0].en==='You got him!',
    'a human kill gets the second-person recorded call');
  shot(secondEnemy,'escort');
  check(secondEnemy.hp===1 && points.hitPoints===75 && points.escortKills===0,
    'nonlethal escort hit scales by wave');
  check(points.hitCall.label==='escortHit','escort hit uses a neutral caption');
  shot(secondEnemy,'escort');
  check(secondEnemy.hp===0 && points.escortKills===1 && points.killPoints===100 &&
    points.hitPoints===75 && points.lossPoints===300 && points.score===-125,'escort kills do not score in the campaign');
  points.updateKillCalls(true);
  check(points.radio.filter(call=>call.kill).length===1,'escort kills never queue a voice call');
  check(points.radio.filter(call=>/escort|bomber/i.test(call.en)).every(call=>!call.clips?.length),
    'friendly contacts and losses stay caption-only');
  const crewPoints=new Mission(c,sounds,91,CAMPAIGN_RULES);
  crewPoints.crewRandom=()=>1;
  const crewEnemy=crewPoints.enemies[0];
  crewEnemy.pos=crewEnemy.previous=firstEnemy.pos;
  crewEnemy.hp=2;
  crewPoints.groups=[{members:[crewEnemy]}];
  crewPoints.selectPost(-1);
  crewPoints.trigger(true,1,[0,0],false);
  const crewRound=crewPoints.bullets[0];
  check(crewRound?.human===false && crewRound.station===1,'crew round records its operator at launch');
  crewPoints.selectPost(1);
  const landCrewRound=()=>{
    crewPoints.bullets=[{...crewRound,pos:V.add(crewEnemy.pos,[23,0,0]),vel:[-600,0,0]}];
    crewPoints.updateProjectiles(.065);
  };
  landCrewRound();
  check(crewPoints.hitCall.label==='crewHit','a crew round retains its authorship after a station handoff');
  landCrewRound();
  crewPoints.updateKillCalls(true);
  check(crewEnemy.hp===0 && crewPoints.killPoints===0 && crewPoints.score===25,
    'a crew round fired before a station handoff does not earn player kill points');
  check(!crewPoints.radio.some(call=>call.kill),'background crew kills remain silent after a station handoff');

  const streak=new Mission(c,sounds,91,CAMPAIGN_RULES);
  streak.jamRandom=()=>1;
  streak.trigger(true);
  const firstRound=streak.bullets.at(-1);
  streak.time+=SHOT_INTERVAL;
  streak.guns[1].cooldown=0;
  streak.trigger(true);
  const secondRound=streak.bullets.at(-1);
  check(firstRound.burst && firstRound.burst===secondRound.burst,'continuous fire shares a burst at launch');
  check(streak.bullets.every(round=>round.human),'the human credit travels with each projectile');
  const kill=(mission,round,wave)=>mission.confirmKill({key:'FW190',spawnWave:wave,vel:[0,0,0]},round,[0,0,0]);
  kill(streak,firstRound,2);
  streak.time+=MULTIKILL_WINDOW+.1;
  streak.updateKillCalls();
  check(!streak.radio.some(call=>call.kill),'a round still in flight can extend the same burst past the time window');
  kill(streak,secondRound,3);
  streak.bullets=[];
  streak.time+=MULTIKILL_WINDOW+.01;
  streak.updateKillCalls();
  const double=streak.radio[0];
  check(streak.killPoints===500 && streak.multikillPoints===150 && streak.score===650 &&
    double.en.includes('2 Krauts with a single burst') && double.bonus===150 &&
    double.clips.every(clip=>RADIO_VOICES[clip]),'same-burst double reports the exact count and bonus, once');
  streak.updateKillCalls(true);
  check(streak.radio.filter(call=>call.kill).length===1,'a completed multi-kill is emitted once');

  const demoCombo=new Mission(c,sounds,91);
  demoCombo.crewRandom=()=>1;
  demoCombo.trigger(true,1,[0,0],false,true,true);
  const demoRound=demoCombo.bullets.at(-1);
  check(demoRound?.burst && !demoRound.human,'the focused demo shooter gets burst credit');
  kill(demoCombo,demoRound,1);
  kill(demoCombo,{team:'escort'},1);
  kill(demoCombo,{team:'player',human:false,station:-1},1);
  demoCombo.time+=.6;
  demoCombo.trigger(false,1,[0,0],false);
  demoCombo.guns[1].cooldown=0;
  demoCombo.trigger(true,1,[0,0],false,true,true);
  const nextDemoRound=demoCombo.bullets.at(-1);
  check(nextDemoRound.burst!==demoRound.burst,'a new burst gets a separate credit marker');
  kill(demoCombo,nextDemoRound,1);
  demoCombo.updateKillCalls(true);
  check(demoCombo.multikillPoints===50 && /2 Krauts in quick succession/.test(demoCombo.radio[0].en) &&
    !/\byou\b/i.test(demoCombo.radio[0].en),'only the focused shooter counts toward a quick succession bonus');
  check(radioNumberClips(127).every(clip=>RADIO_VOICES[clip]),'larger spoken counts compose from embedded clips');

  const e=new Mission(c,sounds,777);
  const instruments=e.flightInstruments;
  const cruiseIndicated=instruments.indicatedMph;
  const cruisePitch=instruments.pitch;
  check(close(pitotAirspeed(86,instrumentAir(0)),86/.44704) &&
    cruiseIndicated<86/.44704 && instruments.verticalFpm===0 &&
    close(cruisePitch,radians(1.5)) && e.player.vel[1]===0 && instruments.roll===0,
    'level cruise has a trimmed body attitude and a horizontal flight path');
  check(close(altitudeValue(B17_FORMATION_CLIMB,4572),550*.3048/60) &&
    close(altitudeValue(B17_FORMATION_CLIMB,7620),270*.3048/60) &&
    b17PitchTrim(MISSION_ALTITUDE,83,0)>b17PitchTrim(MISSION_ALTITUDE,86,0) &&
    b17PitchTrim(MISSION_ALTITUDE,86,radians(18))>cruisePitch,
    'loaded climb follows the 1945 chart and trim increases at lower speed or in a bank');
  e.groups=[];
  for(let i=0;i<600;i++)e.flyBomberElement(STEP);
  check(e.evasion.count===0 && Math.abs(e.player.roll)<1e-7,'quiet formation holds course');
  const attack=aircraft('front-test','FW190',[e.player.pos[0]+150,e.player.pos[1]+8,e.player.pos[2]+680],
    Math.atan2(-150,-680),155);
  e.groups=[{stage:'attack',members:[attack],tactic:'head-on',target:e.player}];
  let peakBank=0, steepest=0, formationError=0, minSpacing=Infinity;
  let maxIndicated=cruiseIndicated, minIndicated=cruiseIndicated, lowestVsi=0, highestVsi=0, descentLag=false;
  let noseDown=false, noseUp=false, bankIndicated=false;
  let fastestRoll=0, fastestPitch=0, recoveryClimb=0;
  const startAltitude=e.player.pos[1];
  for(let i=0;i<55/STEP;i++) {
    e.time+=STEP;
    const priorRoll=e.player.roll, priorPitch=e.player.pitch;
    e.flyBomberElement(STEP);
    if(e.evasion.count) e.groups=[];
    peakBank=Math.max(peakBank,Math.abs(e.player.roll));
    steepest=Math.min(steepest,e.player.climb);
    maxIndicated=Math.max(maxIndicated,instruments.indicatedMph);
    minIndicated=Math.min(minIndicated,instruments.indicatedMph);
    lowestVsi=Math.min(lowestVsi,instruments.verticalFpm);
    highestVsi=Math.max(highestVsi,instruments.verticalFpm);
    noseDown ||= instruments.pitch<radians(-.7);
    noseUp ||= instruments.pitch>cruisePitch+radians(1);
    fastestRoll=Math.max(fastestRoll,Math.abs(e.player.roll-priorRoll)/STEP);
    fastestPitch=Math.max(fastestPitch,Math.abs(e.player.pitch-priorPitch)/STEP);
    recoveryClimb=Math.max(recoveryClimb,e.player.climb);
    bankIndicated ||= Math.abs(instruments.roll)>radians(12);
    if (e.player.climb< -2 && e.time<1) {
      descentLag ||= instruments.verticalFpm<0 &&
        Math.abs(instruments.verticalFpm)<.5*Math.abs(e.player.climb*FEET_PER_MINUTE);
    }
    check(instruments.pitch===e.player.pitch && instruments.roll===e.player.roll,'horizon follows bomber attitude');
    check(close(e.player.vel[1],e.player.climb),'body attitude does not change the vertical flight path');
    for (const wing of e.wingmen) {
      const p=V.add(e.player.pos,formationOffset(e.player.yaw,wing.slot));
      formationError=Math.max(formationError,V.length(V.sub(p,wing.pos)));
      minSpacing=Math.min(minSpacing,V.length(V.sub(e.player.pos,wing.pos)));
    }
    check(e.player.speed>=stallSpeed(FLIGHT.B17G,e.player.pos[1],e.player.roll),'maneuver stall margin');
  }
  check(e.evasion.count===1 && !e.evasion.order && peakBank<=radians(18)+1e-8 &&
    steepest< -2 && steepest>=-4.3-1e-8,'shallow coordinated evasive turn');
  check(Math.abs(e.player.yaw)<radians(10) && Math.abs(e.player.pos[1]-startAltitude)<1.5,
    'bomber regains route and altitude');
  check(formationError<38 && minSpacing>63,'evasive formation spacing');
  check(noseDown && noseUp && bankIndicated,'horizon shows bank, dive and climb');
  check(fastestRoll<=radians(12)+1e-8 && fastestPitch<=radians(4)+1e-8 &&
    recoveryClimb<=altitudeValue(B17_FORMATION_CLIMB,startAltitude-27)+1e-6,
    'roll, pitch and climb stay within the loaded formation model');
  check(maxIndicated>cruiseIndicated+9 && minIndicated<cruiseIndicated-3 &&
    Math.abs(instruments.indicatedMph-cruiseIndicated)<.1,
    'indicated airspeed increases in the dive, drops in the climb, and returns to cruise');
  check(descentLag && lowestVsi< -700 && highestVsi>400 && Math.abs(instruments.verticalFpm)<5,
    'variometer lags, registers both descent and climb, and returns to zero');

  const crew=new Mission(c,sounds,111);
  crew.updateFlight=()=>{};
  crew.jamRandom=()=>1;
  const aft=aircraft('crew-aft','BF109',V.add(crew.player.pos,[0,0,-320]),0,0);
  aft.hp=999; aft.spawnWave=1;
  crew.groups=[{members:[aft]}];
  for (let i=0;i<240;i++) crew.tick(STEP,false,false);
  check(crew.side===1 && crew.guns[0].ammo<MAX_AMMO && crew.guns[1].ammo===MAX_AMMO,
    'AI tail fires independently while the player owns the waist gun');
  const aftGun=crew.guns[0], aimed=[aftGun.yaw,aftGun.pitch], aftAmmo=aftGun.ammo;
  check(crew.selectPost(0,false) && close(crew.command[0],aimed[0]) && close(crew.command[1],aimed[1]),
    'taking over preserves the turret aim');
  for (let i=0;i<120;i++) crew.tick(STEP,false,false);
  check(aftGun.ammo===aftAmmo && crew.guns[1].ai.senseAt>0,
    'AI releases the selected turret immediately and takes the former player station');

  const sectors=new Mission(c,sounds,122);
  sectors.updateFlight=()=>{};
  sectors.player.pitch=0;
  const sectorContact=(id,offset)=>{
    const contact=aircraft(id,'BF109',V.add(sectors.player.pos,offset),0,0);
    contact.hp=999; contact.spawnWave=1;
    return contact;
  };
  const blind=sectorContact('outside-arc',[185,0,-85]);
  const needsTraverse=sectorContact('needs-traverse',[315,0,-60]);
  const screened=sectorContact('behind-airframe',[385,15,180]);
  const exposed=sectorContact('exposed',[442,0,45]);
  const opposite=sectorContact('opposite',[-390,0,12]);
  sectors.guns[1].yaw=-.29;
  sectors.groups=[{members:[blind,needsTraverse,screened,exposed,opposite]}];
  for (let i=0;i<240;i++) sectors.tick(STEP,false,true);
  check(sectors.guns[1].ai.target?.id===exposed.id && sectors.guns[1].belt>0,
    'starboard ignores contacts outside its arc or behind the airframe and prefers a clear shot');
  check(sectors.guns[-1].ai.target?.id===opposite.id && sectors.guns[-1].belt>0,
    'port independently fires at a different contact');
  exposed.hp=0;
  for (let i=0;i<240;i++) sectors.tick(STEP,false,true);
  check(sectors.guns[1].ai.target?.id===needsTraverse.id,
    'starboard picks another reachable target when its first target is gone');

  const watch=new Mission(c,sounds,222);
  watch.updateFlight=()=>{};
  watch.player.pitch=0;
  const distantContact=aircraft('distant','FW190',V.add(watch.player.pos,[35,0,-800]),0,0);
  const reachable=aircraft('reachable','BF109',V.add(watch.player.pos,[-60,0,-420]),0,0);
  distantContact.hp=reachable.hp=999; distantContact.spawnWave=reachable.spawnWave=1;
  watch.groups=[{members:[distantContact]}];
  for (let i=0;i<240;i++) watch.tick(STEP,false,true);
  const watcher=watch.guns[0];
  check(watcher.ai.target?.id===distantContact.id && watcher.belt===0,
    'tail AI follows a visible contact outside firing range without using ammo');
  watch.groups[0].members.push(reachable);
  for (let i=0;i<240;i++) watch.tick(STEP,false,true);
  check(watcher.ai.target?.id===reachable.id && watcher.belt>0,
    'tail AI gives priority to the contact it can engage');

  const threatMission=new Mission(c,sounds,401);
  const threatened=threatMission.player;
  const attacker=aircraft('threat-test','BF109',V.add(threatened.pos,[0,0,-480]),0,166);
  attacker.cooldown=.18;
  threatMission.pilotShot(attacker,threatened,'enemy',true);
  const alignedEta=attacker.threat?.eta;
  check(close(alignedEta,.18) && attacker.threat.target===threatened.id,
    'an aligned attacker within range shows its actual remaining cooldown');
  attacker.threat=null;
  attacker.yaw=.51;
  threatMission.pilotShot(attacker,threatened,'enemy',true);
  check(attacker.threat?.eta>alignedEta,'misalignment delays the threat');
  attacker.threat=null;
  attacker.yaw=0;
  attacker.pos=V.add(threatened.pos,[0,0,-610]);
  const threatenedAlly=aircraft('threatened-wing','B17G',threatened.pos,0,86);
  threatMission.pilotShot(attacker,threatenedAlly,'enemy',true);
  check(attacker.threat?.eta>alignedEta && attacker.threat.target===threatenedAlly.id,
    'closing range delays threats to allied aircraft');
  const stationaryThreat=(range,eta,eligible=true)=>({range,eligible,marker:{},threat:{eta}});
  const stationChoices=new Map([
    [CHIN_POST,stationaryThreat(180,1)],
    [0,stationaryThreat(460,.25)],
    [-1,stationaryThreat(600,0,false)]
  ]);
  check(threatMission.rhythmStation(stationChoices)===1,'auto focus grants every station a two-second dwell');
  threatMission.time=2;
  check(threatMission.rhythmStation(stationChoices)===0,'after the dwell, auto focus chooses the earliest reachable threat');
  check(threatMission.rhythmStation(new Map([
    [1,stationaryThreat(320,.18)],
    [0,stationaryThreat(330,.10)]
  ]))===1,'auto focus keeps a reachable target despite a more urgent threat elsewhere');

  const crewTrial=auto=>{
    const mission=new Mission(c,sounds,222);
    mission.updateFlight=()=>{};
    mission.crewRandom=()=>.55;
    mission.player.pitch=0;
    const target=aircraft('crew-trial','BF109',V.add(mission.player.pos,[-60,0,-420]),0,0);
    target.hp=999; target.spawnWave=1;
    mission.groups=[{members:[target]}];
    for (const side of GUN_POSTS) if (side!==0) mission.guns[side].ammo=0;
    if (!auto) {
      mission.rhythm=new RhythmFire();
      mission.rhythmStation=()=>1;
    }
    for (let i=0;i<1200;i++) mission.tick(STEP,false,auto);
    check(mission.bullets.filter(round=>round.station===0).every(round=>round.human===false),
      'rounds from AI stations retain their shooter attribution in flight');
    return mission.guns[0].belt;
  };
  const demoRounds=crewTrial(true), supportRounds=crewTrial(false);
  check(supportRounds>0 && supportRounds<demoRounds*.65,'support crew fires less than demo crew at the same contact');

  const rhythm=new RhythmFire();
  const ready={ammo:600,heat:0,cooldown:0};
  const nearBeat={id:'near',range:110,angles:[0,0]}, farBeat={id:'far',range:540,angles:[0,0]};
  rhythm.advance(STEP,0,1,nearBeat,ready,false);
  const nearRadius=rhythm.radius;
  rhythm.advance(STEP,0,1,farBeat,ready,false);
  const farRadius=rhythm.radius;
  check(farRadius>nearRadius,'target distance sets the starting radius');
  let beatTime=0;
  const beat=pressed=>rhythm.advance(STEP,beatTime+=STEP,1,farBeat,ready,pressed);
  check(beat(true) && rhythm.offBeat && !rhythm.overlap,'an early press schedules a wide shot');
  rhythm.penalize(beatTime);
  check(!beat(true) && rhythm.cooling,'an early shot blocks another shot');
  beat(false);
  beatTime=rhythm.readyAt;
  for(let i=0;i<155;i++)
    check(!beat(false) && !rhythm.overlap && rhythm.radius>1,'without a trigger press the rings stay apart');
  check(rhythm.progress<.2,'a missed beat resets the contraction');
  beat(false);
  for(let i=0;i<140 && rhythm.remaining>.12;i++) beat(false);
  check(!beat(true) && rhythm.queued && rhythm.radius>1,'a fresh press queues a shot while the circles are separate');
  let fired=false;
  for(let i=0;i<18 && !fired;i++) fired=beat(true);
  check(fired && rhythm.overlap && rhythm.radius===1,'the rings meet only on the firing step');
  rhythm.fired(beatTime);
  check(beat(false) && rhythm.bursting,'an early release completes the minimum burst');
  beatTime=rhythm.burstUntil;
  check(!beat(false) && !rhythm.bursting,'a short press stops after two seconds');
  check(!beat(true) && rhythm.cooling && rhythm.shotSide===1,'cooldown rejects a new press and the shot is marked for rendering');

  const rhythmMission=new Mission(c,sounds,122);
  rhythmMission.rhythm=new RhythmFire();
  rhythmMission.jamRandom=()=>1;
  const rhythmTrigger=rhythmMission.trigger.bind(rhythmMission);
  rhythmMission.trigger=(fire,side,command,human,triggerInput)=>{
    if (human) rhythmTrigger(fire,side,command,human,triggerInput);
  };
  rhythmMission.player.pitch=0;
  for(const side of GUN_POSTS) if(Math.abs(side)!==1) rhythmMission.guns[side].ammo=0;
  const beatTarget=aircraft('rhythm-foe','BF109',V.add(rhythmMission.player.pos,[-360,0,-105]),0,115);
  beatTarget.hp=999; beatTarget.spawnWave=1; beatTarget.turnRate=.145;
  rhythmMission.groups=[{members:[beatTarget]}];
  rhythmMission.updateFlight=dt=>{
    beatTarget.yaw+=beatTarget.turnRate*dt;
    beatTarget.vel=V.scale(direction(beatTarget.yaw,0),beatTarget.speed);
    for (const plane of [rhythmMission.player,beatTarget]) {
      plane.previous=plane.pos;
      plane.pos=V.add(plane.pos,V.scale(plane.vel,dt));
    }
  };
  const takeBeat=pressed=>rhythmMission.tick(STEP,pressed,false);
  const rhythmGun=rhythmMission.guns[-1];
  for(let i=0;i<480 && rhythmMission.rhythm.remaining>.12;i++) takeBeat(false);
  check(rhythmMission.side===-1 && rhythmMission.rhythm.target===beatTarget.id &&
    rhythmMission.rhythm.remaining<=.12 && rhythmGun.ammo===MAX_AMMO,
    'the player view moves to the station tracking the moving target before firing');
  const currentBearing=postAngles(-1,V.sub(beatTarget.pos,rhythmMission.player.pos))[0];
  check(Math.abs(wrapAngle(rhythmMission.rhythm.angles[0]-currentBearing))>.025,
    'predictive aim leads the moving target');
  const marker=rhythmMission.rhythm.marker;
  check(V.length(V.sub(marker.aim,marker.contact))>5,'the displayed aim point leads the fighter silhouette');
  takeBeat(true);
  check(rhythmGun.ammo===MAX_AMMO && rhythmMission.rhythm.queued,'trigger is queued for the exact beat');
  for(let i=0;i<18 && rhythmGun.ammo===MAX_AMMO;i++) takeBeat(true);
  check(rhythmGun.ammo===MAX_AMMO-1 && rhythmMission.rhythm.shotSide===-1 &&
    rhythmMission.rhythm.bursting && rhythmGun.yawRate===0,'the beat settles aim and starts a real burst');
  for(let i=0;i<240;i++) takeBeat(true);
  const ammoAtTwoSeconds=rhythmGun.ammo;
  for(let i=0;i<60;i++) takeBeat(true);
  check(rhythmMission.rhythm.bursting && ammoAtTwoSeconds<=MAX_AMMO-Math.floor(2/SHOT_INTERVAL) &&
    rhythmGun.ammo<ammoAtTwoSeconds,'keeping the trigger held extends the burst past two seconds');
  const ammoAtRelease=rhythmGun.ammo;
  takeBeat(false);
  for(let i=0;i<60;i++) takeBeat(false);
  check(rhythmGun.ammo===ammoAtRelease && !rhythmMission.rhythm.bursting,'releasing a sustained burst stops firing');
  check(rhythmMission.telemetry.playerHits>0,'the timed burst hits the turning aircraft');

  const holdTrial=jam=>{
    const mission=new Mission(c,sounds,122,CAMPAIGN_RULES);
    const gun=mission.guns[1];
    mission.rhythm=new RhythmFire(CAMPAIGN_RULES.tapWindow);
    mission.updateFlight=()=>{};
    mission.groups=[];
    mission.crewInput=side=>side===1?nearBeat:false;
    mission.jamRandom=()=>jam && gun.heat>.45?.003:1;
    mission.tick(STEP,false,false);
    mission.tick(STEP,true,false);
    check(gun.belt===1 && mission.time<mission.rhythm.earlyUntil,'early hold takes the off-beat penalty once');
    while (mission.time<mission.rhythm.earlyUntil-STEP) mission.tick(STEP,true,false);
    check(gun.belt===1,'holding through the penalty does not fire another shot early');
    while (mission.time<12 && !gun.jam && !gun.overheated) mission.tick(STEP,true,false);
    check(gun.belt>4 && (jam?gun.jam==='release':gun.overheated),
      'the same uninterrupted hold starts a full burst, then reaches the gun lock');
    const belt=gun.belt;
    for (let i=0;i<120;i++) mission.tick(STEP,true,false);
    check(gun.belt===belt && mission.side===1 && !mission.rhythm.bursting,
      'holding after the lock stops the burst and leaves the affected gun in focus');
  };
  holdTrial(false);
  holdTrial(true);

  const lessonMission=new GunneryTutorial(c,sounds), lessons=new Set();
  let trackedBeforeRange=false, penaltyAmmo=null;
  for (let i=0;i<1200 && lessonMission.time<lessonMission.doneAt;i++) {
    lessonMission.tick(STEP);
    lessons.add(lessonMission.lesson);
    if (lessonMission.rhythm.marker && lessonMission.ammo===MAX_AMMO &&
        !Number.isFinite(lessonMission.rhythm.remaining)) trackedBeforeRange=true;
    if (lessonMission.lesson==='lessonEarly') {
      penaltyAmmo??=lessonMission.ammo;
      check(lessonMission.ammo===penaltyAmmo && lessonMission.target.hp===1,'wide shot misses and the penalty blocks fire');
    }
  }
  check(trackedBeforeRange && penaltyAmmo===MAX_AMMO-1,'tutorial tracks a distant contact and demonstrates one mistimed shot');
  check(lessons.has('lessonCue') && lessons.has('lessonFire') && lessons.has('lessonKill') &&
    lessonMission.kills===1 && lessonMission.doneAt<8,'the tutorial demonstrates the beat and ends after a real kill');

  const demoSight=new Mission(c,sounds,777);
  demoSight.rhythm=new RhythmFire();
  demoSight.updateFlight=()=>{};
  demoSight.player.pitch=0;
  const tinyContact=aircraft('long-sight','BF109',V.add(demoSight.player.pos,[1350,0,25]),0,0);
  tinyContact.hp=999; tinyContact.spawnWave=1;
  demoSight.groups=[{members:[tinyContact]}];
  for (const side of GUN_POSTS) if (side!==1) demoSight.guns[side].ammo=0;
  for (let i=0;i<90;i++) demoSight.tick(STEP,false,true);
  check(demoSight.rhythm.marker && !Number.isFinite(demoSight.rhythm.remaining) && demoSight.ammo===MAX_AMMO,
    'a distant visible silhouette gets a lead marker without starting the firing timer');
  tinyContact.pos=tinyContact.previous=V.add(demoSight.player.pos,[435,0,25]);
  for (let i=0;i<480;i++) demoSight.tick(STEP,false,true);
  check(demoSight.demoMissShown && demoSight.telemetry.playerHits>0,'the focused demo demonstrates a miss and then lands a timed burst');

  const bombingCalls=[];
  const campaignBombCallDuration=4;
  const campaign=new Mission(c,{...sounds,radioCall(text,{clips}) {
    bombingCalls.push({text,clips,time:campaign.time});
    return campaignBombCallDuration;
  }},777,CAMPAIGN_RULES);
  campaign.rhythm=new RhythmFire(CAMPAIGN_RULES.tapWindow);
  campaign.integrity=44;
  campaign.wingmen[0].hp=0;
  campaign.escorts[0].hp=0;
  campaign.guns[1].directHits=TURRET_HIT_LIMIT;
  campaign.guns[-1].ammo=20;
  campaign.wave=10;
  campaign.nextWave=0;
  const oldEscortIds=campaign.escorts.map(plane=>plane.id);
  campaign.tick(STEP,false,false);
  check(campaign.stageReport?.wave===10 && campaign.groups.length===0 && campaign.wave===10,
    'the tenth wave ends in a bomb run before wave eleven can spawn');
  check(campaign.missionHour===6,'the first stage begins at sunrise');
  for (let i=0;i<2000 && !campaign.stageReport.timeLapseAt;i++) campaign.tick(STEP,false,false);
  const report=campaign.stageReport;
  check(!report.ready && campaign.missionHour===6 && report.index===2 && bombingCalls.length===2 &&
    report.lastRelease.count===12 && bombingCalls.every(({text,clips},i)=>text.startsWith('B-17 ') &&
      text.endsWith('bombs away!') && clips[0]===`bomber-${report.bombers[i].callsign[0]}` &&
      clips[1]==='bombs-0' && clips.every(key=>RADIO_VOICES[key])) &&
    bombingCalls[1].time>=bombingCalls[0].time+campaignBombCallDuration &&
    report.timeLapseAt>=bombingCalls[1].time+campaignBombCallDuration,
    'campaign bombers announce their releases without interrupting each other or the final recording');
  check(report.scoreBonus===500 && report.repairRate===25 && report.repair===14 && report.after===58,
    'survivors award the exact score and partial hull repair shown in the report');
  g.start(false);
  g.mission=campaign;
  g.render();
  const payloadModel=r.model('BOMB_500');
  check(r.gl.getError()===0 && payloadModel.count>=900 &&
    r.opaque.some(item=>payloadModel.items.some(part=>part.mesh===item.mesh)),
    'the detailed FlightGear bomb renders in the external view');
  const nineMark=g.bomberMarkings.get('B17G','nine'), warMark=g.bomberMarkings.get('B24J','war');
  check(nineMark!==warMark && nineMark.meshes.every(mesh=>mesh.count>0 && mesh.texture) &&
    warMark.meshes.every(mesh=>mesh.count>0 && mesh.texture) &&
    r.alpha.some(item=>nineMark.meshes.includes(item.mesh)),
    'the release view paints the matching nose and tail decals on the bomber meshes');
  check(BOMBER_MARKINGS.shoo.portrait && BOMBER_MARKINGS.lace.portrait && BOMBER_MARKINGS.war.portrait &&
    BOMBER_MARKINGS.virginia.side===1 && BOMBER_MARKINGS.ronnie.block,
    'the roster distinguishes portraits, starboard artwork, and lettering-only noses');
  for (let i=0;i<120;i++) campaign.tick(STEP,false,false);
  check(campaign.missionHour>6 && campaign.missionHour<8 && !report.ready,
    'the two-hour time-lapse advances the mission clock smoothly');
  for (let i=0;i<240 && !report.ready;i++) campaign.tick(STEP,false,false);
  check(report.ready && campaign.missionHour===8 && missionClock(24)==='00:00',
    'the mission clock advances exactly two hours and wraps after midnight');
  g.showStageReport();
  check($('stage-title').textContent==='Mission accomplished at wave 10' &&
    $('stage-results').textContent.includes('06:00 → 08:00') &&
    $('stage-results').textContent.includes('58%') && $('stage-formation').textContent.includes('4 bombers · 3 escort fighters'),
    'the new stage window shows the bonus calculation and next formation');
  $('btn-stage-continue').click();
  check(g.state==='play' && !campaign.startNextStage() && campaign.integrity===58 &&
    campaign.wave===11 && campaign.stage===2 && campaign.missionHour===8 &&
    campaign.bombers.length===4 && campaign.escorts.length===3 &&
    campaign.escorts.every(plane=>!oldEscortIds.includes(plane.id)) && campaign.enemies.length===6,
    'stage two restarts the wave pattern with reinforcements and never applies the award twice');
  check(campaign.score===200 && campaign.guns[-1].ammo===600 && turretDisabled(campaign.guns[1]),
    'total score and turret damage carry over while ammunition is replenished');
  check(campaign.rhythm.tapWindow===.09 && close(campaign.nextWave-campaign.time,20),
    'new stages keep campaign difficulty');
  const jetWaves=[];
  for (let stage=1;stage<=10;stage++) {
    campaign.stage=stage;
    const flights=[];
    for (let wave=1;wave<=10;wave++) {
      campaign.wave=(stage-1)*10+wave-1;
      campaign.groups=[]; campaign.radio=[];
      campaign.spawnWave();
      check(campaign.groups.slice(0,2).map(group=>group.members[0].key).sort().join(',').startsWith('BF109,FW190') &&
        campaign.groups.slice(0,2).every(group=>group.members.length===campaign.fightersPerGroup(wave)),
        'jets reinforce both regular piston groups at stage '+stage+' wave '+wave);
      const group=campaign.groups.find(flight=>flight.members[0].key==='ME262');
      if (group) {
        flights.push(group.members.length);
        check(group.members.every(jet=>jet.key==='ME262' && jet.speed>200) &&
          campaign.radio.at(-1).clips.every(clip=>RADIO_VOICES[clip]),
          'jet encounters enter at jet speed with an embedded call');
      }
    }
    jetWaves.push(flights);
  }
  check(jetWaves[0].length===0 && jetWaves[1].join(',')==='1' && jetWaves[2].join(',')==='2' &&
    jetWaves[3].length===2 && jetWaves[5].length===3 && jetWaves[7].length===4 && Math.max(...jetWaves[9])===5,
    'jet encounters start after the first stage and increase in frequency and size');
  const escorts=g.mission.escorts;
  check(escorts.some(plane=>plane.key==='P47D'),'stage two introduces a Thunderbolt');
  campaign.stage=8;
  campaign.formSquadron();
  check(campaign.escorts.filter(plane=>plane.key==='P47D').length>=2 &&
    campaign.escorts.filter(plane=>plane.key==='P38J').length>=2,
    'both added escort types become more frequent in the larger formations');
  const liveries=new Set(), bomberIds=new Set();
  for (let stage=2;stage<=12;stage++) {
    campaign.stage=stage;
    campaign.formSquadron();
    for (const plane of campaign.escorts.filter(plane=>plane.key==='P47D')) liveries.add(plane.livery);
    for (const plane of campaign.wingmen) bomberIds.add(plane.callsign[0]);
  }
  check(P47_LIVERY_ORDER.every(name=>liveries.has(name) && Object.keys(P47_LIVERIES[name].textures).length===3),
    'later stages rotate through all three documented Thunderbolt liveries');
  check([campaign.player,...campaign.wingmen].every(plane=>BOMBER_MARKINGS[plane.callsign[0]]),
    'every bomber has a documented identity and painted markings');
  check(['memphis','journey','alice','classy','strawberry','witchcraft'].every(id=>bomberIds.has(id) &&
    g.bomberMarkings.portraits[id]?.naturalWidth && g.bomberMarkings.decals[id]?.naturalWidth &&
    RADIO_VOICES['bomber-'+id]),'new bomber identities rotate with their portraits, decals and offline radio');
  for (const [stage,wave,key] of [[1,6,'ME410'],[2,3,'FW190D9'],[2,4,'ME163']]) {
    campaign.stage=stage; campaign.wave=(stage-1)*10+wave-1;
    campaign.groups=[]; campaign.radio=[]; campaign.spawnWave();
    check(campaign.groups.some(group=>group.members.every(plane=>plane.key===key)) &&
      campaign.radio.find(call=>call.clips[0]===`contact-${key}`).clips.every(clip=>RADIO_VOICES[clip]),
      'special fighter encounter with offline radio for '+key);
  }
  const jetPass=new Mission(c,sounds,251,CAMPAIGN_RULES);
  jetPass.groups=[];
  jetPass.nextWave=Infinity;
  jetPass.spawnFighterGroup('ME262','jet',1,2);
  const jetFlight=jetPass.groups[0], phases=new Set();
  for (let frame=0;frame<25/STEP && jetPass.groups.length;frame++) {
    jetPass.time+=STEP;
    jetPass.updateFlight(STEP);
    phases.add(jetFlight.stage);
  }
  check(phases.has('egress') && phases.has('leave') && !phases.has('regroup') && !jetPass.groups.length &&
    jetPass.telemetry.enemyTracers>0,'the jet pair fires on one fast pass and exits');
  g.start(true);
  const demoCampaign=g.mission;
  const demoBombCalls=[];
  const demoBombCallDuration=4;
  demoCampaign.sound={...sounds,radioCall(text,{clips}){
    demoBombCalls.push({text,clips,time:demoCampaign.time});
    return demoBombCallDuration;
  }};
  demoCampaign.wave=10;
  demoCampaign.nextWave=0;
  const releasedLoads=new Set();
  for (let i=0;i<2600 && !demoCampaign.stageReport?.ready;i++) {
    demoCampaign.tick(STEP,false,true);
    if (demoCampaign.stageReport?.lastRelease) {
      const {bomber,count}=demoCampaign.stageReport.lastRelease;
      releasedLoads.add(bomber.key+':'+count);
    }
  }
  g.frame(0); g.frame(20);
  check(g.state==='hangar' && demoCampaign.stage===1 && demoCampaign.wave===10 &&
    releasedLoads.has('B17G:12') && releasedLoads.has('B24J:8'),
    'demo returns to hangar after every surviving bomber releases its load in wave ten');
  check(demoBombCalls.length===demoCampaign.stageReport.bombers.length &&
    demoBombCalls.every(({text,clips})=>text.endsWith('bombs away!') &&
      clips[1]==='bombs-0' && clips.every(clip=>RADIO_VOICES[clip])) &&
    demoCampaign.time>=demoBombCalls.at(-1).time+demoBombCallDuration,
    'the demo plays every bombs-away call and waits for the last recording before returning to the hangar');

  const demo=new Mission(c,sounds,281), modes=new Set(), targets=new Set();
  let enemyTracers=0, escortTracers=0, concurrent=false;
  for(let i=0;i<120*540 && demo.integrity;i++) {
    demo.tick(STEP,false,true);
    demo.escorts.forEach(a=>modes.add(a.mode));
    demo.groups.forEach(a=>targets.add(a.target.id));
    enemyTracers=demo.telemetry.enemyTracers;
    escortTracers=demo.telemetry.escortTracers;
    concurrent ||= new Set(demo.bullets.filter(shot=>shot.team==='player').map(shot=>shot.station)).size>1;
    if (demo.wave>=4 && demo.kills && demo.telemetry.missed && modes.size===3 && targets.size===3 &&
        demo.telemetry.wingHits && enemyTracers && escortTracers && concurrent &&
        GUN_POSTS.every(side=>demo.guns[side].belt)) break;
  }
  check(demo.kills>0 && demo.telemetry.playerHits>0 && demo.telemetry.missed>0,
    'demo hits and misses '+JSON.stringify({kills:demo.kills,escortKills:demo.escortKills,...demo.telemetry}));
  const chinRounds=demo.guns[CHIN_POST].belt, ballRounds=demo.guns[BALL_POST].belt;
  check(chinRounds>0,'demo fires the Bendix during normal play');
  check(ballRounds>0,'demo fires the ventral Sperry during normal play');
  check(GUN_POSTS.every(side=>demo.guns[side].belt>0),'AI fires every station in demo');
  check(concurrent,'different AI turrets have rounds in flight at the same time');
  check(demo.wave>=4 && modes.size===3,'progressive groups and escort state changes');
  check(targets.size===3 && demo.telemetry.wingHits>0,'all bombers attacked');
  check(enemyTracers>0 && escortTracers>0,'fighters actually fire both tracer types');
  check(sounds.lines.some(line=>CELEBRATIONS.some(c=>line===c[0])),'kill callout');
  check(!demo.cross && demo.side===1,'demo crews operate in place');

  // Read real WebGL pixels through the starboard window for both colors.
  g.crt=false;
  g.start(false,true);
  const normalHud=g.drawHud;
  let tutorialPanels=0;
  g.drawHud=function(panels,...args) {
    tutorialPanels=panels.length;
    return normalHud.call(this,panels,...args);
  };
  g.mission.tick(STEP);
  g.render();
  check(tutorialPanels===1 && r.gl.getError()===0,'tutorial renders in one window');
  g.drawHud=normalHud;
  g.start(false);
  const m=g.mission, base=m.player.pos;
  for (const [w,h,touch] of [[1152,720,false],[390,844,true]]) {
    const demoPanels=stationLayout(w,h,false);
    const playPanels=stationLayout(w,h,touch,CHIN_POST);
    check(demoPanels.map(p=>p.side).join() === [1,CHIN_POST,-1,DORSAL_POST,0,BALL_POST].join() &&
      playPanels.every((p,i)=>p.side===demoPanels[i].side),'station numbering matches in the demo and play');
    const focus=playPanels.find(p=>p.side===CHIN_POST);
    check(demoPanels.every(p=>p.w===demoPanels[0].w && p.h===demoPanels[0].h) &&
      playPanels.filter(p=>p.side!==CHIN_POST).every(p=>p.h*p.w<focus.h*focus.w*.35) &&
      playPanels.every(p=>p.x>=0 && p.x+p.w<=w && p.y>=0 && p.y+p.h<h),
      'the selected station alone is enlarged in desktop and mobile play');
  }
  const zoomRoot=modelMatrix(m.player,[0,0,0]), zoomCamera=g.camera(zoomRoot);
  const aim=V.unit(V.sub(zoomCamera.reticle,zoomCamera.eye));
  const zoomContact=(range,angle=0)=>{
    const right=V.unit(V.cross(zoomCamera.up,aim));
    const ray=V.add(V.scale(aim,Math.cos(angle)),V.scale(right,Math.sin(angle)));
    const position=V.add(zoomCamera.eye,V.scale(ray,range));
    return [{plane:{id:'zoom-test'},position}];
  };
  const manualZoom=g.stationZoom[m.side];
  const fov=(range,angle=0,dt=.1)=>g.stationFieldOfView(m.side,zoomRoot,zoomCamera,zoomContact(range,angle),dt);
  check(close(fov(551),FOV) && close(fov(549,radians(5)),FOV),'zoom waits for range and alignment');
  const firstZoom=fov(549);
  check(firstZoom<FOV && manualZoom.level<AUTO_ZOOM && fov(430,radians(5))<firstZoom,
    'zoom eases in and holds an aligned contact without flicker');
  fov(549);
  check(close(manualZoom.level,3.5),'zoom reaches 3.5× after exactly 300 ms');
  const zoomed=manualZoom.level;
  fov(430,radians(8));
  check(manualZoom.level<zoomed && manualZoom.level>1,'zoom eases out after the target leaves the reticle');
  fov(551);
  check(manualZoom.level>1 && close(fov(551),FOV),'zoom out returns to the default in 300 ms');
  fov(549,0,.15);
  const halfway=manualZoom.level;
  fov(551,0,0);
  check(close(manualZoom.level,halfway) && fov(551,0,.15)<FOV && close(fov(551,0,.15),FOV),
    'reversing the transition keeps the current magnification and eases out');
  const groups=m.groups;
  const onReticle=(side,id)=>{
    const camera=g.camera(zoomRoot,side);
    const direction=V.unit(V.sub(camera.reticle,camera.eye));
    const position=V.add(base,V.add(camera.eye,V.scale(direction,430)));
    return aircraft(id,'FW190',position,0,0);
  };
  const tailZoomContact=onReticle(0,'AI-tail-zoom'), playerZoomContact=onReticle(1,'starboard-zoom');
  m.groups=[{members:[tailZoomContact,playerZoomContact]}];
  const originalDrawHud=g.drawHud;
  let views;
  g.drawHud=function(panels,...args) {
    views=panels;
    originalDrawHud.call(this,panels,...args);
  };
  g.render(.3);
  check(close(g.stationZoom[0].level,3.5) && g.stationZoom[0].target===tailZoomContact.id &&
    close(manualZoom.level,3.5) && manualZoom.target===playerZoomContact.id,
    'manual and AI panels zoom independently, including through the Cheyenne glass');
  check([0,1].every(side=>{
    const contact=views.find(panel=>panel.side===side).contact;
    return contact?.hostile && contact.name==='Fw 190' && contact.range===450;
  }), 'visual contact cue identifies the visible aircraft and estimates its range in each panel');
  m.groups=[{members:[tailZoomContact]}];
  g.state='demo';
  g.render(.3);
  check(close(g.stationZoom[0].level,3.5) && close(manualZoom.level,1),
    'the demo also zooms the AI panels independently');
  check(!views.find(panel=>panel.side===1).contact?.hostile,
    'contact cue does not report an enemy outside that panel');
  const demoFocus=views.find(panel=>panel.side===m.side);
  check(views.length===6 && views.filter(panel=>panel!==demoFocus).every(panel=>panel.w*panel.h<demoFocus.w*demoFocus.h*.35),
    'the demo renders one focused view and five smaller previews');
  g.drawHud=originalDrawHud;
  g.state='play';
  m.groups=groups;
  for (const zoom of Object.values(g.stationZoom)) Object.assign(zoom,{level:1,move:null,target:null});
  const fighterSounds=[];
  m.sound={...sounds,playFighterShot(distance,pan,doppler){fighterSounds.push({distance,pan,doppler});}};
  const dot=(x,y,z)=>V.add(base,[x,y,z]);
  const inbound=aircraft('tracer-enemy','BF109',dot(150,0,8),-Math.PI/2,148);
  const outbound=aircraft('tracer-escort','P51D',dot(72,3,-9),Math.PI/2,148);
  const targetA=aircraft('aim-a','B17G',dot(2,0,8),0,0);
  const targetB=aircraft('aim-b','FW190',dot(230,3,-9),0,0);
  m.pilotShot(inbound,targetA,'enemy');
  m.pilotShot(outbound,targetB,'escort');
  check(fighterSounds.length===2 && fighterSounds[0].distance>fighterSounds[1].distance &&
    fighterSounds.every(shot=>Number.isFinite(shot.pan) && Math.abs(shot.pan)<=1) &&
    fighterSounds[0].doppler>1 && fighterSounds[1].doppler<1,
    'enemy and escort shots include spatial audio and approach/recession Doppler');
  m.sound=g.sound;
  m.updateProjectiles(.08);
  g.render();
  const gl=r.gl, pixels=new Uint8Array(g.canvas.width*g.canvas.height*4);
  gl.readPixels(0,0,g.canvas.width,g.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let orange=0, blue=0;
  for(let i=0;i<pixels.length;i+=4) {
    const [red,green,b]=pixels.subarray(i,i+3);
    if(red>236 && green>65 && green<170 && b<70) orange++;
    if(b>244 && red<163 && green>185) blue++;
  }
  check(orange>=2 && blue>=2,'rendered fighter tracer pixels in the smaller views '+orange+'/'+blue);
  $('language-control').click();
  check(g.language==='pt-BR' && document.documentElement.lang==='pt-BR' &&
    $('btn-start').textContent.includes('INICIAR COMBATE') &&
    localStorage.getItem('b17-gunner-language')==='pt-BR','Brazilian Portuguese remains available and is saved');
  const hudText=[];
  const fill=g.ctx.fillText.bind(g.ctx);
  g.ctx.fillText=(text,...args)=>{hudText.push(text);fill(text,...args);};
  m.player.yaw=radians(-21);
  g.render();
  g.ctx.fillText=fill;
  check(hudText.some(label=>label.includes('PONTOS 0')),'live score on HUD');
  check(hudText.includes(String(Math.round(m.flightInstruments.indicatedMph))),'digital IAS is visible on the dial');
  check(['VEL. IND.','MPH','339° T','1000 PÉS/MIN','ATITUDE','BUSCANDO ALVO','VOCÊ','CALOR 0%','PLANTA','PERFIL','RADAR','1 km','INIMIGO','CAÇA AL.','BOMB. AL.']
    .every(label=>hudText.includes(label)), 'Portuguese HUD, radar legend, instruments and reticle');
  check(hudText.filter(label=>label==='IA').length===5 && hudText.filter(label=>label==='VOCÊ').length===1,
    'six player and AI panels');
  const plane={pos:[10,1000,20],yaw:radians(90)};
  const above=radarPlot(plane,{pos:[510,1450,20]},108,39);
  const below=radarPlot(plane,{pos:[10,550,-480]},108,39);
  const edge=radarPlot(plane,{pos:[1010,1450,20]},108,39);
  const distant=radarPlot(plane,{pos:[1011,1000,20]},108,39);
  check(close(above.x,0) && close(above.y,-19.5) && above.lift>0 &&
    close(below.x,54) && close(below.y,0) && below.lift<0 && close(edge.y,-39) && distant===null,
    'radar plots bearing and signed altitude within one kilometer horizontally');
  const smallAbove=radarPlot(plane,{pos:[10,1050,20]},108,39);
  const smallBelow=radarPlot(plane,{pos:[10,950,20]},108,39);
  check(smallAbove.lift>7.8 && smallBelow.lift< -7.8 &&
    above.y-above.lift>=-58 && below.y-below.lift<=54,
    'radar emphasizes small altitude differences and compresses high contacts within the panel');
  $('language-control').click();
  check(document.title==='B-17 Gunner 1944' && document.documentElement.lang==='en' &&
    $('btn-demo').textContent==='AI DEMO [A]' && $('touch-switch').textContent.includes('SWITCH STATION'),
    'English interface and game name');
  hudText.length=0;
  g.ctx.fillText=(text,...args)=>{hudText.push(text);fill(text,...args);};
  m.call={en:'English sample',pt:'Exemplo em português'};
  m.radioUntil=m.time+1;
  m.rhythm.shotSide=m.side;
  const sightCamera=g.camera(modelMatrix(m.player));
  m.rhythm.shotMarker={aim:V.add(sightCamera.eye,V.scale(sightCamera.forward,180))};
  const activeView=stationLayout(innerWidth,innerHeight,false,m.side)[0];
  const originalArc=g.ctx.arc;
  const originalRotate=g.ctx.rotate;
  const threatArrowAngles=[];
  let projectedShot=false;
  m.rhythm.threat={eta:0};
  g.ctx.rotate=function(angle) {
    threatArrowAngles.push(angle);
    return originalRotate.call(this,angle);
  };
  g.ctx.arc=function(x,y,radius,...args) {
    if(radius===clamp(Math.min(activeView.w,activeView.h)*.085,20,44) &&
        Math.abs(x-activeView.w/2)<10 && Math.abs(y-activeView.h/2)<10) projectedShot=true;
    return originalArc.call(this,x,y,radius,...args);
  };
  g.render();
  g.ctx.arc=originalArc;
  g.ctx.rotate=originalRotate;
  m.rhythm.threat=null;
  check(threatArrowAngles.filter(angle=>close(angle,-Math.PI/2)).length>=2 &&
    threatArrowAngles.filter(angle=>close(angle,Math.PI/2)).length>=2,
    'imminent threat arrows converge on twelve and six');
  check(projectedShot && hudText.includes('ON BEAT') && m.rhythm.shotSide===null,
    'the firing cue projects the world-space aim point and lasts one render');
  const forward=V.scale(sightCamera.forward,610);
  const right=V.unit(V.cross(sightCamera.up,sightCamera.forward));
  const threatAt=(id,lateral,target,eta)=>{
    const pos=V.add(sightCamera.eye,V.add(forward,V.scale(right,lateral)));
    const threat=aircraft(id,'BF109',pos,0,140);
    threat.threat={eta,target};
    return threat;
  };
  const wingThreat=threatAt('wing-threat',-100,m.wingmen[0].id,1);
  const escortThreat=threatAt('escort-threat',100,m.escorts[0].id,0);
  const farThreat=threatAt('offscreen-threat',2500,m.escorts[0].id,0);
  const originalGroups=m.groups, originalTriangles=g.drawAimTriangles;
  const warningTriangles=[];
  m.groups=[{members:[wingThreat,escortThreat,farThreat]}];
  g.drawAimTriangles=function(x,y,radius,urgency,color,size) {
    if (size===.65) warningTriangles.push({radius,urgency});
    originalTriangles.call(this,x,y,radius,urgency,color,size);
  };
  g.render();
  g.drawAimTriangles=originalTriangles;
  m.groups=originalGroups;
  check(warningTriangles.length===2 && warningTriangles[0].radius>warningTriangles[1].radius &&
    warningTriangles[1].urgency===1,
    'visible attacks on a wing bomber and an escort get closing triangles in the active view '+JSON.stringify(warningTriangles));
  g.ctx.fillText=fill;
  check(hudText.some(label=>label.includes('SCORE 0')) && ['AIR SPEED','ATTITUDE','HOSTILE','ALLY FTR','ALLY BMB','English sample']
    .every(label=>hudText.includes(label)) && !hudText.includes(m.call.pt),'English HUD and radio captions');
  $('language-control').click();
  const diagram=document.createElement('canvas'); diagram.width=400; diagram.height=420;
  const ink=diagram.getContext('2d'), scale=.81, diagramX=400-14-160*scale;
  const sample=([x,y])=>ink.getImageData(Math.round(diagramX+x*scale),Math.round(80+y*scale),1,1).data[0];
  for (const active of GUN_POSTS) {
    ink.clearRect(0,0,400,420);
    drawStationDiagram(ink,g.damageViews,active,400,80,420,UI['pt-BR']);
    for (const marker of STATION_DIAGRAM) {
      check((sample(marker.plan)>230)===(marker.side===active) &&
        (sample(marker.profile)>230)===(marker.side===active),'both diagrams highlight only the active post');
    }
  }
  ink.clearRect(0,0,400,420);
  drawStationDiagram(ink,g.damageViews,null,400,80,420,UI.en,scale,diagramX,[damageMark],damageMark.time+2);
  const [hitX,hitY,hitZ]=damageMark.point;
  const redMark=(ctx,x,y)=>{
    const patch=ctx.getImageData(Math.floor(x)-1,Math.floor(y)-1,3,3).data;
    return patch.some((red,i)=>i%4===0 && red>225 && patch[i+1]<135);
  };
  const diagramMark=(x,y)=>redMark(ink,diagramX+x*scale,80+y*scale);
  check(diagramMark(80+hitX*3.86,55-(hitZ-4)*4.40) && diagramMark(80+(hitZ-4)*6.28,141-hitY*4.30),
    'enemy damage remains visible after the flash in both orthographic views');
  const mounted=r.opaque.filter(i=>i.mesh===c.rearSight);
  const posts=r.opaque.filter(i=>i.mesh===c.frontSight);
  check(mounted.length===2 && posts.length===2 && mounted.every((item,j)=>item.matrix===posts[j].matrix),
    'rear ring and front post share both gun poses');
  m.guns[1].yaw=radians(13); m.guns[1].recoil=.035;
  g.render();
  const moved=r.opaque.find(i=>i.mesh===c.rearSight);
  check(moved.matrix.some((v,j)=>v!==mounted[0].matrix[j]),'physical ring moves with gun');
  const viewRoot=attitude(.23,-.04,.07,[1,2,3]);
  for (const side of GUN_POSTS) {
    m.side=side;
    const angles=isSperryPost(side)
      ? [[0,POST_REST_PITCH[side],0],[2.4,POST_LIMITS[side][1][side===BALL_POST?0:1],.035]]
      : [[0,0,0],[.17,-.18,.035],[-.20,.20,.017]];
    for (const [yaw,pitch,recoil] of angles) {
      Object.assign(m.guns[side],{yaw,pitch,recoil});
      m.viewCommand=[yaw,pitch];
      const camera=g.camera(viewRoot), barrel=c.gun(c.get(side),yaw,pitch,recoil);
      const pose=side===0
        ? c.tailSightPose(c.tail.map(station=>c.gun(station,yaw,pitch,recoil).mount))
        : barrel.bore;
      const ray=point=>V.unit(V.sub(point,camera.eye));
      const onAxis=point=>V.length(V.sub(ray(point),camera.forward))<1e-5;
      const aligned=isSperryPost(side)
        ? Math.abs(V.dot(camera.forward,camera.up))<1e-5
        : side===CHIN_POST
        ? onAxis(transform(viewRoot,CHIN_SIGHT_CENTER))
        : (side===0?[TAIL_REFLECTOR]:[WAIST_REAR_SIGHT,WAIST_FRONT_SIGHT])
          .every(point=>onAxis(transform(viewRoot,transform(pose,point))));
      check(onAxis(camera.reticle) && aligned,
        'eye, physical sight and virtual reticle share an axis '+side);
      const muzzle=transform(viewRoot,barrel.muzzle);
      check(V.dot(ray(muzzle),camera.up)<V.dot(camera.forward,camera.up),'barrel stays below the sight '+side);
    }
  }
  for (const [from,to] of [[1,CHIN_POST],[CHIN_POST,0],[1,0],[0,-1],[1,DORSAL_POST],[DORSAL_POST,BALL_POST],[BALL_POST,-1]]) {
    m.side=from;
    m.viewCommand=[0,0];
    const original=g.camera(viewRoot);
    m.beginCross(false,to);
    check(m.cross.duration===1,'all turret fades last one second');
    m.cross.elapsed=.25;
    const outgoing=g.camera(viewRoot);
    check(close(outgoing.fade,.5) && V.length(V.sub(outgoing.eye,original.eye))<1e-6,
      'nose and tail transfers fade the stationary outgoing view');
    m.cross.elapsed=.5;
    const covered=g.camera(viewRoot,to);
    m.cross.elapsed=.75;
    const incoming=g.camera(viewRoot,to);
    check(close(covered.fade,1) && close(incoming.fade,.5) &&
      V.length(V.sub(outgoing.eye,incoming.eye))>1 && V.length(V.sub(covered.eye,incoming.eye))<1e-6,
      'nose and tail transfers switch camera only under full black');
    m.cross=null;
  }
  m.side=0;
  const isTailReceiver=name=>/^Tail_(left|right)_receiver$/.test(name);
  const receivers=c.interior.items.filter(i=>isTailReceiver(i.name));
  const queueModel=r.queueModel;
  r.queueModel=function(asset,root,time,options) {
    const isolated=asset===c.interior ? {...options,filter:isTailReceiver} : options;
    return queueModel.call(this,asset,root,time,isolated);
  };
  g.render();
  r.queueModel=queueModel;
  const drawnReceivers=r.opaque.filter(i=>receivers.some(part=>part.mesh===i.mesh));
  check(new Set(receivers.map(part=>part.name)).size===2 && drawnReceivers.length===receivers.length,
    'both Cheyenne receivers stay visible below the sight');
  const tailCamera=g.camera(viewRoot,0);
  const tailVP=multiply(projection(1),viewMatrix(tailCamera.eye,tailCamera.forward,tailCamera.up));
  const clearBelow=-Math.tan(3*RING_RAD+.01)/Math.tan(FOV/2);
  for (const {mesh,matrix} of drawnReceivers) {
    for (let i=0;i<mesh.positions.length;i+=3) {
      const point=project(tailVP,transform(matrix,mesh.positions.subarray(i,i+3)));
      check(point && point[1]<clearBelow,
        'Cheyenne receiver clears the reticle and the view directly beneath it');
    }
  }
  const horizon=document.createElement('canvas');
  horizon.width=horizon.height=100;
  const face=horizon.getContext('2d');
  face.translate(50,50);
  const color=(x,y)=>face.getImageData(50+x,50+y,1,1).data[0];
  horizonDial(face,0,.30);
  check(color(31,0)>color(-31,0),'bank moves horizon opposite the aircraft');
  horizonDial(face,.20,0);
  const ascent=color(31,8);
  horizonDial(face,-.20,0);
  check(ascent<color(31,8),'pitch moves horizon beneath the aircraft when climbing');
  const model=document.createElement('canvas');
  model.width=150; model.height=130;
  const modelInk=model.getContext('2d');
  const modelPixels=pose=>{
    drawAttitudeModel(modelInk,g.damageViews,{yaw:0,pitch:0,roll:0,...pose},0,0,150,130,'ATITUDE');
    return new Uint32Array(modelInk.getImageData(0,0,150,130).data.buffer);
  };
  const levelModel=modelPixels({});
  for (const [axis,angle] of [['yaw',20],['roll',18],['pitch',8]]) {
    const tilted=modelPixels({[axis]:radians(angle)});
    check(tilted.filter((pixel,i)=>pixel!==levelModel[i]).length>100,'3D bomber responds to '+axis);
  }
  const finPart=c.structure.parts.find(part=>part.name==='Exterior_fin');
  let finLeaf=finPart.tree;
  while (!finLeaf.triangles) {
    finLeaf=finLeaf.left.max[1]>finLeaf.right.max[1]?finLeaf.left:finLeaf.right;
  }
  const {a:finVertex,e:finEdgeA,f:finEdgeB}=finLeaf.triangles[0];
  const finMark={point:V.add(finVertex,V.scale(V.add(finEdgeA,finEdgeB),1/3)),time:damageMark.time};
  for (const roll of [0,radians(18)]) {
    const pose={yaw:0,pitch:0,roll};
    const baseline=modelPixels(pose);
    drawAttitudeModel(modelInk,g.damageViews,pose,0,0,150,130,'ATITUDE',[damageMark,finMark],damageMark.time+2);
    const view=multiply(SCHEMATIC_CAMERA,modelMatrix({...pose,pos:[0,0,0]}));
    const modelScale=Math.min(142,116*1.2)/32;
    for (const mark of [damageMark,finMark]) {
      const [x,y]=transform(view,V.sub(mark.point,[0,0,4]));
      check(redMark(modelInk,75+x*modelScale,72-y*modelScale),'wing and fin marks rotate with the attitude model');
    }
    const marked=new Uint32Array(modelInk.getImageData(0,0,150,130).data.buffer);
    check(marked.every((pixel,i)=>baseline[i]!==0xff182010 || pixel===baseline[i]),
      'impact dots stay inside the attitude model silhouette');
  }
  const skyAt=(world,hangar=false,forward=V.unit([.3,-.85,.2]),lighting=DAYLIGHT)=>{
    r.begin([0,0,0],forward,UP,false,0,hangar,null,false,world,lighting);
    const patch=new Uint8Array(72*72*4);
    gl.readPixels(Math.floor(g.canvas.width/2)-36,Math.floor(g.canvas.height/2)-36,72,72,gl.RGBA,gl.UNSIGNED_BYTE,patch);
    return patch;
  };
  const clouds=skyAt([0,5150,0]), movedClouds=skyAt([1500,5150,1200]);
  const shifted=clouds.filter((value,i)=>Math.abs(value-movedClouds[i])>8).length;
  check(shifted>clouds.length*.08 && skyAt([0,5150,0]).every((value,i)=>value===clouds[i]),
    'procedural clouds have detail, world parallax and a stable appearance across renders');
  const hangarSky=skyAt([0,5150,0],true);
  check(skyAt([1500,5150,1200],true).every((value,i)=>value===hangarSky[i]),
    'hangar background is independent of the flight sky');
  const skyColor=(hour,forward)=>{
    const pixel=skyAt([0,5150,0],false,forward,solarLighting(hour));
    const center=(36*72+36)*4;
    return Array.from(pixel.slice(center,center+3));
  };
  const dawn=solarLighting(6), dusk=solarLighting(18);
  const dawnGlare=skyColor(6,V.unit([1,.06,0]));
  const awayFromDawn=skyColor(6,V.unit([-1,.06,0]));
  const duskGlare=skyColor(18,V.unit([-1,.06,0]));
  check(dawn.direction[0]>.99 && dusk.direction[0]<-.99 &&
    skyColor(6,dawn.direction)[0]===255 && dawnGlare[0]>awayFromDawn[0]+70 &&
    duskGlare[0]>duskGlare[2]+65,
    'the visible sun and warm directional glare move from east at sunrise to west at sunset');
  const zenith=V.unit([0,1,.1]);
  check(skyColor(0,zenith)[2]<skyColor(12,zenith)[2]*.3,
    'the sky darkens after sunset');
  g.mission=points;
  g.finish();
  const summary=$('go-stats').innerText;
  check(summary.includes('PERDAS · ALA 1 · ESCOLTA 1') && summary.includes('ABATES +100 · ACERTOS +75') && summary.includes('PENALIDADES −300') &&
    summary.includes('PONTOS -125'),'score breakdown on mission over');
  const far=aircraft('far','FW190',V.add(points.player.pos,[720,0,0]),0,135);
  far.hp=2; far.spawnWave=1;
  points.groups[0].members.push(far);
  shot(far,'player',2);
  check(far.hp>0 && far.hp<1 && points.kills===1 && points.hitPoints===125,
    'two long-range hits still score while the fighter survives');
  shot(far,'player');
  check(far.hp===0 && points.kills===2,'additional long-range hit can down the fighter');
  g.hangar();

  return {models,measured,hits,measuredFlight,escort,tracerPixels:{orange,blue},
    overheat:{seconds:heatAt,cooldown:cooledAfter,alarms:alarms.length},
    jams:{tested:jammed.telemetry.jams,cleared:!jamGun.jam},
    caseAnimation:{beltMidpoint:midway,bounced},
    formation:{peakBank,steepest,formationError,minSpacing,cruiseIndicated,minIndicated,maxIndicated,
      fastestRoll,fastestPitch,recoveryClimb},
    demo:{wave:demo.wave,kills:demo.kills,escortKills:demo.escortKills,score:demo.score,
      time:Math.round(demo.time),targets:[...targets],ballRounds,...demo.telemetry}};
}"""

CONTROLS = r"""() => {
  const g=positionFiring;
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const renderHangar=g.render.bind(g);
  let now=0;
  g.render=()=>{}; // The core run already exercises WebGL, this drives synthetic wall time.
  const tick=ms=>{now+=ms;g.frame(now);};
  tick(0); tick(19999);
  check(g.state==='hangar','early idle demo');
  window.dispatchEvent(new Event('pointermove'));
  tick(1000);
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});
  document.dispatchEvent(new Event('visibilitychange'));
  tick(42000);
  check(g.state==='hangar' && g.idle===1,'hidden time counted');
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});
  document.dispatchEvent(new Event('visibilitychange'));
  tick(0); tick(18999);
  check(g.state==='hangar','early visible idle demo');
  tick(1);
  check(g.state==='demo','20 second demo');
  const key=(type,code)=>window.dispatchEvent(new KeyboardEvent(type,{code,cancelable:true}));
  key('keydown','KeyH'); key('keydown','KeyA');
  check(g.state==='demo','A starts the demo in the hangar');
  key('keydown','KeyH'); $('btn-demo').click();
  check(g.state==='demo','demo button');
  key('keydown','KeyH');
  g.select('FW190');
  key('keydown','ArrowRight');
  check(g.key==='BF109','right arrow selects the next hangar model');
  key('keydown','ArrowUp'); key('keydown','ArrowLeft');
  check(g.key==='B24J','previous arrows wrap through hangar models');
  key('keydown','KeyN');
  check(g.hangarMarking()[0]==='classy' && $('btn-nose-art').textContent.includes('Classy Chassy'),
    'N cycles the bomber nose art and labels the selected aircraft');
  $('btn-nose-art').click();
  renderHangar();
  const witchcraft=g.bomberMarkings.get('B24J','witchcraft');
  check(g.hangarMarking()[0]==='witchcraft' && g.renderer.alpha.some(item=>witchcraft.meshes.includes(item.mesh)),
    'the nose art button applies the selected markings to the hangar model');
  key('keydown','ArrowDown');
  check($('btn-nose-art').hidden,'the nose art control is available only for bombers');
  const livery=g.hangarLivery();
  key('keydown','KeyC'); key('keydown','KeyL');
  check(g.key==='FW190' && g.cockpitOrbit && g.hangarLivery()!==livery,'C and L use the hangar controls');
  key('keydown','KeyC'); key('keydown','KeyL');
  key('keydown','Space');
  check(g.state==='tutorial','Space starts the game from the hangar');
  key('keyup','Space');
  g.canvas.click();
  check(g.state==='play' && !g.keys.has('Space'),'a click completes the tutorial without firing');
  g.hangar();
  g.canvas.click();
  check(g.state==='tutorial','a click on the aircraft view starts the game');
  key('keydown','Space'); key('keyup','Space');
  check(g.state==='play' && !g.keys.has('Space'),'Space completes the tutorial without firing');
  g.hangar();
  $('btn-start').click();
  check(g.state==='tutorial','starting combat opens the tutorial');
  for(let i=0;i<65;i++) tick(125);
  check(g.state==='play' && g.mission.score===0 && g.mission.ammo===600,'tutorial leads into a clean mission');
  g.start(false);
  const m=g.mission;
  check(m.rhythm instanceof RhythmFire && m.rhythm.tapWindow===.09 && m.nextWave===20,
    'combat starts with campaign timing and reinforcements');
  m.rhythm=null; // Exercise the physical input bindings independently of the beat.
  m.groups=[]; m.nextWave=1000;
  const first=stationLayout(innerWidth,innerHeight,false,m.side)[0];
  g.canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',
    clientX:first.x+first.w*.55,clientY:first.y+first.h*.5,bubbles:true}));
  check(m.command[0]>0,'mouse fallback');
  const initial=m.command[0];
  Object.defineProperty(document,'pointerLockElement',{configurable:true,value:g.canvas});
  g.canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',movementX:-17,bubbles:true}));
  check(m.command[0]<initial,'locked mouse relative movement');
  delete document.pointerLockElement;
  key('keydown','KeyA'); tick(60); key('keyup','KeyA');
  check(m.command[0]<initial,'keyboard aim');
  key('keydown','Space');tick(90);key('keyup','Space');
  check(m.ammo<600,'keyboard fire');
  key('keydown','KeyQ');
  check(m.cross,'Q');
  for(let i=0;i<16;i++)tick(125);
  check(!m.cross && m.side===-1,'cross at 8 simulated FPS');
  for (const [digit,side] of [[2,CHIN_POST],[3,-1],[5,0]]) {
    key('keydown','Digit'+digit); key('keyup','Digit'+digit);
    check(m.side===side && !m.cross,'number key jumps to the matching station '+digit);
  }
  const portPanel=stationLayout(innerWidth,innerHeight,false,m.side).find(panel=>panel.side===-1);
  g.canvas.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'mouse',button:0,
    clientX:portPanel.x+20,clientY:portPanel.y+10,bubbles:true}));
  check(m.side===-1 && !g.mouseFire,'click another pane selects without firing');

  const buttons=Array.from({length:17},()=>({pressed:false,value:0}));
  const device={buttons,axes:[.8,0],connected:true,index:0,mapping:'standard'};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[device]});
  const before=m.command[0];
  tick(125);
  check(m.command[0]>before,'left gamepad stick');
  device.axes[0]=0; m.command=[0,0];
  const previousAmmo=m.ammo;
  buttons[6].value=.7;
  tick(125);
  check(m.ammo<previousAmmo,'LT');
  const afterLeft=m.ammo;
  buttons[6].value=0; buttons[7].pressed=true;
  tick(SHOT_INTERVAL*1000);
  check(m.ammo<afterLeft,'RT');
  device.connected=false;
  const afterRight=m.ammo;
  tick(125);
  check(!g.padFire && m.ammo===afterRight,'gamepad disconnect stopped fire');
  device.connected=true; buttons[7].pressed=false;
  for (const [button,side] of [[0,1],[1,CHIN_POST],[2,-1],[3,DORSAL_POST],[5,0],[4,BALL_POST]]) {
    buttons[button].pressed=true;
    g.pollGamepad(.05);
    check(m.side===side && !m.cross,'gamepad selects the matching station '+button);
    const other=side===1?-1:1;
    g.jumpToPost(other);
    g.pollGamepad(.05);
    check(m.side===other,'holding a station button does not select again '+button);
    buttons[button].pressed=false;
    g.pollGamepad(.05);
  }
  const originalGroups=m.groups, attitudeRoot=modelMatrix(m.player);
  const targets=[[0,16,-245],[-82,-470,-100],[105,-510,75],[-80,-550,90]];
  m.groups=[{members:targets.map((position,i)=>aircraft('pad-threat-'+i,'FW190',transform(attitudeRoot,position),0,0))}];
  buttons[10].pressed=true;
  g.pollGamepad(.05);
  check(m.side===0,'left-stick click selects the tail station for the closest visible enemy');
  buttons[10].pressed=false;
  buttons[11].pressed=true;
  g.pollGamepad(.05);
  check(m.side===BALL_POST,'right-stick click selects the ball turret for the largest visible group');
  buttons[11].pressed=false;
  g.pollGamepad(.05);
  m.guns[BALL_POST].directHits=TURRET_HIT_LIMIT;
  g.jumpToPost(1);
  buttons[11].pressed=true;
  g.pollGamepad(.05);
  check(m.side===0,'smart gamepad selection skips the disabled ball turret');
  buttons[11].pressed=false;
  g.pollGamepad(.05);
  m.guns[BALL_POST].directHits=0;
  m.groups=originalGroups;
  g.jumpToPost(1);

  const affected=m.guns[m.side];
  affected.jam='release';
  key('keydown','Space');
  key('keyup','Space');
  key('keydown','KeyQ');
  key('keyup','KeyQ');
  check(affected.jam==='switch' && m.cross,'Q sees a trigger release between rendered frames');
  for(let i=0;i<16;i++)tick(125);
  key('keydown','KeyQ');
  key('keyup','KeyQ');
  for(let i=0;i<16;i++)tick(125);
  check(!affected.jam,'keyboard return clears the jam');

  m.damageStructure(100,{name:'test'},'enemy'); tick(125);
  check(g.state==='over' && $('gameover-screen').style.display==='flex','mission over');
  $('btn-go-retry').click();
  check(g.state==='tutorial','retry opens the tutorial');
  key('keydown','Enter');
  check(g.state==='play' && g.mission.integrity===100 && g.mission.ammo===600 && g.mission.score===0,'retry');

  for (const [index,button] of buttons.entries()) {
    g.start(true);
    button.pressed=true;
    tick(125);
    check(g.state==='hangar','gamepad button exits demo '+index);
    tick(125);
    check(g.state==='hangar','holding the button does not start a mission '+index);
    button.pressed=false;
    tick(125);
    button.pressed=true;
    tick(125);
    check(g.state==='tutorial','fresh gamepad press opens the tutorial '+index);
    tick(125);
    check(g.state==='tutorial','holding the start button does not skip the tutorial '+index);
    button.pressed=false;
    tick(125);
    button.pressed=true;
    tick(125);
    check(g.state==='play' && g.mission.side===1 && g.mission.ammo===600,
      'fresh gamepad press skips without firing or switching post '+index);
    tick(125);
    check(g.mission.ammo===600,'holding a start trigger does not fire '+index);
    button.pressed=false;
    tick(125);
    if (index===6 || index===7) {
      g.mission.rhythm=null;
      button.pressed=true;
      tick(125);
      check(g.mission.ammo<600,'trigger fires after release and new press '+index);
      button.pressed=false;
      tick(125);
    }
  }

  Object.defineProperty(window,'speechSynthesis',{configurable:true,get(){
    throw Error('Browser speech should not be used for radio');
  }});
  const sound=new SoundEngine();
  sound.createNoiseBuffer=()=>{throw Error('The radio should never generate static');};
  sound.init();
  $('voice-control').click();
  check(!g.sound.voice && $('voice-control').textContent==='VOZ: DESL.','voice button');
  sound.setVoice(false);
  check(sound.radioCall('You got him!',{clips:['kill-1']})===0,'voice off skips radio playback');
  sound.endRadio();
  sound.ctx.close();
  return 'hangar, demo timers, keyboard, mouse, gamepad, restart and radio';
}"""


def main():
    with TemporaryDirectory() as standalone, sync_playwright() as p:
        game = Path(standalone) / 'index.html'
        copyfile(FILE, game)
        game_url = game.as_uri() + '?verify&seed=777'
        browser = p.chromium.launch(args=[
            '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            '--autoplay-policy=no-user-gesture-required',
        ])
        context = browser.new_context(offline=True, viewport={'width': 1152, 'height': 720})
        page = context.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: requests.append(request.url) if request.url.startswith(('http:', 'https:')) else None)
        page.add_init_script('window.requestAnimationFrame = () => 0')
        page.add_init_script("""(() => {
          const decode=HTMLImageElement.prototype.decode;
          const pending=new Promise(resolve=>{ window.releaseOpeningArt=resolve; });
          HTMLImageElement.prototype.decode=function() {
            return this.id==='opening-art'?pending.then(()=>decode.call(this)):decode.call(this);
          };
        })()""")
        page.goto(game_url)
        page.get_by_role('heading', name='B-17G Gunner', exact=True).wait_for()
        caption = page.locator('#opening-screen figcaption')
        assert 'Sentimental Journey' in caption.inner_text()
        assert caption.get_by_role('link', name='Frank Schulenburg').get_attribute('href').endswith('B-17_Sentimental_Journey_nose_art-6180.jpg')
        assert caption.get_by_role('link', name='CC BY-SA 4.0').get_attribute('href') == 'https://creativecommons.org/licenses/by-sa/4.0/'
        page.keyboard.press('Space')
        page.locator('#opening-title').click()
        assert page.evaluate("positionFiring.state === 'opening' && !positionFiring.openingReady")
        page.evaluate('window.releaseOpeningArt()')
        page.wait_for_function("positionFiring.openingReady", polling=100)
        assert page.evaluate("$('opening-art').naturalWidth > 0 && Object.keys(positionFiring.renderer.assets).length === Object.keys(V7_MODELS).length")
        page.keyboard.press('Space')
        assert page.evaluate("positionFiring.state === 'hangar'")
        print(json.dumps(page.evaluate(CORE), indent=2))
        page.evaluate('positionFiring.hangar()')
        original_language = page.locator('html').get_attribute('lang')
        if original_language == 'pt-BR':
            page.click('#language-control')
        page.locator('#btn-history').press('Space')
        history = page.get_by_role('dialog', name='History')
        history.get_by_role('heading', name='B-17G gun stations').wait_for()
        for title, section, heading, image_descriptions in [
            ('Wartime gunnery (English)', 'training', 'Wartime gunnery',
             ['Boeing B-17F fuselage cutaway and interior views']),
            ('Bombing sources and notes (English)', 'bombing', 'Bomb runs',
             ['Bombs falling from a B-17 formation at Ploiești', 'B-24s dropping a train of bombs near Bologna']),
        ]:
            with context.expect_page() as reference:
                history.get_by_role('link', name=title).click()
            document = reference.value
            document.wait_for_url(f'**#{section}')
            article = document.locator(f'#{section}')
            article.get_by_role('heading', name=heading, exact=True).wait_for()
            assert article.get_by_role('table').count() > 0
            assert article.get_by_role('link').count() > 0
            for description in image_descriptions:
                illustration = article.get_by_role('img', name=description)
                illustration.scroll_into_view_if_needed()
                assert illustration.evaluate('(image) => image.decode().then(() => image.naturalWidth > 0)')
                assert illustration.get_attribute('src').startswith('data:image/')
            assert not document.locator('pre').count(), 'Player History should omit implementation examples'
            assert not document.get_by_text('Build and test', exact=True).count()
            assert not document.get_by_text('Image and model references', exact=True).count()
            if section == 'training':
                article.get_by_role('link', name='See the reference gallery', exact=True).click()
                document.wait_for_url('**#gallery')
            document.close()
        with context.expect_page() as reference:
            history.get_by_role('link', name='Turret photo gallery (English)').click()
        gallery = reference.value
        gallery.wait_for_url('**#gallery')
        gallery.get_by_role('heading', name='B-17 Gunner 1944 turret references').wait_for()
        gallery.get_by_role('button', name='Enlarge Waist station and metal ring sight').click()
        enlarged = gallery.get_by_role('dialog', name='Enlarged reference')
        enlarged.wait_for()
        assert enlarged.locator('img').evaluate('(image) => image.complete && image.naturalWidth > 0')
        gallery.close()
        assert page.evaluate("""() => {
          const g=positionFiring;
          g.idle=25;
          g.frame(1000);
          return g.state==='hangar' && g.idle===0;
        }"""), 'Reading History should suspend the idle demo'
        page.keyboard.press('Escape')
        history.wait_for(state='hidden')
        assert page.locator('#btn-history').evaluate('(button) => button === document.activeElement')
        page.click('#language-control')
        page.click('#btn-history')
        history = page.get_by_role('dialog', name='História')
        history.get_by_role('heading', name='Treinamento de artilheiros').wait_for()
        history.get_by_role('button', name='FECHAR').click()
        if original_language == 'en':
            page.click('#language-control')
        for key in ('FW190', 'BF109', 'FW190D9', 'ME262', 'ME163', 'ME410',
                    'SPITFIRE', 'P38J', 'P51D', 'B17G', 'B24J'):
            page.click(f'[data-aircraft="{key}"]')
            page.evaluate('positionFiring.render()')
            page.wait_for_function('(key) => Boolean(positionFiring.renderer.surfaceLiveries.get(key)?.painted)', arg=key)
            assert page.evaluate("""key => {
              const g=positionFiring, r=g.renderer;
              g.render();
              const {painted,unpainted}=r.surfaceLiveries.get(key);
              return r.opaque.some(item=>item.livery===painted) && r.gl.isTexture(painted.texture) &&
                (!(key==='B17G' || key==='B24J') || (r.surfaceLivery(key,5)===unpainted && unpainted.metal)) &&
                !document.querySelector('#btn-livery').hidden && r.gl.getError()===0;
            }""", key), key
            page.click('#btn-livery')
            assert page.evaluate("""() => {
              const g=positionFiring;
              g.render();
              return g.renderer.opaque.every(item=>!item.livery);
            }"""), (key, 'original finish remains selectable')
            page.click('#btn-livery')
        page.click('[data-aircraft="P47D"]')
        for key in ('hairless-joe', 'anamosa-ii', 'eileen'):
            page.evaluate('positionFiring.render()')
            page.wait_for_function("(key) => Object.keys(positionFiring.renderer.liveryMaps.get(key) ?? {}).length===3", arg=key)
            assert page.evaluate("""() => {
              const g=positionFiring;
              g.render();
              const maps=g.renderer.liveryMaps.get(g.hangarLivery());
              const meshes=g.renderer.opaque;
              return meshes.some(item=>item.mesh.material.textureName==='paint1-starboard.png' &&
                item.texture===maps['paint1-starboard.png']) &&
                meshes.some(item=>item.mesh.material.textureName==='paint1.png' && item.texture===maps['paint1.png']) &&
                maps['paint1.png']!==maps['paint1-starboard.png'] && g.renderer.gl.getError()===0;
            }"""), key
            page.click('#btn-livery')
        assert page.evaluate("""() => {
          const g=positionFiring;
          g.render();
          return g.renderer.opaque.every(item=>item.texture===item.mesh.texture);
        }"""), 'The original Thunderbolt texture remains selectable'
        print(page.evaluate(CONTROLS))
        audio = page.evaluate("""async () => {
          const sound = new SoundEngine();
          sound.ctx = new OfflineAudioContext(1, 8192, 48000);
          sound.master = sound.ctx.createGain();
          sound.master.connect(sound.ctx.destination);
          sound.playFrameBlock();
          const data = (await sound.ctx.startRendering()).getChannelData(0);
          return data.some(value => Math.abs(value) > .025);
        }""")
        assert audio, 'Frame alert did not produce a Web Audio signal'
        print('Web Audio warning signal')
        fighter_audio = page.evaluate("""async () => {
          const shot = async (distance,pan) => {
            const sound=new SoundEngine();
            sound.ctx=new OfflineAudioContext(2,7200,48000);
            sound.master=sound.ctx.createGain();
            sound.master.connect(sound.ctx.destination);
            sound.setVoice(false);
            sound.playFighterShot(distance,pan);
            const buffer=await sound.ctx.startRendering();
            return [0,1].map(i=>buffer.getChannelData(i).reduce((sum,x)=>sum+x*x,0));
          };
          const [near,far,muted]=await Promise.all([shot(150,-.8),shot(500,.8),shot(1300,0)]);
          return near[0]>.1 && near[0]>near[1]*4 && far[1]>.005 && far[1]>far[0]*4 &&
            far[1]<near[0] && muted[0]===0 && muted[1]===0;
        }""")
        assert fighter_audio, 'Fighter shots should be audible at 500 m, fade with distance, and pan'
        engine_audio = page.evaluate("""async () => {
          const listener={position:[0,0,0],velocity:[0,0,65],right:[1,0,0],soundSpeed:320};
          const approaching=spatialFlightAudio([0,0,200],[0,0,-125],listener);
          const departing=spatialFlightAudio([0,0,200],[0,0,125],listener);
          const renderEngine=async (spatial,key)=>{
            const sound=new SoundEngine();
            sound.ctx=new OfflineAudioContext(1,48000,48000);
            sound.master=sound.ctx.createGain();
            sound.master.connect(sound.ctx.destination);
            sound.setVoice(false);
            sound.syncFighterEngines([{id:'enemy',key,speed:160,...spatial}]);
            const samples=(await sound.ctx.startRendering()).getChannelData(0).subarray(12000);
            const levelAt=frequency=>{
              let cosine=0,sine=0;
              for (let i=0;i<samples.length;i++) {
                const phase=2*Math.PI*frequency*i/48000;
                cosine+=samples[i]*Math.cos(phase);
                sine+=samples[i]*Math.sin(phase);
              }
              return Math.hypot(cosine,sine)*2/samples.length;
            };
            const pitch=FIGHTER_ENGINE_SOUND[key].pulse;
            return [levelAt(pitch*approaching.doppler),levelAt(pitch*departing.doppler)];
          };
          return [approaching.doppler,departing.doppler,...await renderEngine(approaching,'FW190'),
            ...await renderEngine(departing,'FW190'),...await renderEngine(approaching,'ME262')];
        }""")
        up, down, approach_high, approach_low, depart_high, depart_low, jet_high, jet_low = engine_audio
        assert up > 1 > down and approach_high > .01 and depart_low > .01, engine_audio
        assert approach_high > approach_low * 5 and depart_low > depart_high * 5, engine_audio
        assert jet_high > .01 and jet_high > jet_low * 5, engine_audio
        print('Enemy engine pitch rises on approach and falls on departure')
        response = page.evaluate("""async () => {
          async function level(frequency) {
            const ctx = new OfflineAudioContext(1, 24000, 48000);
            const radio = createRadioBus(ctx);
            const oscillator = ctx.createOscillator();
            oscillator.frequency.value = frequency;
            const gain = ctx.createGain();
            gain.gain.value = .025;
            oscillator.connect(gain).connect(radio.input);
            oscillator.start();
            const frame = (await ctx.startRendering()).getChannelData(0).subarray(12000);
            return Math.sqrt(frame.reduce((sum,x)=>sum+x*x,0)/frame.length);
          }
          return [await level(80),await level(1000),await level(8000)];
        }""")
        assert response[1] > .012 and max(response[0], response[2]) < response[1]*.3, response
        print('Radio bus passes speech-band tones and rolls off low and high frequencies')
        alarm = page.evaluate("""async () => {
          Object.defineProperty(window,'speechSynthesis',{configurable:true,value:undefined});
          async function render(options,enabled) {
            const sound = new SoundEngine();
            sound.ctx = new OfflineAudioContext(1, 240000, 48000);
            sound.master = sound.ctx.createGain();
            sound.master.connect(sound.ctx.destination);
            sound.setVoice(enabled);
            sound.playFrameBlock = () => {};
            const duration=sound.radioCall('Test call',options);
            const samples = (await sound.ctx.startRendering()).getChannelData(0);
            const quiet = enabled ? samples.subarray(0,4800) : samples;
            if (quiet.some(value=>value!==0)) throw Error('Unexpected radio audio outside a recording');
            if (enabled && options.clips) {
              let offset=.10;
              for (const key of options.clips) {
                const count=atob(RADIO_VOICES[key]).length/2;
                if (!samples.subarray(Math.ceil(offset*48000),Math.floor((offset+count/12000)*48000))
                    .some(value=>Math.abs(value)>.10)) throw Error('Inaudible call fragment '+key);
                offset+=count/12000+RADIO_PHRASE_GAP;
              }
              if (Math.abs(duration-(offset-RADIO_PHRASE_GAP))>.0001 || duration>samples.length/48000) {
                throw Error('Unexpected call length '+duration);
              }
            }
            return samples.some(value => Math.abs(value) > .03);
          }
          const config = [
            {alarm:'overheat'}, {alarm:'jam'},
            {clips:['contact-approach-1-FW190-2','contact-bearing-3-level']},
            {clips:['contact-approach-4-BF109-2','contact-degrees-3-high']},
            {clips:['contact-approach-5-FW190-3','contact-nautical-starboard-low']},
            {clips:['friendly-P51D-0','contact-nautical-port-high']},
            {clips:['friendly-SPITFIRE-1','contact-degrees-9-high']},
            {clips:['kill-3']}, {clips:['loss-bomber']}, {clips:['loss-escort']},
            {clips:['multi-praise','multi-number-3','multi-bogeys','multi-burst']},
            {clips:['bomber-nine','bombs-0']}
          ];
          const results=[];
          for (const call of config) results.push(await render(call,true),await render(call,false));
          return results;
        }""")
        assert alarm == [True,False]*12, 'Embedded radio clips must work offline and follow VOICE'
        print('Embedded radio playback, including multi-kills, rendered through the filter offline')
        assert not errors and not requests, (errors, requests)
        context.close()
        mobile = browser.new_page(offline=True, has_touch=True, is_mobile=True, device_scale_factor=2,
                                  viewport={'width': 390, 'height': 844})
        mobile.add_init_script('window.requestAnimationFrame = () => 0')
        mobile.goto(game_url)
        mobile.tap('#btn-opening')
        mobile.tap('#btn-history')
        mobile.get_by_role('dialog', name='History').get_by_role('button', name='CLOSE').tap()
        assert mobile.evaluate("positionFiring.state === 'hangar'")
        for key in ('FW190', 'BF109', 'SPITFIRE', 'ME262', 'FW190D9', 'ME163', 'ME410', 'P47D', 'P38J', 'B17G', 'B24J'):
            mobile.tap(f'[data-aircraft="{key}"]')
            mobile.tap('#btn-cockpit-view')
            assert mobile.evaluate("""() => {
              positionFiring.render();
              return $('btn-cockpit-view').getAttribute('aria-pressed')==='true' &&
                     positionFiring.renderer.gl.getError()===0;
            }"""), f'Offline cockpit inspection should work by touch for {key}'
        mobile.tap('#btn-start')
        assert mobile.evaluate("positionFiring.state === 'tutorial'")
        mobile.tap('#glCanvas', position={'x':150, 'y':300})
        assert mobile.evaluate("positionFiring.state === 'play'")
        assert mobile.evaluate("""() => {
          const g=positionFiring;
          g.render();
          return [g.canvas,g.hud].every(canvas=>canvas.width===Math.round(canvas.clientWidth*devicePixelRatio));
        }"""), 'WebGL and the HUD should render at the display pixel ratio'
        mobile.evaluate("""() => {
          const g=positionFiring;
          g.render=()=>{};
          g.mission.groups=[];
          g.mission.nextWave=Infinity;
          g.frame(0);
        }""")
        mobile.tap('#touch-switch')
        assert mobile.evaluate('Boolean(positionFiring.mission.cross)')
        mobile.evaluate("for(let t=125;t<2200;t+=125)positionFiring.frame(t)")
        cdp = mobile.context.new_cdp_session(mobile)
        box = mobile.locator('#touch-fire').bounding_box()
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touchStart', 'touchPoints': [{'x': box['x'] + box['width']/2, 'y': box['y'] + box['height']/2}]
        })
        mobile.evaluate('positionFiring.frame(2325)')
        assert mobile.evaluate('positionFiring.touchFire && positionFiring.mission.ammo === 600')
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        assert mobile.evaluate('!positionFiring.touchFire')
        command = mobile.evaluate('positionFiring.mission.command')
        panel = mobile.evaluate("stationLayout(innerWidth,innerHeight,true,positionFiring.mission.side).find(p=>p.side===positionFiring.mission.side)")
        x, y = panel['x']+30, panel['y']+40
        cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        cdp.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[{'x':x+35,'y':y+9}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        assert mobile.evaluate('positionFiring.mission.command') == command
        mobile.evaluate("""() => {
          const g=positionFiring,m=g.mission;
          g.touchTap=false;
          const contact=aircraft('touch-cue','BF109',transform(modelMatrix(m.player),[-370,0,26]),0,0);
          contact.hp=999; contact.spawnWave=1;
          m.groups=[{members:[contact]}]; m.updateFlight=()=>{}; m.jamRandom=()=>1;
          for(const side of GUN_POSTS) if(side!==m.side) m.guns[side].ammo=0;
          for(let i=0;i<360 && !m.rhythm.cue;i++) m.tick(STEP,false,false);
          if(!m.rhythm.cue) throw Error('no touch firing cue');
        }""")
        mobile.tap('#glCanvas',position={'x':195,'y':280})
        assert mobile.evaluate('positionFiring.touchTap')
        mobile.evaluate('positionFiring.frame(positionFiring.last+125)')
        assert mobile.evaluate('positionFiring.mission.ammo < 600 && positionFiring.mission.rhythm.bursting')
        print('Mobile automatic aim, touch fire and crossing')
        browser.close()


if __name__ == '__main__':
    main()
