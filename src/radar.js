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
