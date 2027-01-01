// ContactSolver maps the XZ floor onto its XY plane, with Y as body height.
function createContacts(core){
  const K=GameKit.contacts, G=GameKit.geometry, fp=100
  const ox=194,oz=124
  const field=new G.ObstacleField({width:460,height:oz*2,fixedPoint:fp,polygons:[],
    circles:[{id:1,x:ox+core.x,y:oz+core.z,r:core.r}]})
  const solver=new K.ContactSolver({surface:new G.SurfaceMotion(field),fixedPoint:fp,
    cellSize:64,remainderScale:10000,softPasses:8,softFraction:.95,hardPasses:5,pairBudget:96,maxZeroTimeRepeats:24})
  solver.setRelations(2,Uint8Array.of(K.SOFT,K.SOLID,K.SOLID,K.SOFT))
  const hit=new K.ContactEvent()
  return function solve(all,dt){
    const B=solver.begin(all.length,dt)
    for(const [i,u] of all.entries()){
      B.key[i]=u.id;B.group[i]=+u.hostile
      B.x[i]=Math.round(fp*(ox+u.x));B.y[i]=Math.round(fp*(oz+u.z))
      B.steerX[i]=B.x[i]+Math.round(fp*dt*u.vx)
      B.steerY[i]=B.y[i]+Math.round(fp*dt*u.vz)
      B.ivx[i]=Math.round(fp*u.kx);B.ivy[i]=Math.round(fp*u.kz)
      B.rx[i]=u.rx;B.ry[i]=u.ry;B.z[i]=u.y
      B.radius[i]=u.body;B.mass[i]=u.mass;B.softCap[i]=fp*8
      B.flags[i]=K.ACTIVE|K.PAIRS|K.VERTICAL|K.SEPARATE|((B.ivx[i]||B.ivy[i])?K.DYNAMIC:0)
    }
    while(solver.next(hit))solver.resolve(hit)
    solver.end();solver.separate()
    const damping=Math.exp(-10*dt)
    for(const [i,u] of all.entries()){
      u.x=B.x[i]/fp-ox;u.z=B.y[i]/fp-oz
      u.kx=B.ivx[i]/fp*damping;u.kz=B.ivy[i]/fp*damping
      u.rx=B.rx[i];u.ry=B.ry[i]
      if(Math.abs(u.kx)<1)u.kx=0
      if(Math.abs(u.kz)<1)u.kz=0
    }
  }
}
function buildCore(scene,x){
  const T=THREE, pedestal=new T.Group()
  scene.add(pedestal);pedestal.position.x=x
  function band(y,top,base,h,color){
    const obj=new T.Mesh(new T.CylinderGeometry(top,base,h,12),new T.MeshStandardMaterial({color}))
    obj.position.y=y;pedestal.add(obj)
  }
  band(3,33,36,6,0x31304f);band(8,31,32,5,0xffb634);band(13,28,29,6,0x254975)
  band(17,26,28,3,0xffed99)
  const gem=new T.Mesh(new T.OctahedronGeometry(21),new T.MeshStandardMaterial({
    color:0x04e9ff,flatShading:true,emissive:0x046fac,roughness:.25}))
  gem.scale.y=1.24;pedestal.add(gem)
  const hoop=new T.Mesh(new T.TorusGeometry(23,1.9,8,32),new T.MeshBasicMaterial({color:0xffe777}))
  hoop.rotation.x=1.28;pedestal.add(hoop)
  const core={x,y:0,z:0,r:33,hp:100,max:100,hit:0,core:true}
  core.draw=t=>{
    gem.rotation.y=t*1.5;gem.position.y=39+3*Math.sin(t*3)
    hoop.position.y=gem.position.y;hoop.rotation.y=t
    gem.material.color.setHex(core.hit>0?0xff4923:0x04e9ff)
    gem.material.emissive.setHex(core.hit>0?0xb12513:0x046fac)
    pedestal.position.x=x+core.hit*22*Math.sin(t*80)
    gem.visible=hoop.visible=core.hp>0
  }
  return core
}
