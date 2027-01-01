function createBattle(scene,core) {
  const solve=createContacts(core)
  let uid=0
  const ink='#211f42', cream='#fff7d8', size=1.07;
  const layer=new THREE.Group();
  layer.name='Paper battle';
  scene.add(layer);
  // Each illustration is stamped once. Per-frame updates only move world objects.
  function stamp(painter) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const c=canvas.getContext('2d');
    c.scale(4,4);
    c.translate(32,56);
    c.lineCap = c.lineJoin = 'round';
    function paint(color, width=0) {
      c.fillStyle=color; c.fill();
      if (width) { c.strokeStyle=ink; c.lineWidth=width; c.stroke(); }
    }
    function oval(x,y,w,h,color,l=0) {
      c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); paint(color,l);
    }
    function path(d,col,l=0) {
      const p=new Path2D(d);
      if(l>=2){
        c.save();
        c.translate(2,3);
        c.strokeStyle='#30263d55';c.lineWidth=l+7;c.stroke(p);
        c.restore();
        c.strokeStyle='#fffefa';c.lineWidth=l+6;c.stroke(p);
        l=1.6;
      }
      c.fillStyle=col; c.fill(p);
      if(l){ c.strokeStyle=ink; c.lineWidth=l; c.stroke(p); }
    }
    painter(c,path,oval);
    const texture=new THREE.CanvasTexture(canvas);
    if(THREE.SRGBColorSpace)texture.colorSpace=THREE.SRGBColorSpace;
    else if(THREE.sRGBEncoding)texture.encoding=THREE.sRGBEncoding;
    return new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false});
  }
  const monster=(boss,hit)=>stamp((c,path,oval)=>{
    const e={boss},k=hit?1:0;
      path('M-18 -7 Q-22 -12 -17 -21 L-22 -28 L-11 -27 L-10 -37 L-2 -31 L5 -40 L9 -31 L20 -34 L17 -24 L24 -20 L19 -16 Q23 -3 13 -3 Q8 3 3 -3 L-6 -3 Q-15 3 -18 -7Z',k>.72?'#ff967b':'#473675',3);
      path('M-16 -24 L-9 -24 L-8 -31 L-1 -26 L4 -34 L7 -26 L15 -29 L13 -23 Q5 -28 -16 -20Z','#8963d3');
      path('M-17 -21 L-5 -16 Q-7 -8 -14 -12 Q-17 -14 -17 -21 M-1 -16 L12 -22 Q12 -12 4 -11 Q0 -11 -1 -16',cream,1.7);
      oval(-12,-16,1.6,2.6,ink);oval(4,-16,1.6,2.6,ink);
      if(e.boss)path('M-13 -32 L-16 -46 L-5 -40 L0 -50 L6 -40 L16 -46 L12 -32Z','#ffd03e',2);
  });
  const slime=stamp((c,path,oval)=>{
      path('M-17 -8 Q-17 -17 -10 -23 Q-6 -26 -9 -32 Q-1 -31 3 -26 Q15 -24 17 -10 Q18 0 7 -1 L-8 -1 Q-17 0 -17 -8Z','#00c9ff',2.8);
      path('M-15 -10 Q-8 -3 15 -10 Q15 -2 6 -3 L-9 -3 Q-15 -3 -15 -10','#1685ee');
      oval(-7,-21,3.6,2.6,'white');oval(-11,-16,1.5,1.5,'white');
      oval(1,-14,2.2,4,ink);oval(11,-14,2.2,4,ink);
  });
  const enemies=[monster(false,false),monster(true,false),monster(false,true),monster(true,true)];
  const coin=[5,25].map(value=>stamp(c=>{
    c.font='900 20px sans-serif'; c.textAlign='center';
    c.strokeStyle=ink; c.lineWidth=5; c.fillStyle='#ffe15b';
    c.strokeText('+'+value,0,-18); c.fillText('+'+value,0,-18);
  }));
  const solid=color=>new THREE.SpriteMaterial({color,transparent:true,depthWrite:false,toneMapped:false});
  const bars=[solid(ink),solid('#ff677f'),solid('#ffcc42'),solid('#00d9ff')];
  const paints=['#00c9ff','#fff8bc','#7651d4'].map(color=>stamp((c,path,oval)=>oval(0,-24,30,30,color)));
  const disc=new THREE.CircleGeometry(1,32);
  const shade=new THREE.MeshBasicMaterial({color:'#292244',transparent:true,opacity:.29,depthWrite:false});
  const spritePool=[],shadowPool=[];
  function sprite(material,anchor=.125) {
    const obj=spritePool.pop()||new THREE.Sprite(material);
    obj.renderOrder=0; obj.material=material;
    obj.center.set(.5,anchor);
    obj.visible=true;
    if (!obj.parent) layer.add(obj);
    return obj;
  }
  function recycle(obj) {
    obj.visible=false;
    (obj.isSprite?spritePool:shadowPool).push(obj);
  }
  function actor(x,z,r,material) {
    const shadow=shadowPool.pop()||new THREE.Mesh(disc,shade);
    shadow.rotation.x=-Math.PI/2;
    shadow.visible=true;
    if(!shadow.parent)layer.add(shadow);
    return {x,z,y:0,r,shadow,face:sprite(material)};
  }
  function release(a) { recycle(a.face); recycle(a.shadow); }
  let kills=0,earned=0,t=0,serial=0;
  let team=[],foes=[],sparks=[],rewards=[],fallen=[];
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const reach=(a,b)=>size*(a.r+b.r)+13;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y+a.r-b.y-b.r);
  function unit(x,z,r,hostile,boss=false) {
    const a=actor(x,z,r,hostile?enemies[+boss]:slime);
    const bg=sprite(bars[0],.5),fg=sprite(bars[hostile?(boss?2:1):3],.5);
    bg.renderOrder=1;fg.renderOrder=2;
    const power=(r/14)**2;
    const max=hostile?(boss?12:3)*(1+Math.floor(serial/10)*.06):3*power;
    const body=r*size+4.5
    return Object.assign(a,{id:++uid,body,mass:(body/18)**2,rx:0,ry:0,vx:0,vz:0,kx:0,kz:0,
      bg,fg,hostile,boss,max,hp:max,age:0,target:null,refresh:0,
      wind:0,cool:0,recoil:0,hit:0,power:hostile?(boss?1.9:1):power,ux:hostile?-1:1,uz:0});
  }
  function queue() {
    const want=Math.min(9,3+Math.floor(team.length/3)+Math.floor(kills/25));
    while(foes.length<want) {
      const boss=(serial+1)%10===0;
      const r=boss?29:18, body=r*size+4.5
      const candidates=team.concat(foes)
      let next=null
      for(let j=0;j<24;j++){
        const x=serial<3?68+43*serial:172+26*Math.floor(j/8)
        const z=serial<3?[55,-57,8][serial]:-86+24*((j+serial*3)%8)
        if(candidates.every(u=>gap(u,{x,z})>=u.body+body+1)){
          next=unit(x,z,r,true,boss);break
        }
      }
      if(!next)break
      serial++;foes.push(next)

    }
  }
  queue();
  function burst(x,y,z,color,n,speed) {
    for(let i=0;i<n;i++) {
      const angle=Math.random()*Math.PI*2,v=speed*(.3+.7*Math.random());
      sparks.push({x,y,z,dx:v*Math.cos(angle),dy:v*(.5+Math.random()*.6),dz:v*Math.sin(angle),
        d:3+Math.random()*7,life:.28+Math.random()*.22,face:sprite(paints[color],.5)});
    }
  }
  function spawn(x,r,z=0) {
    burst(x,4,z,0,6,95);
    if(team.length>=11) {
      const a=team.reduce((best,b)=>b.hp/b.max<best.hp/best.max?b:best);
      a.hp=Math.min(a.max,a.hp+(r/14)**2);
      a.cool=Math.max(0,a.cool-.24);
      burst(a.x,a.y+5,a.z,0,4,70);
      return;
    }
    // Spill from the rim, not inside the solid plinth. Choose the clearest nearby exit.
    const u=unit(x,z,r,false)
    let best=-Infinity
    for(let j=0;j<88;j++){
      const ring=core.r+u.body+2+16*Math.floor(j/22)
      const q=Math.atan2(z,Math.max(12,x-core.x))+(j%2?-1:1)*Math.ceil(j/2)*Math.PI/11
      const next={x:core.x+ring*Math.cos(q),z:ring*Math.sin(q)}
      if(Math.abs(next.z)>120-u.body||next.x< -190+u.body)continue
      let score=-j*.25
      for(const b of team.concat(foes))score-=Math.max(0,u.body+b.body+1-gap(next,b))*100
      if(score>best){u.x=next.x;u.z=next.z;best=score}
    }
    u.kx=(u.x-core.x)*1.7;u.kz=u.z*1.7
    team.push(u);
  }
  function pursue(a,other,dt) {
    a.age+=dt;a.vx=a.vz=0;
    a.cool=Math.max(0,a.cool-dt);
    a.recoil=Math.max(0,a.recoil-dt);
    a.hit=Math.max(0,a.hit-dt);
    a.refresh-=dt;
    if(!a.target || a.target.hp<=0) { a.wind=0;a.target=null; }
    if(!a.wind && (!a.target || a.refresh<=0)) {
      a.refresh=.30;
      for(const b of other) {
        if(b.hp<=0)continue;
        if(!a.target || gap(a,a.target)**2>1.2*gap(a,b)**2)a.target=b;
      }
    }
    if(a.hostile && !a.wind){
      if(!a.target || gap(a,core)<gap(a,a.target)*.76)a.target=core
    }
    if(!a.hostile && a.age<.14)return;
    const b=a.target;
    if(!b) {
      a.x=Math.max(18,a.x-48*dt);
      a.y=2*Math.abs(Math.sin(t*5+a.z));
      return;
    }
    const d=gap(a,b)||.001;
    a.ux=(b.x-a.x)/d;a.uz=(b.z-a.z)/d;
    if(distance(a,b)>reach(a,b)) {
      a.wind=0;
      if(!a.recoil) {
        const stride=a.hostile?88:135;
                a.vx=a.ux*stride;a.vz=a.uz*stride
        // Steer around the core when a target is on the opposite side.
        const dx=a.x-core.x,dz=a.z-core.z,n=Math.hypot(dx,dz)||1
        if(!b.core && n<core.r+a.body+14 && dx*a.ux+dz*a.uz<0){
          const side=dx*a.uz-dz*a.ux>=0?1:-1
          a.vx=-side*dz/n*stride;a.vz=side*dx/n*stride
        }
      }
      a.y=(a.hostile?4:11)*Math.abs(Math.sin(a.age*10));
      return;
    }
    a.y*=Math.exp(-18*dt);
    if(a.cool>0)return;
    if(a.wind===0)a.wind=.2;
    a.wind=Math.max(0,a.wind-dt);
    if(a.wind>0)return;
    a.cool=a.hostile?.54:.48;
    a.recoil=.15;
    b.hit=.16;
    b.hp=Math.max(0,b.hp-(b.core?(a.boss?12:4):a.power));
    if(!b.core){
      const impulse=112*Math.min(1.6,a.mass/b.mass)
      b.kx+=a.ux*impulse;b.kz+=a.uz*impulse
    }
    a.kx-=a.ux*53;a.kz-=a.uz*53
    burst((a.x+b.x)*.5,17,(a.z+b.z)*.5,1,4,110);
  }
  function survive(a) {
    if(a.hp>0)return true;
    a.target=null;
    recycle(a.bg);recycle(a.fg);
    a.death=0;fallen.push(a);
    burst(a.x,a.r,a.z,a.hostile?2:0,11,165);
    if(a.hostile) {
      kills++;
      earned+=a.boss?25:5;
      const face=sprite(coin[+a.boss],.5);
      face.renderOrder=3;
      rewards.push({x:a.x,y:a.r*2.5+10,z:a.z,age:0,face});
    }
    return false;
  }
  function step(dt) {
    t+=dt;
    const all=team.concat(foes);
    for(const a of all)if(a.hp>0)pursue(a,a.hostile?team:foes,dt);
    solve(all,dt);core.hit=Math.max(0,core.hit-dt);
    team=team.filter(survive);
    foes=foes.filter(survive);
    queue();
    fallen=fallen.filter(a=>{
      if((a.death+=dt)<.23)return true;
      release(a);return false;
    });
    rewards=rewards.filter(f=>{
      if((f.age+=dt)<.8)return true;
      recycle(f.face);return false;
    });
    sparks=sparks.filter(p=>{
      p.x+=p.dx*dt;p.y+=p.dy*dt;p.z+=p.dz*dt;p.dy-=540*dt;
      if((p.life-=dt)>0&&p.y>0)return true;
      recycle(p.face);return false;
    });
  }
  function place(a,s,squash,x=a.x) {
    a.face.position.set(x,a.y+.8,a.z);
    a.face.scale.set(64*s*(1+squash),64*s*(1-squash),1);
    const radius=a.r*size*(1.22-a.y*.013);
    a.shadow.position.set(a.x,.35,a.z);
    a.shadow.scale.set(radius,radius*.59,1);
  }
  const right=new THREE.Vector3();
  function draw(camera) {
    right.set(1,0,0).applyQuaternion(camera.quaternion);
    for(const a of team.concat(foes)) {
      const k=a.hit/.16;
      if(a.hostile)a.face.material=enemies[+a.boss+(k>.72?2:0)];
      const press=a.hostile?0:Math.max(0,1-a.age/.14)*.5;
      const s=a.r*size/(a.hostile?20:16);
      const lunge=a.recoil/.15*12-Math.sin(a.wind/.2*Math.PI)*6;
      place(a,s,press+.16*k-.008*a.y+.12*Math.sin(a.wind/.2*Math.PI));
      a.face.position.x+=lunge*a.ux;
      a.face.position.z+=lunge*a.uz;
      const w=a.r*size*2.1,h=a.y+a.r*size*(a.boss?2.7:2.25)+10;
      a.bg.position.set(a.x,h,a.z);
      a.bg.scale.set(w,6,1);
      const fill=(w-3)*a.hp/a.max;
      a.fg.position.copy(a.bg.position).addScaledVector(right,(fill-w+3)/2);
      a.fg.scale.set(fill,3,1);
      a.bg.visible=a.fg.visible=a.hp<a.max||a.boss;
    }
    for(const a of fallen) {
      const q=a.death/.23;
      a.y=Math.sin(Math.PI*q)*14;
      place(a,a.r*size/(a.hostile?20:16)*(1-q),q*.5);
      a.shadow.scale.multiplyScalar(1-q);
    }
    for(const p of sparks) {
      p.face.position.set(p.x,p.y,p.z);
      p.face.scale.setScalar(p.d*Math.min(1,p.life*6));
    }
    for(const f of rewards) {
      f.face.position.set(f.x,f.y+50*Math.sqrt(f.age),f.z);
      f.face.scale.setScalar(68*Math.min(1,(.8-f.age)*6));
    }
  }
  function restart(){
    for(const a of team.concat(foes)){release(a);recycle(a.bg);recycle(a.fg)}
    for(const a of fallen)release(a)
    for(const p of rewards.concat(sparks))recycle(p.face)
    team=[];foes=[];fallen=[];rewards=[];sparks=[]
    core.hp=core.max;core.hit=0
    kills=earned=serial=t=0
    queue()
  }
  function positions(){
    return team.concat(foes).map(u=>({x:u.x,z:u.z,radius:u.r*size}))
  }
  return {spawn,step,draw,restart,positions,get kills(){return kills},get earned(){return earned}};
}
