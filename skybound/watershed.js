// One spring per suitable catchment. Routing follows the steepest descent
// on a jittered lattice. Its outer row is a guard, never a manufactured sink.
const SIDE = 29,
  CELL = 45,
  SPACING = 6.5;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x) => {
  const t = Math.max(0, Math.min(x, 1));
  return t * t * (3 - 2 * t);
};
const village = (x, z) => x > -450 && x < 510 && z > -1080 && z < 230;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const offsets = [-1, 1, -SIDE, SIDE, -SIDE - 1, -SIDE + 1, SIDE - 1, SIDE + 1];

function drainage(cx, cz, raw, random) {
  const cells = [];
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const x = cx + (i - (SIDE - 1) / 2 + (random() - 0.5) * 0.42) * CELL;
      const z = cz + (j - (SIDE - 1) / 2 + (random() - 0.5) * 0.42) * CELL;
      cells.push({
        x,
        z,
        y: raw(x, z),
        blocked: !i || !j || i === SIDE - 1 || j === SIDE - 1 || village(x, z),
        next: null,
      });
    }
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i];
    if (p.blocked || p.y <= 0) continue;
    let best = 0;
    for (const d of offsets) {
      const q = cells[i + d];
      if (q.y >= p.y) continue;
      const dx = q.x - p.x,
        dz = q.z - p.z;
      const grade = (p.y - q.y) ** 2 / (dx * dx + dz * dz);
      if (grade > best) {
        p.next = q;
        best = grade;
      }
    }
  }
  let spring = null,
    score = 0;
  for (const start of cells) {
    if (start.blocked || start.y < 75) continue;
    let end = start,
      hops = 0;
    while (end.next) {
      end = end.next;
      hops++;
    }
    if (end.blocked || hops < 7 || start.y - Math.max(0, end.y) < 50) continue;
    const chord = dist(start, end);
    if (chord < 260) continue;
    const value =
      (hops * CELL + 0.42 * chord + Math.min(start.y - end.y, 460) * 0.53 + (end.y <= 0 ? 215 : 0)) *
      (0.87 + 0.26 * random());
    if (value > score) {
      score = value;
      spring = start;
    }
  }
  const path = [];
  for (let p = spring; p; p = p.next) path.push(p);
  return path;
}

// Cut sharp corners before sampling by arc length. A small side-to-side
// search pulls the curve below spurs the coarse drainage lattice missed.
function centerline(path, raw) {
  let curve = path;
  for (let i = 0; i < 3; i++) {
    const rounded = [curve[0]];
    for (let j = 1; j < curve.length; j++) {
      const a = curve[j - 1],
        b = curve[j];
      for (const t of [0.25, 0.75]) rounded.push({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) });
    }
    rounded.push(curve.at(-1));
    curve = rounded;
  }
  const samples = [];
  let s = 0;
  for (let j = 1; j < curve.length; j++) {
    const a = curve[j - 1],
      b = curve[j],
      length = dist(a, b);
    while (s < length) {
      const x = mix(a.x, b.x, s / length),
        z = mix(a.z, b.z, s / length);
      const dx = (a.z - b.z) / length,
        dz = (b.x - a.x) / length;
      const cross = raw(x - 10 * dx, z - 10 * dz) - raw(x + 10 * dx, z + 10 * dz);
      samples.push({ x, z, dx, dz, bias: (10 * cross) / (5 + Math.abs(cross)) });
      s += SPACING;
    }
    s -= length;
  }
  const points = [];
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    let drift = 0;
    for (let j = -4; j <= 4; j++) drift += ((5 - Math.abs(j)) * (samples[i + j]?.bias || 0)) / 25;
    drift *= smooth(Math.min(i, samples.length - 1 - i) / 5);
    const x = p.x + drift * p.dx,
      z = p.z + drift * p.dz,
      y = raw(x, z);
    if (village(x, z)) return [];
    points.push({ x, z, y: Math.max(0, y), width: 0, cascade: 0, splash: 0 });
    if (y <= 0) break;
  }
  // Reparameterise after following the lower bank. Vertex spacing must stay
  // even on the inside of bends, where wide strips otherwise fold over.
  if (points.length < 44) return [];
  const pathLength = [0];
  const rounded = points.map((p, i) => {
    if (i < 2 || i >= points.length - 2) return p;
    const a = points[i - 2],
      b = points[i + 2];
    return { x: (a.x + p.x * 2 + b.x) / 4, z: (a.z + p.z * 2 + b.z) / 4 };
  });
  for (let i = 1; i < rounded.length; i++)
    pathLength.push(pathLength[i - 1] + dist(rounded[i], rounded[i - 1]));
  const step = pathLength.at(-1) / (points.length - 1);
  let segment = 1;
  for (let i = 1; i < points.length - 1; i++) {
    const target = i * step;
    while (pathLength[segment] < target) segment++;
    const a = rounded[segment - 1],
      b = rounded[segment];
    const t = (target - pathLength[segment - 1]) / (pathLength[segment] - pathLength[segment - 1]);
    const x = mix(a.x, b.x, t),
      z = mix(a.z, b.z, t);
    points[i] = { ...points[i], x, z, y: Math.max(0, raw(x, z)) };
    if (points[i].y === 0) return points.slice(0, i + 1);
  }
  return points;
}

// Fit a monotonically descending water table by pooling neighbouring rises.
// Small undulations form pools instead of reversing flow over every boulder.
function profile(points, random) {
  const n = points.length,
    sea = points.at(-1).y === 0;
  const pools = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(i + 1, n - 1)];
    let sum = (a.y + points[i].y * 2 + b.y) * 0.25 + 0.064 * i;
    let count = 1;
    while (pools.length && pools.at(-1).level < sum / count) {
      const pool = pools.pop();
      sum += pool.level * pool.count;
      count += pool.count;
    }
    pools.push({ level: sum / count, count });
  }
  let k = 0;
  for (const pool of pools)
    for (let j = 0; j < pool.count; j++) {
      points[k].y = Math.max(0, pool.level - 0.064 * k);
      k++;
    }
  const end = points.at(-1);
  if (sea) end.y = 0;
  else for (let i = n - 6; i < n; i++) points[i].y = mix(points[i].y, end.y, smooth((i - n + 6) / 3));

  // Concentrate the steepest sustained drops over exposed ledges. Elevations
  // at both ends stay fixed, keeping the plunge tied to the terrain.
  const falls = [];
  for (let i = 4; i < n - 7; i++) {
    const drop = (j) => points[j - 3].y - points[j + 3].y;
    const relief = drop(i);
    if (relief < 46 || relief < drop(i - 1) || relief <= drop(i + 1)) continue;
    const top = points[i - 3].y;
    for (let j = -3; j <= 3; j++) {
      const p = points[i + j];
      p.y = mix(p.y, top - relief * smooth((j + 1.6) / 3.2), 0.9);
      p.cascade = smooth((3 - Math.abs(j)) / 2);
    }
    falls.push(i + 2);
    for (let j = 0; j <= 5; j++) points[i + 1 + j].splash = [0.52, 1, 0.84, 0.52, 0.27, 0.08][j];
    i += 9;
  }
  const phase = random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const p = points[i],
      t = i / (n - 1);
    const width = 16 + 7 * t + 1.85 * Math.sin(0.22 * i + phase) + 3 * p.splash;
    p.width = mix(width, sea ? 27 : 32, smooth((i - n + 9) / 6));
  }
  return { points, falls };
}

export function watershed(cx, cz, raw, random) {
  const path = drainage(cx, cz, raw, random);
  if (!path.length) return null;
  const points = centerline(path, raw);
  if (points.length < 58 || points[0].y - points.at(-1).y < 82) return null;
  // Reject coarse sinks that actually lie on a cliff at the pond scale.
  const mouth = points.at(-1);
  if (mouth.y > 0) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (raw(mouth.x + 17 * Math.cos(a), mouth.z + 17 * Math.sin(a)) < mouth.y - 18) return null;
    }
  }
  return profile(points, random);
}
