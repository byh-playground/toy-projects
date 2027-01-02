import { span, regionAt, terrain, floorAt, wallAt } from './regions.js';
import { buildings, roads } from './valley.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const prefixes =
  '잔솔 고운 새벽 구름 달빛 단풍 바람 하늘 은빛 갈대 솔잎 노을 햇살 달래 이슬 안개 푸른 아침 흰돌 자작 버들 물빛 보름 오동 산들 맑은 옥빛 수풀 모래 노송 초록 붉은'.split(
    ' ',
  );
const endings = '고개 나루 마루 산길 들녘 여울 산골 언덕 강변 바위 가람 계곡 마을 산촌 개울 능선'.split(' ');
const zigzag = (n) => (n < 0 ? -2 * n - 1 : 2 * n);

// Encode the region pair bijectively rather than relying on a name hash.
// Each final word is four syllables, extra syllables extend the distant map.
function nameAt(ix, iz) {
  const a = zigzag(ix),
    b = zigzag(iz);
  const id = ((a + b) * (a + b + 1)) / 2 + b;
  const slot = (id * 197 + 47) % 512;
  let prefix = '';
  for (let n = Math.floor(id / 512); n > 0; n = Math.floor((n - 1) / 16)) {
    prefix = '동서남북상하새큰옛백청송월해강산'[(n - 1) % 16] + prefix;
  }
  return prefix + prefixes[slot >> 4] + endings[slot % 16];
}

function village(id, name, x, z, lots, streets) {
  const segments = [];
  let radius = 16;
  for (const lot of lots)
    radius = Math.max(radius, Math.hypot(x - lot.x, z - lot.z) + Math.hypot(lot.w, lot.d) / 2 + 13);
  for (const { pts, width } of streets) {
    const reach = width / 2 + 12;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [u, v] = pts[i],
        dx = u - a,
        dz = v - b;
      radius = Math.max(radius, Math.hypot(a - x, b - z) + reach, Math.hypot(u - x, v - z) + reach);
      segments.push({ a, b, dx, dz, len2: dx * dx + dz * dz || 1, reach });
    }
  }
  // The caller checks grounding. XZ membership includes the roofs and the
  // spaces between neighbouring houses without counting a flyover.
  function contains(p) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > radius) return false;
    if (d <= 16) return true;
    for (const lot of lots) {
      const u = p.x - lot.x,
        v = p.z - lot.z;
      if (
        Math.abs(u * lot.cos - v * lot.sin) <= lot.w / 2 + 9 &&
        Math.abs(u * lot.sin + v * lot.cos) <= lot.d / 2 + 9
      )
        return true;
    }
    for (const s of segments) {
      const u = p.x - s.a,
        v = p.z - s.b;
      const t = Math.max(0, Math.min(1, (u * s.dx + v * s.dz) / s.len2));
      if ((u - t * s.dx) ** 2 + (v - t * s.dz) ** 2 <= s.reach ** 2) return true;
    }
    return false;
  }
  return { id, name, x, y: floorAt(x, z), z, radius, contains };
}

function market(id, name, x, s, start, end) {
  const streets = roads.map(({ pts, width }) => ({
    pts: pts.filter(([, d]) => d >= start && d <= end).map(([a, d]) => [a, -d]),
    width,
  }));
  return village(
    id,
    name,
    x,
    -s,
    buildings.filter((b) => -b.z >= start && -b.z <= end),
    streets,
  );
}
export const origin = village('origin', '바람고개', 0, 0, [], []);
const fixed = [market('mill', '물레마을', 0, 383, 265, 495), market('port', '솔나루', 109, 735, 670, 800)];

function square(town) {
  const lots = town.buildings;
  const x = lots.reduce((s, b) => s + b.x, 0) / lots.length;
  const z = lots.reduce((s, b) => s + b.z, 0) / lots.length;
  let best = Infinity,
    center;
  for (const { pts, width } of town.roads) {
    if (width < 3) continue;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [u, v] = pts[i];
      for (const t of [0, 0.5, 1]) {
        const px = a + t * (u - a),
          pz = b + t * (v - b);
        const cost = Math.hypot(px - x, pz - z);
        if (cost >= best || wallAt(px, pz, terrain(px, pz))) continue;
        const grade =
          Math.hypot(terrain(px + 1, pz) - terrain(px - 1, pz), terrain(px, pz + 1) - terrain(px, pz - 1)) /
          2;
        if (cost + grade * 52 < best) {
          best = cost + grade * 52;
          center = { x: px, z: pz };
        }
      }
    }
  }
  return center;
}

function nearest(from, visited) {
  let to,
    best = Infinity;
  for (const v of fixed) {
    if (v.id === from.id || visited.has(v.id)) continue;
    const d = distance(v, from);
    if (d < best) {
      to = v;
      best = d;
    }
  }
  const ix = Math.floor(from.x / span + 0.5),
    iz = Math.floor(from.z / span + 0.5);
  function visit(i, j) {
    const id = i + ',' + j;
    if (id === from.id || visited.has(id)) return;
    const dx = Math.max(0, Math.abs(i * span - from.x) - span / 2);
    const dz = Math.max(0, Math.abs(j * span - from.z) - span / 2);
    if (Math.hypot(dx, dz) >= best) return;
    const town = regionAt(i * span, j * span).town;
    if (!town) return;
    const center = square(town);
    if (!center) return;
    const d = distance(center, from);
    if (d < best) {
      best = d;
      to = village(id, nameAt(i, j), center.x, center.z, town.buildings, town.roads);
    }
  }
  visit(ix, iz);
  // Every unexamined centre lies beyond at least one edge of this square.
  const offset = Math.max(Math.abs(ix * span - from.x), Math.abs(iz * span - from.z));
  for (let r = 1; (r - 0.5) * span - offset < best; r++) {
    for (let k = -r; k < r; k++) {
      visit(ix + k, iz - r);
      visit(ix + r, iz + k);
      visit(ix - k, iz + r);
      visit(ix - r, iz - k);
    }
  }
  return to;
}

// A full jump covers 300 horizontal metres for 20 HP.
// Allow another full jump for corrections. Elevation never changes the grant.
export function budgetFor(meters) {
  return Math.max(50, 20 + 5 * Math.ceil(meters / 75));
}

export function nextLeg(from, visited) {
  const to = nearest(from, visited);
  const meters = distance(from, to);
  return { from, to, distance: meters, budget: budgetFor(meters) };
}
