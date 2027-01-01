const {chromium}=require('playwright-core')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const root=path.resolve('_site')
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,req.url.replace(/^\/toy-projects\//,'')+(req.url.endsWith('/')?'index.html':''))
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end()
  res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.png':'image/png'})[path.extname(file)]||'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})
async function check(){
  const browser=await chromium.launch({channel:process.env.CI?'chrome':undefined,args:['--enable-unsafe-swiftshader']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const errors=[]
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
    await page.goto(process.argv[2]||'http://127.0.0.1:'+server.address().port+'/toy-projects/')
    await page.locator('a[href*="twist-paint"]').tap({timeout:10000})
    await page.waitForURL('**/twist-paint/',{timeout:12000})
    await page.locator('footer button').first().tap({timeout:12000})
    await page.waitForFunction(()=>document.querySelector('footer small')?.textContent==='×1.22',null,{timeout:8000})
    assert.deepEqual(errors,[])
    console.log('Verified toy list, game startup and upgrade',page.url())
  }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',()=>check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
