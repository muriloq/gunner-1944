const radians = degrees => degrees * Math.PI / 180;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t*t*(3-2*t);
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const approach = (value, target, step) => value + clamp(target - value, -step, step);
const V = {
  add: (a, b) => a.map((x, i) => x + b[i]),
  sub: (a, b) => a.map((x, i) => x - b[i]),
  scale: (a, s) => a.map(x => x * s),
  mix: (a, b, t) => a.map((x, i) => lerp(x, b[i], t)),
  dot: (a, b) => a.reduce((s, x, i) => s + x * b[i], 0),
  cross: ([x, y, z], [a, b, c]) => [y*c-z*b, z*a-x*c, x*b-y*a],
  length: a => Math.hypot(...a),
  unit: a => V.scale(a, 1 / (V.length(a) || 1))
};
const UP = [0, 1, 0];
const quaternion = (axis, angle) => [...V.scale(axis, Math.sin(angle/2)), Math.cos(angle/2)];

function direction(yaw, pitch) {
  return [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
}

function axes(right, up, forward, position) {
  return new Float32Array([...right, 0, ...up, 0, ...forward, 0, ...position, 1]);
}

const identity = () => axes([1,0,0], UP, [0,0,1], [0,0,0]);

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c*4+r] = a[r]*b[c*4] + a[r+4]*b[c*4+1] + a[r+8]*b[c*4+2] + a[r+12]*b[c*4+3];
    }
  }
  return out;
}

function trs({translation: p = [0,0,0], rotation: [x,y,z,w] = [0,0,0,1], scale: [a,b,c] = [1,1,1]}) {
  return axes(
    [a*(1-2*(y*y+z*z)), a*2*(x*y+z*w), a*2*(x*z-y*w)],
    [b*2*(x*y-z*w), b*(1-2*(x*x+z*z)), b*2*(y*z+x*w)],
    [c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*(x*x+y*y))], p
  );
}

function transform(m, [x,y,z], point = 1) {
  return [
    m[0]*x+m[4]*y+m[8]*z+m[12]*point,
    m[1]*x+m[5]*y+m[9]*z+m[13]*point,
    m[2]*x+m[6]*y+m[10]*z+m[14]*point
  ];
}

function inversePoint(m, p) {
  const d = V.sub(p, [m[12], m[13], m[14]]);
  return [V.dot(d, m.subarray(0,3)), V.dot(d, m.subarray(4,7)), V.dot(d, m.subarray(8,11))];
}

function attitude(yaw, pitch, roll, position) {
  const forward = direction(yaw, pitch);
  const horizontal = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const vertical = V.cross(forward, horizontal);
  const right = V.add(V.scale(horizontal, Math.cos(roll)), V.scale(vertical, -Math.sin(roll)));
  return axes(right, V.cross(forward, right), forward, position);
}

// Game axes are X starboard, Y up, Z forward. GLB uses -Z toward the nose.
const nativeToGame = z => axes([1,0,0], UP, [0,0,-1], [0,0,z]);

function viewMatrix(eye, forward, up) {
  const right = V.unit(V.cross(up, forward));
  const vertical = V.cross(forward, right);
  const back = V.scale(forward, -1);
  return axes([right[0], vertical[0], back[0]], [right[1], vertical[1], back[1]],
    [right[2], vertical[2], back[2]], [-V.dot(right, eye), -V.dot(vertical, eye), -V.dot(back, eye)]);
}

const FOV = radians(50);
const HANGAR_FOV = radians(60);
const VIEW_DISTANCE = 6500;
function projection(aspect,fov=FOV) {
  const f = 1 / Math.tan(fov/2), near = .035, far = VIEW_DISTANCE;
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0]);
}

function project(matrix, [x,y,z]) {
  const w = matrix[3]*x + matrix[7]*y + matrix[11]*z + matrix[15];
  if (w <= .001) return null;
  return [
    (matrix[0]*x + matrix[4]*y + matrix[8]*z + matrix[12]) / w,
    (matrix[1]*x + matrix[5]*y + matrix[9]*z + matrix[13]) / w
  ];
}

function slabEntry(min, max, start, delta, limit) {
  let near = 0, far = limit;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(delta[i]) < 1e-10) {
      if (start[i] < min[i] || start[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i]-start[i])/delta[i], b = (max[i]-start[i])/delta[i];
    near = Math.max(near, Math.min(a,b));
    far = Math.min(far, Math.max(a,b));
    if (near > far) return Infinity;
  }
  return near;
}

function triangleBVH(triangles) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for(const tri of triangles) for(let i=0;i<3;i++) {
    min[i]=Math.min(min[i],tri.min[i]);
    max[i]=Math.max(max[i],tri.max[i]);
  }
  if (triangles.length<=12) return {min,max,triangles};
  const extent=V.sub(max,min), axis=extent.indexOf(Math.max(...extent));
  triangles.sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis]));
  const split=triangles.length>>1;
  return {min,max,left:triangleBVH(triangles.slice(0,split)),right:triangleBVH(triangles.slice(split))};
}

// The hierarchy prunes the search. The final hit is on a rendered triangle.
class TriangleCollider {
  constructor(items) {
    this.parts = items.map(({positions,matrix=identity(),name})=>{
      const triangles=[];
      for (let i=0;i<positions.length;i+=9) {
        const a=transform(matrix,positions.subarray(i,i+3));
        const b=transform(matrix,positions.subarray(i+3,i+6));
        const c=transform(matrix,positions.subarray(i+6,i+9));
        const min=a.map((v,k)=>Math.min(v,b[k],c[k])), max=a.map((v,k)=>Math.max(v,b[k],c[k]));
        triangles.push({a,e:V.sub(b,a),f:V.sub(c,a),min,max});
      }
      return {name,tree:triangleBVH(triangles)};
    });
  }

  hit(from,to,include=null) {
    const d=V.sub(to,from);
    let t=1, name=null;
    function visit(node,part) {
      if (slabEntry(node.min,node.max,from,d,t)===Infinity) return;
      if (!node.triangles) {
        visit(node.left,part);
        visit(node.right,part);
        return;
      }
      for (const {a,e,f} of node.triangles) {
        const p=V.cross(d,f), det=V.dot(e,p);
        if (Math.abs(det)<1e-9) continue;
        const v=V.sub(from,a), u=V.dot(v,p)/det;
        if (u<0 || u>1) continue;
        const q=V.cross(v,e), w=V.dot(d,q)/det;
        if (w<0 || u+w>1) continue;
        const time=V.dot(f,q)/det;
        if (time>1e-6 && time<=t) {
          t=time;
          name=part;
        }
      }
    }
    for (const part of this.parts) if (!include || include(part.name)) visit(part.tree,part.name);
    return name ? {t,name} : null;
  }
}

function segmentEllipsoid(from, to, center, radii) {
  const a = V.sub(from,center).map((x,i) => x/radii[i]);
  const b = V.sub(to,from).map((x,i) => x/radii[i]);
  const c = V.dot(a,a)-1, aa = V.dot(b,b), ab = V.dot(a,b);
  if (c <= 0) return 0;
  const discriminant = ab*ab-aa*c;
  if (discriminant < 0 || !aa) return Infinity;
  const t = (-ab-Math.sqrt(discriminant))/aa;
  return t >= 0 && t <= 1 ? t : Infinity;
}
