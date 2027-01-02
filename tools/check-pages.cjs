const {chromium}=require('playwright-core')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const root=path.resolve('_site')
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,req.url.replace(/^\/toy-projects\//,'')+(req.url.endsWith('/')?'index.html':''))
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end()
  res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.png':'image/png','.jpg':'image/jpeg'})[path.extname(file)]||'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})
async function check(){
  const virtualDisplay=process.platform==='linux' && !!process.env.DISPLAY && process.env.GALLIUM_DRIVER==='llvmpipe'
  const browser=await chromium.launch({
    channel:process.env.CI?'chrome':undefined,
    headless:!virtualDisplay,
    args:virtualDisplay?['--use-gl=angle','--use-angle=gl','--ignore-gpu-blocklist']:['--enable-unsafe-swiftshader']
  })
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const errors=[]
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
    await page.goto(process.argv[2]||'http://127.0.0.1:'+server.address().port+'/toy-projects/')
    await page.locator('a[href*="twist-paint"]').tap({timeout:10000})
    await page.waitForURL('**/twist-paint/',{timeout:12000})
    await page.locator('footer button').first().tap({timeout:12000})
    await page.waitForFunction(()=>document.querySelector('footer small')?.textContent==='×1.22',null,{timeout:8000})
    console.log('Verified toy list, game startup and upgrade',page.url())
    await page.close()
    // Only one WebGL game should be rendering on a software GPU at a time.
    const desktop=await browser.newPage({viewport:{width:960,height:540}})
    desktop.setDefaultTimeout(45000)
    desktop.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())})
    desktop.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url())})
    desktop.on('requestfailed',r=>console.error(r.url(),r.failure()?.errorText))
    desktop.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    await desktop.goto(process.argv[2]||'http://127.0.0.1:'+server.address().port+'/toy-projects/')
    await desktop.locator('a[href*="skybound"]').click()
    await desktop.waitForURL('**/skybound/')
    await desktop.waitForFunction(()=>document.querySelector('#game') && document.querySelector('#place')?.textContent==='물레마을',null,{timeout:60000})
    const scene=await desktop.locator('#game').evaluate(canvas=>{
      const gl=canvas.getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const rect=canvas.getBoundingClientRect()
      return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
        x:rect.x+rect.width/2,y:rect.y+rect.height/2}
    })
    console.log('Skybound scene ready',scene)
    await desktop.mouse.click(scene.x,scene.y)
    await desktop.waitForFunction(()=>!!document.pointerLockElement && document.querySelector("#hint").hidden,null,{timeout:60000})
    await desktop.keyboard.down('Space')
    await desktop.waitForFunction(()=>parseFloat(document.querySelector('#aim').style.getPropertyValue('--power'))>80,null,{timeout:90000})
    await desktop.keyboard.up('Space')
    await desktop.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>200,null,{timeout:60000})
    assert.equal(await desktop.locator('#place').textContent(),'물레마을')
    assert.ok(Number(await desktop.locator('#hp').textContent())<50)
    await desktop.keyboard.press('r')
    await desktop.waitForFunction(()=>document.querySelector('#hp').textContent==='50',null,{timeout:60000})
    console.log('Verified Skybound launch, health and retry',desktop.url())
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',()=>check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
