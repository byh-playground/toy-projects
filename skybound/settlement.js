// Settlement growth follows the terrain: score sheltered benches, lay out
// contour roads from the best seed, then test roadside lots for grade,
// access and clearance. All coordinates here are in the world x,z frame.
const PI = Math.PI;
const square = (x) => x * x;
const clamp = (t) => Math.max(0, Math.min(1, t));
function distance2(x, z, ax, az, bx, bz) {
  const dx = bx - ax,
    dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
  return square(ax + t * dx - x) + square(az + t * dz - z);
}

class District {
  constructor(cx, cz, raw, random, river) {
    this.cx = cx;
    this.cz = cz;
    this.raw = raw;
    this.random = random;
    this.water = river?.points || [];
  }
  // For a road we pass its half-width plus half the segment length. This
  // circumscribed disc keeps even the inside bend away from the riverbank.
  free(x, z, r) {
    if (Math.abs(x - this.cx) + r > 698 || Math.abs(z - this.cz) + r > 698) return false;
    if (x > -360 - r && x < 420 + r && z > -990 - r && z < 140 + r) return false;
    const points = this.water;
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[i + 1] || a;
      const safe = r + 14 + Math.max(a.width, b.width) * 0.5;
      if (
        (x < a.x - safe && x < b.x - safe) ||
        (x > a.x + safe && x > b.x + safe) ||
        (z < a.z - safe && z < b.z - safe) ||
        (z > a.z + safe && z > b.z + safe)
      )
        continue;
      if (distance2(x, z, a.x, a.z, b.x, b.z) < safe * safe) return false;
    }
    return true;
  }
  candidates() {
    const { cx, cz, raw, random, water } = this;
    const sites = [];
    const evaluate = (x, z, bank) => {
      if (!this.free(x, z, 35)) return;
      const y = raw(x, z);
      if (y < 6 || y > 790) return;
      const east = raw(x + 39, z),
        west = raw(x - 39, z),
        south = raw(x, z + 39),
        north = raw(x, z - 39);
      const relief = Math.abs(east - y) + Math.abs(west - y) + Math.abs(south - y) + Math.abs(north - y);
      const score = relief + 0.019 * y + random() * 4 - (bank ? 26 : 0);
      sites.push({ x, z, y, score, relief, angle: Math.atan2(east - west, north - south) });
    };
    // Sample both banks independently. Never assume the low side of a bend is usable.
    const stride = Math.max(1, Math.floor(water.length / 11));
    for (let i = 0; i < water.length - 1; i += stride) {
      const a = water[i],
        b = water[i + 1];
      const length = Math.hypot(b.z - a.z, b.x - a.x);
      if (!length) continue;
      for (const sign of [-1, 1]) {
        const shift = (sign * (a.width * 0.5 + 64 + random() * 39)) / length;
        evaluate(a.x + (b.z - a.z) * shift, a.z - (b.x - a.x) * shift, true);
      }
    }
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        evaluate(cx + i * 145 + random() * 90 - 45, cz + j * 145 + random() * 90 - 45, false);
      }
    return sites.sort((a, b) => a.score - b.score);
  }
}

class Village {
  buildings = [];
  roads = [];
  fields = [];
  lots = [];
  constructor(district, site, style) {
    this.district = district;
    this.site = site;
    this.style = style;
  }
  // Keep road decisions local. At a saddle a short turn avoids an otherwise
  // very steep segment; a sheer bank or open water ends the street.
  street(origin, direction, count, width) {
    const { raw, random } = this.district;
    const pts = [origin];
    let [x, z] = origin,
      y = raw(x, z),
      angle = direction;
    const phase = random() * PI * 2;
    for (let k = 0; k < count; k++) {
      const step = 21 + 4 * random();
      const desired = direction + Math.sin(k * 0.84 + phase) * (this.style === 'ribbon' ? 0.58 : 0.24);
      const heading = angle + 0.52 * (desired - angle);
      let best = null,
        score = Infinity;
      for (const offset of [0, -0.29, 0.29]) {
        const turn = heading + offset;
        const u = x + Math.cos(turn) * step,
          v = z + Math.sin(turn) * step;
        const h = raw(u, v),
          dy = Math.abs(h - y);
        if (h < 4 || dy > step * 0.38 || dy + 4 * Math.abs(offset) >= score) continue;
        const mx = (x + u) * 0.5,
          mz = (z + v) * 0.5;
        if (!this.district.free(mx, mz, (step + width) * 0.5)) continue;
        const mid = raw(mx, mz);
        if (mid < 3 || Math.abs(mid - (h + y) * 0.5) > 4.4) continue;
        score = dy + 4 * Math.abs(offset);
        best = { u, v, h, turn };
        if (score < 1.15) break;
      }
      if (!best) break;
      x = best.u;
      z = best.v;
      y = best.h;
      angle = best.turn;
      pts.push([x, z]);
    }
    if (pts.length > 1) this.roads.push({ width, pts });
  }
  layout() {
    const { x, z, angle } = this.site;
    const { random, raw } = this.district;
    const origin = [x, z];
    const axis = angle + (random() - 0.5) * 0.45;
    const sides = this.style === 'fork' ? 3 : 2;
    let ring;
    if (this.style === 'plaza') {
      ring = [];
      for (let i = 0; i < 8; i++) {
        const t = axis + (i * PI) / 4;
        const u = x + Math.cos(t) * 21,
          v = z + Math.sin(t) * 21;
        const h = raw(u, v);
        if (Math.abs(h - this.site.y) > 6 || h < 4 || !this.district.free(u, v, 12)) {
          this.style = 'fork';
          return this.layout();
        }
        ring.push([u, v]);
      }
      this.roads.push({ width: 7.8, pts: [...ring, ring[0]] });
    }
    for (let i = 0; i < sides; i++) {
      const count =
        this.style === 'hamlet'
          ? 3 + Math.floor(random() * 2)
          : this.style === 'ribbon'
            ? 8 + Math.floor(random() * 4)
            : 5 + Math.floor(random() * 3);
      const turn = (i * 2 * PI) / sides;
      this.street(ring ? ring[i * 4] : origin, axis + turn, count, i === 2 ? 4.3 : 5.6);
    }
    if (ring && random() < 0.57) this.street(ring[2], axis + PI / 2, 4, 4.6);
  }
  vacant(x, z, r) {
    if (!this.district.free(x, z, r)) return false;
    // Bounding discs include the roof overhang and the projection of the door steps.
    for (const other of this.lots) {
      if (square(x - other.x) + square(z - other.z) < square(r + other.r)) return false;
    }
    for (const road of this.roads) {
      const limit = square(r + road.width * 0.5);
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1],
          b = road.pts[i];
        if (distance2(x, z, a[0], a[1], b[0], b[1]) < limit) return false;
      }
    }
    return true;
  }
  build(x, z, yaw, church = false) {
    const { raw, random } = this.district;
    const w = church ? 12 : 8.6 + 4.1 * random(),
      d = church ? 16 : 9 + 5.5 * random();
    const r = Math.hypot(w, d) * 0.5 + 1.25;
    if (!this.vacant(x, z, r)) return;
    const y = raw(x, z),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    if (y < 4) return;
    let sum = 0;
    for (const u of [-w / 2, w / 2])
      for (const v of [-d / 2, d / 2]) {
        const h = raw(x + u * cos + v * sin, z - u * sin + v * cos);
        if (h < 2 || Math.abs(h - y) > 4.9) return;
        sum += h;
      }
    this.lots.push({ x, z, r });
    this.buildings.push({
      x,
      y: y * 0.6 + sum * 0.1,
      z,
      w,
      d,
      h: church ? 9.8 : 5.9 + random() * 3.8,
      yaw,
      sin,
      cos,
      kind: church ? 'church' : 'house',
      seed: 1 + Math.floor(random() * 1e6),
    });
  }
  populate() {
    const { random, raw } = this.district;
    if (this.style === 'plaza') this.build(this.site.x, this.site.z, PI / 2 - this.site.angle, true);
    const limit =
      this.style === 'hamlet'
        ? 5 + Math.floor(random() * 5)
        : this.style === 'plaza'
          ? 32
          : 16 + Math.floor(random() * 13);
    // Grow all branches from their shared junction rather than filling one
    // completely and leaving the other streets empty.
    for (let i = 1; i <= 11; i++)
      for (const { pts, width } of this.roads) {
        if (i >= pts.length) continue;
        const [x, z] = pts[i - 1],
          [u, v] = pts[i];
        const a = Math.atan2(v - z, u - x);
        const nx = -Math.sin(a),
          nz = Math.cos(a);
        for (const side of [-1, 1]) {
          if (this.buildings.length >= limit) break;
          const dist = side * (width / 2 + 11 + random() * 2.8);
          const offset = 0.415 + random() * 0.17;
          const bx = x + (u - x) * offset + nx * dist,
            bz = z + (v - z) * offset + nz * dist;
          const front = Math.atan2(-side * nx, -side * nz);
          this.build(bx, bz, front + (random() - 0.5) * 0.12);
        }
      }
    for (const b of this.buildings) {
      if (this.fields.length >= 5) break;
      const w = 17 + 15 * random(),
        d = 14 + 14 * random(),
        r = Math.hypot(w, d) * 0.5 + 1;
      const x = b.x - b.sin * (r + 15),
        z = b.z - b.cos * (r + 15);
      if (!this.vacant(x, z, r)) continue;
      const y = raw(x, z);
      if (
        y < 5 ||
        y > 525 ||
        Math.abs(raw(x + w / 2, z) - raw(x - w / 2, z)) > 6 ||
        Math.abs(raw(x, z + d / 2) - raw(x, z - d / 2)) > 6
      )
        continue;
      this.lots.push({ x, z, r });
      this.fields.push({ x, z, w, d });
    }
  }
}

export function settlement(cx, cz, raw, random, river) {
  const district = new District(cx, cz, raw, random, river);
  const sites = district.candidates();
  let best = null;
  for (let i = 0; i < Math.min(6, sites.length); i++) {
    const layouts =
      sites[i].relief > 48 ? ['hamlet', 'ribbon', 'ribbon', 'fork'] : ['hamlet', 'ribbon', 'fork', 'plaza'];
    const style = layouts[Math.floor(random() * layouts.length)];
    const village = new Village(district, sites[i], style);
    village.layout();
    village.populate();
    if (!best || village.buildings.length > best.buildings.length) best = village;
    if (best.buildings.length >= 5) break;
  }
  if (!best || best.buildings.length < 4) return null;
  const { buildings, roads, fields, style } = best;
  // The region favours one local material, with a few contrasting roofs.
  const palette = best.site.y > 390 ? 2 : Math.floor(random() * 4);
  for (const b of buildings) b.palette = palette;
  // Continue each door's facing direction towards its street. Paths are
  // appended after lot selection so they cannot seed additional houses.
  const footpaths = [];
  for (const b of buildings) {
    if (b.kind === 'church') continue;
    const x = b.x + b.sin * b.d * 0.5,
      z = b.z + b.cos * b.d * 0.5;
    let bestD = 14 * 14,
      join;
    for (const { pts } of roads)
      for (let i = 1; i < pts.length; i++) {
        const [u, v] = pts[i - 1],
          dx = pts[i][0] - u,
          dz = pts[i][1] - v;
        const t = clamp(((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1));
        const a = u + dx * t,
          c = v + dz * t;
        const d = (x - a) ** 2 + (z - c) ** 2;
        if (d < bestD && d > 0.001 && (a - x) * b.sin + (c - z) * b.cos > 0) {
          join = [a, c];
          bestD = d;
        }
      }
    if (join) footpaths.push({ width: 1.9, pts: [[x, z], join] });
  }
  roads.push(...footpaths);
  return { buildings, roads, fields, style };
}
