// A deforming sleeve around the crank. Angle and cross-section change down
// the Y axis. Mesh coordinates use the same units as the battle simulation.
function createMachine(scene, x) {
  const T=THREE, group=new T.Group()
  scene.add(group)
  group.position.x=x
  const mat=color=>new T.MeshStandardMaterial({color,roughness:.48})
  const rim=new T.MeshBasicMaterial({color:0xfffdf3,side:T.BackSide})
  function part(geo,color,y,parent=group,border=2){
    const o=new T.Mesh(geo,mat(color))
    parent.add(o);o.position.y=y
    if(border){
      const edge=new T.Mesh(geo,rim)
      geo.computeBoundingBox()
      const size=geo.boundingBox.getSize(new T.Vector3())
      edge.scale.set(1+border*2/size.x,1+border*2/size.y,1+border*2/size.z)
      o.add(edge)
    }
    return o
  }
  const drum=(rt,rb,h,col,y,parent,border)=>part(new T.CylinderGeometry(rt,rb,h,48),col,y,parent,border)
  drum(55,55,12,0xf5ad37,376)
  drum(48,48,4,0x285574,384,group,1)
  const arm=new T.Group();group.add(arm)
  part(new T.BoxGeometry(84,9,11),0xffb628,394,arm).position.x=42
  part(new T.SphereGeometry(14,24,16),0xffac20,396,arm).position.x=84
  drum(10,10,17,0xf8ebd6,392,arm)
  const hub=drum(32,28,15,0xfba22e,149)
  const nozzles=Array.from({length:3},()=>{
    const base=new T.Group();group.add(base)
    drum(14,10,20,0x32536b,134,base)
    drum(13,13,6,0xffce63,128,base,1.4)
    const stream=drum(10,8,1,0x04cfff,0,base,0)
    stream.material.emissive.setHex(0x016192)
    const pool=part(new T.SphereGeometry(1,20,10),0x00cfff,1,base,0)
    const ripples=Array.from({length:5},()=>part(new T.SphereGeometry(2,8,6),0x7effff,0,base,0))
    return {base,stream,pool,ripples}
  })
  const n=60,m=84,geo=new T.BufferGeometry(),indices=[]
  const positions=new T.BufferAttribute(new Float32Array((m+1)*n*3),3)
  const colors=new T.BufferAttribute(new Float32Array((m+1)*n*3),3)
  geo.setAttribute('position',positions);geo.setAttribute('color',colors)
  for(let i=0;i<m;i++)for(let j=0;j<n;j++){
    const k=i*n+j,h=i*n+(j+1)%n
    indices.push(k,h,k+n,h,h+n,k+n)
  }
  geo.setIndex(indices)
  const bag=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.29}))
  bag.frustumCulled=false;group.add(bag)
  const silhouette=new T.Mesh(geo,rim)
  silhouette.frustumCulled=false;silhouette.scale.set(1.052,1,1.052);group.add(silhouette)
  const palette=[0x00bff6,0x19459f,0x5af7ce,0xb1cfdf].map(c=>new T.Color(c))
  const handle=new T.Vector3()
  return function update(a,swelling,flow,front,tail,time,ports){
    arm.rotation.y=-a
    const neck=-.10+.99*clamp(Math.abs(a)/(4*Math.PI))
    for(let i=0;i<=m;i++){
      const u=i/m, tight=smooth((neck+.10-u)/.19)*smooth(u/.13)
      const belly=Math.sin(Math.PI*clamp((u-.32)/.68))**1.2
      const r=(51-33*tight+belly*swelling*43*(1-tight)+4*Math.sin(Math.PI*u))*(1-.54*smooth((u-.84)/.16))
      const theta=a*(1-smooth(u/(neck+.24)))
      for(let j=0;j<n;j++){
        const b=theta+j*Math.PI*2/n, k=i*n+j
        const stripe=j%10<2,rad=r+(stripe?1.3:0)
        positions.setXYZ(k,rad*Math.cos(b),373-219*u,rad*Math.sin(b))
        const color=palette[stripe?(j%20<2?1:2):u<neck+.025?3:0]
        colors.setXYZ(k,color.r,color.g,color.b)
      }
    }
    positions.needsUpdate=colors.needsUpdate=true
    geo.computeVertexNormals()
    hub.scale.set(1+.53*(ports.length-1),1,1+.55*(ports.length-1))
    nozzles.forEach(({base,stream,pool,ripples},i)=>{
      base.visible=!!ports[i]
      if(!base.visible)return
      base.position.set(ports[i].x-x,0,ports[i].z)
      stream.visible=front>tail
      stream.position.y=124*(1-(front+tail)/2)
      const width=.55+.48*flow
      stream.scale.set(width,124*(front-tail),width)
      pool.visible=front>=1;pool.scale.set(21+Math.sin(time*19)*3,4,17)
      ripples.forEach((ball,j)=>{
        ball.visible=pool.visible
        const u=(time*3+j/5)%1
        ball.position.set(24*u*Math.cos(j*4),2+64*u*(1-u),25*u*Math.sin(j*4))
      })
    })
    return handle.set(x,394,0)
  }
}
