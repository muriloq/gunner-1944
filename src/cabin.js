const GUN_LIMIT = radians(20);
const WAIST_SILL_LIMIT = radians(-13);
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
const isSperryPost = side => SPERRY_POSTS.includes(side);
const exteriorSperryPart = name=>/^Exterior(?:Gun_(Dorsal|Ball)_|_turret_(-4\.9852|-0\.9064)$)/.test(name);

function postAngles(side,d) {
  return [wrapAngle(Math.atan2(d[0],d[2])-POST_HEADING[side]),Math.atan2(d[1],Math.hypot(d[0],d[2]))];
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

function makeSperryModels(renderer) {
  const steel=[.32,.36,.31,1], glazing=[.38,.60,.65,.24], dark=[.16,.19,.17,1];
  const domeRings=[[.646,0],[.636,.13],[.561,.30],[.388,.465],[.196,.535],[0,.554]];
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
    for (const a of [-2.51,-1.38,-.25,.25,1.38,2.51]) {
      roundedFrame(g,Array.from({length:16},(_,i)=>domeProfile(i/25,a)),
        [Math.cos(a),0,-Math.sin(a)],.022,.025);
    }
    for (const x of [-.23,.23]) {
      g.beam([x,.465,-.313],[x,.507,0],.020);
      g.beam([x,.507,0],[x,.465,.313],.020);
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
  const ball=shape(renderer,steel,g=>ballSkin(g,false));
  const ballGlass=shape(renderer,glazing,g=>ballSkin(g,true),null,null,1);
  const ballWindow=shape(renderer,dark,g=>{
    roundedFrame(g,Array.from({length:80},(_,i)=>sphere(3*Math.PI/22,i*Math.PI/40,.556)),
      [0,0,1],.026,.027,true);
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
      roundedFrame(g,rim,[0,0,1],.035,.027,true);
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
      g.beam([x,-.37,-.27],[x,-.37,.02],.18,.21);
      g.beam([x,-.254,-.27],[x,-.254,.02],.19,.017);
      for (const z of [-.22,-.024]) {
        g.beam([x-side*.082,-.26,z],[x-side*.082,-.34,z],.018);
      }
    }
    g.beam([-.48,-.60,-.14],[.48,-.60,-.14],.070,.045);
    g.beam([-.45,-.60,.23],[.45,-.60,.23],.075,.046);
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
    g.cylinder([0,.015,-.08],[0,.015,-.66],.027,36);
    g.cylinder([0,.015,-.66],[0,.015,-.95],.015,36);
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
  return {dome,domeFrame,dorsalStand,dorsalControls,ball,ballGlass,ballWindow,ballBearing,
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
  return [
    shape(r,[.38,.42,.29,1],g => {
      for (const rib of ribs) {
        for (let i=0;i<rib.length;i++) g.beam(rib[i],rib[(i+1)%rib.length],.051,.045);
      }
      for (const path of stringers) {
        for (let i=0;i<path.length-1;i++) g.beam(path[i],path[i+1],.026,.021);
      }
      cutMeshOpenings(g,[...waistOpenings,lowerBallOpening]);
    }),
    shape(r,[.22,.26,.17,1],g => {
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
    shape(r,[.32,.26,.16,1],g => {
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
    shape(r,[.83,.64,.11,1],g => {
      for (const [x,z] of bottleSupports) {
        const y=-.43;
        g.cylinder([x,y,z],[x,y+.07,z],.06,18,.106);
        g.cylinder([x,y+.07,z],[x,y+.53,z],.106);
        g.cylinder([x,y+.53,z],[x,y+.62,z],.106,18,.043);
      }
    }),
    shape(r,[.22,.24,.18,1],g => {
      for (const [x,z] of bottleSupports) {
        for (const y of [-.29,-.06]) g.cylinder([x,y,z],[x,y+.034,z],.11);
        g.cylinder([x,.19,z],[x,.235,z],.031);
        g.beam([x-.043,.222,z],[x+.043,.222,z],.019);
        g.beam([x,.225,z],[x,.35,z+.11],.016);
      }
    }),
    shape(r,[.31,.34,.27,1],g=>{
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
    shape(r,[.24,.20,.14,1],g=>{
      ellipsoidSkin(g,[0,.469,-6.205],[.151,.041,.119],16,32);
      ellipsoidSkin(g,[0,.46,-6.308],[.061,.032,.122],14,28);
    }),
    shape(r,[.13,.16,.13,1],g=>{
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
    shape(r,[.64,.65,.53,1],g=>{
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
    this.shell = renderer.generated(V7_CABIN.shell,[.56,.60,.55]);
    this.liner = renderer.generated(V7_CABIN.liner,[.33,.40,.28]);
    this.frames = renderer.generated(V7_CABIN.frames,[.44,.49,.36]);
    this.tailFin = renderer.generated(V7_CABIN.tailFin,[.56,.60,.55]);
    this.outerFuselage = renderer.generated(V7_CABIN.outerFuselage,[.56,.60,.55]);
    this.ballCollar = renderer.generated(V7_CABIN.ballCollar,[.35,.39,.35]);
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
    const exteriorParts = this.exterior.items.filter(({name,i,mesh}) =>
      (this.showExterior(name) || name==='Exterior_chin_fairing' || name==='Exterior_tail_glass') &&
      this.exterior.rest.visible[i] && !name.startsWith('Exterior_prop_') && mesh.count)
      .map(({name,i,mesh}) => ({name,positions:mesh.positions,matrix:multiply(B17_ROOT,this.exterior.rest.world[i])}));
    this.structure = new TriangleCollider([...exteriorParts,
      {name:'Exterior_fuselage',positions:this.shell.positions,matrix:B17_ROOT},
      {name:'Exterior_fin',positions:this.tailFin.positions,matrix:B17_ROOT}]);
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
        receiver:child('_receiver')};
    });
    this.tail=twinStations('Tail',0);
    this.chin=twinStations('Chin',CHIN_POST);
    this.sperry=makeSperryModels(renderer);
    this.sperryStations=Object.fromEntries(SPERRY_POSTS.map(side=>
      [side,[-1,1].map(hand=>({side,hand}))]));
    this.turretBarrel = shape(renderer,[.145,.15,.15,1],g=>
      g.cylinder([0,.015,-.65],[0,.015,-.95],.015,40));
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
    const tub=[[.395,0,.395],[.451,-.08,.465],[.470,-.19,.495],[.466,-.42,.503],
      [.432,-.55,.472],[.367,-.64,.410],[.245,-.685,.295],[0,-.70,0]];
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
      }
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
    const tailWindowZ=-7.004, tailWindowSill=.685;
    this.cheyenneGlazing=shape(renderer,[.32,.63,.75,.22],g=>{
      ellipsoidSkin(g,[0,.57,-6.65],[.32,.33,.66],60,112);
      cutMeshOpenings(g,[[p=>tailWindowZ-p[2]],[p=>tailWindowSill-p[1],p=>-6.80-p[2]]]);
    },null,null,1);
    this.tailFrame = shape(renderer,[.33,.36,.29,1],g => {
      const archScale=Math.sqrt(1-((tailWindowZ+6.65)/.66)**2);
      const arc=Math.asin((tailWindowSill-.57)/(.33*archScale));
      const arch=Array.from({length:49},(_,i)=>{
        const a=lerp(arc,Math.PI-arc,i/48);
        return [.32*archScale*Math.cos(a),.57+.33*archScale*Math.sin(a),tailWindowZ];
      });
      roundedFrame(g,arch,[0,0,1],.023,.032);
      for (const side of [-1,1]) {
        const sill=Array.from({length:17},(_,i)=>{
          const z=lerp(-6.80,tailWindowZ,i/16);
          const x=.32*Math.sqrt(1-((z+6.65)/.66)**2-((tailWindowSill-.57)/.33)**2);
          return [side*x,tailWindowSill,z];
        });
        roundedFrame(g,sill,UP,.022,.028);
      }
    });
    this.supports = this.stations.map(s => shape(renderer,[.32,.35,.27,1],g => {
      const x = s.side*Math.abs(s.base.translation[0]), z = V7_CABIN.waistOrigin-s.base.translation[2];
      const wallX = x+s.side*.49, supportY=s.base.translation[1]-.19, innerX=wallX-s.side*.048;
      g.beam([wallX,-.232,z-.24],[wallX,-.232,z+.24],.072,.061);
      g.beam([wallX,-.237,z],[x,supportY,z],.052,.050);
      g.beam([wallX,-.237,z-.20],[x,supportY,z],.036);
      g.beam([wallX,-.237,z+.20],[x,supportY,z],.036);
      g.beam([x,supportY-.053,z],[x,supportY+.043,z],.085);
      g.cylinder([x,supportY+.021,z],[x,supportY+.038,z],.061,26);
      for (const dz of [-.20,.20]) {
        g.beam([wallX,-.20,z+dz],[wallX,-.31,z+dz],.077,.046);
        for (const y of [-.213,-.294]) {
          g.cylinder([wallX,y,z+dz],[innerX,y,z+dz],.011,12);
        }
      }
    }));
  }

  showExterior(name) {
    return !name.startsWith('ExteriorGun_') && name !== 'Exterior_fuselage' && name!=='Exterior_chin_fairing' &&
      !exteriorSperryPart(name) && name !== 'Exterior_tail_glass' &&
      name !== 'Exterior_fin' && !name.startsWith('Exterior_Waist_');
  }

  showInterior(name) {
    return name !== 'Interior_lining' && name !== 'Interior_ribs' &&
      name !== 'Interior_longitudinal_stringers' && name !== 'Waist_floor' && name !== 'Tail_gunner_seat' &&
      name !== 'BallTurret_access_ring' &&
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

  draw(root, state, time) {
    const r = this.renderer, native = multiply(root,B17_ROOT), nodes=this.interior.doc.nodes;
    r.queueModel(this.exterior,native,time,{filter:name => this.showExterior(name),paint:5});
    r.queue(this.shell,native,5);
    r.queue(this.liner,native);
    r.queue(this.frames,native);
    r.queue(this.tailFin,native,5);
    r.queue(this.ballCollar,native);
    r.queue(this.cheyenneGlazing,root);
    r.queue(this.tailFrame,root);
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
      return gun.mount;
    };
    const tailMounts=this.tail.map(station=>{
      // Keep the blockout receiver lower around the bore so it clears the sight picture.
      pose[station.receiver].scale=[1,.68,1];
      pose[station.receiver].translation=[0,BARREL_LINE[0][1]*(1-.68),0];
      return animateTwin(station,state[0]);
    });
    const sight=this.tailSightPose(tailMounts);
    r.queue(this.tailSight,multiply(root,sight));
    r.queue(this.tailGlass,multiply(root,sight));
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
      const dome=multiply(root,attitude(g.yaw,0,0,V.add(pivot,[0,-.23,0])));
      r.queue(parts.dome,dome);
      r.queue(parts.domeFrame,dome);
      if (interior) r.queue(parts.dorsalStand,dome);
    } else {
      const ball=multiply(root,attitude(g.yaw,g.pitch,0,pivot));
      r.queue(parts.ball,ball);
      r.queue(parts.ballGlass,ball);
      r.queue(parts.ballWindow,ball);
      const bearing=multiply(root,attitude(g.yaw,0,0,pivot));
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
      if (g.flash>0) {
        r.queue(parts.flash,multiply(root,multiply(gun.bore,trs({translation:BARREL_LINE[1]}))));
      }
    }
    if (interior) {
      if (side===DORSAL_POST) r.queue(parts.dorsalControls,multiply(root,attitude(g.yaw,g.pitch,0,pivot)));
      const sight=this.sightLine(side,g.yaw,g.pitch);
      const center=V.add(sight.eye,V.scale(sight.forward,side===BALL_POST?.32:.24));
      const optic=multiply(root,attitude(g.yaw,g.pitch,0,center));
      r.queue(parts.optic,optic);
      r.queue(parts.opticGlass,optic);
    }
  }

  drawChinHousing(root,yaw) {
    const housing=multiply(root,attitude(yaw,0,0,CHIN_HOUSING_ORIGIN));
    this.renderer.queue(this.chinHousing,housing,5);
    this.renderer.queue(this.chinCovers,housing);
    this.renderer.queue(this.chinFlange,housing);
  }

  drawExternalTurrets(root) {
    const cabinRoot=multiply(root,trs({translation:[0,0,-V7_CABIN.waistOrigin]}));
    const native=multiply(root,AIRCRAFT_ROOT);
    this.renderer.queue(this.outerFuselage,native,5);
    this.renderer.queue(this.ballCollar,native);
    this.drawChinHousing(cabinRoot,0);
    this.renderer.queue(this.cheyenneGlazing,cabinRoot);
    for (const station of this.chin) {
      this.renderer.queue(this.chinBarrel,multiply(cabinRoot,this.gun(station,0,0).bore));
    }
    for (const side of SPERRY_POSTS) {
      this.drawSperry(cabinRoot,side,{yaw:0,pitch:POST_REST_PITCH[side],recoil:0,flash:0},false);
    }
  }
}
