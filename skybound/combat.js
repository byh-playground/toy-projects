import * as T from 'three';
import { buildCargoMesh, HeldCargo, scaleAt } from './cargo.js';
import { floorAt, wallAt, regionAt } from './regions.js';
import { buildings as valleyBuildings } from './valley.js';

const V = T.Vector3;
const up = new V(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- 사람 캐릭터 (주민·도둑 공용, 색·소품으로 구분) ----
function makePerson({ clothes, skin = 0xf2c49b, hat = null, mask = false, scale = 1, belly = 0, sack = false }) {
  const g = new T.Group();
  const mats = [];
  const m = (color, opts = {}) => {
    const material = new T.MeshStandardMaterial({ color, roughness: 0.82, ...opts });
    mats.push(material);
    return material;
  };
  const add = (parent, geo, material, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new T.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const cloth = m(clothes);
  const dark = m(new T.Color(clothes).multiplyScalar(0.62).getHex());
  // 다리 (엉덩이 피벗)
  const legs = [-1, 1].map((s) => {
    const pivot = new T.Group();
    pivot.position.set(s * 0.13, 0.62, 0);
    g.add(pivot);
    add(pivot, new T.CapsuleGeometry(0.085, 0.4, 4, 10), dark, 0, -0.26, 0);
    add(pivot, new T.BoxGeometry(0.13, 0.08, 0.24), m(0x4a3626), 0, -0.56, 0.05);
    return pivot;
  });
  // 몸통
  add(g, new T.CapsuleGeometry(0.27 + belly * 0.1, 0.42, 6, 14), cloth, 0, 0.98, 0, 0, 0, 0, 1, 1, 0.82 + belly * 0.35);
  add(g, new T.TorusGeometry(0.27 + belly * 0.08, 0.045, 8, 18), m(0x5d4326), 0, 0.78, 0, Math.PI / 2, 0, 0, 1, 1, 0.85);
  if (sack) {
    add(g, new T.SphereGeometry(0.3, 14, 10), m(0xa9834f, { roughness: 0.95 }), 0, 1.12, -0.34, 0.3, 0, 0, 0.95, 1.1, 0.8);
    add(g, new T.CylinderGeometry(0.09, 0.14, 0.16, 10), m(0x96754a, { roughness: 0.95 }), 0, 1.46, -0.36, 0.4);
  }
  // 팔 (어깨 피벗)
  const arms = [-1, 1].map((s) => {
    const pivot = new T.Group();
    pivot.position.set(s * (0.32 + belly * 0.07), 1.24, 0);
    g.add(pivot);
    add(pivot, new T.CapsuleGeometry(0.075, 0.36, 4, 10), cloth, s * 0.03, -0.24, 0, 0, 0, s * 0.12);
    add(pivot, new T.SphereGeometry(0.075, 12, 10), m(skin), s * 0.07, -0.5, 0);
    return pivot;
  });
  // 머리
  const head = new T.Group();
  head.position.set(0, 1.58, 0);
  g.add(head);
  add(head, new T.SphereGeometry(0.27, 20, 16), m(skin, { roughness: 0.65 }), 0, 0, 0, 0, 0, 0, 0.94, 1, 0.96);
  for (const s of [-1, 1]) add(head, new T.SphereGeometry(0.032, 10, 8), m(0x1c1c26), s * 0.095, 0.03, 0.245);
  add(head, new T.SphereGeometry(0.045, 10, 8), m(skin), 0, -0.05, 0.26, 0, 0, 0, 0.8, 1, 0.8);
  if (mask) {
    add(head, new T.BoxGeometry(0.5, 0.15, 0.34), m(0x23232e, { roughness: 0.9 }), 0, 0.045, 0.1);
    for (const s of [-1, 1]) add(head, new T.SphereGeometry(0.034, 10, 8), m(0xf4f0e2), s * 0.095, 0.045, 0.27);
    add(head, new T.SphereGeometry(0.28, 18, 12), m(0x2e2e3a, { roughness: 0.92 }), 0, 0.1, -0.02, -0.35, 0, 0, 0.98, 0.82, 0.98);
    add(head, new T.SphereGeometry(0.09, 10, 8), m(0x2e2e3a), 0.16, 0.34, -0.1);
  } else if (hat === 'straw') {
    add(head, new T.CylinderGeometry(0.42, 0.44, 0.035, 22), m(0xe3c878, { roughness: 0.95 }), 0, 0.17, 0);
    add(head, new T.ConeGeometry(0.24, 0.2, 18), m(0xd9b95c, { roughness: 0.95 }), 0, 0.27, 0);
  } else if (hat === 'scarf') {
    add(head, new T.SphereGeometry(0.285, 18, 12), m(clothes, { roughness: 0.9 }), 0, 0.07, -0.03, -0.3, 0, 0, 0.98, 0.9, 0.98);
    add(head, new T.ConeGeometry(0.1, 0.3, 8), m(clothes), 0.2, -0.12, -0.16, 0.5, 0, -0.4);
  } else if (hat === 'hair') {
    add(head, new T.SphereGeometry(0.285, 18, 12), m(0x4a3220, { roughness: 0.92 }), 0, 0.09, -0.04, -0.42, 0, 0, 0.98, 0.88, 0.98);
    add(head, new T.SphereGeometry(0.1, 10, 8), m(0x4a3220), 0, 0.3, -0.14);
  } else if (hat === 'cap') {
    add(head, new T.SphereGeometry(0.285, 18, 12), m(0x3c4a3a, { roughness: 0.9 }), 0, 0.08, -0.02, -0.25, 0, 0, 0.98, 0.85, 0.98);
    add(head, new T.CylinderGeometry(0.2, 0.22, 0.03, 16), m(0x33402f), 0, 0.13, 0.3, 0.25, 0, 0, 1, 1, 1.4);
  }
  g.scale.setScalar(scale);
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.42, 20),
    new T.MeshBasicMaterial({ color: 0x18223a, transparent: true, opacity: 0.26, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);
  return { group: g, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], head, mats, phase: Math.random() * 9 };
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
  p.group.children.forEach(() => {});
  p.bob = Math.abs(Math.cos(p.phase)) * 0.07 * clamp(speed / 5, 0, 1) + (hop ? Math.abs(Math.sin(p.phase * 1.6)) * 0.22 : 0);
  p.group.rotation.x = lean + clamp(speed / 22, 0, 0.28);
}

const THIEF_TYPES = {
  grunt: { hp: 30, speed: 4.7, damage: 6, range: 1.85, windup: 0.42, recover: 0.62, knock: 6.5, scale: 0.96, clothes: 0x3a3f52 },
  brute: { hp: 115, speed: 2.75, damage: 12, range: 2.55, windup: 0.72, recover: 0.95, knock: 15, scale: 1.48, clothes: 0x5a3a34 },
  thrower: { hp: 24, speed: 5.1, damage: 5, range: 15, windup: 0.5, recover: 1.7, knock: 4, scale: 0.94, clothes: 0x44523c },
};
const VILLAGER_CLOTHES = [0x2e8f86, 0xe2704e, 0xe3b13c, 0x8a7fd6, 0x5da653, 0x4e7fd6, 0xd65a8a];
const SKINS = [0xf2c49b, 0xe0a878, 0xc98a5e, 0xf6d2ac];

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
    this.syncVillages();
    this.held.setCargo(journey.cargo.id);
  }
  get remaining() {
    return this.thieves.filter((t) => t.state !== 'flee' && t.state !== 'gone').length;
  }
  get bodyAttack() {
    if (!this.attack) return null;
    const a = this.attack;
    return { kind: a.kind, t: clamp(a.t / a.dur, 0, 1), side: a.side, angle: a.angle };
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
    for (let i = 0; i < count; i++) {
      const person = makePerson({
        clothes: VILLAGER_CLOTHES[i % VILLAGER_CLOTHES.length],
        skin: SKINS[i % SKINS.length],
        hat: i % 3 === 0 ? 'straw' : i % 3 === 1 ? 'scarf' : 'hair',
        scale: rand(0.92, 1.05),
      });
      const a = (i / count) * Math.PI * 2 + rand(-0.4, 0.4);
      const r = rand(3.5, 10);
      const spot = this.clearSpot(village.x + Math.cos(a) * r, village.z + Math.sin(a) * r);
      const pos = new V(spot.x, 0, spot.z);
      pos.y = floorAt(pos.x, pos.z);
      person.group.position.copy(pos);
      this.scene.add(person.group);
      list.push({
        person,
        pos,
        village,
        state: 'wander',
        target: pos.clone(),
        wait: rand(0, 3),
        hide: hides[i % hides.length],
        seed: Math.random() * 9,
      });
    }
    const entry = { village, list };
    this.villages.set(village.id, entry);
    return entry;
  }
  syncVillages() {
    const keep = new Set([this.journey.leg.from.id, this.journey.leg.to.id]);
    for (const [id, entry] of this.villages) {
      if (keep.has(id)) continue;
      for (const v of entry.list) this.scene.remove(v.person.group);
      this.villages.delete(id);
    }
    this.ensureVillagers(this.journey.leg.from);
    this.ensureVillagers(this.journey.leg.to);
  }
  setVillagerState(villageId, state) {
    const entry = this.villages.get(villageId);
    if (!entry) return;
    for (const v of entry.list) {
      v.state = state;
      if (state !== 'hidden') v.person.group.visible = true;
    }
  }

  // ---- 도둑 ----
  spawnThieves(kinds, village) {
    this.clearThieves();
    this.raidActive = true;
    kinds.forEach((kind, i) => {
      const def = THIEF_TYPES[kind];
      const person = makePerson({
        clothes: def.clothes,
        skin: SKINS[i % SKINS.length],
        mask: kind !== 'thrower',
        hat: kind === 'thrower' ? 'cap' : null,
        scale: def.scale,
        belly: kind === 'brute' ? 1 : 0,
        sack: kind !== 'brute',
      });
      if (kind === 'brute') {
        const club = new T.Group();
        const wood = new T.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.85 });
        const handle = new T.Mesh(new T.CylinderGeometry(0.045, 0.06, 0.85, 10), wood);
        handle.position.y = -0.32;
        const head = new T.Mesh(new T.SphereGeometry(0.17, 12, 10), wood);
        head.position.y = -0.78;
        head.scale.set(1, 1.25, 1);
        club.add(handle, head);
        club.position.set(0.07, -0.52, 0);
        person.armR.add(club);
      }
      if (kind === 'thrower') {
        const pouch = new T.Mesh(
          new T.SphereGeometry(0.2, 12, 10),
          new T.MeshStandardMaterial({ color: 0x8a7350, roughness: 0.95 }),
        );
        pouch.position.set(-0.36, 0.82, 0.08);
        pouch.scale.set(1, 1.15, 1);
        person.group.add(pouch);
      }
      const a = (i / kinds.length) * Math.PI * 2 + rand(-0.5, 0.5);
      const r = clamp(village.radius * 0.6, 15, 27);
      const spot = this.clearSpot(village.x + Math.cos(a) * r, village.z + Math.sin(a) * r);
      const pos = new V(spot.x, 0, spot.z);
      pos.y = floorAt(pos.x, pos.z);
      person.group.position.copy(pos);
      // 체력 바
      const bar = new T.Group();
      const bg = new T.Mesh(
        new T.PlaneGeometry(0.95, 0.13),
        new T.MeshBasicMaterial({ color: 0x1c1c26, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      const fg = new T.Mesh(
        new T.PlaneGeometry(0.9, 0.09),
        new T.MeshBasicMaterial({ color: 0xe84e3c, depthWrite: false }),
      );
      fg.position.z = 0.01;
      bar.add(bg, fg);
      bar.position.y = 2.15 * def.scale;
      person.group.add(bar);
      this.scene.add(person.group);
      this.thieves.push({
        kind,
        def,
        person,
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
      });
    });
  }
  clearThieves() {
    for (const t of this.thieves) this.scene.remove(t.person.group);
    this.thieves = [];
    this.raidActive = false;
  }
  damageThief(thief, damage, dir, knock, cargoId) {
    if (thief.state === 'flee' || thief.state === 'gone') return;
    thief.hp -= damage;
    thief.flash = 0.14;
    const resist = thief.kind === 'brute' ? 0.42 : 1;
    thief.vel.addScaledVector(dir, knock * resist);
    thief.vel.y += knock * 0.16 * resist;
    if (thief.hp <= 0) {
      thief.state = 'flee';
      thief.timer = 7;
      this.sfx.grunt();
      this.dropSack(thief.pos);
      // 남은 도둑이 없으면 승리 (update에서 확인)
    } else {
      thief.state = 'stunned';
      thief.timer = thief.kind === 'brute' ? 0.16 : 0.3;
      this.sfx.grunt();
    }
    this.sfx.hit(cargoId);
    this.burst(thief.pos.clone().add(new V(0, 1.2 * thief.def.scale, 0)), [0xffe9a8, 0xffffff], 7, 3.2);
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
    if (this.invuln > 0 || this.journey.failed || this.journey.phase !== 'combat') return;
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
    if (j.failed || j.phase === 'receiving' || this.cooldown > 0 || this.attack) return false;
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
      if (t.state === 'flee' || t.state === 'gone') continue;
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
    if (target && f.grounded) {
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
    for (const t of this.thieves) {
      if (t.state === 'flee' || t.state === 'gone' || a.hitSet.has(t)) continue;
      const to = t.pos.clone().sub(f.p);
      const d = Math.hypot(to.x, to.z);
      const range = a.kind === 'shake' ? cargo.range * 0.92 : cargo.range;
      if (d > range + 0.45 * t.def.scale) continue;
      if (Math.abs(t.pos.y - f.p.y) > 2.6) continue;
      const angle = Math.acos(clamp(to.setY(0).normalize().dot(fwd), -1, 1));
      const arc = a.kind === 'slam' ? cargo.arc : a.kind === 'shake' ? Math.PI : cargo.arc;
      if (angle > arc / 2 + 0.25) continue;
      a.hitSet.add(t);
      const dir = to.normalize();
      dir.y = 0.12;
      this.damageThief(t, cargo.damage, dir.normalize(), cargo.knock, cargo.id);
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
    if (a.target && a.target.state !== 'flee') {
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
      for (const t of this.thieves) {
        if (t.state === 'flee' || t.state === 'gone') continue;
        const d = t.pos.distanceTo(at);
        if (d > cargo.aoe + 0.5) continue;
        const dir = t.pos.clone().sub(at).setY(0.15).normalize();
        const fall = 1 - (d / (cargo.aoe + 0.5)) * 0.45;
        this.damageThief(t, Math.round(cargo.damage * fall), dir, cargo.knock * fall, cargo.id);
      }
    }
  }

  // ---- 이벤트 ----
  handleEvent(kind, data) {
    const j = this.journey;
    if (kind === 'raid') {
      this.syncVillages();
      this.setVillagerState(data.village.id, 'flee');
      this.spawnThieves(data.kinds, data.village);
      this.sfx.grunt();
    } else if (kind === 'receiving') {
      this.setVillagerState(j.leg.to.id, 'receive');
      this.sfx.cheer();
    } else if (kind === 'delivered') {
      this.setVillagerState(j.leg.from.id, 'wander');
      this.syncVillages();
      this.held.setCargo(j.cargo.id);
      this.sfx.pop();
    } else if (kind === 'defeat') {
      for (const t of this.thieves) if (t.state !== 'gone') t.state = 'flee';
      this.raidActive = false;
    } else if (kind === 'restart' || kind === 'retry') {
      this.clearThieves();
      this.clearProjectiles();
      this.syncVillages();
      for (const entry of this.villages.values())
        for (const v of entry.list) {
          v.state = 'wander';
          v.person.group.visible = true;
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
    if (wallAt(actor.pos.x, actor.pos.z, actor.pos.y) || !wallAt(nx, nz, actor.pos.y)) {
      actor.pos.x = nx;
      actor.pos.z = nz;
    } else if (!wallAt(nx, actor.pos.z, actor.pos.y)) actor.pos.x = nx;
    else if (!wallAt(actor.pos.x, nz, actor.pos.y)) actor.pos.z = nz;
    actor.yaw = Math.atan2(to.x, to.z);
    return d;
  }
  updateVillagers(dt) {
    const j = this.journey;
    for (const entry of this.villages.values()) {
      const isDestination = entry.village.id === j.leg.to.id;
      entry.list.forEach((v, i) => {
        const p = v.person;
        let speed = 0;
        let opts = {};
        if (v.state === 'hidden') {
          p.group.visible = false;
          return;
        }
        p.group.visible = true;
        if (v.state === 'flee') {
          const d = this.moveActor(v, dt, new V(v.hide.x, 0, v.hide.z), 5.6);
          speed = d > 0.4 ? 5.6 : 0;
          opts = { flail: d > 0.4 ? 1 : 0, lean: 0.16 };
          if (d <= 0.45) v.state = 'hidden';
        } else if (v.state === 'receive' && isDestination) {
          const a = (i / entry.list.length) * Math.PI * 2 + 0.5;
          const spot = j.f.p.clone().add(new V(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6));
          const d = this.moveActor(v, dt, spot, 4.6);
          speed = d > 0.5 ? 4.6 : 0;
          if (d <= 0.6) {
            v.yaw = Math.atan2(j.f.p.x - v.pos.x, j.f.p.z - v.pos.z);
            opts = { armRaise: 1, hop: 1 };
          }
        } else {
          v.wait -= dt;
          const d = this.moveActor(v, dt, v.target, 1.7);
          speed = d > 0.4 ? 1.7 : 0;
          if (d <= 0.4 && v.wait <= 0) {
            const a = Math.random() * Math.PI * 2;
            const r = rand(2.5, 11);
            v.target.set(entry.village.x + Math.cos(a) * r, 0, entry.village.z + Math.sin(a) * r);
            if (wallAt(v.target.x, v.target.z, floorAt(v.target.x, v.target.z))) v.target.copy(v.pos);
            v.wait = rand(1.5, 5);
          }
        }
        const groundY = floorAt(v.pos.x, v.pos.z);
        v.pos.y += (groundY - v.pos.y) * Math.min(1, dt * 14);
        animatePerson(p, dt, speed, opts);
        p.group.position.set(v.pos.x, v.pos.y + (p.bob || 0), v.pos.z);
        const turn = Math.atan2(Math.sin((v.yaw || 0) - p.group.rotation.y), Math.cos((v.yaw || 0) - p.group.rotation.y));
        p.group.rotation.y += turn * Math.min(1, dt * 9);
      });
    }
  }
  updateThieves(dt, camera) {
    const j = this.journey;
    const f = j.f;
    const village = j.leg.to;
    for (const t of this.thieves) {
      if (t.state === 'gone') continue;
      const p = t.person;
      let speed = 0;
      let opts = {};
      t.flash = Math.max(0, t.flash - dt);
      for (const material of p.mats) material.emissive?.setRGB(t.flash * 3.2, t.flash * 1.1, t.flash * 0.7);
      t.cooldown -= dt;
      const toPlayer = f.p.clone().sub(t.pos).setY(0);
      const distPlayer = toPlayer.length();
      const playerNearVillage = Math.hypot(f.p.x - village.x, f.p.z - village.z) < village.radius + 26;
      // 넉백 물리
      if (t.vel.lengthSq() > 0.01 || t.pos.y > floorAt(t.pos.x, t.pos.z) + 0.02) {
        t.vel.y -= 22 * dt;
        const kx = t.pos.x + t.vel.x * dt;
        const kz = t.pos.z + t.vel.z * dt;
        if (!wallAt(kx, t.pos.z, t.pos.y)) t.pos.x = kx;
        else t.vel.x = 0;
        if (!wallAt(t.pos.x, kz, t.pos.y)) t.pos.z = kz;
        else t.vel.z = 0;
        t.pos.y += t.vel.y * dt;
        const gy = floorAt(t.pos.x, t.pos.z);
        if (t.pos.y <= gy) {
          t.pos.y = gy;
          t.vel.y = 0;
          t.vel.x *= Math.exp(-7 * dt);
          t.vel.z *= Math.exp(-7 * dt);
        } else {
          t.vel.x *= Math.exp(-0.6 * dt);
          t.vel.z *= Math.exp(-0.6 * dt);
        }
      }
      if (t.state === 'flee') {
        t.timer -= dt;
        const away = t.pos.clone().sub(new V(village.x, 0, village.z)).setY(0);
        if (away.lengthSq() < 1) away.set(1, 0, 0);
        const dest = t.pos.clone().addScaledVector(away.normalize(), 30);
        this.moveActor(t, dt, dest, t.def.speed * 1.35);
        speed = t.def.speed * 1.35;
        opts = { flail: 1, lean: 0.2 };
        if (t.timer <= 0 || Math.hypot(t.pos.x - village.x, t.pos.z - village.z) > 85) {
          t.state = 'gone';
          p.group.visible = false;
          continue;
        }
      } else if (t.blind > 0) {
        t.blind -= dt;
        const dest = t.pos.clone().add(new V(Math.sin(this.time * 2.3 + t.pos.x), 0, Math.cos(this.time * 1.9 + t.pos.z)).multiplyScalar(6));
        this.moveActor(t, dt, dest, 2.2);
        speed = 2.2;
        opts = { flail: 1 };
        if (t.blind <= 0) t.state = 'chase';
      } else if (t.state === 'stunned') {
        t.timer -= dt;
        opts = { lean: -0.18 };
        if (t.timer <= 0) t.state = 'chase';
      } else if (t.state === 'enter') {
        // 먼저 주민을 위협하며 마을 안으로 들어온다.
        t.timer -= dt;
        const dest = new V(village.x + Math.sin(t.pos.x) * 5, 0, village.z + Math.cos(t.pos.z) * 5);
        this.moveActor(t, dt, dest, t.def.speed);
        speed = t.def.speed;
        opts = { armRaise: t.kind === 'brute' ? 1 : 0 };
        if (t.timer <= 0) t.state = 'chase';
      } else if (j.phase === 'combat' && playerNearVillage && !j.failed) {
        if (t.kind === 'thrower') {
          if (t.state === 'windup') {
            t.timer -= dt;
            opts = { armRaise: 1 };
            t.yaw = Math.atan2(toPlayer.x, toPlayer.z);
            if (t.timer <= 0) {
              this.throwRock(t);
              t.state = 'chase';
              t.cooldown = t.def.recover + rand(0, 0.7);
            }
          } else if (distPlayer < 8.5) {
            const dest = t.pos.clone().addScaledVector(toPlayer.normalize(), -14);
            this.moveActor(t, dt, dest, t.def.speed);
            speed = t.def.speed;
          } else if (distPlayer > 18) {
            this.moveActor(t, dt, f.p, t.def.speed * 0.85);
            speed = t.def.speed * 0.85;
          } else {
            t.yaw = Math.atan2(toPlayer.x, toPlayer.z);
            const strafe = new V(-toPlayer.z, 0, toPlayer.x).normalize().multiplyScalar(Math.sin(this.time * 0.9 + t.pos.x) * 5);
            this.moveActor(t, dt, t.pos.clone().add(strafe), 1.6);
            speed = 1.6;
            if (t.cooldown <= 0 && Math.abs(f.p.y - t.pos.y) < 7) {
              t.state = 'windup';
              t.timer = t.def.windup;
            }
          }
        } else if (t.state === 'windup') {
          t.timer -= dt;
          opts = { lean: -0.22 };
          p.armR.rotation.x = -2.9;
          t.yaw = Math.atan2(toPlayer.x, toPlayer.z);
          if (t.timer <= 0) {
            t.state = 'recover';
            t.timer = t.def.recover;
            this.sfx.whoosh(t.kind === 'brute' ? 0.65 : 1.1);
            if (distPlayer < t.def.range + 0.85 && Math.abs(f.p.y - t.pos.y) < 2.4) {
              const dir = toPlayer.normalize();
              dir.y = 0.1;
              this.hurtPlayer(t.def.damage, dir.normalize(), t.def.knock);
            }
          }
        } else if (t.state === 'recover') {
          t.timer -= dt;
          opts = { lean: 0.24 };
          p.armR.rotation.x = 0.9;
          if (t.timer <= 0) {
            t.state = 'chase';
            t.cooldown = rand(0.25, 0.8);
          }
        } else {
          // chase
          if (distPlayer > t.def.range) {
            this.moveActor(t, dt, f.p, t.def.speed);
            speed = t.def.speed;
          } else {
            t.yaw = Math.atan2(toPlayer.x, toPlayer.z);
            if (t.cooldown <= 0 && Math.abs(f.p.y - t.pos.y) < 2.4) {
              t.state = 'windup';
              t.timer = t.def.windup;
              if (t.kind === 'brute') this.sfx.grunt();
            }
          }
        }
      } else {
        // 유저가 마을 밖에 있으면 마을을 점거하며 어슬렁거린다.
        const dest = new V(village.x + Math.sin(this.time * 0.4 + t.pos.x * 0.1) * 7, 0, village.z + Math.cos(this.time * 0.33 + t.pos.z * 0.1) * 7);
        const d = this.moveActor(t, dt, dest, 1.8);
        speed = d > 1 ? 1.8 : 0;
      }
      // 유저와 겹침 방지
      if (distPlayer < 0.85 && Math.abs(f.p.y - t.pos.y) < 2) {
        const push = toPlayer.normalize().multiplyScalar(-(0.85 - distPlayer));
        t.pos.x += push.x;
        t.pos.z += push.z;
      }
      const groundY = floorAt(t.pos.x, t.pos.z);
      if (t.vel.y === 0) t.pos.y += (groundY - t.pos.y) * Math.min(1, dt * 16);
      animatePerson(p, dt, speed, opts);
      if (t.state === 'windup' && t.kind !== 'thrower') p.armR.rotation.x = -2.9;
      if (t.state === 'recover') p.armR.rotation.x = 0.9;
      p.group.position.set(t.pos.x, t.pos.y + (p.bob || 0), t.pos.z);
      const turn = Math.atan2(Math.sin((t.yaw || 0) - p.group.rotation.y), Math.cos((t.yaw || 0) - p.group.rotation.y));
      p.group.rotation.y += turn * Math.min(1, dt * 10);
      // 체력 바
      const ratio = clamp(t.hp / t.maxHp, 0, 1);
      t.bar.visible = t.state !== 'flee' && ratio < 1;
      t.barFg.scale.x = Math.max(0.001, ratio);
      t.barFg.position.x = -(1 - ratio) * 0.45;
      t.bar.quaternion.copy(camera.quaternion);
    }
    // 승리 판정
    if (this.raidActive && j.phase === 'combat' && this.thieves.length && this.remaining === 0) {
      this.raidActive = false;
      j.winRaid();
    }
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
        if (!t || t.blind <= 0 || t.state === 'flee') {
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
        for (const t of this.thieves) {
          if (t.state === 'flee' || t.state === 'gone' || p.hitSet.has(t)) continue;
          if (t.pos.distanceTo(p.mesh.position) < 0.95 * t.def.scale && decel > 2.5) {
            p.hitSet.add(t);
            const dir = p.vel.clone().setY(0.12).normalize();
            this.damageThief(t, p.cargo.damage, dir, p.cargo.knock * clamp(decel / 14, 0.45, 1), 'bowling');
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
          for (const t of this.thieves) {
            if (t.state === 'flee' || t.state === 'gone') continue;
            const center = t.pos.clone().add(new V(0, 1.05 * t.def.scale, 0));
            if (pos.distanceTo(center) > 0.92 * t.def.scale) continue;
            if (p.cargo.id === 'chicken') {
              t.blind = p.cargo.blind;
              t.state = 'blind';
              p.state = 'stuck';
              p.stuckTo = t;
              p.life = Math.max(p.life, p.cargo.blind + 1.4);
              this.sfx.cluck(true);
              this.damageThief(t, p.cargo.damage, p.vel.clone().setY(0.1).normalize(), p.cargo.knock, 'chicken');
              t.state = t.hp > 0 ? 'blind' : 'flee';
              if (t.state === 'flee') p.state = 'fly';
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
    }
    const j = this.journey;
    this.held.setCargo(j.cargo.id);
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
    });
  }
}
