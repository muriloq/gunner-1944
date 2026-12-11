function markingImage(data) {
  if (!data) return null;
  const image=new Image();
  image.src=`data:image/png;base64,${data}`;
  return image;
}

function bomberPaint(key,id) {
  const marking=BOMBER_MARKINGS[id];
  if (marking?.desertSand) return 8;
  return marking?.olive?7:AIRCRAFT_SPECS[key].camoId;
}

class BomberMarkings {
  constructor(renderer) {
    this.renderer=renderer;
    this.assets=new Map();
    this.skins=Object.fromEntries(Object.entries(BOMBER_DECAL_SKINS).map(([key,parts])=>
      [key,parts.map(data=>{
        const points=new Float32Array(unpack(data).buffer);
        const positions=[], normals=[], uv=[];
        for (let i=0;i<points.length;i+=8) {
          positions.push(...points.subarray(i,i+3));
          normals.push(...points.subarray(i+3,i+6));
          uv.push(...points.subarray(i+6,i+8));
        }
        return [new Float32Array(positions),new Float32Array(normals),new Float32Array(uv)];
      })]));
    this.portraits=Object.fromEntries(Object.entries(BOMBER_MARKINGS).map(([id,info])=>
      [id,markingImage(info.portrait)]));
    this.decals=Object.fromEntries(Object.entries(BOMBER_MARKINGS).map(([id,info])=>
      [id,info.artIncludesName?this.portraits[id]:markingImage(info.decal)]));
  }

  get(key,id) {
    const cacheKey=key+'-'+id;
    if (this.assets.has(cacheKey)) return this.assets.get(cacheKey);
    const info=BOMBER_MARKINGS[id];
    const textures=[this.renderer.texture(),this.renderer.texture()];
    const patch=(width,height)=>{
      const canvas=document.createElement('canvas');
      Object.assign(canvas,{width,height});
      const ctx=canvas.getContext('2d');
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.lineJoin='round';
      return ctx;
    };

    const nose=patch(768,300);
    const art=this.decals[id];
    const paintNose=()=>{
      nose.clearRect(0,0,768,300);
      const illustrated=art?.complete && art.naturalWidth;
      if (illustrated) {
        const space=info.artIncludesName?290:209;
        const scale=Math.min(660/art.naturalWidth,space/art.naturalHeight);
        const width=art.naturalWidth*scale, height=art.naturalHeight*scale;
        nose.drawImage(art,(768-width)/2,4+(space-height)/2,width,height);
        if (info.artIncludesName) {
          this.renderer.upload(textures[0],nose.canvas);
          return;
        }
      }
      nose.font=info.block?'900 82px system-ui':`bold italic ${illustrated?61:77}px Georgia, serif`;
      nose.strokeStyle='#342a19';
      nose.lineWidth=8;
      nose.fillStyle='#ffe3ad';
      const y=illustrated?254:145;
      const title=info.alias || info.name;
      nose.strokeText(title,384,y,688);
      nose.fillText(title,384,y,688);
      this.renderer.upload(textures[0],nose.canvas);
    };
    if (art && !art.complete) art.addEventListener('load',paintNose,{once:true});
    paintNose();

    const tail=patch(512,320);
    if (info.tailBand) {
      tail.fillStyle='#242922';
      tail.fillRect(0,192,512,105);
    }
    tail.fillStyle='#edd4a0';
    tail.strokeStyle='#323225';
    tail.lineWidth=6;
    tail.font='bold 68px monospace';
    tail.strokeText(info.tail,256,151,454);
    tail.fillText(info.tail,256,151,454);
    if (info.code) {
      tail.font='bold 84px monospace';
      const letter=info.code.split('-').at(-1);
      tail.strokeText(letter,256,245,410);
      tail.fillText(letter,256,245,410);
    }
    if (info.lateTail) {
      tail.fillStyle='#e1b84e';
      tail.fillRect(197,8,118,105);
      tail.font='bold 83px monospace';
      tail.fillStyle='#201e17';
      tail.fillText(info.lateTail,256,63);
    }
    this.renderer.upload(textures[1],tail.canvas);

    const material={name:'bomber markings',color:[1,1,1,1],blend:true};
    const noseIndex=info.side===1?1:0;
    const meshes=this.skins[key].flatMap(([positions,normals,uv],i)=>i>=2 || i===noseIndex?
      [this.renderer.primitive(positions,normals,uv,material,textures[i<2?0:1])]:[]);
    const markings={meshes,nameplate:nose.canvas};
    this.assets.set(cacheKey,markings);
    return markings;
  }

  draw(key,id,matrix) {
    if (id && BOMBER_MARKINGS[id]) {
      for (const mesh of this.get(key,id).meshes) this.renderer.queue(mesh,matrix);
    }
  }

  drawCard(ctx,bomber,w,labels) {
    const [id]=bomber.callsign;
    const info=BOMBER_MARKINGS[id], photo=this.portraits[id];
    const hasPhoto=photo?.complete && photo.naturalWidth;
    const artwork=hasPhoto?photo:this.get(bomber.key,id).nameplate;
    const imageRatio=hasPhoto?photo.naturalHeight/photo.naturalWidth:artwork.height/artwork.width;
    const cardWidth=Math.min(w*.39,246), x=w-cardWidth-10, y=61;
    const photoHeight=Math.min(178,cardWidth*imageRatio);
    const boxHeight=photoHeight+70;
    ctx.textAlign='left';
    ctx.fillStyle='#091612ed';
    ctx.fillRect(x,y,cardWidth,boxHeight);
    ctx.strokeStyle='#cead6f';
    ctx.strokeRect(x+.5,y+.5,cardWidth-1,boxHeight-1);
    ctx.fillStyle='#f6deae';
    ctx.font='bold 12px system-ui';
    ctx.fillText(info.name,x+7,y+14,cardWidth-14);
    const width=photoHeight/imageRatio;
    ctx.drawImage(artwork,x+(cardWidth-width)/2,y+20,width,photoHeight);
    ctx.fillStyle='#d9ffe8';
    ctx.font='bold 10px system-ui';
    ctx.fillText([info.variant,info.serial,info.group,info.code].filter(Boolean).join(' · '),x+7,y+photoHeight+35,cardWidth-14);
    ctx.fillText(labels.noseArt[hasPhoto?info.caption:'lettering'],x+7,y+photoHeight+48,cardWidth-14);
    const credit=info.credit || info.alias;
    if (credit && hasPhoto) ctx.fillText(credit,x+7,y+photoHeight+61,cardWidth-14);
  }
}
