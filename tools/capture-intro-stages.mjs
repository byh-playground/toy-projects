// 초입 연출·우체국 배달·래그돌 주민/도둑·모바일 레이아웃 단계별 캡처.
// 소프트웨어 렌더링에서 실시간 재생이 느려 연출 시간을 단계별로 고정해 찍는다.
// 실시간 플레이 경로 검증은 check-intro-mobile.mjs가 맡는다.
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
const settle = (page, ms = 2500) => page.waitForTimeout(ms);

// 데스크톱: 초입 → 습격 래그돌 → 우체국 배달 연출
{
  const { ctx, page } = await open({ viewport: { width: 854, height: 480 } });
  await shot(page, 'intro-00-title');
  for (const [t, name] of [
    [0.9, 'intro-01-working'],
    [3.9, 'intro-02-order'],
    [5.4, 'intro-03-read'],
    [7.0, 'intro-04-pickup'],
    [8.3, 'intro-05-depart'],
  ]) {
    await page.evaluate((t) => {
      window.__skybound.intro.t = t;
    }, t);
    await settle(page);
    await shot(page, name);
  }
  await page.evaluate(() => window.__skybound.skipIntro());
  await settle(page);
  await shot(page, 'intro-06-control');

  // 습격: 도둑 래그돌 + 주민 도망
  await page.evaluate(() => window.__skybound.forceRaid());
  await page.waitForFunction(() => window.__skybound.journey.phase === 'combat', null, { timeout: 60000 });
  await settle(page, 3500);
  const people = await page.evaluate(() => {
    const s = window.__skybound;
    const t = s.combat.thieves[0];
    const v = [...s.combat.villages.values()].flatMap((e) => e.list).find((x) => x.state !== 'hidden' && x.state !== 'dead');
    return {
      thief: t ? t.pos.toArray() : null,
      villager: v ? v.pos.toArray() : null,
      player: s.flight.p.toArray(),
      thieves: s.combat.remaining,
    };
  });
  console.log('people', JSON.stringify(people));
  if (people.thief) {
    const [x, y, z] = people.thief;
    await page.evaluate(
      ([x, y, z]) => window.__skybound.freezeCamera([x + 4.5, y + 2.2, z + 5.5], [x, y + 1.1, z]),
      [x, y, z],
    );
    await settle(page);
    await shot(page, 'people-01-thief-ragdoll');
    await page.evaluate(() => window.__skybound.freezeCamera(null));
  }
  // 주민 피격 사망 래그돌
  const dead = await page.evaluate(() => {
    const s = window.__skybound;
    const entry = s.combat.villages.get(s.journey.leg.to.id);
    const v = entry.list.find((x) => x.state !== 'hidden' && x.state !== 'dead' && !x.clerk) || entry.list[1];
    v.state = 'wander';
    v.body.setVisible(true);
    const dir = v.pos.clone().sub(s.flight.p).setY(0.15).normalize();
    s.combat.damageVillager(v, 999, dir, 9, 'pan');
    return { pos: v.pos.toArray(), state: v.state };
  });
  console.log('villager killed', JSON.stringify(dead));
  await settle(page, 3500);
  const deadPos = await page.evaluate(() => {
    const s = window.__skybound;
    const entry = s.combat.villages.get(s.journey.leg.to.id);
    const v = entry.list.find((x) => x.state === 'dead');
    return v ? v.pos.toArray() : null;
  });
  if (deadPos) {
    const [x, y, z] = deadPos;
    await page.evaluate(
      ([x, y, z]) => window.__skybound.freezeCamera([x + 3.6, y + 2.4, z + 4.4], [x, y + 0.4, z]),
      [x, y, z],
    );
    await settle(page);
    await shot(page, 'people-02-villager-dead');
    await page.evaluate(() => window.__skybound.freezeCamera(null));
  }

  // 도둑 전멸 → 중앙 공터 우체국으로 걸어오는 배달 연출
  await page.evaluate(() => {
    const s = window.__skybound;
    // 외곽에서 시작하게 주인공을 마을 가장자리로 옮긴 뒤 승리 처리
    const to = s.journey.leg.to;
    s.flight.p.set(to.x + 26, s.flight.ground(to.x + 26, to.z + 18), to.z + 18);
    for (const t of [...s.combat.thieves]) {
      const dir = t.pos.clone().sub(s.flight.p).setY(0.1).normalize();
      s.combat.damageThief(t, 9999, dir, 8, 'pan');
    }
  });
  await page.waitForFunction(() => window.__skybound.delivery.active, null, { timeout: 120000 });
  await settle(page, 4000);
  const deliveryState = await page.evaluate(() => {
    const s = window.__skybound;
    return { stage: s.delivery.stage, path: s.delivery.path?.length, phase: s.journey.phase };
  });
  console.log('delivery', JSON.stringify(deliveryState));
  await shot(page, 'delivery-01-approach');
  await page.evaluate(() => window.__skybound.delivery.setStage('give'));
  await settle(page, 3000);
  await shot(page, 'delivery-02-give');
  await page.evaluate(() => window.__skybound.delivery.setStage('receive'));
  await settle(page, 3000);
  await shot(page, 'delivery-03-receive');
  // 우체국 건물 가까이
  const post = await page.evaluate(() => {
    const s = window.__skybound;
    const p = s.combat.postOffice(s.journey.leg.to.id);
    return p ? { center: p.center.toArray(), office: p.office.toArray(), counter: p.counter.toArray() } : null;
  });
  console.log('post', JSON.stringify(post));
  if (post) {
    const [cx, cy, cz] = post.center;
    const [ox, , oz] = post.office;
    await page.evaluate(
      ([cx, cy, cz, ox, oz]) =>
        window.__skybound.freezeCamera([cx + (cx - ox) * 0.55 + 6, cy + 4.2, cz + (cz - oz) * 0.55 + 7], [ox, cy + 1.8, oz]),
      [cx, cy, cz, ox, oz],
    );
    await settle(page);
    await shot(page, 'delivery-00-postoffice');
    await page.evaluate(() => window.__skybound.freezeCamera(null));
  }
  // 연출 종료 → 다음 마을 미리보기
  await page.evaluate(() => window.__skybound.delivery.finish());
  await settle(page, 4000);
  const after = await page.evaluate(() => {
    const s = window.__skybound;
    return { score: s.journey.score, cargo: s.journey.cargo.id, to: s.journey.leg.to.name };
  });
  console.log('after delivery', JSON.stringify(after));
  await shot(page, 'delivery-04-next-village');
  await ctx.close();
}

// 모바일 세로: 연출 + 조작 버튼
{
  const { ctx, page } = await open({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await shot(page, 'mobile-01-title');
  await page.evaluate(() => {
    window.__skybound.intro.t = 3.9;
  });
  await settle(page);
  await shot(page, 'mobile-02-intro');
  await page.evaluate(() => window.__skybound.skipIntro());
  await settle(page);
  await shot(page, 'mobile-03-controls');
  await ctx.close();
}

// 모바일 가로
{
  const { ctx, page } = await open({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  await page.evaluate(() => window.__skybound.skipIntro());
  await settle(page);
  await shot(page, 'mobile-09-landscape');
  await ctx.close();
}
await browser.close();
console.log('done');
