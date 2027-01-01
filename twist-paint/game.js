const c=document.querySelector('canvas'),g=c.getContext('2d'),battle=createBattle(),pi=Math.PI,T=pi*2,M=Math,ink='#222643',golden='#ffcb37',cyan='#02ceff',white='#fffef5'
g.scale(2,2);g.lineCap=g.lineJoin='round'
const clamp=(x,l=0,h=1)=>M.min(h,M.max(l,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x))
function fill(f,s=0,col=ink){if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=col;g.lineWidth=s;g.stroke()}}
function oval(x,y,w,h,f,s,col){g.beginPath();g.ellipse(x,y,w,h,0,0,T);fill(f,s,col)}
function rect(x,y,w,h,r,f,s,col){g.beginPath();g.roundRect(x,y,w,h,r);fill(f,s,col)}
function line(points,color,w){g.beginPath();for(let [x,y] of points)g.lineTo(x,y);fill(null,w,color)}
function label(t,x,y,size,col=ink,align='center'){g.font='900 '+size+'px "Malgun Gothic",sans-serif';g.textAlign=align;g.fillStyle=col;g.fillText(t,x,y)}
function gradient(x,r,...colors){let a=g.createLinearGradient(x-r,0,x+r,0);colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));return a}
let coins=10,lastKills=0,lv=[1,1,1],cost=[10,25,15],buttons=[],radius=14
const icons=['<path d="M31 13a12 12 0 1 0 0 9M32 4v10H22" fill="none"/><circle cx="18" cy="17" r="4" fill="#ffbf24"/>','<path d="M15 3h10v8h9v9H23v-4h-6v4H6v-9h9z" fill="#bfcff6"/><circle cx="11" cy="27" r="4"/><circle cx="29" cy="27" r="4"/>','<path d="M20 2Q0 29 20 31Q40 29 20 2Z"/><path d="M15 21v3" stroke="white"/>']
function ui(){
 document.querySelector('#gold').textContent=coins.toLocaleString()+' G'
 buttons.forEach((b,i)=>{let max=lv[i]>=[7,3,5][i];b.disabled=max||coins<cost[i];b.querySelector('small').textContent=['×'+(1+.22*(lv[0]-1)).toFixed(2),lv[1]+'구','위력 ×'+((radius/14)**2).toFixed(2)][i];b.querySelector('b').textContent=max?'MAX':cost[i]+' G'})
}
;['회전 속도','노즐 추가','물감 농도'].forEach((name,i)=>{
 const b=document.createElement('button');buttons.push(b);document.querySelector('footer').append(b)
 b.innerHTML='<svg viewBox="0 0 40 34" fill="#02ceff" stroke="#222643" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">'+icons[i]+'</svg>'+name+'<small></small><b></b>'
 b.onclick=()=>{if(coins<cost[i])return;coins-=cost[i];cost[i]*=2;lv[i]++;radius=14+(lv[2]-1)*1.5;ui()}
});ui()

const X=134,Y=133,limit=2*T,ground=538,tip=396
let a=0,w=0,held=false,last=null,time=0,delay=0,release=false
let stored=0,open=false,flow=0,swelling=0,high=0,front=0,tail=0,paint=0
const outlets=()=>Array.from({length:lv[1]},(_,i)=>X+(i-(lv[1]-1)/2)*42)
// One full stroke displaces six soldiers worth of paint per outlet.
// The spring can overshoot but cannot pump extra paint on the way back.
function wind(next){
  a=clamp(next,-limit,limit)
  const turn=M.abs(a)/limit
  stored+=M.max(0,turn-high)
  high=M.max(turn,high)
}
function drag(e){
  const b=c.getBoundingClientRect()
  const x=(e.clientX-b.left)*420/b.width-X,y=((e.clientY-b.top)*800/b.height-Y)/.45
  const q=M.atan2(y,x)
  if(M.hypot(x,y)<20){last=null;return}
  if(last!==null)wind(a+M.atan2(M.sin(q-last),M.cos(q-last)))
  last=q
}
c.onpointerdown=e=>{
  if(held||e.offsetY/c.clientHeight>.49||e.button!==0)return
  if(release&&!open)high=clamp(M.abs(a)/limit)
  held=true;w=0;release=false
  c.setPointerCapture(e.pointerId);last=null;drag(e)
}
c.onpointermove=e=>{if(held&&c.hasPointerCapture(e.pointerId))drag(e)}
c.onlostpointercapture=()=>{held=false;release=true;delay=0}
function step(dt){
  time+=dt
  const speed=1+.22*(lv[0]-1)
  if(!held&&!release){
    wind(a+dt*3.85*speed)
    if(a>=limit){release=true;delay=0}
  }
  if(stored>=.47 || release&&stored>0)open=true
  const rate=open?M.min(stored/dt,speed*(.32+stored*.69)):0
  stored=M.max(0,stored-rate*dt)
  if(stored<1e-7){open=false;stored=0}
  flow+=(clamp(rate/.52)-flow)*(1-M.exp(-dt*19))
  swelling+=(clamp(stored/.43)-swelling)*(1-M.exp(-dt*12))
  if(release&&!open){
    delay+=dt
    w+=(-132*a-7.8*w)*dt;a+=w*dt
    if(delay>.9){a=w=high=0;release=false}
  }
  // Keep the paint connected along its flight. Spawn only at the pool.
  if(rate>0){front=clamp(front+dt*5.8);tail=0;paint+=rate*dt*6}
  else if(front>0){front=clamp(front+dt*5.8);tail=clamp(tail+dt*5.8)}
  if(front>=1){
    while(paint>=1-1e-7){
      paint=M.max(0,paint-1)
      for(const x of outlets()) battle.spawn(x,radius)
    }
    if(tail>=1)front=tail=0
  }
  battle.step(dt)
  if(battle.kills!==lastKills){
    while(lastKills<battle.kills)coins+=++lastKills%10?5:25
    ui()
  }
}
function paper(width=4){
  g.save();g.translate(2,4);fill(null,width*2+3,'#251d3840');g.restore()
  fill(null,width*2+2,'#fffefa')
}
function jet(x){
  if(!front)return
  const edge=[[],[]]
  for(let j=0;j<=36;j++){
    let t=tail+(front-tail)*j/36
    const y=tip+(ground-tip)*t
    const drift=M.sin(t*8-time*10)*t*2.3
    const r=(6+flow*4+(radius-14)*.5)*(1-.3*t+1.1*t**12+.08*M.sin(t*13-time*20))
    edge[0].push([x+drift-r,y]);edge[1].unshift([x+drift+r,y])
  }
  g.beginPath();for(const pt of edge.flat())g.lineTo(...pt)
  g.closePath();fill(gradient(x,11,'#1451c7','#87fffc','#00dcff','#1096ed','#10419c'),1.4,'#174a97')
  // Specular streaks travel down the ribbon at the outflow speed.
  g.save();g.clip()
  for(let j=0;j<4;j++){
    const y=tip+(time*295+j*43)%172-24
    line([[x-3,y],[x-4,y+11+j*3]],'#eeffffa8',2.5)
  }
  g.restore()
  if(front<1)oval(x,tip+142*front,8,10,cyan)
  else{
    const r=21+6*M.sin(time*18)
    oval(x,ground,r,6,'#137ad8');oval(x,ground-2,r*.95,5,cyan)
    for(let j=0;j<8;j++){
      const u=(time*3.8+j*.31)%1
      oval(x+(j%2?1:-1)*u*(16+j*2),ground-4-u*(1-u)*(50+j*7),3-u,4-u*2,j%2?'#a4ffff':'#00d2ff')
    }
  }
}
function tube(){
  const p=clamp(M.abs(a)/limit)
  // Pinch moves down from the crank. Pressure collects just above the valve.
  const neck=-.10+.99*p
  const rows=[],sides=[[],[]],ribs=Array.from({length:6},()=>[])
  for(let i=0;i<=128;i++){
    const u=i/128, delta=u-neck
    const tight=smooth((.1-delta)/.18)*smooth(u/.12)
    const belly=M.sin(pi*clamp((u-.32)/.68))**1.2
    const r=(56-37*tight+belly*swelling*51*(1-tight)+5*M.sin(pi*u))*(1-.54*smooth((u-.84)/.16))
    const y=Y+223*u
    const theta=a*(1-smooth(u/(neck+.24)))
    rows.push({r,y});sides[0].push([X-r,y]);sides[1].unshift([X+r,y])
    ribs.forEach((rib,k)=>{
      let b=theta+k*T/6
      rib.push([X+r*M.cos(b),y+r*.22*M.sin(b),M.sin(b)])
    })
  }
  for(const x of outlets())jet(x)
  g.beginPath();for(const xy of sides.flat())g.lineTo(...xy);g.closePath()
  paper(5);fill(gradient(X,65,'#555884','#e7f8fc','#94b2d3','#3b588b'),2.5)
  g.save();g.clip()
  const row=rows[M.floor(clamp(neck+.04)*128)]
  const width=M.max(...rows.map(r=>r.r))
  const pigment=gradient(X,width,'#0a479c','#04a7f8','#29e9ff','#02cbff','#006cce','#2546a5')
  g.fillStyle=pigment;g.fillRect(10,row.y,260,263)
  oval(X,row.y,row.r,6,'#86ffff')
  for(let i=0;i<22;i++){
    const y=358-(time*(open?58:16)+i*33)%215
    if(y>row.y+7)oval(X+71*M.sin(i*2),y,1+i%4,2+i%4,'#d2ffff80')
  }
  ribs.forEach((rib,k)=>{
    for(let j=1;j<rib.length;j++){
      const [x,y,z]=rib[j]
      if(z<0)continue
      const [px,py]=rib[j-1]
      line([[px,py],[x,y]],k%2?'#2956c6':'#6affda',5.5)
    }
  })
  line(sides[0].slice(9,114).map(([x,y])=>[x+8,y]),'#ffffff8a',4)
  g.restore()
  const span=26+(lv[1]-1)*20
  for(let x of outlets()){
    rect(x-12,370,24,27,5,'#fffefa',9,'#fffefa')
    rect(x-12,370,24,27,5,'#7698a6',2)
    rect(x-15,381,30,10,4,'#ffcc61',2)
  }
  rect(X-span-7,350,span*2+14,24,9,white,10,white)
  rect(X-span-7,350,span*2+14,24,9,gradient(X,span+7,'#b96d2d','#fff1a0','#ec973f'),2.5)
  for(let j=-2;j<=2;j++)line([[X+j*9,356],[X+j*9,367]],'#a86b30',2)
  const hx=X+94*M.cos(a),hy=Y+42*M.sin(a)
  oval(X,Y,63,23,white,13,white)
  oval(X,Y,63,23,'#c57a32',3)
  oval(X,Y-4,63,22,'#ffdc78',2.5)
  oval(X,Y-4,52,15,'#516887',2)
  line([[X,Y],[hx,hy]],white,21);oval(hx,hy,16,16,white,9,white)
  line([[X,Y],[hx,hy]],ink,14);line([[X,Y],[hx,hy]],golden,9)
  oval(X,Y,11,10,white,2.5);oval(hx,hy,16,16,'#ffab26',2.5);oval(hx-4,hy-4,10,9,'#ffdc58');oval(hx-6,hy-7,4,3,white)
}
function frame(){
  drawScenery(g,time)
  tube()
  g.save();battle.draw(g);g.restore()
  rect(13,13,394,50,16,'#203537ef',3,white)
  label('물감 원정대',30,45,20,white,'left')
  label('STAGE '+(1+M.floor(lastKills/10)),260,41,15,golden)
  label((lastKills%10)+' / 10',364,41,15,white)
  for(let i=0;i<10;i++)rect(218+17*i,50,14,3,1,i<lastKills%10?golden:'#70817a')
  g.save();g.translate(326,178);g.rotate(.052)
  rect(-69,-42,138,90,9,'#27373346')
  rect(-71,-47,138,90,9,'#fff4cb',4,white)
  rect(-29,-55,54,16,1,'#f9a263d9')
  label(held?'직접 돌리는 중':'손잡이를 돌려요',-2,-13,15)
  label(open?'쭈우욱!':release?'다시 채우기':'꾹꾹 모으기',-2,10,14,'#915324')
  rect(-54,20,104,10,5,'#c9b987')
  if(swelling>.02)rect(-54,20,104*swelling,10,5,open?'#07bfd3':'#ff953c')
  g.restore()
}
let prev=performance.now()
function animate(now){
  let dt=M.min(.12,(now-prev)/1000);prev=now
  while(dt>0){let h=M.min(dt,1/120);step(h);dt-=h}
  frame();requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
