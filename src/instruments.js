const GAUGE_INK = '#e5e1cc';
const ASI_SCALE = [[0,-145],[50,-117],[100,-78],[150,-33],[200,10],[250,49],
  [300,80],[350,105],[400,125],[450,143],[500,158]];
const VSI_SCALE = [[0,0],[500,34],[1000,65],[2000,108],[4000,151],[6000,174]];

const STATION_DIAGRAM = [
  {side:CHIN_POST,plan:[80,13],profile:[145,147]},
  {side:DORSAL_POST,plan:[80,31],profile:[113,126]},
  {side:BALL_POST,plan:[80,62],profile:[82,155]},
  {side:1,plan:[88,73],profile:[69,138]},
  {side:-1,plan:[72,77],profile:[63,141]},
  {side:0,plan:[80,100],profile:[17,142]}
];

function drawStationDiagram(ctx,active,width,y,height,labels,
  scale=Math.min(width<590?.81:1,Math.max(.58,(height-y-20)/172)),x=width-14-160*scale) {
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

  const trace=(points,close=true)=>{
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (close) ctx.closePath();
    ctx.fillStyle='#263e30';
    ctx.fill();
    ctx.strokeStyle='#71967d';
    ctx.stroke();
  };
  trace([[80,6],[76,9],[73,18],[72,41],[31,48],[18,56],[20,64],[71,57],[73,87],
    [56,93],[52,99],[77,96],[80,104],[83,96],[108,99],[104,93],[87,87],[89,57],
    [140,64],[142,56],[129,48],[88,41],[87,18],[84,9]]);
  for (const x of [38,56,104,122]) {
    ctx.fillStyle='#526d59'; ctx.fillRect(x-2,46,4,13);
    ctx.fillRect(x-4,45,8,1);
  }
  trace([[150,106],[147,101],[139,99],[134,95],[120,95],[111,100],[39,101],
    [28,100],[18,91],[14,90],[13,102],[9,106],[28,110],[70,111],[127,113],[144,111]].map(([x,y])=>[x,y+35]));
  ctx.beginPath();
  ctx.moveTo(106,135); ctx.quadraticCurveTo(113,120,120,131);
  ctx.moveTo(76,147); ctx.bezierCurveTo(76,160,88,160,88,147);
  ctx.strokeStyle='#71967d';
  ctx.stroke();
  ctx.fillStyle='#526d59';
  ctx.fillRect(76,138,34,3);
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

function drawFlightInstruments(ctx,mission,width,labels,top=60,columns=4) {
  const {indicatedMph,verticalFpm,pitch,roll}=mission.flightInstruments;
  const pack=Math.min(width-24,386), gap=4, diameter=(pack-(columns-1)*gap)/columns, x=12;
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
