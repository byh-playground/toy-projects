import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Vector3 } from 'three';
import { Flight, tick } from '../skybound/flight.js';
import { Journey, jumpCost, damage } from '../skybound/journey.js';
import { origin, nextLeg, budgetFor } from '../skybound/route.js';
import { solidAtPoint as floorAt, wallAt, waterAt } from '../skybound/regions.js';

const { motion } = runInNewContext((await readFile('shared/gamekit.js', 'utf8')) + '\nGameKit', {
  TextEncoder,
  TextDecoder,
});
// 결정적 검사: 첫 짐 프라이팬 고정, 습격 확률 롤은 항상 빗나감, 배달 후에도 프라이팬 유지.
const deterministic = (flight) => {
  const j = new Journey(flight, { fixedFirstCargo: 'pan', rng: () => 0.99 });
  const assign = j.assignCargo.bind(j);
  j.assignCargo = () => assign('pan');
  return j;
};
const flat = () => deterministic(new Flight(() => 0, motion));
function run(j, n) {
  for (let i = 0; i < n; i++) {
    j.step();
    // 배달 연출(delivery.js) 종료를 흉내 낸다: 중앙에서 건네고 다음 짐 수령
    if (j.phase === 'deliver') j.finishDelivery();
  }
}
assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(jumpCost), [3, 5, 9, 14, 20]);
assert.deepEqual([383, 450, 451, 1200, 2100].map(budgetFor), [50, 50, 55, 100, 160]);
assert.deepEqual([damage(86.6, 0), damage(108, 0), damage(300, 0), damage(0, 100)], [0, 11, 45, 39]);
const walk = flat();
run(walk, 300);
assert.equal(walk.hp, 50);
walk.f.keys.add('KeyW');
run(walk, 600);
assert.ok(Math.abs(walk.hp - (50 + walk.f.p.z / 5)) < 0.01);
walk.f.keys.clear();
run(walk, 120);
const parked = walk.hp;
run(walk, 240);
assert.ok(Math.abs(parked - walk.hp) < 0.001);
walk.f.v.x = 60;
run(walk, 100);
assert.ok(Math.abs(parked - walk.hp) < 0.001);
const j = flat();
j.beginCharge();
run(j, 120);
assert.equal(j.preview, 20);
assert.ok(j.jump());
assert.equal(j.hp, 30);
j.startKick();
j.releaseKick();
assert.equal(j.hp, 20);
j.shoot(j.f.p, new Vector3(0, 1, 0));
assert.equal(j.hp, 15);
run(j, 40);
j.f.release();
assert.equal(j.hp, 15);
j.retry();
assert.equal(j.hp, 50);
j.hp = 9;
j.beginCharge();
run(j, 120);
assert.equal(j.f.charge, 0.5);
j.jump();
assert.equal(j.hp, 0);
j.startKick();
j.shoot(j.f.p, j.f.view);
assert.ok(!j.f.anchor && !j.f.aim);
run(j, 50);
assert.ok(!j.failed && j.f.p.z < 0);
for (let i = 0; i < 600 && !j.failed; i++) j.step();
assert.ok(j.failed);
run(j, 200);
assert.ok(!j.failed && j.hp === 50 && j.f.p.length() === 0);
const last = flat();
last.f.p.set(0, 100, -383);
last.f.grounded = false;
last.hp = 0;
run(last, 40);
assert.equal(last.visited.size, 0);
run(last, 620); // 착지 + 우체국 배달 연출 뒤 배달 완료
assert.equal(last.visited.size, 1);
assert.equal(last.leg.to.id, 'port');
const real = deterministic(new Flight(floorAt, motion, wallAt, waterAt));
real.beginCharge();
run(real, 120);
real.jump();
for (let i = 0; i < 1300 && !real.f.grounded; i++) real.step();
run(real, 260);
assert.equal(real.leg.from.id, 'mill');
assert.equal(real.hp, real.leg.budget);
const current = real.leg;
real.retry();
assert.equal(real.leg, current);
assert.equal(real.visited.size, 1);
assert.ok(real.f.p.distanceTo(new Vector3(0, current.from.y, -383)) < 0.01);
const seen = new Set();
let from = origin;
const history = [];
for (let i = 0; i < 80; i++) {
  const leg = nextLeg(from, seen);
  assert.ok(!seen.has(leg.to.id));
  assert.equal(leg.budget, budgetFor(leg.distance));
  assert.ok(leg.to.contains(leg.to));
  assert.ok(!wallAt(leg.to.x, leg.to.z, leg.to.y));
  history.push(leg);
  seen.add(leg.to.id);
  from = leg.to;
}
for (const [i, leg] of history.entries()) {
  for (const later of history.slice(i + 1)) {
    assert.ok(leg.distance <= Math.hypot(later.to.x - leg.from.x, later.to.z - leg.from.z) + 1e-5);
  }
}
console.log(
  'Verified 80 distinct legs, costs, inertial travel, impact damage, landing, failure and restart',
  history.slice(0, 6).map((l) => [l.to.name, Math.round(l.distance), l.budget]),
);

// Face the target from the actual touchdown point, even for an off-centre landing.
const auto = deterministic(new Flight(floorAt, motion, wallAt, waterAt));
for (let i = 0; i < 2; i++) {
  auto.beginCharge();
  run(auto, 120);
  auto.jump();
  for (let n = 0; n < 1500 && !auto.f.grounded; n++) auto.step();
  run(auto, 260);
  assert.equal(auto.visited.size, i + 1);
  const { p, forward } = auto.f,
    goal = auto.leg.to;
  assert.ok(forward.dot(new Vector3(goal.x - p.x, 0, goal.z - p.z).normalize()) > 0.999999);
}
console.log('Two successive full jumps without mouse or retry passed');
