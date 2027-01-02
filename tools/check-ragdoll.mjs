import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createBody } from '../skybound/body.js';
import { tick } from '../skybound/flight.js';

const body = createBody(new Scene());
const state = {
  dt: tick,
  p: new Vector3(),
  v: new Vector3(),
  forward: new Vector3(0, 0, -1),
  grounded: true,
  ground: () => 0,
  impact: 0,
  charge: 0,
};
function advance(n) {
  for (let i = 0; i < n; i++) {
    body.step(state);
    for (const j of body.joints) assert.ok(Number.isFinite(j.point.length()));
    assert.ok(body.scarf.points.every((p) => Number.isFinite(p.length())));
  }
}
advance(45);
state.p.y = 30;
state.grounded = false;
state.v.set(0, 15, -80);
advance(40);
for (const side of [1, -1]) {
  state.kick = new Vector3(side, -0.4, 0.15).normalize();
  for (let i = 0; i < 29; i++) {
    state.kickTime = 0.24 - i * tick;
    advance(1);
    if (i === 15) {
      assert.equal(body.strikeSide, side);
      const leg = body.legs[side === 1 ? 1 : 0];
      assert.ok(leg.tip.point.clone().sub(leg.base.point).dot(state.kick) > 0.72);
    }
  }
  state.kick = null;
  advance(10);
}
state.anchor = new Vector3(25, 84, -50);
state.taut = true;
advance(80);
state.anchor = null;
state.v.set(0, -60, -22);
for (let i = 0; i < 60; i++) {
  state.p.y -= 0.5;
  advance(1);
}
state.grounded = state.failed = true;
state.v.set(0, 0, 0);
advance(130);
for (const j of body.joints) assert.ok(j.point.y + body.hip.y >= j.radius - 0.01);
assert.ok(body.hip.y + body.chest.point.y < 0.52);
body.ready = state.failed = false;
advance(40);
assert.ok(body.hip.y + body.chest.point.y > 1.2);
console.log('Verified alternating extensions, rope, free collapse, cloth and reset');
