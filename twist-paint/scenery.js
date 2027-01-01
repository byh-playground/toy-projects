/* Watercolour light over a cached, three-plane pixel diorama. */
const drawScenery = (() => {
  const W=420,H=603,tau=Math.PI*2;
  let seed=711;
  function rand(){seed=seed*16807%2147483647;return seed/2147483647}
  function layer(w=W,h=H){
    const s=document.createElement('canvas');
    s.width=w;s.height=h;return s.getContext('2d')
  }
  const scene=layer(),sky=layer(210,302),woods=layer(),haze=layer(),rotor=layer(124,124);
  let p=sky;
  function box(x,y,w,h,c){p.fillStyle=c;p.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}
  function disk(x,y,w,h,c,step=2){
    for(let j=-h;j<h;j+=step){
      const r=Math.sqrt(1-(j/h)**2)*w;
      box(x-r,y+j,r*2,step,c)
    }
  }
  function fade(y,h,...stops){
    const s=p.createLinearGradient(0,y,0,y+h);
    stops.forEach((c,i)=>s.addColorStop(i/(stops.length-1),c));
    box(0,y,W,h,s)
  }
  function copy(dest,src,blur=0){
    dest.save();dest.imageSmoothingEnabled=false;
    if(blur)dest.filter='blur('+blur+'px)';
    dest.drawImage(src.canvas,0,0,W,H);dest.restore()
  }
  fade(0,213,'#58abc5','#8edce1','#ffefd0')
  for(const [x,y,k] of [[180,37,1.2],[13,55,.9],[116,75,.66],[181,105,1],[25,112,1.2]]){
    const clouds=Array.from({length:14},()=>[x+(rand()-.5)*70*k,y-rand()*4,6+rand()*10*k]);
    for(const [a,b,r] of clouds)disk(a,b,r,r*.65,'#d4eee5',1);
    for(const [a,b,r] of clouds)disk(a,b-4,r,r*.65,'#fff9df',1);
    for(let i=0;i<8;i++)box(x-44+rand()*85,y+rand()*6,9+rand()*12,1,'#ffffea')
  }
  for(let j=0;j<4;j++){
    for(let x=0;x<210;x++){
      const t=x+j*52,y=154+22*j+Math.sin(t*.061)*17+Math.cos(t*.104)*9+Math.cos(t*.19)*3+rand()*3;
      box(x,y,1,130,['#9bcfd0','#81bdbb','#67a9a4','#528f8c'][j])
      if(j>1)box(x,y-rand()*6,1,9,j===2?'#67a9a4':'#528f8c')
    }
  }
  scene.drawImage(sky.canvas,0,0,W,H);
  copy(scene,sky,1.6)
  p=woods;
  function crown(x,y,r,palette){
    const [base,dark,mid,lit,shine]=palette;
    disk(x,y,r,r*.85,base);
    for(let i=0;i<16;i++){
      let z=i*tau/16,s=rand()*r*.23+r*.21;
      disk(x+r*.74*Math.cos(z),y+r*.59*Math.sin(z),s,s,dark)
    }
    disk(x,y-2,r*.91,r*.78,dark)
    for(let i=0;i<30;i++){
      const a=rand()*tau,h=rand()*.82*r;
      disk(x-3+Math.cos(a)*h,y-5+Math.sin(a)*h*.75,r*.33,r*.29,mid);
    }
    for(let j=0;j<2;j++)for(let i=0;i<r*1.45;i++){
      const a=rand()*tau,h=rand()*.77*r;
      box(x-r*.24+Math.cos(a)*h,y-r*.4+Math.sin(a)*h*.67,rand()*6+2,rand()*4+1,j?shine:lit)
    }
  }
  const teal=['#174557','#21566a','#257075','#498e7c','#65af84'],
        green=['#254a4b','#366551','#4e935b','#84b853','#bedd65'],
        leaf=['#315848','#538349','#85ae51','#c0d75b','#f8e888'];
  function tree(x,y,r,pal){
    disk(x+9,y,r*.96,r*.21,'#31574760')
    box(x-r*.18,y-r*1.42,r*.36,r*1.42,'#584746')
    box(x-r*.17,y-r*1.42,r*.12,r*1.42,'#a87956')
    for(let i=0;i<r*.18;i++)box(x-r*.18-i,y-r*.18+i,r*.36+i*2,1,'#705244')
    crown(x,y-r*1.46,r,pal)
  }
  fade(415,135,'#699e6d','#b2ca64','#eee092')
  for(let i=0;i<22;i++)tree(i*22,447+rand()*6,18+rand()*25,teal)
  for(const [x,y,r] of [[-14,455,81],[56,457,47],[106,459,40],[200,441,29],[249,433,25],[416,436,56]])tree(x,y,r,green)
  for(let i=0;i<1100;i++)box(rand()*W,441+rand()*62,rand()*7+1,2,rand()>.5?'#eeeb9266':'#53795344')
  for(let y=0;y<60;y++)box(337-y*.68-Math.sin(y*.102)*10,446+y,11+y*.65,1,'#e9d490')
  copy(scene,woods,1.35)
  p=scene;
  // Trapezoidal masonry tower, timber lintels and tiered tile roof.
  disk(357,449,48,7,'#4b673e88')
  for(let i=0;i<64;i++){
    const w=19+Math.floor(i/7);
    box(337-w,386+i,w*2,1,'#735142')
    box(339-w,386+i,w+6,1,'#ffe6ae')
    box(345,386+i,w-10,1,'#bc8c6c')
  }
  for(let i=0;i<32;i++)box(318+rand()*35,394+rand()*51,2+rand()*5,2,'#b86e5055')
  for(let i=0;i<36;i++){
    const w=Math.round((i+3)*.87);
    box(337-w,356+i,w*2,1,'#703e3d')
    box(339-w,356+i,w+3,1,i%6<2?'#f99754':'#c45a37')
    box(341,356+i,w-5,1,i%6<2?'#ba4934':'#873f39')
  }
  box(304,391,66,5,'#6a4034');box(304,390,66,2,'#e57d43')
  for(let j=0;j<2;j++){
    const x=324+22*j;
    box(x-2,404,12,14,'#734537');box(x,406,8,10,'#44343a');box(x+1,407,3,8,'#ffcc68');box(x+5,407,2,8,'#ffed9d');box(x-3,418,14,2,'#8a533d')
  }
  disk(337,433,8,7,'#784533');box(329,433,16,17,'#784533');box(332,433,10,17,'#462d34');box(339,440,2,2,'#ffc566')
  for(let i=0;i<4;i++){
    p=rotor;p.save();p.translate(62,62);p.rotate(i*Math.PI/2);
    box(-2,-58,5,59,'#693f35');box(0,-58,2,54,'#d59151')
    box(2,-56,11,42,'#93532e');box(2,-55,10,39,'#fff4cf')
    for(let j=0;j<5;j++)box(2,-55+j*9,10,2,'#ce925c')
    p.restore()
  }
  p=rotor;disk(62,62,7,7,'#74393a',1);disk(61,61,5,5,'#ffcc64',1)
  p=scene;
  for(let j=0;j<2;j++){
    for(let i=0;i<8;i++){
      const x=j?368+i*12:215+i*11;
      box(x-4,472,16,4,'#704835');box(x-4,472,16,1,'#ffcf75')
      box(x,466,5,17,'#99634a');box(x,466,2,16,'#fad289')
    }
  }
  for(const [x,y,r] of [[12,492,41],[62,494,30],[112,488,14],[207,482,17],[412,481,23]])crown(x,y,r,green)
  fade(494,109,'#a7bd52','#b6c855','#8f963c')
  fade(513,44,'#c49a5a','#f7d58b','#f2c276')
  for(let i=0;i<380;i++){
    let x=rand()*420,y=511+rand()*46;
    box(x,y,1+rand()*8,1+rand()*2,rand()>.4?'#b5663933':'#fff2b788')
  }
  for(let x=0;x<W;x+=3){
    const y=572+Math.floor(rand()*4)
    box(x,y,3,36,'#664336')
    box(x,y,3,12+rand()*14,rand()>.3?'#a16743':'#94583b')
    box(x,y-4,3,9+rand()*7,rand()>.4?'#4e7334':'#345838')
    box(x,y-5,3,7+rand()*5,'#6e9638')
  }
  for(let i=0;i<1600;i++){
    const x=rand()*420,b=rand()>.5,y=b?554+rand()*17:491+rand()*22;
    let color=['#659043','#80a039','#c5d759','#ebea84'][Math.floor(rand()*4)]
    box(x,y,2+rand()*5,2,color);box(x,y-rand()*3,2,4,color)
    if(rand()<.044){
      box(x,y-7,1,8,'#4c8735');box(x-1,y-9,4,5,rand()>.5?'#fffbce':'#ff9878');box(x-2,y-8,6,2,'#ffed94')
    }
  }
  p=haze
  for(let i=0;i<17;i++)crown(rand()*W,608+rand()*16,18+rand()*22,i%2?green:teal)
  copy(scene,haze,3)
  const sun=p=>{let glow=p.createRadialGradient(58,42,8,58,42,480)
    glow.addColorStop(0,'#fffacd80');glow.addColorStop(1,'#ffdd9100')
    p.fillStyle=glow;p.fillRect(0,0,W,H)}
  sun(scene)
  const dust=Array.from({length:31},()=>[rand()*420,rand()*520,rand()*tau]);
  return function(g,t){
    g.save();g.beginPath();g.rect(0,0,W,H);g.clip();g.imageSmoothingEnabled=false
    g.drawImage(scene.canvas,0,0)
    g.save();g.translate(337,389);g.rotate(t*.44+.48);g.drawImage(rotor.canvas,-62,-62);g.restore()
    g.transform(1,0,.45,1,0,0)
    for(const x of [-124,-85,19,38,118]){
      let u=x+Math.sin(t*.31+x)*7;
      let beam=g.createLinearGradient(u,0,u+47,0)
      beam.addColorStop(0,'#fff8be00');beam.addColorStop(.35,'#fffadb26');beam.addColorStop(1,'#fffad800')
      g.fillStyle=beam;g.fillRect(u,0,47,520)
    }
    g.transform(1,0,-.45,1,0,0)
    g.fillStyle='#fffccd';g.shadowColor='#ffe967';g.shadowBlur=8
    for(const [x,y,k] of dust){
      g.globalAlpha=.48+.44*Math.sin(t*1.8+k)
      g.fillRect(x+Math.sin(t+k)*7,60+(y+520-t*9%520)%520,2.6,2.6)
    }
    g.restore()
  }
})();
