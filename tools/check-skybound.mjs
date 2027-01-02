import { buildings, channel, crossings, surfaceAt, blocked } from '../skybound/valley.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Flight, tick } from '../skybound/flight.js';
import { height } from '../skybound/world.js';
import { createBody } from '../skybound/body.js';
import { Scene } from 'three';

const { motion } = runInNewContext(
  (await readFile(new URL('../shared/gamekit.js', import.meta.url), 'utf8')) + '\nGameKit',
  { TextEncoder, TextDecoder },
);
const ground = (x, z) => Math.max(0, height(x, z));
function launch(seconds) {
  const f = new Flight(ground, motion);
  f.charging = true;
  for (let i = 0; i < seconds / tick; i++) f.step();
  f.jump();
  return f;
}
const flight = launch(1);
assert.ok(flight.v.length() > launch(0.15).v.length() * 3);
const initial = flight.v.clone();
flight.startKick();
flight.look(0, 130);
flight.releaseKick();
assert.ok(flight.v.y > initial.y + 35);
assert.ok(flight.v.z < initial.z);
const body = createBody(new Scene());
const loop = new Flight(() => 0, motion);
loop.grounded = false;
loop.p.y = 200;
loop.v.z = -90;
loop.look(0, -345);
loop.shoot(loop.p);
const anchor = loop.anchor.clone();
let caught = false;
for (let i = 0; i < 240; i++) {
  loop.step();
  assert.deepEqual(loop.anchor, anchor);
  if (loop.taut) {
    caught = true;
    assert.ok(
      loop.p
        .clone()
        .setY(loop.p.y + 1.1)
        .distanceTo(anchor) <=
        loop.length + 0.001,
    );
  }
}
assert.ok(caught);
const velocity = loop.v.clone();
loop.release();
assert.deepEqual(loop.v, velocity);
assert.equal(loop.anchor, null);
let landed = false;
for (let i = 0; i < 2400; i++) {
  flight.step();
  body.step({ ...flight, dt: tick });
  assert.ok(flight.p.y >= ground(flight.p.x, flight.p.z));
  assert.ok(Number.isFinite(body.hand.length()));
  if (flight.grounded) landed = true;
}
assert.ok(landed);
const test = new Flight(ground, motion);
const start = height(0, 0);
for (let i = 0; i < 300; i++) {
  test.p.set(i * 89, 1200, -i * 91);
  test.v.set(330, -570, -320);
  test.grounded = false;
  for (let j = 0; j < 280; j++) {
    test.step();
    assert.ok(test.p.y >= ground(test.p.x, test.p.z));
  }
}
assert.equal(height(0, 0), start);
console.log('Verified charge, drag kick, rope, momentum, landing and fast terrain crossings');

const runner = new Flight(ground, motion);
runner.keys.add('KeyW');
for (let i = 0; i < 240; i++) runner.step();
assert.ok(runner.v.length() > 10 && runner.p.z < -9);
const vertical = new Flight(ground, motion);
vertical.look(0, -900);
vertical.charging = true;
for (let i = 0; i < 120; i++) vertical.step();
vertical.jump();
assert.ok(vertical.v.y > 86 && vertical.v.y < 87 && Math.abs(vertical.v.z) <= 0.001);
for (const steps of [0, 26, 53, 106]) {
  const f = new Flight(() => 0, motion);
  f.charging = true;
  for (let i = 0; i < steps; i++) f.step();
  f.jump();
  let peak = 0;
  for (let i = 0; i < 1000 && !f.grounded; i++) {
    f.step();
    peak = Math.max(peak, f.p.y);
  }
  assert.ok(f.grounded);
  assert.ok(Math.abs(-f.p.z - 2 * peak) < 0.45);
  if (steps === 106) assert.ok(Math.abs(peak - 150) < 0.01);
  console.log(steps, 'ticks charged, range', -f.p.z, 'peak', peak);
}

// At 90 m/s the old cable went slack for 84 ticks on a 45-degree cast.
for (const angle of [0, 20, 45, 65, 85]) {
  const f = new Flight(() => 0, motion);
  f.p.y = 500;
  f.grounded = false;
  f.v.z = -90;
  f.pitch = (angle * Math.PI) / 180;
  f.look(0, 0);
  f.shoot(f.p);
  for (let i = 1; i <= 240; i++) {
    const prev = f.v.clone();
    f.step();
    if (i < 15) {
      assert.equal(f.taut, false);
      continue;
    }
    assert.equal(f.taut, true);
    const inward = f.anchor
      .clone()
      .sub(f.p)
      .setY(f.anchor.y - f.p.y - 1.1);
    assert.ok(Math.abs(inward.length() - f.length) < 1e-5);
    assert.ok(f.length <= f.rest * 1.015001);
    if (i === 15) assert.ok(f.v.clone().sub(prev).dot(inward.normalize()) > 5);
    assert.ok(f.v.length() < 125);
  }
}
console.log('Taut for 226 consecutive ticks per cast at five angles; initial pull and strain verified');

// The launch overlook and market are deliberately one unassisted full jump apart.
const terrain = (x, z) => surfaceAt(x, z, ground(x, z));
const route = new Flight(terrain, motion, blocked);
route.charging = true;
for (let i = 0; i < 120; i++) route.step();
const origin = route.p.clone();
route.jump();
let high = 0;
for (let i = 0; i < 1400 && !route.grounded; i++) {
  route.step();
  high = Math.max(high, route.p.y - origin.y);
}
assert.ok(Math.abs(high - 150) < 0.01 && route.grounded && Math.abs(route.p.z + 383) < 14);
console.log('Overlook to market', route.p.toArray(), 'peak rise', high);
for (let s = 0; s <= 880; s++) {
  const c = channel(s);
  assert.ok(height(c.x, -s) < c.y);
}
for (const { x, s, half } of crossings) {
  for (let t = -half - 2; t < half + 2; t += 0.25) {
    assert.ok(Math.abs(terrain(x + t, -s) - terrain(x + t + 0.25, -s)) < 0.15);
    assert.ok(!blocked(x + t, -s, terrain(x + t, -s) - 2));
  }
}
const house = buildings.find((b) => b.kind === 'house');
const walker = new Flight(terrain, motion, blocked);
walker.p.set(house.x + house.sin * (house.d / 2 + 3), 0, house.z + house.cos * (house.d / 2 + 3));
walker.p.y = terrain(walker.p.x, walker.p.z);
walker.yaw = -house.yaw;
walker.look(0, 0);
walker.keys.add('KeyW');
for (let i = 0; i < 120; i++) walker.step();
assert.ok(walker.p.y < house.y + 1);
assert.ok(terrain(house.x, house.z) > house.y + house.h);
console.log('Verified river, bridges and wall approach');
