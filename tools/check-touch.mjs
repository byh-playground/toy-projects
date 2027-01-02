// 모바일 터치 합성 입력 검증: 스틱/버튼/멀티터치/시점 드래그가
// 실제 게임 상태로 이어지는지 확인한다. (실기기 검증은 별도)
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';

const base = process.argv[2] || 'http://localhost:8931';
const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`,
  args: ['--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`${base}/skybound/`);
await page.waitForFunction(() => window.__skybound, null, { timeout: 240000 });
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
// 화면 터치로 시작
await page.touchscreen.tap(195, 420);
await page.waitForFunction(() => window.__skybound.intro.t > 0.05, null, { timeout: 120000 });
check('터치로 시작해 연출 재생', true);
// 건너뛰기 버튼
const skip = await page.evaluate(() => {
  const r = document.getElementById('skip').getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
await page.touchscreen.tap(skip.x + skip.width / 2, skip.y + skip.height / 2);
await page.waitForFunction(() => window.__skybound.intro.done, null, { timeout: 60000 });
check('건너뛰기 버튼 터치', true);

const cdp = await ctx.newCDPSession(page);
const touch = (type, points) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
const center = async (id) => {
  const b = await page.evaluate((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }, id);
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const state = () =>
  page.evaluate(() => {
    const s = window.__skybound;
    return {
      stick: s.flight.stick,
      charging: !!s.flight.charging,
      grounded: s.flight.grounded,
      anchor: !!s.flight.anchor,
      aim: !!s.flight.aim,
      attack: !!s.combat.attack,
      yaw: s.flight.yaw,
      pos: s.flight.p.toArray(),
      scrollY,
    };
  });
const [stickX, stickY] = await center('stickBase');
const [jumpX, jumpY] = await center('btnJump');
const [atkX, atkY] = await center('btnAttack');
const [swingX, swingY] = await center('btnSwing');

// 멀티터치: 스틱 전진 + 점프 꾹
await touch('touchStart', [[stickX, stickY - 42, 1]]);
await page.waitForTimeout(600);
let st = await state();
check('스틱 전진 벡터', st.stick && st.stick.y > 0.5, JSON.stringify(st.stick));
await touch('touchStart', [
  [stickX, stickY - 42, 1],
  [jumpX, jumpY, 2],
]);
await page.waitForTimeout(600);
st = await state();
check('멀티터치 스틱+점프 차지', st.charging && !!st.stick, `charging=${st.charging}`);
// 스틱을 먼저 떼고(경사 이동으로 차지 취소 방지) 점프 버튼을 놓는다
await touch('touchEnd', [[jumpX, jumpY, 2]]);
await page.waitForTimeout(300);
await touch('touchEnd', []);
await page.waitForFunction(() => !window.__skybound.flight.grounded, null, { timeout: 120000 });
check('점프 버튼 놓으면 점프', true);

// 공중 스윙 프레스 = 우클릭 유지
await touch('touchStart', [[swingX, swingY, 3]]);
await page.waitForFunction(() => !!window.__skybound.flight.anchor, null, { timeout: 60000 });
check('스윙 프레스로 새 줄 걸림', true);
await touch('touchEnd', []);
await page.waitForTimeout(400);
st = await state();
check('스윙 놓으면 해제', !st.anchor);

// 공중 평타 프레스 드래그 = 발차기 조준
await touch('touchStart', [[atkX, atkY, 4]]);
await page.waitForFunction(() => !!window.__skybound.flight.aim, null, { timeout: 60000 });
await touch('touchMove', [[atkX - 30, atkY - 70, 4]]);
await page.waitForTimeout(300);
await touch('touchEnd', []);
await page.waitForTimeout(400);
st = await state();
check('평타 프레스 드래그 발차기', !st.aim);

// 빈 화면 드래그 = 시점
const yaw0 = (await state()).yaw;
await touch('touchStart', [[200, 380, 5]]);
await touch('touchMove', [[300, 380, 5]]);
await page.waitForTimeout(300);
await touch('touchEnd', []);
st = await state();
check('화면 드래그 시점 회전', Math.abs(st.yaw - yaw0) > 0.2, `${yaw0.toFixed(2)}->${st.yaw.toFixed(2)}`);
check('스크롤 없음', st.scrollY === 0);

// 착지 후 지상 평타
await page.waitForFunction(() => window.__skybound.flight.grounded, null, { timeout: 300000 });
await page.touchscreen.tap(atkX, atkY);
await page.waitForFunction(
  () => !!window.__skybound.combat.attack || window.__skybound.combat.cooldown > 0,
  null,
  { timeout: 60000 },
);
check('지상 평타 버튼 터치', true);
await browser.close();
console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
if (!results.every(Boolean)) process.exit(1);
