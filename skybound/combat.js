import * as T from 'three';
import { buildCargoMesh, HeldCargo, scaleAt } from './cargo.js';
import { floorAt, wallAt, regionAt } from './regions.js';
import { buildings as valleyBuildings } from './valley.js';
import { createBody } from './body.js';
import { buildPostOffice } from './postoffice.js';
import { Threats } from './threats.js';

const V = T.Vector3;
const up = new V(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- 사람 캐릭터 ----
// 주민·도둑은 유저(body.js)와 같은 래그돌 솔버(createBody)를 쓴다:
// 색·모자·복면·자루만 다르고 죽으면 힘없이 쓰러진다(failed).
// 대공 조준수(threats.js)는 같은 문법의 makePerson을 쓴다. 도형 조합 사람 금지.
// 공통 문법(블룸 태권도 실측): 피부 0xffbb84 계열, 머리 r0.192·세로 0.92,
// 흰자 r0.083 중심 앞 0.177·옆 0.081로 튀어나오고 동공 r0.023, 납작한 귀,
// 네이비 라테 머리캡+밴드. 상의·바지·신발은 색 분리(맨다리/흰 다리 금지),
// 팔다리는 테이퍼 스팬으로 실루엣을 만든다.
const personOvalGeo = new T.SphereGeometry(1, 18, 12);
function personOval(parent, material, x, y, z, rx, ry, rz) {
  const mesh = new T.Mesh(personOvalGeo, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
function personSpan(parent, material, a, b, width) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mesh = new T.Mesh(personOvalGeo, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.scale.set(width, len * 0.5 + width * 0.55, width);
  mesh.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
// 굵은 쪽(w0)→얇은 쪽(w1) 테이퍼 스팬 (body.js tapered와 같은 문법)
function personTaper(parent, material, a, b, w0, w1) {
  personSpan(parent, material, a, a.clone().lerp(b, 0.58), w0);
  personSpan(parent, material, a.clone().lerp(b, 0.42), b, w1);
}
const shadeHex = (color, f) => new T.Color(color).multiplyScalar(f).getHex();
const derivePantsHex = (clothes) => {
  const c = new T.Color(clothes);
  const hsl = {};
  c.getHSL(hsl);
  return c.setHSL(hsl.h, Math.min(0.55, hsl.s * 0.72), Math.min(0.3, hsl.l * 0.52)).getHex();
};
function makePerson({
  clothes,
  skin = 0xffbb84,
  pants = null,
  shoes = 0x4a3626,
  accent = 0xf31a21,
  hat = null,
  mask = false,
  scale = 1,
  belly = 0,
  sack = false,
}) {
  const g = new T.Group();
  const mats = [];
  const m = (color, opts = {}) => {
    const material = new T.MeshStandardMaterial({ color, roughness: 0.83, ...opts });
    mats.push(material);
    return material;
  };
  const skinMat = m(skin);
  const cloth = m(clothes);
  const clothDark = m(shadeHex(clothes, 0.78));
  const pantsMat = m(pants ?? derivePantsHex(clothes));
  const shoeMat = m(shoes);
  const shoeToeMat = m(shadeHex(shoes, 1.35));
  const sockMat = m(0xfff5da);
  const accentMat = m(accent);
  const ink = m(0x11182e, { roughness: 0.5 });
  const hipY = 0.92;
  const chestY = 1.4;
  const shoulderX = 0.24 + belly * 0.09;
  // 다리: 바지색 테이퍼 허벅지 → 무릎 → 바지 정강이 → 양말 → 신발+밑창
  const legs = [-1, 1].map((s) => {
    const pivot = new T.Group();
    pivot.position.set(s * 0.11, hipY, 0);
    g.add(pivot);
    const knee = new V(s * 0.015, -0.42, 0.02);
    personTaper(pivot, pantsMat, new V(0, 0, 0), knee, 0.118, 0.098);
    personOval(pivot, pantsMat, knee.x, knee.y, knee.z, 0.09, 0.09, 0.09);
    const shin = new T.Group();
    shin.position.copy(knee);
    shin.rotation.x = 0.1;
    pivot.add(shin);
    const ankle = new V(0, -0.39, -0.02);
    personTaper(shin, pantsMat, new V(0, 0, 0), ankle, 0.086, 0.064);
    personSpan(shin, sockMat, ankle.clone().setY(-0.32), ankle, 0.058);
    const toe = new V(0, -0.425, 0.105);
    personSpan(shin, shoeMat, ankle, toe, 0.07);
    personOval(shin, shoeToeMat, toe.x, toe.y, toe.z, 0.066, 0.058, 0.066);
    personSpan(shin, accentMat, ankle.clone().add(new V(0, -0.04, 0)), toe.clone().add(new V(0, -0.04, 0)), 0.034);
    pivot.userData.shin = shin;
    return pivot;
  });
  // 몸통: 골반(바지) → 잘록한 허리 → 어깨, 벨트·칼라로 경계 분리, 목은 피부
  const waistY = hipY + (chestY - hipY) * 0.42;
  personTaper(g, cloth, new V(0, hipY + 0.04, 0), new V(0, waistY, 0.01), 0.188 + belly * 0.05, 0.163 + belly * 0.05);
  personTaper(g, cloth, new V(0, waistY, 0.01), new V(0, chestY, 0.02), 0.163 + belly * 0.05, 0.192 + belly * 0.05);
  personOval(g, pantsMat, 0, hipY + 0.01, 0, 0.205 + belly * 0.05, 0.158, 0.158 + belly * 0.04);
  personOval(g, cloth, 0, chestY, 0.02, 0.238 + belly * 0.05, 0.148, 0.148 + belly * 0.04);
  if (belly) personOval(g, cloth, 0, waistY, 0.1, 0.2, 0.2, 0.165);
  personOval(g, accentMat, 0, hipY + 0.15, 0.005, 0.188 + belly * 0.05, 0.034, 0.188 + belly * 0.05);
  personSpan(g, skinMat, new V(0, chestY + 0.1, 0.025), new V(0, chestY + 0.24, 0.03), 0.074);
  personOval(g, accentMat, 0, chestY + 0.155, 0.025, 0.148, 0.042, 0.148);
  if (sack) {
    personOval(g, m(0xa9834f, { roughness: 0.95 }), 0, 1.14, -0.34, 0.29, 0.34, 0.25);
    personOval(g, m(0x96754a, { roughness: 0.95 }), 0, 1.47, -0.36, 0.13, 0.13, 0.12);
  }
  // 팔: 반소매 윗팔(상의+커프) → 피부 아래팔 → 손
  const arms = [-1, 1].map((s) => {
    const pivot = new T.Group();
    pivot.position.set(s * shoulderX, chestY + 0.06, 0.01);
    g.add(pivot);
    const elbow = new V(s * 0.04, -0.31, 0.02);
    personTaper(pivot, cloth, new V(0, 0, 0), elbow, 0.094, 0.08);
    personOval(pivot, clothDark, elbow.x, elbow.y, elbow.z, 0.079, 0.079, 0.079);
    const fore = new T.Group();
    fore.position.copy(elbow);
    fore.rotation.x = -0.32;
    pivot.add(fore);
    const handPos = new V(s * 0.02, -0.29, 0.03);
    personTaper(fore, skinMat, new V(0, 0, 0), handPos, 0.068, 0.056);
    personOval(fore, skinMat, handPos.x, handPos.y, handPos.z, 0.072, 0.082, 0.072);
    const hand = new T.Group();
    hand.position.copy(handPos);
    fore.add(hand);
    pivot.userData.fore = fore;
    pivot.userData.hand = hand;
    return pivot;
  });
  // 머리: 태권도 실측 r0.192·세로 0.92, 납작한 귀, 튀어나온 흰자+동공+하이라이트
  const head = new T.Group();
  head.position.set(0, 1.67, 0.03);
  g.add(head);
  personOval(head, skinMat, 0, 0, 0, 0.192, 0.177, 0.192);
  for (const s of [-1, 1]) personOval(head, skinMat, s * 0.182, -0.018, -0.012, 0.028, 0.049, 0.041);
  if (!mask) {
    // 코·볼·입 (body.js와 같은 최소 표정)
    personOval(head, m(shadeHex(skin, 0.88)), 0, -0.048, 0.182, 0.023, 0.019, 0.021);
    for (const s of [-1, 1]) personOval(head, m(0xef8f6f), s * 0.118, -0.062, 0.148, 0.034, 0.021, 0.02);
    personSpan(head, ink, new V(-0.03, -0.089, 0.172), new V(0, -0.102, 0.176), 0.0085);
    personSpan(head, ink, new V(0, -0.102, 0.176), new V(0.03, -0.089, 0.172), 0.0085);
  }
  const drawEyes = () => {
    for (const s of [-1, 1]) {
      personOval(head, m(0xfffaf1), s * 0.081, 0.01, 0.177, 0.083, 0.088, 0.083);
      personOval(head, ink, s * 0.081, 0.01, 0.242, 0.023, 0.025, 0.023);
      personOval(head, m(0xfffaf1), s * 0.081 - 0.008 * s, 0.019, 0.261, 0.007, 0.007, 0.005);
    }
  };
  // 모자·머리는 머리(r0.192)에 붙는 크기만 쓴다. 머리보다 넓은 버섯형 금지.
  if (mask) {
    // 복면: 두건 캡 + 코·입을 가리는 하관 천, 눈은 그 위로 튀어나온다
    personOval(head, m(0x2e2e3a, { roughness: 0.92 }), 0, 0.075, -0.035, 0.205, 0.135, 0.205);
    personOval(head, m(0x23232e, { roughness: 0.92 }), 0, -0.078, 0.098, 0.152, 0.102, 0.098);
    personOval(head, m(0x23232e), 0.09, 0.02, -0.19, 0.055, 0.055, 0.055);
    drawEyes();
  } else {
    drawEyes();
    if (hat === 'straw') {
      personOval(head, m(0xe3c878, { roughness: 0.95 }), 0, 0.125, 0, 0.365, 0.026, 0.365);
      personOval(head, m(0xd9b95c, { roughness: 0.95 }), 0, 0.165, 0, 0.198, 0.085, 0.198);
      personOval(head, m(0xe3c878, { roughness: 0.95 }), 0, 0.228, 0, 0.152, 0.062, 0.152);
      personOval(head, accentMat, 0, 0.138, 0, 0.204, 0.022, 0.204);
    } else if (hat === 'scarf') {
      personOval(head, accentMat, 0, 0.075, -0.03, 0.203, 0.13, 0.203);
      personOval(head, m(shadeHex(accent, 0.82)), 0.175, 0.01, -0.07, 0.058, 0.058, 0.058);
      personTaper(head, accentMat, new V(0.175, 0.01, -0.07), new V(0.21, -0.24, -0.13), 0.052, 0.034);
    } else if (hat === 'hair') {
      personOval(head, m(0x4a3220, { roughness: 0.92 }), 0, 0.08, -0.035, 0.2, 0.125, 0.2);
      personOval(head, m(0x3d2919, { roughness: 0.92 }), 0, 0.185, -0.125, 0.084, 0.08, 0.084);
      for (const s of [-1, 1])
        personTaper(head, m(0x4a3220, { roughness: 0.92 }), new V(s * 0.172, 0.03, -0.01), new V(s * 0.185, -0.15, -0.03), 0.046, 0.032);
    } else if (hat === 'cap') {
      personOval(head, m(0x3c4a3a, { roughness: 0.9 }), 0, 0.085, -0.02, 0.203, 0.115, 0.203);
      personOval(head, m(0x33402f, { roughness: 0.9 }), 0, 0.058, 0.205, 0.142, 0.023, 0.148);
      personOval(head, m(0x2c382a), 0, 0.192, -0.02, 0.038, 0.03, 0.038);
    } else {
      // 네이비 라테 머리캡(아래 넓고 위로 좁아짐) + 액센트 팀 밴드
      const hairMat = m(0x192039, { roughness: 0.9 });
      personOval(head, hairMat, 0, 0.092, -0.024, 0.198, 0.108, 0.198);
      personOval(head, hairMat, 0, 0.148, -0.036, 0.168, 0.082, 0.168);
      personOval(head, hairMat, 0, 0.188, -0.046, 0.128, 0.056, 0.128);
      personOval(head, accentMat, 0, 0.068, -0.02, 0.204, 0.024, 0.204);
    }
  }
  g.scale.setScalar(scale);
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.42, 20),
    new T.MeshBasicMaterial({ color: 0x18223a, transparent: true, opacity: 0.26, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);
  return {
    group: g,
    armL: arms[0],
    armR: arms[1],
    foreL: arms[0].userData.fore,
    foreR: arms[1].userData.fore,
    handL: arms[0].userData.hand,
    handR: arms[1].userData.hand,
    legL: legs[0],
    legR: legs[1],
    shinL: legs[0].userData.shin,
    shinR: legs[1].userData.shin,
    head,
    mats,
    phase: Math.random() * 9,
  };
}

function animatePerson(p, dt, speed, { armRaise = 0, flail = 0, hop = 0, lean = 0 } = {}) {
  p.phase += dt * (2 + speed * 2.6);
  const swing = clamp(speed / 5, 0, 1) * 0.85;
  const s = Math.sin(p.phase);
  p.legL.rotation.x = s * swing;
  p.legR.rotation.x = -s * swing;
  if (flail) {
    p.armL.rotation.x = Math.sin(p.phase * 3.1) * 2.2;
    p.armR.rotation.x = Math.cos(p.phase * 2.7) * 2.2;
    p.armL.rotation.z = 0.9;
    p.armR.rotation.z = -0.9;
  } else if (armRaise) {
    p.armL.rotation.x = -2.7 + Math.sin(p.phase * 2) * 0.25;
    p.armR.rotation.x = -2.7 + Math.cos(p.phase * 2) * 0.25;
    p.armL.rotation.z = 0.35;
    p.armR.rotation.z = -0.35;
  } else {
    p.armL.rotation.x = -s * swing * 0.9;
    p.armR.rotation.x = s * swing * 0.9;
    p.armL.rotation.z = 0.14;
    p.armR.rotation.z = -0.14;
  }
  if (p.foreL && p.foreR) {
    const bend = flail ? Math.sin(p.phase * 3.4) * 0.7 : armRaise ? -0.25 : -0.38 - swing * 0.35;
    p.foreL.rotation.x = bend;
    p.foreR.rotation.x = flail ? Math.cos(p.phase * 3.0) * 0.7 : bend;
  }
  if (p.shinL && p.shinR) {
    p.shinL.rotation.x = 0.12 + Math.max(0, -Math.sin(p.phase)) * swing * 0.85;
    p.shinR.rotation.x = 0.12 + Math.max(0, Math.sin(p.phase)) * swing * 0.85;
  }
  p.bob = Math.abs(Math.cos(p.phase)) * 0.07 * clamp(speed / 5, 0, 1) + (hop ? Math.abs(Math.sin(p.phase * 1.6)) * 0.22 : 0);
  p.group.rotation.x = lean + clamp(speed / 22, 0, 0.28);
}

const THIEF_TYPES = {
  grunt: { hp: 30, speed: 5.4, damage: 6, range: 2.0, windup: 0.34, recover: 0.55, knock: 7, scale: 0.96, clothes: 0x3a3f52, circle: 3.4 },
  brute: { hp: 115, speed: 3.4, damage: 13, range: 3.1, windup: 0.62, recover: 1.15, knock: 16, scale: 1.48, clothes: 0x5a3a34, circle: 4.6 },
  thrower: { hp: 24, speed: 5.8, damage: 5, range: 15, windup: 0.42, recover: 1.25, knock: 4, scale: 0.94, clothes: 0x44523c, circle: 13 },
};
const VILLAGER_CLOTHES = [0x2e8f86, 0xe2704e, 0xe3b13c, 0x8a7fd6, 0x5da653, 0x4e7fd6, 0xd65a8a];
const VILLAGER_PANTS = [0x2f3a5e, 0x5b4632, 0x33523f, 0x4a3550, 0x6b3a2e, 0x2e4a5e, 0x54442a];
// 태권도 피부 0xffbb84를 중심으로 한 변주. 흰색 계열은 유령처럼 보여 금지.
const SKINS = [0xffbb84, 0xf2a56f, 0xffc79a, 0xe08a52, 0xc97e4f, 0x9c5f3a];

export class Combat {
  constructor(scene, journey, sfx) {
    this.scene = scene;
    this.journey = journey;
    this.sfx = sfx;
    this.held = new HeldCargo(scene);
    this.villages = new Map();
    this.thieves = [];
    this.projectiles = [];
    this.shards = [];
    this.particles = [];
    this.attack = null;
    this.cooldown = 0;
    this.combo = 0;
    this.invuln = 0;
    this.shake = 0;
    this.time = 0;
    this.raidActive = false;
    this.flash = new T.PointLight(0xffc266, 0, 26, 1.6);
    scene.add(this.flash);
    // 대공 견제 + 거인 보스 (PRD 7·8장)
    this.threats = new Threats(scene, journey, sfx, {
      makePerson,
      animatePerson,
      combat: this,
    });
    this.syncVillages();
    this.held.setCargo(journey.cargo.id);
  }
  get remaining() {
    return this.thieves.filter((t) => t.state !== 'dead' && t.state !== 'gone').length;
  }
  get bodyAttack() {
    if (!this.attack) return null;
    const a = this.attack;
    return { kind: a.kind, t: clamp(a.t / a.dur, 0, 1), side: a.side, angle: a.angle };
  }
  // NPC 래그돌 한 스텝: 유저와 같은 솔버. 이동 속도는 위치 변화에서 구한다.
  stepBody(actor, dt, { pose = null, attack = null, hop = 0 } = {}) {
    if (dt <= 0) return;
    actor.bodyVel = actor.bodyVel || new V();
    actor.prevPos = actor.prevPos || actor.pos.clone();
    const vel = actor.pos.clone().sub(actor.prevPos).divideScalar(dt);
    actor.prevPos.copy(actor.pos);
    actor.bodyVel.lerp(vel, Math.min(1, dt * 10));
    const p = actor.pos.clone();
    if (hop) p.y += Math.abs(Math.sin(this.time * 6 + (actor.seed || 0))) * 0.16;
    actor.body.step({
      p,
      v: actor.bodyVel,
      forward: new V(Math.sin(actor.yaw || 0), 0, Math.cos(actor.yaw || 0)),
      grounded: actor.pos.y <= floorAt(actor.pos.x, actor.pos.z) + 0.08,
      charge: 0,
      kick: null,
      anchor: null,
      aim: null,
      impact: 0,
      dt: Math.min(dt, 1 / 30),
      ground: floorAt,
      failed: actor.state === 'dead',
      pose,
      attack,
      flash: actor.flash || 0,
    });
  }
  postOffice(villageId) {
    return this.villages.get(villageId)?.post || null;
  }
  // 우체국 직원: 첫 주민. 죽었으면 살아 있는 다른 주민이 맡는다.
  clerk(villageId) {
    const entry = this.villages.get(villageId);
    if (!entry) return null;
    return entry.list.find((v) => v.clerk && v.state !== 'dead') || entry.list.find((v) => v.state !== 'dead') || null;
  }
  resolveColliders(f) {
    for (const entry of this.villages.values()) {
      const c = entry.post?.collider;
      if (!c) continue;
      const dx = f.p.x - c.x;
      const dz = f.p.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r && d > 0.01 && f.p.y < floorAt(c.x, c.z) + 4.6) {
        f.p.x = c.x + (dx / d) * c.r;
        f.p.z = c.z + (dz / d) * c.r;
      }
    }
  }

  // ---- 마을 주민 ----
  hidePoints(village) {
    const near = [...valleyBuildings, ...(regionAt(village.x, village.z).town?.buildings || [])].filter(
      (b) => Math.hypot(b.x - village.x, b.z - village.z) < village.radius + 30,
    );
    if (near.length)
      return near.map((b) => {
        const dx = village.x - b.x;
        const dz = village.z - b.z;
        const d = Math.hypot(dx, dz) || 1;
        const off = Math.hypot(b.w, b.d) / 2 + 0.6;
        return { x: b.x + (dx / d) * off, z: b.z + (dz / d) * off };
      });
    return Array.from({ length: 6 }, (_, i) => ({
      x: village.x + Math.cos(i * 1.05) * 13,
      z: village.z + Math.sin(i * 1.05) * 13,
    }));
  }
  clearSpot(x, z) {
    for (let i = 0; i < 16; i++) {
      const a = i * 0.7;
      const nx = x + Math.cos(a) * i * 0.9;
      const nz = z + Math.sin(a) * i * 0.9;
      if (!wallAt(nx, nz, floorAt(nx, nz))) return { x: nx, z: nz };
    }
    return { x, z };
  }
  ensureVillagers(village) {
    if (this.villages.has(village.id)) return this.villages.get(village.id);
    const hides = this.hidePoints(village);
    const count = 6;
    const list = [];
    // 우체국은 마을 공통 시설. 출발지 바람고개는 창고가 그 역할을 한다.
    const post = village.id === 'origin' ? null : buildPostOffice(this.scene, village);
    for (let i = 0; i < count; i++) {
      const clerk = i === 0 && !!post;
      const body = createBody(this.scene, {
        suit: clerk ? 0x397e81 : VILLAGER_CLOTHES[i % VILLAGER_CLOTHES.length],
        pants: clerk ? 0x2c3e50 : VILLAGER_PANTS[i % VILLAGER_PANTS.length],
        accent: clerk ? 0xc14a36 : VILLAGER_CLOTHES[(i + 3) % VILLAGER_CLOTHES.length],
        skin: SKINS[i % SKINS.length],
        hat: clerk ? 'cap' : i % 3 === 0 ? 'straw' : i % 3 === 1 ? 'scarf' : 'hair',
        scarf: false,
        scale: rand(0.92, 1.05),
      });
      const a = (i / count) * Math.PI * 2 + rand(-0.4, 0.4);
      const r = rand(3.5, 10);
      const spot = clerk
        ? { x: post.counter.x, z: post.counter.z }
        : this.clearSpot(village.x + Math.cos(a) * r, village.z + Math.sin(a) * r);
      const pos = new V(spot.x, 0, spot.z);
      pos.y = floorAt(pos.x, pos.z);
      list.push({
        body,
        pos,
        vel: new V(),
        village,
        state: 'wander',
        target: pos.clone(),
        wait: rand(0, 3),
        hide: hides[i % hides.length],
        seed: Math.random() * 9,
        yaw: rand(0, Math.PI * 2),
        hp: 30,
        flash: 0,
        clerk,
        poseOverride: null,
        stageTarget: null,
      });
    }
    const entry = { village, list, post };
    this.villages.set(village.id, entry);
    return entry;
  }
  syncVillages() {
    const keep = new Set([this.journey.leg.from.id, this.journey.leg.to.id]);
    for (const [id, entry] of this.villages) {
      if (keep.has(id)) continue;
      for (const v of entry.list) v.body.dispose(this.scene);
      entry.post?.dispose();
      this.villages.delete(id);
    }
    this.ensureVillagers(this.journey.leg.from);
    this.ensureVillagers(this.journey.leg.to);
  }
  setVillagerState(villageId, state) {
    const entry = this.villages.get(villageId);
    if (!entry) return;
    for (const v of entry.list) {
      if (v.state === 'dead') continue;
      v.state = state;
      if (state !== 'hidden') v.body.setVisible(true);
    }
  }

  // ---- 도둑 ----
  spawnThieves(kinds, village) {
    this.clearThieves();
    this.raidActive = true;
    kinds.forEach((kind, i) => {
      const def = THIEF_TYPES[kind];
      const body = createBody(this.scene, {
        suit: def.clothes,
        pants: kind === 'brute' ? 0x3a2a22 : kind === 'thrower' ? 0x2c3626 : 0x22242e,
        shoes: 0x2a2018,
        accent: 0x8a2f2a,
        skin: SKINS[(i + 2) % SKINS.length],
        mask: kind !== 'thrower',
        hat: kind === 'thrower' ? 'cap' : null,
        scarf: false,
        scale: def.scale,
        belly: kind === 'brute' ? 1.35 : 1,
        sack: kind !== 'brute',
      });
      let club = null;
      if (kind === 'brute') {
        club = new T.Group();
        const wood = new T.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.85 });
        const handle = new T.Mesh(new T.CylinderGeometry(0.045, 0.06, 0.85, 10), wood);
        handle.position.y = -0.32;
        const head = new T.Mesh(new T.SphereGeometry(0.17, 12, 10), wood);
        head.position.y = -0.78;
        head.scale.set(1, 1.25, 1);
        club.add(handle, head);
        club.scale.setScalar(def.scale);
        this.scene.add(club);
      }
      const a = (i / kinds.length) * Math.PI * 2 + rand(-0.5, 0.5);
      const r = clamp(village.radius * 0.6, 15, 27);
      const spot = this.clearSpot(village.x + Math.cos(a) * r, village.z + Math.sin(a) * r);
      const pos = new V(spot.x, 0, spot.z);
      pos.y = floorAt(pos.x, pos.z);
      // 체력 바
      const bar = new T.Group();
      const bg = new T.Mesh(
        new T.PlaneGeometry(0.95, 0.13),
        new T.MeshBasicMaterial({ color: 0x1c1c26, transparent: true, opacity: 0.82, depthWrite: false, depthTest: false, side: T.DoubleSide }),
      );
      const fg = new T.Mesh(
        new T.PlaneGeometry(0.9, 0.09),
        new T.MeshBasicMaterial({ color: 0xe84e3c, depthWrite: false, depthTest: false, side: T.DoubleSide }),
      );
      fg.position.z = 0.01;
      bg.renderOrder=998; fg.renderOrder=999; bar.add(bg, fg);
      this.scene.add(bar);
      this.thieves.push({
        kind,
        def,
        body,
        club,
        pos,
        vel: new V(),
        hp: def.hp,
        maxHp: def.hp,
        state: 'enter',
        timer: rand(0.9, 1.5),
        cooldown: rand(0.4, 1.1),
        flash: 0,
        blind: 0,
        hitByRoll: null,
        bar,
        barFg: fg,
        yaw: 0,
        village,
        slot: (i / Math.max(1,kinds.length)) * Math.PI * 2,
        strafeDir: i % 2 ? 1 : -1,
        comboLeft: 0,
        deadTimer: 0,
        seed: Math.random() * 9,
      });
    });
  }
  clearThieves() {
    for (const t of this.thieves) {
      t.body.dispose(this.scene);
      this.scene.remove(t.bar);
      if (t.club) this.scene.remove(t.club);
    }
    this.thieves = [];
    this.raidActive = false;
  }
  damageThief(thief, damage, dir, knock, cargoId) {
    if (thief.state === 'dead' || thief.state === 'gone') return;
    // 빈틈(recover)에는 더 아프게: 예고 보고 피한 뒤 반격하는 리듬 보상
    const vuln = thief.state === 'recover' ? 1.5 : thief.state === 'windup' ? 1.2 : 1;
    thief.hp -= Math.round(damage * vuln);
    thief.flash = 0.16;
    const resist = thief.kind === 'brute' ? 0.42 : 1;
    if (thief.hp <= 0) {
      // 처치: 도망이 아니라 마지막 타격에 마을 바깥으로 강하게 날아간다.
      // 타격 방향 + 마을 중심에서 바깥 방향을 합쳐 "내쫓았다"가 읽히게 한다.
      thief.state = 'dead';
      thief.deadTimer = 0;
      thief.bar.visible = false;
      const out = thief.pos.clone().sub(new V(thief.village.x, thief.pos.y, thief.village.z)).setY(0);
      if (out.lengthSq() < 0.1) out.copy(dir).setY(0);
      out.normalize();
      const launch = dir.clone().setY(0).normalize().multiplyScalar(0.65).addScaledVector(out, 0.75).normalize();
      const power = thief.kind === 'brute' ? 13 : 19;
      thief.vel.copy(launch.multiplyScalar(power));
      thief.vel.y = thief.kind === 'brute' ? 8.5 : 11.5;
      this.hitstop = 0.09;
      this.shake = Math.max(this.shake, 0.65);
      this.sfx.grunt();
      this.dropSack(thief.pos);
      this.burst(thief.pos.clone().add(new V(0, 1.2 * thief.def.scale, 0)), [0xffe9a8, 0xffffff, 0xffb03c], 20, 6);
    } else {
      thief.vel.addScaledVector(dir, knock * resist * 1.25);
      thief.vel.y += knock * 0.2 * resist;
      // 예고 중 맞으면 공격이 끊긴다 (선공 보상), 덩치는 덜 끊긴다
      if (thief.state !== 'windup' || thief.kind !== 'brute') {
        thief.state = 'stunned';
        thief.timer = thief.kind === 'brute' ? 0.14 : 0.32;
      }
      this.hitstop = Math.max(this.hitstop || 0, 0.035);
      this.shake = Math.max(this.shake, 0.22);
      this.sfx.grunt();
    }
    this.sfx.hit(cargoId);
    this.burst(thief.pos.clone().add(new V(0, 1.2 * thief.def.scale, 0)), [0xffe9a8, 0xffffff], 9, 4);
  }
  // 주민도 때리면 맞고, 죽으면 래그돌로 쓰러진다 (패널티는 미확정 근사: 없음).
  damageVillager(v, damage, dir, knock, cargoId) {
    if (v.state === 'dead' || v.state === 'hidden') return;
    v.hp -= damage;
    v.flash = 0.16;
    v.vel.addScaledVector(dir, knock);
    v.vel.y += knock * 0.18;
    this.sfx.grunt();
    this.sfx.hit(cargoId);
    this.burst(v.pos.clone().add(new V(0, 1.2, 0)), [0xffe9a8, 0xffffff], 7, 3.2);
    if (v.hp <= 0) {
      v.state = 'dead';
      v.poseOverride = null;
      v.stageTarget = null;
    } else if (v.state === 'wander' || v.state === 'receive') {
      v.state = 'panic';
      v.wait = 2.2;
    }
  }
  // 범위 타격 대상: 도둑 + 주민 (자동 조준은 도둑만 본다)
  hittables() {
    const list = [];
    for (const t of this.thieves) if (t.state !== 'dead' && t.state !== 'gone') list.push({ actor: t, thief: true });
    for (const entry of this.villages.values())
      for (const v of entry.list) if (v.state !== 'dead' && v.state !== 'hidden') list.push({ actor: v, thief: false });
    return list;
  }
  dropSack(pos) {
    const sack = new T.Group();
    const body = new T.Mesh(
      new T.SphereGeometry(0.3, 14, 10),
      new T.MeshStandardMaterial({ color: 0xa9834f, roughness: 0.95 }),
    );
    body.scale.set(1, 0.92, 0.9);
    body.position.y = 0.26;
    const neck = new T.Mesh(
      new T.CylinderGeometry(0.09, 0.15, 0.18, 10),
      new T.MeshStandardMaterial({ color: 0x96754a, roughness: 0.95 }),
    );
    neck.position.y = 0.56;
    sack.add(body, neck);
    sack.position.set(pos.x + rand(-0.6, 0.6), floorAt(pos.x, pos.z), pos.z + rand(-0.6, 0.6));
    this.scene.add(sack);
    this.shards.push({ mesh: sack, vel: new V(), spin: new V(), life: 6, rest: true, fade: true });
  }
  hurtPlayer(damage, dir, knock) {
    if (this.invuln > 0 || this.journey.f.rolling || this.journey.failed || (this.journey.phase !== 'combat' && this.journey.phase !== 'boss')) return;
    this.invuln = 0.75;
    const f = this.journey.f;
    f.v.addScaledVector(dir, knock);
    if (knock > 10) {
      f.v.y = Math.max(f.v.y, 5.2);
      f.grounded = false;
      f.charging = false;
      f.charge = 0;
    }
    this.shake = Math.max(this.shake, knock > 10 ? 0.55 : 0.3);
    this.journey.hurt(damage);
    if (!this.journey.failed) this.journey.message('강탈 −' + damage, 1.1, 'damage');
  }

  // ---- 평타 ----
  tryAttack() {
    const j = this.journey;
    if (j.failed || j.phase === 'deliver' || this.cooldown > 0 || this.attack) return false;
    const cargo = j.cargo;
    this.combo++;
    // 흔들기: 금화·종·풍선은 세 번째 콤보마다 흔들어 범위 타격 (모션 변주)
    const kind = cargo.shake && this.combo % 3 === 0 ? 'shake' : cargo.motion;
    const f = j.f;
    // 자동 조준 보조: 정면 55도 안 가장 가까운 도둑 쪽으로 방향을 맞춘다.
    let aimYaw = Math.atan2(f.forward.x, -f.forward.z);
    let target = null;
    let best = Infinity;
    const reach = kind === 'throw' || kind === 'roll' ? 27 : cargo.range + 2.6;
    for (const t of this.thieves) {
      if (t.state === 'dead' || t.state === 'gone') continue;
      const d = t.pos.distanceTo(f.p);
      if (d > reach || d >= best) continue;
      const to = Math.atan2(t.pos.x - f.p.x, -(t.pos.z - f.p.z));
      let diff = Math.atan2(Math.sin(to - aimYaw), Math.cos(to - aimYaw));
      if (Math.abs(diff) > 0.96 && kind !== 'throw' && kind !== 'roll') continue;
      if ((kind === 'throw' || kind === 'roll') && Math.abs(diff) > 1.25) continue;
      best = d;
      target = t;
      aimYaw = to;
    }
    // 거인 보스전: 평타는 안 먹히지만 몸을 거인 쪽으로 돌려 보여준다.
    if (!target && this.threats.bossActive && f.grounded) {
      const bossPos = this.threats.boss.root;
      if (Math.hypot(bossPos.x - f.p.x, bossPos.z - f.p.z) < 14)
        aimYaw = Math.atan2(bossPos.x - f.p.x, -(bossPos.z - f.p.z));
    }
    if ((target || this.threats.bossActive) && f.grounded) {
      // 몸을 적 쪽으로 돌린다 (카메라도 함께, 작은 각도만)
      let diff = Math.atan2(Math.sin(aimYaw - f.yaw), Math.cos(aimYaw - f.yaw));
      f.yaw += clamp(diff, -0.85, 0.85);
      f.look(0, 0);
      aimYaw = f.yaw;
    }
    const side = Math.random() < 0.28 ? (this.lastSide || 1) : -(this.lastSide || 1);
    this.lastSide = side;
    const dur =
      (kind === 'swing' ? 0.34 : kind === 'slam' ? 0.62 : kind === 'shake' ? 0.55 : 0.5) *
      rand(0.88, 1.14) *
      (0.75 + cargo.cooldown * 0.45);
    this.attack = {
      kind,
      cargo,
      t: 0,
      dur,
      side,
      yaw: aimYaw,
      target,
      startAngle: side * (cargo.arc / 2 + rand(0.05, 0.42)),
      endAngle: -side * (cargo.arc / 2 + rand(0, 0.3)),
      angle: 0,
      struck: false,
      released: false,
      hitSet: new Set(),
      lift: rand(0.1, 0.5),
    };
    this.cooldown = cargo.cooldown * rand(0.94, 1.08);
    if (f.grounded && (kind === 'swing' || kind === 'slam' || kind === 'shake'))
      f.v.addScaledVector(f.forward, kind === 'slam' ? 1.4 : 2.4);
    return true;
  }
  attackDir() {
    const a = this.attack;
    if (!a) return null;
    const t = clamp(a.t / a.dur, 0, 1);
    const fwd = new V(Math.sin(a.yaw), 0, -Math.cos(a.yaw));
    const right = new V().crossVectors(fwd, up);
    let dir;
    if (a.kind === 'swing') {
      const e = 1 - Math.pow(1 - t, 2.4);
      a.angle = a.startAngle + (a.endAngle - a.startAngle) * e;
      dir = fwd
        .clone()
        .multiplyScalar(Math.cos(a.angle))
        .addScaledVector(right, Math.sin(a.angle))
        .addScaledVector(up, Math.sin(t * Math.PI) * a.lift - 0.08)
        .normalize();
    } else if (a.kind === 'slam') {
      a.angle = 0;
      if (t < 0.42) {
        const e = t / 0.42;
        dir = fwd.clone().multiplyScalar(-0.55 * e).addScaledVector(up, 0.35 + e).normalize();
      } else {
        const e = (t - 0.42) / 0.58;
        dir = fwd.clone().multiplyScalar(0.25 + e * 0.95).addScaledVector(up, 1.25 - e * 1.85).normalize();
      }
    } else if (a.kind === 'shake') {
      dir = fwd
        .clone()
        .multiplyScalar(0.72)
        .addScaledVector(right, Math.sin(t * 30) * 0.34)
        .addScaledVector(up, 0.62 + Math.cos(t * 30) * 0.2)
        .normalize();
    } else {
      // throw / roll: 뒤로 젖혔다가 앞으로
      const wind = t < 0.38 ? t / 0.38 : 1 - (t - 0.38) / 0.62;
      dir = fwd
        .clone()
        .multiplyScalar(0.65 - wind * 1.15)
        .addScaledVector(up, 0.45 + wind * 0.55)
        .normalize();
    }
    // 넥·자루·고리를 잡는 짐은 본체가 그립 반대쪽에 있다.
    if (a.cargo.id === 'guitar') dir.negate();
    return dir;
  }
  strike() {
    const a = this.attack;
    const { cargo } = a;
    const f = this.journey.f;
    const fwd = new V(Math.sin(a.yaw), 0, -Math.cos(a.yaw));
    this.sfx.swing(cargo.id);
    let hitAny = false;
    if (this.threats.bossActive) {
      const bossPos = this.threats.boss.root;
      if (Math.hypot(bossPos.x - f.p.x, bossPos.z - f.p.z) < cargo.range + 4.2) {
        this.threats.plainAttackFeedback();
        hitAny = true;
      }
    }
    for (const { actor: t, thief } of this.hittables()) {
      if (a.hitSet.has(t)) continue;
      const to = t.pos.clone().sub(f.p);
      const d = Math.hypot(to.x, to.z);
      const range = a.kind === 'shake' ? cargo.range * 0.92 : cargo.range;
      if (d > range + 0.45 * (t.def?.scale ?? 1)) continue;
      if (Math.abs(t.pos.y - f.p.y) > 2.6) continue;
      const angle = Math.acos(clamp(to.setY(0).normalize().dot(fwd), -1, 1));
      const arc = a.kind === 'slam' ? cargo.arc : a.kind === 'shake' ? Math.PI : cargo.arc;
      if (angle > arc / 2 + 0.25) continue;
      a.hitSet.add(t);
      const dir = to.normalize();
      dir.y = 0.12;
      if (thief) this.damageThief(t, cargo.damage, dir.normalize(), cargo.knock, cargo.id);
      else this.damageVillager(t, cargo.damage, dir.normalize(), cargo.knock, cargo.id);
      hitAny = true;
    }
    if (a.kind === 'slam') {
      this.shake = Math.max(this.shake, hitAny ? 0.5 : 0.32);
      this.burst(f.p.clone().addScaledVector(fwd, 1.6).add(new V(0, 0.25, 0)), [0xd8c9a8, 0xb8a888], 12, 4.5);
      if (!hitAny) this.sfx.hit(cargo.id);
    }
    if (a.kind === 'shake' && !hitAny && cargo.id === 'gold') this.sfx.coins(6);
  }
  releaseThrow() {
    const a = this.attack;
    const { cargo } = a;
    const f = this.journey.f;
    const fwd = new V(Math.sin(a.yaw), 0, -Math.cos(a.yaw));
    const origin = this.held.sling
      ? this.held.group.position.clone().add(new V(0, 0.4, 0))
      : f.p.clone().add(new V(0, 1.55, 0)).addScaledVector(fwd, 0.5);
    let vel;
    if (a.target && a.target.state !== 'dead') {
      const tp = a.target.pos.clone().add(new V(0, 1.05 * a.target.def.scale, 0));
      const dist = tp.distanceTo(origin);
      const speed = cargo.id === 'eggs' ? 27 : cargo.id === 'chicken' ? 19 : 23;
      const flight = dist / speed;
      vel = tp
        .sub(origin)
        .divideScalar(flight)
        .add(new V(0, 0.5 * 17 * flight, 0));
      vel.addScaledVector(a.target.vel, 0.35);
    } else {
      vel = fwd.clone().multiplyScalar(cargo.id === 'bowling' ? 17 : 21).add(new V(0, cargo.id === 'bowling' ? 0 : 6.5, 0));
    }
    if (cargo.id === 'bowling') {
      vel.y = 0;
      origin.y = floorAt(origin.x, origin.z) + 0.31;
    }
    const meshId = cargo.id === 'eggs' ? 'egg' : cargo.id;
    const mesh = buildCargoMesh(meshId);
    if (cargo.id === 'ice') mesh.scale.setScalar(scaleAt(cargo, this.journey.cargoAge));
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      cargo,
      vel,
      spin: new V(rand(-7, 7), rand(-5, 5), rand(-7, 7)),
      life: 6,
      state: 'fly',
      hitSet: new Set(),
      enemy: false,
    });
    this.sfx.swing(cargo.id);
    if (cargo.id === 'chicken') this.sfx.cluck(true);
    // 리필 연출: 잠깐 비었다가 새 짐이 팝업된다 (바구니는 그대로).
    if (cargo.id !== 'eggs') {
      this.held.hideFor(0.3);
      setTimeout(() => this.held.refillPop(), 300);
    }
  }
  preStep(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (!this.attack) return;
    const a = this.attack;
    a.t += dt;
    const t = a.t / a.dur;
    if ((a.kind === 'swing' || a.kind === 'slam' || a.kind === 'shake') && !a.struck && t >= (a.kind === 'slam' ? 0.72 : 0.42)) {
      a.struck = true;
      this.strike();
    }
    if ((a.kind === 'throw' || a.kind === 'roll') && !a.released && t >= 0.38) {
      a.released = true;
      this.releaseThrow();
    }
    if (t >= 1) this.attack = null;
  }

  // ---- 파편·입자 ----
  burst(pos, colors, n, speed) {
    for (let i = 0; i < n; i++) {
      const mesh = new T.Mesh(
        new T.TetrahedronGeometry(rand(0.05, 0.13)),
        new T.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.6, flatShading: true }),
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.shards.push({
        mesh,
        vel: new V(rand(-1, 1), rand(0.2, 1.3), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1)),
        spin: new V(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
        life: rand(0.7, 1.4),
      });
    }
  }
  breakProjectile(p, at) {
    const { cargo } = p;
    if (cargo.explode) {
      this.sfx.explode();
      this.flash.position.copy(at).add(new V(0, 0.6, 0));
      this.flash.intensity = 260;
      this.shake = Math.max(this.shake, 0.5);
      this.burst(at, [0xffd23c, 0xff7a2e, 0xe83a2e, 0xfff2c8, 0x3fae5a, 0x2e7fd6], 34, 9);
    } else if (cargo.shards) {
      this.burst(at, cargo.shards, cargo.id === 'eggs' ? 10 : 22, cargo.id === 'eggs' ? 3.4 : 6.5);
      this.sfx.hit(cargo.id);
    }
    if (cargo.aoe) {
      for (const { actor: t, thief } of this.hittables()) {
        const d = t.pos.distanceTo(at);
        if (d > cargo.aoe + 0.5) continue;
        const dir = t.pos.clone().sub(at).setY(0.15).normalize();
        const fall = 1 - (d / (cargo.aoe + 0.5)) * 0.45;
        if (thief) this.damageThief(t, Math.round(cargo.damage * fall), dir, cargo.knock * fall, cargo.id);
        else this.damageVillager(t, Math.round(cargo.damage * fall), dir, cargo.knock * fall, cargo.id);
      }
    }
  }

  // ---- 이벤트 ----
  handleEvent(kind, data) {
    const j = this.journey;
    this.threats.handleEvent(kind, data);
    if (kind === 'boss') {
      this.syncVillages();
      this.setVillagerState(data.village.id, 'flee');
    }
    if (kind === 'raid') {
      this.syncVillages();
      this.setVillagerState(data.village.id, 'flee');
      this.spawnThieves(data.kinds, data.village);
      this.sfx.grunt();
    } else if (kind === 'deliver') {
      // 배달 연출은 delivery.js가 맡는다. 주민은 공터로 모인다.
      this.setVillagerState(j.leg.to.id, 'gather');
      this.sfx.cheer();
    } else if (kind === 'delivered') {
      this.setVillagerState(j.leg.from.id, 'wander');
      this.syncVillages();
      this.held.setCargo(j.cargo.id);
      this.sfx.pop();
    } else if (kind === 'defeat') {
      this.raidActive = false; // 패배 시 도둑은 그 자리에 남는다
    } else if (kind === 'restart' || kind === 'retry') {
      this.clearThieves();
      this.clearProjectiles();
      this.syncVillages();
      for (const entry of this.villages.values())
        for (const v of entry.list) {
          if (v.state === 'dead') continue;
          v.state = 'wander';
          v.body.setVisible(true);
        }
      this.held.setCargo(j.cargo.id);
    } else if (kind === 'chickenFlap') {
      this.held.startFlap();
      this.sfx.cluck(true);
    } else if (kind === 'hurt') {
      this.sfx.hurt();
    }
  }
  clearProjectiles() {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
  }

  // ---- 업데이트 ----
  moveActor(actor, dt, desired, speed) {
    const to = desired.clone().sub(actor.pos).setY(0);
    const d = to.length();
    if (d < 0.05) return 0;
    const step = Math.min(d, speed * dt);
    to.normalize();
    const nx = actor.pos.x + to.x * step;
    const nz = actor.pos.z + to.z * step;
    // 지붕 절벽: 걸어서 지붕 높이로 순간이동하지 않는다 (도둑 지붕 어색함의 근본원인)
    if (floorAt(nx, nz) - actor.pos.y > 1.7) return d;
    if (wallAt(actor.pos.x, actor.pos.z, actor.pos.y) || !wallAt(nx, nz, actor.pos.y)) {
      actor.pos.x = nx;
      actor.pos.z = nz;
    } else if (!wallAt(nx, actor.pos.z, actor.pos.y)) actor.pos.x = nx;
    else if (!wallAt(actor.pos.x, nz, actor.pos.y)) actor.pos.z = nz;
    actor.yaw = Math.atan2(to.x, to.z);
    return d;
  }
  // 넉백 물리 (주민·도둑 공용)
  knockPhysics(actor, dt) {
    if (actor.vel.lengthSq() <= 0.01 && actor.pos.y <= floorAt(actor.pos.x, actor.pos.z) + 0.02) return;
    actor.vel.y -= 22 * dt;
    const kx = actor.pos.x + actor.vel.x * dt;
    const kz = actor.pos.z + actor.vel.z * dt;
    if (!wallAt(kx, actor.pos.z, actor.pos.y)) actor.pos.x = kx;
    else actor.vel.x = 0;
    if (!wallAt(actor.pos.x, kz, actor.pos.y)) actor.pos.z = kz;
    else actor.vel.z = 0;
    actor.pos.y += actor.vel.y * dt;
    const gy = floorAt(actor.pos.x, actor.pos.z);
    if (actor.pos.y <= gy) {
      actor.pos.y = gy;
      actor.vel.y = 0;
      actor.vel.x *= Math.exp(-7 * dt);
      actor.vel.z *= Math.exp(-7 * dt);
    } else {
      actor.vel.x *= Math.exp(-0.6 * dt);
      actor.vel.z *= Math.exp(-0.6 * dt);
    }
  }
  updateVillagers(dt) {
    const j = this.journey;
    for (const entry of this.villages.values()) {
      const isDestination = entry.village.id === j.leg.to.id;
      entry.list.forEach((v, i) => {
        v.flash = Math.max(0, v.flash - dt);
        if (v.state === 'hidden') {
          v.body.setVisible(false);
          return;
        }
        v.body.setVisible(true);
        this.knockPhysics(v, dt);
        let pose = v.poseOverride;
        let hop = 0;
        if (v.state === 'dead') {
          // 래그돌로 쓰러진 채 남는다
        } else if (v.stageTarget) {
          // 배달 연출이 지정한 자리로 이동 (직원·모인 주민)
          const d = this.moveActor(v, dt, v.stageTarget, 4.4);
          if (d <= 0.35 && v.stageFace) v.yaw = Math.atan2(v.stageFace.x - v.pos.x, v.stageFace.z - v.pos.z);
        } else if (v.state === 'flee') {
          const d = this.moveActor(v, dt, new V(v.hide.x, 0, v.hide.z), 5.6);
          pose = d > 0.4 ? 'flail' : pose;
          if (d <= 0.45) v.state = 'hidden';
        } else if (v.state === 'panic') {
          // 맞으면 비명을 지르며 도망간다
          v.wait -= dt;
          const away = v.pos.clone().sub(j.f.p).setY(0);
          if (away.lengthSq() < 0.1) away.set(1, 0, 0);
          this.moveActor(v, dt, v.pos.clone().addScaledVector(away.normalize(), 12), 5.8);
          pose = 'flail';
          if (v.wait <= 0) v.state = 'wander';
        } else if (v.state === 'gather' && isDestination && entry.post) {
          // 공터 반원형으로 모여 배달을 지켜본다
          const { center, dir } = entry.post;
          const side = new V(-dir.z, 0, dir.x);
          const slot = (i - (entry.list.length - 1) / 2) * 1.7;
          const spot = center.clone().addScaledVector(dir, 5.6).addScaledVector(side, slot + (v.clerk ? 3.4 : 0));
          const d = this.moveActor(v, dt, spot, 4.2);
          if (d <= 0.5) {
            v.yaw = Math.atan2(j.f.p.x - v.pos.x, j.f.p.z - v.pos.z);
            pose = pose || 'wave';
            hop = 1;
          }
        } else {
          v.wait -= dt;
          const home = v.clerk && entry.post ? entry.post.counter : null;
          const target = home && v.pos.distanceTo(home) > 6 ? home : v.target;
          const d = this.moveActor(v, dt, target, 1.7);
          if (d <= 0.4 && v.wait <= 0) {
            const a = Math.random() * Math.PI * 2;
            const r = rand(2.5, 11);
            const cx = home ? home.x : entry.village.x;
            const cz = home ? home.z : entry.village.z;
            v.target.set(cx + Math.cos(a) * (home ? r * 0.35 : r), 0, cz + Math.sin(a) * (home ? r * 0.35 : r));
            if (wallAt(v.target.x, v.target.z, floorAt(v.target.x, v.target.z))) v.target.copy(v.pos);
            v.wait = rand(1.5, 5);
          }
        }
        if (v.vel.y === 0 && v.state !== 'dead') {
          const groundY = floorAt(v.pos.x, v.pos.z);
          v.pos.y += (groundY - v.pos.y) * Math.min(1, dt * 14);
        }
        this.stepBody(v, dt, { pose, hop });
      });
    }
  }
  updateThieves(dt, camera) {
    // 전투 패턴 이론 적용: 예고(telegraph)→공격→빈틈(recover) 리듬,
    // 공격 토큰(동시 예고 제한)으로 난전 방지, 거리 유지·서클링으로 간격 싸움,
    // 예고 중 추적 제한으로 회피 가능하게, 빈틈 반격 보상(damageThief).
    const j = this.journey;
    const f = j.f;
    const village = j.leg.to;
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.12; }
    const attackers = this.thieves.filter((t) => t.state === 'windup' || t.state === 'strike').length;
    const tokenLimit = this.thieves.length >= 4 ? 2 : 1;
    for (const t of this.thieves) {
      if (t.state === 'gone') continue;
      let pose = null;
      let attackPose = null;
      t.flash = Math.max(0, t.flash - dt);
      t.cooldown -= dt;
      const toPlayer = f.p.clone().sub(t.pos).setY(0);
      const distPlayer = toPlayer.length();
      const dirP = distPlayer > 0.01 ? toPlayer.clone().divideScalar(distPlayer) : new V(1, 0, 0);
      const playerNearVillage = Math.hypot(f.p.x - village.x, f.p.z - village.z) < village.radius + 30;
      this.knockPhysics(t, dt);
      const facePlayer = () => { t.yaw = Math.atan2(toPlayer.x, toPlayer.z); };
      if (t.state === 'dead') {
        t.deadTimer += dt; // 래그돌로 날아가 쓰러진 채 남는다
      } else if (t.blind > 0) {
        t.blind -= dt;
        const dest = t.pos.clone().add(new V(Math.sin(this.time * 2.3 + t.pos.x), 0, Math.cos(this.time * 1.9 + t.pos.z)).multiplyScalar(6));
        this.moveActor(t, dt, dest, 2.4);
        pose = 'flail';
        if (t.blind <= 0) t.state = 'circle';
      } else if (t.state === 'stunned') {
        t.timer -= dt;
        pose = 'flail';
        if (t.timer <= 0) { t.state = 'circle'; t.cooldown = Math.max(t.cooldown, 0.35); }
      } else if (t.state === 'enter') {
        // 주민 위협하며 빠르게 진입, 유저가 보이면 간격 싸움으로
        t.timer -= dt;
        const dest = new V(village.x + Math.cos(t.slot) * 6, 0, village.z + Math.sin(t.slot) * 6);
        this.moveActor(t, dt, dest, t.def.speed * 1.25);
        pose = 'wave';
        if (t.timer <= 0) t.state = 'circle';
      } else if (j.phase === 'combat' && playerNearVillage && !j.failed) {
        if (t.kind === 'thrower') {
          if (t.state === 'windup') {
            t.timer -= dt; pose = 'reach'; facePlayer();
            if (t.timer <= 0) {
              this.throwRock(t);
              if (t.comboLeft > 0) { t.comboLeft--; t.timer = 0.38; }
              else { t.state = 'recover'; t.timer = t.def.recover; }
            }
          } else if (t.state === 'recover') {
            t.timer -= dt; facePlayer();
            // 빈틈에도 거리는 벌린다 (다가가면 도망이 정체성)
            if (distPlayer < 10) this.moveActor(t, dt, t.pos.clone().addScaledVector(dirP, -12), t.def.speed);
            if (t.timer <= 0) { t.state = 'circle'; t.cooldown = rand(0.2, 0.6); }
          } else if (distPlayer < 8.5) {
            // 유저 접근 시 옆으로 빠지며 거리 회복 (구석 몰림 방지)
            const side = new V(-dirP.z, 0, dirP.x).multiplyScalar(t.strafeDir * 6);
            this.moveActor(t, dt, t.pos.clone().addScaledVector(dirP, -13).add(side), t.def.speed * 1.15);
            if (Math.random() < dt * 0.4) t.strafeDir *= -1;
          } else if (distPlayer > 19) {
            this.moveActor(t, dt, f.p, t.def.speed);
          } else {
            facePlayer();
            const strafe = new V(-dirP.z, 0, dirP.x).multiplyScalar(t.strafeDir * 5);
            this.moveActor(t, dt, t.pos.clone().add(strafe), 2.4);
            if (Math.random() < dt * 0.5) t.strafeDir *= -1;
            if (t.cooldown <= 0 && attackers < tokenLimit + 1 && Math.abs(f.p.y - t.pos.y) < 7) {
              t.state = 'windup'; t.timer = t.def.windup; t.comboLeft = Math.random() < 0.45 ? 1 : 0;
              this.sfx.grunt();
            }
          }
        } else if (t.state === 'windup') {
          // 예고: 크게 젖히고, 추적은 느리게만 (옆으로 피하면 빗나간다)
          t.timer -= dt;
          const prog = 1 - Math.max(0, t.timer) / t.def.windup;
          attackPose = { kind: t.kind === 'brute' ? 'slam' : 'swing', t: 0.08 + prog * 0.2, side: t.strafeDir, angle: 2.1 };
          const want = Math.atan2(toPlayer.x, toPlayer.z);
          let diff = Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw));
          t.yaw += clamp(diff, -dt * (t.kind === 'brute' ? 1.1 : 2.0), dt * (t.kind === 'brute' ? 1.1 : 2.0));
          if (t.timer <= 0) {
            t.state = 'strike';
            t.timer = t.kind === 'brute' ? 0.22 : 0.16;
            t.struck = false;
            // 돌진 방향 고정: 예고 끝 방향으로 파고든다
            t.lunge = new V(Math.sin(t.yaw), 0, Math.cos(t.yaw));
            this.sfx.whoosh(t.kind === 'brute' ? 0.55 : 1.25);
          }
        } else if (t.state === 'strike') {
          t.timer -= dt;
          attackPose = { kind: t.kind === 'brute' ? 'slam' : 'swing', t: 0.72, side: t.strafeDir, angle: -1.4 };
          const lungeSpeed = t.kind === 'brute' ? 9.5 : 11;
          this.moveActor(t, dt, t.pos.clone().addScaledVector(t.lunge, 6), lungeSpeed);
          if (!t.struck && distPlayer < t.def.range + 0.55 && Math.abs(f.p.y - t.pos.y) < 2.6) {
            t.struck = true;
            const dir = dirP.clone(); dir.y = 0.12;
            this.hurtPlayer(t.def.damage, dir.normalize(), t.def.knock);
          }
          if (t.timer <= 0) {
            // 잡도둑은 가끔 2연격, 덩치는 큰 빈틈
            if (t.kind === 'grunt' && t.comboLeft > 0 && distPlayer < 4.2) {
              t.comboLeft--; t.state = 'windup'; t.timer = t.def.windup * 0.75; t.strafeDir *= -1;
            } else { t.state = 'recover'; t.timer = t.def.recover; }
          }
        } else if (t.state === 'recover') {
          // 빈틈: 느리게 물러나며 숨 고르기. 반격 타이밍.
          t.timer -= dt;
          attackPose = { kind: 'swing', t: 0.92, side: t.strafeDir, angle: -0.6 };
          facePlayer();
          this.moveActor(t, dt, t.pos.clone().addScaledVector(dirP, -4), 1.5);
          if (t.timer <= 0) { t.state = 'circle'; t.cooldown = rand(0.15, 0.55); }
        } else {
          // circle: 슬롯 각도로 유저를 둘러싸며 간격 유지, 토큰 있을 때만 파고든다
          const slotAngle = Math.atan2(t.pos.z - f.p.z, t.pos.x - f.p.x) + t.strafeDir * dt * 0.55;
          const ring = t.def.circle;
          const dest = new V(f.p.x + Math.cos(slotAngle) * ring, 0, f.p.z + Math.sin(slotAngle) * ring);
          // 마을 공터 밖으로 너무 끌려가지 않게 중심 쪽으로 당긴다
          const fromCenter = Math.hypot(dest.x - village.x, dest.z - village.z);
          if (fromCenter > village.radius + 14) dest.lerp(new V(village.x, 0, village.z), 0.45);
          const d = this.moveActor(t, dt, dest, t.def.speed * (distPlayer > ring + 3 ? 1.3 : 0.95));
          facePlayer();
          if (Math.random() < dt * 0.25) t.strafeDir *= -1;
          const canAttack = attackers < tokenLimit && t.cooldown <= 0 && distPlayer < ring + 1.6 && Math.abs(f.p.y - t.pos.y) < 2.8;
          if (canAttack) {
            t.state = 'windup'; t.timer = t.def.windup;
            t.comboLeft = t.kind === 'grunt' && Math.random() < 0.5 ? 1 : 0;
            if (t.kind === 'brute') this.sfx.grunt();
          }
        }
      } else {
        const dest = new V(village.x + Math.cos(t.slot + this.time * 0.12) * 7, 0, village.z + Math.sin(t.slot + this.time * 0.12) * 7);
        this.moveActor(t, dt, dest, 2.2);
      }
      if (t.state !== 'dead' && distPlayer < 0.85 && Math.abs(f.p.y - t.pos.y) < 2) {
        const push = dirP.clone().multiplyScalar(-(0.85 - distPlayer));
        t.pos.x += push.x; t.pos.z += push.z;
      }
      const groundY = floorAt(t.pos.x, t.pos.z);
      if (t.vel.y === 0 && t.state !== 'dead' && Math.abs(groundY - t.pos.y) < 2.2) t.pos.y += (groundY - t.pos.y) * Math.min(1, dt * 16);
      this.stepBody(t, dt, { pose, attack: attackPose });
      if (t.club) {
        t.club.position.copy(t.body.hand);
        t.club.rotation.set(0.4, t.yaw, 0.3);
      }
      // 체력 바: 전투 중 항상, 카메라 정면, 가림 없이 (각도 따라 안 보이던 버그 수정)
      const ratio = clamp(t.hp / t.maxHp, 0, 1);
      t.bar.visible = t.state !== 'dead' && j.phase === 'combat';
      const barScale = clamp(distPlayer / 14, 0.8, 2.2);
      t.bar.scale.setScalar(barScale);
      t.bar.position.set(t.pos.x, t.pos.y + 2.3 * t.def.scale, t.pos.z);
      t.barFg.scale.x = Math.max(0.001, ratio);
      t.barFg.position.x = -(1 - ratio) * 0.45;
      t.bar.quaternion.copy(camera.quaternion);
    }
    // 승리 판정: 마지막 도둑이 날아가는 연출을 본 뒤 배달로
    if (this.raidActive && j.phase === 'combat' && this.thieves.length && this.remaining === 0) {
      this.winTimer = (this.winTimer || 0) + dt;
      if (this.winTimer > 1.0) { this.winTimer = 0; this.raidActive = false; j.winRaid(); }
    } else this.winTimer = 0;
  }
  throwRock(t) {
    const f = this.journey.f;
    const mesh = new T.Mesh(
      new T.IcosahedronGeometry(0.17, 0),
      new T.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.95, flatShading: true }),
    );
    mesh.castShadow = true;
    const origin = t.pos.clone().add(new V(0, 1.7, 0));
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const target = f.p.clone().add(new V(0, 1.05, 0)).addScaledVector(f.v, 0.42);
    const dist = target.distanceTo(origin);
    const flight = Math.max(0.45, dist / 21);
    const vel = target.sub(origin).divideScalar(flight).add(new V(0, 0.5 * 17 * flight, 0));
    this.projectiles.push({
      mesh,
      cargo: { id: 'rock', damage: t.def.damage, knock: t.def.knock },
      vel,
      spin: new V(rand(-8, 8), rand(-8, 8), 0),
      life: 5,
      state: 'fly',
      hitSet: new Set(),
      enemy: true,
    });
    this.sfx.whoosh(1.2);
  }
  updateProjectiles(dt) {
    const f = this.journey.f;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      let remove = p.life <= 0;
      if (p.state === 'stuck') {
        // 닭이 얼굴에 붙어 퍼덕인다.
        const t = p.stuckTo;
        if (!t || t.blind <= 0 || t.state === 'dead') {
          p.state = 'fly';
          p.vel.set(rand(-2, 2), 6, rand(-2, 2));
          p.life = Math.min(p.life, 1.1);
        } else {
          const face = new V(Math.sin(t.yaw), 0, Math.cos(t.yaw));
          p.mesh.position.copy(t.pos).add(new V(0, 1.58 * t.def.scale, 0)).addScaledVector(face, 0.34);
          p.mesh.rotation.y = t.yaw;
          p.mesh.rotation.z = Math.sin(this.time * 40) * 0.35;
          const wl = p.mesh.getObjectByName('wingL');
          const wr = p.mesh.getObjectByName('wingR');
          if (wl) wl.rotation.z = -0.5 - Math.sin(this.time * 42) * 0.95;
          if (wr) wr.rotation.z = 0.5 + Math.sin(this.time * 42) * 0.95;
        }
      } else if (p.cargo.id === 'bowling' && p.state === 'roll') {
        const speed = Math.hypot(p.vel.x, p.vel.z);
        const gy = floorAt(p.mesh.position.x, p.mesh.position.z) + 0.31;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.position.y += (gy - p.mesh.position.y) * Math.min(1, dt * 18);
        const axis = new V(p.vel.z, 0, -p.vel.x).normalize();
        p.mesh.rotateOnWorldAxis(axis, (speed * dt) / 0.31);
        if (wallAt(p.mesh.position.x, p.mesh.position.z, gy - 0.31)) {
          p.vel.x *= -0.45;
          p.vel.z *= -0.45;
          p.mesh.position.addScaledVector(p.vel, dt * 2);
          this.sfx.thud(0.2, 80);
        }
        const decel = Math.max(0, speed - 3.6 * dt);
        if (speed > 0) p.vel.multiplyScalar(decel / speed);
        for (const { actor: t, thief } of this.hittables()) {
          if (p.hitSet.has(t)) continue;
          if (t.pos.distanceTo(p.mesh.position) < 0.95 * (t.def?.scale ?? 1) && decel > 2.5) {
            p.hitSet.add(t);
            const dir = p.vel.clone().setY(0.12).normalize();
            if (thief) this.damageThief(t, p.cargo.damage, dir, p.cargo.knock * clamp(decel / 14, 0.45, 1), 'bowling');
            else this.damageVillager(t, p.cargo.damage, dir, p.cargo.knock * clamp(decel / 14, 0.45, 1), 'bowling');
            p.vel.multiplyScalar(0.72);
          }
        }
        if (decel < 1.4) {
          p.state = 'rest';
          p.life = Math.min(p.life, 1.6);
        }
      } else if (p.state === 'rest') {
        p.mesh.position.y -= dt * 0.22;
      } else {
        p.vel.y -= 17 * dt;
        if (p.cargo.id === 'chicken') p.vel.y += 7.5 * dt; // 퍼덕이며 천천히 떨어진다
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.spin.x * dt;
        p.mesh.rotation.y += p.spin.y * dt;
        p.mesh.rotation.z += p.spin.z * dt;
        const pos = p.mesh.position;
        if (p.enemy) {
          const center = f.p.clone().add(new V(0, 1.05, 0));
          if (pos.distanceTo(center) < 0.85) {
            const dir = p.vel.clone().setY(0.1).normalize();
            this.hurtPlayer(p.cargo.damage, dir, p.cargo.knock);
            this.burst(pos, [0xb8b0a0], 6, 2.6);
            remove = true;
          }
        } else {
          for (const { actor: t, thief } of this.hittables()) {
            const scale = t.def?.scale ?? 1;
            const center = t.pos.clone().add(new V(0, 1.05 * scale, 0));
            if (pos.distanceTo(center) > 0.92 * scale) continue;
            if (!thief && p.cargo.id !== 'bowling') {
              if (p.cargo.id === 'chicken') {
                this.sfx.cluck(true);
                this.damageVillager(t, p.cargo.damage, p.vel.clone().setY(0.1).normalize(), p.cargo.knock, 'chicken');
                p.state = 'rest';
                p.life = Math.min(p.life, 2.2);
              } else {
                this.breakProjectile(p, pos.clone());
                remove = true;
              }
            } else if (p.cargo.id === 'chicken') {
              t.blind = p.cargo.blind;
              t.state = 'blind';
              p.state = 'stuck';
              p.stuckTo = t;
              p.life = Math.max(p.life, p.cargo.blind + 1.4);
              this.sfx.cluck(true);
              this.damageThief(t, p.cargo.damage, p.vel.clone().setY(0.1).normalize(), p.cargo.knock, 'chicken');
              t.state = t.hp > 0 ? 'blind' : 'dead';
              if (t.state === 'dead') p.state = 'fly';
            } else if (p.cargo.id === 'bowling') {
              p.state = 'roll';
              p.vel.y = 0;
            } else {
              this.breakProjectile(p, pos.clone());
              remove = true;
            }
            break;
          }
        }
        if (!remove && p.state === 'fly') {
          const gy = floorAt(pos.x, pos.z);
          if (pos.y <= gy + 0.16) {
            pos.y = gy + 0.16;
            if (p.cargo.id === 'bowling') {
              p.state = 'roll';
              p.vel.y = 0;
              this.sfx.thud(0.22, 70);
            } else if (p.cargo.id === 'chicken') {
              p.state = 'rest';
              p.life = Math.min(p.life, 2.2);
              p.mesh.rotation.set(0, Math.random() * 6.28, 0);
              p.mesh.position.y = gy;
              this.sfx.cluck();
            } else if (p.enemy) {
              this.burst(pos, [0xb8b0a0, 0x8a8378], 7, 3);
              this.sfx.thud(0.14, 120);
              remove = true;
            } else {
              this.breakProjectile(p, pos.clone());
              remove = true;
            }
          } else if (wallAt(pos.x, pos.z, pos.y - 0.4)) {
            if (p.enemy) remove = true;
            else if (p.cargo.id !== 'bowling' && p.cargo.id !== 'chicken') {
              this.breakProjectile(p, pos.clone());
              remove = true;
            }
          }
        }
      }
      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
  updateShards(dt) {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      if (!s.rest) {
        s.vel.y -= 19 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.spin.x * dt;
        s.mesh.rotation.y += s.spin.y * dt;
        const gy = floorAt(s.mesh.position.x, s.mesh.position.z) + 0.05;
        if (s.mesh.position.y < gy) {
          s.mesh.position.y = gy;
          s.vel.y *= -0.38;
          s.vel.x *= 0.65;
          s.vel.z *= 0.65;
          s.spin.multiplyScalar(0.6);
        }
      }
      if (s.life < 0.45) s.mesh.scale.setScalar(Math.max(0.001, s.life / 0.45));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shards.splice(i, 1);
      }
    }
  }
  update(dt, { body, camera, playing }) {
    if (!playing) dt = 0;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 1.9);
    this.flash.intensity *= Math.exp(-dt * 11);
    if (dt > 0) {
      this.updateVillagers(dt);
      this.updateThieves(dt, camera);
      this.updateProjectiles(dt);
      this.updateShards(dt);
      this.threats.update(dt);
    }
    const j = this.journey;
    this.held.setCargo(j.cargo.id);
    // 배달 연출(delivery.js)이 건네기 위치를 지정한다
    const handover = this.handover || null;
    this.held.update(dt, {
      hand: body.leftHand,
      player: j.f.p,
      velocity: j.f.v,
      forward: j.f.forward,
      right: j.f.right,
      grounded: j.f.grounded,
      speed: j.f.v.length(),
      time: this.time,
      attackDir: this.attackDir(),
      attackKind: this.attack?.kind,
      roll: this.attack ? this.attack.side * 0.5 : 0.25,
      scale: scaleAt(j.cargo, j.cargoAge),
      handover,
    });
  }
}
