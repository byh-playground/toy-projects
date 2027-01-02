import * as T from 'three';
import { terrain as height } from './regions.js';
import { Districts } from './districts.js';
import { scenery } from './flora.js';
import { createWater } from './atmosphere.js';
export { height };
const fade = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const [deep, shallow, foam] = ['#096da2', '#33ccbf', '#dafff6'].map((s) => new T.Color(s));
// A ring's boundary is always on the parent lattice. Odd edge samples lie
// exactly on the coarse segment, so a high-speed crossing never opens a crack.
class Ring {
  constructor(scene, step, land, water, N = 144) {
    this.horizon = N === 144 ? 32 : 64;
    this.N = N;
    const stride = N + 1;
    this.step = step;
    this.heights = new Float32Array(stride * stride);
    this.previous = new Float32Array(stride * stride);
    this.x = this.z = Infinity;
    this.ground = new T.BufferGeometry();
    this.lake = new T.BufferGeometry();
    for (const g of [this.ground, this.lake]) {
      for (const name of ['position', 'color'])
        g.setAttribute(name, new T.BufferAttribute(new Float32Array(stride * stride * 3), 3));
      g.setIndex(new T.BufferAttribute(new Uint16Array(N * N * 6), 1));
    }
    this.ground.setAttribute('district', new T.BufferAttribute(new Float32Array(stride * stride * 3), 3));
    this.prevPaint = new Float32Array(stride * stride * 3);
    this.land = new T.Mesh(this.ground, land);
    this.land.layers.enable(2);
    this.water = new T.Mesh(this.lake, water);
    scene.add(this.land, this.water);
  }

  update(player, inner) {
    const N = this.N,
      stride = N + 1;
    const s = this.step,
      snap = (N === 144 ? 16 : 8) * s;
    const x = Math.round(player.x / snap) * snap,
      z = Math.round(player.z / snap) * snap;
    if (x !== this.x || z !== this.z) {
      const shiftX = (x - this.x) / s,
        shiftZ = (z - this.z) / s;
      this.x = x;
      this.z = z;
      this.land.position.set(x, 0, z);
      this.water.position.set(x, 0, z);
      this.sample(shiftX, shiftZ);
    }
    const left = inner ? N / 4 + (inner.x - x) / s : -N;
    const top = inner ? N / 4 + (inner.z - z) / s : -N;
    if (left === this.left && top === this.top) return;
    this.left = left;
    this.top = top;
    const indices = this.ground.index.array;
    let count = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        if (i >= left && i < left + N / 2 && j >= top && j < top + N / 2) continue;
        const k = j * stride + i;
        indices[count++] = k;
        indices[count++] = k + stride;
        indices[count++] = k + 1;
        indices[count++] = k + 1;
        indices[count++] = k + stride;
        indices[count++] = k + stride + 1;
      }
    this.lake.index.array.set(indices);
    for (const g of [this.ground, this.lake]) {
      g.index.needsUpdate = true;
      g.setDrawRange(0, count);
    }
  }

  sample(sx, sz) {
    const N = this.N,
      stride = N + 1;
    // Reuse the common rectangle and evaluate only newly exposed strips.
    const paint = this.ground.attributes.district.array;
    this.prevPaint.set(paint);
    paint.fill(0);
    const old = this.heights;
    this.heights = this.previous;
    this.previous = old;
    const s = this.step,
      p = this.ground.attributes.position;
    const col = new T.Color();
    let low = Infinity;
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const k = j * stride + i,
          x = (i - N / 2) * s,
          z = (j - N / 2) * s;
        const u = i + sx,
          v = j + sz;
        let h;
        if (u >= 0 && u <= N && v >= 0 && v <= N && s !== this.horizon) {
          const oldIndex = v * stride + u;
          h = old[oldIndex];
          for (let c = 0; c < 3; c++) paint[3 * k + c] = this.prevPaint[3 * oldIndex + c];
        } else {
          // The 32 m ring blends continuously back to the untouched skyline.
          const weight =
            s < this.horizon
              ? 1
              : s === this.horizon
                ? 1 - fade(1480, 2016, Math.max(Math.abs(x), Math.abs(z)))
                : 0;
          h = height(x + this.x, z + this.z, paint, 3 * k, weight);
        }
        this.heights[k] = h;
        low = Math.min(low, h);
        p.setXYZ(k, x, h, z);
        this.lake.attributes.position.setXYZ(k, x, 0, z);
      }
    this.water.visible = low < 0;
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const k = j * stride + i;
        const h = p.getY(k);
        const dx =
          (p.getY(i === N ? k : k + 1) - p.getY(i === 0 ? k : k - 1)) / (i === 0 || i === N ? s : 2 * s);
        const dz =
          (p.getY(j === N ? k : k + stride) - p.getY(j === 0 ? k : k - stride)) /
          (j === 0 || j === N ? s : 2 * s);
        // Sample the skyline towards the sun to darken occluded slopes.
        let horizon = 0;
        for (let d = 2; d <= 32 && d <= i && d <= 2 * j; d *= 2) {
          const y = p.getY(k - d - (d / 2) * stride);
          horizon = Math.max(horizon, (y - h) / (s * d * 1.118));
        }
        this.ground.attributes.color.setXYZ(k, dx, dz, 1 - 0.84 * fade(0.38, 0.83, horizon));
        col
          .copy(deep)
          .lerp(shallow, fade(-110, 4, h))
          .lerp(foam, fade(-6, 5, h));
        this.lake.attributes.color.setXYZ(k, col.r, col.g, col.b);
      }
    for (const g of [this.ground, this.lake]) {
      for (const a of Object.values(g.attributes)) {
        for (let i = 1; i < N; i += 2) {
          for (const k of [i, N * stride + i, i * stride, i * stride + N]) {
            const d = k < stride || k >= N * stride ? 1 : stride;
            for (let c = 3 * k; c < 3 * k + 3; c++)
              a.array[c] = (a.array[c - 3 * d] + a.array[c + 3 * d]) * 0.5;
          }
        }
        a.needsUpdate = true;
      }
      g.computeBoundingSphere();
    }
  }
}

// Keep the departure clipmap intact. A second fixed aerial view is built
// one level at a time, while the player is still approaching a distant leg.
export function createWorld(scene, land) {
  const water = createWater();
  const make = (survey) => {
    const group = new T.Group();
    scene.add(group);
    const rings = Array.from(
      { length: 8 },
      (_, i) => new Ring(group, 2 ** (i + (survey ? 1 : 0)), land, water, survey ? 72 : 144),
    );
    return { group, rings, trees: scenery(group, rings, height, survey), districts: new Districts(group) };
  };
  const home = make(false),
    away = make(true);
  away.group.visible = false;
  let destination = null,
    level = 0,
    focus;
  return (player, dt, tour, planned) => {
    water.userData.time.value += dt;
    const leg = tour?.leg ?? planned;
    if (leg && leg.distance > 560) {
      if (destination !== leg.to.id) {
        destination = leg.to.id;
        focus = new T.Vector3(leg.to.x, leg.to.y + 130, leg.to.z);
        level = 0;
      }
      if (level < 8) {
        away.rings[level].update(focus, away.rings[level - 1]);
        level++;
      } else if (level === 8) {
        away.trees(focus, 0);
        level++;
      } else if (level === 9) {
        away.districts.update(focus, 0);
        level++;
      }
    }
    const remote = tour && tour.leg.distance > 560 && tour.progress > 0.49 && level === 10;
    home.group.visible = !remote;
    away.group.visible = !!remote;
    if (remote) {
      away.trees(focus, dt);
      away.districts.update(focus, dt);
    } else {
      for (let i = 0; i < home.rings.length; i++) home.rings[i].update(player, home.rings[i - 1]);
      home.trees(player, dt);
      home.districts.update(player, dt);
    }
  };
}
