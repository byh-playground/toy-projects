// 모바일 레이아웃 캡처 (세로 연출/조작, 가로 조작)
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const base = process.argv[2] || 'http://localhost:8931';
const capDir = process.argv[3] || `${homedir()}/workspace/skybound-captures`;
await mkdir(capDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`,
  args: ['--enable-unsafe-swiftshader'],
});
async function shot(page, name) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(`${capDir}/${name}.png`, Buffer.from(data, 'base64'));
  console.log('capture', name);
}
async function open(opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`${base}/skybound/`);
  await page.waitForFunction(() => window.__skybound, null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}
{
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await shot(page, 'mobile-01-title');
  await page.evaluate(() => {
    window.__skybound.intro.t = 3.9;
  });
  await page.waitForTimeout(2500);
  await shot(page, 'mobile-02-intro');
  await page.evaluate(() => window.__skybound.skipIntro());
  await page.waitForTimeout(2500);
  await shot(page, 'mobile-03-controls');
  const layout = await page.evaluate(() => ({
    scrollY,
    docH: document.documentElement.scrollHeight,
    innerH: innerHeight,
    buttons: ['btnJump', 'btnAttack', 'btnSwing', 'btnRetry', 'stickBase'].map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return [id, Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(r.top)];
    }),
  }));
  console.log('layout', JSON.stringify(layout));
  await ctx.close();
}
{
  const { ctx, page } = await open({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  await page.evaluate(() => window.__skybound.skipIntro());
  await page.waitForTimeout(2500);
  await shot(page, 'mobile-09-landscape');
  await ctx.close();
}
await browser.close();
console.log('done');
