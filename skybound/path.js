// 격자 A* 경로 탐색: 배달 연출에서 주인공이 마을 외곽에서 중앙 공터
// 우체국까지 건물에 막히지 않고 걸어오는 데 쓴다.
// blocked(x, z) 가 true인 칸은 지나갈 수 없다. 시작·목표 칸은 허용한다.
export function findPath(start, goal, blocked, cell = 1.2, margin = 26) {
  const minX = Math.min(start.x, goal.x) - margin;
  const maxX = Math.max(start.x, goal.x) + margin;
  const minZ = Math.min(start.z, goal.z) - margin;
  const maxZ = Math.max(start.z, goal.z) + margin;
  const w = Math.ceil((maxX - minX) / cell) + 1;
  const h = Math.ceil((maxZ - minZ) / cell) + 1;
  if (w * h > 220000) return null;
  const toCell = (p) => ({
    i: Math.max(0, Math.min(w - 1, Math.round((p.x - minX) / cell))),
    j: Math.max(0, Math.min(h - 1, Math.round((p.z - minZ) / cell))),
  });
  const toPoint = (i, j) => ({ x: minX + i * cell, z: minZ + j * cell });
  const s = toCell(start);
  const g = toCell(goal);
  const key = (i, j) => j * w + i;
  const open = [{ i: s.i, j: s.j, f: 0 }];
  const came = new Map();
  const cost = new Map([[key(s.i, s.j), 0]]);
  const closed = new Set();
  const heuristic = (i, j) => Math.hypot(i - g.i, j - g.j);
  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];
  let found = false;
  while (open.length) {
    // 작은 격자라 선형 탐색으로 충분하다 (마을 규모)
    let bestIdx = 0;
    for (let n = 1; n < open.length; n++) if (open[n].f < open[bestIdx].f) bestIdx = n;
    const cur = open.splice(bestIdx, 1)[0];
    const ck = key(cur.i, cur.j);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.i === g.i && cur.j === g.j) {
      found = true;
      break;
    }
    for (const [di, dj, dc] of dirs) {
      const i = cur.i + di;
      const j = cur.j + dj;
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const isGoal = i === g.i && j === g.j;
      const p = toPoint(i, j);
      if (!isGoal && blocked(p.x, p.z)) continue;
      // 대각선 모서리 끼임 방지
      if (di && dj) {
        const a = toPoint(cur.i + di, cur.j);
        const b = toPoint(cur.i, cur.j + dj);
        if (blocked(a.x, a.z) && blocked(b.x, b.z)) continue;
      }
      const nk = key(i, j);
      const next = (cost.get(ck) ?? Infinity) + dc;
      if (next >= (cost.get(nk) ?? Infinity)) continue;
      cost.set(nk, next);
      came.set(nk, ck);
      open.push({ i, j, f: next + heuristic(i, j) });
    }
  }
  if (!found) return null;
  const cells = [];
  let k = key(g.i, g.j);
  while (k !== undefined) {
    cells.push({ i: k % w, j: Math.floor(k / w) });
    if (k === key(s.i, s.j)) break;
    k = came.get(k);
  }
  cells.reverse();
  let points = cells.map((c) => toPoint(c.i, c.j));
  points[0] = { x: start.x, z: start.z };
  points[points.length - 1] = { x: goal.x, z: goal.z };
  // 시야가 트인 구간은 직선으로 줄여 자연스럽게 걷게 한다
  const clear = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(d / (cell * 0.5)));
    for (let n = 1; n < steps; n++) {
      const t = n / steps;
      if (blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  };
  const smoothed = [points[0]];
  let anchor = 0;
  for (let n = 2; n < points.length; n++) {
    if (!clear(points[anchor], points[n])) {
      smoothed.push(points[n - 1]);
      anchor = n - 1;
    }
  }
  smoothed.push(points[points.length - 1]);
  return smoothed;
}
