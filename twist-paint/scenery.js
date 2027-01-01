/* Right handed world. Positive Y is sky, the parade travels on X at Z=0. */
function createScenery(scene) {
  const T = THREE, tau = Math.PI*2;
  scene.background = new T.Color(0xfff2cb);

  // Keep the ink fighters and the immediately adjacent verge saturated.
  scene.fog = new T.Fog(0xc6eee7, 925, 2220);
  let seed=4355;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const pick=a=>a[Math.floor(rand()*a.length)];
  const geometry={
    cube:new T.BoxGeometry(1,1,1),
    crown:new T.DodecahedronGeometry(1,0),
    rock:new T.IcosahedronGeometry(1,0),
    tower:new T.CylinderGeometry(.71,1,1,12),
    post:new T.CylinderGeometry(1,1,1,10),
    roof:new T.ConeGeometry(1,1,12),
    hill:new T.IcosahedronGeometry(1,1),
    blob:new T.CircleGeometry(1,18).rotateX(-Math.PI/2),
  };
  const solid=new T.MeshLambertMaterial({flatShading:true});
  const shade=new T.MeshBasicMaterial({transparent:true,opacity:.29,depthWrite:false});
  const twinkle=new T.MeshBasicMaterial({fog:false});
  const tmp=new T.Object3D(),color=new T.Color(),groups={};
  function item(type,c,x,y,z,w,h,d,rz=0,ry=0,rx=0) {
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,rz);
    tmp.updateMatrix();
    (groups[type]??=[]).push([tmp.matrix.clone(),c]);
  }
  function cube(...args){item('cube',...args)}
  function blob(x,z,r,b=r*.6,y=.54){item('blob',0x273737,x,y,z,r,1,b)}
  function finish(parent) {
    for(const [type,items] of Object.entries(groups)){
      const mesh=new T.InstancedMesh(geometry[type],type==='blob'?shade:solid,items.length);
      items.forEach(([matrix,c],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.set(c))});
      parent.add(mesh);delete groups[type]
    }
  }
  // A raised double verge wraps the ochre lane.
  cube(0xb2ce57,0,-25.3,-414,2200,50,1410)
  cube(0xeabc72,0,-2.5,0,1900,5,190)
  for(let i=0;i<600;i++){
    const x=rand()*1120-560,z=rand()*184-92;
    cube(pick([0xd89c59,0xf6d897,0xf8c679,0xfbe0a1]),x,.1,z,rand()*9+1,.2,rand()*5+1,0,rand()*.3)
  }
  for(let side of [-1,1]){
    for(let x=-570;x<575;x+=13){
      const z=side*(100+rand()*11)
      cube(pick([0x99c449,0x81ab46,0xb8d755]),x,.5,z,16,2+rand()*3,22,0,rand()*.1)
    }
  }
  function bouquet(x,z,y=0,scale=1){
    const c=pick([0x508d47,0x729e35,0x84ba4b,0xabc940,0xcadd59])
    for(let j=-1;j<=1;j++)cube(c,x+j*2.2*scale,y+3*scale,z,1.8*scale,(5+rand()*4)*scale,1.6*scale,-j*.42,rand())
    if(rand()<.37){
      const k=pick([0xff8467,0xffefb7,0xffc635,0xfffbea,0xe58898]);
      cube(0x54904a,x,y+5*scale,z,1.2,10*scale,1.2);
      cube(k,x,y+11*scale,z,6*scale,3*scale,3*scale)
      cube(k,x,y+11*scale,z,3*scale,6*scale,3*scale)
      cube(0xffb122,x,y+11*scale,z+1.6*scale,2*scale,2*scale,1)
    }
  }
  for(let i=0;i<680;i++){
    const x=rand()*920-460,z=rand()<.48?115+rand()*64:-105-rand()**2*258;
    if(!(x>110&&x<173&&z<0)) bouquet(x,z,1,.58+rand()*.75)
  }
  function tree(x,z,h){
    const r=.35*h;
    blob(x+9,z+2,r*.95);
    item('tower',0x775047,x,h*.24,z,r*.24,h*.48,r*.24)
    for(const s of [-1,1])cube(0x86563e,x+s*r*.26,h*.36,z,r*.24,h*.33,r*.24,-s*.7)
    const pal=pick([[0x185758,0x2d8360,0x60b35b,0x90c853],[0x245f56,0x549747,0x81bd4c,0xcada57],[0x144856,0x2b765c,0x4e9c55,0x75b447]])
    for(let j=0;j<7;j++){
      const u=j*tau/6,k=j===6?0:.47*r;
      const cx=x+k*Math.cos(u),cy=h*(j===6?.86:.62)+rand()*6,cz=z+k*Math.sin(u);
      item('crown',pal[j===6?2:1],cx,cy,cz,r*.77,r*.82,r*.77,.2,u);
      item('rock',pal[j===6?3:2],cx-r*.15,cy+r*.36,cz+r*.18,r*.57,r*.57,r*.55,.2,u)
    }
  }
  for(let i=0;i<3;i++)for(let x=-970;x<1000;x+=64+rand()*62)
    tree(x,-397-i*146-rand()*63,104+i*29+rand()*121)
  for(let x of [-455,-351,-278,-204,-117,24,301,409])tree(x,-282+rand()*60,92+rand()*99)
  for(let i=0;i<100;i++){
    const x=rand()*940-470,z=-152-rand()*210,r=7+rand()*22;
    if(x>76&&x<248)continue;
    item('crown',pick([0x568f3f,0x73ac44,0x50975e]),x,3,z,r,r*.88,r);
    blob(x,z,r)
  }
  for(let j=0;j<3;j++)for(let x=-1640;x<1660;x+=202){
    const high=275+90*j+rand()*120;
    item('hill',pick([0x397d80,0x448b87,0x3c8183,0x518b7b]),x,-60,-851-j*226,190+rand()*108,high,203,rand()*.35)
  }
  for(let i=0;i<18;i++){
    const x=rand()*2800-1400,y=362+rand()*160,z=-820-rand()*360;
    for(let j=-2;j<=2;j++)item('crown',0xfff6e2,x+j*58,y,z,88,23+rand()*28,48)
  }
  // Continuously turning flour mill and the path to its inset door.
  const mx=165,mz=-215;
  blob(mx+18,mz+4,69,49)
  for(let i=0;i<11;i++)cube(0xe2b975,mx-i*2,.08,mz+43+i*8,26+i*1.1,.3,13,0,-.24)
  item('tower',0xffe0a2,mx,58,mz,44,116,44)
  for(let j=0;j<3;j++)item('post',0x764633,mx,4+j*52,mz,46-j*5.8,6,46-j*5.8)
  for(let j=0;j<6;j++){
    const a=tau*j/6;
    cube(0x945333,mx+Math.sin(a)*38.5,57,mz+Math.cos(a)*38.5,4,111,4,0,a,-.11)
    for(let k=0;k<2;k++){
      const r=44-k*5,y=29+k*51;
      const pane=(col,off,w,h,y2=y)=>cube(col,mx+Math.sin(a)*(r+off),y2,mz+Math.cos(a)*(r+off),w,h,4,0,a);
      pane(0x653937,0,16,24);pane(0xffb64c,1,11,19);pane(0x885148,2,2,20);pane(0x885148,2,13,2)
      pane(0x9e5542,3,21,4,y-11)
    }
  }
  cube(0x7a3b2a,mx,21,mz+44,28,42,7);cube(0x4c3535,mx,18,mz+48,20,36,3)
  cube(0xe89643,mx+6,16,mz+51,4,4,3)
  for(let i=0;i<5;i++){
    const r=55-10*i;
    item('roof',i%2?0xd55534:0xda6837,mx,113+r*.57+i*10,mz,r,r*1.15,r);
    item('post',0x8d4730,mx,113+i*10,mz,r,3,r);
  }
  item('crown',0xffce65,mx,178,mz,6,7,6)
  for(let i=-9;i<=12;i++){
    const x=i*30+10;
    if(x>95&&x<185)continue;
    cube(0xb57946,x,14,-149,6,28,6);
    cube(0xffd08a,x,28,-149,7,3,7);
    if(i!==2)for(let y of [10,21])cube(0xd69d5b,x+15,y,-150,30,4,4)
  }
  finish(scene);
  const blades=new T.Group();scene.add(blades);blades.position.set(mx,114,mz+59)
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2,s=Math.sin(a),c=Math.cos(a)
    function slat(col,x,y,w,h,z){cube(col,x*c-y*s,y*c+x*s,z,w,h,3,a)}
    slat(0x744432,0,39,5,80,0);slat(0x9f5b35,8,53,18,53,1);
    slat(0xffefbe,9,53,12,50,3)
    for(let j=0;j<5;j++)slat(0xd4944b,9,31+j*11,14,2,4)
  }
  item('post',0x723b2c,0,0,-19,9,61,9,0,0,Math.PI/2)
  item('crown',0xffbf54,0,0,12,6,6,4)
  finish(blades)
  const dust=new T.InstancedMesh(geometry.rock,twinkle,50)
  twinkle.color.set(0xffef97)
  scene.add(dust)
  const motes=Array.from({length:50},()=>[rand()*760-380,rand()*480,-rand()*440,rand()*tau])
  dust.frustumCulled=false;
  return function(t){
    blades.rotation.z=.45-t*.44;
    motes.forEach(([x,y,z,q],i)=>{
      tmp.position.set(x+17*Math.sin(t*.53+q),(y+t*6)%480,z);
      tmp.scale.setScalar(1.4+1.1*Math.sin(t*2+q));tmp.updateMatrix();dust.setMatrixAt(i,tmp.matrix);
    })
    dust.instanceMatrix.needsUpdate=true;
  }
}

// Photograph the scenery first. A lower-resolution world pass preserves
// pixel edges near the road while the far woods fall out of focus.
function landscapePass(renderer,world,camera){
  const T=THREE,buffer=new T.WebGLRenderTarget(525,740,{
    depthTexture:new T.DepthTexture(525,740),
    magFilter:T.NearestFilter
  })
  const screen=new T.Scene(),lens=new T.OrthographicCamera(-1,1,1,-1,0,1)
  screen.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{photo:{value:buffer.texture},depthMap:{value:buffer.depthTexture},
      near:{value:camera.near},far:{value:camera.far}},
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D photo,depthMap;
      uniform float near,far;
      varying vec2 p;
      void main(){
        float d=near*far/(far-texture2D(depthMap,p).x*(far-near));
        float radius=3.8*smoothstep(1120.,1490.,d)+2.*(1.-smoothstep(720.,860.,d));
        vec3 col=texture2D(photo,p).rgb;
        if(radius>.35){
          for(int i=1;i<=12;i++){
            float a=float(i)*2.4;
            vec2 off=vec2(cos(a),sin(a))*sqrt(float(i)/12.)*radius/vec2(525.,740.);
            col+=texture2D(photo,p+off).rgb;
          }
          col/=13.;
        }
        col+=vec3(.12,.093,.04)*smoothstep(.15,1.3,p.y+.4*(1.-p.x));
        col*=1.-.32*dot(p-.5,p-.5);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  })))
  return function render(scene){
    renderer.setRenderTarget(buffer);renderer.render(world,camera)
    renderer.setRenderTarget(null);renderer.render(screen,lens)
    renderer.autoClear=false;renderer.clearDepth()
    renderer.render(scene,camera);renderer.autoClear=true
  }
}
