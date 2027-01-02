// 대공 견제(PRD 7장)·거인 보스(PRD 8장) 로직 검증 (WebGL 없이 실행)
// 실행: node tools/check-aa-boss.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

// 텍스처 캔버스 스텁
globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () =>
      new Proxy(
        {},
        {
          get: (t, k) =>
            k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
          set: () => true,
        },
      ),
  }),
};
const T = await import('three');
const { Threats } = await import('../skybound/threats.js');
const { Journey, bossChance, bossSiteScore } = await import('../skybound/journey.js');
const { Flight } = await import('../skybound/flight.js');
const { floorAt, solidAtPoint, wallAt, waterAt } = await import('../skybound/regions.js');
const { cargoById } = await import('../skybound/cargo.js');
const { motion } = runInNewContext(
  (await readFile(new URL('../shared/gamekit.js', import.meta.url), 'utf8')) + '\nGameKit',
  { TextEncoder, TextDecoder },
);
// threats 내부 난수(조준 흔들림 등)를 고정해 검사가 흔들리지 않게 한다.
let seed = 20270102;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const f = new Flight(solidAtPoint, motion, wallAt, waterAt);
const journey = new Journey(f, { rng: () => 0.99 });
const threats = new Threats(new T.Scene(), journey, new Proxy({}, { get: () => () => {} }), {
  makePerson: () => ({
    group: new T.Group(),
    armL: { rotation: {} },
    armR: { rotation: {} },
    legL: { rotation: {} },
    legR: { rotation: {} },
    head: { rotation: {} },
  }),
  animatePerson: () => {},
  combat: { burst() {}, shake: 0, projectiles: [] },
});
journey.onEvent = (kind, data) => threats.handleEvent(kind, data);
const dt = 1 / 60;

// 가중치: 먼 마을·가치 있는 짐일수록 대공이 많다
assert.ok(threats.aaExpected({ raid: 0.85 }, 1500) > threats.aaExpected({ raid: 0.25 }, 400) * 3);
assert.ok(bossChance(cargoById('watermelon'), 1500, 4, 0.8) > bossChance(cargoById('baguette'), 383, 0, 0.3));
assert.ok(bossSiteScore(journey.leg.to) > 0.15, '이동 가능 터 점수');
threats.planLeg();
assert.ok(threats.sites.length >= 1, '첫 구간 대공 배치');
for (const site of threats.sites) {
  const t = Math.hypot(site.pos.x - journey.leg.from.x, site.pos.z - journey.leg.from.z) / journey.leg.distance;
  assert.ok(t > 0.1 && t < 0.95, '대공은 중간 경로에 배치');
}

// 거인: 창고로 걸어가 먹고, 평타는 안 먹히고, 충돌 속도로만 피해
journey.hp = 90;
f.p.set(journey.leg.to.x, floorAt(journey.leg.to.x, journey.leg.to.z), journey.leg.to.z);
f.v.set(0, 0, 0);
f.grounded = true;
journey.startBoss();
assert.equal(journey.phase, 'boss');
let t = 0;
while (threats.boss.state !== 'eat' && t < 60) {
  threats.update(dt);
  t += dt;
}
assert.equal(threats.boss.state, 'eat', '거인이 음식 창고에 도착해 먹는다');
for (let i = 0; i < 60 * 14; i++) threats.update(dt);
assert.ok(threats.boss.eaten >= 2, '거인이 음식을 먹는다');
const hpBeforePlain = threats.boss.hp;
threats.plainAttackFeedback();
assert.equal(threats.boss.hp, hpBeforePlain, '평타 무효');

function slam(speed) {
  const belly = threats.boss.joints.pelvis.p.clone();
  belly.y += 1.2;
  f.p.set(belly.x + 40, belly.y + 2, belly.z);
  f.v.set(-speed, -1, 0);
  f.grounded = false;
  f.release();
  const before = threats.debug.bossImpacts;
  for (let i = 0; i < 300 && threats.debug.bossImpacts === before; i++) {
    f.p.addScaledVector(f.v, dt);
    threats.update(dt);
  }
  return threats.debug.bossImpacts > before;
}
assert.ok(slam(58), '빠른 충돌은 거인에게 피해');
assert.ok(f.v.y > 12, '충돌 후 위쪽으로 튕긴다');
const impactsBeforeSlow = threats.debug.bossImpacts;
threats.boss.aggroT = 0;
threats.boss.swipeCd = 99;
threats.boss.throwCd = 99;
slam(9);
assert.equal(threats.debug.bossImpacts, impactsBeforeSlow, '느린 접촉은 피해 없음');
let guard = 0;
while (threats.boss.state !== 'fall' && guard++ < 10) {
  journey.hp = 90;
  assert.ok(slam(62));
  for (let i = 0; i < 50; i++) threats.update(dt);
}
assert.equal(threats.boss.state, 'fall', '반복 충돌로 거인 처치');
for (let i = 0; i < 60 * 6; i++) threats.update(dt);
assert.equal(journey.phase, 'deliver', '처치 후 우체국 배달 단계');
assert.equal(threats.boss.state, 'flee', '거인은 도망간다');

// 대공: 예고 후 예측 사격, 맞으면 체력 감소
journey.phase = 'travel';
journey.hp = 80;
const site = threats.forceAA('cannon', 60, 10);
f.p.set(site.pos.x + 95, site.pos.y + 52, site.pos.z);
f.v.set(-47, 7, 4);
f.grounded = false;
t = 0;
while (threats.debug.aaFires === 0 && t < 20) {
  f.p.addScaledVector(f.v, dt);
  f.v.y -= 25 * dt;
  threats.update(dt);
  t += dt;
}
assert.ok(threats.debug.aaTelegraphs >= 1, '발사 전 예고');
assert.ok(threats.debug.aaFires >= 1, '예측 지점 사격');
for (let i = 0; i < 60 * 4; i++) {
  f.p.addScaledVector(f.v, dt);
  f.v.y -= 25 * dt;
  threats.update(dt);
}
assert.ok(threats.debug.aaExplosions >= 1, '포탄이 예측 지점에서 폭발');
assert.ok(threats.debug.aaHits + threats.debug.aaNearMisses >= 1, '예측 사격이 플레이어 근처에 도달');
console.log(
  'Verified AA placement/telegraph/predictive fire and giant boss eat/plain-attack immunity/impulse damage/bounce/defeat',
  JSON.stringify(threats.debug),
);
