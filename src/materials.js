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
