import * as T from 'three';
import { air } from './atmosphere.js';

// The initial columns break into small droplets. Stretch each camera-facing
// fleck along its projected velocity so it rounds off at the top of its arc.
function spray(uniforms) {
  const quad = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const seeds = [];
  let seed = 8931;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let jet = 0; jet < 42; jet++) {
    const angle = ((jet + random() * 0.64) * Math.PI) / 21;
    const force = 0.65 + random() * 0.35;
    for (let i = 0; i < 14; i++) {
      const part = i / 13;
      seeds.push(angle + (random() - 0.5) * 0.19, force * (0.32 + part * 0.68), random(), part);
    }
  }
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 4));
  geometry.instanceCount = seeds.length / 4;
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 7);
  return new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
      attribute vec4 seed;
      uniform float age, power;
      varying vec2 disk;
      varying float fade;
      void main(){
        float t=max(0.,age-.053*seed.z);
        vec2 dir=vec2(cos(seed.x),sin(seed.x));
        float outward=power*(1.2+seed.z*2.3+.83*seed.w);
        float rise=power*seed.y*10.;
        float h=.04+t*(rise-13.*t);
        vec2 p=dir*(.19+outward*t);
        vec4 centre=modelViewMatrix*vec4(p.x,h,p.y,1.);
        vec2 v=(modelViewMatrix*vec4(dir.x*outward,rise-26.*t,dir.y*outward,0.)).xy;
        vec2 axis=normalize(v+vec2(.0001,0.));
        float breakup=smoothstep(.0,.33,t);
        float width=power*mix(.22,.05,breakup)*(.5+seed.z)*(.95-.38*seed.w);
        float lengthAlong=width+length(v)*mix(.042,.009,breakup);
        centre.xy+=axis*position.y*lengthAlong+vec2(axis.y,-axis.x)*position.x*width;
        disk=position.xy*2.;
        fade=smoothstep(-.025,.08,h)*(1.-smoothstep(.58,1.1,age));
        gl_Position=projectionMatrix*centre;
      }`,
      fragmentShader: `
      varying vec2 disk;
      varying float fade;
      void main(){
        float r=dot(disk,disk);
        gl_FragColor=vec4(mix(vec3(1.),vec3(.43,.81,.89),r),fade*.87*(1.-smoothstep(.19,1.,r)));
        #include <colorspace_fragment>
      }`,
    }),
  );
}

function foam(uniforms) {
  const plane = new T.PlaneGeometry(12, 12);
  plane.rotateX(-Math.PI / 2);
  return new T.Mesh(
    plane,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 p;
      void main(){
        p=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform sampler2D grain;
      uniform float age,power;
      varying vec2 p;
      void main(){
        float expansion=.26+power*(3.55*age-1.03*age*age);
        vec2 q=p/expansion;
        vec2 wave=texture2D(grain,q*.036+age*.004).rg-.5;
        float bubbles=texture2D(grain,q*.16+wave*.01).r;
        float r=length(p)+wave.x*.17+wave.y*.095;
        float d=expansion-r;
        float edge=1.-smoothstep(.035,.19,abs(d));
        float wake=smoothstep(.0,.23,d)*(1.-smoothstep(.42,1.45,d));
        float suds=smoothstep(.19,.76,bubbles+wave.y*.47);
        float rings=pow(.5+.5*cos(d*18.),7.)*wake;
        float a=(edge*(.41+.49*suds)+wake*suds*.6+rings*.34)*(1.-smoothstep(.31,1.3,age));
        gl_FragColor=vec4(mix(vec3(.28,.72,.81),vec3(.97,1.,1.),suds),a);
        #include <colorspace_fragment>
      }`,
    }),
  );
}

export class Splash {
  group = new T.Group();
  uniforms = { age: { value: 0 }, power: { value: 1 }, grain: { value: air } };
  entry = null;
  constructor(scene) {
    this.group.visible = false;
    this.group.add(foam(this.uniforms), spray(this.uniforms));
    scene.add(this.group);
  }
  step(entry, dt) {
    if (entry && entry !== this.entry) {
      this.group.position.set(entry.x, entry.y + 0.085, entry.z);
      this.uniforms.age.value = 0;
      this.uniforms.power.value = 0.78 + 0.57 * T.MathUtils.smoothstep(entry.speed, 0, 130);
    } else if (entry) this.uniforms.age.value += dt;
    this.entry = entry;
    this.group.visible = !!entry && this.uniforms.age.value < 1.3;
  }
}
