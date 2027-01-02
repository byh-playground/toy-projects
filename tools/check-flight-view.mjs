import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { PerspectiveCamera } from 'three';
import { Flight } from '../skybound/flight.js';
import { Journey } from '../skybound/journey.js';
import { origin, nextLeg } from '../skybound/route.js';
import { floorAt } from '../skybound/regions.js';
import { Flyover } from '../skybound/flyover.js';

const { motion } = runInNewContext((await readFile('shared/gamekit.js', 'utf8')) + '\nGameKit', {
  TextEncoder,
  TextDecoder,
});
function air(keys, ticks, yaw = 0) {
  const f = new Flight(() => 0, motion);
  const j = new Journey(f, { fixedFirstCargo: 'pan', rng: () => 0.99 });
  f.yaw = yaw;
  f.look(0, 0);
  j.beginCharge();
  for (let i = 0; i < 110; i++) j.step();
  j.jump();
  for (let key of keys) f.keys.add('Key' + key);
  for (let i = 0; i < ticks; i++) j.step();
  assert.equal(j.hp, 30);
  return f;
}
const baseline = air('', 120);
for (const key of ['A', 'D', 'W', 'S', 'WD']) {
  const input = air(key, 120);
  const delta = input.v.clone().sub(baseline.v);
  assert.ok(delta.length() > 20 && delta.length() <= 22);
  assert.equal(delta.y, 0);
  if (key === 'A') assert.ok(delta.x < 0);
  if (key === 'D') assert.ok(delta.x > 0);
  if (key === 'W') assert.ok(delta.z < 0);
  if (key === 'S') assert.ok(delta.z > 0);
}
const quarter = air('D', 30);
console.log('Right steering at 0.25s, 1s (m)', quarter.p.x, air('D', 120).p.x);
assert.ok(quarter.p.x > 2);
quarter.keys.clear();
for (let i = 0; i < 120; i++) quarter.step();
assert.ok(Math.abs(quarter.v.x) < 0.5);
assert.ok(air('D', 120, Math.PI / 2).v.z > 20);
const camera = new PerspectiveCamera(72, 16 / 9, 0.09, 14000);
let home = origin;
const visited = new Set();
for (let i = 0; i < 80; i++) {
  const leg = nextLeg(home, visited);
  camera.position.set(home.x, home.y + 4, home.z + 5);
  camera.lookAt(home.x, home.y + 1, home.z);
  const initial = camera.clone();
  const tour = new Flyover(camera, leg, floorAt);
  for (let k = 0; k < 120; k++) {
    tour.advance(camera, tour.travel / 120);
    const p = camera.position;
    if (k > 24) assert.ok(p.y > floorAt(p.x, p.z));
  }
  assert.ok(camera.position.distanceTo(tour.end) < 0.001);
  assert.ok(
    camera.getWorldDirection(camera.position.clone()).dot(tour.target.clone().sub(tour.end).normalize()) >
      0.9999,
  );
  assert.ok(tour.advance(camera, 0.8));
  assert.ok(camera.position.distanceTo(tour.end) < 0.001);
  assert.ok(!tour.advance(camera, tour.duration - tour.travel - 0.79));
  assert.ok(camera.position.distanceTo(initial.position) < 0.001);
  assert.ok(camera.quaternion.angleTo(initial.quaternion) < 0.00001);
  assert.equal(camera.fov, initial.fov);
  home = leg.to;
  visited.add(home.id);
}
console.log('80 destination views, clearance and return verified');
