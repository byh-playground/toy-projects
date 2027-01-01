const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')

async function test(){
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  try{
    const p=await browser.newPage({viewport:{width:420,height:800},hasTouch:true})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(()=>window.requestAnimationFrame=()=>0)
    await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href)
    await p.locator('a[href*="twist-paint"]').tap()
    await p.waitForURL('**/twist-paint/index.html')
    const result=await p.evaluate(()=>{
      let overlap=0
      const simulate=n=>{
        for(let i=0;i<n;i++){
          step(1/120)
          const all=battle.positions()
          for(let j=0;j<all.length;j++){
            const a=all[j]
            for(let k=j+1;k<all.length;k++){
              const b=all[k]
              overlap=Math.max(overlap,a.radius+b.radius-Math.hypot(a.x-b.x,a.z-b.z))
            }
          }
        }
      }
      simulate(175)
      const charged=swelling>.9 && front===0
      simulate(80)
      const flowing=front===1
      simulate(1200-255);buttons[1].click()
      simulate(2400);buttons[1].click()
      simulate(4800);frame()
      return {charged,flowing,overlap,kills:battle.kills,hp:core.hp,ports:lv[1]}
    })
    console.log(result)
    assert(result.charged&&result.flowing&&result.kills>0&&result.hp>0)
    assert.equal(result.ports,3)
    assert(result.overlap<.01)
    await p.mouse.move(120,140)
    await p.mouse.down()
    const coins=await p.evaluate(()=>{
      for(let i=0;i<120*120&&core.hp;i++)step(1/120)
      frame()
      return window.document.querySelector('#gold').textContent
    })
    await p.mouse.up()
    assert(await p.locator('dialog').isVisible())
    await p.locator('#again').tap()
    assert.deepEqual(await p.evaluate(()=>[core.hp,battle.kills,lv[1],defeat.open]),[100,0,3,false])
    assert.equal(await p.locator('#gold').textContent(),coins)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
