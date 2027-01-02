import * as T from 'three';
import { floorAt, wallAt } from './regions.js';

// 마을 공통 우편 시설: 중앙 공터 가장자리의 우체국.
// 배달품 접수·수령은 전부 이곳 카운터 앞에서 이뤄진다 (사용자 검수 피드백).
// 간판은 글자 대신 봉투 그림으로 읽히게 한다.

const V = T.Vector3;

function envelopeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#f7ecd2';
  g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#b8542e';
  g.lineWidth = 8;
  g.strokeRect(14, 14, 228, 164);
  // 봉투
  g.fillStyle = '#fff8e6';
  g.fillRect(48, 52, 160, 96);
  g.strokeStyle = '#8a5a34';
  g.lineWidth = 6;
  g.strokeRect(48, 52, 160, 96);
  g.beginPath();
  g.moveTo(48, 52);
  g.lineTo(128, 116);
  g.lineTo(208, 52);
  g.stroke();
  // 우표
  g.fillStyle = '#c14a36';
  g.fillRect(172, 62, 26, 30);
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
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}

// 마을 중심 근처에서 공터와 우체국 자리를 찾는다.
export function plazaLayout(village) {
  const clear = (x, z, r = 0) => {
    if (wallAt(x, z, floorAt(x, z))) return false;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (wallAt(px, pz, floorAt(px, pz))) return false;
    }
    return true;
  };
  let center = { x: village.x, z: village.z };
  if (!clear(center.x, center.z, 4)) {
    outer: for (let r = 3; r <= 15; r += 2) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = village.x + Math.cos(a) * r;
        const z = village.z + Math.sin(a) * r;
        if (clear(x, z, 4)) {
          center = { x, z };
          break outer;
        }
      }
    }
  }
  // 우체국은 공터 가장자리, 건물과 겹치지 않는 방향에 둔다
  let office = null;
  for (let r = 10.5; r <= 16 && !office; r += 1.5) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.4;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      if (clear(x, z, 3.6)) {
        office = { x, z, angle: a };
        break;
      }
    }
  }
  if (!office) office = { x: center.x + 11, z: center.z, angle: 0 };
  const dir = new V(Math.cos(office.angle), 0, Math.sin(office.angle)); // 중심→우체국
  const counter = new V(center.x, 0, center.z).addScaledVector(dir, 6.4); // 직원 자리
  const playerSpot = new V(center.x, 0, center.z).addScaledVector(dir, 4.2); // 주인공 자리
  counter.y = floorAt(counter.x, counter.z);
  playerSpot.y = floorAt(playerSpot.x, playerSpot.z);
  return {
    center: new V(center.x, floorAt(center.x, center.z), center.z),
    office: new V(office.x, floorAt(office.x, office.z), office.z),
    dir,
    counter,
    playerSpot,
  };
}

export function buildPostOffice(scene, village) {
  const layout = plazaLayout(village);
  const { center, office, dir } = layout;
  const group = new T.Group();
  scene.add(group);
  // 공터: 돌바닥 원 + 테두리
  const plaza = new T.Mesh(
    new T.CircleGeometry(7.2, 36),
    new T.MeshStandardMaterial({ color: 0xb8a888, roughness: 0.95 }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.copy(center).y += 0.06;
  plaza.receiveShadow = true;
  group.add(plaza);
  const ring = new T.Mesh(
    new T.RingGeometry(7.2, 7.7, 36),
    new T.MeshStandardMaterial({ color: 0x8f7f63, roughness: 0.95 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(center).y += 0.07;
  group.add(ring);

  // 우체국 건물: 공터를 향해 열린 카운터
  const building = new T.Group();
  building.position.copy(office);
  building.rotation.y = Math.atan2(-dir.x, -dir.z); // 앞면(+z)이 공터를 향한다
  group.add(building);
  const wall = new T.MeshStandardMaterial({ map: plankTexture('#c8a06a', '#a87f4c'), roughness: 0.9 });
  const darkWood = new T.MeshStandardMaterial({ map: plankTexture('#6e4a26', '#54371a'), roughness: 0.92 });
  const roofMat = new T.MeshStandardMaterial({ color: 0x397e81, roughness: 0.85, flatShading: true });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    building.add(mesh);
    return mesh;
  };
  add(new T.BoxGeometry(6.4, 3.2, 0.24), wall, 0, 1.6, -2.1);
  add(new T.BoxGeometry(0.24, 3.2, 4.4), wall, -3.1, 1.6, 0);
  add(new T.BoxGeometry(0.24, 3.2, 4.4), wall, 3.1, 1.6, 0);
  add(new T.BoxGeometry(6.4, 0.9, 0.24), wall, 0, 2.85, 2.1); // 앞면 상단
  for (const s of [-1, 1]) add(new T.BoxGeometry(0.32, 3.4, 0.32), darkWood, s * 3.1, 1.7, 2.1);
  for (const s of [-1, 1]) {
    const slab = add(new T.BoxGeometry(7.2, 0.16, 3.1), roofMat, 0, 4.05, s * 1.25);
    slab.rotation.x = s * 0.6;
  }
  add(new T.BoxGeometry(7.3, 0.22, 0.36), darkWood, 0, 4.9, 0);
  // 카운터 + 차양
  add(new T.BoxGeometry(4.6, 1.05, 0.7), darkWood, 0, 0.53, 2.35);
  add(new T.BoxGeometry(5.0, 0.12, 1.0), wall, 0, 1.12, 2.4);
  const awning = add(
    new T.BoxGeometry(5.6, 0.1, 1.7),
    new T.MeshStandardMaterial({ color: 0xc14a36, roughness: 0.85 }),
    0, 2.62, 2.75,
  );
  awning.rotation.x = 0.38;
  // 내부 선반 + 소포들
  const crateMat = new T.MeshStandardMaterial({ map: plankTexture('#b98a52', '#8f683a'), roughness: 0.9 });
  const sackMat = new T.MeshStandardMaterial({ color: 0xa9834f, roughness: 0.95 });
  for (const shelfY of [0.9, 1.8]) {
    add(new T.BoxGeometry(5.6, 0.12, 0.8), darkWood, 0, shelfY, -1.6);
    for (let i = 0; i < 4; i++) {
      const x = -2.1 + i * 1.4;
      if ((i + Math.round(shelfY)) % 2) add(new T.BoxGeometry(0.72, 0.56, 0.66), crateMat, x, shelfY + 0.34, -1.6, 0, i * 0.15);
      else {
        const sack = add(new T.SphereGeometry(0.32, 12, 10), sackMat, x, shelfY + 0.32, -1.6);
        sack.scale.set(1, 1.05, 0.9);
      }
    }
  }
  // 봉투 간판 + 깃발
  const sign = new T.Mesh(
    new T.BoxGeometry(1.5, 1.12, 0.08),
    new T.MeshStandardMaterial({ map: envelopeTexture(), roughness: 0.85 }),
  );
  sign.position.set(0, 3.62, 2.32);
  building.add(sign);
  add(new T.CylinderGeometry(0.045, 0.045, 2.2, 8), darkWood, 3.35, 4.6, 1.8);
  const flag = add(
    new T.BoxGeometry(0.95, 0.55, 0.04),
    new T.MeshStandardMaterial({ color: 0xc14a36, roughness: 0.8 }),
    3.85, 5.35, 1.8,
  );
  flag.rotation.y = 0.3;
  // 빨간 우체통 + 소포 상자 (공터 쪽)
  const mailboxAt = center.clone().addScaledVector(dir, 8.6);
  const side = new V(-dir.z, 0, dir.x);
  mailboxAt.addScaledVector(side, 2.6);
  mailboxAt.y = floorAt(mailboxAt.x, mailboxAt.z);
  const mailbox = new T.Group();
  mailbox.position.copy(mailboxAt);
  mailbox.rotation.y = Math.atan2(-dir.x, -dir.z);
  const red = new T.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.6 });
  const boxBody = new T.Mesh(new T.BoxGeometry(0.62, 0.95, 0.5), red);
  boxBody.position.y = 0.75;
  boxBody.castShadow = true;
  const boxTop = new T.Mesh(new T.CylinderGeometry(0.31, 0.31, 0.5, 14, 1, false, 0, Math.PI), red);
  boxTop.rotation.set(0, 0, Math.PI / 2);
  boxTop.rotation.y = Math.PI / 2;
  boxTop.position.y = 1.22;
  const slot = new T.Mesh(
    new T.BoxGeometry(0.4, 0.07, 0.04),
    new T.MeshStandardMaterial({ color: 0x2e2e3a, roughness: 0.7 }),
  );
  slot.position.set(0, 1.05, 0.26);
  const legs = new T.Mesh(new T.BoxGeometry(0.5, 0.3, 0.4), darkWood);
  legs.position.y = 0.15;
  mailbox.add(boxBody, boxTop, slot, legs);
  group.add(mailbox);
  for (let i = 0; i < 3; i++) {
    const p = center.clone().addScaledVector(dir, 8.4).addScaledVector(side, -2.4 - i * 0.2);
    const crate = new T.Mesh(new T.BoxGeometry(0.8, 0.66, 0.8), crateMat);
    crate.position.set(p.x, floorAt(p.x, p.z) + 0.33 + (i === 2 ? 0.66 : 0), p.z);
    crate.rotation.y = i * 0.4;
    crate.castShadow = crate.receiveShadow = true;
    group.add(crate);
  }
  return {
    ...layout,
    group,
    collider: { x: office.x, z: office.z, r: 3.4 },
    dispose() {
      scene.remove(group);
    },
  };
}
