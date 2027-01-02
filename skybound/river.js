import * as T from 'three';
import { air } from './atmosphere.js';

const FALLS = [
  [132, 163],
  [615, 647],
];
const smooth = (a, b, x) => T.MathUtils.smoothstep(x, a, b);

// The longitudinal texture coordinate measures travel time. An eddy of
// whitewater stretches as gravity accelerates it down the rock face.
function riverbed(channel) {
  const origin = channel(0);
  const radius = origin.width * 0.5 + 3;
  const rows = [],
    n = 24;
  for (let i = 16; i > 0; i--) {
    const a = (i * Math.PI) / 32;
    const s = -radius * Math.sin(a);
    const spring = channel(s);
    rows.push({ ...spring, width: (spring.width + 6) * Math.max(0.001, Math.cos(a)), s });
  }
  for (let s = 0; s <= 880;) {
    const c = channel(s);
    rows.push({ ...c, width: c.width + 6, s });
    s += FALLS.some(([a, b]) => s >= a - 4 && s < b + 4) ? 0.25 : 1;
  }
  const pos = [],
    flow = [],
    index = [];
  let seconds = 0;
  rows.forEach(({ s, x, y, width }, i) => {
    let cascade = 0,
      splash = 0,
      drop = 0;
    for (const [a, b] of FALLS) {
      const sheet = smooth(a - 6, a + 4, s) * (1 - smooth(b - 2, b + 6, s));
      cascade += sheet;
      drop += sheet * smooth(a, b, s);
      splash += smooth(b - 7, b + 1, s) * (1 - smooth(b + 2, b + 32, s));
    }
    if (i) {
      const prev = rows[i - 1];
      const speed = 3.8 + Math.sqrt(drop * 2450) + cascade * 3.6 + splash * 5;
      seconds += Math.hypot(x - prev.x, y - prev.y, s - prev.s) / speed;
    }
    for (let j = 0; j <= n; j++) {
      const k = i * (n + 1) + j,
        u = (2 * j) / n - 1;
      const edge = Math.abs(u);

      // Carry the surface just into the banks. Edge strips turn down to
      // cover the space between the sheet and the stream bed at oblique angles.
      const lip = edge === 1 ? 1 : 0;
      const surface = y + 0.07 - 0.65 * smooth(852, 880, s);
      pos.push(x + u * width * 0.5, surface - lip * (0.78 + cascade * 2.7), -s);
      flow.push(u, seconds, cascade, splash);
      if (i && j) index.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('flow', new T.Float32BufferAttribute(flow, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const vertexShader = `
attribute vec4 flow;
uniform float time;
varying vec3 world, face;
varying vec4 current;
#ifdef STREAM
varying float bankDistance;
#endif
void main(){
  current=flow;
  #ifdef STREAM
    bankDistance=uv.x;
  #endif
  face=normal;
  world=position;
  float wave=sin(position.x*1.3+position.z*.53+time*3.6)*.5+sin(position.x*2.2+position.z*1.12+time*5.3)*.28;
  world+=normal*wave*(.073+.18*flow.z+.22*flow.w);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fragmentShader = `
uniform float time;
uniform sampler2D air;
varying vec3 world, face;
varying vec4 current;
#ifdef STREAM
varying float bankDistance;
#endif
vec2 sampleWind(vec2 pt){return texture2D(air,pt/256.).rg;}
void main(){
  float fall=current.z, pool=current.w;
  #ifdef STREAM
    float edge=bankDistance;
  #else
    float edge=length(vec2(current.x,max(0.,world.z)*.093));
  #endif
  float across=current.x*11.;
  float travel=current.y-time;
  vec3 eye=cameraPosition-world;
  float dist=length(eye);
  eye=normalize(eye);
  vec2 eddy=sampleWind(vec2(across*.26,travel*.58))-.5;
  vec2 uv=vec2(across,travel)+eddy*.6;
  vec2 tide=sampleWind(uv*vec2(1.18,1.28))-.5;
  vec2 ripple=sampleWind(vec2(uv.x*2.38,travel*7.)+tide*.67)-.5;
  vec2 shimmer=sampleWind(vec2(across*7.,travel*26.)+tide*2.)-.5;
  vec2 slopes=.23*ripple+.21*shimmer+.17*tide+.19*eddy;
  vec3 N=normalize(face+vec3(slopes.x,slopes.y*fall,slopes.y));
  vec3 sun=vec3(-.756,.520,-.397);
  float sparkle=pow(max(dot(normalize(eye+sun),N),0.),475.);
  float fresnel=pow(1.-clamp(abs(dot(eye,N)),0.,1.),3.);
  float strands=.5+.51*tide.x+.32*ripple.y+.17*shimmer.x;
  float arch=smoothstep(.54,1.,edge+eddy.x*.12);
  vec3 deep=mix(vec3(.009,.096,.118),vec3(.033,.215,.19),.5+eddy.x);
  vec3 river=mix(deep,vec3(.10,.265,.231),arch);
  vec3 sky=vec3(.315,.515,.698)+.095*tide.y;
  river=mix(river,sky,.08+.55*fresnel);
  river+=vec3(1.,.95,.8)*sparkle*.96;
  float bank=smoothstep(.71,.9,edge+.13*eddy.y+.11*ripple.x);
  float breaker=smoothstep(.55,.82,strands+.24*eddy.y);
  float froth=bank*(.55+.38*strands)+breaker*(.35+arch*.58);
  float ribbons=smoothstep(.17,.75,strands+.31*eddy.x);
  float waterfall=fall*(.42+.58*ribbons);
  float boil=pool*(.33+.67*smoothstep(.16,.66,strands+.46*ripple.x));
  float whitewater=clamp(max(waterfall,boil)+froth,0.,1.);
  vec3 foam=mix(vec3(.352,.593,.63),vec3(.92,.99,1.),clamp(.43+strands*.64+shimmer.x*.41,0.,1.));
  vec3 color=mix(river,foam,whitewater);
  color*=.79+.31*max(dot(N,sun),0.)+.10*eddy.x;
  color=mix(color,vec3(.456,.617,.716),1.-exp(-dist*dist*.0000000961));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`;

// Two scales of spray share a draw call: a fine ballistic fan at the impact
// line and much slower billows entrained in the rising air beyond the falls.
function mist(sites, uniforms) {
  const plane = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  const points = [],
    directions = [],
    params = [];
  let seed = 84927;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const { x, y, z, width, dx, dz } of sites) {
    for (let i = 0; i < 260; i++) {
      const size = i < 46 ? 1 : 0;
      const across = (random() - 0.5) * width * 0.83,
        distance = random() * 2;
      points.push(x - dz * across + dx * distance, y + 0.05, z + dx * across + dz * distance);
      directions.push(dx, dz);
      params.push(random(), random(), random(), size);
    }
  }
  geometry.setAttribute('downstream', new T.InstancedBufferAttribute(new Float32Array(directions), 2));
  geometry.setAttribute('source', new T.InstancedBufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('params', new T.InstancedBufferAttribute(new Float32Array(params), 4));
  geometry.instanceCount = points.length / 3;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      attribute vec4 params;
      attribute vec3 source;
      attribute vec2 downstream;
      uniform float time;
      varying vec2 coords;
      varying vec3 life;
      void main(){
        coords=uv;
        float vapor=params.w, phase=fract(params.x+time*mix(.65,.14,vapor)*(.67+params.y));
        float arc=4.*phase*(1.-phase);
        vec3 pos=source;
        pos.xz+=vec2(-downstream.y,downstream.x)*(params.z-.41)*phase*10.;
        pos.xz+=downstream*phase*(4.+params.y*7.);
        pos.y+=mix(arc*(1.+params.z*4.),phase*(4.+10.*params.z),vapor);
        float size=mix(.21+params.y*.55,5.+phase*11.,vapor);
        vec4 centre=viewMatrix*vec4(pos,1.);
        life=vec3(arc*mix(.68,.116,vapor)*smoothstep(.0,6.,-centre.z),params.x,phase);
        centre.xy+=position.xy*size;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader: `
      uniform sampler2D air;
      varying vec2 coords;
      varying vec3 life;
      void main(){
        vec2 p=coords-.5;
        vec2 uv=p*4.+life.y*190.+life.z;
        float cloud=texture2D(air,uv/256.).r*.65+texture2D(air,uv*3./256.).g*.35;
        float a=life.x*(1.-smoothstep(.02,.255,dot(p,p)))*(.15+1.37*cloud);
        gl_FragColor=vec4(.8,.916,.98,a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  geometry.boundingSphere = new T.Sphere().setFromPoints(sites.map(({ x, y, z }) => new T.Vector3(x, y, z)));
  geometry.boundingSphere.radius += 50;
  return mesh;
}

function mount(scene, geometry, sites, stream) {
  const uniforms = { time: { value: 0 }, air: { value: air } };
  const water = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      defines: stream ? { STREAM: 1 } : {},
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
    }),
  );
  water.layers.enable(2);
  scene.add(water);
  if (sites.length) scene.add(mist(sites, uniforms));
  return (dt) => {
    uniforms.time.value += dt;
  };
}

export function createRiver(scene, channel) {
  const sites = FALLS.map(([, b]) => ({ ...channel(b + 1), z: -b - 1, dx: 0, dz: -1 }));
  return mount(scene, riverbed(channel), sites, false);
}

// Bisect the directions of adjacent segments to share one seam across each bend.
function direction(points, i) {
  const prev = points[Math.max(0, i - 1)],
    next = points[Math.min(points.length - 1, i + 1)];
  const dx = next.x - prev.x,
    dz = next.z - prev.z,
    length = Math.hypot(dx, dz);
  return length > 1e-6 ? { dx: dx / length, dz: dz / length } : { dx: 0, dz: -1 };
}

export function createStream(group, river) {
  const { points, falls = [] } = river;
  if (points.length < 2) throw new RangeError('River needs two or more points');
  const sites = falls.map((i) => ({ ...points[i], ...direction(points, i) }));
  const strips = 16,
    last = points.length - 1;
  const xyz = [],
    flow = [],
    uv = [],
    indices = [];
  let seconds = 0;
  function row(i, angle) {
    const { x, y, z, width, cascade = 0, splash = 0 } = points[i];
    const { dx, dz } = direction(points, i);
    const radius = width * 0.5 + 3;
    // Semicircular ends match the rounded distance field of the terrain cut.
    const along = Math.sin(angle),
      span = Math.max(0.001, Math.cos(angle));
    const travel = seconds + (radius * along) / 3.8;
    const level = y + 0.07 - 0.42 * (1 - smooth(0, 1, y));
    for (let j = 0; j <= strips; j++) {
      const k = xyz.length / 3,
        u = ((j * 2) / strips - 1) * span;
      const radial = Math.hypot(u, along);
      const skirt = smooth(0.93, 1, radial) * (0.85 + 3 * cascade);
      xyz.push(x + radius * (dx * along - dz * u), level - skirt, z + radius * (dz * along + dx * u));
      flow.push(u, travel, +cascade, +splash);
      // Shore foam keeps its width in metres as the channel opens into a pool.
      uv.push(Math.max(0, 1 - (1 - radial) * radius * 0.086), 0);
      if (k > strips && j > 0) indices.push(k - strips - 2, k - strips - 1, k, k - strips - 2, k, k - 1);
    }
  }
  for (let j = 8; j > 0; j--) row(0, (-Math.PI * j) / 16);
  for (let i = 0; i <= last; i++) {
    if (i) {
      const a = points[i - 1],
        b = points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
      const whitewater = ((+a.cascade || 0) + (+b.cascade || 0)) * 0.5;
      const speed = 3.8 + whitewater * 27 + (b.splash || 0) * 5;
      seconds += length / speed;
    }
    row(i, 0);
  }
  for (let j = 1; j <= 8; j++) row(last, (Math.PI * j) / 16);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('flow', new T.Float32BufferAttribute(flow, 4));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return mount(group, g, sites, true);
}
