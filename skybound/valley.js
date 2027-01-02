// Plan coordinates use metres downstream (s = -z). Water, terrain, roads
// and building foundations share the same centreline and terrace elevations.
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function channel(s) {
  const x =
    88 -
    130 * ramp(175, 358, s) +
    125 * ramp(410, 585, s) -
    109 * ramp(647, 852, s) +
    14 * Math.sin(s * 0.024) * (1 - ramp(205, 310, s));
  const y =
    415 -
    16 * ramp(0, 132, s) -
    154 * ramp(132, 163, s) -
    24 * ramp(163, 303, s) -
    4 * ramp(303, 455, s) -
    26 * ramp(455, 615, s) -
    157 * ramp(615, 647, s) -
    15 * ramp(647, 709, s) -
    4 * ramp(709, 798, s) -
    16 * ramp(798, 878, s);
  const width =
    16 +
    4 * Math.sin(s * 0.034) +
    13 * Math.exp(-(((s - 175) / 27) ** 2)) +
    16 * Math.exp(-(((s - 665) / 25) ** 2)) +
    46 * ramp(802, 883, s);
  return { x, y, width };
}
const bridges = [314, 383, 474, 735];
const pathX = (s) => 144 + 30 * Math.sin((s - 490) * 0.016) + 14 * Math.sin((s - 490) * 0.044);

export function valleyHeight(x, z, base) {
  const s = -z;
  if (s < -95 || s > 956 || x < -319 || x > 382) return base;
  const c = channel(s);
  const bank = Math.hypot(x - c.x, Math.min(0, s)) - c.width / 2;
  const falls = ramp(115, 135, s) * (1 - ramp(159, 182, s)) + ramp(602, 618, s) * (1 - ramp(644, 668, s));
  const terrace = ramp(178, 258, s) * (1 - ramp(490, 555, s)) + ramp(658, 697, s) * (1 - ramp(772, 854, s));
  const width =
    42 +
    terrace * 108 +
    50 * ramp(180, 270, s) +
    15 * Math.sin(x * 0.02 + s * 0.045) +
    6 * Math.sin(s * 0.114);
  const strength =
    (1 - ramp(width, width + 73, bank)) *
    ramp(-92, -9, s) *
    (1 - ramp(833, 950, s)) *
    ramp(12, 56, Math.hypot(x, s));
  const wildness = ramp(5, 80, bank) * (1 - terrace);
  const bankHeight =
    2.1 +
    1.5 * ramp(1, 18, bank) +
    wildness * (5 + 5 * Math.sin(x * 0.043 + s * 0.031) + 3 * Math.sin(x * 0.073 - s * 0.062));
  const cut = mix(-5.8 - 36 * falls, bankHeight, ramp(-4 + 1 * falls, 1 + 1.8 * falls, bank));
  const cliffNoise =
    (4 * Math.sin(x * 0.27 + s * 0.038) +
      6 * Math.sin(x * 0.11 - s * 0.023) +
      2 * Math.sin(x * 0.41 + s * 0.18)) *
    falls *
    ramp(3, 21, bank);
  const level = c.y + cut + cliffNoise;
  // A long diagonal shoulder leads from the launch meadow to the mill.
  const rampHeight = 420 - 1.02 * s + 3 * Math.sin(x * 0.07) * ramp(5, 46, s);
  const trail =
    (1 - ramp(21, 69, Math.abs(x + 18 * Math.sin(0.023 * s)))) * ramp(0.6, 4.8, s) * (1 - ramp(169, 226, s));
  const slope = mix(level, rampHeight, trail * ramp(6, 37, bank));
  let carved = mix(mix(base, slope, strength), rampHeight, trail * (1 - strength));
  if (s > 476 && s < 715) {
    const beside = Math.abs(x - pathX(s));
    const pathY = 207 - 1.04 * (s - 490);
    const grade = ramp(476, 503, s) * (1 - ramp(659, 708, s)) * (1 - ramp(5, 48, beside)) * ramp(4, 24, bank);
    carved = mix(carved, pathY, grade);
  }
  for (const b of crossings) {
    if (Math.abs(b.s - s) > 10) continue;
    const approach = Math.abs(x - b.x) - b.half;
    if (approach <= -6 || approach > 10) continue;
    carved = mix(
      carved,
      b.y - 0.04,
      (1 - ramp(3.5, 9, Math.abs(b.s - s))) * (1 - ramp(0.5, 8, Math.abs(approach))),
    );
  }
  if (s < 250 || s > 812 || bank < 1.5) return carved;
  for (const b of lots.get(Math.floor(x / 32) * 1024 + Math.floor(z / 32)) || []) {
    if (b.kind === 'mill') continue;
    const u = Math.abs((x - b.x) * b.cos - (z - b.z) * b.sin) - b.w * 0.5;
    const v = Math.abs((x - b.x) * b.sin + (z - b.z) * b.cos) - b.d * 0.5;
    if (Math.max(u, v) < 4) return mix(b.y, carved, ramp(0.3, 4, Math.max(u, v)));
  }
  return carved;
}
export const buildings = [],
  roads = [],
  fields = [],
  crossings = [];
let seed = 127;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 0) / 4294967296;
}
function street(width, pts) {
  roads.push({ width, pts });
}
function along(x, s0, s1, amplitude, period) {
  const pts = [];
  for (let s = s0; s <= s1; s += 2) pts.push([x + amplitude * Math.sin((s - s0) / period), s]);
  return pts;
}
function home(x, s, w, d, h, yaw, kind = 'house') {
  const y = channel(s).y + 3.45;
  buildings.push({ x, y, z: -s, w, d, h, yaw, kind, seed: 1 + Math.floor(rand() * 100000) });
}
function row(x, s0, s1, side, skip, amp = 4) {
  const lane = along(x, s0, s1, amp, 29);
  if (side === -1) street(6.4, lane);
  for (let i = 5; i < lane.length - 3; i += 10 + Math.floor(rand() * 3)) {
    const [a, s] = lane[i];
    const depth = 10 + rand() * 4;
    const bx = a + side * (10 + depth * 0.34 + rand() * 2);
    const river = channel(s);
    if (skip(s) || Math.abs(bx - river.x) < river.width * 0.5 + 11) continue;
    home(
      bx,
      s,
      9 + rand() * 5,
      depth,
      5.4 + rand() * 4.2,
      (-side * Math.PI) / 2 + (Math.cos((s - s0) / 29) * amp) / 29 + (rand() - 0.5) * 0.18,
    );
  }
}
for (const side of [-1, 1]) {
  row(0, 270, 492, side, (s) => Math.abs(s - 383) < 24 || Math.abs(s - 314) < 13 || Math.abs(s - 474) < 14);
  row(-85, 304, 438, side, (s) => Math.abs(s - 383) < 15 || Math.abs(s - 314) < 11, 3);
  row(109, 674, 790, side, (s) => Math.abs(s - 735) < 16, 3);
}
for (const [x, s, yaw] of [
  [32, 330, -0.32],
  [53, 310, 0],
  [41, 353, 1.45],
  [65, 364, -1.5],
  [67, 394, -1.6],
  [39, 423, 1.4],
  [76, 450, 0.38],
  [-26, 368, 0.12],
  [-22, 395, 0],
  [-60, 395, -0.14],
  [-111, 369, 0.4],
  [-113, 397, 0.26],
  [82, 729, 0],
  [90, 752, -0.3],
  [32, 749, 0.2],
  [19, 722, -0.1],
  [40, 724, 0.17],
]) {
  const c = channel(s);
  if (Math.abs(x - c.x) < c.width * 0.5 + 10) continue;
  home(x, s, 11, 12, 6.1 + rand() * 3, yaw);
}
home(26, 390, 16, 24, 11, -Math.PI / 2, 'church');
home(-90, 446, 12, 17, 8, 0, 'house');
home(144, 735, 14, 21, 10, -Math.PI / 2, 'church');
const mill = channel(373);
home(mill.x - mill.width / 2 - 6.65, 373, 13, 12, 8, 0, 'mill');
buildings[buildings.length - 1].y = mill.y + 1.15;
street(8, [
  [0, 270],
  [0, 240],
  [-9, 202],
  [1, 160],
  [-15, 105],
  [-12, 63],
  [0, 20],
]);
street(7, [
  [0, 314],
  [24, 314],
  [44, 320],
  [53, 348],
  [53, 393],
  [64, 421],
  [57, 450],
]);
street(6, [
  [1, 474],
  [51, 474],
  [57, 450],
  [76, 457],
  [111, 484],
  ...Array.from({ length: 101 }, (_, i) => [pathX(490 + 2 * i), 490 + 2 * i]),
  [109, 698],
]);
street(5, [
  [-86, 383],
  [-121, 383],
  [-139, 391],
  [-159, 428],
]);
for (const s of bridges) {
  const { x, y, width } = channel(s);
  const half = width * 0.5 + 11;
  crossings.push({ s, x, y: y + 4.2, half });
  street(7, [
    [s === 735 ? -2 : -97, s],
    [s === 735 ? 144 : s === 474 ? 54 : 5, s],
  ]);
}
street(26, [
  [0, 375],
  [0, 391],
]);
street(17, [
  [-84, 378],
  [-84, 388],
]);
for (const [x, s] of [
  [74, 345],
  [81, 388],
  [95, 430],
  [-127, 333],
  [-131, 411],
  [155, 713],
  [150, 770],
]) {
  fields.push({ x, s, w: 28 + rand() * 11, d: 23 + rand() * 9 });
}
// A spatial hash limits all running, rope ray and planting queries to nearby lots.
const lots = new Map();
for (const b of buildings) {
  b.sin = Math.sin(b.yaw);
  b.cos = Math.cos(b.yaw);
  for (let i = Math.floor((b.x - 20) / 32); i <= Math.floor((b.x + 20) / 32); i++)
    for (let j = Math.floor((b.z - 20) / 32); j <= Math.floor((b.z + 20) / 32); j++) {
      const key = i * 1024 + j;
      if (!lots.has(key)) lots.set(key, []);
      lots.get(key).push(b);
    }
}
export function blocked(x, z, feet) {
  if (z > -250 || z < -812 || Math.abs(x) > 200) return false;
  return solidAt(lots.get(Math.floor(x / 32) * 1024 + Math.floor(z / 32)) || [], x, z, feet);
}
export function solidAt(nearby, x, z, feet) {
  for (const b of nearby) {
    const u = Math.abs((x - b.x) * b.cos - (z - b.z) * b.sin);
    const v = Math.abs((x - b.x) * b.sin + (z - b.z) * b.cos);
    if (u < b.w * 0.5 + 0.5 && v < b.d * 0.5 + 0.5 && feet < b.y + b.h - 0.26) return true;
    if (b.kind === 'church' && Math.max(u, v) < Math.min(b.w * 0.26, 3.5) + 0.2 && feet < b.y + b.h + 17)
      return true;
  }
  return false;
}
export function valleyWater(x, z) {
  const s = -z;
  if (s < -15 || s > 880 || Math.abs(x) > 220) return 0;
  const c = channel(s);
  return Math.hypot(x - c.x, Math.min(0, s)) < c.width * 0.5 + 2 ? Math.max(0, c.y + 0.07) : 0;
}
export function surfaceAt(x, z, ground) {
  const s = -z;
  if (s < -15 || s > 880 || Math.abs(x) > 220) return ground;

  for (const bridge of crossings)
    if (Math.abs(bridge.s - s) < 4.1 && Math.abs(bridge.x - x) < bridge.half)
      ground = Math.max(ground, bridge.y + 0.65 * (1 - ((x - bridge.x) / bridge.half) ** 2));
  return roofAt(lots.get(Math.floor(x / 32) * 1024 + Math.floor(z / 32)) || [], x, z, ground);
}
export function roofAt(nearby, x, z, ground) {
  for (const b of nearby) {
    const u = Math.abs((x - b.x) * b.cos - (z - b.z) * b.sin);
    const v = Math.abs((x - b.x) * b.sin + (z - b.z) * b.cos);
    if (u > b.w * 0.5 + 0.45 || v > b.d * 0.5 + 0.45) continue;
    const tower = b.kind === 'church' && Math.max(u, v) < Math.min(b.w * 0.26, 3.5);
    const roof = tower ? 26 : Math.min(b.w * 0.55, 6) * Math.max(0, 1 - (2 * u) / b.w);
    ground = Math.max(ground, b.y + b.h + roof);
  }
  return ground;
}
// One metre planning grid: road centre, field and road verge.
export const planWidth = 512,
  planLength = 1024;
export const plan = new Uint8Array(planWidth * planLength * 4);
function mark(x, s, layer, strength) {
  const k = ((s + 100) * planWidth + x + 256) * 4 + layer;
  plan[k] = Math.max(plan[k], Math.round(255 * strength));
}
for (const { width, pts } of roads)
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1],
      [u, v] = pts[i],
      r = width / 2;
    for (let s = Math.floor(Math.min(b, v) - r - 6); s < Math.max(b, v) + r + 6; s++)
      for (let x = Math.floor(Math.min(a, u) - r - 6); x < Math.max(a, u) + r + 6; x++) {
        const t = Math.max(
          0,
          Math.min(1, ((x - a) * (u - a) + (s - b) * (v - b)) / ((u - a) ** 2 + (v - b) ** 2)),
        );
        const edge = Math.hypot(x - mix(a, u, t), s - mix(b, v, t)) - r;
        mark(x, s, 0, 1 - ramp(-1, 1, edge));
        mark(x, s, 2, 1 - ramp(0, 6, edge));
      }
  }
for (const f of fields)
  for (let x = Math.floor(f.x - f.w / 2); x < f.x + f.w / 2; x++)
    for (let s = Math.floor(f.s - f.d / 2); s < f.s + f.d / 2; s++) mark(x, s, 1, 1);
for (const b of buildings)
  for (let x = Math.floor(b.x - 16); x < b.x + 16; x++)
    for (let z = Math.floor(b.z - 16); z < b.z + 16; z++) {
      const u = Math.abs((x - b.x) * b.cos - (z - b.z) * b.sin);
      const v = Math.abs((x - b.x) * b.sin + (z - b.z) * b.cos);
      const edge = Math.max(u - b.w * 0.5, v - b.d * 0.5);
      mark(x, -z, 3, 1 - ramp(-0.4, 3, edge));
      mark(x, -z, 2, 1 - ramp(1, 5, edge));
    }
export function cleared(x, z, pad) {
  const s = -z;
  if (s < -97 || s > 920 || Math.abs(x) > 239) return false;
  const k = ((Math.round(s) + 100) * planWidth + Math.round(x) + 256) * 4;
  if (plan[k + 1] || plan[k + 2] > (pad > 1 ? 45 : 220)) return true;
  const river = channel(s);
  return Math.hypot(x - river.x, Math.min(0, s)) < river.width * 0.5 + pad + 1;
}
