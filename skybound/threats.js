import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { floorAt, wallAt, waterAt, solidAtPoint, reserved } from './regions.js';

// 대공 견제(PRD 7장)와 거인 보스(PRD 8장).
// - 대공: 마을 중간 경로에 생성 알고리즘으로 배치한 포대/RPG 잡도둑이
//   예측 지점을 예고 후 사격한다(추적 아님). 맞으면 체력 감소+궤도 흔들림.
// - 거인: 음식 창고를 노리는 래그돌/IK 거인. 평타는 안 먹히고, 몸의 충돌
//   속도(충격량)에 비례해 피해를 입으며 유저는 위쪽으로 튕겨 나간다.
//   거인의 손 휘두르기·투사체도 충격량으로 유저에게 피해를 준다.
// 가짜 판정 없이 실제 속도·충돌로만 계산한다.

const V = T.Vector3;
const up = new V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

function seededRng(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

// ---------- 절차 캔버스 텍스처 (기존 마을·짐 톤에 맞춘 재질) ----------
function canvasTexture(size, draw, repeat = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function speckle(c, size, n, colors, rMin, rMax, rng) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = colors[(rng() * colors.length) | 0];
    c.beginPath();
    c.ellipse(rng() * size, rng() * size, rMin + rng() * (rMax - rMin), rMin + rng() * (rMax - rMin) * 0.7, rng() * 3, 0, 7);
    c.fill();
  }
}
let MATS = null;
function materials() {
  if (MATS) return MATS;
  const rng = seededRng('skybound-threats');
  const skinTex = canvasTexture(256, (c, s) => {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#e8b083');
    g.addColorStop(0.45, '#f0bd8f');
    g.addColorStop(0.72, '#f6cfa4'); // 배 쪽이 밝다
    g.addColorStop(1, '#dfa878');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
    speckle(c, s, 900, ['#d99a68aa', '#f8dcba99', '#c9855a77', '#eebd8f88'], 1, 7, rng);
    speckle(c, s, 90, ['#b5764d88'], 0.6, 1.8, rng); // 주근깨·점
  });
  const clothTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#5d7048';
    c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 4)
      for (let x = 0; x < s; x += 4) {
        c.fillStyle = (x + y) % 8 ? '#00000018' : '#ffffff14';
        c.fillRect(x, y, 4, 4);
      }
    speckle(c, s, 260, ['#4c5e3a99', '#71865a99', '#87986a77'], 2, 12, rng);
    // 기운 자국
    c.strokeStyle = '#d8c9a0aa';
    c.setLineDash([5, 4]);
    c.lineWidth = 2;
    c.strokeRect(38, 150, 52, 44);
    c.strokeRect(168, 52, 44, 38);
  }, 2);
  const trouserTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#6b5636';
    c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 4)
      for (let x = 0; x < s; x += 4) {
        c.fillStyle = (x + y) % 8 ? '#0000001c' : '#ffffff10';
        c.fillRect(x, y, 4, 4);
      }
    speckle(c, s, 300, ['#59462c99', '#7d684499', '#8a744e77'], 2, 14, rng);
    c.fillStyle = '#7a4a3a';
    c.fillRect(150, 120, 58, 50);
    c.strokeStyle = '#e8dcc0bb';
    c.setLineDash([6, 4]);
    c.lineWidth = 2.5;
    c.strokeRect(150, 120, 58, 50);
  }, 2);
  const woodTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#8a653c';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 46; i++) {
      c.strokeStyle = i % 3 ? '#75522e88' : '#a37c4c88';
      c.lineWidth = 1 + rng() * 3;
      c.beginPath();
      const y = rng() * s;
      c.moveTo(0, y);
      c.bezierCurveTo(s * 0.3, y + rand(-6, 6), s * 0.7, y + rand(-6, 6), s, y + rand(-4, 4));
      c.stroke();
    }
    speckle(c, s, 40, ['#5f422688'], 2, 6, rng);
  });
  const burlapTex = canvasTexture(128, (c, s) => {
    c.fillStyle = '#b08d55';
    c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3)
      for (let x = 0; x < s; x += 3) {
        c.fillStyle = (x + y) % 6 ? '#00000016' : '#ffffff18';
        c.fillRect(x, y, 3, 3);
      }
    speckle(c, s, 120, ['#96754a88', '#c4a06a88'], 1, 6, rng);
  }, 2);
  const ironTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#3d4450';
    c.fillRect(0, 0, s, s);
    speckle(c, s, 700, ['#2e343e99', '#4d576688', '#5d4a3a66', '#6b7a8a55'], 1, 9, rng);
    for (let i = 0; i < 60; i++) {
      c.strokeStyle = '#8a97a855';
      c.lineWidth = 1;
      c.beginPath();
      const x = rng() * s, y = rng() * s;
      c.moveTo(x, y);
      c.lineTo(x + rand(-40, 40), y + rand(-8, 8));
      c.stroke();
    }
  });
  const dirtTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#8a7350';
    c.fillRect(0, 0, s, s);
    speckle(c, s, 1400, ['#755f3f99', '#9c855e99', '#6b563699', '#a8916a88'], 1, 8, rng);
    speckle(c, s, 120, ['#7d7a6eaa', '#5f5c52aa'], 2, 7, rng);
  }, 3);
  const plasterTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#efe3c8';
    c.fillRect(0, 0, s, s);
    speckle(c, s, 800, ['#e2d2ae99', '#f8efdb99', '#d8c49c77'], 1, 9, rng);
  }, 2);
  const thatchTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#b08a44';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      c.strokeStyle = ['#96702f', '#c9a458', '#dabb74', '#86632a'][(rng() * 4) | 0];
      c.lineWidth = 1.6;
      const x = rng() * s, y = rng() * s;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + rand(-4, 4), y + 16 + rng() * 22);
      c.stroke();
    }
  }, 3);
  const flagTex = canvasTexture(128, (c, s) => {
    c.fillStyle = '#c9332b';
    c.fillRect(0, 0, s, s);
    speckle(c, s, 120, ['#a82620aa', '#e04a3f88'], 1, 6, rng);
    c.fillStyle = '#f6ecd8';
    c.beginPath();
    c.arc(s / 2, s / 2 - 6, 20, 0, 7);
    c.fill();
    c.fillStyle = '#c9332b';
    c.beginPath();
    c.arc(s / 2 - 8, s / 2 - 10, 5, 0, 7);
    c.arc(s / 2 + 8, s / 2 - 10, 5, 0, 7);
    c.fill();
    c.fillRect(s / 2 - 3, s / 2 + 2, 6, 10);
    c.strokeStyle = '#f6ecd8';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(26, s - 24);
    c.lineTo(s - 26, s - 44);
    c.moveTo(s - 26, s - 24);
    c.lineTo(26, s - 44);
    c.stroke();
  });
  const signTex = canvasTexture(256, (c, s) => {
    c.fillStyle = '#7a5636';
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) {
      c.strokeStyle = '#65462888';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, rng() * s);
      c.lineTo(s, rng() * s);
      c.stroke();
    }
    // 빵과 사과 그림 간판 (글자 없이 음식 창고로 읽히게)
    c.fillStyle = '#e0a24e';
    c.beginPath();
    c.ellipse(88, 140, 58, 40, -0.25, 0, 7);
    c.fill();
    c.strokeStyle = '#b5762e';
    c.lineWidth = 6;
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.moveTo(88 + i * 30 - 14, 112);
      c.lineTo(88 + i * 30 + 8, 140);
      c.stroke();
    }
    c.fillStyle = '#d63a2e';
    c.beginPath();
    c.arc(182, 148, 38, 0, 7);
    c.fill();
    c.fillStyle = '#f28a76';
    c.beginPath();
    c.arc(168, 132, 12, 0, 7);
    c.fill();
    c.strokeStyle = '#5d4326';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(182, 112);
    c.quadraticCurveTo(186, 92, 200, 84);
    c.stroke();
    c.fillStyle = '#4e8f3a';
    c.beginPath();
    c.ellipse(206, 92, 20, 10, 0.6, 0, 7);
    c.fill();
  });
  const std = (opts) => new T.MeshStandardMaterial({ roughness: 0.85, ...opts });
  MATS = {
    skin: std({ map: skinTex, roughness: 0.62 }),
    ivory: std({ color: 0xfff5da, roughness: 0.86 }),
    skinDark: std({ color: 0xd99a68, roughness: 0.66 }),
    cloth: std({ map: clothTex, roughness: 0.94 }),
    trousers: std({ map: trouserTex, roughness: 0.95 }),
    hair: std({ color: 0x4a3220, roughness: 0.95 }),
    leather: std({ color: 0x6b4a2c, roughness: 0.8 }),
    wood: std({ map: woodTex, roughness: 0.88 }),
    woodDark: std({ color: 0x5d4326, roughness: 0.9 }),
    burlap: std({ map: burlapTex, roughness: 0.97 }),
    iron: std({ map: ironTex, roughness: 0.48, metalness: 0.72 }),
    ironDark: std({ color: 0x2c313a, roughness: 0.42, metalness: 0.78 }),
    bronze: std({ color: 0xa8793c, roughness: 0.38, metalness: 0.8 }),
    brass: std({ color: 0xc9a24e, roughness: 0.34, metalness: 0.85 }),
    dirt: std({ map: dirtTex, roughness: 1 }),
    stone: std({ color: 0x8a8578, roughness: 0.96, flatShading: true }),
    rock: std({ color: 0x7d7668, roughness: 0.98, flatShading: true }),
    plaster: std({ map: plasterTex, roughness: 0.92 }),
    thatch: std({ map: thatchTex, roughness: 1 }),
    flag: new T.MeshStandardMaterial({ map: flagTex, roughness: 0.9, side: T.DoubleSide }),
    sign: std({ map: signTex, roughness: 0.9 }),
    white: std({ color: 0xfffaf0, roughness: 0.35 }),
    ink: std({ color: 0x1c1c26, roughness: 0.4 }),
    mouth: std({ color: 0x5e2430, roughness: 0.7 }),
    tongue: std({ color: 0xc95a6a, roughness: 0.55 }),
    red: std({ color: 0xc9332b, roughness: 0.7 }),
    orange: std({ color: 0xe87c1e, roughness: 0.62 }),
    green: std({ color: 0x4e8f3a, roughness: 0.8 }),
    cheese: std({ color: 0xf2c14e, roughness: 0.55 }),
    bread: std({ color: 0xdda055, roughness: 0.8 }),
  };
  return MATS;
}

// ---------- 형태 빌더 (프로파일·테이퍼·커브로 설계한 authored 형태) ----------
// 라테 프로파일: [[반경, 높이], ...] 아래에서 위로. 원점은 바닥 중심.
function lathe(profile, material, segments = 24) {
  const pts = profile.map(([r, y]) => new T.Vector2(Math.max(0.001, r), y));
  const mesh = new T.Mesh(new T.LatheGeometry(pts, segments), material);
  mesh.castShadow = true;
  return mesh;
}
// 단위 팔다리 세그먼트: 근육 볼륨 프로파일 라테(y -1..1, 반경 최대 1).
// 관절 쪽이 굵고 끝으로 갈수록 가늘어져 실루엣이 읽힌다.
let segmentGeo = null;
function segmentMesh(material) {
  if (!segmentGeo) {
    const profile = [
      [0.001, -1], [0.52, -0.97], [0.78, -0.82], [0.94, -0.45], [1.0, 0.05],
      [0.96, 0.45], [0.82, 0.78], [0.58, 0.95], [0.001, 1],
    ].map(([r, y]) => new T.Vector2(r, y));
    segmentGeo = new T.LatheGeometry(profile, 22);
  }
  const mesh = new T.Mesh(segmentGeo, material);
  mesh.castShadow = true;
  return mesh;
}
const _dir = new V();
const _quat = new T.Quaternion();
const DOWN = new V(0, -1, 0);
// 세그먼트를 a→b 사이에 배치한다 (반경 radius).
function placeSegment(mesh, a, b, radius) {
  _dir.subVectors(b, a);
  const len = Math.max(0.001, _dir.length());
  mesh.position.copy(a).addScaledVector(_dir, 0.5);
  mesh.quaternion.setFromUnitVectors(up, _dir.normalize());
  mesh.scale.set(radius, len * 0.5 + radius * 0.55, radius);
}
function ball(material, r, sx = 1, sy = 1, sz = 1) {
  const mesh = new T.Mesh(new T.SphereGeometry(r, 22, 16), material);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  return mesh;
}
function box(material, w, h, d) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  return mesh;
}
// 커브를 따라 굵기가 변하는 튜브 (손가락·머리카락·로프 등)
function taperedTube(points, r0, r1, material, radial = 10) {
  const curve = new T.CatmullRomCurve3(points);
  const geo = new T.TubeGeometry(curve, 14, 1, radial, false);
  const pos = geo.attributes.position;
  const ring = radial + 1;
  const center = new V();
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.min(14, Math.floor(i / ring));
    const t = seg / 14;
    curve.getPoint(t, center);
    const r = lerp(r0, r1, t);
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * r,
      center.y + (pos.getY(i) - center.y) * r,
      center.z + (pos.getZ(i) - center.z) * r,
    );
  }
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}
// 정점을 흔들어 바위·흙더미 실루엣을 만든다.
function roughen(geo, amount, seed = 1) {
  const rng = seededRng('rough' + seed);
  const pos = geo.attributes.position;
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(3)).join(',');
    if (!seen.has(key)) seen.set(key, [(rng() - 0.5) * amount, (rng() - 0.5) * amount, (rng() - 0.5) * amount]);
    const [dx, dy, dz] = seen.get(key);
    pos.setXYZ(i, pos.getX(i) + dx, pos.getY(i) + dy, pos.getZ(i) + dz);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- 대공 포대 (모래주머니 진지 + 큰 포신 + 잡도둑 조준수) ----------
function sandbagWall(mats, radius, arc, rows) {
  const geo = new T.CapsuleGeometry(0.34, 0.72, 4, 10);
  const perRow = Math.max(6, Math.floor((arc * radius) / 1.05));
  const inst = new T.InstancedMesh(geo, mats.burlap, perRow * rows);
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const rng = seededRng('sand' + radius + arc);
  let idx = 0;
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < perRow; i++) {
      const a = -arc / 2 + (i / (perRow - 1)) * arc + (row % 2) * 0.06;
      const r = radius + (rng() - 0.5) * 0.16;
      e.set(Math.PI / 2 + (rng() - 0.5) * 0.24, -a + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2);
      q.setFromEuler(e);
      m4.compose(
        new V(Math.sin(a) * r, 0.34 + row * 0.5, Math.cos(a) * r),
        q,
        new V(1, 1, 0.78).multiplyScalar(0.94 + rng() * 0.14),
      );
      inst.setMatrixAt(idx, m4);
      inst.setColorAt(idx, new T.Color().setHSL(0.09, 0.32, 0.42 + rng() * 0.16));
      idx++;
    }
  }
  inst.castShadow = true;
  inst.receiveShadow = true;
  return inst;
}
function crate(mats, size = 0.9) {
  const g = new T.Group();
  const body = box(mats.wood, size, size, size);
  body.position.y = size / 2;
  g.add(body);
  for (const s of [-1, 1]) {
    const band = box(mats.woodDark, size * 1.02, size * 0.14, size * 1.02);
    band.position.y = size / 2 + s * size * 0.34;
    g.add(band);
  }
  const cross = box(mats.woodDark, size * 1.02, size * 0.13, 0.05);
  cross.position.set(0, size / 2, size / 2 + 0.01);
  cross.rotation.z = 0.7;
  g.add(cross);
  return g;
}
function shellMesh(mats, scale = 1) {
  // 포탄: 황동 탄피 + 강철 탄두 (라테 프로파일)
  const g = new T.Group();
  const casing = lathe([[0.001, 0], [0.16, 0], [0.17, 0.08], [0.15, 0.52], [0.13, 0.62]], mats.brass, 16);
  const head = lathe([[0.13, 0.6], [0.145, 0.78], [0.11, 1.05], [0.045, 1.28], [0.001, 1.38]], mats.ironDark, 16);
  const band = new T.Mesh(new T.TorusGeometry(0.145, 0.028, 8, 18), mats.bronze);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.72;
  g.add(casing, head, band);
  g.scale.setScalar(scale);
  return g;
}
function flagPole(mats, height = 4.6) {
  const g = new T.Group();
  const pole = new T.Mesh(new T.CylinderGeometry(0.045, 0.065, height, 8), mats.woodDark);
  pole.position.y = height / 2;
  pole.castShadow = true;
  const knob = ball(mats.brass, 0.11);
  knob.position.y = height + 0.08;
  const flagGeo = new T.PlaneGeometry(1.7, 1.05, 10, 4);
  flagGeo.translate(0.87, 0, 0);
  const flag = new T.Mesh(flagGeo, mats.flag);
  flag.position.y = height - 0.62;
  flag.castShadow = true;
  g.add(pole, knob, flag);
  g.userData.flag = flag;
  return g;
}
function spokedWheel(mats, radius = 1.05) {
  const g = new T.Group();
  const rim = new T.Mesh(new T.TorusGeometry(radius, 0.11, 10, 28), mats.woodDark);
  const tyre = new T.Mesh(new T.TorusGeometry(radius + 0.09, 0.055, 8, 28), mats.ironDark);
  const hub = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.34, 14), mats.wood);
  hub.rotation.x = Math.PI / 2;
  g.add(rim, tyre, hub);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const spoke = new T.Mesh(new T.CylinderGeometry(0.045, 0.06, radius - 0.1, 7), mats.wood);
    spoke.position.set(Math.cos(a) * radius * 0.52, Math.sin(a) * radius * 0.52, 0);
    spoke.rotation.z = a - Math.PI / 2;
    spoke.castShadow = true;
    g.add(spoke);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}
// 포대 본체. 반환: { group, yawPivot, pitchPivot, muzzle(로컬 오프셋), flag }
function buildCannon(mats) {
  const g = new T.Group();
  // 흙·돌 플랫폼
  const platform = new T.Mesh(
    roughen(new T.CylinderGeometry(4.6, 5.6, 0.9, 20, 2), 0.34, 7),
    mats.dirt,
  );
  platform.position.y = 0.32;
  platform.receiveShadow = true;
  platform.castShadow = true;
  g.add(platform);
  const deck = new T.Mesh(new T.CylinderGeometry(3.4, 3.7, 0.34, 20), mats.wood);
  deck.position.y = 0.86;
  deck.receiveShadow = true;
  deck.castShadow = true;
  g.add(deck);
  // 앞쪽 모래주머니 반원 (포구가 향하는 +Z 쪽이 열려 있게 뒤·옆을 감싼다)
  const bags = sandbagWall(mats, 4.15, Math.PI * 1.25, 3);
  bags.rotation.y = Math.PI;
  bags.position.y = 0.55;
  g.add(bags);
  // 포가: 바퀴 + 차축 + 포미 다리
  const carriage = new T.Group();
  carriage.position.y = 1.03;
  g.add(carriage);
  for (const s of [-1, 1]) {
    const wheel = spokedWheel(mats, 1.08);
    wheel.position.set(s * 1.52, 1.08, -0.15);
    wheel.rotation.y = Math.PI / 2;
    carriage.add(wheel);
    const trail = box(mats.wood, 0.34, 0.42, 3.6);
    trail.position.set(s * 0.72, 0.52, -2.15);
    trail.rotation.x = 0.24;
    trail.rotation.y = -s * 0.13;
    carriage.add(trail);
    const spade = box(mats.ironDark, 0.7, 0.62, 0.12);
    spade.position.set(s * 1.0, 0.16, -3.85);
    spade.rotation.x = -0.5;
    carriage.add(spade);
  }
  const axle = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 3.3, 12), mats.ironDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 1.08, -0.15);
  carriage.add(axle);
  // 방패판 (곡면 + 리벳 + 붉은 줄무늬)
  const shieldGeo = new T.CylinderGeometry(2.5, 2.5, 2.1, 20, 1, true, -0.62, 1.24);
  const shield = new T.Mesh(shieldGeo, new T.MeshStandardMaterial({ map: materials().iron.map, roughness: 0.5, metalness: 0.65, side: T.DoubleSide }));
  shield.position.set(0, 1.75, -1.55);
  shield.rotation.x = -0.1;
  shield.castShadow = true;
  carriage.add(shield);
  const stripe = new T.Mesh(
    new T.CylinderGeometry(2.53, 2.53, 0.34, 20, 1, true, -0.62, 1.24),
    new T.MeshStandardMaterial({ color: 0xc9332b, roughness: 0.6, side: T.DoubleSide }),
  );
  stripe.position.copy(shield.position);
  stripe.position.y += 0.72;
  stripe.rotation.x = -0.1;
  carriage.add(stripe);
  // 포신 피벗 (요/피치) — 큰 포신이 하늘을 향한다
  const yawPivot = new T.Group();
  yawPivot.position.set(0, 2.05, -0.1);
  carriage.add(yawPivot);
  const trunnion = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 1.7, 14), mats.bronze);
  trunnion.rotation.z = Math.PI / 2;
  yawPivot.add(trunnion);
  for (const s of [-1, 1]) {
    const cheek = box(mats.iron, 0.3, 1.15, 1.9);
    cheek.position.set(s * 0.62, -0.42, -0.25);
    yawPivot.add(cheek);
    const handwheel = new T.Mesh(new T.TorusGeometry(0.42, 0.06, 8, 20), mats.ironDark);
    handwheel.position.set(s * 1.05, -0.55, -0.7);
    handwheel.rotation.y = Math.PI / 2;
    yawPivot.add(handwheel);
  }
  const pitchPivot = new T.Group();
  yawPivot.add(pitchPivot);
  // 포신 라테: 포미 → 굵은 약실 → 테이퍼 → 머즐브레이크 링
  const barrel = lathe(
    [
      [0.001, -1.55], [0.42, -1.55], [0.5, -1.3], [0.46, -0.7], [0.52, -0.35], [0.44, 0.1],
      [0.38, 1.1], [0.33, 2.3], [0.3, 3.3], [0.38, 3.62], [0.38, 3.95], [0.3, 4.12], [0.3, 4.42], [0.001, 4.42],
    ],
    mats.iron,
    26,
  );
  barrel.rotation.x = Math.PI / 2; // +Y 프로파일을 +Z로
  pitchPivot.add(barrel);
  for (const [z, r] of [[-0.35, 0.55], [1.15, 0.42], [3.78, 0.44]]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.07, 9, 24), mats.bronze);
    ring.position.z = z;
    ring.castShadow = true;
    pitchPivot.add(ring);
  }
  const breech = ball(mats.ironDark, 0.46, 1, 1, 0.8);
  breech.position.z = -1.68;
  pitchPivot.add(breech);
  const sight = box(mats.brass, 0.09, 0.5, 0.7);
  sight.position.set(-0.5, 0.52, 0.4);
  pitchPivot.add(sight);
  // 탄약 상자·포탄 더미·로프
  const crateA = crate(mats, 1.05);
  crateA.position.set(2.55, 1.0, -2.2);
  crateA.rotation.y = 0.4;
  const crateB = crate(mats, 0.9);
  crateB.position.set(2.7, 2.0, -2.15);
  crateB.rotation.y = -0.15;
  const crateC = crate(mats, 1.0);
  crateC.position.set(-2.7, 1.0, -1.9);
  crateC.rotation.y = -0.5;
  g.add(crateA, crateB, crateC);
  for (let i = 0; i < 5; i++) {
    const sh = shellMesh(mats, 0.92);
    sh.position.set(-2.35 + (i % 3) * 0.52, 1.02, -3.15 + Math.floor(i / 3) * 0.55);
    sh.rotation.z = (i % 2) * 0.06;
    g.add(sh);
  }
  const rope = new T.Mesh(new T.TorusGeometry(0.55, 0.13, 9, 22), mats.burlap);
  rope.rotation.x = Math.PI / 2;
  rope.position.set(2.9, 1.1, 0.9);
  rope.castShadow = true;
  g.add(rope);
  const flag = flagPole(mats, 5.4);
  flag.position.set(-3.6, 0.6, -3.2);
  g.add(flag);
  return { group: g, yawPivot, pitchPivot, muzzleLocal: new V(0, 0, 4.55), flag: flag.userData.flag, deckY: 1.03 };
}

// ---------- RPG 진지 (바위 위 잡도둑 + 큰 발사관) ----------
function buildRpgPost(mats) {
  const g = new T.Group();
  const rock = new T.Mesh(roughen(new T.IcosahedronGeometry(3.1, 1), 0.85, 21), mats.rock);
  rock.scale.set(1.25, 0.62, 1.1);
  rock.position.y = 0.55;
  rock.castShadow = true;
  rock.receiveShadow = true;
  g.add(rock);
  const rock2 = new T.Mesh(roughen(new T.IcosahedronGeometry(1.7, 1), 0.6, 33), mats.rock);
  rock2.scale.set(1.1, 0.7, 1);
  rock2.position.set(2.9, 0.3, -1.6);
  rock2.castShadow = true;
  g.add(rock2);
  const bags = sandbagWall(mats, 2.6, Math.PI * 0.95, 2);
  bags.rotation.y = Math.PI;
  bags.position.y = 1.15;
  g.add(bags);
  const crateA = crate(mats, 0.95);
  crateA.position.set(-2.5, 0.75, -1.7);
  crateA.rotation.y = 0.5;
  g.add(crateA);
  for (let i = 0; i < 3; i++) {
    const rocket = buildRocket(mats, 0.85);
    rocket.position.set(-2.45 + i * 0.42, 1.85, -1.75);
    rocket.rotation.x = -0.32;
    g.add(rocket);
  }
  const flag = flagPole(mats, 4.4);
  flag.position.set(3.1, 0.5, -2.6);
  g.add(flag);
  return { group: g, flag: flag.userData.flag, standY: 2.05 };
}
// RPG 발사관: 어깨에 메는 큰 튜브 + 탄두
function buildLauncher(mats) {
  const g = new T.Group(); // 원점 = 어깨, +Z = 발사 방향
  const tube = lathe(
    [
      [0.001, -1.35], [0.3, -1.35], [0.24, -1.12], [0.17, -0.7], [0.165, 0.55],
      [0.2, 0.95], [0.26, 1.18], [0.26, 1.32], [0.001, 1.32],
    ],
    mats.iron,
    20,
  );
  tube.rotation.x = Math.PI / 2;
  g.add(tube);
  for (const z of [-0.55, 0.35, 1.05]) {
    const grip = new T.Mesh(new T.TorusGeometry(0.19, 0.05, 8, 18), mats.woodDark);
    grip.position.z = z;
    g.add(grip);
  }
  const sightPost = box(mats.ironDark, 0.06, 0.34, 0.06);
  sightPost.position.set(0, 0.3, 0.75);
  const sightRing = new T.Mesh(new T.TorusGeometry(0.11, 0.03, 8, 16), mats.ironDark);
  sightRing.position.set(0, 0.5, 0.75);
  const handle = box(mats.woodDark, 0.09, 0.42, 0.12);
  handle.position.set(0, -0.32, 0.1);
  handle.rotation.x = 0.25;
  g.add(sightPost, sightRing, handle);
  const warhead = buildRocket(mats, 1);
  warhead.position.z = 1.3;
  warhead.rotation.x = Math.PI / 2;
  g.add(warhead);
  g.userData.warhead = warhead;
  return g;
}
// 로켓탄: 원뿔 탄두 + 몸통 + 날개 4장. +Y가 앞.
function buildRocket(mats, scale = 1) {
  const g = new T.Group();
  const body = lathe(
    [[0.001, -0.85], [0.15, -0.85], [0.16, -0.4], [0.17, 0.15], [0.24, 0.42], [0.2, 0.72], [0.09, 1.05], [0.001, 1.22]],
    mats.iron,
    18,
  );
  g.add(body);
  const tipBand = new T.Mesh(new T.TorusGeometry(0.21, 0.04, 8, 18), mats.red);
  tipBand.rotation.x = Math.PI / 2;
  tipBand.position.y = 0.55;
  g.add(tipBand);
  for (let i = 0; i < 4; i++) {
    const fin = box(mats.red, 0.04, 0.52, 0.34);
    const a = (i / 4) * Math.PI * 2 + 0.4;
    fin.position.set(Math.cos(a) * 0.26, -0.68, Math.sin(a) * 0.26);
    fin.rotation.y = -a;
    fin.rotation.x = 0.18;
    g.add(fin);
  }
  g.scale.setScalar(scale);
  return g;
}
function buildShellProjectile(mats) {
  const g = shellMesh(mats, 1.25);
  return g;
}

// ---------- 음식 창고 (거인이 노리는 마을 창고) ----------
function buildWarehouse(mats) {
  const g = new T.Group(); // 정면(문)은 +Z
  const W = 8.4, D = 6.4, H = 4.6;
  const base = box(mats.stone, W + 0.5, 0.9, D + 0.5);
  base.position.y = 0.45;
  g.add(base);
  const walls = box(mats.plaster, W, H, D);
  walls.position.y = 0.9 + H / 2;
  walls.receiveShadow = true;
  g.add(walls);
  // 목재 프레임
  for (const x of [-W / 2, -W / 6, W / 6, W / 2]) {
    const post = box(mats.woodDark, 0.34, H, 0.16);
    post.position.set(x, 0.9 + H / 2, D / 2 + 0.05);
    g.add(post);
  }
  for (const y of [1.1, 0.9 + H - 0.2]) {
    const beam = box(mats.woodDark, W + 0.2, 0.34, 0.16);
    beam.position.set(0, y, D / 2 + 0.05);
    g.add(beam);
  }
  // 큰 문구멍 + 어두운 실내 + 열린 문짝
  const doorway = box(new T.MeshStandardMaterial({ color: 0x241a12, roughness: 1 }), 3.6, 4.0, 0.3);
  doorway.position.set(0, 0.9 + 2.0, D / 2 + 0.02);
  g.add(doorway);
  for (const s of [-1, 1]) {
    const door = new T.Group();
    const panel = box(mats.wood, 1.75, 3.95, 0.14);
    panel.position.x = s * 0.88;
    door.add(panel);
    for (const y of [-1.3, 0, 1.3]) {
      const strap = box(mats.ironDark, 1.8, 0.16, 0.05);
      strap.position.set(s * 0.88, y, 0.1);
      door.add(strap);
    }
    door.position.set(s * 1.8, 0.9 + 2.0, D / 2 + 0.12);
    door.rotation.y = s * 2.25; // 활짝 열림
    g.add(door);
  }
  // 실내에 쌓인 자루 실루엣
  for (let i = 0; i < 5; i++) {
    const sack = ball(mats.burlap, 0.72, 1, 0.92, 0.9);
    sack.position.set(-1.3 + (i % 3) * 1.3, 1.45 + Math.floor(i / 3) * 1.05, D / 2 - 0.55);
    g.add(sack);
  }
  // 지붕: 짚 지붕 프리즘 + 용마루
  const roofShape = new T.Shape();
  roofShape.moveTo(-D / 2 - 0.9, 0);
  roofShape.lineTo(D / 2 + 0.9, 0);
  roofShape.lineTo(0, 2.9);
  roofShape.closePath();
  const roofGeo = new T.ExtrudeGeometry(roofShape, { depth: W + 1.4, bevelEnabled: false });
  roofGeo.translate(0, 0, -(W + 1.4) / 2);
  const roof = new T.Mesh(roofGeo, mats.thatch);
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 0.9 + H;
  roof.castShadow = true;
  g.add(roof);
  const ridge = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, W + 1.5, 10), mats.woodDark);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.y = 0.9 + H + 2.92;
  g.add(ridge);
  // 간판 (빵·사과 그림)
  const sign = box(mats.sign, 2.5, 1.7, 0.12);
  sign.position.set(0, 0.9 + H + 0.55, D / 2 + 0.75);
  sign.rotation.x = -0.12;
  g.add(sign);
  for (const s of [-1, 1]) {
    const strut = box(mats.woodDark, 0.12, 1.1, 0.12);
    strut.position.set(s * 1.0, 0.9 + H - 0.15, D / 2 + 0.55);
    strut.rotation.x = 0.5;
    g.add(strut);
  }
  // 창문 (따뜻한 빛)
  for (const s of [-1, 1]) {
    const win = box(
      new T.MeshStandardMaterial({ color: 0xffc266, emissive: 0xff9a3c, emissiveIntensity: 0.85, roughness: 0.4 }),
      1.0, 1.15, 0.1,
    );
    win.position.set(s * 3.1, 3.4, D / 2 + 0.06);
    g.add(win);
    const frameV = box(mats.woodDark, 0.09, 1.2, 0.06);
    frameV.position.set(s * 3.1, 3.4, D / 2 + 0.12);
    const frameH = box(mats.woodDark, 1.05, 0.09, 0.06);
    frameH.position.copy(frameV.position);
    g.add(frameV, frameH);
  }
  // 밖에 쌓인 음식: 호박 더미·사과 상자·치즈·빵·자루·통
  const foodPile = new T.Group();
  for (let i = 0; i < 7; i++) {
    const pumpkin = ball(mats.orange, rand(0.42, 0.62), 1, 0.82, 1);
    pumpkin.position.set(-4.9 + (i % 3) * 0.95 + rand(-0.15, 0.15), 0.42 + Math.floor(i / 3) * 0.72, 2.6 + rand(-0.3, 0.3));
    const stem = new T.Mesh(new T.CylinderGeometry(0.05, 0.09, 0.3, 7), mats.green);
    stem.position.copy(pumpkin.position);
    stem.position.y += 0.48;
    stem.rotation.z = 0.3;
    foodPile.add(pumpkin, stem);
  }
  for (let i = 0; i < 3; i++) {
    const c = crate(mats, 1.0);
    c.position.set(4.85, i === 2 ? 1.0 : 0, 2.2 + (i % 2) * 1.15);
    c.rotation.y = rand(-0.3, 0.3);
    foodPile.add(c);
    if (i < 2)
      for (let j = 0; j < 6; j++) {
        const apple = ball(mats.red, 0.17);
        apple.position.set(4.85 + rand(-0.32, 0.32), 1.08, 2.2 + (i % 2) * 1.15 + rand(-0.32, 0.32));
        foodPile.add(apple);
      }
  }
  const cheese = new T.Mesh(new T.CylinderGeometry(0.85, 0.85, 0.55, 22, 1, false, 0, Math.PI * 1.55), mats.cheese);
  cheese.position.set(3.4, 0.55, 4.3);
  cheese.rotation.y = 0.8;
  cheese.castShadow = true;
  foodPile.add(cheese);
  for (let i = 0; i < 4; i++) {
    const loaf = ball(mats.bread, 0.42, 1.5, 0.72, 0.9);
    loaf.position.set(-3.3 + (i % 2) * 0.95, 0.95 + Math.floor(i / 2) * 0.5, 4.35);
    loaf.rotation.y = rand(-0.4, 0.4);
    foodPile.add(loaf);
  }
  const table = box(mats.wood, 2.3, 0.14, 1.3);
  table.position.set(-2.85, 0.72, 4.35);
  foodPile.add(table);
  for (const [x, z] of [[-3.8, 3.85], [-1.9, 3.85], [-3.8, 4.85], [-1.9, 4.85]]) {
    const leg = box(mats.woodDark, 0.14, 0.72, 0.14);
    leg.position.set(x, 0.36, z);
    foodPile.add(leg);
  }
  for (let i = 0; i < 3; i++) {
    const barrel = lathe([[0.001, 0], [0.52, 0], [0.66, 0.55], [0.66, 0.95], [0.52, 1.45], [0.001, 1.45]], mats.wood, 18);
    barrel.position.set(5.6, 0, -0.6 + i * 1.55);
    foodPile.add(barrel);
    for (const y of [0.35, 1.12]) {
      const hoop = new T.Mesh(new T.TorusGeometry(0.65, 0.04, 7, 20), mats.ironDark);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(5.6, y, -0.6 + i * 1.55);
      foodPile.add(hoop);
    }
  }
  g.add(foodPile);
  g.userData.foodPile = foodPile;
  g.userData.doorLocal = new V(0, 2.6, D / 2 + 0.4);
  return g;
}

// ---------- 거인: 유저 래그돌 문법의 확대형 ----------
// 타원 몸통(큰 배)·둥근 머리·먹눈·붉은 스카프 밴드, 관절 볼을 잇는
// 타원 스팬 팔다리. 사람과 같은 형태 문법이고 비율(배·긴 팔)만 거인이다.
// 몸통 그룹 원점 = 골반. +Z 정면, +Y 위. 키 약 14m 기준 치수.
const giantOvalGeo = new T.SphereGeometry(1, 24, 17);
function giantOval(parent, material, x, y, z, rx, ry, rz) {
  const mesh = new T.Mesh(giantOvalGeo, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
function giantSpan(parent, material, a, b, width) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mesh = new T.Mesh(giantOvalGeo, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.scale.set(width, len * 0.5 + width * 0.55, width);
  mesh.quaternion.setFromUnitVectors(up, dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
function buildGiantTorso(mats) {
  const g = new T.Group();
  // 골반→배→가슴 타원 스팬 (유저 몸통의 확대, 배가 크게 부풀었다)
  giantSpan(g, mats.ivory, new V(0, -0.7, 0), new V(0, 3.3, 0.15), 1.95);
  giantOval(g, mats.trousers, 0, -1.55, 0, 2.25, 1.55, 1.95); // 바지 골반
  const belly = giantOval(g, mats.ivory, 0, 0.95, 0.35, 2.98, 3.05, 2.62);
  giantOval(g, mats.ivory, 0, 3.35, 0.15, 2.32, 2.85, 2.02); // 가슴
  giantOval(g, mats.skinDark, 0, 0.5, 2.86, 0.2, 0.24, 0.14); // 배꼽
  // 조끼: 어깨·등을 감싸는 이끼색 타원 밴드 (앞은 배가 드러난다)
  giantOval(g, mats.cloth, 0, 4.15, -0.55, 2.55, 1.5, 1.95);
  giantOval(g, mats.cloth, -2.15, 3.1, -0.35, 0.95, 1.9, 1.35);
  giantOval(g, mats.cloth, 2.15, 3.1, -0.35, 0.95, 1.9, 1.35);
  // 붉은 스카프 밴드 + 매듭 (유저와 같은 표식)
  giantOval(g, mats.red, 0, 4.78, 0.25, 1.62, 0.58, 1.42);
  giantOval(g, mats.red, 0.72, 4.55, 1.55, 0.55, 0.52, 0.55);
  giantSpan(g, mats.red, new V(0.85, 4.4, 1.5), new V(1.25, 3.1, 1.95), 0.34);
  // 벨트 타원 밴드 + 버클 + 자루·로프
  giantOval(g, mats.leather, 0, -0.72, 0.18, 2.72, 0.52, 2.38);
  giantOval(g, mats.brass, 0, -0.72, 2.5, 0.52, 0.44, 0.2);
  giantOval(g, mats.burlap, 2.45, -1.7, 1.2, 0.82, 0.95, 0.72);
  giantOval(g, mats.burlap, 2.45, -0.85, 1.2, 0.42, 0.42, 0.4);
  giantOval(g, mats.burlap, -2.6, -1.35, 0.95, 0.68, 0.68, 0.3);
  g.userData.belly = belly;
  return g;
}
function buildGiantHead(mats) {
  const g = new T.Group(); // 원점 = 머리 중심, +Z 정면
  giantOval(g, mats.ivory, 0, 0, 0, 1.62, 1.49, 1.62); // 세로 0.92 (태권도 비율)
  // 블룸 태권도 눈: 표면 밖으로 튀어나온 큰 흰자 + 먹 동공, 처진 눈썹
  const eyes = [];
  for (const s of [-1, 1]) {
    const white = giantOval(g, mats.white, s * 0.63, 0.1, 1.3, 0.64, 0.68, 0.64);
    const pupil = giantOval(g, mats.ink, s * 0.63, 0.1, 1.82, 0.185, 0.2, 0.185);
    eyes.push({ white, pupil, side: s });
    giantSpan(g, mats.hair, new V(s * 0.16, 0.95, 1.42), new V(s * 1.1, 0.66, 1.2), 0.16);
    giantOval(g, mats.ivory, s * 1.6, -0.15, -0.12, 0.27, 0.4, 0.38); // 납작한 귀
  }
  g.userData.eyes = eyes;
  // 입: 어두운 타원 + 턱 타원 (먹을 때 벌어진다)
  giantOval(g, mats.mouth, 0, -0.92, 1.22, 0.74, 0.44, 0.52);
  const jaw = new T.Group();
  jaw.position.set(0, -0.78, 0.5);
  giantOval(jaw, mats.ivory, 0, -0.58, 0.68, 1.08, 0.64, 0.98);
  giantOval(jaw, mats.tongue, 0, -0.34, 0.95, 0.58, 0.24, 0.68);
  g.add(jaw);
  // 머리털 타원 뭉치 + 상투 + 붉은 밴드
  const rng = seededRng('giant-hair');
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI * 1.45 - Math.PI * 0.22;
    giantOval(
      g, mats.hair,
      Math.sin(a) * 1.38, 0.95 - rng() * 0.5, -Math.cos(a) * 1.32,
      0.52, 0.78 + rng() * 0.4, 0.52,
    );
  }
  giantOval(g, mats.hair, 0, 1.82, -0.38, 0.56, 0.52, 0.56);
  giantOval(g, mats.red, 0, 1.5, -0.36, 0.5, 0.2, 0.5);
  g.userData.jaw = jaw;
  return g;
}
function buildGiantHand(mats, side) {
  const g = new T.Group(); // 원점 = 손목, +Z 손가락 방향
  // 유저 손 타원의 확대형 + 엄지 타원
  giantOval(g, mats.ivory, 0, 0, 0.72, 1.08, 0.76, 1.42);
  giantOval(g, mats.ivory, side * 1.02, -0.12, 0.95, 0.42, 0.42, 0.78);
  giantOval(g, mats.ivory, 0, 0.32, 1.72, 0.92, 0.5, 0.62); // 손가락 마디 뭉치
  return g;
}
function buildGiantFoot(mats) {
  const g = new T.Group(); // 원점 = 발목, +Z 발가락
  giantOval(g, mats.ivory, 0, -0.42, 0.72, 0.98, 0.54, 1.78);
  giantSpan(g, mats.ivory, new V(0, -0.55, 1.7), new V(0, -0.68, 2.62), 0.62);
  giantOval(g, mats.ivory, 0, -0.3, -0.78, 0.72, 0.66, 0.72); // 뒤꿈치
  return g;
}
// 거인 파츠 본 모델은 Blender GLB(skybound/models/giant-*.glb, 원본
// tools/blender/giant_models.py). 위 절차 빌더는 GLB 로드 실패 시 폴백.
const giantTemplates = new Map();
export function giantModelsLoaded() {
  return giantTemplates.size;
}
export async function preloadGiantModels() {
  if (typeof document === 'undefined') return 0;
  const loader = new GLTFLoader();
  const ids = ['giant-torso', 'giant-head', 'giant-hand-l', 'giant-hand-r', 'giant-foot'];
  await Promise.allSettled(
    ids.map(async (id) => {
      const gltf = await loader.loadAsync('models/' + id + '.glb');
      gltf.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      giantTemplates.set(id, gltf.scene);
    }),
  );
  if (giantTemplates.size < ids.length)
    console.warn('거인 GLB 일부 로드 실패, 절차 메시 폴백:', ids.length - giantTemplates.size);
  return giantTemplates.size;
}
function giantPart(id, fallback) {
  const template = giantTemplates.get(id);
  if (!template) return fallback();
  const part = template.clone(true);
  part.traverse((o) => {
    if (o.isMesh) o.material = o.material.clone();
  });
  return part;
}
// GLB/폴백 공통: 머리에서 눈·턱 노드를 찾아 표정 애니메이션 기준값을 잡는다.
function bindGiantFace(head) {
  const eyes = [];
  for (const [tag, side] of [['L', -1], ['R', 1]]) {
    const white = head.getObjectByName('eyeWhite' + tag);
    const pupil = head.getObjectByName('pupil' + tag);
    if (white && pupil)
      eyes.push({
        white, pupil, side,
        whiteScale: white.scale.clone(), whitePos: white.position.clone(),
        pupilScale: pupil.scale.clone(), pupilPos: pupil.position.clone(),
      });
  }
  if (eyes.length) head.userData.eyes = eyes;
  const jaw = head.getObjectByName('jaw');
  if (jaw) head.userData.jaw = jaw;
  return head;
}

function buildFoodItem(mats, kind) {
  const g = new T.Group();
  if (kind === 'pumpkin') {
    const body = ball(mats.orange, 0.85, 1, 0.84, 1);
    const stem = new T.Mesh(new T.CylinderGeometry(0.09, 0.15, 0.5, 8), mats.green);
    stem.position.y = 0.8;
    stem.rotation.z = 0.35;
    g.add(body, stem);
  } else if (kind === 'sack') {
    const body = ball(mats.burlap, 0.9, 1, 1.05, 0.9);
    const neck = new T.Mesh(new T.CylinderGeometry(0.32, 0.52, 0.6, 12), mats.burlap);
    neck.position.y = 0.95;
    g.add(body, neck);
  } else if (kind === 'bread') {
    const loaf = ball(mats.bread, 0.8, 1.6, 0.75, 0.95);
    g.add(loaf);
  } else {
    const wheel = new T.Mesh(new T.CylinderGeometry(0.9, 0.9, 0.55, 22), mats.cheese);
    wheel.rotation.x = Math.PI / 2;
    wheel.castShadow = true;
    g.add(wheel);
  }
  return g;
}

// ---------- 위협 시스템 ----------
export class Threats {
  constructor(scene, journey, sfx, hooks) {
    this.scene = scene;
    this.journey = journey;
    this.sfx = sfx;
    this.hooks = hooks; // { makePerson, animatePerson, combat }
    this.mats = materials();
    this.sites = [];
    this.shells = [];
    this.particles = [];
    this.legRef = null;
    this.warning = 0; // HUD 예고 표시 0~1
    this.boss = null;
    this.warehouse = null;
    this.playerInvuln = 0;
    this.plainMsgAt = -9;
    this.time = 0;
    this.lastFireAt = -9;
    this.debug = {
      aaPlanned: 0, aaTelegraphs: 0, aaFires: 0, aaHits: 0, aaNearMisses: 0,
      aaExplosions: 0, bossSpawned: 0, bossImpacts: 0, bossDamage: 0, bossPlainBlocked: 0,
      bossPlayerHits: 0, bossDefeated: 0, bossEats: 0, lastImpact: null,
    };
    // 예고 마커 (예측 지점 링 + 조준선)
    this.marker = new T.Group();
    const ring = new T.Mesh(
      new T.TorusGeometry(2.6, 0.14, 8, 36),
      new T.MeshBasicMaterial({ color: 0xff4030, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    const ring2 = new T.Mesh(
      new T.TorusGeometry(1.5, 0.1, 8, 28),
      new T.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    ring2.rotation.x = Math.PI / 2;
    this.marker.add(ring, ring2);
    this.marker.visible = false;
    scene.add(this.marker);
    const lineGeo = new T.BufferGeometry().setFromPoints([new V(), new V()]);
    this.aimLine = new T.Line(
      lineGeo,
      new T.LineDashedMaterial({ color: 0xff5040, dashSize: 3.2, gapSize: 2.2, transparent: true, opacity: 0.75 }),
    );
    this.aimLine.frustumCulled = false;
    this.aimLine.visible = false;
    scene.add(this.aimLine);
  }
  get bossActive() {
    return !!this.boss && this.boss.state !== 'gone';
  }
  get bossRatio() {
    return this.boss ? clamp(this.boss.hp / this.boss.maxHp, 0, 1) : 0;
  }
  get cameraPull() {
    if (!this.bossActive) return 0;
    const d = this.journey.f.p.distanceTo(this.boss.root);
    return clamp(14 - d * 0.16, 0, 7.5);
  }

  // ===== 대공 배치: 중간 경로 + 생성 알고리즘 =====
  // 가중치 확률: 짐 가치(raid 가중치)와 거리에 비례해 포대 수가 는다.
  aaExpected(cargo, distance) {
    return (distance / 280) * (0.55 + cargo.raid * 0.75);
  }
  planLeg() {
    this.clearSites();
    const { leg, cargo, score } = this.journey;
    this.legRef = leg;
    const rng = seededRng(leg.from.id + '>' + leg.to.id + ':' + score + ':' + cargo.id);
    const expected = this.aaExpected(cargo, leg.distance);
    let count = Math.floor(expected) + (rng() < expected % 1 ? 1 : 0);
    count = Math.min(5, count);
    const from = new V(leg.from.x, 0, leg.from.z);
    const to = new V(leg.to.x, 0, leg.to.z);
    const dir = to.clone().sub(from);
    const len = dir.length();
    dir.normalize();
    const side = new V(-dir.z, 0, dir.x);
    for (let i = 0; i < count; i++) {
      // 중간 경로 구간(양 마을 근처 제외)에 고르게 흩뿌린다.
      const t = count === 1 ? 0.38 + rng() * 0.3 : 0.24 + (0.58 * (i + 0.5 + (rng() - 0.5) * 0.7)) / count;
      const nominal = from.clone().addScaledVector(dir, len * t);
      const spot = this.pickSiteSpot(nominal, side, rng);
      if (!spot) continue;
      this.sites.push({
        kind: rng() < 0.55 ? 'cannon' : 'rpg',
        pos: spot,
        built: null,
        state: 'idle',
        cooldown: rand(0.5, 2),
        teleT: 0,
        aimPoint: new V(),
        seed: rng() * 10,
        fired: 0,
      });
    }
    this.debug.aaPlanned = this.sites.length;
  }
  // 후보지를 여럿 뽑아 경사·물·건물·경로 거리·고도 이점으로 채점한다.
  pickSiteSpot(nominal, side, rng) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 42; i++) {
      const lateral = (14 + rng() * 52) * (rng() < 0.5 ? -1 : 1);
      const along = (rng() - 0.5) * 90;
      const x = nominal.x + side.x * lateral + -side.z * along;
      const z = nominal.z + side.z * lateral + side.x * along;
      const y = floorAt(x, z);
      if (waterAt(x, z) > solidAtPoint(x, z) + 0.05) continue;
      if (wallAt(x, z, y) || reserved(x, z, 7)) continue;
      const slope =
        Math.abs(floorAt(x + 5, z) - floorAt(x - 5, z)) + Math.abs(floorAt(x, z + 5) - floorAt(x, z - 5));
      if (slope > 9) continue;
      const pathDist = Math.abs(lateral);
      const score =
        -slope * 1.6 -
        Math.abs(pathDist - 34) * 0.22 +
        clamp(y - floorAt(nominal.x, nominal.z), -8, 14) * 0.55 +
        rng() * 3;
      if (score > bestScore) {
        bestScore = score;
        best = new V(x, y, z);
      }
    }
    return best;
  }
  clearSites() {
    for (const site of this.sites) if (site.built) this.scene.remove(site.built.group);
    this.sites = [];
    for (const shell of this.shells) this.scene.remove(shell.mesh);
    this.shells = [];
    this.marker.visible = false;
    this.aimLine.visible = false;
    this.warning = 0;
  }
  buildSite(site) {
    const mats = this.mats;
    const { makePerson } = this.hooks;
    let built;
    if (site.kind === 'cannon') {
      const cannon = buildCannon(mats);
      const operator = makePerson({ clothes: 0x3a3f52, mask: true, scale: 1.02 });
      operator.group.position.set(-1.55, cannon.deckY, -2.5);
      const loader = makePerson({ clothes: 0x44523c, mask: true, scale: 0.96 });
      loader.group.position.set(2.1, cannon.deckY, -3.3);
      cannon.group.add(operator.group, loader.group);
      built = { ...cannon, operator, loader, muzzle: new V() };
    } else {
      const post = buildRpgPost(mats);
      const operator = makePerson({ clothes: 0x3a3f52, mask: true, scale: 1.04 });
      operator.group.position.set(0, post.standY, 0);
      const launcher = buildLauncher(mats);
      launcher.position.set(0.34, 1.62, 0.1);
      const aimPivot = new T.Group();
      aimPivot.position.set(0, post.standY, 0);
      aimPivot.add(launcher);
      post.group.add(operator.group, aimPivot);
      built = { ...post, operator, aimPivot, launcher, muzzle: new V() };
    }
    built.group.position.copy(site.pos);
    // 처음엔 경로 쪽(마을 방향)을 보고 있다.
    const to = this.journey.leg.to;
    built.group.rotation.y = Math.atan2(to.x - site.pos.x, to.z - site.pos.z);
    this.scene.add(built.group);
    site.built = built;
  }
  // 검수 훅: 플레이어 앞쪽에 포대를 강제 배치한다.
  forceAA(kind = 'cannon', ahead = 46, lateral = 16) {
    const f = this.journey.f;
    const pos = f.p
      .clone()
      .addScaledVector(f.forward, ahead)
      .addScaledVector(f.right, lateral);
    pos.y = floorAt(pos.x, pos.z);
    const site = {
      kind, pos, built: null, state: 'idle', cooldown: 0, teleT: 0,
      aimPoint: new V(), seed: Math.random() * 10, fired: 0, forced: true,
    };
    this.sites.push(site);
    this.buildSite(site);
    return site;
  }
  // 예측 지점: 포탄 비행시간 동안의 플레이어 이동(중력 포함)을 반복 계산.
  predictPoint(origin, speed) {
    const f = this.journey.f;
    const center = f.p.clone();
    center.y += 1.05;
    let t = center.distanceTo(origin) / speed;
    const target = new V();
    for (let i = 0; i < 5; i++) {
      target.copy(center).addScaledVector(f.v, t);
      target.y -= 0.5 * 25 * t * t * 0.92; // 항력을 감안한 낙하 근사
      const groundY = floorAt(target.x, target.z) + 1.2;
      if (target.y < groundY) target.y = groundY;
      t = target.distanceTo(origin) / speed;
    }
    return { target, flight: t };
  }
  muzzleWorld(site) {
    const b = site.built;
    if (site.kind === 'cannon') {
      b.pitchPivot.updateWorldMatrix(true, false);
      return b.pitchPivot.localToWorld(b.muzzleLocal.clone());
    }
    b.launcher.updateWorldMatrix(true, false);
    return b.launcher.localToWorld(new V(0, 0, 1.45));
  }
  aimSiteAt(site, point) {
    const b = site.built;
    const local = b.group.worldToLocal(point.clone());
    if (site.kind === 'cannon') {
      const pivotY = 1.03 + 2.05;
      const dx = local.x;
      const dz = local.z + 0.1;
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(local.y - pivotY, Math.hypot(dx, dz));
      b.yawPivot.rotation.y += (yaw - b.yawPivot.rotation.y) * 0.35;
      b.pitchPivot.rotation.x += (-clamp(pitch, -0.12, 1.25) - b.pitchPivot.rotation.x) * 0.35;
      // 조준수: 포신 옆에서 하늘을 올려다보며 팔을 든다
      b.operator.group.rotation.y = yaw;
      b.operator.armR.rotation.x = -2.5;
      b.operator.armL.rotation.x = -0.7;
      if (b.operator.foreR) b.operator.foreR.rotation.x = -0.55;
      if (b.operator.foreL) b.operator.foreL.rotation.x = -0.9;
      b.operator.head.rotation.x = -clamp(pitch, 0, 1) * 0.7;
      if (b.loader) {
        b.loader.group.rotation.y = yaw + 0.5;
        b.loader.armR.rotation.x = -1.9;
        b.loader.armL.rotation.x = -1.9;
      }
    } else {
      const dx = local.x;
      const dz = local.z;
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(local.y - (b.standY + 1.62), Math.hypot(dx, dz));
      b.operator.group.rotation.y = yaw;
      b.aimPivot.rotation.y = yaw;
      b.launcher.rotation.x = -clamp(pitch, -0.15, 1.2);
      b.operator.armR.rotation.x = -1.35 - clamp(pitch, 0, 1) * 0.8;
      b.operator.armL.rotation.x = -1.7 - clamp(pitch, 0, 1) * 0.8;
      if (b.operator.foreR) b.operator.foreR.rotation.x = -0.35;
      if (b.operator.foreL) b.operator.foreL.rotation.x = -0.55;
      b.operator.head.rotation.x = -clamp(pitch, 0, 1) * 0.55;
      b.operator.legL.rotation.x = -0.85; // 무릎 꿇은 자세
      b.operator.legR.rotation.x = 0.55;
      if (b.operator.shinL) b.operator.shinL.rotation.x = 1.5;
      if (b.operator.shinR) b.operator.shinR.rotation.x = 0.25;
      b.operator.group.position.y = b.standY - 0.34;
    }
  }
  startTelegraph(site) {
    site.state = 'telegraph';
    site.teleT = site.kind === 'cannon' ? 1.05 : 0.9;
    site.beeps = 0;
    this.debug.aaTelegraphs++;
    this.journey.message('대공 포격 예고! 궤도를 바꾸세요', 1.15, 'damage');
  }
  fireSite(site) {
    const origin = this.muzzleWorld(site);
    const speed = site.kind === 'cannon' ? 108 : 62;
    const { target, flight } = this.predictPoint(origin, site.kind === 'cannon' ? 108 : 86);
    // 조준 오차: 예측 지점 근처에 흩어진다(예고 마커가 실제 착탄점을 보여준다).
    target.x += rand(-1.9, 1.9);
    target.y += rand(-1.8, 1.8);
    target.z += rand(-1.9, 1.9);
    const vel = target.clone().sub(origin).divideScalar(Math.max(0.12, flight));
    let mesh;
    if (site.kind === 'cannon') {
      mesh = buildShellProjectile(this.mats);
      vel.y += 0.5 * 6.5 * flight; // 포탄 중력 보상
    } else {
      mesh = buildRocket(this.mats, 1.35);
      if (site.built.launcher?.userData.warhead) site.built.launcher.userData.warhead.visible = false;
      setTimeout(() => {
        if (site.built?.launcher?.userData.warhead) site.built.launcher.userData.warhead.visible = true;
      }, 2600);
    }
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(up, vel.clone().normalize());
    this.scene.add(mesh);
    this.shells.push({
      mesh, vel, kind: site.kind, life: 5, trailT: 0, nearWarned: false,
      accel: site.kind === 'rpg' ? 46 : 0,
    });
    // 발사 연출: 섬광·연기·후폭풍·포신 반동
    this.puff(origin, 0xffd98a, 7, 5.5, 0.5, 0.32);
    this.puff(origin.clone().addScaledVector(vel.clone().normalize(), 2.2), 0xf2ede2, 10, 3.2, 1.15, 0.85);
    if (site.kind === 'rpg') {
      const back = origin.clone().addScaledVector(vel.clone().normalize(), -3.4);
      this.puff(back, 0xe8e2d2, 12, 4.2, 1.3, 1.0);
      this.sfx.rocket();
    } else {
      this.sfx.cannon();
      site.recoil = 1;
    }
    site.state = 'idle';
    site.cooldown = rand(4.6, 7.2);
    site.fired++;
    this.lastFireAt = this.time;
    this.debug.aaFires++;
    this.marker.visible = false;
    this.aimLine.visible = false;
  }
  explodeShell(shell, at, directDist) {
    this.debug.aaExplosions++;
    const f = this.journey.f;
    const center = f.p.clone();
    center.y += 1.05;
    const dist = directDist ?? center.distanceTo(at);
    this.puff(at, 0xffb03c, 16, 10, 0.55, 0.5);
    this.puff(at, 0x5a5348, 12, 5, 1.5, 0.95);
    this.hooks.combat.burst(at, [0xffd23c, 0xff7a2e, 0x8a8378], 16, 9);
    this.sfx.blast(dist < 6);
    if (dist < 4.6 && this.playerInvuln <= 0 && !this.journey.failed && this.journey.phase !== 'deliver') {
      const dmg = Math.round(lerp(14, 5, clamp(dist / 4.6, 0, 1)));
      const dir = center.clone().sub(at);
      if (dir.lengthSq() < 0.01) dir.set(rand(-1, 1), 0.6, rand(-1, 1));
      dir.normalize();
      dir.y += 0.38;
      dir.normalize();
      const impulse = lerp(27, 15, clamp(dist / 4.6, 0, 1));
      // 궤도 흔들림: 실제 속도 충격 + 조향 교란
      f.v.addScaledVector(dir, impulse);
      f.steering.add(new V(rand(-13, 13), rand(-4, 7), rand(-13, 13)));
      if (!f.grounded) f.grounded = false;
      this.playerInvuln = 0.8;
      this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.95);
      this.debug.aaHits++;
      this.journey.hurt(dmg);
      this.journey.message('대공 피격 −' + dmg + ' · 궤도가 흔들린다', 1.5, 'damage');
    } else if (dist < 11) {
      this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.34);
      if (!shell.nearWarned) {
        shell.nearWarned = true;
        this.debug.aaNearMisses++;
      }
    }
  }
  updateAA(dt) {
    const f = this.journey.f;
    const j = this.journey;
    let warning = 0;
    for (const site of this.sites) {
      const dist = f.p.distanceTo(site.pos);
      if (!site.built && dist < 330) this.buildSite(site);
      if (site.built && dist > 460 && !site.forced) {
        this.scene.remove(site.built.group);
        site.built = null;
        site.state = 'idle';
        continue;
      }
      if (!site.built) continue;
      const b = site.built;
      // 깃발 펄럭임
      if (b.flag) {
        const pos = b.flag.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          pos.setZ(i, Math.sin(this.time * 7 + x * 3.2 + site.seed) * 0.14 * (x / 1.7));
        }
        pos.needsUpdate = true;
        b.flag.rotation.y = Math.sin(this.time * 0.9 + site.seed) * 0.35;
      }
      if (site.recoil > 0) {
        site.recoil = Math.max(0, site.recoil - dt * 3.2);
        if (b.pitchPivot) b.pitchPivot.position.z = -site.recoil * 0.55;
      }
      site.cooldown -= dt;
      const playerAirborne = !f.grounded && f.v.length() > 13;
      const inRange = dist < 225 && dist > 16;
      if (site.state === 'idle') {
        // 평소엔 플레이어 쪽을 경계하며 조준한다.
        if (dist < 300) this.aimSiteAt(site, f.p.clone().add(new V(0, 6, 0)));
        if (
          j.phase === 'travel' && !j.failed && playerAirborne && inRange &&
          site.cooldown <= 0 && this.time - this.lastFireAt > 1.1 && !this.sites.some((x) => x.state === 'telegraph')
        ) {
          this.startTelegraph(site);
        }
      } else if (site.state === 'telegraph') {
        site.teleT -= dt;
        const origin = this.muzzleWorld(site);
        const { target } = this.predictPoint(origin, site.kind === 'cannon' ? 108 : 86);
        site.aimPoint.copy(target);
        this.aimSiteAt(site, target);
        // 예고: 예측 지점 마커 + 조준선 + 가속 비프
        warning = 1;
        this.marker.visible = true;
        this.marker.position.copy(target);
        const pulse = 1 + Math.sin(this.time * 16) * 0.16;
        this.marker.scale.setScalar(pulse);
        this.marker.rotation.y += dt * 2.4;
        this.marker.children[0].rotation.x += dt * 3.1;
        const pts = this.aimLine.geometry.attributes.position;
        pts.setXYZ(0, origin.x, origin.y, origin.z);
        pts.setXYZ(1, target.x, target.y, target.z);
        pts.needsUpdate = true;
        this.aimLine.computeLineDistances();
        this.aimLine.visible = true;
        const beepAt = site.kind === 'cannon' ? [0.75, 0.45, 0.2] : [0.62, 0.36, 0.15];
        if (site.beeps < beepAt.length && site.teleT < beepAt[site.beeps]) {
          this.sfx.warnBeep(site.beeps);
          site.beeps++;
        }
        if (!playerAirborne || dist > 280) {
          site.state = 'idle';
          site.cooldown = 1.2;
          this.marker.visible = false;
          this.aimLine.visible = false;
        } else if (site.teleT <= 0) {
          this.fireSite(site);
        }
      }
    }
    this.warning = warning;
    // 포탄 물리: 발사 후엔 추적 없이 관성+중력(로켓은 추진 가속만)
    const center = f.p.clone();
    center.y += 1.05;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const shell = this.shells[i];
      shell.life -= dt;
      const prev = shell.mesh.position.clone();
      if (shell.kind === 'cannon') shell.vel.y -= 6.5 * dt;
      else if (shell.accel > 0) {
        shell.vel.addScaledVector(shell.vel.clone().normalize(), shell.accel * dt);
        shell.accel = Math.max(0, shell.accel - dt * 30);
      }
      shell.mesh.position.addScaledVector(shell.vel, dt);
      shell.mesh.quaternion.setFromUnitVectors(up, shell.vel.clone().normalize());
      shell.trailT -= dt;
      if (shell.trailT <= 0) {
        shell.trailT = 0.045;
        this.puff(shell.mesh.position, shell.kind === 'rpg' ? 0xf4efe4 : 0xd8d2c4, 1, 0.7, 0.85, shell.kind === 'rpg' ? 0.62 : 0.4);
      }
      // 선분-플레이어 최근접 거리로 근접 신관 판정
      const seg = shell.mesh.position.clone().sub(prev);
      const segLen2 = seg.lengthSq() || 1;
      const tt = clamp(center.clone().sub(prev).dot(seg) / segLen2, 0, 1);
      const closest = prev.clone().addScaledVector(seg, tt);
      const distToPlayer = closest.distanceTo(center);
      let remove = shell.life <= 0;
      if (distToPlayer < 3.6) {
        this.explodeShell(shell, closest, distToPlayer);
        remove = true;
      } else if (shell.mesh.position.y <= floorAt(shell.mesh.position.x, shell.mesh.position.z) + 0.25) {
        this.explodeShell(shell, shell.mesh.position.clone());
        remove = true;
      } else if (!shell.nearWarned && distToPlayer < 9 && shell.vel.dot(center.clone().sub(shell.mesh.position)) < 0) {
        shell.nearWarned = true;
        this.debug.aaNearMisses++;
        this.sfx.whoosh(1.6);
        this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.3);
      }
      if (remove) {
        this.scene.remove(shell.mesh);
        this.shells.splice(i, 1);
      }
    }
  }
  // 연기·섬광 입자 풀
  puff(pos, color, n, speed, life, size) {
    for (let i = 0; i < n; i++) {
      let p = this.particles.find((q) => q.life <= 0);
      if (!p) {
        if (this.particles.length > 220) return;
        const mesh = new T.Mesh(
          new T.SphereGeometry(1, 10, 8),
          new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        this.scene.add(mesh);
        p = { mesh, vel: new V(), life: 0, maxLife: 1, size: 1 };
        this.particles.push(p);
      }
      p.mesh.visible = true;
      p.mesh.material.color.setHex(color);
      p.mesh.material.opacity = 0.55;
      p.mesh.position.copy(pos).add(new V(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)));
      p.vel.set(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.35, 1));
      p.life = p.maxLife = life * rand(0.7, 1.25);
      p.size = size * rand(0.7, 1.3);
    }
  }
  updateParticles(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.vel.multiplyScalar(Math.exp(-2.2 * dt));
      p.vel.y += dt * 1.6;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(p.size * (0.55 + t * 1.5));
      p.mesh.material.opacity = 0.55 * (1 - t);
    }
  }

  // ===== 거인 보스 =====
  clearBoss(removeWarehouse = true) {
    if (this.boss) {
      this.scene.remove(this.boss.group);
      for (const rock of this.boss.rocks) this.scene.remove(rock.mesh);
      this.boss = null;
    }
    if (removeWarehouse && this.warehouse) {
      this.scene.remove(this.warehouse);
      this.warehouse = null;
    }
  }
  // 평평하고 물·건물이 없는 터를 후보 채점으로 고른다.
  pickOpenSpot(center, rMin, rMax, preferAngle = null, rng = Math.random) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 64; i++) {
      const a = preferAngle === null ? rng() * Math.PI * 2 : preferAngle + (rng() - 0.5) * 1.7;
      const r = rMin + rng() * (rMax - rMin);
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = floorAt(x, z);
      if (waterAt(x, z) > solidAtPoint(x, z) + 0.05) continue;
      if (wallAt(x, z, y) || reserved(x, z, 9)) continue;
      const slope =
        Math.abs(floorAt(x + 7, z) - floorAt(x - 7, z)) + Math.abs(floorAt(x, z + 7) - floorAt(x, z - 7));
      if (slope > 10) continue;
      const score = -slope * 1.8 - Math.abs(r - (rMin + rMax) / 2) * 0.08 + rng() * 2.5;
      if (score > bestScore) {
        bestScore = score;
        best = new V(x, y, z);
      }
    }
    return best;
  }
  spawnBoss(village) {
    this.clearBoss(true);
    const mats = {
      ...this.mats,
      skin: this.mats.skin.clone(),
      ivory: this.mats.ivory.clone(),
      cloth: this.mats.cloth.clone(),
      trousers: this.mats.trousers.clone(),
    };
    // 음식 창고: 마을 가장자리 평평한 터, 문은 마을 밖(거인이 오는 쪽)을 향한다.
    const whSpot = this.pickOpenSpot(village, 13, 27) || new V(village.x + 18, floorAt(village.x + 18, village.z), village.z);
    const warehouse = buildWarehouse(this.mats);
    warehouse.position.copy(whSpot);
    const outAngle = Math.atan2(whSpot.x - village.x, whSpot.z - village.z);
    warehouse.rotation.y = outAngle;
    this.scene.add(warehouse);
    this.warehouse = warehouse;
    const doorWorld = warehouse.localToWorld(warehouse.userData.doorLocal.clone());
    // 거인 스폰: 창고 방향 바깥쪽, 걸어 다닐 만한 터.
    const spawnAngle = Math.atan2(whSpot.z - village.z, whSpot.x - village.x);
    const root = this.pickOpenSpot(village, 54, 82, spawnAngle) ||
      new V(whSpot.x + Math.sin(outAngle) * 46, 0, whSpot.z + Math.cos(outAngle) * 46);
    root.y = floorAt(root.x, root.z);
    const group = new T.Group();
    const torso = giantPart('giant-torso', () => buildGiantTorso(mats));
    const head = bindGiantFace(giantPart('giant-head', () => buildGiantHead(mats)));
    const seg = (mat) => {
      const mesh = segmentMesh(mat);
      group.add(mesh);
      return mesh;
    };
    const ballAt = (mat, r) => {
      const mesh = ball(mat, r);
      group.add(mesh);
      return mesh;
    };
    const parts = {
      torso, head,
      upperArmL: seg(mats.cloth), upperArmR: seg(mats.cloth),
      foreArmL: seg(mats.skin), foreArmR: seg(mats.skin),
      thighL: seg(mats.trousers), thighR: seg(mats.trousers),
      shinL: seg(mats.skin), shinR: seg(mats.skin),
      elbowL: ballAt(mats.skin, 0.82), elbowR: ballAt(mats.skin, 0.82),
      kneeL: ballAt(mats.trousers, 1.05), kneeR: ballAt(mats.trousers, 1.05),
      shoulderL: ballAt(mats.cloth, 1.30), shoulderR: ballAt(mats.cloth, 1.30),
      handL: giantPart('giant-hand-l', () => buildGiantHand(mats, -1)),
      handR: giantPart('giant-hand-r', () => buildGiantHand(mats, 1)),
      footL: giantPart('giant-foot', () => buildGiantFoot(mats)),
      footR: giantPart('giant-foot', () => buildGiantFoot(mats)),
    };
    group.add(torso, head, parts.handL, parts.handR, parts.footL, parts.footR);
    this.scene.add(group);
    const joint = (x, y, z) => ({ p: new V(x, y, z), vel: new V(), goal: new V(x, y, z) });
    const yaw = Math.atan2(doorWorld.x - root.x, doorWorld.z - root.z);
    const fwd = new V(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new V(Math.cos(yaw), 0, -Math.sin(yaw));
    const pelvisY = root.y + 5.9;
    const joints = {
      pelvis: joint(root.x, pelvisY, root.z),
      chest: joint(root.x + fwd.x, pelvisY + 3.3, root.z + fwd.z),
      head: joint(root.x + fwd.x * 1.4, pelvisY + 6.5, root.z + fwd.z * 1.4),
      elbowL: joint(root.x - right.x * 3.6, pelvisY + 0.8, root.z - right.z * 3.6),
      elbowR: joint(root.x + right.x * 3.6, pelvisY + 0.8, root.z + right.z * 3.6),
      handL: joint(root.x - right.x * 3.9, pelvisY - 2.4, root.z - right.z * 3.9),
      handR: joint(root.x + right.x * 3.9, pelvisY - 2.4, root.z + right.z * 3.9),
      kneeL: joint(root.x - right.x * 1.7 + fwd.x, root.y + 2.6, root.z - right.z * 1.7 + fwd.z),
      kneeR: joint(root.x + right.x * 1.7 + fwd.x, root.y + 2.6, root.z + right.z * 1.7 + fwd.z),
      footL: joint(root.x - right.x * 1.8, root.y + 0.97, root.z - right.z * 1.8),
      footR: joint(root.x + right.x * 1.8, root.y + 0.97, root.z + right.z * 1.8),
    };
    this.boss = {
      village, root: root.clone(), yaw, rootVel: new V(), group, parts, joints, mats,
      hp: 260, maxHp: 260, state: 'approach', stateT: 0, aggroT: 0,
      doorWorld, warehouseSpot: whSpot.clone(), outAngle,
      feet: {
        L: { plant: joints.footL.p.clone(), from: joints.footL.p.clone(), to: joints.footL.p.clone(), t: 1 },
        R: { plant: joints.footR.p.clone(), from: joints.footR.p.clone(), to: joints.footR.p.clone(), t: 1 },
      },
      attack: null, swipeCd: 1.2, throwCd: 2.5, collideCd: 0, flash: 0,
      eat: { phase: 'reach', t: 0, food: null, kind: 'pumpkin' },
      eaten: 0, jawOpen: 0.12, breath: Math.random() * 9, rocks: [],
      staggerDir: new V(), fallT: 0, won: false, stepSide: 1,
    };
    this.debug.bossSpawned++;
    this.sfx.roar(false);
    this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.45);
    return this.boss;
  }
  bossForward(boss = this.boss) {
    return new V(Math.sin(boss.yaw), 0, Math.cos(boss.yaw));
  }
  bossRight(boss = this.boss) {
    return new V(Math.cos(boss.yaw), 0, -Math.sin(boss.yaw));
  }
  // 두 뼈 IK: 어깨/엉덩이 S에서 목표 H까지, 극 방향 pole 쪽으로 중간 관절을 낸다.
  ikJoint(S, H, l1, l2, pole) {
    const to = H.clone().sub(S);
    const d = clamp(to.length(), Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.04);
    to.normalize();
    const along = (d * d + l1 * l1 - l2 * l2) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const bend = pole.clone().addScaledVector(to, -pole.dot(to));
    if (bend.lengthSq() < 1e-5) bend.set(0, -1, 0);
    bend.normalize();
    return S.clone().addScaledVector(to, along).addScaledVector(bend, h);
  }
  plainAttackFeedback() {
    if (!this.bossActive) return;
    this.debug.bossPlainBlocked++;
    this.sfx.clang(240, 0.5, 0.2);
    this.sfx.thud(0.24, 70);
    if (this.time - this.plainMsgAt > 3) {
      this.plainMsgAt = this.time;
      this.journey.message('평타는 안 먹힌다! 빠른 속도로 몸을 부딪혀라', 1.7, 'damage');
    }
  }

  updateBoss(dt) {
    const boss = this.boss;
    if (!boss || boss.state === 'gone') return;
    const j = this.journey;
    const f = j.f;
    const J = boss.joints;
    boss.stateT += dt;
    boss.breath += dt;
    boss.flash = Math.max(0, boss.flash - dt * 3.4);
    boss.collideCd = Math.max(0, boss.collideCd - dt);
    boss.swipeCd = Math.max(0, boss.swipeCd - dt);
    boss.throwCd = Math.max(0, boss.throwCd - dt);
    boss.aggroT = Math.max(0, boss.aggroT - dt);
    for (const mat of [boss.mats.skin, boss.mats.ivory, boss.mats.cloth, boss.mats.trousers])
      mat.emissive?.setRGB(boss.flash * 0.85, boss.flash * 0.22, boss.flash * 0.14);
    if (!boss.flashMats) {
      boss.flashMats = [];
      boss.group.traverse((o) => {
        if (o.isMesh && o.material?.emissive && !boss.flashMats.includes(o.material))
          boss.flashMats.push(o.material);
      });
    }
    for (const mat of boss.flashMats)
      mat.emissive.setRGB(boss.flash * 0.85, boss.flash * 0.22, boss.flash * 0.14);
    const playerCenter = f.p.clone();
    playerCenter.y += 1.05;
    const toPlayer = playerCenter.clone().sub(boss.root);
    const playerDist = Math.hypot(toPlayer.x, toPlayer.z);
    if (playerDist < 30 && boss.state !== 'fall' && boss.state !== 'flee') boss.aggroT = Math.max(boss.aggroT, 3);
    const fighting = boss.aggroT > 0 && playerDist < 78 && boss.state !== 'fall' && boss.state !== 'flee' && boss.state !== 'stagger';
    // ---- 이동 목표와 상태 ----
    let moveTarget = null;
    let moveSpeed = 0;
    let lean = 0.16;
    let jawTarget = 0.14 + Math.sin(boss.breath * 1.7) * 0.05;
    const doorFront = boss.doorWorld.clone();
    doorFront.y = floorAt(doorFront.x, doorFront.z);
    doorFront.add(new V(Math.sin(boss.outAngle), 0, Math.cos(boss.outAngle)).multiplyScalar(7.6));
    if (boss.state === 'fall') {
      boss.fallT += dt;
      lean = -1.15 * clamp(boss.fallT / 0.9, 0, 1);
      jawTarget = 0.55;
      if (boss.fallT > 1.7 && !boss.won) {
        boss.won = true;
        j.winBoss();
      }
      if (boss.fallT > 2.9) {
        boss.state = 'flee';
        boss.stateT = 0;
        this.sfx.roar(false);
      }
    } else if (boss.state === 'flee') {
      const away = boss.root.clone().sub(new V(boss.village.x, 0, boss.village.z)).setY(0);
      if (away.lengthSq() < 1) away.set(1, 0, 0);
      moveTarget = boss.root.clone().addScaledVector(away.normalize(), 60);
      moveSpeed = 7.6;
      lean = 0.3;
      jawTarget = 0.4;
      if (playerDist > 155 || boss.stateT > 16) {
        boss.state = 'gone';
        this.scene.remove(boss.group);
        return;
      }
    } else if (boss.state === 'stagger') {
      lean = -0.34;
      jawTarget = 0.5;
      boss.root.addScaledVector(boss.staggerDir, dt * 3.4 * Math.max(0, 1 - boss.stateT));
      if (boss.stateT > 0.95) {
        boss.state = 'approach';
        boss.stateT = 0;
      }
    } else if (fighting) {
      boss.state = 'fight';
      lean = 0.1;
      jawTarget = 0.34;
      const desiredYaw = Math.atan2(toPlayer.x, toPlayer.z);
      boss.yaw += clamp(Math.atan2(Math.sin(desiredYaw - boss.yaw), Math.cos(desiredYaw - boss.yaw)), -dt * 1.7, dt * 1.7);
      if (!boss.attack) {
        if (playerDist > 15 && f.grounded) {
          moveTarget = f.p.clone();
          moveSpeed = 3.6;
        } else if (playerDist < 8.5 && f.grounded) {
          moveTarget = boss.root.clone().addScaledVector(toPlayer.clone().setY(0).normalize(), -18);
          moveSpeed = 2.0;
        }
        // 공격 선택: 가까우면 손 휘두르기, 멀면 바위 투척
        const heightOk = Math.abs(playerCenter.y - (boss.root.y + 7.5)) < 13;
        if (boss.swipeCd <= 0 && playerDist < 15 && heightOk) {
          const side = toPlayer.dot(this.bossRight()) >= 0 ? 1 : -1;
          boss.attack = { kind: 'swipe', side, phase: 'windup', t: 0 };
          boss.swipeCd = rand(2.6, 3.8);
          this.sfx.roar(false);
          this.dropFood(boss);
        } else if (boss.throwCd <= 0 && playerDist >= 16 && playerDist < 95) {
          const side = Math.random() < 0.5 ? -1 : 1;
          boss.attack = { kind: 'throw', side, phase: 'pickup', t: 0, rock: null };
          boss.throwCd = rand(4.6, 6.4);
          this.dropFood(boss);
        }
      }
    } else {
      // 음식 창고로 접근 → 먹기
      const distDoor = Math.hypot(boss.root.x - doorFront.x, boss.root.z - doorFront.z);
      if (distDoor > 2.2) {
        boss.state = 'approach';
        moveTarget = doorFront;
        moveSpeed = 4.3;
        lean = 0.2;
      } else {
        boss.state = 'eat';
        lean = 0.34;
        const desiredYaw = Math.atan2(boss.doorWorld.x - boss.root.x, boss.doorWorld.z - boss.root.z);
        boss.yaw += clamp(Math.atan2(Math.sin(desiredYaw - boss.yaw), Math.cos(desiredYaw - boss.yaw)), -dt * 1.4, dt * 1.4);
      }
    }
    // ---- 루트 이동 ----
    const prevRoot = boss.root.clone();
    if (moveTarget && moveSpeed > 0) {
      const to = moveTarget.clone().sub(boss.root).setY(0);
      const d = to.length();
      if (d > 0.4) {
        to.normalize();
        const desiredYaw = Math.atan2(to.x, to.z);
        if (boss.state !== 'fight')
          boss.yaw += clamp(Math.atan2(Math.sin(desiredYaw - boss.yaw), Math.cos(desiredYaw - boss.yaw)), -dt * 1.15, dt * 1.15);
        boss.root.addScaledVector(to, Math.min(d, moveSpeed * dt));
      }
    }
    boss.root.y += (floorAt(boss.root.x, boss.root.z) - boss.root.y) * Math.min(1, dt * 7);
    const rootSpeed = boss.root.clone().sub(prevRoot).setY(0).length() / Math.max(dt, 1e-4);
    const fwd = this.bossForward();
    const right = this.bossRight();
    // ---- 발 스텝 (플랜트→스윙) ----
    const stepDur = boss.state === 'flee' ? 0.3 : 0.44;
    for (const [name, side] of [['L', -1], ['R', 1]]) {
      const foot = boss.feet[name];
      const ideal = boss.root.clone().addScaledVector(right, side * 1.85).addScaledVector(fwd, clamp(rootSpeed, 0, 8) * 0.22);
      ideal.y = floorAt(ideal.x, ideal.z) + 0.97;
      const other = boss.feet[name === 'L' ? 'R' : 'L'];
      if (foot.t >= 1 && rootSpeed > 0.4 && other.t >= 0.55) {
        const lag = Math.hypot(foot.plant.x - ideal.x, foot.plant.z - ideal.z);
        if (lag > 2.5) {
          foot.from.copy(foot.plant);
          foot.to.copy(ideal).addScaledVector(fwd, rootSpeed * stepDur * 0.55);
          foot.to.y = floorAt(foot.to.x, foot.to.z) + 0.97;
          foot.t = 0;
        }
      }
      if (foot.t < 1) {
        foot.t = Math.min(1, foot.t + dt / stepDur);
        const e = foot.t * foot.t * (3 - 2 * foot.t);
        foot.plant.lerpVectors(foot.from, foot.to, e);
        foot.plant.y = lerp(foot.from.y, foot.to.y, e) + Math.sin(foot.t * Math.PI) * 1.15;
        if (foot.t >= 1) {
          foot.plant.copy(foot.to);
          if (playerDist < 70) {
            this.sfx.stomp();
            this.puff(foot.plant.clone().setY(boss.root.y + 0.4), 0xcbb894, 6, 2.6, 0.8, 0.55);
          }
        }
      } else if (rootSpeed <= 0.4) {
        // 멈추면 발을 제자리로 모은다
        foot.plant.lerp(ideal, Math.min(1, dt * 2.2));
        foot.plant.y = floorAt(foot.plant.x, foot.plant.z) + 0.97;
      }
    }
    // ---- 손 목표 ----
    const pelvisH = boss.state === 'fall' ? lerp(5.9, 2.3, clamp(boss.fallT / 0.9, 0, 1)) : 5.9 + Math.sin(boss.breath * 2.1) * 0.09;
    const pelvisGoal = boss.root.clone();
    pelvisGoal.y += pelvisH;
    const spineDir = up.clone().multiplyScalar(Math.cos(lean)).addScaledVector(fwd, Math.sin(lean)).normalize();
    const chestGoal = pelvisGoal.clone().addScaledVector(spineDir, 3.4);
    const headGoal = chestGoal.clone()
      .addScaledVector(up.clone().multiplyScalar(Math.cos(lean * 0.55)).addScaledVector(fwd, Math.sin(lean * 0.55)), 2.7)
      .addScaledVector(fwd, 0.35);
    const shoulderL = chestGoal.clone().addScaledVector(spineDir, 0.75).addScaledVector(right, -2.55);
    const shoulderR = chestGoal.clone().addScaledVector(spineDir, 0.75).addScaledVector(right, 2.55);
    const hipL = pelvisGoal.clone().addScaledVector(right, -1.65);
    hipL.y -= 1.55;
    const hipR = pelvisGoal.clone().addScaledVector(right, 1.65);
    hipR.y -= 1.55;
    const gait = Math.sin(boss.breath * (boss.state === 'flee' ? 5.2 : 2.6));
    const handGoal = {
      L: shoulderL.clone().addScaledVector(right, -1.15).add(new V(0, -7.3, 0)).addScaledVector(fwd, gait * clamp(rootSpeed, 0, 6) * 0.42),
      R: shoulderR.clone().addScaledVector(right, 1.15).add(new V(0, -7.3, 0)).addScaledVector(fwd, -gait * clamp(rootSpeed, 0, 6) * 0.42),
    };
    if (boss.state === 'stagger') {
      handGoal.L = shoulderL.clone().addScaledVector(right, -4.6).add(new V(0, 2.6, 0)).addScaledVector(fwd, -2.4);
      handGoal.R = shoulderR.clone().addScaledVector(right, 4.6).add(new V(0, 3.1, 0)).addScaledVector(fwd, -2.8);
    } else if (boss.state === 'fall') {
      handGoal.L = boss.root.clone().addScaledVector(right, -6.4).addScaledVector(fwd, -3.5);
      handGoal.L.y = boss.root.y + 1.0;
      handGoal.R = boss.root.clone().addScaledVector(right, 6.8).addScaledVector(fwd, -2.2);
      handGoal.R.y = boss.root.y + 1.0;
    } else if (boss.state === 'eat' && !boss.attack) {
      jawTarget = this.updateEat(boss, dt, handGoal, headGoal, fwd, right);
    }
    if (boss.attack) this.updateBossAttack(boss, dt, handGoal, chestGoal, fwd, right, playerCenter);
    // ---- 관절 목표 설정 ----
    J.pelvis.goal.copy(pelvisGoal);
    J.chest.goal.copy(chestGoal);
    J.head.goal.copy(headGoal);
    J.handL.goal.copy(handGoal.L);
    J.handR.goal.copy(handGoal.R);
    J.footL.goal.copy(boss.feet.L.plant);
    J.footR.goal.copy(boss.feet.R.plant);
    J.elbowL.goal.copy(this.ikJoint(shoulderL, handGoal.L, 4.2, 4.0, right.clone().multiplyScalar(-0.85).addScaledVector(fwd, -0.55).add(new V(0, -0.4, 0))));
    J.elbowR.goal.copy(this.ikJoint(shoulderR, handGoal.R, 4.2, 4.0, right.clone().multiplyScalar(0.85).addScaledVector(fwd, -0.55).add(new V(0, -0.4, 0))));
    J.kneeL.goal.copy(this.ikJoint(hipL, boss.feet.L.plant, 2.75, 2.6, fwd.clone().add(new V(0, 0.12, 0))));
    J.kneeR.goal.copy(this.ikJoint(hipR, boss.feet.R.plant, 2.75, 2.6, fwd.clone().add(new V(0, 0.12, 0))));
    // ---- 래그돌 스프링 + 거리 제약 ----
    const stiffness = { pelvis: 95, chest: 58, head: 40, elbowL: 66, elbowR: 66, handL: 50, handR: 50, kneeL: 78, kneeR: 78, footL: 120, footR: 120 };
    if (boss.attack?.kind === 'swipe' && boss.attack.phase === 'swing') {
      stiffness[boss.attack.side > 0 ? 'handR' : 'handL'] = 430;
      stiffness[boss.attack.side > 0 ? 'elbowR' : 'elbowL'] = 230;
    }
    if (boss.state === 'fall') for (const k in stiffness) stiffness[k] *= 0.42;
    const sub = 2;
    const sdt = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const [name, joint] of Object.entries(J)) {
        const k = stiffness[name];
        joint.vel.addScaledVector(joint.goal.clone().sub(joint.p), k * sdt);
        joint.vel.multiplyScalar(Math.exp(-2 * Math.sqrt(k) * 0.84 * sdt));
        joint.p.addScaledVector(joint.vel, sdt);
      }
      const chestNow = J.chest.p;
      const pelvisNow = J.pelvis.p;
      const spineNow = chestNow.clone().sub(pelvisNow).normalize();
      const shL = chestNow.clone().addScaledVector(spineNow, 0.75).addScaledVector(right, -2.55);
      const shR = chestNow.clone().addScaledVector(spineNow, 0.75).addScaledVector(right, 2.55);
      const hpL = pelvisNow.clone().addScaledVector(right, -1.65);
      hpL.y -= 1.55;
      const hpR = pelvisNow.clone().addScaledVector(right, 1.65);
      hpR.y -= 1.55;
      const constrain = (joint, anchor, len, anchorWeight = 0.12) => {
        const delta = joint.p.clone().sub(anchor);
        const d = delta.length() || 1e-5;
        const diff = (d - len) / d;
        joint.p.addScaledVector(delta, -diff * (1 - anchorWeight));
      };
      for (let pass = 0; pass < 3; pass++) {
        constrain(J.chest, J.pelvis.p, 3.4, 0.3);
        constrain(J.head, J.chest.p, 2.7, 0.22);
        constrain(J.elbowL, shL, 4.2);
        constrain(J.handL, J.elbowL.p, 4.0, 0.3);
        constrain(J.elbowR, shR, 4.2);
        constrain(J.handR, J.elbowR.p, 4.0, 0.3);
        constrain(J.kneeL, hpL, 2.75);
        constrain(J.footL, J.kneeL.p, 2.6, 0.25);
        constrain(J.kneeR, hpR, 2.75);
        constrain(J.footR, J.kneeR.p, 2.6, 0.25);
        for (const joint of Object.values(J)) {
          const floorY = floorAt(joint.p.x, joint.p.z) + 0.55;
          if (joint.p.y < floorY) {
            joint.p.y = floorY;
            joint.vel.y = Math.max(0, joint.vel.y);
          }
        }
      }
    }
    boss.jawOpen += (jawTarget - boss.jawOpen) * Math.min(1, dt * 9);
    this.placeBossMeshes(boss, fwd, right, playerCenter);
    this.collidePlayerWithBoss(boss, dt, fwd, right);
    this.updateBossRocks(boss, dt);
    this.checkPlainProjectiles(boss);
  }
  dropFood(boss) {
    if (boss.eat.food) {
      this.scene.remove(boss.eat.food);
      boss.eat.food = null;
    }
    boss.eat.phase = 'reach';
    boss.eat.t = 0;
  }
  updateEat(boss, dt, handGoal, headGoal, fwd, right) {
    const eat = boss.eat;
    eat.t += dt;
    const door = boss.doorWorld.clone();
    let jaw = 0.16;
    if (eat.phase === 'reach') {
      handGoal.R = door.clone().add(new V(0, -0.6, 0));
      handGoal.L = boss.root.clone().addScaledVector(right, -3.4).addScaledVector(fwd, 2.2);
      handGoal.L.y = boss.root.y + 3.2;
      if (eat.t > 0.95) {
        eat.phase = 'grab';
        eat.t = 0;
        eat.kind = ['pumpkin', 'sack', 'bread', 'cheese'][boss.eaten % 4];
        eat.food = buildFoodItem(this.mats, eat.kind);
        this.scene.add(eat.food);
      }
    } else if (eat.phase === 'grab') {
      handGoal.R = door.clone().addScaledVector(fwd, -1.2);
      if (eat.t > 0.4) {
        eat.phase = 'mouth';
        eat.t = 0;
      }
    } else if (eat.phase === 'mouth') {
      handGoal.R = headGoal.clone().addScaledVector(fwd, 2.35);
      handGoal.R.y -= 1.5;
      jaw = 0.58;
      if (eat.t > 0.85) {
        eat.phase = 'chew';
        eat.t = 0;
        boss.eaten++;
        this.debug.bossEats++;
        boss.hp = Math.min(boss.maxHp, boss.hp + 5);
        if (this.warehouse) {
          const pile = this.warehouse.userData.foodPile;
          const s = Math.max(0.52, 1 - boss.eaten * 0.06);
          pile.scale.set(s, s, s);
        }
        this.sfx.chomp();
      }
    } else if (eat.phase === 'chew') {
      handGoal.R = headGoal.clone().addScaledVector(fwd, 2.1);
      handGoal.R.y -= 2.1;
      jaw = 0.16 + Math.abs(Math.sin(eat.t * 9)) * 0.34;
      if (Math.random() < dt * 7)
        this.puff(headGoal.clone().addScaledVector(fwd, 1.9).add(new V(0, -1.7, 0)), 0xe8c98a, 2, 1.6, 0.7, 0.22);
      if (eat.t > 1.25) {
        this.dropFood(boss);
      }
    }
    return jaw;
  }
  updateBossAttack(boss, dt, handGoal, chestGoal, fwd, right, playerCenter) {
    const atk = boss.attack;
    atk.t += dt;
    const sideName = atk.side > 0 ? 'R' : 'L';
    const shoulder = chestGoal.clone().addScaledVector(right, atk.side * 2.55);
    shoulder.y += 0.75;
    if (atk.kind === 'swipe') {
      if (atk.phase === 'windup') {
        handGoal[sideName] = shoulder.clone()
          .addScaledVector(right, atk.side * 4.7)
          .addScaledVector(fwd, -2.3)
          .add(new V(0, 2.3, 0));
        if (atk.t > 0.72) {
          atk.phase = 'swing';
          atk.t = 0;
          atk.from = boss.joints[atk.side > 0 ? 'handR' : 'handL'].p.clone();
          atk.to = shoulder.clone()
            .addScaledVector(right, -atk.side * 6.4)
            .addScaledVector(fwd, 4.6)
            .add(new V(0, -0.6, 0));
          // 호의 정점은 휘두르기 시작 시점의 플레이어 방향으로 최대한 뻗는다
          const toP = playerCenter.clone().sub(chestGoal);
          toP.y = clamp(toP.y, -3.5, 4.5);
          atk.mid = chestGoal.clone().addScaledVector(toP.clone().setY(0).normalize(), 8.8);
          atk.mid.y = chestGoal.y + toP.y;
          this.sfx.whoosh(0.55);
        }
      } else if (atk.phase === 'swing') {
        const t = clamp(atk.t / 0.72, 0, 1);
        const e = t;
        // 가슴 앞을 가로지르는 호
        const mid = atk.mid || chestGoal.clone().addScaledVector(fwd, 7.6).add(new V(0, 0.9, 0));
        // 정점(mid)을 실제로 지나는 궤적
        handGoal[sideName] =
          e < 0.5 ? atk.from.clone().lerp(mid, e * 2) : mid.clone().lerp(atk.to, (e - 0.5) * 2);
        if (atk.t > 0.78) {
          atk.phase = 'recover';
          atk.t = 0;
        }
      } else if (atk.t > 0.75) {
        boss.attack = null;
      }
    } else if (atk.kind === 'throw') {
      const groundSpot = boss.root.clone().addScaledVector(fwd, 4.6).addScaledVector(right, atk.side * 3.2);
      groundSpot.y = floorAt(groundSpot.x, groundSpot.z) + 1.1;
      if (atk.phase === 'pickup') {
        handGoal[sideName] = groundSpot;
        if (atk.t > 0.8) {
          atk.phase = 'raise';
          atk.t = 0;
          const rock = new T.Mesh(roughen(new T.IcosahedronGeometry(0.95, 1), 0.42, 51), this.mats.rock);
          rock.castShadow = true;
          this.scene.add(rock);
          atk.rock = rock;
        }
      } else if (atk.phase === 'raise') {
        handGoal[sideName] = shoulder.clone()
          .addScaledVector(right, atk.side * 3.4)
          .addScaledVector(fwd, -3.8)
          .add(new V(0, 4.4, 0));
        if (atk.t > 0.6) {
          // 예측 지점으로 바위를 던진다 (발사 후 추적 없음)
          const hand = boss.joints[atk.side > 0 ? 'handR' : 'handL'].p.clone();
          const f = this.journey.f;
          const speed = 46;
          let flight = hand.distanceTo(playerCenter) / speed;
          const target = new V();
          for (let i = 0; i < 4; i++) {
            target.copy(playerCenter).addScaledVector(f.v, flight * 0.95);
            target.y -= 0.5 * 25 * flight * flight * 0.5;
            flight = target.distanceTo(hand) / speed;
          }
          const vel = target.sub(hand).divideScalar(Math.max(0.2, flight));
          vel.y += 0.5 * 17 * flight;
          boss.rocks.push({ mesh: atk.rock, vel, life: 6, spin: new V(rand(-4, 4), rand(-4, 4), 0) });
          atk.rock = null;
          atk.phase = 'recover';
          atk.t = 0;
          this.sfx.roar(false);
          this.sfx.whoosh(0.7);
        }
      } else {
        handGoal[sideName] = shoulder.clone().addScaledVector(fwd, 5.6).add(new V(0, -1.6, 0));
        if (atk.t > 0.65) boss.attack = null;
      }
    }
  }

  basisQuat(yAxis, zHint) {
    const y = yAxis.clone().normalize();
    const z = zHint.clone().addScaledVector(y, -zHint.dot(y));
    if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
    z.normalize();
    const x = new V().crossVectors(y, z).normalize();
    const m = new T.Matrix4().makeBasis(x, y, z);
    return new T.Quaternion().setFromRotationMatrix(m);
  }
  placeBossMeshes(boss, fwd, right, playerCenter) {
    const J = boss.joints;
    const P = boss.parts;
    const spine = J.chest.p.clone().sub(J.pelvis.p).normalize();
    P.torso.position.copy(J.pelvis.p);
    P.torso.quaternion.copy(this.basisQuat(spine, fwd));
    const bellyPulse = 1 + Math.sin(boss.breath * 2.1) * 0.016 + (boss.eat.phase === 'chew' ? 0.03 : 0);
    P.torso.scale.set(bellyPulse, 1, bellyPulse);
    // 머리는 플레이어/창고 쪽을 본다
    const lookTarget = boss.state === 'eat' || boss.state === 'approach' ? boss.doorWorld : playerCenter;
    const lookDir = lookTarget.clone().sub(J.head.p);
    lookDir.y = clamp(lookDir.y, -6, 6);
    if (lookDir.lengthSq() < 1) lookDir.copy(fwd);
    lookDir.normalize();
    const headFwd = fwd.clone().lerp(lookDir, boss.state === 'fall' ? 0 : 0.72).normalize();
    P.head.position.copy(J.head.p);
    P.head.quaternion.copy(this.basisQuat(spine.clone().lerp(up, 0.45), headFwd));
    P.head.userData.jaw.rotation.x = boss.jawOpen;
    // 피격 표정: 눈 찌그러짐 + 한쪽 팝 (태권도 FighterEyes), 쓰러지면 동공 축소
    for (const e of P.head.userData.eyes || []) {
      const pop = boss.flash > 0.45 && e.side === 1 ? (boss.flash - 0.45) / 0.55 : 0;
      const squeeze = boss.state === 'fall' ? 0.85 : boss.flash * (pop ? 0.25 : 1);
      const w = 1 + 0.42 * pop - 0.1 * squeeze;
      const ws = e.whiteScale || new V(0.64, 0.68, 0.64);
      const wp = e.whitePos || new V(e.side * 0.63, 0.1, 1.3);
      const ps = e.pupilScale || new V(0.185, 0.2, 0.185);
      e.white.scale.set(ws.x * w, ws.y * w * (1 - 0.55 * squeeze), ws.z * w);
      e.white.position.set(wp.x, wp.y, wp.z + 0.23 * pop);
      const pr = 1 - 0.35 * pop - 0.3 * squeeze;
      e.pupil.scale.set(ps.x * pr, ps.y * pr * (1 - 0.44 * squeeze), ps.z * pr);
      e.pupil.position.set(wp.x, wp.y, e.white.position.z + 0.52 * w);
    }
    const shoulderL = J.chest.p.clone().addScaledVector(spine, 0.75).addScaledVector(right, -2.55);
    const shoulderR = J.chest.p.clone().addScaledVector(spine, 0.75).addScaledVector(right, 2.55);
    const hipL = J.pelvis.p.clone().addScaledVector(right, -1.65);
    hipL.y -= 1.55;
    const hipR = J.pelvis.p.clone().addScaledVector(right, 1.65);
    hipR.y -= 1.55;
    P.shoulderL.position.copy(shoulderL);
    P.shoulderR.position.copy(shoulderR);
    placeSegment(P.upperArmL, shoulderL, J.elbowL.p, 1.14);
    placeSegment(P.upperArmR, shoulderR, J.elbowR.p, 1.14);
    placeSegment(P.foreArmL, J.elbowL.p, J.handL.p, 0.94);
    placeSegment(P.foreArmR, J.elbowR.p, J.handR.p, 0.94);
    P.elbowL.position.copy(J.elbowL.p);
    P.elbowR.position.copy(J.elbowR.p);
    placeSegment(P.thighL, hipL, J.kneeL.p, 1.38);
    placeSegment(P.thighR, hipR, J.kneeR.p, 1.38);
    placeSegment(P.shinL, J.kneeL.p, J.footL.p, 0.98);
    placeSegment(P.shinR, J.kneeR.p, J.footR.p, 0.98);
    P.kneeL.position.copy(J.kneeL.p);
    P.kneeR.position.copy(J.kneeR.p);
    for (const [hand, elbow, joint] of [[P.handL, J.elbowL, J.handL], [P.handR, J.elbowR, J.handR]]) {
      hand.position.copy(joint.p);
      const dir = joint.p.clone().sub(elbow.p);
      if (dir.lengthSq() < 0.01) dir.copy(fwd);
      dir.normalize();
      // 손가락(+Z)이 팔 방향을 향하고 손바닥이 아래로
      hand.quaternion.copy(this.basisQuat(dir.clone().cross(right).cross(dir).negate(), dir));
    }
    for (const [foot, joint, name] of [[P.footL, J.footL, 'L'], [P.footR, J.footR, 'R']]) {
      foot.position.copy(joint.p);
      const stepping = boss.feet[name].t < 1;
      foot.quaternion.copy(this.basisQuat(up, fwd));
      if (stepping) foot.rotateX(Math.sin(boss.feet[name].t * Math.PI) * -0.4);
    }
    // 들고 있는 음식/바위는 손에 붙는다
    if (boss.eat.food) {
      boss.eat.food.position.copy(J.handR.p).add(new V(0, 0.55, 0));
      const shrink = boss.eat.phase === 'chew' ? Math.max(0.25, 1 - boss.eat.t * 0.62) : 1;
      boss.eat.food.scale.setScalar(1.45 * shrink);
      boss.eat.food.rotation.y += 0.02;
    }
    if (boss.attack?.rock) {
      const joint = boss.attack.side > 0 ? J.handR : J.handL;
      boss.attack.rock.position.copy(joint.p).add(new V(0, 0.7, 0));
    }
    boss.capsules = this.bossCapsules(boss, spine, right, shoulderL, shoulderR, hipL, hipR);
  }
  bossCapsules(boss, spine, right, shoulderL, shoulderR, hipL, hipR) {
    const J = boss.joints;
    const bellyC = J.pelvis.p.clone().addScaledVector(spine, 1.15);
    const chestC = J.pelvis.p.clone().addScaledVector(spine, 3.25);
    return [
      { a: bellyC, b: bellyC, r: 3.05, va: J.pelvis.vel, vb: J.pelvis.vel, name: 'belly' },
      { a: chestC, b: chestC, r: 2.55, va: J.chest.vel, vb: J.chest.vel, name: 'chest' },
      { a: J.head.p, b: J.head.p, r: 1.9, va: J.head.vel, vb: J.head.vel, name: 'head' },
      { a: shoulderL, b: J.elbowL.p, r: 1.2, va: J.chest.vel, vb: J.elbowL.vel, name: 'armL' },
      { a: J.elbowL.p, b: J.handL.p, r: 1.05, va: J.elbowL.vel, vb: J.handL.vel, name: 'foreL' },
      { a: J.handL.p, b: J.handL.p, r: 1.9, va: J.handL.vel, vb: J.handL.vel, name: 'handL' },
      { a: shoulderR, b: J.elbowR.p, r: 1.2, va: J.chest.vel, vb: J.elbowR.vel, name: 'armR' },
      { a: J.elbowR.p, b: J.handR.p, r: 1.05, va: J.elbowR.vel, vb: J.handR.vel, name: 'foreR' },
      { a: J.handR.p, b: J.handR.p, r: 1.9, va: J.handR.vel, vb: J.handR.vel, name: 'handR' },
      { a: hipL, b: J.kneeL.p, r: 1.45, va: J.pelvis.vel, vb: J.kneeL.vel, name: 'thighL' },
      { a: J.kneeL.p, b: J.footL.p, r: 1.08, va: J.kneeL.vel, vb: J.footL.vel, name: 'shinL' },
      { a: hipR, b: J.kneeR.p, r: 1.45, va: J.pelvis.vel, vb: J.kneeR.vel, name: 'thighR' },
      { a: J.kneeR.p, b: J.footR.p, r: 1.08, va: J.kneeR.vel, vb: J.footR.vel, name: 'shinR' },
    ];
  }
  closestOnCapsule(cap, point) {
    const ab = cap.b.clone().sub(cap.a);
    const len2 = ab.lengthSq();
    const t = len2 < 1e-6 ? 0 : clamp(point.clone().sub(cap.a).dot(ab) / len2, 0, 1);
    return { point: cap.a.clone().addScaledVector(ab, t), t };
  }
  collidePlayerWithBoss(boss, dt, fwd, right) {
    const j = this.journey;
    const f = j.f;
    if (j.failed || boss.state === 'gone') return;
    const center = f.p.clone();
    center.y += 1.05;
    // 손 휘두르기 타격: 손 관절의 실제 속도가 충격량을 만든다
    if (boss.attack?.kind === 'swipe' && boss.attack.phase === 'swing' && this.playerInvuln <= 0) {
      const hand = boss.joints[boss.attack.side > 0 ? 'handR' : 'handL'];
      const handSpeed = hand.vel.length();
      if (hand.p.distanceTo(center) < 3.1 && handSpeed > 9) {
        const newVel = hand.vel.clone().multiplyScalar(1.12);
        newVel.y = Math.max(newVel.y, 5.5);
        const dv = newVel.clone().sub(f.v).length();
        const dmg = clamp(Math.round(dv * 0.42), 4, 20);
        f.v.copy(newVel);
        f.grounded = false;
        f.charging = false;
        f.charge = 0;
        this.playerInvuln = 0.95;
        this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.8);
        this.debug.bossPlayerHits++;
        this.sfx.giantHit(0.8);
        j.hurt(dmg);
        j.message('거인 손에 맞았다 −' + dmg, 1.4, 'damage');
        return;
      }
    }
    // 몸통 충돌: 가장 깊이 파고든 캡슐 하나를 해소한다
    let best = null;
    for (const cap of boss.capsules || []) {
      const { point, t } = this.closestOnCapsule(cap, center);
      const dist = center.distanceTo(point);
      const pen = cap.r + 0.55 - dist;
      if (pen > 0 && (!best || pen > best.pen)) best = { cap, point, t, dist, pen };
    }
    if (!best) return;
    const normal = center.clone().sub(best.point);
    if (normal.lengthSq() < 1e-5) normal.copy(fwd);
    normal.normalize();
    const surfVel = best.cap.va.clone().lerp(best.cap.vb, best.t);
    const relVel = f.v.clone().sub(surfVel);
    const closing = -relVel.dot(normal);
    // 위치 해소 (파고든 만큼 밀어낸다)
    f.p.addScaledVector(normal, best.pen);
    if (closing <= 0.5) {
      // 거인이 걸어와 몸으로 미는 경우
      if (f.grounded && surfVel.length() > 1) f.v.addScaledVector(normal, 2.2);
      return;
    }
    const airborne = !f.grounded;
    const impact = closing;
    const damaging = (airborne || f.v.length() > 16) && impact > 13 && boss.collideCd <= 0 && boss.state !== 'fall' && boss.state !== 'flee';
    if (damaging) {
      // 충격량 비례 데미지: 질량(짐 포함) × 충돌 속도
      const dmg = clamp(Math.round((impact - 12) * 1.45 * (0.68 + 0.5 * f.cargoMass)), 3, 88);
      boss.hp = Math.max(0, boss.hp - dmg);
      boss.flash = 1;
      boss.aggroT = 10;
      boss.collideCd = 0.42;
      this.debug.bossImpacts++;
      this.debug.bossDamage += dmg;
      this.debug.lastImpact = { speed: impact, dmg, part: best.cap.name, at: this.time };
      // 래그돌 반응: 맞은 관절들이 충격 방향으로 밀린다
      const push = f.v.clone().normalize().multiplyScalar(clamp(impact * 0.16, 2, 11));
      boss.joints.chest.vel.addScaledVector(push, 0.75);
      boss.joints.head.vel.addScaledVector(push, 1.05);
      boss.joints.pelvis.vel.addScaledVector(push, 0.4);
      if (best.cap.name.startsWith('hand')) boss.joints[best.cap.name].vel.addScaledVector(push, 1.3);
      this.puff(best.point, 0xf6e3c2, 10, 5.5, 0.8, 0.5);
      this.hooks.combat.burst(best.point, [0xffe9a8, 0xffffff, 0xf0bd8f], 12, 6);
      this.hooks.combat.shake = Math.max(this.hooks.combat.shake, clamp(impact / 70, 0.35, 0.95));
      this.sfx.giantHit(clamp(impact / 55, 0.4, 1.2));
      if (boss.hp <= 0) {
        boss.state = 'fall';
        boss.stateT = 0;
        boss.fallT = 0;
        boss.attack = null;
        this.dropFood(boss);
        this.debug.bossDefeated++;
        this.sfx.roar(true);
        this.sfx.blast(true);
        this.puff(boss.root.clone().add(new V(0, 2, 0)), 0xcbb894, 26, 7, 1.6, 1.1);
        j.message('거인이 쓰러졌다!', 2.0, 'arrival');
      } else {
        j.message('충격! 거인 −' + dmg, 1.25, 'arrival');
        if (dmg >= 30 && boss.state !== 'stagger') {
          boss.state = 'stagger';
          boss.stateT = 0;
          boss.attack = null;
          boss.staggerDir.copy(f.v).setY(0).normalize();
          this.sfx.roar(true);
          this.dropFood(boss);
        } else if (dmg >= 16) {
          this.sfx.roar(true);
        }
      }
    }
    // 반사 + 위쪽 튕김: 로프 스윙으로 다시 박기 좋은 궤도를 만든다
    const restitution = damaging ? 0.44 : 0.26;
    const reflected = relVel.clone().addScaledVector(normal, -(1 + restitution) * relVel.dot(normal));
    f.v.copy(surfVel).add(reflected);
    if (airborne) {
      f.v.y = Math.max(f.v.y, damaging ? 10 + impact * 0.34 : 5.5);
      if (f.v.length() > 98) f.v.setLength(98);
    } else if (impact > 20) {
      f.v.y = Math.max(f.v.y, 7);
      f.grounded = false;
    }
    if (boss.collideCd <= 0) boss.collideCd = 0.14;
  }
  updateBossRocks(boss, dt) {
    const j = this.journey;
    const f = j.f;
    const center = f.p.clone();
    center.y += 1.05;
    for (let i = boss.rocks.length - 1; i >= 0; i--) {
      const rock = boss.rocks[i];
      rock.life -= dt;
      rock.vel.y -= 17 * dt;
      rock.mesh.position.addScaledVector(rock.vel, dt);
      rock.mesh.rotation.x += rock.spin.x * dt;
      rock.mesh.rotation.y += rock.spin.y * dt;
      let remove = rock.life <= 0;
      if (!remove && rock.mesh.position.distanceTo(center) < 2.35 && this.playerInvuln <= 0 && !j.failed) {
        // 바위 충격량으로 피해
        const newVel = rock.vel.clone().multiplyScalar(0.62);
        newVel.y = Math.max(newVel.y, 5);
        const dv = newVel.clone().sub(f.v).length();
        const dmg = clamp(Math.round(dv * 0.4), 5, 22);
        f.v.copy(newVel);
        f.grounded = false;
        this.playerInvuln = 0.95;
        this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.75);
        this.debug.bossPlayerHits++;
        this.puff(rock.mesh.position, 0x9a9284, 12, 6, 0.9, 0.6);
        this.sfx.blast(false);
        j.hurt(dmg);
        j.message('거인의 바위에 맞았다 −' + dmg, 1.4, 'damage');
        remove = true;
      } else if (!remove && rock.mesh.position.y <= floorAt(rock.mesh.position.x, rock.mesh.position.z) + 0.7) {
        this.puff(rock.mesh.position, 0xcbb894, 14, 5, 1.1, 0.8);
        this.hooks.combat.burst(rock.mesh.position, [0x8a8378, 0x6b6558], 12, 6);
        this.sfx.thud(0.4, 58);
        this.hooks.combat.shake = Math.max(this.hooks.combat.shake, 0.3);
        remove = true;
      }
      if (remove) {
        this.scene.remove(rock.mesh);
        boss.rocks.splice(i, 1);
      }
    }
  }
  // 던진 짐(평타 투사체)은 거인에게 안 먹힌다
  checkPlainProjectiles(boss) {
    if (boss.state === 'fall' || boss.state === 'flee') return;
    const projectiles = this.hooks.combat.projectiles;
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.enemy || p.state !== 'fly') continue;
      for (const cap of boss.capsules || []) {
        const { point } = this.closestOnCapsule(cap, p.mesh.position);
        if (p.mesh.position.distanceTo(point) < cap.r + 0.45) {
          this.hooks.combat.burst(p.mesh.position, [0xffe9a8, 0xffffff], 8, 4);
          this.plainAttackFeedback();
          this.scene.remove(p.mesh);
          projectiles.splice(i, 1);
          break;
        }
      }
    }
  }
  handleEvent(kind, data) {
    if (kind === 'boss') {
      this.spawnBoss(data.village);
    } else if (kind === 'delivered') {
      if (this.warehouse) {
        this.scene.remove(this.warehouse);
        this.warehouse = null;
      }
      if (this.boss && this.boss.state !== 'flee' && this.boss.state !== 'fall') this.clearBoss(false);
      this.planLeg();
    } else if (kind === 'retry' || kind === 'restart') {
      this.clearBoss(true);
      this.planLeg();
    } else if (kind === 'defeat') {
      for (const shell of this.shells) this.scene.remove(shell.mesh);
      this.shells = [];
      if (this.boss) {
        this.boss.aggroT = 0;
        this.boss.attack = null;
      }
    }
  }
  update(dt) {
    if (dt <= 0) return;
    this.time += dt;
    this.playerInvuln = Math.max(0, this.playerInvuln - dt);
    if (this.legRef !== this.journey.leg) this.planLeg();
    this.updateAA(dt);
    this.updateBoss(dt);
    this.updateParticles(dt);
  }
}
