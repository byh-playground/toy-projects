// 초입 연출 + 모바일 조작 검수: 실제 입력 경로로 플레이하며 캡처를 남긴다.
// 사용: node tools/check-intro-mobile.mjs [baseURL] [captureDir]
// 전제: 정적 서버가 baseURL에서 이 레포를 서빙 중이어야 한다.
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const base = process.argv[2] || 'http://localhost:8931';
const capDir = process.argv[3] || `${homedir()}/workspace/skybound-captures`;
await mkdir(capDir, { recursive: true });
const exe = `${homedir()}/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
const shot = async (page, name) => {
  // 소프트웨어 렌더링에서는 Playwright 스크린샷의 안정화 대기가 오래 걸려
  // CDP 캡처를 직접 쓴다 (HUD 포함 전체 화면).
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('capture timeout')), 180000)),
    ]);
    await writeFile(`${capDir}/${name}.png`, Buffer.from(data, 'base64'));
    console.log('capture', name);
  } catch (e) {
    console.log('capture FAILED', name, e.message);
  }
};
async function openPage(contextOpts) {
  const ctx = await browser.newContext(contextOpts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('CONSOLE', m.text());
  });
  await page.goto(`${base}/skybound/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__skybound, null, { timeout: 240000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}
const state = (page) =>
  page.evaluate(() => {
    const s = window.__skybound;
    return {
      version: s.version,
      introDone: s.intro.done,
      introT: +s.intro.t.toFixed(2),
      introPhase: s.intro.phase,
      cargo: s.journey.cargo.id,
      phase: s.journey.phase,
      score: s.journey.score,
      hp: Math.round(s.journey.hp),
      grounded: s.flight.grounded,
      charging: !!s.flight.charging,
      charge: +s.flight.charge.toFixed(2),
      anchor: !!s.flight.anchor,
      aim: !!s.flight.aim,
      pos: s.flight.p.toArray().map((v) => Math.round(v)),
      speed: Math.round(s.flight.v.length()),
      yaw: +s.flight.yaw.toFixed(2),
      thieves: s.combat.remaining,
      attack: !!s.combat.attack,
      stick: s.flight.stick,
      scrollY: scrollY,
      docH: document.documentElement.scrollHeight,
      innerH: innerHeight,
    };
  });

// ---------- 데스크톱: 초입 연출 전체 재생 ----------
{
  const { ctx, page } = await openPage({ viewport: { width: 854, height: 480 } });
  await shot(page, 'intro-00-title');
  let st = await state(page);
  check('첫 짐 프라이팬 고정', st.cargo === 'pan', st.cargo);
  await page.evaluate(() => window.__skybound.start());
  const marks = [
    [1.0, 'intro-01-working'],
    [3.9, 'intro-02-order'],
    [5.4, 'intro-03-read'],
    [7.0, 'intro-04-pickup'],
    [8.3, 'intro-05-depart'],
  ];
  for (const [at, name] of marks) {
    await page.waitForFunction((t) => window.__skybound.intro.t >= t || window.__skybound.intro.done, at, { timeout: 180000 });
    st = await state(page);
    console.log(name, JSON.stringify(st));
    await shot(page, name);
  }
  await page.waitForFunction(() => window.__skybound.intro.done, null, { timeout: 180000 });
  await page.waitForTimeout(400);
  st = await state(page);
  check('초입 연출 종료 후 조작 가능', st.introDone && st.grounded, JSON.stringify(st.pos));
  await shot(page, 'intro-06-control');

  // ---------- 데스크톱 실제 입력: 차지 점프 → 첫 마을 비행 → 습격 ----------
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__skybound.flight.charge > 0.92, null, { timeout: 120000 });
  await page.keyboard.up('Space');
  await page.waitForFunction(() => !window.__skybound.flight.grounded && window.__skybound.flight.v.length() > 25, null, { timeout: 60000 });
  st = await state(page);
  check('점프 후 비행 중 (새 동료 따라옴)', !st.grounded && st.speed > 20, `speed=${st.speed}`);
  await shot(page, 'intro-07-flight');
  // 습격 사전 트리거(75m)까지 대기
  await page.waitForFunction(() => window.__skybound.journey.phase === 'combat', null, { timeout: 240000 });
  st = await state(page);
  check('첫 도착 습격 보장 (착지 전 시작)', st.phase === 'combat' && st.thieves > 0, `thieves=${st.thieves}`);
  await shot(page, 'intro-08-raid-arrival');
  // 착지 대기
  await page.waitForFunction(() => window.__skybound.flight.grounded, null, { timeout: 240000 });
  await page.waitForTimeout(600);
  await shot(page, 'intro-09-raid-landed');
  // 전투: 가장 가까운 도둑 쪽으로 방향을 맞추고(마우스 시점 대용) 걸어가며 좌클릭 평타
  const deadline = Date.now() + 420000;
  let attacked = false;
  while (Date.now() < deadline) {
    st = await state(page);
    if (st.phase !== 'combat') break;
    const aim = await page.evaluate(() => {
      const s = window.__skybound;
      const f = s.flight;
      let best = null;
      let bd = 1e9;
      for (const t of s.combat.thieves) {
        if (t.state === 'flee' || t.state === 'gone') continue;
        const d = t.pos.distanceTo(f.p);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      if (!best) return null;
      f.yaw = Math.atan2(best.pos.x - f.p.x, -(best.pos.z - f.p.z));
      f.pitch = -0.25;
      f.look(0, 0);
      return bd;
    });
    if (aim === null) break;
    if (aim > 2.4) {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(350);
      await page.keyboard.up('KeyW');
    } else {
      await page.mouse.down({ button: 'left' });
      await page.mouse.up({ button: 'left' });
      attacked = true;
      await page.waitForTimeout(500);
    }
  }
  st = await state(page);
  check('프라이팬 평타로 습격 격퇴 → 배달 연출', attacked && st.phase === 'deliver', `phase=${st.phase} hp=${st.hp}`);
  await shot(page, 'delivery-01-approach');
  await page.waitForFunction(() => ['give', 'receive'].includes(window.__skybound.delivery.stage), null, { timeout: 300000 });
  await shot(page, 'delivery-02-give');
  await page.waitForFunction(() => window.__skybound.journey.score === 1, null, { timeout: 180000 });
  st = await state(page);
  check('배달 완료 후 다음 짐 랜덤', st.score === 1, `cargo=${st.cargo}`);
  await page.waitForTimeout(2500); // flyover 미리보기
  await shot(page, 'intro-12-next-village');
  await ctx.close();
}

// ---------- 모바일 세로: 터치 시작 → 스킵 → 멀티터치 ----------
{
  const { ctx, page } = await openPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  await shot(page, 'mobile-01-title');
  let st = await state(page);
  check('모바일 한 화면 스크롤 없음', st.scrollY === 0 && st.docH <= st.innerH + 1, `docH=${st.docH} innerH=${st.innerH}`);
  // 화면 터치로 시작 (인트로 재생)
  await page.touchscreen.tap(195, 420);
  await page.waitForFunction(() => window.__skybound.intro.t > 1.5, null, { timeout: 180000 });
  st = await state(page);
  check('터치로 시작해 초입 연출 재생', st.introT > 1.5 && !st.introDone, `t=${st.introT} phase=${st.introPhase}`);
  await shot(page, 'mobile-02-intro');
  // 건너뛰기 버튼 터치
  const skipBox = await page.evaluate(() => {
    const r = document.getElementById('skip').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  check('건너뛰기 버튼 터치 가능 영역', skipBox && skipBox.height >= 36, JSON.stringify(skipBox));
  await page.touchscreen.tap(skipBox.x + skipBox.width / 2, skipBox.y + skipBox.height / 2);
  await page.waitForTimeout(500);
  st = await state(page);
  check('건너뛰기 후 조작 화면', st.introDone && st.grounded);
  await shot(page, 'mobile-03-controls');
  // 버튼 hit-test: 각 버튼 중심이 실제로 그 버튼인지
  for (const id of ['btnJump', 'btnAttack', 'btnSwing', 'btnRetry', 'stickBase']) {
    const hit = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { id, hit: top === el || el.contains(top), w: Math.round(r.width), h: Math.round(r.height) };
    }, id);
    check(`터치 경로 ${id}`, hit.hit && hit.w >= 48, `${hit.w}x${hit.h}`);
  }

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y, id]) => ({ x, y, id })),
    });
  const center = async (id) => {
    const b = await page.evaluate((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }, id);
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const [stickX, stickY] = await center('stickBase');
  const [jumpX, jumpY] = await center('btnJump');
  const [atkX, atkY] = await center('btnAttack');
  const [swingX, swingY] = await center('btnSwing');

  // 멀티터치: 스틱 전진 유지 + 점프 꾹 누르기 동시
  const before = await state(page);
  await touch('touchStart', [[stickX, stickY - 40, 1]]);
  await page.waitForTimeout(2500);
  st = await state(page);
  check('스틱 전진으로 걷기', st.stick && st.stick.y > 0.5 && st.pos[2] < before.pos[2], JSON.stringify(st.stick));
  await touch('touchStart', [
    [stickX, stickY - 40, 1],
    [jumpX, jumpY, 2],
  ]);
  await page.waitForFunction(() => window.__skybound.flight.charge > 0.3, null, { timeout: 120000 });
  st = await state(page);
  check('멀티터치: 스틱 유지 중 점프 차지', st.charging && st.charge > 0.3 && !!st.stick, `charge=${st.charge}`);
  await shot(page, 'mobile-04-multitouch-charge');
  // 점프 버튼만 놓기 → 점프, 스틱은 계속
  await touch('touchEnd', [[stickX, stickY - 40, 1]]);
  await page.waitForFunction(() => !window.__skybound.flight.grounded, null, { timeout: 120000 });
  st = await state(page);
  check('점프 버튼 놓으면 점프', !st.grounded && st.speed > 15, `speed=${st.speed}`);
  await shot(page, 'mobile-05-flight');
  await touch('touchEnd', []);

  // 공중: 스윙 버튼 프레스 = 우클릭 유지
  await touch('touchStart', [[swingX, swingY, 3]]);
  await page.waitForFunction(() => !!window.__skybound.flight.anchor, null, { timeout: 60000 });
  st = await state(page);
  check('스윙 프레스로 새 줄 걸림', st.anchor);
  await shot(page, 'mobile-06-swing');
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  st = await state(page);
  check('스윙 놓으면 해제', !st.anchor);

  // 공중: 평타 버튼 누른 채 끌기 = 발차기 조준, 놓으면 발차기
  await touch('touchStart', [[atkX, atkY, 4]]);
  await page.waitForFunction(() => !!window.__skybound.flight.aim, null, { timeout: 60000 });
  st = await state(page);
  const aimDuring = st.aim;
  await touch('touchMove', [[atkX - 30, atkY - 70, 4]]);
  await page.waitForTimeout(200);
  await shot(page, 'mobile-07-kick-aim');
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  st = await state(page);
  check('평타 프레스 드래그로 발차기 조준 후 발사', aimDuring && !st.aim, `aimDuring=${aimDuring}`);

  // 빈 화면 드래그 = 시점 회전
  const yawBefore = (await state(page)).yaw;
  await touch('touchStart', [[200, 380, 5]]);
  await touch('touchMove', [[290, 380, 5]]);
  await page.waitForTimeout(150);
  await touch('touchEnd', []);
  st = await state(page);
  check('화면 드래그로 시점 회전', Math.abs(st.yaw - yawBefore) > 0.2, `${yawBefore} -> ${st.yaw}`);

  // 착지 후 지상 평타 터치
  await page.waitForFunction(() => window.__skybound.flight.grounded, null, { timeout: 300000 });
  await page.waitForTimeout(500);
  await page.touchscreen.tap(atkX, atkY);
  await page.waitForFunction(() => !!window.__skybound.combat.attack || window.__skybound.combat.cooldown > 0, null, { timeout: 60000 }).catch(() => {});
  st = await state(page);
  check('지상 평타 버튼 터치', st.attack || st.phase !== 'travel', `attack=${st.attack} phase=${st.phase}`);
  await shot(page, 'mobile-08-ground-attack');
  await ctx.close();
}

// ---------- 모바일 가로 ----------
{
  const { ctx, page } = await openPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await page.evaluate(() => window.__skybound.skipIntro());
  await page.waitForTimeout(600);
  const st = await state(page);
  check('가로 화면 스크롤 없음', st.scrollY === 0 && st.docH <= st.innerH + 1);
  await shot(page, 'mobile-09-landscape');
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
