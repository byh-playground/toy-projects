import * as T from 'three';
import { channel, buildings, crossings, fields } from './valley.js';
import { height } from './landform.js';
import { createHouses } from './houses.js';
import { createRiver } from './river.js';

export function createVillages(scene) {
  const houses = createHouses(scene, buildings);
  const river = createRiver(scene, channel);
  const timbers = [];
  const wood = 0x845533,
    light = 0xbb8a55,
    stone = 0x827768;
  function beam(x, y, z, w, h, d, color, angle = 0, yaw = 0) {
    const obj = new T.Object3D();
    obj.position.set(x, y, z);
    obj.rotation.set(0, yaw, angle, 'YXZ');
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    timbers.push([obj.matrix, new T.Color(color)]);
  }
  for (const { s, x, y, half } of crossings) {
    const deck = (u) => y + 0.65 * (1 - (u / half) ** 2);
    const boards = Math.ceil(half * 4);
    for (let i = 0; i < boards; i++) {
      const u = (((i + 0.5) / boards) * 2 - 1) * half;
      beam(
        x + u,
        deck(u) - 0.16,
        -s,
        (half * 2) / boards - 0.014,
        0.32,
        8.5,
        i % 4 ? light : 0xa17347,
        (-1.3 * u) / half ** 2,
      );
    }
    for (const side of [-1, 1]) {
      const z = -s + side * 3.85;
      for (let i = -5; i <= 5; i++) {
        const u = (half * i) / 5,
          top = deck(u);
        beam(x + u, top + 0.31, z, 0.36, 2.3, 0.36, wood);
        beam(x + u, top + 1.52, z, 0.45, 0.14, 0.45, light);
        if (i !== 5) {
          const du = half / 5;
          const a = Math.atan2(deck(u + du) - top, du);
          for (const h of [-0.53, 0.62, 1.22])
            beam(
              x + u + du * 0.5,
              (deck(u + du) + top) * 0.5 + h,
              z,
              du + 0.15,
              h < 0 ? 0.78 : 0.18,
              0.25,
              wood,
              a,
            );
        }
        if (i % 3 === 0) {
          beam(x + u, top - 3.4, -s + side * 2.9, 1.3, 6, 1.7, stone);
          beam(x + u, top - 0.9, -s + side * 2.9, 2.1, 0.49, 2.1, 0x9b907e);
        }
      }
    }
  }
  for (const f of fields) {
    for (const side of [-1, 1])
      for (let i = 0; i <= 10; i++) {
        const x = f.x + (i / 10 - 0.5) * f.w,
          z = -f.s + side * f.d * 0.5;
        const y = height(x, z);
        beam(x, y + 0.55, z, 0.15, 1.3, 0.15, wood);
        if (i < 10) {
          const d = f.w / 10,
            dy = height(x + d, z) - y;
          beam(x + d / 2, y + 0.9 + dy / 2, z, d + 0.1, 0.13, 0.11, light, Math.atan2(dy, d));
        }
      }
  }
  // Stall awnings, produce boxes and paired lamps mark the two river markets.
  for (const [x, s, tint] of [
    [-9, 389, 0xc14a36],
    [9, 389, 0x397e81],
    [10, 379, 0xc59238],
    [-87, 390, 0x397e81],
    [117, 741, 0xb94e35],
  ]) {
    const z = -s,
      y = height(x, z);
    for (const side of [-1, 1])
      for (const end of [-1, 1]) beam(x + side * 2, y + 1.4, z + end * 1.23, 0.14, 3.25, 0.14, wood);
    for (let j = -5; j <= 5; j++) {
      const color = j % 2 ? tint : 0xf8e3b4;
      for (const a of [-1, 1]) {
        const roof = new T.Object3D();
        roof.position.set(x + 0.42 * j, y + 3.15, z + a * 0.78);
        roof.rotation.x = 0.32 * a;
        roof.scale.set(0.422, 0.09, 1.68);
        roof.updateMatrix();
        timbers.push([roof.matrix, new T.Color(color)]);
        beam(x + 0.42 * j, y + 2.76, z + a * 1.56, 0.42, 0.32, 0.09, color);
      }
    }
    beam(x, y + 0.49, z, 3.84, 1, 1.55, wood);
    beam(x, y + 1, z, 4.24, 0.12, 1.85, light);
    for (let i = -2; i <= 2; i++) {
      beam(x + i * 0.75, y + 1.13, z, 0.71, 0.28, 1.38, 0xa27547);
      for (let j = 0; j < 3; j++)
        beam(
          x + i * 0.75,
          y + 1.31,
          z + (j - 1) * 0.37,
          0.52,
          0.18,
          0.29,
          [0xb93521, 0xe4b336, 0x74a843][(i + 3) % 3],
        );
    }
  }
  for (const [x, s] of [
    [-5, 368],
    [5, 368],
    [-5, 398],
    [5, 398],
    [-24, 378],
    [-24, 388],
    [-83, 377],
    [-83, 389],
    [102, 730],
    [102, 740],
  ]) {
    const z = -s,
      y = height(x, z);
    beam(x, y + 1.86, z, 0.16, 3.95, 0.16, wood);
    beam(x, y + 3.65, z, 1.22, 0.14, 0.16, wood);
    for (const side of [-1, 1]) {
      beam(x + side * 0.45, y + 3.31, z, 0.32, 0.48, 0.32, 0xffd287);
      beam(x + side * 0.45, y + 3.05, z, 0.4, 0.08, 0.4, 0x432f23);
    }
  }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), timbers.length);
  timbers.forEach(([m, c], i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c);
  });
  scene.add(mesh);
  return (dt) => {
    houses(dt);
    river(dt);
  };
}
