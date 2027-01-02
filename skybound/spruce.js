import * as T from 'three';

// One radial branch fan per crown. Each bough has its own droop, outward
// facing spray of needles, and a second sloped plane visible from above.
function boughTexture(random) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  function stroke(x, y, x2, y2, w, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  stroke(0, 128, 502, 128, 5, '#594534');
  for (let i = 0; i < 54; i++) {
    const f = i / 54,
      x = 427 * f,
      side = i % 2 ? 1 : -1;
    const dx = (62 + random() * 38) * (1 - 0.25 * f),
      dy = side * (17 + random() * 105) * (1 - f * 0.76);
    stroke(x, 128, x + dx, 128 + dy, 1.9, '#404421');
    for (let j = 0; j < 69; j++) {
      const t = random(),
        px = x + dx * t,
        py = 128 + dy * t;
      const angle = Math.atan2(dy, dx) + (random() - 0.5) * 2.65;
      const r = 4 + random() * 14;
      const light = 25 + t * 24 + random() * 22;
      stroke(
        px,
        py,
        px + Math.cos(angle) * r,
        py + Math.sin(angle) * r,
        1.3,
        'hsl(' + (78 + random() * 30) + ' 32% ' + light + '%)',
      );
    }
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

let branchMap;
export class Spruce {
  constructor(scene) {
    let seed = 198;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
    const verts = [],
      uv = [],
      color = [],
      indices = [];
    const quad = (a, b, c, d, light) => {
      const i = verts.length / 3;
      verts.push(...a, ...b, ...c, ...d);
      uv.push(0, 0, 0, 1, 1, 1, 1, 0);
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      for (const v of [0.35, 0.35, 1, 1]) color.push(v * light * 0.65, v * light * 0.92, v * light * 0.94);
    };
    for (let j = 0; j < 238; j++) {
      const t = j / 238;
      const a = j * 2.4 + random() * 0.83,
        x = Math.cos(a),
        z = Math.sin(a);
      const length = (0.11 + 0.98 * random() ** 0.7) * Math.pow(1 - t, 0.73) * 0.217 + 0.012;
      const y = 0.14 + t * 0.858,
        dy = (t * 0.45 - 0.44 + 0.32 * random()) * length;
      const w = length * (0.17 + random() * 0.22);
      const base = new T.Vector3(0, y, 0),
        tip = new T.Vector3(x * length, y + dy, z * length);
      const lum = (0.32 + 1.06 * random()) * (0.64 + 0.54 * t);
      for (const offset of [
        new T.Vector3(-z * w, -w * 0.29, x * w),
        new T.Vector3(-z * w * 0.44, w * (0.5 + 0.62 * random()), x * w * 0.44),
      ]) {
        quad(
          base.clone().sub(offset),
          base.clone().add(offset),
          tip.clone().add(offset),
          tip.clone().sub(offset),
          lum,
        );
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.needles = new T.InstancedMesh(
      geo,
      new T.MeshLambertMaterial({
        map: (branchMap ??= boughTexture(random)),
        side: T.DoubleSide,
        alphaTest: 0.51,
        vertexColors: true,
      }),
      1200,
    );
    const trunk = new T.CylinderGeometry(0.0018, 0.012, 1.1, 8).translate(0, 0.41, 0);
    this.wood = new T.InstancedMesh(trunk, new T.MeshLambertMaterial({ color: 0x503725 }), 1200);
    this.matrix = new T.Matrix4();
    for (const part of [this.wood, this.needles]) {
      part.frustumCulled = false;
      part.count = 0;
      scene.add(part);
    }
  }
  clear() {
    this.wood.count = this.needles.count = 0;
  }
  put(x, y, z, size, angle) {
    this.matrix
      .makeRotationY(angle)
      .scale(new T.Vector3(size, size, size))
      .setPosition(x, y, z);
    for (const part of [this.needles, this.wood]) part.setMatrixAt(part.count++, this.matrix);
  }
  commit() {
    this.needles.instanceMatrix.needsUpdate = this.wood.instanceMatrix.needsUpdate = true;
  }
}
