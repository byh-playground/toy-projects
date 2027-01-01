const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,420/592,1,4000)
const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('#world'),antialias:true})
renderer.setSize(840,1184,false)
const sun=new THREE.DirectionalLight(0xffefca,2.1)
sun.position.set(-300,600,300)
const sky=new THREE.HemisphereLight(0xfff9ed,0x9fafa9,1.75)
scene.add(sky,sun)
const world=new THREE.Scene()
world.add(sun.clone(),sky.clone())
const scenery=createScenery(world),renderWorld=landscapePass(renderer,world,camera)
const X=-66,machine=createMachine(scene,X)
let yaw=-.21,orbit=null
const pitch=.50
function view(){
  const d=895
  camera.position.set(d*Math.sin(yaw)*Math.cos(pitch),222+d*Math.sin(pitch),d*Math.cos(yaw)*Math.cos(pitch))
  camera.lookAt(0,222,0);camera.updateMatrixWorld()
}
view()

const core=buildCore(scene,X),defeat=document.querySelector('dialog')
const c=document.querySelector('#hud'),g=c.getContext('2d'),battle=createBattle(scene,core),pi=Math.PI,T=pi*2,M=Math,ink='#222643',golden='#ffcb37',cyan='#02ceff',white='#fffef5'
g.scale(2,2);g.lineCap=g.lineJoin='round'
const clamp=(x,l=0,h=1)=>M.min(h,M.max(l,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x))
function fill(f,s=0,col=ink){if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=col;g.lineWidth=s;g.stroke()}}
function rect(x,y,w,h,r,f,s,col){g.beginPath();g.roundRect(x,y,w,h,r);fill(f,s,col)}
function label(t,x,y,size,col=ink,align='center'){g.font='900 '+size+'px "Malgun Gothic",sans-serif';g.textAlign=align;g.fillStyle=col;g.fillText(t,x,y)}
let coins=10,lastPaid=0,lastKills=0,lv=[1,1,1],cost=[10,25,15],buttons=[],radius=14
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

const limit=2*T
let a=0,w=0,held=false,last=null,time=0,delay=0,release=false
let stored=0,open=false,flow=0,swelling=0,high=0,front=0,tail=0,paint=0
function outlets(){
  return Array.from({length:lv[1]},(_,i)=>{
    const d=i-(lv[1]-1)/2
    return {x:X+d*38,z:d*39}
  })
}
function wind(next){
  a=clamp(next,-limit,limit)
  const turn=M.abs(a)/limit
  stored+=M.max(0,turn-high)
  high=M.max(turn,high)
}
const ray=new THREE.Raycaster(),surface=new THREE.Plane(new THREE.Vector3(0,1,0),-394)
function drag(e){
  const b=c.getBoundingClientRect(),pt=new THREE.Vector3()
  ray.setFromCamera({x:2*(e.clientX-b.left)/b.width-1,y:1-2*(e.clientY-b.top)/(b.height*.74)},camera)
  if(!ray.ray.intersectPlane(surface,pt))return
  const q=M.atan2(pt.z,pt.x-X)
  if(M.hypot(pt.z,pt.x-X)<15){last=null;return}
  if(last!==null)wind(a+GameKit.input.angleDelta(q,last))
  last=q
}
c.onpointerdown=e=>{
  if(held||orbit||e.button!==0)return
  c.setPointerCapture(e.pointerId)
  if(e.offsetY/c.clientHeight>.34){orbit={x:e.clientX,yaw};return}
  if(release&&!open)high=clamp(M.abs(a)/limit)
  held=true;w=0;release=false;last=null;drag(e)
}
c.onpointermove=e=>{
  if(!c.hasPointerCapture(e.pointerId))return
  if(orbit){yaw=clamp(orbit.yaw-(e.clientX-orbit.x)/c.clientWidth*1.3,-.39,.39);view()}
  else if(held)drag(e)
}
c.onlostpointercapture=()=>{
  if(orbit){orbit=null;return}
  held=false;release=true;delay=0
}
defeat.oncancel=e=>e.preventDefault()
document.querySelector('#again').onclick=()=>{
  battle.restart()
  a=w=stored=flow=swelling=high=front=tail=paint=delay=lastPaid=lastKills=0
  held=release=open=false;last=orbit=null
  defeat.close();ui()
}
function step(dt){
  if(core.hp<=0)return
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
    w=GameKit.motion.springVelocity(-a,w,132,7.8,dt*1000);a+=w*dt
    if(delay>.9){a=w=high=0;release=false}
  }
  // Keep the paint connected along its flight. Spawn only at the pool.
  if(rate>0){front=clamp(front+dt*5.8);tail=0;paint+=rate*dt*6}
  else if(front>0){front=clamp(front+dt*5.8);tail=clamp(tail+dt*5.8)}
  if(front>=1){
    while(paint>=1-1e-7){
      paint=M.max(0,paint-1)
      for(const port of outlets()) battle.spawn(port.x,radius,port.z)
    }
    if(tail>=1)front=tail=0
  }
  battle.step(dt)
  if(battle.kills!==lastKills){
    lastKills=battle.kills
    coins+=battle.earned-lastPaid;lastPaid=battle.earned
    ui()
  }
}

function frame(){
  core.draw(time);scenery(time)
  machine(a,swelling,flow,front,tail,time,outlets())
  battle.draw(camera)
  renderWorld(scene)
  g.clearRect(0,0,420,800)
  if(!core.hp&&!defeat.open){
    defeat.querySelector('p').innerHTML='패배 · '+lastKills+'마리 처치<br>골드와 강화는 그대로 유지됩니다.'
    defeat.showModal()
  }
  if(time<10||orbit){
    rect(225,553,181,28,13,'#18363cce')
    label('↔  전장을 밀어 시점 회전',315,572,13,white)
  }
  rect(12,531,207,53,12,core.hit?'#942737':'#183340ee',2,white)
  label('코어  '+core.hp+' / 100',24,551,14,white,'left')
  rect(130,541,76,10,5,'#56636a')
  if(core.hp)rect(130,541,.76*core.hp,10,5,core.hp>30?'#37ead6':'#ff755e')
  label('코어 체력이 0이 되면 패배',24,573,13,'#ffe39b','left')
  rect(13,13,394,50,16,'#203537ef',3,white)
  label('물감 원정대',30,45,20,white,'left')
  label('STAGE '+(1+M.floor(lastKills/10)),260,41,15,golden)
  label((lastKills%10)+' / 10',364,41,15,white)
  for(let i=0;i<10;i++)rect(218+17*i,50,14,3,1,i<lastKills%10?golden:'#70817a')
  g.save();g.translate(334,149);g.rotate(.052)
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
