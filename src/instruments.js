const GAUGE_INK = '#e5e1cc';
const ASI_SCALE = [[0,-145],[50,-117],[100,-78],[150,-33],[200,10],[250,49],
  [300,80],[350,105],[400,125],[450,143],[500,158]];
const VSI_SCALE = [[0,0],[500,34],[1000,65],[2000,108],[4000,151],[6000,174]];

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

function airspeedDial(ctx,ias) {
  const angle=value=>radians(altitudeValue(ASI_SCALE,value));
  for(let value=0;value<=500;value+=10) {
    const major=value%50===0;
    dialTick(ctx,angle(value),major?38:41,44,major?1.5:.8);
    if (major && (value<=300 || value%100===0)) {
      const [x,y]=dialPoint(31,angle(value));
      dialText(ctx,String(value),x,y,9.7);
    }
  }
  dialText(ctx,'AIR SPEED',0,-14,8.5);
  dialText(ctx,'MPH',0,12,9);
  dialNeedle(ctx,angle(ias),38);
}

function headingDial(ctx,yaw) {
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
      const cardinal={0:'N',90:'E',180:'S',270:'W'};
      dialText(ctx,cardinal[h]??String(h/10),x,-6,10);
    }
  }
  ctx.restore();
  dialLine(ctx,[0,-21],[0,12],'#ffd395',1.6);
  dialText(ctx,'DIRECTION',0,-29,9);
  dialText(ctx,`${String(Math.round(heading)%360).padStart(3,'0')}° T`,0,27,11);
}

function verticalDial(ctx,verticalFpm) {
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
  dialText(ctx,'UP',0,-13,8.5);
  dialText(ctx,'DOWN',0,13,8.5);
  dialNeedle(ctx,angle(verticalFpm),37);
  dialText(ctx,'1000 FT/MIN',0,21,6.8);
}

function horizonDial(ctx,pitch,roll) {
  ctx.save();
  dialCircle(ctx,0,0,42);
  ctx.clip();
  ctx.fillStyle='#2a3331';
  ctx.fillRect(-43,-43,86,86);
  ctx.rotate(-roll);
  ctx.translate(0,clamp(pitch*180/Math.PI*.94,-46,46));
  ctx.fillStyle='#626151';
  ctx.fillRect(-90,0,180,100);
  dialLine(ctx,[-100,0],[100,0],'#ddd9c0',1.7);
  for(const degrees of [-25,-20,-15,-10,-5,5,10,15,20,25]) {
    const y=degrees*.94, long=degrees%10===0, width=long?13:7;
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

function drawFlightInstruments(ctx,mission,width) {
  const plane=mission.player;
  const ias=plane.speed*Math.sqrt(airDensityRatio(plane.pos[1]))/.44704;
  const vertical=mission.verticalIndication*(60/.3048);
  const pack=Math.min(width-24,386), gap=4, radius=(pack-3*gap)/8, x=12;
  const y=63+radius;
  ctx.save();
  ctx.fillStyle='rgba(10,17,13,.86)';
  ctx.fillRect(x,60,pack,2*radius+6);
  const draw=[
    c=>airspeedDial(c,ias),
    c=>horizonDial(c,plane.pitch,plane.roll),
    c=>headingDial(c,plane.yaw),
    c=>verticalDial(c,vertical)
  ];
  draw.forEach((paint,i)=>instrumentFace(ctx,x+radius+i*(radius*2+gap),y,radius,paint));
  ctx.restore();
  return y+radius+3;
}
