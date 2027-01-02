import { chromium } from 'playwright-core';
import { homedir } from 'node:os';
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`,
  args: ['--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:8931/tools/giant-preview.html');
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
for (const v of ['full', 'face', 'side']) {
  await page.evaluate((n) => window.__view(n), v);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${homedir()}/workspace/skybound-captures/giant-v2-${v}.png` });
  console.log('capture', v);
}
await browser.close();
