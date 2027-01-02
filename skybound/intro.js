import * as T from 'three';
import { createBody } from './body.js';
import { buildCargoMesh } from './cargo.js';

// 초입 연출 (PRD 9장): 대사·설명 없이 장면으로 읽히는 무성 오프닝.
// 창고에서 상자를 나르던 주인공에게 마을 사람이 주문서(프라이팬 그림)를
// 내밀고, 주인공이 창고에서 프라이팬을 집어 들고, 새 동료가 옆 횃대에서
// 지켜보다가 날아오르면 따라온다. 이후 이동·전투 학습은 기존 흐름
// (첫 도착 습격 보장 → 프라이팬 전투 → 주민 수령 → 랜덤 짐)이 잇는다.
// 스킵 가능 여부는 미확정이라 근사로 둔다: Space·클릭·건너뛰기 버튼으로
// 언제든 건너뛸 수 있게 했다 (부모 통합 시 확정 필요).

const V = T.Vector3;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => {
  v = clamp01(v);
  return v * v * (3 - 2 * v);
};
const lerp = (a, b, t) => a + (b - a) * t;

// 주문서: 글자 없이 프라이팬 그림 → 화살표 → 집 그림으로 읽히게 한다.
function orderSheetTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#f7ecd2';
  g.fillRect(0, 0, 256, 320);
  g.strokeStyle = '#c9a86a';
  g.lineWidth = 6;
  g.strokeRect(10, 10, 236, 300);
  // 프라이팬
  g.fillStyle = '#2e3440';
  g.beginPath();
  g.arc(128, 92, 52, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#454e5e';
  g.beginPath();
  g.arc(128, 92, 38, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2e3440';
  g.fillRect(172, 84, 62, 15);
  // 화살표
  g.strokeStyle = '#b8542e';
  g.fillStyle = '#b8542e';
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(128, 162);
  g.lineTo(128, 202);
  g.stroke();
  g.beginPath();
  g.moveTo(108, 196);
  g.lineTo(148, 196);
  g.lineTo(128, 224);
  g.closePath();
  g.fill();
  // 집
  g.fillStyle = '#8a5a34';
  g.fillRect(88, 258, 80, 44);
  g.fillStyle = '#b8542e';
  g.beginPath();
  g.moveTo(76, 260);
  g.lineTo(128, 226);
  g.lineTo(180, 260);
  g.closePath();
  g.fill();
  g.fillStyle = '#f7ecd2';
  g.fillRect(116, 274, 24, 28);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function plankTexture(base, line) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = line;
  for (let y = 0; y < 256; y += 36) g.fillRect(0, y, 256, 4);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(60,38,18,${0.05 + Math.random() * 0.08})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 18 + Math.random() * 40, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}

// 마을 창고: 열린 앞면, 선반의 상자·자루·매달린 프라이팬, 그림 간판.
function buildWarehouse(scene, ground) {
  const gy = ground(11.5, 3.5);
  const g = new T.Group();
  g.position.set(11.5, gy, 3.5);
  g.rotation.y = -Math.PI / 2; // 앞면(+z)이 주인공 쪽(-x)을 향한다
  const wall = new T.MeshStandardMaterial({ map: plankTexture('#9a6b3e', '#7a5228'), roughness: 0.9 });
  const darkWood = new T.MeshStandardMaterial({ map: plankTexture('#6e4a26', '#54371a'), roughness: 0.92 });
  const roofMat = new T.MeshStandardMaterial({ color: 0xa84a32, roughness: 0.85, flatShading: true });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  // 뒷벽·옆벽·기둥 (앞은 열려 있다)
  add(new T.BoxGeometry(7.4, 3.6, 0.24), wall, 0, 1.8, -2.4);
  add(new T.BoxGeometry(0.24, 3.6, 5), wall, -3.6, 1.8, 0);
  add(new T.BoxGeometry(0.24, 3.6, 5), wall, 3.6, 1.8, 0);
  for (const s of [-1, 1]) add(new T.BoxGeometry(0.34, 3.9, 0.34), darkWood, s * 3.6, 1.95, 2.4);
  add(new T.BoxGeometry(7.6, 0.4, 0.3), darkWood, 0, 3.75, 2.4);
  // 지붕 (맞배)
  for (const s of [-1, 1]) {
    const slab = add(new T.BoxGeometry(8.2, 0.18, 3.6), roofMat, 0, 4.65, s * 1.42);
    slab.rotation.x = s * 0.62;
  }
  add(new T.BoxGeometry(8.3, 0.24, 0.4), darkWood, 0, 5.62, 0);
  // 열린 문짝 (양옆으로 젖혀짐)
  for (const s of [-1, 1]) {
    const door = add(new T.BoxGeometry(1.7, 3.3, 0.12), darkWood, s * 4.15, 1.65, 1.7);
    door.rotation.y = s * 1.15;
  }
  // 어두운 내부 + 선반
  const inner = add(
    new T.BoxGeometry(7, 3.5, 0.1),
    new T.MeshBasicMaterial({ color: 0x241a10 }),
    0, 1.75, -2.2,
  );
  inner.castShadow = false;
  const crateMat = new T.MeshStandardMaterial({ map: plankTexture('#b98a52', '#8f683a'), roughness: 0.9 });
  const sackMat = new T.MeshStandardMaterial({ color: 0xa9834f, roughness: 0.95 });
  for (const shelfY of [0.85, 1.85, 2.8]) {
    add(new T.BoxGeometry(6.6, 0.14, 0.9), darkWood, 0, shelfY, -1.75);
    for (let i = 0; i < 5; i++) {
      const x = -2.7 + i * 1.35 + ((shelfY * 7 + i * 13) % 0.4);
      if ((i + Math.round(shelfY)) % 3 === 2) {
        const sack = add(new T.SphereGeometry(0.34, 12, 10), sackMat, x, shelfY + 0.34, -1.75);
        sack.scale.set(1, 1.05, 0.9);
      } else {
        add(new T.BoxGeometry(0.78, 0.62, 0.72), crateMat, x, shelfY + 0.38, -1.75, 0, (i % 3) * 0.12);
      }
    }
  }
  // 벽에 매달린 프라이팬들 (배달 창고라는 단서)
  for (let i = 0; i < 3; i++) {
    const pan = buildCargoMesh('pan');
    pan.position.set(-2.4 + i * 2.4, 2.55, -2.05);
    pan.rotation.set(1.35, 0, 0.2 * (i - 1));
    pan.scale.setScalar(0.9);
    g.add(pan);
  }
  // 그림 간판 (프라이팬 → 집): 주문서와 같은 그림 언어
  const sign = new T.Mesh(
    new T.BoxGeometry(1.15, 1.45, 0.08),
    new T.MeshStandardMaterial({ map: orderSheetTexture(), roughness: 0.85 }),
  );
  sign.position.set(3.05, 2.7, 2.62);
  sign.rotation.z = 0.04;
  g.add(sign);
  scene.add(g);

  // 창고 앞 소품: 상자 더미, 통, 자루
  const props = new T.Group();
  scene.add(props);
  const crate = (x, z, y = 0, ry = 0, s = 1) => {
    const mesh = new T.Mesh(new T.BoxGeometry(0.85 * s, 0.7 * s, 0.85 * s), crateMat);
    mesh.position.set(x, ground(x, z) + 0.35 * s + y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = mesh.receiveShadow = true;
    props.add(mesh);
    return mesh;
  };
  crate(4.7, 6.5, 0, 0.2);
  crate(5.6, 6.7, 0, -0.15);
  crate(5.1, 6.6, 0.7, 0.45, 0.9);
  crate(7.9, -0.6, 0, 0.3);
  crate(8.6, 0.6, 0, -0.2, 0.85);
  for (const [x, z] of [[8.3, 6.8], [9.1, 6.2]]) {
    const barrel = new T.Mesh(
      new T.CylinderGeometry(0.42, 0.38, 1.0, 14),
      new T.MeshStandardMaterial({ map: plankTexture('#8a5f34', '#6b4622'), roughness: 0.9 }),
    );
    barrel.position.set(x, ground(x, z) + 0.5, z);
    barrel.castShadow = barrel.receiveShadow = true;
    props.add(barrel);
    const band = new T.Mesh(
      new T.TorusGeometry(0.43, 0.035, 8, 20),
      new T.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.5, metalness: 0.6 }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.copy(barrel.position).y += 0.22;
    props.add(band);
  }
  for (const [x, z] of [[7.2, 7.4], [6.5, 7.7]]) {
    const sack = new T.Mesh(new T.SphereGeometry(0.42, 14, 11), sackMat);
    sack.scale.set(1, 1.1, 0.92);
    sack.position.set(x, ground(x, z) + 0.42, z);
    sack.castShadow = true;
    props.add(sack);
  }
  // 새 동료 횃대 (주인공 옆)
  const perchBase = new V(3.4, ground(3.4, -1.6), -1.6);
  const post = new T.Mesh(new T.CylinderGeometry(0.09, 0.13, 1.9, 10), darkWood);
  post.position.copy(perchBase).y += 0.95;
  post.castShadow = true;
  props.add(post);
  const cross = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 1.5, 8), darkWood);
  cross.rotation.z = Math.PI / 2;
  cross.position.copy(perchBase).y += 1.88;
  cross.castShadow = true;
  props.add(cross);
  const perch = perchBase.clone();
  perch.y += 2.02;
  return { perch, crateMat };
}

export class Intro {
  duration = 8.8;
  t = 0;
  active = true;
  done = false;
  started = false;
  onDone = null;
  constructor(scene, journey, combat, ground) {
    this.scene = scene;
    this.journey = journey;
    this.combat = combat;
    this.ground = ground;
    const { perch, crateMat } = buildWarehouse(scene, ground);
    this.perch = perch;
    this.gy = ground(0, 0);
    // 나르는 상자
    this.carryCrate = new T.Mesh(new T.BoxGeometry(0.8, 0.66, 0.8), crateMat);
    this.carryCrate.castShadow = true;
    scene.add(this.carryCrate);
    // 집어 들 프라이팬 (상자 위에 놓여 있다)
    this.panProp = buildCargoMesh('pan');
    this.panProp.position.set(7.9, ground(7.9, -0.6) + 0.78, -0.6);
    this.panProp.rotation.set(0.4, 0.6, 0);
    scene.add(this.panProp);
    // 주문서
    this.sheet = new T.Mesh(
      new T.PlaneGeometry(0.64, 0.82),
      new T.MeshStandardMaterial({ map: orderSheetTexture(), side: T.DoubleSide, roughness: 0.85 }),
    );
    scene.add(this.sheet);
    // 마을 사람 (주문하는 주민): 유저와 같은 래그돌
    this.villagerBody = createBody(scene, {
      suit: 0xe2704e,
      accent: 0x2e8f86,
      skin: 0xf2c49b,
      hat: 'straw',
      scarf: false,
    });
    this.villagerPos = new V(-4.5, ground(-4.5, 9.0), 9.0);
    this.villagerPrev = this.villagerPos.clone();
    this.villagerYaw = Math.atan2(1.5 - -4.5, 3.7 - 9.0);
    // 연출 중에는 창고 앞이 비어 보이게 기존 주민은 숨긴다
    combat.setVillagerState('origin', 'hidden');
    combat.held.introHidden = true;
    this.stage(0);
  }
  get phase() {
    if (this.done) return 'done';
    if (this.t < 2.3) return 'working';
    if (this.t < 4.5) return 'order';
    if (this.t < 6.1) return 'read';
    if (this.t < 7.6) return 'pickup';
    return 'depart';
  }
  get birdExcited() {
    return this.t > 6.9 && !this.done;
  }
  start() {
    this.started = true;
  }
  // 주인공 위치/자세 타임라인. 반환: {x,z,yaw,speed,crouch}
  heroAt(t) {
    const seg = (t0, t1, x0, z0, x1, z1) => {
      const k = smooth((t - t0) / (t1 - t0));
      return { x: lerp(x0, x1, k), z: lerp(z0, z1, k), moving: k > 0 && k < 1 };
    };
    let p;
    let crouch = 0;
    if (t < 1.7) p = seg(0, 1.7, 6.4, 3.0, 4.2, 5.6); // 상자 들고 창고→더미
    else if (t < 2.3) {
      p = { x: 4.2, z: 5.6 };
      crouch = Math.sin(clamp01((t - 1.7) / 0.6) * Math.PI) * 0.55; // 내려놓기
    } else if (t < 3.4) p = seg(2.3, 3.4, 4.2, 5.6, 2.9, 4.6); // 주민 쪽으로
    else if (t < 6.1) p = { x: 2.9, z: 4.6 };
    else if (t < 7.3) p = seg(6.1, 7.3, 2.9, 4.6, 6.9, 0.4); // 프라이팬 가지러
    else if (t < 7.8) {
      p = { x: 6.9, z: 0.4 };
      crouch = Math.sin(clamp01((t - 7.3) / 0.5) * Math.PI) * 0.5; // 집어 들기
    } else p = seg(7.8, 8.8, 6.9, 0.4, 0.6, 1.0); // 출발 지점으로
    return { ...p, crouch };
  }
  stage(t) {
    const f = this.journey.f;
    const hero = this.heroAt(t);
    const prev = this.heroAt(Math.max(0, t - 0.05));
    const dx = hero.x - prev.x;
    const dz = hero.z - prev.z;
    const speed = Math.hypot(dx, dz) / 0.05;
    f.p.set(hero.x, this.ground(hero.x, hero.z), hero.z);
    f.grounded = true;
    if (speed > 0.4) {
      f.yaw = Math.atan2(dx, -dz);
      f.v.set(dx / 0.05, 0, dz / 0.05).clampLength(0, 6);
    } else {
      f.v.set(0, 0, 0);
      // 멈춘 구간에서는 상대(주민/프라이팬/목적지)를 본다
      const look =
        t < 2.3 ? [5.1, 6.6] : t < 6.1 ? [this.villagerPos.x, this.villagerPos.z] : t < 7.8 ? [7.9, -0.6] : [0, -40];
      const targetYaw = Math.atan2(look[0] - hero.x, -(look[1] - hero.z));
      const turn = Math.atan2(Math.sin(targetYaw - f.yaw), Math.cos(targetYaw - f.yaw));
      f.yaw += turn * 0.35;
    }
    f.pitch = t >= 4.5 && t < 6.1 ? -0.55 : -0.3; // 주문서 읽을 때 고개 숙임
    f.look(0, 0);
    f.charging = hero.crouch > 0.03;
    f.charge = hero.crouch;
    // 나르는 상자: 들고 있다가 더미 위에 내려놓는다
    if (t < 1.7) {
      this.carryCrate.visible = true;
      this.carryCrate.position
        .copy(f.p)
        .addScaledVector(f.forward, 0.58)
        .add(new V(0, 0.98, 0));
      this.carryCrate.rotation.y = f.yaw;
    } else if (t < 2.3) {
      const k = smooth((t - 1.7) / 0.6);
      this.carryCrate.position.lerpVectors(
        new V(4.2 + Math.sin(f.yaw) * 0.58, this.ground(4.2, 5.6) + 0.98, 5.6 - Math.cos(f.yaw) * 0.58),
        new V(5.1, this.ground(5.1, 6.6) + 1.55, 6.6),
        k,
      );
      this.carryCrate.rotation.y = lerp(f.yaw, 0.45, k);
    } else {
      this.carryCrate.position.set(5.1, this.ground(5.1, 6.6) + 1.55, 6.6);
      this.carryCrate.rotation.y = 0.45;
    }
    // 마을 사람: 걸어 들어와 주문서를 내밀고, 이후 손 흔들며 배웅
    const vp = this.villagerPos;
    if (t < 3.6) {
      const k = smooth((t - 1.2) / 2.4);
      vp.set(lerp(-4.5, 1.5, k), 0, lerp(9.0, 3.7, k));
    } else vp.set(1.5, 0, 3.7);
    vp.y = this.ground(vp.x, vp.z);
    const faceHero = Math.atan2(f.p.x - vp.x, f.p.z - vp.z);
    this.villagerYaw = t < 3.6 ? Math.atan2(1.5 - -4.5, 3.7 - 9.0) : faceHero;
    const vVel = vp.clone().sub(this.villagerPrev).multiplyScalar(20).clampLength(0, 5);
    this.villagerPrev.copy(vp);
    const pose = t >= 7.3 ? 'wave' : t >= 3.4 && t < 6.3 ? 'reach' : null;
    this.villagerBody.step({
      p: vp.clone(),
      v: vVel,
      forward: new V(Math.sin(this.villagerYaw), 0, Math.cos(this.villagerYaw)),
      grounded: true,
      charge: 0,
      kick: null,
      anchor: null,
      aim: null,
      impact: 0,
      dt: 1 / 60,
      ground: this.ground,
      pose,
    });
    // 주문서 위치: 주민 손 → 주인공 앞 → 품으로
    const sheetFrom = vp.clone().add(new V(Math.sin(faceHero) * 0.62, 1.42, Math.cos(faceHero) * 0.62));
    const sheetTo = f.p.clone().addScaledVector(f.forward, 0.52).add(new V(0, 1.32, 0));
    if (t < 4.5) {
      this.sheet.visible = true;
      this.sheet.position.copy(sheetFrom);
      this.sheet.rotation.set(-0.25, faceHero, 0);
    } else if (t < 5.1) {
      const k = smooth((t - 4.5) / 0.6);
      this.sheet.position.lerpVectors(sheetFrom, sheetTo, k);
      this.sheet.rotation.set(lerp(-0.25, -0.5, k), lerp(faceHero, -f.yaw, k), 0);
    } else if (t < 5.9) {
      this.sheet.visible = true;
      this.sheet.position.copy(sheetTo);
      this.sheet.rotation.set(-0.5 + Math.sin(t * 2.2) * 0.03, -f.yaw, 0);
    } else if (t < 6.3) {
      const k = smooth((t - 5.9) / 0.4);
      this.sheet.position.lerpVectors(sheetTo, f.p.clone().add(new V(0, 1.05, 0)), k);
      this.sheet.scale.setScalar(1 - k * 0.85);
      this.sheet.visible = k < 0.95;
    } else this.sheet.visible = false;
    // 프라이팬 집어 들기
    const grabbed = t >= 7.55;
    this.panProp.visible = !grabbed;
    this.combat.held.introHidden = !grabbed;
  }
  cameraAt(t, camera) {
    const gy = this.gy;
    const keys = [
      [0, [-2.2, 3.4, 10.8], [4.6, 1.4, 4.4]],
      [2.3, [-1.2, 3.0, 9.6], [3.0, 1.35, 4.6]],
      [4.5, [0.4, 2.7, 8.4], [2.2, 1.35, 4.1]],
      [6.1, [-0.8, 3.1, 9.2], [3.8, 1.35, 3.0]],
      [7.6, [-3.4, 3.6, 7.8], [1.4, 1.4, 0.6]],
      [8.8, [0.6, 3.3, 8.2], [0.6, 1.5, -6]],
    ];
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const [t0, p0, l0] = keys[i];
    const [t1, p1, l1] = keys[i + 1];
    const k = smooth((t - t0) / (t1 - t0));
    const pos = new V(lerp(p0[0], p1[0], k), gy + lerp(p0[1], p1[1], k), lerp(p0[2], p1[2], k));
    const look = new V(lerp(l0[0], l1[0], k), gy + lerp(l0[1], l1[1], k), lerp(l0[2], l1[2], k));
    // 세로 화면에서는 더 물러나 장면이 한 화면에 들어오게 한다
    if (camera.aspect < 0.85) {
      pos.sub(look).multiplyScalar(1.28).add(look);
      pos.y += 1.1;
    }
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.fov = 55;
  }
  update(dt, camera) {
    if (this.done) return false;
    if (this.started) this.t += dt;
    if (this.t >= this.duration) {
      this.finish();
      return false;
    }
    this.stage(this.t);
    this.cameraAt(this.t, camera);
    return true;
  }
  skip() {
    if (!this.done) this.finish();
  }
  finish() {
    this.done = true;
    this.active = false;
    this.t = this.duration;
    this.stage(this.duration);
    const f = this.journey.f;
    f.charging = false;
    f.charge = 0;
    f.v.set(0, 0, 0);
    f.faceDestination(this.journey.leg.to);
    this.combat.setVillagerState('origin', 'wander');
    this.combat.held.introHidden = false;
    if (this.onDone) this.onDone();
  }
}
