import { height as baseHeight } from './landform.js';
import { valleyWater, surfaceAt, blocked, cleared, solidAt, roofAt } from './valley.js';
import { watershed } from './watershed.js';
import { settlement } from './settlement.js';

export const span = 1536;
const bin = 32;
const clamp = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => t * t * (3 - 2 * t);
const fade = (a, b, x) => ease(clamp((x - a) / (b - a)));
function randomAt(x, z, salt) {
  let state = Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ salt;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function segment(a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return { a, b, dx, dz, inv: 1 / (dx * dx + dz * dz || 1) };
}
function closest(edges, x, z, out) {
  let best = Infinity;
  for (const e of edges) {
    const u = x - e.a.x,
      v = z - e.a.z,
      t = clamp((u * e.dx + v * e.dz) * e.inv);
    const d = (u - e.dx * t) ** 2 + (v - e.dz * t) ** 2;
    if (d >= best) continue;
    best = d;
    out.t = t;
    out.e = e;
  }
  return Math.sqrt(best);
}
// Sparse bins are populated only around actual features. The same queries
// feed terrain, vegetation clearance, collision and the ground material.
export class Region {
  bins = new Map();
  nearest = {};
  constructor(ix, iz) {
    this.x = ix * span;
    this.z = iz * span;
    this.river = watershed(this.x, this.z, baseHeight, randomAt(ix, iz, 407123));
    this.town = settlement(this.x, this.z, baseHeight, randomAt(ix, iz, 970137), this.river);
    const points = this.river?.points || [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      this.add('water', segment(a, b), a, b, Math.max(a.width, b.width) * 0.5 + 25);
    }
    if (!this.town) return;
    for (const b of this.town.buildings) this.add('lots', b, b, b, Math.hypot(b.w, b.d) / 2 + 6);
    for (const field of this.town.fields || [])
      this.add('fields', field, field, field, Math.max(field.w, field.d) / 2 + 3);
    for (const { pts, width } of this.town.roads) {
      let a;
      for (const [x, z] of pts) {
        const b = { x, z, width, y: baseHeight(x, z) };
        if (a) this.add('streets', segment(a, b), a, b, width / 2 + 6);
        a = b;
      }
    }
  }
  add(name, feature, a, b, r) {
    for (
      let i = Math.floor((Math.min(a.x, b.x) - r) / bin);
      i <= Math.floor((Math.max(a.x, b.x) + r) / bin);
      i++
    )
      for (
        let j = Math.floor((Math.min(a.z, b.z) - r) / bin);
        j <= Math.floor((Math.max(a.z, b.z) + r) / bin);
        j++
      ) {
        const key = i * 64 + j;
        let cell = this.bins.get(key);
        if (!cell) this.bins.set(key, (cell = {}));
        (cell[name] ??= []).push(feature);
      }
  }
  cell(x, z) {
    return this.bins.get(Math.floor(x / bin) * 64 + Math.floor(z / bin));
  }
  water(edges, x, z) {
    const distance = closest(edges, x, z, this.nearest);
    const {
      t,
      e: { a, b },
    } = this.nearest;
    this.level = a.y + (b.y - a.y) * t;
    this.rapid = Math.max(a.cascade || 0, b.cascade || 0);
    return distance - (a.width + (b.width - a.width) * t) * 0.5;
  }
  sample(x, z, base, paint, index) {
    const cell = this.cell(x, z);
    if (!cell) return base;
    let h = base;
    if (cell.water) {
      const bank = this.water(cell.water, x, z);
      if (bank < 24) {
        const bed = this.level - 4.8 - 12 * this.rapid;
        const shore = this.level + 2.1;
        const cut = bed + (shore - bed) * fade(-3, 3, bank);
        const strength = 1 - fade(3, 24, bank);
        h += strength * (cut - h);
      }
    }
    if (cell.streets) {
      const d = closest(cell.streets, x, z, this.nearest);
      const {
        t,
        e: { a, b },
      } = this.nearest;
      const edge = d - a.width * 0.5;
      const road = a.y + (b.y - a.y) * t;
      h += (road - h) * 0.86 * (1 - fade(-0.75, 4, edge));
      if (paint) paint[index] = 1 - fade(-0.7, 1, edge);
    }
    if (cell.lots)
      for (const b of cell.lots) {
        const dx = x - b.x,
          dz = z - b.z;
        const edge = Math.max(
          Math.abs(dx * b.cos - dz * b.sin) - b.w / 2,
          Math.abs(dx * b.sin + dz * b.cos) - b.d / 2,
        );
        if (edge < 5) {
          h += (b.y - h) * (1 - fade(0.7, 5, edge));
          if (paint) paint[index + 2] = Math.max(paint[index + 2], 1 - fade(0, 3, edge));
        }
      }
    if (paint && cell.fields)
      for (const f of cell.fields)
        if (Math.abs(x - f.x) < f.w / 2 && Math.abs(z - f.z) < f.d / 2) paint[index + 1] = 1;
    return h;
  }
}

const cache = new Map();
let last;
export function regionAt(x, z) {
  if (
    last &&
    x >= last.x - span / 2 &&
    x < last.x + span / 2 &&
    z >= last.z - span / 2 &&
    z < last.z + span / 2
  )
    return last;
  const ix = Math.floor(x / span + 0.5),
    iz = Math.floor(z / span + 0.5),
    key = ix + ',' + iz;
  last = cache.get(key);
  if (!last) {
    last = new Region(ix, iz);
    if (cache.size >= 48) cache.delete(cache.keys().next().value);
  } else cache.delete(key);
  cache.set(key, last);
  return last;
}
export function terrain(x, z, paint, index, weight = 1) {
  const base = baseHeight(x, z);
  if (!weight) return base;
  const h = regionAt(x, z).sample(x, z, base, paint, index);
  return base + (h - base) * weight;
}
export function waterAt(x, z) {
  const r = regionAt(x, z),
    edges = r.cell(x, z)?.water;
  if (edges && r.water(edges, x, z) < 2) return Math.max(0, r.level + 0.07);
  return valleyWater(x, z);
}
export function floorAt(x, z) {
  return Math.max(solidAtPoint(x, z), waterAt(x, z));
}
export function solidAtPoint(x, z) {
  const r = regionAt(x, z),
    cell = r.cell(x, z);
  const y = surfaceAt(x, z, r.sample(x, z, baseHeight(x, z)));

  return cell?.lots ? roofAt(cell.lots, x, z, y) : y;
}
export function wallAt(x, z, feet) {
  const lots = regionAt(x, z).cell(x, z)?.lots;
  return (lots && solidAt(lots, x, z, feet)) || blocked(x, z, feet);
}
export function reserved(x, z, pad) {
  if (cleared(x, z, pad)) return true;
  const r = regionAt(x, z),
    cell = r.cell(x, z);
  if (!cell) return false;
  if (cell.water && r.water(cell.water, x, z) < pad + 2) return true;
  if (cell.streets && closest(cell.streets, x, z, r.nearest) < r.nearest.e.a.width / 2 + pad + 1) return true;
  if (cell.fields)
    for (const f of cell.fields)
      if (Math.abs(x - f.x) < f.w / 2 + pad && Math.abs(z - f.z) < f.d / 2 + pad) return true;
  if (cell.lots)
    for (const b of cell.lots) {
      const dx = x - b.x,
        dz = z - b.z;
      if (
        Math.abs(dx * b.cos - dz * b.sin) < b.w / 2 + pad + 1 &&
        Math.abs(dx * b.sin + dz * b.cos) < b.d / 2 + pad + 1
      )
        return true;
    }
  return false;
}
