const $ = id => document.getElementById(id);
function unpack(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
  const binary=atob(data), bytes=new Uint8Array(binary.length);
  for (let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}

function solarLighting(hour) {
  // Stylized mid-latitude arc. East is +X and north is +Z.
  const angle=radians((hour%24-12)*15);
  const direction=[-Math.sin(angle),.82*Math.cos(angle),-Math.sqrt(1-.82**2)*Math.cos(angle)];
  const elevation=direction[1];
  const daylight=smooth(clamp((elevation+.19)/.38,0,1));
  const warmth=(1-smooth(clamp(Math.abs(elevation)/.32,0,1)))*smooth(clamp((elevation+.21)/.17,0,1));
  return {direction,daylight,warmth,direct:smooth(clamp((elevation+.016)/.12,0,1))};
}
const DAYLIGHT = solarLighting(12);

function animationPose(pose, channels, time) {
  for (const {times, values, node, path} of channels) {
    const t = time % times[times.length-1];
    let next = 1;
    while (next < times.length-1 && times[next] < t) next++;
    const width = path === 'rotation' ? 4 : 3;
    const a = values.subarray((next-1)*width, next*width), b = values.subarray(next*width, (next+1)*width);
    const fraction = (t-times[next-1])/(times[next]-times[next-1]);
    const sign = path === 'rotation' && V.dot(a,b) < 0 ? -1 : 1;
    const value = Array.from(a, (v,i) => lerp(v, sign*b[i], fraction));
    pose[node][path] = path === 'rotation' ? V.unit(value) : value;
  }
}

function nodeMatrices(doc, pose) {
  const world = [], visible = [];
  function visit(i, parent, show) {
    const state = pose[i];
    world[i] = multiply(parent, trs(state));
    visible[i] = show && (!state.scale || state.scale.every(n => Math.abs(n) > 1e-7));
    for (const child of doc.nodes[i].children || []) visit(child, world[i], visible[i]);
  }
  for (const i of doc.scenes[doc.scene].nodes) visit(i, identity(), true);
  return {world, visible};
}

function meshBounds(mesh) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  const p=mesh.positions;
  for (let i=0;i<p.length;i+=3) {
    for (let axis=0;axis<3;axis++) {
      const value=p[i+axis];
      min[axis]=Math.min(min[axis],value);
      max[axis]=Math.max(max[axis],value);
    }
  }
  return {center:V.mix(min,max,.5),half:V.scale(V.sub(max,min),.5)};
}

class V7Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl', {antialias: true, alpha: false});
    if (!gl) throw Error('WebGL is unavailable.');
    const uvNormals=this.uvNormals=Boolean(gl.getExtension('OES_standard_derivatives'));
    const vertex = `
      attribute vec3 position, normal;
      attribute vec2 uv;
      uniform mat4 world, vp;
      varying vec3 N, P, local, localNormal;
      varying vec2 UV;
      void main() {
        vec4 p = world * vec4(position, 1.0);
        P = p.xyz;
        vec3 x=world[0].xyz, y=world[1].xyz, z=world[2].xyz;
        vec3 first=cross(y,z);
        mat3 cofactors=mat3(first,cross(z,x),cross(x,y));
        N=cofactors*normal*sign(dot(x,first));
        localNormal=normal;
        UV = uv;
        local = position;
        gl_Position = vp * p;
      }`;
    const fragment = (uvNormals?'#extension GL_OES_standard_derivatives : enable\n#define UV_NORMALS\n':'')+`
      precision highp float;
      varying vec3 N, P, local, localNormal;
      varying vec2 UV;
      uniform vec4 color;
      uniform vec3 eye, emissive, sunDirection;
      uniform vec3 solar; // daylight, warmth, direct light
      uniform sampler2D tex, finishMap, normalMap, liveryMap;
      uniform mat4 world;
      uniform vec4 finish, liveryCoat;
      uniform vec2 liveryProjection;
      uniform bool textured, crt, cylindricalFinish, hangarView, cockpitView;
      uniform float glass, normalScale;
      uniform int paint, contactMark;

      vec2 mirroredTile(vec2 uv) {
        return 1.0-abs(mod(uv,2.0)-1.0);
      }

      vec3 sampleLivery(vec3 base, vec3 donor) {
        vec3 normal=normalize(localNormal);
        vec3 weights=pow(abs(normal),vec3(5.0));
        weights/=max(dot(weights,vec3(1.0)),.0001);
        vec3 uv=local*liveryProjection.x+vec3(.17,.61,.37);
        vec3 coat=texture2D(liveryMap,mirroredTile(uv.zy)).rgb*weights.x
          +texture2D(liveryMap,mirroredTile(uv.xz)).rgb*weights.y
          +texture2D(liveryMap,mirroredTile(uv.xy)).rgb*weights.z;
        float luminosity=dot(coat,vec3(.299,.587,.114));
        if (liveryProjection.y>.5) {
          // The same generated wear can be used on unpainted bomber skins.
          coat=vec3(.62,.64,.65)+(luminosity-.36)*.33;
        } else {
          coat=mix(liveryCoat.rgb,coat,smoothstep(-.72,-.08,normal.y));
        }
        // Keep high-contrast insignia, stripes and trim from the donor UVs.
        float chroma=max(max(donor.r,donor.g),donor.b)-min(min(donor.r,donor.g),donor.b);
        float luminance=dot(donor,vec3(.299,.587,.114));
        float contrast=textured ? max(smoothstep(.72,.88,luminance),1.0-smoothstep(.065,.15,luminance)) : 0.0;
        float trim=max(contrast,smoothstep(.28,.43,chroma));
        if ((paint==1 || paint==2 || paint==3) && local.z<(paint==3?-3.2:-3.3)) trim=1.0;
        return mix(base,coat,liveryCoat.a*(1.0-trim));
      }

      // Project the same tile along the three mesh axes. GB stores the two
      // signed height slopes, R is tone, and A is roughness variation.
      vec2 sampleFinish(inout vec3 n) {
        if (cylindricalFinish) {
          // Keep the angular wrap under the fuselage and tile ten times around it.
          float angle=atan(-local.x,local.y);
          vec2 uv=vec2(angle*1.59154943,local.z/finish.x);
          vec4 grain=texture2D(finishMap,uv);
          vec2 slope=grain.gb*2.0-1.0;
          vec2 tangent=vec2(-local.y,local.x)/max(length(local.xy),.001);
          vec3 gradient=mat3(world)*vec3(tangent*slope.x,slope.y);
          n=normalize(n-finish.y*(gradient-n*dot(gradient,n)));
          return grain.ra;
        }
        vec3 weight=pow(abs(normalize(localNormal)),vec3(6.0));
        weight/=max(dot(weight,vec3(1.0)),.0001);
        vec3 uv=local/finish.x;
        vec4 x=texture2D(finishMap,uv.yz);
        vec4 y=texture2D(finishMap,uv.zx);
        vec4 z=texture2D(finishMap,uv.xy);
        vec2 dx=x.gb*2.0-1.0, dy=y.gb*2.0-1.0, dz=z.gb*2.0-1.0;
        vec3 slope=vec3(0.0,dx)*weight.x+vec3(dy.y,0.0,dy.x)*weight.y+vec3(dz,0.0)*weight.z;
        slope=mat3(world)*slope;
        n=normalize(n-finish.y*(slope-n*dot(slope,n)));
        return x.ra*weight.x+y.ra*weight.y+z.ra*weight.z;
      }

      void main() {
        vec3 n = normalize(N), v = normalize(eye-P);
        if (dot(n,v)<0.0) n = -n;
        #ifdef UV_NORMALS
        if (normalScale>0.0) {
          vec3 px=dFdx(P), py=dFdy(P);
          vec2 ux=dFdx(UV), uy=dFdy(UV);
          vec3 tangent=cross(py,n)*ux.x+cross(n,px)*uy.x;
          vec3 bitangent=cross(py,n)*ux.y+cross(n,px)*uy.y;
          float scale=inversesqrt(max(max(dot(tangent,tangent),dot(bitangent,bitangent)),1e-16));
          vec3 bump=texture2D(normalMap,UV).rgb*2.0-1.0;
          n=normalize(n*max(bump.z,.1)+normalScale*scale*(tangent*bump.x+bitangent*bump.y));
        }
        #endif
        vec3 sun = hangarView?normalize(vec3(-.62,.79,.32)):sunDirection;
        float direct=hangarView?1.0:solar.z;
        vec3 sunlight=mix(vec3(1.0),vec3(1.0,.69,.44),solar.y*.63);
        bool surfaced=finish.x>0.0;
        vec2 grain=vec2(.5);
        if (surfaced && normalScale==0.0) grain=sampleFinish(n);
        float lit = mix(.18,.48,solar.x)+.53*direct*max(0.0,dot(n,sun))
          +mix(.06,.13,solar.x)*max(0.0,dot(n,normalize(vec3(.8,-.4,-.4))));
        if (hangarView) {
          vec3 rimLight=normalize(vec3(.71,.37,-.83));
          lit=.32+.58*max(0.0,dot(n,sun))+.24*max(0.0,dot(n,rimLight))
            +.12*smoothstep(-1.0,1.0,n.y);
        }
        if (cockpitView) lit+=.33+.13*max(0.0,dot(n,v));
        float sheen = pow(max(0.0,dot(n,normalize(sun+v))),26.0)*.15*direct;
        vec3 c = color.rgb;
        float pattern = smoothstep(-.12,.22, sin(local.x*1.9 + sin(local.z*1.7))*sin(local.z*2.4-local.x*.6));
        if (hangarView && (paint==1 || paint==2 || paint==4)) {
          // Broad, soft-edged paint patches on the upper surfaces.
          vec2 uv=local.xz*.077;
          float field=texture2D(finishMap,uv+vec2(.19,.07)).r;
          float second=texture2D(finishMap,uv*.64+vec2(.51,.38)).r;
          float boundary=smoothstep(.465,.535,mix(field,second,.37));
          vec3 lightPaint=paint==4?vec3(.38,.42,.44):vec3(.43,.45,.42);
          vec3 darkPaint=paint==4?vec3(.25,.32,.24):vec3(.29,.33,.31);
          c=mix(mix(lightPaint,darkPaint,boundary),vec3(.53,.58,.59),smoothstep(.17,.77,-localNormal.y)*.9);
          if ((paint==1 || paint==2) && local.z < -3.3) c=vec3(.76,.61,.12);
        } else if (paint==1 || paint==2) {
          c = mix(vec3(.28,.34,.32),vec3(.44,.48,.46),pattern);
          if (local.z < -3.3) c = vec3(.76,.61,.12);
        } else if (paint==3) {
          c = local.z < -3.2 ? vec3(.65,.15,.12) : vec3(.61,.65,.67);
        } else if (paint==4) {
          c = mix(vec3(.26,.34,.42),vec3(.22,.32,.22),pattern);
        } else if ((paint==5 || (hangarView && paint==6)) && (!surfaced || hangarView)) c = vec3(.62,.65,.64);
        else if (paint==7) {
          c=mix(vec3(.38,.38,.23),vec3(.55,.55,.50),smoothstep(.04,.71,-localNormal.y));
        } else if (paint==8) {
          c=mix(vec3(.82,.62,.44),vec3(.62,.63,.61),smoothstep(.04,.71,-localNormal.y));
        }
        vec4 sampleColor = textured ? texture2D(tex,UV) : vec4(1.0);
        c *= sampleColor.rgb;
        if (liveryCoat.a>0.0) c=sampleLivery(c,textured?sampleColor.rgb:c);
        if (surfaced) {
          float roughness=clamp(finish.z+(grain.y-.5)*.52,.12,.96);
          float metal=finish.w;
          float halfAngle=max(0.0,dot(n,normalize(sun+v)));
          float sparkle=pow(halfAngle,mix(104.0,6.0,roughness))*direct;
          vec3 reflected=reflect(-v,n);
          float reflection=smoothstep(-.32,.85,reflected.y);
          if (hangarView) {
            float strip=smoothstep(.78,.94,dot(reflected,normalize(vec3(-.58,.82,.18))));
            reflection+=strip*.65;
          }
          c*=mix(.71,1.27,grain.x);
          vec3 specular=mix(vec3(.06),c,metal*.83);
          c=c*lit*(1.0-metal*.51)
            +specular*(sparkle*(1.14-.61*roughness)+metal*(.18+.46*reflection));
        } else {
          c=c*lit+vec3(sheen);
        }
        c=c*sunlight+emissive;
        float alpha = color.a * sampleColor.a;
        if (glass>0.0) {
          vec3 reflected = reflect(-v,n);
          float facing = clamp(dot(n,v),0.0,1.0);
          float fresnel = .04+.96*pow(1.0-facing,5.0);
          float sunAngle = max(0.0,dot(reflected,sun));
          float halo = pow(sunAngle,18.0)*direct;
          float glint = pow(sunAngle,105.0)*direct;
          float horizon = pow(max(0.0,1.0-abs(reflected.y)),11.0);
          vec3 skyReflection = mix(vec3(.78,.83,.80),vec3(.30,.53,.76),smoothstep(-.2,.75,reflected.y));
          skyReflection *= mix(vec3(.20,.28,.48),sunlight,solar.x);
          c = mix(c,skyReflection,.35+fresnel*.48)
            + glass*(vec3(.59,.70,.78)*(.23*horizon*solar.x)+sunlight*vec3(1.0,.88,.70)*(.40*halo+glint));
          alpha = clamp(alpha*.58+glass*(.27*fresnel+.07*horizon+.11*halo+.35*glint),0.0,.69);
        }
        float distance = length(P-eye);
        float fog = smoothstep(210.0,3400.0,distance);
        c = mix(c,mix(vec3(.07,.11,.21),vec3(.46,.60,.67),solar.x)*sunlight,fog*.83);
        if (crt) c = vec3(.16,1.0,.43)*(dot(c,vec3(.2126,.7152,.0722))*.86);
        if (contactMark==2) {
          c=mix(c,vec3(.12,.47,1.0),smoothstep(130.0,255.0,distance));
        }
        gl_FragColor = vec4(c,alpha);
      }`;
    this.program = this.compile(vertex, fragment);
    this.skyProgram = this.compile(
      'attribute vec2 p; varying vec2 screen; void main(){screen=p;gl_Position=vec4(p,0.,1.);}',
      `precision highp float;
       varying vec2 screen;
       uniform vec3 forward, right, up, cloudEye, sunDirection;
       uniform vec3 solar;
       uniform float aspect, time, halfView;
       uniform bool crt, hangar;
       uniform sampler2D cloudField;

       vec4 cloudLayer(vec3 ray,float altitude,vec2 phase,float coverage) {
         float distance=(altitude-cloudEye.y)/ray.y;
         if (distance<=0. || distance>=58000.) return vec4(0.);
         vec2 flow=time*vec2(12.,-5.);
         vec2 uv=(cloudEye.xz+ray.xz*distance-flow)/18400.+phase;
         float density=texture2D(cloudField,uv).r;
         float depth=smoothstep(coverage-.04,coverage+.13,density);
         // Dense cloud tops sit above the base plane and carry the finer relief.
         uv-=ray.xz*depth*(240./(18400.*max(.16,abs(ray.y))));
         density=mix(density,texture2D(cloudField,uv).r,.70);
         float swell=smoothstep(coverage-.035,coverage+.105,density);
         float towardSun=texture2D(cloudField,uv+sunDirection.xz*.012).r;
         float light=clamp(.70+(density-towardSun)*4.9,0.,1.);
         vec3 color=mix(vec3(.53,.64,.73),vec3(1.,.985,.94),light);
         float haze=smoothstep(5000.,42000.,distance);
         color=mix(color,vec3(.76,.82,.85),haze*.80);
         color*=mix(vec3(.19,.26,.46),vec3(1.),solar.x);
         color=mix(color,color*vec3(1.22,.68,.47),solar.y*(.46+light*.49));
         return vec4(color,swell*(1.-smoothstep(15000.,58000.,distance)));
       }

       void main(){
         vec3 d=normalize(forward+halfView*(screen.x*aspect*right+screen.y*up));
         vec3 c=mix(vec3(.54,.64,.69),vec3(.76,.82,.86),smoothstep(-.86,-.045,d.y));
         c=mix(c,vec3(.20,.41,.65),smoothstep(-.02,.73,d.y));
         if(!hangar){
           c=mix(mix(vec3(.073,.098,.19),vec3(.016,.027,.068),
             smoothstep(-.10,.76,d.y)),c,solar.x);
           float facing=clamp(dot(d,sunDirection),0.,1.);
           float horizon=exp(-6.5*abs(d.y));
           vec3 amber=vec3(1.,.36,.13);
           c=mix(c,amber,solar.y*horizon*(.16+.59*pow(facing,3.)));
           vec3 sunColor=mix(vec3(1.,.96,.81),vec3(1.,.56,.23),solar.y*.76);
           float aboveHorizon=smoothstep(-.012,.002,sunDirection.y);
           float disc=smoothstep(.99989,.99996,facing);
           float glare=.56*pow(facing,410.)+.24*pow(facing,30.);
           c+=sunColor*(glare+2.2*disc)*aboveHorizon;
           if(abs(d.y)>.002){
             vec4 lower=cloudLayer(d,1900.,vec2(.26,.53),.41);
             vec4 upper=cloudLayer(d,3400.,vec2(.71,.12),.50);
             if (d.y<0.) {
               c=mix(c,lower.rgb,lower.a);
               c=mix(c,upper.rgb,upper.a);
             } else {
               c=mix(c,upper.rgb,upper.a);
               c=mix(c,lower.rgb,lower.a);
             }
           }
         }
         if(hangar)c=mix(vec3(.035,.066,.062),vec3(.23,.36,.32),max(0.,1.-length(screen*vec2(.63,.72))));
         if(crt)c=vec3(.13,.79,.34)*dot(c,vec3(.22,.70,.08));
         gl_FragColor=vec4(c,1.);
       }`);
    this.a = Object.fromEntries(['position','normal','uv'].map(k => [k,gl.getAttribLocation(this.program,k)]));
    this.u = Object.fromEntries(['vp','world','eye','color','emissive','tex','textured','crt','paint','glass','normalMap','normalScale',
      'contactMark','finish','finishMap','cylindricalFinish','hangarView','cockpitView',
      'liveryMap','liveryCoat','liveryProjection','sunDirection','solar'].map(k => [k,gl.getUniformLocation(this.program,k)]));
    this.skyA = gl.getAttribLocation(this.skyProgram, 'p');
    this.skyU = Object.fromEntries(['forward','right','up','cloudEye','cloudField','aspect','time','halfView','crt','hangar',
      'sunDirection','solar'].map(k => [k,gl.getUniformLocation(this.skyProgram,k)]));
    this.skyTriangle = this.buffer(new Float32Array([-1,-1,3,-1,-1,3]));
    this.cloudField = this.cloudTexture();
    const finishes={...CABIN_FINISHES,...HANGAR_FINISHES};
    this.finishTextures = Object.fromEntries(Array.from(new Set(Object.values(finishes).map(f=>f.map)),
      name=>[name,this.finishTexture(name)]));
    this.assets = {};
    this.sharedTextures = new Map();
    this.textureReady = [];
    this.liveryMaps = new Map();
    this.surfaceLiveries = new Map();
    this.decal = this.labelTexture();
  }

  compile(vs, fs) {
    const gl = this.gl, program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  }

  buffer(values, target = this.gl.ARRAY_BUFFER) {
    const gl = this.gl, buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, values, gl.STATIC_DRAW);
    return buffer;
  }

  texture() {
    const gl = this.gl, texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, mode, gl.LINEAR);
    for (const mode of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, mode, gl.CLAMP_TO_EDGE);
    return texture;
  }

  upload(texture, image) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  }

  finishTexture(name) {
    const gl=this.gl, texture=gl.createTexture(), size=256;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,cabinSurfacePixels(name,size));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  cloudTexture() {
    const gl=this.gl, size=256;
    const pixels=new Uint8Array(size*size);
    const cell=(x,y,period)=>{
      const col=(x%period+period)%period, row=(y%period+period)%period;
      let hash=Math.imul(col+913,374761393)+Math.imul(row+period*41,668265263);
      hash=Math.imul(hash^(hash>>>13),1274126177);
      return ((hash^(hash>>>16))>>>0)/4294967295;
    };
    const noise=(u,v,period)=>{
      const x=Math.floor(u*period), y=Math.floor(v*period);
      const a=u*period-x, b=v*period-y;
      const sx=a*a*(3-2*a), sy=b*b*(3-2*b);
      return lerp(lerp(cell(x,y,period),cell(x+1,y,period),sx),
        lerp(cell(x,y+1,period),cell(x+1,y+1,period),sx),sy);
    };
    for (let j=0;j<size;j++) {
      for (let i=0;i<size;i++) {
        const u=(i+.5)/size, v=(j+.5)/size;
        const x=u+(noise(u,v,5)-.5)*.12, y=v+(noise(u+.43,v+.31,5)-.5)*.12;
        const density=.53*noise(x,y,7)+.26*noise(x,y,15)+.14*noise(x,y,34)+.07*noise(x,y,71);
        pixels[j*size+i]=Math.round(density*255);
      }
    }
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,size,size,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,pixels);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  labelTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#626945';
    ctx.fillRect(0,0,256,96);
    ctx.fillStyle = '#efe0a4';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('.50 CAL',128,43);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('AMMUNITION',128,72);
    const tex = this.texture();
    this.upload(tex,canvas);
    return tex;
  }

  primitive(positions, normals, uv, material, texture = null, indices = null) {
    return {positions, count: indices?.length ?? positions.length/3, material, texture,
      indices: indices && this.buffer(indices,this.gl.ELEMENT_ARRAY_BUFFER),
      p: this.buffer(positions), n: this.buffer(normals), uv: this.buffer(uv || new Float32Array(positions.length/3*2))};
  }

  generated(data, rgb) {
    const packed = new Float32Array(unpack(data).buffer), p = [], n = [];
    for (let i = 0; i < packed.length; i += 6) {
      p.push(packed[i], packed[i+1], packed[i+2]);
      n.push(packed[i+3], packed[i+4], packed[i+5]);
    }
    return this.primitive(new Float32Array(p),new Float32Array(n),null,{color: [...rgb,1]});
  }

  model(key) {
    if (this.assets[key]) return this.assets[key];
    // Embedded GLB with float attributes, optional uint16 indices, and native TRS.
    const bytes = unpack(V7_MODELS[key]), header = new DataView(bytes.buffer);
    const size = header.getUint32(12,true), binary = size+28;
    const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+size)));
    const access = index => {
      const a = doc.accessors[index], view = doc.bufferViews[a.bufferView];
      const size = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
      const Type = a.componentType===5123 ? Uint16Array : Float32Array;
      return new Type(bytes.buffer,binary+(view.byteOffset || 0)+(a.byteOffset || 0),a.count*size);
    };
    const textures=doc.textures.map(({source,sampler})=>
      this.sharedModelTexture(doc.images[source].uri,doc.samplers?.[sampler]?.wrapS===10497));
    const meshes = doc.meshes.map(mesh => mesh.primitives.map(primitive => {
      const a = primitive.attributes, m = doc.materials[primitive.material], pbr = m.pbrMetallicRoughness;
      const textureIndex = pbr.baseColorTexture?.index;
      const texture = textures[textureIndex] ?? null;
      const starboard=m.name==='painted_airframe_starboard';
      const authoredPaint=m.name==='painted_airframe' || starboard;
      const textureName = starboard?'paint1-starboard.png':doc.images[doc.textures[textureIndex]?.source]?.name;
      return this.primitive(access(a.POSITION),access(a.NORMAL),access(a.TEXCOORD_0),
        {name:m.name,color:pbr.baseColorFactor,emissive:m.emissiveFactor,blend:m.alphaMode==='BLEND',
          airframe:m.name==='airframe' || authoredPaint,authoredPaint,textureName,
          normalMap:this.uvNormals && m.normalTexture ? textures[m.normalTexture.index] : null,
          normalScale:m.normalTexture?.scale ?? 1,
          glass:m.alphaMode==='BLEND' && /glass|glazing/i.test(m.name)?1:0},texture,
        primitive.indices===undefined ? null : access(primitive.indices));
    }));
    const props = (doc.animations || []).find(a => a.name === 'Propellers');
    const channels = props ? props.channels.map(channel => {
      const s = props.samplers[channel.sampler];
      return {node: channel.target.node, path: channel.target.path, times: access(s.input), values: access(s.output)};
    }) : [];
    let items = doc.nodes.flatMap((n,i) => n.mesh === undefined ? [] :
      meshes[n.mesh].map(mesh => ({i, name:n.name, mesh,
        finish:key==='CABIN'?cabinFinish(n.name,mesh.material.name):undefined})));
    const rest = nodeMatrices(doc,doc.nodes);
    const fallbackRotors = new Map();
    if (!channels.length) {
      const bladeGroups = new Map();
      for (const i of items) {
        const match = i.name.match(/^(Exterior_(?:propeller|engine_[^_]+))_blade[0-9]+$/);
        if (!match) continue;
        if (!bladeGroups.has(match[1])) bladeGroups.set(match[1],[]);
        bladeGroups.get(match[1]).push(i);
      }
      for (const [group,blades] of bladeGroups) {
        const hub = items.find(i => i.name===group+'_hub');
        const coordinates = hub.mesh.positions;
        const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
        for (let k=0;k<coordinates.length;k++) {
          min[k%3]=Math.min(min[k%3],coordinates[k]);
          max[k%3]=Math.max(max[k%3],coordinates[k]);
        }
        const center = doc.extras?.propellerCenter ?? V.mix(min,max,.5);
        const rotor = {center,radius:0,direction:doc.extras?.rotorSpin?.[group] ?? 1};
        for (const i of blades) {
          const p=i.mesh.positions;
          for (let k=0;k<p.length;k+=3) rotor.radius=Math.max(rotor.radius,Math.hypot(p[k]-center[0],p[k+1]-center[1]));
          fallbackRotors.set(i.i,rotor);
        }
      }
    }
    const rotors = channels.length ? channels.map(c=>({node:c.node,radius:1.77})) : Array.from(new Set(fallbackRotors.values()));
    const cockpitKey = key+'_COCKPIT';
    const flightDeck = V7_MODELS[cockpitKey] ? this.model(cockpitKey) : null;
    const replacement = flightDeck?.items.find(item=>item.name==='Bomber_propeller');
    if (replacement) {
      items = items.flatMap(item=>{
        const blade=item.name.match(/^Exterior_(?:prop|engine)_[^_]+_blade([0-9]+)$/);
        if (!blade) return [item];
        if (blade[1]!=='0') return [];
        const rotor=fallbackRotors.get(item.i);
        return [{...item,mesh:replacement.mesh,offset:rotor?.center}];
      });
    }
    const cockpit = flightDeck?.cockpit ?? doc.extras?.cockpit ?? (key==='P51D' ?
      {center:[0,.23,-.65],open:{Sliding_canopy:{translation:[0,.06,.56]}}} : null);
    const openParts = new Map();
    for (const [name,{translation,pivot,roll,axis=[0,0,1]}] of Object.entries(cockpit?.open ?? {})) {
      const opening = pivot ?
        multiply(trs({translation:pivot,rotation:quaternion(axis,roll)}),trs({translation:V.scale(pivot,-1)})) :
        trs({translation});
      openParts.set(name,opening);
    }
    return this.assets[key] = {doc, items, channels, rotors, fallbackRotors, rest, cockpit, flightDeck, openParts,
      count: items.reduce((n,i) => n+i.mesh.count/3,0)};
  }

  loadImage(url,upload) {
    const image=new Image();
    this.textureReady.push(new Promise(resolve=>{
      image.onload=()=>{
        if (this.retired) { resolve(null); return; }
        try { upload(image); }
        catch (error) { resolve(error); return; }
        resolve(null);
      };
      image.onerror=()=>resolve(new Error('A texture could not be decoded.'));
      image.src=url;
    }));
  }

  sharedModelTexture(uri,repeat) {
    const key=uri+(repeat?':repeat':':clamp');
    if (this.sharedTextures.has(key)) return this.sharedTextures.get(key);
    const [mime,data]=MODEL_IMAGES[Number(uri.slice('gunner-image:'.length))];
    const texture=this.texture();
    this.sharedTextures.set(key,texture);
    this.loadImage('data:'+mime+';base64,'+data,image=>{
      this.upload(texture,image);
      if (repeat && (image.width & (image.width-1))===0 && (image.height & (image.height-1))===0) {
        const gl=this.gl;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    });
    return texture;
  }

  async waitForTextures() {
    const errors=await Promise.all(this.textureReady);
    const failure=errors.find(Boolean);
    if (failure) throw failure;
  }

  liveryTextures(key) {
    const livery=P47_LIVERIES[key];
    if (!livery) return null;
    if (!this.liveryMaps.has(key)) {
      const maps={};
      for (const [name,data] of Object.entries(livery.textures)) {
        const texture=this.texture();
        this.loadImage('data:image/jpeg;base64,'+data,image=>{
          this.upload(texture,image);
          maps[name]=texture;
        });
      }
      this.liveryMaps.set(key,maps);
    }
    return this.liveryMaps.get(key);
  }

  surfaceLivery(key,paint) {
    const livery=AIRFRAME_LIVERIES[key];
    if (!livery || (livery.bomber && paint===8)) return null;
    if (!this.surfaceLiveries.has(key)) {
      const texture=this.texture();
      this.surfaceLiveries.set(key,{painted:null,unpainted:null});
      this.loadImage('data:image/jpeg;base64,'+livery.texture,image=>{
        this.upload(texture,image);
        const gl=this.gl;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        const painted={texture,lower:livery.lower,strength:livery.strength,scale:livery.scale,metal:false};
        const unpainted={...painted,strength:.42,metal:true};
        this.surfaceLiveries.set(key,{painted,unpainted});
      });
    }
    const coats=this.surfaceLiveries.get(key);
    return livery.bomber && paint!==7?coats.unpainted:coats.painted;
  }

  queueModel(asset, root, time, {filter = () => true, pose = null, paint = 0, blur = true, canopyOpen = false, livery = null} = {}) {
    if (time !== null && asset.channels.length) {
      pose = asset.doc.nodes.map(n => ({...n}));
      animationPose(pose,asset.channels,time);
    }
    const cached = pose ? nodeMatrices(asset.doc,pose) : asset.rest;
    const liveryMaps=livery && this.liveryTextures(livery);
    const coat=livery && this.surfaceLivery(livery,paint);
    const rotors = new Map();
    if (time !== null) {
      for (const rotor of asset.rotors) {
        if (rotor.node !== undefined) {
          rotors.set(rotor,{disc:cached.world[rotor.node]});
          continue;
        }
        const rotation = trs({translation:rotor.center,rotation:quaternion([0,0,1],rotor.direction*(time%1)*Math.PI*2)});
        rotors.set(rotor,{disc:rotation, blades:multiply(rotation,trs({translation:V.scale(rotor.center,-1)}))});
      }
    }
    for (const {i,name,mesh,finish,offset} of asset.items) {
      if (cached.visible[i] && filter(name,mesh.material)) {
        const rotor=rotors.get(asset.fallbackRotors.get(i));
        let matrix=rotor ? multiply(rotor.blades,cached.world[i]) : cached.world[i];
        if (offset) matrix=multiply(matrix,trs({translation:offset}));
        const opened=canopyOpen && asset.openParts.get(name);
        if (opened) matrix=multiply(opened,matrix);
        let surface=finish;
        if (this.hangarView && mesh.material.airframe) {
          const metal=!liveryMaps && (coat?.metal || paint===5 || paint===6 || (paint===3 && livery!=='P38J'));
          surface=name==='Exterior_fuselage'?(metal?'fuselageMetal':'fuselagePaint'):
            (metal?'airframeMetal':'airframePaint');
        }
        const scheme=mesh.material.airframe && (!mesh.material.authoredPaint || paint===7 || paint===8)?paint:0;
        const texture=mesh.material.authoredPaint ? liveryMaps?.[mesh.material.textureName] : undefined;
        const exteriorPaint=mesh.material.airframe && !/prop|rotor|blade|spinner/i.test(name);
        this.queue(mesh,multiply(root,matrix),scheme,surface,texture,exteriorPaint?coat:null);
      }
    }
    if (blur && rotors.size) {
      this.disc ??= shape(this, [.33,.39,.42,.15], b => b.disc());
      for (const [rotor,state] of rotors) {
        const m = multiply(root,state.disc), radius=rotor.radius;
        this.queue(this.disc,multiply(m,trs({translation:[0,0,-.025],scale:[radius,radius,1]})));
      }
    }
  }

  queue(mesh, matrix, paint = 0, finish=mesh.material.finish, texture=mesh.texture, livery=null) {
    if (this.hangarView && paint===5) {
      finish=finish==='skin' || mesh.material.cylindrical?'fuselageMetal':'airframeMetal';
    } else if (this.hangarView && paint===7 && (!finish || finish==='skin')) {
      finish=finish==='skin' || mesh.material.cylindrical?'fuselagePaint':'airframePaint';
    }
    const item = {mesh, matrix, paint, finish, texture, livery, contactMark:this.contactMark};
    if (this.frustum) {
      const {center,half}=mesh.bounds ??= meshBounds(mesh);
      item.center=transform(matrix,center);
      item.half=[0,1,2].map(i=>
        Math.abs(matrix[i])*half[0]+Math.abs(matrix[i+4])*half[1]+Math.abs(matrix[i+8])*half[2]);
    }
    (mesh.material.blend ? this.alpha : this.opaque).push(item);
  }

  attribute(index, buffer, size) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.vertexAttribPointer(index,size,gl.FLOAT,false,0,0);
    gl.enableVertexAttribArray(index);
  }

  begin(eye, forward, up, crt, time, hangar, panel=null, reuseScene=false,cloudEye=eye,lighting=DAYLIGHT) {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1,2,
      Math.sqrt(3000000/Math.max(1,c.clientWidth*c.clientHeight)));
    const w = Math.max(1,Math.round(c.clientWidth*dpr)), h = Math.max(1,Math.round(c.clientHeight*dpr));
    if (c.width !== w || c.height !== h) { c.width=w; c.height=h; }
    if (!reuseScene) { this.opaque = []; this.alpha = []; this.contactMark = 0; }
    this.eye = eye;
    this.hangarView=hangar;
    const x=panel?Math.round(panel.x*dpr):0, y=panel?h-Math.round((panel.y+panel.h)*dpr):0;
    const viewWidth=panel?Math.max(1,Math.round((panel.x+panel.w)*dpr)-x):w;
    const viewHeight=panel?Math.max(1,h-Math.round(panel.y*dpr)-y):h;
    gl.viewport(x,y,viewWidth,viewHeight);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x,y,viewWidth,viewHeight);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.skyProgram);
    const right = V.unit(V.cross(up,forward)), vertical = V.cross(forward,right);
    const u = this.skyU, fov=panel?.fov ?? (hangar?HANGAR_FOV:FOV);
    gl.uniform3fv(u.forward,forward); gl.uniform3fv(u.right,right); gl.uniform3fv(u.up,vertical);
    gl.uniform3fv(u.cloudEye,cloudEye);
    gl.uniform3fv(u.sunDirection,lighting.direction);
    gl.uniform3f(u.solar,lighting.daylight,lighting.warmth,lighting.direct);
    gl.bindTexture(gl.TEXTURE_2D,this.cloudField);
    gl.uniform1i(u.cloudField,0);
    gl.uniform1f(u.aspect,viewWidth/viewHeight); gl.uniform1f(u.time,time); gl.uniform1i(u.crt,crt); gl.uniform1i(u.hangar,hangar);
    gl.uniform1f(u.halfView,Math.tan(fov/2));
    this.attribute(this.skyA,this.skyTriangle,2);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.program);
    const vp = this.vp = multiply(projection(viewWidth/viewHeight,fov),viewMatrix(eye,forward,up));
    this.frustum=panel?[0,1,2].flatMap(i=>[-1,1].map(sign=>
      [0,4,8,12].map(col=>vp[3+col]+sign*vp[i+col]))):null;
    gl.uniformMatrix4fv(this.u.vp,false,vp);
    gl.uniform3fv(this.u.eye,eye);
    gl.uniform3fv(this.u.sunDirection,lighting.direction);
    gl.uniform3f(this.u.solar,lighting.daylight,lighting.warmth,lighting.direct);
    gl.uniform1i(this.u.crt,crt);
    gl.uniform1i(this.u.hangarView,hangar);
    gl.uniform1i(this.u.tex,0);
    gl.uniform1i(this.u.finishMap,1);
    if (this.u.normalMap) gl.uniform1i(this.u.normalMap,2);
    gl.uniform1i(this.u.liveryMap,3);
    return vp;
  }

  draw(cockpitView=false) {
    const gl = this.gl, u = this.u, a = this.a;
    gl.uniform1i(u.cockpitView,cockpitView);
    const visible = ({center,half})=>!this.frustum || this.frustum.every(([x,y,z,d])=>
      x*center[0]+y*center[1]+z*center[2]+d+
        Math.abs(x)*half[0]+Math.abs(y)*half[1]+Math.abs(z)*half[2]>=0);
    let boundFinish=null, boundMap=null, boundNormal=null, boundLivery;
    const draw = ({mesh,matrix,paint,finish,texture,contactMark,livery}) => {
      const m = mesh.material;
      const surface=CABIN_FINISHES[finish] ?? HANGAR_FINISHES[finish];
      gl.uniformMatrix4fv(u.world,false,matrix);
      if (surface?.tint) gl.uniform4f(u.color,...surface.tint,m.color[3]);
      else gl.uniform4fv(u.color,m.color);
      if (surface!==boundFinish) {
        boundFinish=surface;
        gl.uniform1i(u.cylindricalFinish,Boolean(surface?.cylindrical));
        if (surface) gl.uniform4fv(u.finish,surface.values);
        else gl.uniform4f(u.finish,0,0,0,0);
      }
      if (surface && surface.map!==boundMap) {
        boundMap=surface.map;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,this.finishTextures[boundMap]);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform3fv(u.emissive,m.emissive || [0,0,0]);
      gl.uniform1i(u.paint,paint);
      gl.uniform1i(u.contactMark,contactMark);
      gl.uniform1f(u.glass,m.glass??0);
      gl.uniform1i(u.textured,Boolean(texture));
      if (texture) gl.bindTexture(gl.TEXTURE_2D,texture);
      if (u.normalScale) gl.uniform1f(u.normalScale,m.normalMap?m.normalScale:0);
      if (m.normalMap && m.normalMap!==boundNormal) {
        boundNormal=m.normalMap;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D,boundNormal);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (livery!==boundLivery) {
        boundLivery=livery;
        if (livery) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D,livery.texture);
          gl.activeTexture(gl.TEXTURE0);
          gl.uniform4f(u.liveryCoat,...livery.lower,livery.strength);
          gl.uniform2f(u.liveryProjection,1/livery.scale,Number(livery.metal));
        } else gl.uniform4f(u.liveryCoat,0,0,0,0);
      }
      this.attribute(a.position,mesh.p,3); this.attribute(a.normal,mesh.n,3); this.attribute(a.uv,mesh.uv,2);
      if (mesh.indices) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
      } else gl.drawArrays(gl.TRIANGLES,0,mesh.count);
    };
    for (const item of this.opaque) if (visible(item)) draw(item);
    const distance = item => V.length(V.sub(this.eye,[item.matrix[12],item.matrix[13],item.matrix[14]]));
    const transparent=this.alpha.filter(visible).sort((a,b) => distance(b)-distance(a));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    transparent.forEach(draw);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

class Geometry {
  constructor() { this.p = []; this.n = []; this.uv = []; }
  triangle(a,b,c, uv = [[0,0],[0,0],[0,0]], normals) {
    if (!normals) {
      const n=V.unit(V.cross(V.sub(b,a),V.sub(c,a)));
      normals=[n,n,n];
    }
    this.p.push(...a,...b,...c); this.n.push(...normals.flat()); this.uv.push(...uv.flat());
  }
  quad(a,b,c,d) {
    this.triangle(a,b,c,[[0,0],[1,0],[1,1]]);
    this.triangle(a,c,d,[[0,0],[1,1],[0,1]]);
  }
  smoothQuad([a,b,c,d],[na,nb,nc,nd]) {
    this.triangle(a,b,c,undefined,[na,nb,nc]);
    this.triangle(a,c,d,undefined,[na,nc,nd]);
  }
  beam(a,b,width,depth = width) {
    const f = V.unit(V.sub(b,a));
    const r = V.scale(V.unit(V.cross(Math.abs(f[1]) > .95 ? [1,0,0] : UP,f)),width/2);
    const u = V.scale(V.cross(f,V.unit(r)),depth/2);
    const corners = p => [V.add(V.add(p,r),u),V.add(V.sub(p,r),u),V.sub(V.sub(p,r),u),V.sub(V.add(p,r),u)];
    const s = corners(a), e = corners(b);
    for (let i=0;i<4;i++) this.quad(s[i],s[(i+1)%4],e[(i+1)%4],e[i]);
    this.quad(...s); this.quad(...e);
  }
  cylinder(a,b,radius,steps = 20,r2 = radius) {
    const axis=V.sub(b,a), f=V.unit(axis), r=V.unit(V.cross(Math.abs(f[1]) > .95 ? [1,0,0] : UP,f));
    const u = V.cross(f,r);
    const slope=(radius-r2)/V.length(axis);
    const offset = t => V.add(V.scale(r,Math.cos(t)),V.scale(u,Math.sin(t)));
    for (let i=0;i<steps;i++) {
      const p=offset(i/steps*Math.PI*2), q=offset((i+1)/steps*Math.PI*2);
      const c=V.add(a,V.scale(p,radius)), d=V.add(a,V.scale(q,radius));
      const e=V.add(b,V.scale(q,r2)), g=V.add(b,V.scale(p,r2));
      const np=V.unit(V.add(p,V.scale(f,slope))), nq=V.unit(V.add(q,V.scale(f,slope)));
      this.smoothQuad([c,d,e,g],[np,nq,nq,np]);
      this.triangle(a,c,d); this.triangle(b,e,g);
    }
  }
  disc() {
    for (let i=0;i<32;i++) {
      const p = n => [Math.cos(n*Math.PI/16),Math.sin(n*Math.PI/16),0];
      this.triangle([0,0,0],p(i),p(i+1));
    }
  }
}

function shape(renderer, color, fill, texture = null, emissive = null, glass = 0) {
  const g = new Geometry();
  fill(g);
  return renderer.primitive(new Float32Array(g.p),new Float32Array(g.n),new Float32Array(g.uv),
    {color,blend:color[3]<1,emissive,glass},texture);
}
