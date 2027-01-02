import { plan, planWidth, planLength } from './valley.js';
import * as T from 'three';

// Poly Haven CC0 scans. The standalone build embeds the same texture files.
export async function loadGround() {
  const loader = new T.TextureLoader();
  const maps = await Promise.all(
    ['sparse_grass', 'rock_face_03', 'rocky_terrain'].flatMap((name) =>
      ['diff', 'nor_gl'].map(async (kind) => {
        const file = 'textures/' + name + '_' + kind + '_1k.jpg';
        const map = await loader.loadAsync(globalThis.skyboundAssets?.[file] ?? file);
        map.wrapS = map.wrapT = T.RepeatWrapping;
        if (kind === 'diff') map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        return { value: map };
      }),
    ),
  );
  const [grass, grassN, stone, stoneN, talus, talusN] = maps;
  const layout = new T.DataTexture(plan, planWidth, planLength, T.RGBAFormat);
  layout.generateMipmaps = true;
  layout.minFilter = T.LinearMipmapLinearFilter;
  layout.magFilter = T.LinearFilter;
  layout.needsUpdate = true;
  return new T.ShaderMaterial({
    uniforms: { layoutMap: { value: layout }, grass, grassN, stone, stoneN, talus, talusN },
    vertexShader: `
 attribute vec3 color,district;
 varying vec3 pt, slope, mask;
 void main(){
  pt=(modelMatrix*vec4(position,1.)).xyz;
  slope=color; mask=district;
  gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
 }`,
    fragmentShader: `
 uniform sampler2D layoutMap,grass,grassN,stone,stoneN,talus,talusN;
 varying vec3 pt,slope,mask;
 float hash(vec2 p){
   vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
   v+=dot(v,v.yzx+33.33);
   return fract((v.x+v.y)*v.z);
 }
 float noise(vec2 p){
  vec2 a=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
 }
 vec3 cliff(sampler2D tex,vec3 p,vec3 w){
   return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;
 }
 void main(){
  vec3 view=normalize(cameraPosition-pt);
  float distanceToEye=distance(cameraPosition,pt);
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 w=pow(abs(n),vec3(4.));
  w/=dot(w,vec3(1.));
  float band=noise(pt.xz*.005+pt.y*.003);
  float folds=noise(pt.xz*.052+band*3.);
  float grain=noise(pt.xz*.42+pt.y*.19);
  float variation=(band-.5)*.25+(folds-.5)*.15+(grain-.5)*.08;
  // Blend meadow, loose scree, exposed rock and snow by slope and height.
  float slopeY=n.y+variation;
  float green=smoothstep(.61,.9,slopeY)*(1.-smoothstep(540.,750.,pt.y+variation*550.))*smoothstep(2.,14.,pt.y+variation*28.);
  float wall=(1.-smoothstep(.47,.79,slopeY))*smoothstep(5.,45.,pt.y);
  float snow=smoothstep(714.,840.,pt.y+variation*650.+(n.z*.5+.3*n.x)*77.)*smoothstep(.37,.92,slopeY+(.43-grain)*.19);
  vec2 uv=pt.xz*.32;
  vec3 blade=texture2D(grass,uv).rgb;
  vec3 gravel=texture2D(talus,pt.xz*.14).rgb;
  vec3 stoneUV=pt*.073;
  stoneUV.y+=.22*stoneUV.x+.12*stoneUV.z;
  vec3 slabs=cliff(stone,stoneUV,w);
  vec3 mass=cliff(stone,stoneUV*.071,w);
  vec3 ledge=mix(slabs,mass,smoothstep(35.,580.,distanceToEye));
  vec3 pasture=mix(vec3(.045,.085,.035),vec3(.30,.335,.088),smoothstep(.12,.84,band*.78+folds*.22));
  pasture*=clamp(.42+blade.g*4.8,.44,1.68);
  vec3 scree=mix(gravel,vec3(.22,.18,.135),.35)*(.68+.58*folds);
  vec3 base=mix(scree,pasture,green);
  vec3 rock=mix(ledge,vec3(.16,.146,.14),.13)*(.43+1.05*mass.r+.24*folds);
  float rift=noise(vec2(dot(pt.xz,vec2(.052,.043))+pt.y*.013,pt.y*.012)+folds*.49);
  rock*=.53+.77*smoothstep(.18,.64,rift);
  rock*=.72+.52*smoothstep(.25,.78,noise(pt.xz*.013+pt.y*.01));
  base=mix(base,rock,wall);
  float treeBelt=smoothstep(.45,.76,slopeY)*smoothstep(3.,56.,pt.y)*(1.-smoothstep(410.,660.,pt.y+variation*520.));
  float woods=smoothstep(.32,.66,noise(pt.xz*.0062+45.)*.59+folds*.25+grain*.16);
  base=mix(base,vec3(.022,.06,.03)*(.56+.47*grain+.52*folds),woods*treeBelt*smoothstep(38.,162.,distanceToEye));
  base=mix(base,vec3(.9,.94,1.)*(.60+.21*folds+.21*grain),snow);
  vec4 plot=texture2D(layoutMap,(vec2(pt.x,-pt.z)+vec2(256.5,100.5))/vec2(512.,1024.));
  plot=max(plot,vec4(mask.xy,0.,mask.z));
  float dirt=smoothstep(.08,.95,plot.r+(grain-.5)*.42);
  vec3 soil=mix(vec3(.35,.192,.084),gravel,.48)*(.75+.45*grain);
  base=mix(base,soil,dirt);
  base=mix(base,mix(vec3(.52,.32,.047),vec3(.26,.153,.039),.5+.5*sin(pt.x*4.6+pt.z*.33))*(.61+grain*.68),plot.g);
  base*=1.-.58*plot.a;
  vec3 small=mix(texture2D(talusN,pt.xz*.14).xyz,texture2D(grassN,uv).xyz,green)*2.-1.;
  vec3 chips=cliff(stoneN,stoneUV,w)*2.-1.;
  vec3 creases=cliff(stoneN,stoneUV*.071,w)*2.-1.;
  vec3 detail=mix(vec3(small.x,0.,small.y),vec3(chips.x, chips.y, chips.x)*.64+vec3(creases.x,creases.y,creases.x)*.85,wall);
  n=normalize(n+detail*mix(.87,.42,snow));
  vec3 sun=normalize(vec3(-.8,.55,-.42));
  float light=max(0.,dot(n,sun));
  float ridgeShadow=smoothstep(.13,.66,rift*.76+.24*folds);
  light*=mix(1.,.32+.84*ridgeShadow,wall);
  light*=.7+.3*smoothstep(.21,.63,noise(pt.xz*.003+pt.y*.002));
  float cloud=smoothstep(.26,.76,noise(pt.xz*.0017+12.1)+variation*.7);
  vec3 sky=vec3(.29,.39,.54)*(.32+.68*n.y);
  vec3 lit=vec3(1.7,1.44,1.01)*light*slope.z*(.41+.59*cloud);
  vec3 c=base*(lit+sky)*(.82+.32*slope.z);
  float haze=1.-exp(-distanceToEye*.000090-pow(distanceToEye*.000205,2.));
  float glare=pow(max(0.,dot(-view,sun)),5.);
  vec3 air=mix(vec3(.29,.462,.627),vec3(1.,.83,.59),glare*.44);
  c=mix(c,air,haze);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`,
  });
}
