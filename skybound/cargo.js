import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';

// 바람결 짐 16종 (PRD 3.3). 수치는 근사: 질량 배율이 비행 체감을 바꾸고,
// 평타는 모션 안에서 범위·속도·넉백·데미지만 다르다.
// raid = 도착 마을 습격 확률 가중치(미확정 수치, 가치 있는 짐일수록 높게 근사).
export const CARGO = [
  { id: 'pan', name: '프라이팬', mass: 1, raid: 0.45, motion: 'swing', range: 2.7, arc: 2.3, damage: 14, knock: 9, cooldown: 0.42 },
  { id: 'bat', name: '야구방망이', mass: 1, raid: 0.45, motion: 'swing', range: 3.2, arc: 2.5, damage: 16, knock: 13, cooldown: 0.58 },
  { id: 'tuna', name: '냉동참치', mass: 1.5, raid: 0.55, motion: 'swing', range: 3.1, arc: 2.3, damage: 20, knock: 16, cooldown: 0.72 },
  { id: 'watermelon', carry: 'sling', name: '수박', mass: 1.5, raid: 0.4, motion: 'throw', range: 22, arc: 0, damage: 18, knock: 10, cooldown: 0.8, aoe: 2.3, shards: [0xe83a4e, 0x2e7d46, 0xf6e8c8] },
  { id: 'pumpkin', carry: 'sling', name: '호박', mass: 1.5, raid: 0.4, motion: 'throw', range: 22, arc: 0, damage: 18, knock: 10, cooldown: 0.8, aoe: 2.1, shards: [0xe87c1e, 0xf4a83c, 0x6d8f3a] },
  { id: 'eggs', name: '달걀바구니', mass: 0.6, raid: 0.35, motion: 'throw', range: 24, arc: 0, damage: 8, knock: 3, cooldown: 0.45, landingMul: 2, shards: [0xf7c948, 0xfff6e0] },
  { id: 'chicken', name: '살아있는 닭', mass: 0.6, raid: 0.5, motion: 'throw', range: 20, arc: 0, damage: 6, knock: 2, cooldown: 0.9, blind: 1.3 },
  { id: 'ice', carry: 'sling', name: '얼음 덩어리', mass: 1.5, raid: 0.35, motion: 'throw', range: 22, arc: 0, damage: 16, knock: 9, cooldown: 0.75, aoe: 1.7, melt: true, shards: [0xbfe6f5, 0xe8f7fd, 0x8fcbe8] },
  { id: 'gold', carry: 'sling', name: '금화 자루', mass: 1.5, raid: 0.85, motion: 'swing', range: 2.8, arc: 2.1, damage: 20, knock: 17, cooldown: 0.78, shake: true },
  { id: 'bell', carry: 'sling', name: '종', mass: 2, raid: 0.7, motion: 'slam', range: 3.3, arc: 2.6, damage: 26, knock: 24, cooldown: 0.95, shake: true },
  { id: 'fireworks', carry: 'sling', name: '폭죽 묶음', mass: 1, raid: 0.6, motion: 'throw', range: 24, arc: 0, damage: 22, knock: 18, cooldown: 0.9, aoe: 3.6, explode: true },
  { id: 'balloons', name: '풍선 묶음', mass: 0.25, raid: 0.3, motion: 'swing', range: 2.9, arc: 2.5, damage: 5, knock: 6, cooldown: 0.4, buoyancy: 10.5, shake: true },
  { id: 'baguette', name: '바게트', mass: 0.5, raid: 0.25, motion: 'swing', range: 2.8, arc: 2.3, damage: 7, knock: 4, cooldown: 0.3 },
  { id: 'bowling', carry: 'sling', name: '볼링공', mass: 2, raid: 0.65, motion: 'roll', range: 26, arc: 0, damage: 24, knock: 20, cooldown: 1.0 },
  { id: 'guitar', name: '기타', mass: 1, raid: 0.55, motion: 'swing', range: 3.1, arc: 2.4, damage: 13, knock: 10, cooldown: 0.52 },
  { id: 'broom', name: '빗자루', mass: 0.5, raid: 0.2, motion: 'swing', range: 3.9, arc: 2.9, damage: 8, knock: 7, cooldown: 0.5 },
];
export const cargoById = (id) => CARGO.find((c) => c.id === id) || CARGO[0];
// 오른손은 로프 액션 전용. 짐은 왼손: 작은/긴 짐은 직접 들고,
// 크고 무거운 짐은 왼손에서 줄로 매달고 간다.
export const carryOf = (cargo) => cargo.carry || 'hand';

// 마을에서 받을 때 랜덤. 직전 짐과 같은 건 피한다. fixedId가 있으면 고정
// (초입 연출 단계에서 첫 짐 프라이팬 고정에 쓸 구조).
export function pickCargo(rng = Math.random, excludeId = null, fixedId = null) {
  if (fixedId) return cargoById(fixedId);
  let pick = CARGO[Math.floor(rng() * CARGO.length) % CARGO.length];
  if (pick.id === excludeId) pick = CARGO[(CARGO.indexOf(pick) + 1 + Math.floor(rng() * 5)) % CARGO.length];
  return pick;
}

// 얼음은 시간이 지나면 녹아 질량이 줄고(1.5→0.6, 100초) 크기도 줄어든다.
export function massAt(cargo, age) {
  if (!cargo.melt) return cargo.mass;
  return cargo.mass + (0.6 - cargo.mass) * Math.min(1, age / 100);
}
export function scaleAt(cargo, age) {
  if (!cargo.melt) return 1;
  return 1 - 0.45 * Math.min(1, age / 100);
}

// ---- 절차 텍스처 (외부 파일 없이 형태가 읽히게) ----
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}
const texCache = {};
function texture(kind) {
  if (texCache[kind]) return texCache[kind];
  const draw = {
    watermelon: (g, w, h) => {
      g.fillStyle = '#3f9e4d';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1e5c2e';
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        for (let y = 0; y <= h; y += 8) {
          const x = (i / 8) * w + Math.sin(y * 0.05 + i) * 5;
          y === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
        }
        g.lineWidth = 9;
        g.strokeStyle = '#1e5c2e';
        g.stroke();
      }
    },
    pumpkin: (g, w, h) => {
      for (let i = 0; i < 10; i++) {
        const grad = g.createLinearGradient((i / 10) * w, 0, ((i + 1) / 10) * w, 0);
        grad.addColorStop(0, '#c95f10');
        grad.addColorStop(0.5, '#f08a24');
        grad.addColorStop(1, '#c95f10');
        g.fillStyle = grad;
        g.fillRect((i / 10) * w, 0, w / 10 + 1, h);
      }
    },
    wood: (g, w, h) => {
      g.fillStyle = '#c99a5b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#a87c40';
      for (let i = 0; i < 26; i++) {
        g.beginPath();
        const y = (i / 26) * h + Math.sin(i * 7) * 2;
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + 3, w * 0.7, y - 3, w, y);
        g.lineWidth = 1.4;
        g.stroke();
      }
    },
    weave: (g, w, h) => {
      g.fillStyle = '#b07c3e';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 12; x++) {
          g.fillStyle = (x + y) % 2 ? '#c98f4a' : '#96682f';
          g.fillRect((x / 12) * w, (y / 8) * h, w / 12 - 1, h / 8 - 1);
        }
    },
    burlap: (g, w, h) => {
      g.fillStyle = '#a9834f';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8a6a3c';
      g.lineWidth = 1;
      for (let i = 0; i < w; i += 5) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
      }
    },
    straw: (g, w, h) => {
      g.fillStyle = '#d9b45c';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        g.strokeStyle = i % 3 ? '#c39f3f' : '#ecd084';
        g.beginPath();
        const x = (i / 90) * w;
        g.moveTo(x, 0);
        g.lineTo(x + Math.sin(i * 3.1) * 6, h);
        g.stroke();
      }
    },
  }[kind];
  texCache[kind] = canvasTex(256, 256, draw);
  return texCache[kind];
}

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key))
    matCache.set(
      key,
      new T.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05, ...opts }),
    );
  return matCache.get(key);
}
function part(group, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  group.add(m);
  return m;
}
const sph = (r, w = 20, h = 14) => new T.SphereGeometry(r, w, h);
const cyl = (rt, rb, h, s = 16) => new T.CylinderGeometry(rt, rb, h, s);
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const cone = (r, h, s = 14) => new T.ConeGeometry(r, h, s);
const torus = (r, t, s = 20) => new T.TorusGeometry(r, t, 10, s);

// 짐 메시: 그립(손잡이)이 원점, 본체는 +Y 방향. 들고 있는 자세와 휘두르기는
// HeldCargo가 방향 벡터로 정한다.
// 본 모델은 Blender로 만든 GLB(skybound/models/, 원본 스크립트
// tools/blender/cargo_models.py)다. 아래 절차 빌더는 GLB 로드 실패 시 폴백.
const glbTemplates = new Map();
export function cargoModelsLoaded() {
  return glbTemplates.size;
}
export async function preloadCargoModels() {
  if (typeof document === 'undefined') return 0;
  const loader = new GLTFLoader();
  const ids = [...CARGO.map((c) => c.id), 'egg'];
  await Promise.allSettled(
    ids.map(async (id) => {
      const gltf = await loader.loadAsync('models/' + id + '.glb');
      gltf.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      glbTemplates.set(id, gltf.scene);
    }),
  );
  if (glbTemplates.size < ids.length)
    console.warn('짐 GLB 일부 로드 실패, 절차 메시 폴백:', ids.length - glbTemplates.size);
  return glbTemplates.size;
}
export function buildCargoMesh(id) {
  const template = glbTemplates.get(id);
  if (template) {
    const mesh = template.clone(true);
    mesh.userData.id = id;
    mesh.userData.glb = true;
    return mesh;
  }
  return buildCargoMeshProcedural(id);
}
function buildCargoMeshProcedural(id) {
  const g = new T.Group();
  g.userData.id = id;
  switch (id) {
    case 'pan': {
      part(g, box(0.07, 0.46, 0.035), mat(0x2b2f36, { metalness: 0.6, roughness: 0.4 }), 0, 0.2, 0);
      part(g, cyl(0.36, 0.31, 0.09, 28), mat(0x33383f, { metalness: 0.75, roughness: 0.32 }), 0, 0.52, 0);
      part(g, cyl(0.315, 0.315, 0.02, 28), mat(0x8b95a1, { metalness: 0.85, roughness: 0.22 }), 0, 0.565, 0);
      part(g, torus(0.355, 0.022, 32), mat(0x22262c, { metalness: 0.7, roughness: 0.35 }), 0, 0.565, 0, Math.PI / 2);
      part(g, sph(0.035), mat(0xc7ccd4, { metalness: 0.9, roughness: 0.2 }), 0, 0.4, 0.045);
      break;
    }
    case 'bat': {
      const pts = [];
      for (const [r, y] of [[0.052, 0], [0.04, 0.04], [0.037, 0.3], [0.048, 0.55], [0.072, 0.8], [0.088, 1.0], [0.082, 1.1], [0.04, 1.16], [0.001, 1.18]])
        pts.push(new T.Vector2(r, y));
      part(g, new T.LatheGeometry(pts, 20), mat(0xffffff, { map: texture('wood'), roughness: 0.5 }));
      part(g, cyl(0.045, 0.045, 0.3, 14), mat(0x3a2c20, { roughness: 0.85 }), 0, 0.17, 0);
      part(g, torus(0.09, 0.014, 24), mat(0xc23b2e, { roughness: 0.45 }), 0, 0.94, 0, Math.PI / 2);
      break;
    }
    case 'tuna': {
      // 꼬리를 잡고 휘두른다: 꼬리가 그립, 머리가 위.
      part(g, cone(0.2, 0.34, 4), mat(0x2e5f7a, { roughness: 0.45 }), 0, 0.08, 0, Math.PI, Math.PI / 4, 0, 1, 1, 0.28);
      part(g, sph(0.5, 24, 18), mat(0x3d7ca3, { roughness: 0.38 }), 0, 0.62, 0, 0, 0, 0, 0.46, 1.18, 0.3);
      part(g, sph(0.5, 24, 18), mat(0xd9e6ec, { roughness: 0.42 }), 0, 0.58, 0.055, 0, 0, 0, 0.4, 1.05, 0.26);
      part(g, cone(0.16, 0.3, 4), mat(0x2e5f7a), 0, 0.78, -0.17, -0.5, Math.PI / 4, 0, 1, 1, 0.25);
      for (const s of [-1, 1]) {
        part(g, cone(0.09, 0.26, 4), mat(0xe8b13c), s * 0.2, 0.42, 0.02, 0, 0, s * 1.9, 1, 1, 0.3);
        part(g, sph(0.035), mat(0x10151c, { roughness: 0.25 }), s * 0.13, 1.06, 0.1);
      }
      part(g, torus(0.17, 0.016, 20), mat(0x2a4d63), 0, 0.98, 0.03, 0.35, 0, 0, 1, 1.25, 1);
      for (let i = 0; i < 7; i++)
        part(g, sph(0.05 + (i % 3) * 0.02), mat(0xf2fafc, { roughness: 0.9 }), Math.sin(i * 2.4) * 0.16, 0.35 + i * 0.11, 0.13, 0, 0, 0, 1, 0.55, 0.4);
      break;
    }
    case 'watermelon': {
      part(g, sph(0.36, 26, 20), mat(0xffffff, { map: texture('watermelon'), roughness: 0.42 }), 0, 0.34, 0, 0, 0, 0, 0.94, 1.12, 0.94);
      part(g, cyl(0.025, 0.04, 0.16, 8), mat(0x4a6b2f), 0.03, 0.78, 0, 0, 0, -0.4);
      break;
    }
    case 'pumpkin': {
      part(g, sph(0.4, 26, 20), mat(0xffffff, { map: texture('pumpkin'), roughness: 0.5 }), 0, 0.32, 0, 0, 0, 0, 1, 0.8, 1);
      part(g, cyl(0.035, 0.06, 0.22, 8), mat(0x5d7a35), 0.02, 0.68, 0, 0, 0, -0.35);
      part(g, torus(0.09, 0.018, 16), mat(0x6d8f3a), 0.14, 0.72, 0, 0.4, 0.6, 0);
      break;
    }
    case 'eggs': {
      part(g, cyl(0.31, 0.22, 0.27, 20), mat(0xffffff, { map: texture('weave'), roughness: 0.85, side: T.DoubleSide }), 0, 0.16, 0);
      part(g, torus(0.31, 0.028, 24), mat(0x8a5a28, { roughness: 0.8 }), 0, 0.3, 0, Math.PI / 2);
      const handle = part(g, torus(0.27, 0.024, 24), mat(0xa06a30, { roughness: 0.8 }), 0, 0.3, 0);
      handle.scale.set(1, 1, 1);
      handle.geometry = new T.TorusGeometry(0.27, 0.024, 10, 24, Math.PI);
      const eggAt = [[0, 0.36, 0], [0.16, 0.33, 0.08], [-0.16, 0.33, 0.08], [0.09, 0.33, -0.14], [-0.1, 0.33, -0.13], [0.02, 0.44, -0.02]];
      for (const [x, y, z] of eggAt)
        part(g, sph(0.085, 16, 12), mat(0xfff3dc, { roughness: 0.35 }), x, y, z, 0, 0, 0, 0.88, 1.12, 0.88);
      break;
    }
    case 'egg': {
      part(g, sph(0.09, 16, 12), mat(0xfff3dc, { roughness: 0.35 }), 0, 0, 0, 0, 0, 0, 0.88, 1.12, 0.88);
      break;
    }
    case 'chicken': {
      const body = part(g, sph(0.3, 22, 16), mat(0xf7e3b8, { roughness: 0.9 }), 0, 0.34, 0, -0.25, 0, 0, 0.92, 1, 1.12);
      body.name = 'chickenBody';
      for (let i = -1; i <= 1; i++)
        part(g, cone(0.09, 0.42, 6), mat(i ? 0xf3e3c2 : 0xe8b13c, { roughness: 0.9 }), i * 0.09, 0.62, -0.3, -0.9 + Math.abs(i) * 0.25, 0, i * 0.35, 0.55, 1, 1);
      part(g, sph(0.17, 18, 14), mat(0xf7e3b8, { roughness: 0.9 }), 0, 0.68, 0.24);
      for (let i = 0; i < 3; i++)
        part(g, sph(0.055), mat(0xe23b2e, { roughness: 0.55 }), 0, 0.86, 0.16 + i * 0.09, 0, 0, 0, 0.55, 1, 1);
      part(g, cone(0.055, 0.16, 10), mat(0xf29b2e, { roughness: 0.5 }), 0, 0.66, 0.44, Math.PI / 2 + 0.25);
      part(g, sph(0.05), mat(0xe23b2e), 0, 0.54, 0.36, 0, 0, 0, 0.7, 1.2, 0.7);
      for (const s of [-1, 1]) {
        part(g, sph(0.028), mat(0x14181f), s * 0.11, 0.72, 0.36);
        const wing = part(g, sph(0.24, 16, 12), mat(0xeed3a0, { roughness: 0.92 }), s * 0.27, 0.4, -0.02, 0, 0, s * 0.5, 0.32, 0.85, 1.15);
        wing.name = s < 0 ? 'wingL' : 'wingR';
        part(g, cyl(0.018, 0.018, 0.24, 6), mat(0xf29b2e), s * 0.1, 0.02, 0.05, 0.3, 0, s * 0.15);
        for (let t = -1; t <= 1; t++)
          part(g, cyl(0.011, 0.011, 0.11, 5), mat(0xf29b2e), s * 0.1 + t * 0.035, -0.1, 0.12, Math.PI / 2.4, t * 0.5, 0);
      }
      break;
    }
    case 'ice': {
      const ice = part(
        g,
        new T.IcosahedronGeometry(0.4, 0),
        mat(0x7fc4e8, { roughness: 0.16, metalness: 0.05, transparent: true, opacity: 0.94, flatShading: true }),
        0, 0.36, 0, 0.4, 0.7, 0.2, 0.9, 1.12, 0.9,
      );
      ice.name = 'iceCore';
      part(g, new T.IcosahedronGeometry(0.24, 0), mat(0xeaf7fd, { roughness: 0.35, flatShading: true, transparent: true, opacity: 0.85 }), 0.05, 0.4, 0.05, 1.1, 0.3, 0.6);
      for (let i = 0; i < 5; i++)
        part(g, cone(0.045, 0.2, 5), mat(0xd6f0fa, { roughness: 0.2, flatShading: true }), Math.sin(i * 2.2) * 0.3, 0.62, Math.cos(i * 2.2) * 0.3, Math.cos(i * 2.2) * 0.7, 0, -Math.sin(i * 2.2) * 0.7);
      break;
    }
    case 'gold': {
      part(g, sph(0.38, 22, 16), mat(0xffffff, { map: texture('burlap'), roughness: 0.95 }), 0, 0.34, 0, 0, 0, 0, 1, 1.05, 0.92);
      part(g, cyl(0.13, 0.2, 0.2, 14), mat(0xffffff, { map: texture('burlap'), roughness: 0.95 }), 0, 0.78, 0);
      part(g, torus(0.15, 0.03, 18), mat(0x6d4a24, { roughness: 0.9 }), 0, 0.72, 0, Math.PI / 2);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.13;
        part(g, cyl(0.07, 0.07, 0.018, 16), mat(0xf6c945, { metalness: 0.9, roughness: 0.22 }), Math.cos(a) * 0.09, 0.88 + (i % 2) * 0.03, Math.sin(a) * 0.09, 0.5 + i, a, 0.3);
      }
      for (let i = 0; i < 4; i++)
        part(g, cyl(0.06, 0.06, 0.016, 14), mat(0xf6c945, { metalness: 0.9, roughness: 0.25 }), Math.sin(i * 2.6) * 0.34, 0.22 + i * 0.13, 0.26, Math.PI / 2.3, 0, i);
      break;
    }
    case 'bell': {
      const pts = [];
      for (const [r, y] of [[0.001, 0.98], [0.1, 0.96], [0.17, 0.88], [0.21, 0.72], [0.23, 0.5], [0.27, 0.3], [0.35, 0.16], [0.39, 0.1], [0.38, 0.04], [0.3, 0.02]])
        pts.push(new T.Vector2(r, y));
      part(g, new T.LatheGeometry(pts, 26), mat(0xc9973f, { metalness: 0.88, roughness: 0.3, side: T.DoubleSide }));
      part(g, torus(0.36, 0.03, 28), mat(0xa87c2c, { metalness: 0.88, roughness: 0.35 }), 0, 0.12, 0, Math.PI / 2);
      part(g, torus(0.235, 0.02, 24), mat(0xe3b85c, { metalness: 0.9, roughness: 0.25 }), 0, 0.52, 0, Math.PI / 2);
      part(g, torus(0.11, 0.03, 18), mat(0xa87c2c, { metalness: 0.88, roughness: 0.35 }), 0, 1.06, 0);
      part(g, sph(0.09), mat(0x6d5518, { metalness: 0.8, roughness: 0.4 }), 0, -0.02, 0);
      // 그립은 위쪽 고리: 종 전체를 아래로 내려 손에 고리가 오게 한다.
      g.children.forEach((c) => (c.position.y -= 1.06));
      break;
    }
    case 'fireworks': {
      const colors = [0xd63a2e, 0x2e8f6e, 0x2e5fd6, 0x8a3fd6, 0xe8a13c, 0xd63a7a];
      colors.forEach((color, i) => {
        const a = (i / colors.length) * Math.PI * 2;
        const x = i === 0 ? 0 : Math.cos(a) * 0.15;
        const z = i === 0 ? 0 : Math.sin(a) * 0.15;
        const h = 0.62 + (i % 3) * 0.09;
        part(g, cyl(0.075, 0.075, h, 14), mat(color, { roughness: 0.55 }), x, h / 2 + 0.05, z);
        part(g, cone(0.078, 0.13, 14), mat(0xf6ead2, { roughness: 0.6 }), x, h + 0.11, z);
        part(g, torus(0.076, 0.012, 16), mat(0xf6c945, { metalness: 0.6, roughness: 0.4 }), x, h * 0.62, z, Math.PI / 2);
        part(g, cyl(0.012, 0.012, 0.16, 5), mat(0x4a3a28), x + 0.03, h + 0.22, z, 0, 0, -0.5);
      });
      part(g, torus(0.24, 0.028, 20), mat(0x8a6a3c, { roughness: 0.9 }), 0, 0.24, 0, Math.PI / 2);
      part(g, torus(0.24, 0.028, 20), mat(0x8a6a3c, { roughness: 0.9 }), 0, 0.48, 0, Math.PI / 2);
      break;
    }
    case 'balloons': {
      const colors = [0xe23b4e, 0xf29b2e, 0xf6d13c, 0x3fae5a, 0x2e7fd6, 0x9a4fd6];
      const stringPts = [];
      colors.forEach((color, i) => {
        const a = (i / colors.length) * Math.PI * 2;
        const x = Math.cos(a) * 0.3;
        const z = Math.sin(a) * 0.3;
        const y = 1.15 + (i % 2) * 0.28 + Math.sin(i * 2.7) * 0.07;
        part(g, sph(0.27, 22, 16), mat(color, { roughness: 0.24 }), x, y, z, 0, 0, Math.cos(a) * 0.14, 0.92, 1.1, 0.92);
        part(g, cone(0.045, 0.09, 8), mat(color, { roughness: 0.4 }), x * 0.92, y - 0.33, z * 0.92, Math.PI);
        part(g, sph(0.07, 12, 8), mat(0xffffff, { roughness: 0.15, transparent: true, opacity: 0.55 }), x - 0.1, y + 0.13, z + 0.2, 0, 0, 0, 0.7, 1, 0.35);
        stringPts.push(new T.Vector3(0, 0, 0), new T.Vector3(x * 0.92, y - 0.36, z * 0.92));
      });
      const strings = new T.LineSegments(
        new T.BufferGeometry().setFromPoints(stringPts),
        new T.LineBasicMaterial({ color: 0xf2ead8 }),
      );
      g.add(strings);
      g.userData.balloons = true;
      break;
    }
    case 'baguette': {
      part(g, new T.CapsuleGeometry(0.115, 0.78, 6, 14), mat(0xd99a4a, { roughness: 0.72 }), 0, 0.52, 0, 0, 0, 0, 1, 1, 0.82);
      for (let i = 0; i < 4; i++)
        part(g, sph(0.09, 12, 8), mat(0xf2d492, { roughness: 0.8 }), 0.01, 0.3 + i * 0.19, 0.085, 0.5, 0, 0.65, 1.25, 0.42, 0.4);
      break;
    }
    case 'bowling': {
      part(g, sph(0.31, 26, 20), mat(0x2c2140, { roughness: 0.16, metalness: 0.25 }), 0, 0.3, 0);
      part(g, torus(0.305, 0.035, 32), mat(0x1fb6a6, { roughness: 0.25 }), 0, 0.3, 0, 1.15, 0.4, 0);
      part(g, torus(0.305, 0.022, 32), mat(0xd63a7a, { roughness: 0.25 }), 0, 0.3, 0, 0.5, -0.7, 0.4);
      for (const [x, y, z] of [[0.09, 0.52, 0.2], [-0.05, 0.56, 0.17], [0.03, 0.44, 0.27]])
        part(g, sph(0.042, 12, 8), mat(0x0c0a14, { roughness: 0.6 }), x, y, z);
      break;
    }
    case 'guitar': {
      const woodMat = mat(0xffffff, { map: texture('wood'), roughness: 0.48 });
      part(g, sph(0.34, 24, 18), woodMat, 0, 0.3, 0, 0, 0, 0, 1, 1.08, 0.34);
      part(g, sph(0.26, 22, 16), woodMat, 0, 0.66, 0, 0, 0, 0, 1, 1, 0.36);
      part(g, cyl(0.11, 0.11, 0.03, 20), mat(0x241812, { roughness: 0.7 }), 0, 0.62, 0.1, Math.PI / 2);
      part(g, torus(0.125, 0.016, 22), mat(0xe8d9b8), 0, 0.62, 0.105);
      part(g, box(0.2, 0.045, 0.03), mat(0x3a2618), 0, 0.3, 0.12);
      part(g, box(0.085, 0.62, 0.045), mat(0x6d4525, { roughness: 0.55 }), 0, 1.08, 0.02);
      part(g, box(0.11, 0.2, 0.05), mat(0x4a2e18, { roughness: 0.55 }), 0, 1.47, 0.02, 0, 0, 0.06);
      for (let i = -2; i <= 2; i++)
        part(g, box(0.006, 1.16, 0.006), mat(0xd8dde2, { metalness: 0.85, roughness: 0.3 }), i * 0.016, 0.92, 0.135);
      for (let i = 0; i < 5; i++)
        part(g, box(0.09, 0.012, 0.05), mat(0xc7ccd4, { metalness: 0.8 }), 0, 0.88 + i * 0.11, 0.045);
      // 그립은 넥: 몸통이 아래로 오게 뒤집어 든다.
      g.children.forEach((c) => {
        c.position.y = 1.05 - c.position.y;
        c.rotation.z += Math.PI;
        c.position.x *= -1;
      });
      break;
    }
    case 'broom': {
      // 자루 아래쪽을 잡고 솔이 위로 오게 든다 (휘두를 때 솔이 맞는다).
      part(g, cyl(0.032, 0.038, 1.12, 12), mat(0xa87c40, { roughness: 0.7 }), 0, 0.56, 0);
      part(g, cyl(0.3, 0.07, 0.54, 16), mat(0xffffff, { map: texture('straw'), roughness: 0.95 }), 0, 1.38, 0, 0, 0, 0, 1, 1, 0.55);
      part(g, torus(0.085, 0.026, 16), mat(0xc23b2e, { roughness: 0.7 }), 0, 1.14, 0, Math.PI / 2, 0, 0, 1, 1, 0.7);
      part(g, torus(0.13, 0.022, 16), mat(0x8a5a28, { roughness: 0.85 }), 0, 1.26, 0, Math.PI / 2, 0, 0, 1, 1, 0.6);
      break;
    }
    default:
      part(g, sph(0.3), mat(0xcccccc), 0, 0.3, 0);
  }
  return g;
}

// 들고 있는 짐 렌더. 오른손은 로프 전용이라 짐은 왼손(hand)에 있다.
// 작은/긴 짐은 왼손에 직접 들고, 큰 짐은 왼손에서 줄로 매달려 진자처럼 흔들린다.
// combat이 공격 자세(방향)를 주면 그걸 따르고, 평소에는 어깨에 걸친 자세로 흔들린다.
export class HeldCargo {
  constructor(scene) {
    this.scene = scene;
    this.group = new T.Group();
    scene.add(this.group);
    this.id = null;
    this.mesh = null;
    this.pop = 0;
    this.hidden = 0;
    this.introHidden = false; // 초입 연출에서 집어 들기 전까지 숨김
    this.flap = 0;
    this.sway = new T.Vector3();
    this.swayVel = new T.Vector3();
    // 매달기 줄: 왼손에서 짐 윗부분까지 잇는 실린더 + 매듭
    this.rope = new T.Mesh(
      new T.CylinderGeometry(0.03, 0.03, 1, 7),
      new T.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.9 }),
    );
    this.rope.castShadow = true;
    this.rope.visible = false;
    scene.add(this.rope);
    this.knot = new T.Mesh(
      new T.SphereGeometry(0.055, 10, 8),
      new T.MeshStandardMaterial({ color: 0x6d4a24, roughness: 0.9 }),
    );
    this.knot.visible = false;
    scene.add(this.knot);
    this._dir = new T.Vector3(0, 1, 0);
    this._q = new T.Quaternion();
    this._roll = new T.Quaternion();
  }
  get sling() {
    return carryOf(cargoById(this.id)) === 'sling';
  }
  setCargo(id) {
    if (this.id === id && this.mesh) return;
    if (this.mesh) this.group.remove(this.mesh);
    this.id = id;
    this.mesh = buildCargoMesh(id);
    this.group.add(this.mesh);
    const wl = this.mesh.getObjectByName('wingL');
    const wr = this.mesh.getObjectByName('wingR');
    this.wingBase = { l: wl ? wl.rotation.z : 0, r: wr ? wr.rotation.z : 0 };
    this.pop = 1;
    this.sway.set(0, 0, 0);
    this.swayVel.set(0, 0, 0);
  }
  refillPop() {
    this.pop = 1;
    this.hidden = 0;
  }
  hideFor(seconds) {
    this.hidden = seconds;
  }
  // pose: {hand(왼손), player, forward, right, velocity, grounded, speed, time,
  //        attackDir|null, attackKind, roll, scale}
  update(dt, pose) {
    if (!this.mesh) return;
    this.pop = Math.max(0, this.pop - dt * 3.2);
    this.hidden = Math.max(0, this.hidden - dt);
    this.group.visible = this.hidden <= 0 && !this.introHidden;
    this.rope.visible = this.knot.visible = this.group.visible && this.sling;
    if (!this.group.visible) return;
    const t = pose.time;
    const popScale = 1 + Math.sin(this.pop * Math.PI) * 0.22 * this.pop;
    this.group.scale.setScalar((pose.scale || 1) * popScale);
    if (this.sling) this.updateSling(dt, pose);
    else this.updateHand(dt, pose);
    if (this.id === 'chicken') {
      this.flap = Math.max(0, this.flap - dt);
      const a = this.flap > 0 ? Math.sin(t * 42) * 0.95 : Math.sin(t * 2.4) * 0.08;
      const wl = this.mesh.getObjectByName('wingL');
      const wr = this.mesh.getObjectByName('wingR');
      if (wl) wl.rotation.z = this.wingBase.l - a;
      if (wr) wr.rotation.z = this.wingBase.r + a;
    }
    if (this.id === 'balloons') this.mesh.rotation.z = Math.sin(t * 1.4) * 0.07;
  }
  updateHand(dt, pose) {
    const t = pose.time;
    let dir = pose.attackDir;
    if (!dir) {
      const sway = Math.sin(t * 2.1) * 0.05 + Math.min(0.35, pose.speed * 0.004);
      if (this.id === 'balloons') dir = this._dir.set(Math.sin(t * 1.3) * 0.14, 1, Math.cos(t * 1.1) * 0.1).normalize();
      else if (this.id === 'chicken' || this.id === 'eggs')
        dir = this._dir.copy(pose.forward).multiplyScalar(0.24).add(new T.Vector3(0, 1, 0)).normalize();
      else
        dir = this._dir
          .copy(pose.forward)
          .multiplyScalar(-0.16 - sway * 0.4)
          .addScaledVector(pose.right, -0.52)
          .add(new T.Vector3(0, 0.95, 0))
          .normalize();
    }
    this.group.position.copy(pose.hand);
    // 수령 연출: 짐이 주민 손 쪽으로 건네진다
    if (pose.handover) this.group.position.lerp(pose.handover.target, pose.handover.t);
    if (this.id === 'chicken' || this.id === 'eggs')
      this.group.position.addScaledVector(pose.right, -0.2).y += 0.04;
    if (this.id === 'balloons' && !pose.attackDir) this.group.position.y += Math.sin(t * 1.7) * 0.06;
    this._q.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    this._roll.setFromAxisAngle(new T.Vector3(0, 1, 0), pose.roll || 0);
    this.group.quaternion.copy(this._q).multiply(this._roll);
  }
  updateSling(dt, pose) {
    const t = pose.time;
    const ropeLen = 0.52;
    // 진자: 속도 변화에 늦게 따라오며 흔들린다. 비행 중엔 뒤로 처진다.
    const target = pose.velocity
      ? pose.velocity.clone().multiplyScalar(-0.028).clampLength(0, 0.85)
      : new T.Vector3();
    target.y = Math.min(0.25, target.y);
    const accel = target.sub(this.sway).multiplyScalar(26).addScaledVector(this.swayVel, -5.2);
    this.swayVel.addScaledVector(accel, Math.min(dt, 0.05));
    this.sway.addScaledVector(this.swayVel, Math.min(dt, 0.05));
    let anchor = pose.hand.clone();
    let hang;
    if (pose.attackDir && pose.player) {
      // 평타: 줄째로 휘둘러 짐이 큰 궤적을 그린다.
      const reach = pose.attackKind === 'slam' ? 1.85 : 1.65;
      hang = pose.player
        .clone()
        .add(new T.Vector3(0, 1.05, 0))
        .addScaledVector(pose.attackDir, reach);
      hang.y = Math.max(hang.y, pose.player.y + 0.42);
    } else {
      hang = anchor
        .clone()
        .add(this.sway)
        .add(new T.Vector3(Math.sin(t * 1.9) * 0.05, -ropeLen, Math.cos(t * 1.6) * 0.05));
    }
    // 짐 본체는 그룹 원점 위쪽에 있으므로, 매달린 중심이 hang에 오게 내린다.
    // 종은 고리가 원점이고 본체가 아래라 반대 오프셋이 필요하다.
    const hangOffset = { bell: 0.72, bowling: -0.3, fireworks: -0.42, gold: -0.38, ice: -0.36 }[this.id] ?? -0.34;
    this.group.position.copy(hang).add(new T.Vector3(0, hangOffset, 0));
    const tilt = this.sway.clone().multiplyScalar(0.55);
    const dir = this._dir.set(tilt.x, 1, tilt.z).normalize();
    if (pose.attackDir && this.id === 'gold') dir.copy(pose.attackDir);
    if (pose.attackDir && this.id === 'bell') dir.copy(pose.attackDir).negate();
    this._q.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    this._roll.setFromAxisAngle(new T.Vector3(0, 1, 0), (pose.roll || 0) + Math.sin(t * 0.9) * 0.14);
    this.group.quaternion.copy(this._q).multiply(this._roll);
    // 줄: 왼손 → 짐 윗부분
    const top = hang.clone().add(new T.Vector3(0, this.id === 'bell' ? 0.78 : 0.36, 0));
    const delta = top.clone().sub(anchor);
    const len = Math.max(0.05, delta.length());
    this.rope.position.copy(anchor).addScaledVector(delta, 0.5);
    this.rope.scale.set(1, len, 1);
    this.rope.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
    this.knot.position.copy(top);
  }
  startFlap() {
    this.flap = 0.55;
  }
}
