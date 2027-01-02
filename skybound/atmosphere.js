import * as T from 'three';

// A tiled field shared by the cloud density and wind waves. Filtering the
// field before sampling suppresses scintillation during fast dives.
function windField() {
  const size = 256;
  let seed = 13117;
  const data = new Uint8Array(size * size * 2);
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const map = new T.DataTexture(data, size, size, T.RGFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}
export const air = windField();
const common = `
uniform sampler2D air;
uniform float time;
const vec3 sun=vec3(-.756,.520,-.397);
const vec3 mist=vec3(.456,.617,.716);
float field(vec2 p) {
  vec2 b=floor(p),r=fract(p);
  return texture2D(air,(b+r*r*(3.-2.*r)+.5)/256.).r;
}
`;

const skyFragment =
  common +
  `
varying vec3 ray;
uniform sampler2D panorama;
void main(){
 vec3 d=normalize(ray);
 float angle=atan(d.x,-d.z)*.15915494+.767;
 float y=max(d.y,.005);
 float elevation=asin(clamp(y,0.,1.))* .31831;
 float drift=.000016*time+dot(cameraPosition.xz,vec2(.000002,.000001));
 float v=elevation+.08*sin(elevation*6.283185);
 vec3 photo=texture2D(panorama,vec2(angle+drift*.12,.5+v)).rgb;
 float shine=max(0.,dot(d,sun));
 vec3 color=photo*vec3(.81,.97,1.13)+vec3(.055,.091,.132);
 color=mix(mist,color,smoothstep(.0,.17,y)*.93);
 color+=vec3(1.,.83,.5)*(.36*pow(shine,14.)+1.32*pow(shine,280.)+4.*smoothstep(.99986,.99998,shine));
 gl_FragColor=vec4(color,1.);
 #include <colorspace_fragment>
}`;

const lakeFragment =
  common +
  `
varying vec3 world;
varying vec3 depthTint;
varying vec4 projected;
uniform sampler2D reflected;
uniform float fogDensity;
void main(){
  vec3 view=cameraPosition-world;
  float dist=length(view);
  view/=max(.001,dist);
  float t=time*.12;
  vec2 p=world.xz;
  vec2 swell=texture2D(air,(p*vec2(.17,.37)+vec2(t,2.*t))/256.).rg-.5;
  vec2 ripples=texture2D(air,(p*vec2(.87,2.3)+vec2(-t,4.*t)+swell*.68)/256.).rg-.5;
  vec2 chop=texture2D(air,(p*vec2(4.,11.)+vec2(t,-8.*t))/256.).rg-.5;
  vec2 broad=texture2D(air,(p*vec2(.029,.088)+t)/256.).rg-.5;
  vec2 slopes=broad*.041+swell*.084+ripples*.129+chop*.108;
  vec3 n=normalize(vec3(slopes.x,1.,slopes.y));
  float fresnel=pow(1.-max(.0,dot(view,n)),4.);
  vec2 uv=projected.xy/max(projected.w,.00001)*.5+.5;
  uv+=slopes*vec2(.095,.39);
  float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
  vec3 reflection=mix(mist,texture2D(reflected,uv).rgb,smoothstep(0.,.025,edge));
  float shoal=smoothstep(.16,.65,depthTint.g);
  float bank=smoothstep(.08,.65,depthTint.r);
  vec3 sea=mix(vec3(.009,.081,.114),vec3(.027,.175,.144),shoal);
  sea=mix(sea,vec3(.231,.399,.299),bank*.68);
  sea*=.89+.21*field(p*.014)+.2*swell.y;
  vec3 color=mix(sea,reflection,.23+.69*fresnel);
  float gloss=max(dot(normalize(view+sun),n),0.);
  color+=vec3(1.,.868,.68)*(2.7*pow(gloss,1650.)+.2*pow(gloss,60.));
  color=mix(color,mist,1.-exp(-dist*dist*fogDensity*fogDensity));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`;

export function createWater() {
  const time = { value: 0 };
  const lake = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      air: { value: air },
      time,
      reflected: { value: null },
      mirror: { value: new T.Matrix4() },
      fogDensity: { value: 0.00031 },
    },
    vertexShader: `
    varying vec3 world;
    varying vec3 depthTint;
    varying vec4 projected;
    uniform mat4 mirror;
    void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      world=p.xyz;
      depthTint=color;
      projected=mirror*p;
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,
    fragmentShader: lakeFragment,
  });
  lake.userData.time = time;
  lake.userData.lake = true;
  return lake;
}

class Reflection {
  camera = new T.PerspectiveCamera();
  target = new T.WebGLRenderTarget(512, 288);
  direction = new T.Vector3();
  clip = new T.Plane();
  corner = new T.Vector4();
  plane = new T.Vector4();
  elapsed = Infinity;
  constructor(scene, sky) {
    this.sky = sky;
    this.scene = scene;
    sky.layers.enable(2);
  }
  connect() {
    this.scene.traverse((obj) => {
      if (obj.material?.userData.lake) this.water = obj.material;
    });
    if (!this.water) return;
    this.water.uniforms.reflected.value = this.target.texture;
  }
  update(camera, renderer, dt) {
    if (!this.water) this.connect();
    if (!this.water || !renderer) return;
    this.elapsed += dt;
    const v = camera.getWorldDirection(this.direction);
    if (this.elapsed < 1 / 30 && this.mirrorView && this.mirrorView.dot(v) > 0.999) return;
    this.elapsed = 0;
    if (!this.mirrorView) this.mirrorView = new T.Vector3();
    this.mirrorView.copy(v);
    const cam = this.camera;
    cam.layers.set(2);
    cam.position.copy(camera.position);
    cam.position.y = -Math.max(camera.position.y, 0.12);
    v.y = -v.y;
    cam.lookAt(v.add(cam.position));
    cam.updateMatrixWorld();
    const proj = cam.projectionMatrix.copy(camera.projectionMatrix);
    // Oblique near clipping plane at the lake surface excludes submerged terrain.
    this.clip.normal.set(0, 1, 0);
    this.clip.constant = 0;
    this.clip.applyMatrix4(cam.matrixWorldInverse);
    const { normal, constant } = this.clip;
    this.plane.set(normal.x, normal.y, normal.z, constant);
    const q = this.corner
      .set(Math.sign(normal.x), Math.sign(normal.y), 1, 1)
      .applyMatrix4(camera.projectionMatrixInverse);
    const dot = this.plane.dot(q);
    if (dot > 1e-4) {
      this.plane.multiplyScalar(2 / dot);
      const e = proj.elements;
      e[2] = this.plane.x;
      e[6] = this.plane.y;
      e[10] = this.plane.z + 1;
      e[14] = this.plane.w;
    }
    cam.projectionMatrixInverse.copy(proj).invert();
    this.water.uniforms.mirror.value.multiplyMatrices(proj, cam.matrixWorldInverse);
    this.water.uniforms.fogDensity.value = this.scene.fog?.density ?? 0.00031;
    const previous = renderer.getRenderTarget();
    this.sky.position.copy(cam.position);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, cam);
    renderer.setRenderTarget(previous);
    this.sky.position.copy(camera.position);
  }
}
export async function createSky(scene) {
  const path = 'textures/kloofendal.jpg';
  const photo = await new T.TextureLoader().loadAsync(globalThis.skyboundAssets?.[path] ?? path);
  photo.colorSpace = T.SRGBColorSpace;
  photo.wrapS = T.RepeatWrapping;

  const clock = { value: 0 };
  const sky = new T.Mesh(
    new T.SphereGeometry(10000, 36, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { panorama: { value: photo }, time: clock },
      vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}`,
      fragmentShader: skyFragment,
    }),
  );
  sky.renderOrder = 100;
  sky.frustumCulled = false;
  scene.add(sky);
  const mirror = new Reflection(scene, sky);
  return (camera, dt, renderer) => {
    clock.value += dt;
    sky.position.copy(camera.position);
    mirror.update(camera, renderer, dt);
  };
}
