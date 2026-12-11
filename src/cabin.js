const GUN_LIMIT = radians(20);
const WAIST_SILL_LIMIT = radians(-13);
const CROSS_LIMIT = radians(58);
const CROSS_TIME = 2;
const FADE_CROSS_TIME = 1;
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
