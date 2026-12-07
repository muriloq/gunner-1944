const GUN_LIMIT = radians(20);
const CROSS_LIMIT = radians(58);
const CROSS_TIME = 2;
const SHOT_INTERVAL = .083;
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
const GUN_POSTS = [1,-1,0];
const POST_LIMITS = {
  1:[GUN_LIMIT,GUN_LIMIT],
  '-1':[GUN_LIMIT,GUN_LIMIT],
  0:[radians(30),radians(25)]
};
const POST_HEADING = {1:Math.PI/2,'-1':-Math.PI/2,0:Math.PI};

function postAngles(side,d) {
  return [wrapAngle(Math.atan2(d[0],d[2])-POST_HEADING[side]),Math.atan2(d[1],Math.hypot(d[0],d[2]))];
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
  const visible = (x,y,z) => !V7_CABIN.stations.some(({side,opening:[z0,z1,y0,y1]}) =>
    side*x > .35 && z > z0-.05 && z < z1+.05 && y > y0-.04 && y < y1+.05);
  const ring = (t,z) => {
    const radius = lerp(.85,.99,clamp((z+2.35)/4.2,0,1));
    return [radius*Math.cos(t),radius*1.045*Math.sin(t),z];
  };
  return [
    shape(r,[.38,.42,.29,1],g => {
      for (const z of [-2.36,-1.71,-1.17,-.55,.03,.61,1.27,1.84,2.18]) {
        for (let i=0;i<48;i++) {
          const a=ring(i*Math.PI/24,z), b=ring((i+1)*Math.PI/24,z);
          if (visible(...V.mix(a,b,.5))) g.beam(a,b,.051,.045);
        }
      }
      for (const angle of [-2.55,-1.96,-1.18,-.59,.63,1.17,1.96,2.51]) {
        for (let z=-2.37;z<2.18;z+=.10) {
          const a=ring(angle,z), b=ring(angle,z+.10);
          if (visible(...V.mix(a,b,.5))) g.beam(a,b,.026,.021);
        }
      }
    }),
    shape(r,[.22,.26,.17,1],g => {
      for (const z of [-2.42,2.23]) {
        for (let i=0;i<48;i++) {
          const t=i*Math.PI/24, s=(i+1)*Math.PI/24, a=ring(t,z), b=ring(s,z);
          const door = p => {
            const t = Math.max(Math.abs(p[0])/.31, p[1] > 0 ? p[1]/.66 : -p[1]/.49);
            return [p[0]/Math.max(1,t),p[1]/Math.max(1,t),z];
          };
          const c=door(b), d=door(a);
          g.quad(a,b,c,d);
          g.beam(c,d,.045);
        }
      }
    }),
    shape(r,[.32,.26,.16,1],g => {
      for (let x=-.58;x<.58;x+=.115) g.beam([x,-.47,-2.48],[x,-.47,2.29],.112,.055);
      g.beam([0,-.42,-2.44],[0,-.42,2.25],.38,.049);
    }),
    shape(r,[.83,.64,.11,1],g => {
      for (const [x,z] of [[-.56,1.44],[-.56,1.75],[.58,-1.58],[.58,-1.91]]) {
        const y=-.43;
        g.cylinder([x,y,z],[x,y+.07,z],.06,18,.106);
        g.cylinder([x,y+.07,z],[x,y+.53,z],.106);
        g.cylinder([x,y+.53,z],[x,y+.62,z],.106,18,.043);
      }
    }),
    shape(r,[.22,.24,.18,1],g => {
      for (const [x,z] of [[-.56,1.44],[-.56,1.75],[.58,-1.58],[.58,-1.91]]) {
        for (const y of [-.29,-.06]) g.cylinder([x,y,z],[x,y+.034,z],.11);
        g.cylinder([x,.19,z],[x,.235,z],.031);
        g.beam([x-.043,.222,z],[x+.043,.222,z],.019);
        g.beam([x,.225,z],[x,.35,z+.11],.016);
      }
    })
  ];
}

class WaistCabin {
  constructor(renderer) {
    this.renderer = renderer;
    this.interior = renderer.model('CABIN');
    this.exterior = renderer.model('B17G');
    this.shell = renderer.generated(V7_CABIN.shell,[.56,.60,.55]);
    this.liner = renderer.generated(V7_CABIN.liner,[.33,.40,.28]);
    this.frames = renderer.generated(V7_CABIN.frames,[.44,.49,.36]);
    this.tailFin = renderer.generated(V7_CABIN.tailFin,[.56,.60,.55]);
    this.details = createCabinDetails(renderer);
    this.emptyCase = emptyBrass(renderer);
    this.label = shape(renderer,[1,1,1,1],g => {
      g.quad([-.90,-.30,.781],[-.66,-.30,.781],[-.66,-.43,.781],[-.90,-.43,.781]);
    },renderer.decal);
    this.frontSight = shape(renderer,[.19,.22,.23,1],g => {
      const surface = (ring,band) => {
        const theta=ring/32*Math.PI*2;
        return [.035*Math.cos(theta),.015+.035*Math.sin(theta),-.779-band*.022];
      };
      for (let ring=0;ring<32;ring++) for (let band=0;band<7;band++) {
        if (band%2===1 && ring%4===(band%4===1?1:3)) continue;
        g.quad(surface(ring,band),surface(ring+1,band),surface(ring+1,band+1),surface(ring,band+1));
      }
      const [x,y,z]=WAIST_FRONT_SIGHT;
      g.beam([x,.035,z],[x,y-.007,z],.012);
      g.cylinder([x,y,z-.004],[x,y,z+.004],.007,12);
      g.cylinder([0,.015,-.951],[0,.015,-.948],.020,16);
    });
    this.rearSight = shape(renderer,[.15,.17,.17,1],g => {
      const point = (segment,radius,depth) => {
        const a=segment/36*Math.PI*2;
        return V.add(WAIST_REAR_SIGHT,[Math.cos(a)*radius,Math.sin(a)*radius,depth]);
      };
      for (let i=0;i<36;i++) {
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
    const exteriorParts = this.exterior.items.filter(({name,i,mesh}) =>
      this.showExterior(name) && this.exterior.rest.visible[i] && !name.startsWith('Exterior_prop_') && mesh.count)
      .map(({name,i,mesh}) => ({name,positions:mesh.positions,matrix:multiply(B17_ROOT,this.exterior.rest.world[i])}));
    this.structure = new TriangleCollider([...exteriorParts,
      {name:'Exterior_fuselage',positions:this.shell.positions,matrix:B17_ROOT},
      {name:'Exterior_fin',positions:this.tailFin.positions,matrix:B17_ROOT}]);
    const {nodes,extras} = this.interior.doc;
    this.stations = V7_CABIN.stations.map(info => {
      const name = info.side > 0 ? 'Waist_starboard' : 'Waist_port';
      const rig = extras.belt_rigs.find(r => r.name === name);
      const child = suffix => nodes.findIndex(n => n.name === name+suffix);
      const base = {...nodes[rig.base],translation:info.base};
      return {...info,name,rig,base,toGame:multiply(B17_ROOT,trs(base)),offset:child('_inboard_offset'),
        flash:child('_flash'), support:child('_sill_support'), collar:child('_window_collar')};
    });
    this.tail = ['Tail_left','Tail_right'].map(name => {
      const base = nodes.find(n=>n.name===name);
      const child = suffix => nodes.findIndex(n=>n.name===name+suffix);
      return {side:0,base,toGame:multiply(B17_ROOT,trs(base)),offset:child('_inboard_offset'),
        traverse:child('_traverse'),elevation:child('_elevation'),flash:child('_flash'),
        receiver:child('_receiver')};
    });
    this.tailBarrel = shape(renderer,[.145,.15,.15,1],g=>
      g.cylinder([0,.015,-.65],[0,.015,-.95],.015,12));
    this.tailSight = shape(renderer,[.18,.19,.18,1],g => {
      const [,y,z]=TAIL_REFLECTOR, foot=y-TAIL_GLASS_HALF_HEIGHT-.010;
      g.beam([-.12,-.06,z],[.12,-.06,z],.024);
      g.beam([0,-.06,z],[0,foot,z],.018);
      g.beam([-.058,foot,z],[.058,foot,z],.016);
      for (const x of [-.058,.058]) g.beam([x,foot,z],[x,y+TAIL_GLASS_HALF_HEIGHT,z],.010);
    });
    this.tailGlass = shape(renderer,[.42,.65,.63,.25],g=>{
      const [,y,z]=TAIL_REFLECTOR, low=y-TAIL_GLASS_HALF_HEIGHT, high=y+TAIL_GLASS_HALF_HEIGHT;
      g.quad([-.052,low,z],[.052,low,z],[.052,high,z],[-.052,high,z]);
    });
    this.tailFrame = shape(renderer,[.33,.36,.29,1],g => {
      const arch=[[-.33,.43,-7.07],[-.33,.72,-7.07],[-.23,.88,-7.01],
        [.23,.88,-7.01],[.33,.72,-7.07],[.33,.43,-7.07]];
      for (let i=1;i<arch.length;i++) g.beam(arch[i-1],arch[i],.035,.045);
      g.beam(arch[0],arch.at(-1),.055,.065);
    });
    this.supports = this.stations.map(s => shape(renderer,[.32,.35,.27,1],g => {
      const x = s.side*Math.abs(s.base.translation[0]), z = V7_CABIN.waistOrigin-s.base.translation[2];
      const wallX = x+s.side*.49, supportY=s.base.translation[1]-.19;
      g.beam([wallX,-.232,z-.24],[wallX,-.232,z+.24],.072,.061);
      g.beam([wallX,-.237,z],[x,supportY,z],.052,.050);
      g.beam([wallX,-.237,z-.20],[x,supportY,z],.036);
      g.beam([wallX,-.237,z+.20],[x,supportY,z],.036);
      g.beam([x,supportY-.053,z],[x,supportY+.043,z],.085);
    }));
  }

  showExterior(name) {
    return !name.startsWith('ExteriorGun_') && name !== 'Exterior_fuselage' &&
      name !== 'Exterior_fin' && !name.startsWith('Exterior_Waist_');
  }

  showInterior(name) {
    return name !== 'Interior_lining' && name !== 'Interior_ribs' &&
      name !== 'Interior_longitudinal_stringers' && name !== 'Waist_floor' &&
      !name.startsWith('Interior_Waist_') && !name.startsWith('Bulkhead_doorframe_1.55') &&
      !name.startsWith('Bulkhead_doorframe_5.55');
  }

  get(side) { return side===0 ? this.tail[0] : this.stations[side > 0 ? 0 : 1]; }

  gunsAt(side) { return side===0 ? this.tail : [this.get(side)]; }

  tailSightPose([left,right]) {
    const pose=left.slice();
    for (let i=12;i<15;i++) pose[i]=(left[i]+right[i])*.5;
    return pose;
  }

  sightLine(side,yaw,pitch) {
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
    // Relative yaw follows screen right at either window. The GLB pitch axis points downrange.
    const ry = quaternion(UP,-yaw), rp = quaternion([1,0,0],pitch);
    const rotation = multiply(trs({rotation:ry}),trs({rotation:rp}));
    const offset = this.interior.doc.nodes[s.offset].translation;
    const mount = multiply(multiply(s.toGame,rotation),trs({translation:offset}));
    const bore = recoil ? multiply(mount,trs({translation:[0,0,recoil]})) : mount;
    const [origin,muzzle] = BARREL_LINE.map(p => transform(bore,p));
    return {ry,rp,rotation,mount,bore,origin,muzzle,direction:V.unit(V.sub(muzzle,origin)),side:s.side};
  }

  blocked(gun) {
    if (gun.side===0) {
      // The barrels already occupy the opening in the fairing.
      return this.structure.hit(gun.muzzle,V.add(gun.muzzle,V.scale(gun.direction,1.32)));
    }
    // Begin behind the muzzle: a tip already outside cannot bypass the sill.
    return this.windowCollider.hit(gun.origin,V.add(gun.origin,V.scale(gun.direction,1.32)));
  }

  draw(root, state, time) {
    const r = this.renderer, native = multiply(root,B17_ROOT), nodes=this.interior.doc.nodes;
    r.queueModel(this.exterior,native,time,{filter:name => this.showExterior(name),paint:5});
    r.queue(this.shell,native,5);
    r.queue(this.liner,native);
    r.queue(this.frames,native);
    r.queue(this.tailFin,native,5);
    r.queue(this.tailFrame,root);
    this.details.forEach(mesh => r.queue(mesh,root));
    this.supports.forEach(mesh => r.queue(mesh,root));
    const pose = nodes.map(n => ({...n}));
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
      r.queue(this.frontSight,bore);
      r.queue(this.rearSight,bore);
      r.queue(this.label,multiply(root,toGame));
    }
    const aft=state[0];
    const tailMounts=this.tail.map(station=>{
      const gun=this.gun(station,aft.yaw,aft.pitch,aft.recoil);
      pose[station.traverse].rotation=gun.ry;
      pose[station.elevation].rotation=gun.rp;
      pose[station.offset].translation=[0,0,aft.recoil];
      pose[station.flash].scale=aft.flash>0?[1,1,1]:[0,0,0];
      // Keep the blockout receiver lower around the bore so it clears the sight picture.
      pose[station.receiver].scale=[1,.68,1];
      pose[station.receiver].translation=[0,BARREL_LINE[0][1]*(1-.68),0];
      r.queue(this.tailBarrel,multiply(root,gun.bore));
      return gun.mount;
    });
    const sight=this.tailSightPose(tailMounts);
    r.queue(this.tailSight,multiply(root,sight));
    r.queue(this.tailGlass,multiply(root,sight));
    r.queueModel(this.interior,native,null,{filter:name => this.showInterior(name),pose});
  }
}
