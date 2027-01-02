import assert from 'node:assert/strict';
import { span, regionAt, terrain, reserved, floorAt, wallAt } from '../skybound/regions.js';
import { height as ungraded } from '../skybound/landform.js';
const origin = regionAt(0, 0);
const snapshot = JSON.stringify([origin.town, origin.river]);
const counts = {},
  sizes = [],
  plans = new Set();
let rivers = 0,
  falls = 0,
  towns = 0,
  wet = 0,
  samples = 0,
  coast = 0,
  waterOnly = 0;
for (let i = -6; i <= 6; i++)
  for (let j = -6; j <= 6; j++) {
    const x = i * span,
      z = j * span;
    const { town, river } = regionAt(x, z);
    for (let d = -span / 2; d <= span / 2; d += 24) {
      assert.equal(terrain(x - span / 2, z + d), ungraded(x - span / 2, z + d));
      assert.equal(terrain(x + d, z - span / 2), ungraded(x + d, z - span / 2));
    }
    if (river) {
      rivers++;
      if (!town) waterOnly++;
      if (river.points.at(-1).y === 0) coast++;
      falls += river.falls.length;
      let previous = Infinity;
      for (const p of river.points) {
        assert.ok(p.y <= previous + 0.00001);
        assert.ok(terrain(p.x, p.z) <= p.y);
        assert.ok(Math.abs(floorAt(p.x, p.z) - (p.y + 0.07)) < 0.001);
        assert.ok(reserved(p.x, p.z, 1));
        previous = p.y;
        samples++;
      }
    }
    if (!town) continue;
    towns++;
    if (river) wet++;
    const { buildings, style } = town;
    counts[style] = (counts[style] || 0) + 1;
    sizes.push(buildings.length);
    const signature = JSON.stringify(
      buildings.map((b) => [Math.round(b.x - buildings[0].x), Math.round(b.z - buildings[0].z)]),
    );
    assert.ok(!plans.has(signature));
    plans.add(signature);
    for (const [k, b] of buildings.entries()) {
      assert.ok(b.y > 0 && Math.abs(terrain(b.x, b.z) - b.y) < 0.001);
      assert.ok(reserved(b.x, b.z, 1) && wallAt(b.x, b.z, b.y) && floorAt(b.x, b.z) >= b.y + b.h);
      for (const a of buildings.slice(0, k))
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(b.w, b.d) + Math.hypot(a.w, a.d)) / 2);
      for (const p of river?.points || [])
        assert.ok(Math.hypot(p.x - b.x, p.z - b.z) > p.width / 2 + Math.hypot(b.w, b.d) / 2);
    }
  }
assert.deepEqual(Object.keys(counts).sort(), ['fork', 'hamlet', 'plaza', 'ribbon']);
assert.ok(Math.min(...sizes) < 8 && Math.max(...sizes) > 24);
assert.ok(waterOnly > 0 && wet < towns && coast > 0 && coast < rivers && falls > 0);
const reloaded = regionAt(0, 0);
assert.notEqual(origin, reloaded);
assert.equal(JSON.stringify([reloaded.town, reloaded.river]), snapshot);
console.log({
  regions: 169,
  towns,
  counts,
  smallest: Math.min(...sizes),
  largest: Math.max(...sizes),
  rivers,
  falls,
  coast,
  wet,
  samples,
});
