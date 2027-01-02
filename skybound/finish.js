import * as T from 'three';

const vertexShader = `varying vec2 uvScreen;
void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const blur = `
varying vec2 uvScreen;
uniform sampler2D image;
uniform vec2 stepUV;
uniform float threshold;
void main(){
 vec3 sum=vec3(0.);
 for(int i=-3;i<=3;i++){
  float f=float(i);
  vec3 c=texture2D(image,uvScreen+f*stepUV).rgb;
  sum+=max(c-threshold,vec3(0.))*exp(-.22*f*f);
 }
 gl_FragColor=vec4(sum*.269,1.);
}`;
const composite = `
varying vec2 uvScreen;
uniform sampler2D image,glow,depth,sunDepth;
uniform mat4 viewToSun,worldFromEye;
uniform sampler2D vapour;
uniform float seconds;
uniform vec2 px,aspect;
uniform float nearZ,farZ;
uniform vec3 sunUV;
float linearZ(vec2 p){
 float d=texture2D(depth,p).x;
 return nearZ/(1.-d*(1.-nearZ/farZ));
}
vec3 positionAt(vec2 p){
 return vec3((p*2.-1.)*aspect,-1.)*linearZ(p);
}
// Estimate near-field occlusion in view space. Reject unrelated silhouettes.
float occlusion(vec3 p){
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 normal=normalize(cross(dx,dy));
 float radius=clamp(-p.z*.074,.22,6.);
 vec2 direction=vec2(.7071,.7071);
 float occ=0.;
 for(int i=0;i<12;i++){
   direction=mat2(-.7374,.6755,-.6755,-.7374)*direction;
   vec2 duv=direction*radius*(float(i)+1.)/(24.*aspect*(-p.z));
   vec3 delta=positionAt(uvScreen+duv)-p;
   float len=length(delta);
   occ+=max(0.,dot(normal,delta)/max(.0001,len)-.12)*(1.-smoothstep(.0,radius,len));
 }
 return clamp(1.-occ*.149,.54,1.);
}
float shadow(vec3 pos){
 vec3 q=(viewToSun*vec4(pos,1.)).xyz*.5+.5;
 float fade=smoothstep(.36,.5,max(abs(q.x-.5),abs(q.y-.5)));
 float sum=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
  float z=texture2D(sunDepth,q.xy+vec2(float(x),float(y))/1536.).x;
  sum+=smoothstep(.00024,.00079,q.z-z);
 }
 return (1.-fade)*sum/9.;
}
void main(){
 vec2 uv=uvScreen;
 vec3 p=positionAt(uv);
 vec3 color=texture2D(image,uv).rgb;
 vec3 adjacent=(texture2D(image,uv+vec2(px.x,0)).rgb+texture2D(image,uv-vec2(px.x,0)).rgb+
 texture2D(image,uv+vec2(0,px.y)).rgb+texture2D(image,uv-vec2(0,px.y)).rgb)*.25;
 color+=clamp((color-adjacent)*.09,vec3(-.025),vec3(.045));
 if(-p.z<150.){
  color*=mix(occlusion(p),1.,smoothstep(65.,150.,-p.z));
  color*=mix(vec3(1.),vec3(.48,.56,.68),shadow(p));
 }
 // Integrate bands of windblown lake mist only as far as visible geometry.
 if(-p.z>150.){
  vec3 ray=mat3(worldFromEye)*normalize(p);
  float path=min(3300.,length(p));
  float fog=0.;
  for(int i=0;i<12;i++){
    vec3 q=worldFromEye[3].xyz+ray*(path*(float(i)+.5)/12.);
    vec2 uvAir=(q.xz-vec2(seconds*3.,0.))/155000.;
    float bank=texture2D(vapour,uvAir).r*.68+texture2D(vapour,uvAir*4.1).r*.32;
    float layer=abs(q.y-115.-(bank-.5)*190.);
    fog+=smoothstep(.44,.77,bank)*(1.-smoothstep(5.,129.,layer));
  }
  color=mix(color,vec3(.625,.718,.747),1.-exp(-fog*path*.000051));
 }
 vec3 bloom=texture2D(glow,uv).rgb;
 color+=bloom*.28;
 // Depth-masked rays only near the solar disc, never across the whole frame.
 vec2 delta=sunUV.xy-uv;
 float falloff=max(0.,1.-length(delta*vec2(aspect.x/aspect.y,1.))*1.25);
 if(sunUV.z>0. && falloff>.0){
  float rays=0.;
  for(int i=1;i<=16;i++){
   vec2 sampleUV=uv+delta*(float(i)*.058);
   rays+=smoothstep(4500.,8800.,linearZ(sampleUV));
  }
  color+=vec3(1.,.8,.51)*rays*.008*falloff*falloff;
 }
 color=max(color,vec3(.0));
 // Filmic shoulder, restrained warm highlights and cool shaded detail.
 color*=vec3(1.03,1.,.98);
 color=(color*(2.21*color+.14))/(color*(2.04*color+.68)+.21);
 float luminance=dot(color,vec3(.2126,.7152,.0722));
 color=mix(vec3(luminance),color,.96);
 color*=1.-.21*dot(uv-.5,uv-.5);
 gl_FragColor=vec4(color,1.);
 #include <colorspace_fragment>
}`;
function pass(fragmentShader, uniforms) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
}
export class Finish {
  constructor(renderer, scene, camera, vapour) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    const hdr = renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType;
    this.image = new T.WebGLRenderTarget(1, 1, {
      type: hdr,
      depthTexture: new T.DepthTexture(1, 1),
      samples: 2,
    });
    this.blurA = new T.WebGLRenderTarget(1, 1, { type: hdr, depthBuffer: false });
    this.blurB = this.blurA.clone();
    this.shadows = new T.WebGLRenderTarget(1536, 1536, { depthTexture: new T.DepthTexture(1536, 1536) });
    this.light = new T.OrthographicCamera(-40, 40, 40, -40, 0.1, 180);
    this.light.layers.set(3);
    // Only actors and vegetation cast small-scale shadows. Terrain uses its own horizon.
    scene.traverse((o) => {
      if (
        o.isMesh &&
        (!o.isInstancedMesh || o.instanceMatrix.count < 100000) &&
        !o.material.transparent &&
        !o.material.isShaderMaterial
      )
        o.layers.enable(3);
    });
    this.sun = new T.Vector3(-0.8, 0.55, -0.42).normalize();
    this.screen = new T.Scene();
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
    this.blur = pass(blur, {
      image: { value: null },
      stepUV: { value: new T.Vector2() },
      threshold: { value: 0 },
    });
    this.resolve = pass(composite, {
      image: { value: this.image.texture },
      depth: { value: this.image.depthTexture },
      vapour: { value: vapour },
      seconds: { value: 0 },
      worldFromEye: { value: camera.matrixWorld },
      sunDepth: { value: this.shadows.depthTexture },
      viewToSun: { value: new T.Matrix4() },
      glow: { value: this.blurB.texture },
      px: { value: new T.Vector2() },
      aspect: { value: new T.Vector2() },
      nearZ: { value: camera.near },
      farZ: { value: camera.far },
      sunUV: { value: new T.Vector3() },
    });
    this.size = new T.Vector2();
  }
  render(p, seconds) {
    const { camera, scene, renderer, light, image, resolve, quad, screen, blur, blurA, blurB } = this;
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    image.setSize(w, h);
    const bw = Math.ceil(w / 4),
      bh = Math.ceil(h / 4);
    blurA.setSize(bw, bh);
    blurB.setSize(bw, bh);
    light.position.copy(p).addScaledVector(this.sun, 85);
    light.lookAt(p);
    renderer.setRenderTarget(this.shadows);
    renderer.render(scene, light);
    renderer.setRenderTarget(image);
    renderer.render(scene, camera);
    quad.material = blur;
    const b = blur.uniforms;
    b.stepUV.value.set(1.55 / bw, 0);
    b.image.value = image.texture;
    b.threshold.value = 0.73;
    renderer.setRenderTarget(blurA);
    renderer.render(screen, camera);
    b.stepUV.value.set(0, 1.55 / bh);
    b.image.value = blurA.texture;
    b.threshold.value = 0;
    blur.uniformsNeedUpdate = true;
    renderer.setRenderTarget(blurB);
    renderer.render(screen, camera);
    const u = resolve.uniforms;
    u.seconds.value = seconds;
    u.viewToSun.value
      .multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
      .multiply(camera.matrixWorld);
    u.px.value.set(1 / w, 1 / h);
    u.aspect.value.set(
      camera.projectionMatrixInverse.elements[0],
      camera.projectionMatrixInverse.elements[5],
    );
    const uv = u.sunUV.value.copy(this.sun).multiplyScalar(100).add(camera.position).project(camera);
    uv.set(uv.x * 0.5 + 0.5, uv.y * 0.5 + 0.5, 1 - uv.z);
    quad.material = resolve;
    renderer.setRenderTarget(null);
    renderer.render(screen, camera);
  }
}
