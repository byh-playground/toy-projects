import { chromium } from 'playwright-core';
import fs from 'node:fs';
const browser = await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome',args:['--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport:{width:800,height:450}});
page.setDefaultTimeout(120000);page.on('pageerror',e=>console.log('PAGEERROR',e.message));
const shot=async(name)=>{const d=await page.evaluate(()=>__skybound.capture());fs.writeFileSync(`${process.env.HOME}/workspace/skybound-captures/${name}.png`,Buffer.from(d.split(',')[1],'base64'));console.log(name);};
await page.goto('http://localhost:8931/skybound/',{waitUntil:'load'});
await page.waitForFunction(()=>window.__skybound,{timeout:90000});
await page.evaluate(()=>{__skybound.skipIntro();__skybound.setCargo('bell');__skybound.forceRaid();});
await page.waitForTimeout(5000);
console.log(await page.evaluate(()=>({phase:__skybound.journey.phase,traits:document.getElementById('cargoTraits').textContent})));
for(const [i,rt] of [0.15,0.4,0.65,0.9].entries()){
  await page.evaluate((rt)=>{const f=__skybound.flight;f.rollDir.copy(f.forward);f.rollDur=99;f.rollT=99*(1-rt);f.rollCd=9;},rt);
  await page.waitForTimeout(600); await shot('roll-'+i);
}
await page.evaluate(()=>{__skybound.flight.rollT=0;__skybound.flight.rollDur=0.55;const c=__skybound.combat,t=c.thieves.find(x=>x.state!=='dead');const V=Object.getPrototypeOf(t.pos).constructor;t.pos.copy(__skybound.flight.p).add(new V(2,0,-2));c.damageThief(t,999,new V(1,0,0),10,'bell');});
await page.waitForTimeout(800); await shot('combat-v2-launch');
console.log('kill',await page.evaluate(()=>__skybound.combat.thieves.map(t=>t.state+' v='+t.vel.length().toFixed(1))));
await browser.close();
