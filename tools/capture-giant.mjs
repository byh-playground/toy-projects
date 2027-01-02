import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
const base = process.argv[2] || 'http://localhost:8931';
const capDir = `${homedir()}/workspace/skybound-captures`;
await mkdir(capDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`,
  args: ['--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(`${base}/skybound/`);
await page.waitForFunction(() => window.__skybound, null, { timeout: 240000 });
console.log('giantModels', await page.evaluate(() => window.__skybound.giantModelsLoaded));
await page.evaluate(() => { window.__skybound.skipIntro(); window.__skybound.forceBoss(); });
await page.waitForFunction(() => window.__skybound.threats.boss, null, { timeout: 60000 });
await page.waitForTimeout(6000);
const info = await page.evaluate(() => {
  const s = window.__skybound;
  const b = s.threats.boss;
  const root = b.root, yaw = b.yaw;
  const fwd = [Math.sin(yaw), Math.cos(yaw)];
  const cam = [root.x + fwd[0] * 34, root.y + 9, root.z + fwd[1] * 34];
  const look = [root.x, root.y + 6.5, root.z];
  s.freezeCamera(cam, look);
  return { root: [root.x, root.y, root.z], yaw, state: b.state };
});
console.log('boss', JSON.stringify(info));
await page.waitForTimeout(2500);
async function shot(name) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(`${capDir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log('capture', name);
}
await shot('giant-v2-full');
// 얼굴 클로즈업
await page.evaluate(() => {
  const s = window.__skybound;
  const b = s.threats.boss;
  const head = b.joints.head.p, yaw = b.yaw;
  const fwd = [Math.sin(yaw), Math.cos(yaw)];
  s.freezeCamera([head.x + fwd[0] * 11, head.y + 1.2, head.z + fwd[1] * 11], [head.x, head.y, head.z]);
});
await page.waitForTimeout(2000);
await shot('giant-v2-face');
// 사람 비교: 습격 주민·도둑
await page.evaluate(() => { window.__skybound.freezeCamera(null); window.__skybound.forceRaid(); });
await page.waitForFunction(() => window.__skybound.journey.phase === 'combat', null, { timeout: 60000 });
await page.waitForTimeout(4000);
await shot('people-v2-raid');
await browser.close();
