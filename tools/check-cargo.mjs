import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Flight } from '../skybound/flight.js';
import { Journey, raidChance, raidComposition } from '../skybound/journey.js';
import { CARGO, cargoById, pickCargo, massAt, scaleAt, carryOf } from '../skybound/cargo.js';

const { motion } = runInNewContext((await readFile('shared/gamekit.js', 'utf8')) + '\nGameKit', {
  TextEncoder,
  TextDecoder,
});

// 짐 16종, PRD 3.3 질량·모션 표 대조
assert.equal(CARGO.length, 16);
assert.equal(new Set(CARGO.map((c) => c.id)).size, 16);
const expect = {
  pan: [1, 'swing'], bat: [1, 'swing'], tuna: [1.5, 'swing'], watermelon: [1.5, 'throw'],
  pumpkin: [1.5, 'throw'], eggs: [0.6, 'throw'], chicken: [0.6, 'throw'], ice: [1.5, 'throw'],
  gold: [1.5, 'swing'], bell: [2, 'slam'], fireworks: [1, 'throw'], balloons: [0.25, 'swing'],
  baguette: [0.5, 'swing'], bowling: [2, 'roll'], guitar: [1, 'swing'], broom: [0.5, 'swing'],
};
for (const cargo of CARGO) {
  assert.deepEqual([cargo.mass, cargo.motion], expect[cargo.id], cargo.id);
  assert.ok(cargo.raid > 0 && cargo.raid <= 0.9, cargo.id + ' raid');
  assert.ok(cargo.damage > 0 && cargo.knock > 0 && cargo.cooldown > 0, cargo.id + ' combat');
}
// 왼손 들기 / 줄 매달기 구분 (오른손은 로프 전용)
for (const id of ['bell', 'bowling', 'watermelon', 'pumpkin', 'gold', 'ice', 'fireworks'])
  assert.equal(carryOf(cargoById(id)), 'sling', id);
for (const id of ['pan', 'bat', 'baguette', 'broom', 'guitar', 'tuna', 'eggs', 'chicken', 'balloons'])
  assert.equal(carryOf(cargoById(id)), 'hand', id);
// 범위·넉백 차이 (PRD 표의 상대 관계)
assert.ok(cargoById('broom').range > cargoById('bat').range);
assert.ok(cargoById('bat').range > cargoById('pan').range);
assert.ok(cargoById('bell').knock > cargoById('gold').knock);
assert.ok(cargoById('baguette').cooldown < cargoById('pan').cooldown);
assert.ok(cargoById('balloons').damage < cargoById('baguette').damage);
assert.equal(cargoById('eggs').landingMul, 2);
assert.ok(cargoById('balloons').buoyancy > 0);
// 랜덤 배정: 고정 가능, 직전 짐 회피
assert.equal(pickCargo(Math.random, null, 'pan').id, 'pan');
for (let i = 0; i < 200; i++) assert.notEqual(pickCargo(Math.random, 'pan').id, 'pan');
// 얼음 녹음: 질량·크기 감소
const ice = cargoById('ice');
assert.equal(massAt(ice, 0), 1.5);
assert.ok(Math.abs(massAt(ice, 100) - 0.6) < 1e-9);
assert.ok(scaleAt(ice, 100) < scaleAt(ice, 0));
// 습격 확률·구성 근사
assert.ok(raidChance(cargoById('gold'), 400) > raidChance(cargoById('broom'), 400));
assert.ok(raidChance(cargoById('gold'), 4000) <= 0.9);
assert.deepEqual(raidComposition(0), ['grunt', 'grunt']);
assert.ok(raidComposition(3).includes('brute') && raidComposition(3).includes('thrower'));
assert.ok(raidComposition(20).length <= 6);

const make = (rng) => new Journey(new Flight(() => 0, motion), { fixedFirstCargo: 'pan', rng });
const run = (j, n) => { for (let i = 0; i < n; i++) j.step(); };
const arrive = (j) => {
  j.f.p.set(j.leg.to.x, 0, j.leg.to.z);
  j.f.v.set(0, 0, 0);
  j.f.grounded = true;
  j.step();
};

// 습격: 도착 즉시 리필 금지, 남은 체력으로 전투
{
  const j = make(() => 0);
  j.hp = 23;
  arrive(j);
  assert.equal(j.phase, 'combat');
  assert.equal(j.hp, 23);
  assert.ok(j.raid.kinds.length >= 2);
  // 이기면 우체국 배달 연출 후 완료 +1, 그때 리필 (연출 종료=finishDelivery)
  j.winRaid();
  assert.equal(j.phase, 'deliver');
  assert.equal(j.hp, 23);
  j.finishDelivery();
  assert.equal(j.score, 1);
  assert.equal(j.phase, 'travel');
  assert.equal(j.hp, j.leg.budget);
}
// 패배: 처음부터, 점수 리셋
{
  const j = make(() => 0);
  j.score = 4;
  j.hp = 10; // 거인 보스 문턱(15) 아래라 습격이 걸린다
  arrive(j);
  assert.equal(j.phase, 'combat');
  j.hurt(999);
  assert.ok(j.failed && j.defeatPending);
  run(j, 300);
  assert.equal(j.score, 0);
  assert.equal(j.leg.from.id, 'origin');
  assert.equal(j.hp, j.leg.budget);
  assert.equal(j.cargo.id, 'pan');
}
// 습격 없음: 우체국 배달 연출 뒤 완료
{
  const j = make(() => 0.99);
  j.hp = 17;
  arrive(j);
  assert.equal(j.phase, 'deliver');
  assert.equal(j.hp, 17);
  j.finishDelivery();
  assert.equal(j.score, 1);
  assert.equal(j.hp, j.leg.budget);
}
// 달걀 착지피해 2배
{
  const fall = (id) => {
    const j = make(() => 0.99);
    j.cargo = cargoById(id);
    j.applyCargo();
    j.f.p.set(0, 1.2, 0);
    j.f.v.set(0, -120, 0);
    j.f.grounded = false;
    run(j, 6);
    return j.hp;
  };
  const panHp = fall('pan');
  const eggHp = fall('eggs');
  assert.ok(eggHp < panHp, `egg ${eggHp} < pan ${panHp}`);
  assert.ok(Math.abs((50 - eggHp) - 2 * (50 - panHp)) <= 1);
}
// 질량 체감: 무거운 짐은 점프 충격이 작고 가벼운 짐은 크다
{
  const jumpSpeed = (id) => {
    const j = make(() => 0.99);
    j.cargo = cargoById(id);
    j.applyCargo();
    j.f.charging = true;
    j.f.charge = 1;
    j.f.grounded = true;
    j.jump();
    return j.f.v.length();
  };
  assert.ok(jumpSpeed('bell') < jumpSpeed('pan'));
  assert.ok(jumpSpeed('pan') < jumpSpeed('baguette'));
}
// 풍선 부력: 공중에서 낙하가 느려진다
{
  const fallSpeed = (id) => {
    const j = make(() => 0.99);
    j.cargo = cargoById(id);
    j.applyCargo();
    j.f.p.set(0, 200, 0);
    j.f.v.set(0, 0, 0);
    j.f.grounded = false;
    run(j, 120);
    return j.f.v.y;
  };
  assert.ok(fallSpeed('balloons') > fallSpeed('pan') + 5);
}
// 닭 퍼덕임: 비행 중 위쪽 충격 + 이벤트
{
  const j = make(() => 0.5);
  j.cargo = cargoById('chicken');
  j.applyCargo();
  let flapped = false;
  j.onEvent = (kind) => { if (kind === 'chickenFlap') flapped = true; };
  j.f.p.set(0, 200, 0);
  j.f.v.set(0, -10, 0);
  j.f.grounded = false;
  j.chickenTimer = 0;
  const before = j.f.v.y;
  j.step();
  assert.ok(flapped);
  assert.ok(j.f.v.y > before + 5);
}
console.log('Verified 16 cargo definitions, carry modes, raid/deliver/defeat flow, egg/balloon/chicken/mass physics');

// Blender GLB 모델 16종 + 달걀: 헤더·노드·용량 검사
{
  let total = 0;
  for (const id of [...CARGO.map((c) => c.id), 'egg']) {
    const path = 'skybound/models/' + id + '.glb';
    const buf = await readFile(path);
    total += buf.length;
    assert.equal(buf.toString('ascii', 0, 4), 'glTF', id + ' glb magic');
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    assert.ok(gltf.meshes.length >= (id === 'egg' ? 1 : 2), id + ' meshes');
    assert.ok(gltf.materials.length >= 1, id + ' materials');
    assert.ok(buf.length < 400_000, id + ' size ' + buf.length);
    if (id === 'chicken') {
      const names = gltf.nodes.map((n) => n.name);
      assert.ok(names.includes('wingL') && names.includes('wingR'), 'chicken wings');
    }
  }
  assert.ok(total < 3_000_000, 'glb total ' + total);
  console.log('Verified 17 cargo GLB models, total', total, 'bytes');
}
