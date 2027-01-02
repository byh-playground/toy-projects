import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Flight } from '../skybound/flight.js';
import { Journey } from '../skybound/journey.js';
import { solidAtPoint, waterAt, wallAt, regionAt } from '../skybound/regions.js';
import { channel, crossings } from '../skybound/valley.js';
const { motion } = runInNewContext((await readFile('shared/gamekit.js', 'utf8')) + '\nGameKit', {
  TextEncoder,
  TextDecoder,
});
function drop(x, z, y) {
  const f = new Flight(solidAtPoint, motion, wallAt, waterAt);
  const trip = new Journey(f, { fixedFirstCargo: 'pan', rng: () => 0.99 });
  f.p.set(x, y, z);
  f.grounded = false;
  f.v.y = -180;
  trip.step();
  return trip;
}
function wet(x, z) {
  const y = waterAt(x, z);
  assert.ok(solidAtPoint(x, z) < y);
  const trip = drop(x, z, y + 0.1);
  assert.ok(trip.failed && trip.f.entry && !trip.f.grounded);
  assert.equal(trip.hp, 0);
  assert.equal(trip.visited.size, 0);
  assert.ok(!drop(x, z, y + 2).failed);
  for (let i = 0; i < 180; i++) trip.step();
  assert.ok(!trip.failed && !trip.f.entry && trip.hp === trip.leg.budget);
}
wet(0, -1360);
for (const s of [120, 147, 357, 625, 741, 822]) wet(channel(s).x, -s);
const r = regionAt(1536, 0).river;
for (const i of [0, ...r.falls, Math.floor(r.points.length / 2)]) {
  const p = r.points[i];
  wet(p.x, p.z);
}
for (const { x, s } of crossings) {
  const trip = drop(x, -s, solidAtPoint(x, -s) + 0.5);
  assert.ok(trip.f.grounded && !trip.failed && !trip.f.entry);
}
console.log('Verified lake, rivers, falls, clear overflight, dry bridge decks and automatic retry');
