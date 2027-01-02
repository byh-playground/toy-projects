import * as T from 'three';

const PI = Math.PI,
  V = T.Vector3;
const plaster = 0,
  tile = 1,
  masonry = 2,
  wood = 3,
  windowPane = 4,
  door = 5,
  clock = 6,
  rose = 7,
  plain = 8;
const white = 0xffffff,
  slate = 0x364457,
  bronze = 0x528681,
  gilt = 0xefbb4e,
  iron = 0x282832;
function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Nine hand-drawn material swatches, shared across the entire village. Colours
// of the slates, stucco, beams and shutters are assigned by each house.
let sharedWalls;
const target = new T.Vector3();
export function focusHouses(feet) {
  target.copy(feet).y += 1;
}
function materials() {
  if (sharedWalls) return sharedWalls;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext('2d'),
    rand = randomStream(44591);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const grey = (v) => 'rgb(' + [v, v, v].join(',') + ')';
  const circle = (size, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(256, 256, size, 0, PI * 2);
    c.fill();
  };
  for (let i = 0; i < 9; i++) {
    c.save();
    c.translate((i % 3) * 512, Math.floor(i / 3) * 512);
    c.beginPath();
    c.rect(0, 0, 512, 512);
    c.clip();
    rect(0, 0, 512, 512, '#fff');
    if (i === plaster) {
      for (let j = 0; j < 3500; j++) rect(rand() * 512, rand() * 512, rand() * 9, rand() * 16, '#32231808');
      const grad = c.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#160f1d80');
      grad.addColorStop(0.14, '#170e1900');
      grad.addColorStop(0.83, '#36291200');
      grad.addColorStop(1, '#32231848');
      rect(0, 0, 512, 512, grad);
    }
    if (i === tile || i === masonry) {
      rect(0, 0, 512, 512, i === tile ? '#625855' : '#6b665b');
      const row = i === tile ? 19 : 54;
      for (let j = -1; j < 512 / row; j++) {
        for (let x = -rand() * 80; x < 512;) {
          const width = i === tile ? 12 : 30 + rand() * 76;
          rect(x, row * j, width - 1, row - 2, grey((i === tile ? 194 : 161) + rand() * 57));
          rect(x, row * j, width - 2, 2, '#ffffff62');
          rect(x, row * j + row - 4, width - 1, 3, '#271b1945');
          for (let k = 0; k < 7; k++)
            rect(x + rand() * width, row * (j + rand()), rand() * 6, rand() * 3, '#44271726');
          x += width;
        }
      }
    }
    if (i === wood || i === door) {
      for (let x = 0; x < 512; x += 4) rect(x, 0, 4, 512, grey(165 + rand() * 85));
      if (i === door) {
        rect(0, 0, 512, 512, '#6c3c20da');
        for (let x = 0; x < 512; x += 64) rect(x, 0, 6, 512, '#311e16');
        for (const y of [90, 395]) {
          rect(0, y, 260, 16, '#271e1c');
          rect(215, y - 8, 24, 32, '#271e1c');
        }
        rect(393, 226, 38, 62, '#271e1c');
        rect(380, 240, 47, 19, '#e5a951');
      }
    }
    if (i === windowPane) {
      rect(0, 0, 512, 512, '#211d19');
      for (let x = 0; x < 2; x++)
        for (let y = 0; y < 3; y++) {
          const grad = c.createLinearGradient(0, y * 158, 0, y * 158 + 155);
          grad.addColorStop(0, '#1e2a32');
          grad.addColorStop(1, y === 2 ? '#9b7860' : '#526068');
          rect(24 + x * 242, 24 + y * 158, 222, 139, grad);
          rect(24 + x * 242, 23 + y * 158, 222, 6, '#fad6a7');
        }
    }
    if (i === clock || i === rose) {
      rect(0, 0, 512, 512, '#ede1c7');
      circle(254, '#583a23');
      circle(246, '#eac579');
      circle(231, '#26303c');
      if (i === clock) {
        for (let j = 0; j < 60; j++) {
          c.save();
          c.translate(256, 256);
          c.rotate((j * PI) / 30);
          rect(-5, -222, 10, j % 5 === 0 ? 56 : 16, '#ffe1a3');
          c.restore();
        }
        for (const a of [-1.09, 0.67]) {
          c.save();
          c.translate(256, 256);
          c.rotate(a);
          rect(-9, -(a > 0 ? 183 : 131), 18, 209, '#fff3ce');
          c.restore();
        }
        circle(20, '#ebbb5b');
      } else {
        for (let j = 0; j < 12; j++) {
          c.save();
          c.translate(256, 256);
          c.rotate((j * PI) / 6);
          c.fillStyle = j % 2 ? '#4e7a8a' : '#96493f';
          c.beginPath();
          c.ellipse(0, 135, 28, 84, 0, 0, 2 * PI);
          c.fill();
          c.restore();
        }
        circle(49, '#e7ae54');
      }
    }
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  sharedWalls = new T.MeshLambertMaterial({ map, vertexColors: true, side: T.DoubleSide });
  // When a landing ends directly under the eaves, fade just the portion
  // between camera and player. Orthographic shadows still use the whole roof.
  sharedWalls.onBeforeCompile = (shader) => {
    shader.uniforms.focusPoint = { value: target };
    shader.fragmentShader =
      'uniform vec3 focusPoint;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      vec3 focusView=(viewMatrix*vec4(focusPoint,1.)).xyz;
      if(dot(focusView,focusView)<225.){
        vec3 frag=-vViewPosition;
        float t=dot(frag,focusView)/max(.001,dot(focusView,focusView));
        if(t<1. && t>0.){
          float r=length(frag-t*focusView)/(.35+.93*t);
          float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if(smoothstep(.68,1.,r)<threshold)discard;
        }
      }
    `,
      );
  };
  sharedWalls.userData.shared = true;
  return sharedWalls;
}

// Bake static details into indexed faces so the number of windows doesn't
// change the draw count. Moving wheel meshes reuse the same atlas.
class Batch {
  p = [];
  uv = [];
  colors = [];
  indices = [];
  matrix = new T.Matrix4();
  set(x = 0, y = 0, z = 0, yaw = 0) {
    this.matrix.makeRotationY(yaw).setPosition(x, y, z);
  }
  face(points, color, texture = plain) {
    const tint = new T.Color(color),
      start = this.p.length / 3;
    for (let i = 0; i < points.length; i++) {
      const p = new V(...points[i]).applyMatrix4(this.matrix);
      this.p.push(p.x, p.y, p.z);
      this.colors.push(tint.r, tint.g, tint.b);
      const u = points.length === 3 && i === 2 ? 0.5 : i === 0 || i === 3 ? 0.006 : 0.994;
      this.uv.push(((texture % 3) + u) / 3, (2 - Math.floor(texture / 3) + (i < 2 ? 0.006 : 0.994)) / 3);
    }
    this.indices.push(start, start + 1, start + 2);
    if (points.length === 4) this.indices.push(start, start + 2, start + 3);
  }
  panel(x, y, z, w, h, c, t) {
    this.face(
      [
        [x - w / 2, y - h / 2, z],
        [x + w / 2, y - h / 2, z],
        [x + w / 2, y + h / 2, z],
        [x - w / 2, y + h / 2, z],
      ],
      c,
      t,
    );
  }
  box(x, y, z, w, h, d, c, t = plain, angle = 0) {
    const a = Math.cos(angle),
      b = Math.sin(angle);
    const pts = [];
    for (const Z of [-d / 2, d / 2])
      for (const Y of [-h / 2, h / 2])
        for (const X of [-w / 2, w / 2]) pts.push([x + a * X - b * Y, y + b * X + a * Y, z + Z]);
    for (const side of [
      [4, 5, 7, 6],
      [1, 0, 2, 3],
      [0, 4, 6, 2],
      [5, 1, 3, 7],
      t === tile ? (angle < 0 ? [7, 3, 2, 6] : [2, 6, 7, 3]) : [6, 7, 3, 2],
      [0, 1, 5, 4],
    ])
      this.face(
        side.map((i) => pts[i]),
        c,
        t,
      );
  }
  mesh(scene, material) {
    const geo = new T.BufferGeometry();
    for (const [name, values, size] of [
      ['position', this.p, 3],
      ['color', this.colors, 3],
      ['uv', this.uv, 2],
    ])
      geo.setAttribute(name, new T.Float32BufferAttribute(values, size));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, material);
    scene.add(mesh);
    return mesh;
  }
}

function tower(b, w, h) {
  const a = Math.min(w * 0.52, 7) / 2,
    top = h + 15;
  b.box(0, top / 2, 0, a * 2, top, 2 * a, 0xffebce, plaster);
  for (const y of [top - 6.3, top - 5.85, top - 0.72, top - 0.25])
    b.box(0, y, 0, 2 * a + 0.45, 0.28, 2 * a + 0.45, slate);
  for (let i = 0; i < 4; i++) {
    b.matrix.multiply(new T.Matrix4().makeRotationY(PI / 2));
    b.panel(0, top - 3.2, a + 0.03, a * 1.45, a * 1.45, white, clock);
    for (const s of [-1, 1]) {
      b.box(s * (a - 0.17), top / 2, a, 0.32, top, 0.25, 0xd8ba87, masonry);
      b.panel(s * a * 0.35, top - 8.24, a + 0.04, 0.84, 2.85, iron, wood);
      for (let j = 0; j < 9; j++)
        b.panel(s * a * 0.35, top - 9.55 + j * 0.3, a + 0.07, 0.84, 0.09, 0x7c614a, wood);
    }
    b.face(
      [
        [-a - 0.8, top, a + 0.8],
        [a + 0.8, top, a + 0.8],
        [a * 0.63, top + 2, a * 0.63],
        [-a * 0.63, top + 2, a * 0.63],
      ],
      bronze,
      tile,
    );
    b.face(
      [
        [-a * 0.63, top + 2, a * 0.63],
        [a * 0.63, top + 2, a * 0.63],
        [0, h + 26, 0],
      ],
      bronze,
      tile,
    );
  }
  b.box(0, h + 26.7, 0, 0.16, 2.4, 0.16, gilt);
  b.box(0, h + 27.1, 0, 1.32, 0.16, 0.16, gilt);
}
function wheel(scene, m, building) {
  const { x, y, z, w, yaw } = building;
  const b = new Batch();
  b.set();
  b.box(0, 0, 0, 0.65, 0.65, 2.4, iron);
  for (let i = 0; i < 24; i++) {
    const t = (i * PI) / 12;
    const r = 3.05;
    b.box(Math.cos(t) * r, Math.sin(t) * r, 0, 0.52, 0.16, 1.7, 0x70412b, wood, t);
    for (const s of [-1, 1]) {
      b.box(Math.cos(t) * r, Math.sin(t) * r, s * 0.76, 0.24, 0.83, 0.16, 0x4b311f, wood, t);
      if (i < 8) b.box(0, 0, s * 0.76, 0.19, 6.18, 0.18, 0x53301f, wood, t * 1.5);
    }
  }
  const mesh = b.mesh(scene, m);
  mesh.position.set(x + Math.cos(yaw) * (w / 2 + 1.05), y + 2.1, z - Math.sin(yaw) * (w / 2 + 1.05));
  mesh.rotation.y = yaw + PI / 2;
  return mesh;
}
const localTiles = [
  [0xad4f2c, 0xcc7140, 0x8c422d, 0x9e3824, 0x594748],
  [0x446d62, 0x527974, 0x3a5156, 0x627d74, 0xb66542],
  [0x384353, 0x5e6876, 0x454853, 0x364157, 0x8b4536],
  [0x795342, 0x61453b, 0x9d7151, 0x59392c, 0x944225],
];
function house(b, building, vents, distant = false) {
  const { x, y, z, w, h, d, kind, yaw, seed } = building;
  const rand = randomStream(seed * 624119);
  const choose = (list) => list[Math.floor(rand() * list.length)];
  const sacred = kind === 'church';
  const paint = sacred
    ? 0xffedcd
    : choose([0xffe8c1, 0xe9b274, 0xffefdf, 0xdac9b3, 0xdb926b, 0xeec58f, 0xe7e3cc]);
  const frame = choose([0x583421, 0x573f31, 0x3e2d24, 0x6c4028]);
  const shutter = choose([0x275c53, 0x476873, 0x862f21, 0x4c5a30, 0x633224]);
  const roof = sacred
    ? slate
    : choose(
        localTiles[building.palette] ?? [
          0x94452e, 0xb55632, 0x9c3e25, 0x854540, 0xab5a37, 0x545965, 0x565663,
        ],
      );
  const rise = Math.min(w * 0.55, 6),
    theta = Math.atan2(rise, w / 2);
  const slopeLength = Math.hypot(w / 2, rise);
  const levels = Math.max(1, Math.round(h / 3.42)),
    story = h / levels;
  b.set(x, y, z, yaw);
  b.box(0, distant ? -5 : -1.34, 0, w + 0.09, distant ? 11 : 3.75, d + 0.09, 0xb5aa94, masonry);
  b.box(0, h / 2, 0, w, h, d, paint, plaster);
  for (const side of [-1, 1]) {
    b.box(
      side * (w / 4 + 0.17),
      h + rise / 2 - 0.07,
      0,
      slopeLength + 0.72,
      0.3,
      d + 1.54,
      roof,
      tile,
      -side * theta,
    );
    b.box(side * (w / 2 + 0.41), h - 0.46, 0, 0.2, 0.26, d + 1.56, frame, wood);
  }
  if (distant) {
    for (const end of [-1, 1]) {
      const z = end * d * 0.5;
      b.face(
        [
          [-w * 0.5, h, z],
          [w * 0.5, h, z],
          [0, h + rise, z],
        ],
        paint,
        plaster,
      );
    }
    if (sacred) tower(b, w, h);
    return;
  }
  b.box(0, h + rise + 0.06, 0, 0.51, 0.32, d + 1.63, roof);
  // Fascia boards follow the projecting roof, giving the eaves a dark undercut.
  for (const s of [-1, 1]) {
    for (const end of [-1, 1]) {
      b.box(
        s * (w / 4 + 0.17),
        h + rise / 2 - 0.21,
        end * (d / 2 + 0.76),
        slopeLength + 0.7,
        0.23,
        0.13,
        frame,
        wood,
        -s * theta,
      );
    }
  }
  if (sacred) tower(b, w, h);
  else {
    const q = w * (rand() > 0.5 ? 0.21 : -0.21),
      r = -d * 0.25,
      cap = h + rise + 1.1;
    b.box(q, (h + cap) / 2, r, 0.94, cap - h, 0.82, 0xb79776, masonry);
    b.box(q, cap, r, 1.2, 0.28, 1.05, frame);
    b.box(q, cap + 0.31, r, 0.54, 0.48, 0.59, 0x9e6645);
    if (rand() < 0.52 || kind === 'mill') vents.push(new V(q, cap + 0.55, r).applyMatrix4(b.matrix));
  }
  for (let side = 0; side < 4; side++) {
    b.set(x, y, z, yaw + (side * PI) / 2);
    const front = side % 2 === 0,
      span = front ? w : d,
      wall = (front ? d : w) / 2;
    const bays = Math.max(3, Math.round(span / 3.27)),
      bay = span / bays;
    const trim = sacred ? 0xc3a679 : frame;
    if (front) {
      b.face(
        [
          [-span / 2, h, wall],
          [span / 2, h, wall],
          [0, h + rise, wall],
        ],
        paint,
        plaster,
      );
      for (const s of [-1, 1]) {
        b.box((s * span) / 4, h + rise / 2, wall + 0.08, slopeLength, 0.24, 0.21, trim, wood, -s * theta);
        b.box(s * span * 0.25, h + rise * 0.24, wall + 0.07, 0.18, rise * 0.48, 0.19, trim, wood);
      }
      if (sacred) b.panel(0, h + rise * 0.36, wall + 0.16, 2.52, 2.52, white, rose);
      else {
        b.box(0, h + rise * 0.5, wall + 0.08, 0.21, rise, 0.18, frame, wood);
        b.panel(0, h + rise * 0.39, wall + 0.19, 1.16, 1.44, white, windowPane);
        b.box(0, h + rise * 0.39 - 0.77, wall + 0.12, 1.5, 0.16, 0.5, trim);
      }
    }
    for (let l = 0; l <= levels; l++) {
      b.box(0, l === 0 ? 0.54 : l * story, wall, span + 0.25, 0.23, 0.29, trim, wood);
    }
    for (let i = 0; i <= bays; i++) {
      const X = i * bay - span / 2;
      b.box(X, h / 2, wall, 0.19, h, 0.24, trim, wood);
      if (i === bays) break;
      for (let l = 0; l < levels; l++) {
        const cx = X + bay / 2,
          cy = (l + 0.54) * story;
        if (l === 0 && side === 0 && i === Math.floor(bays / 2)) {
          const wide = sacred ? 2.5 : 1.7;
          b.panel(cx, 1.41, wall + 0.15, wide, 2.82, white, door);
          b.box(cx, 2.9, wall + 0.27, wide + 0.55, 0.24, 0.81, trim);
          b.box(cx, 0.11, wall + 0.44, wide + 0.43, 0.26, 0.85, 0xafa99a, masonry);
          continue;
        }
        if (!sacred && l === 0 && (i === 0 || i === bays - 1) && side !== 0) {
          const inner = story - 0.64;
          b.box(
            cx,
            story * 0.58,
            wall + 0.08,
            Math.hypot(bay, inner),
            0.17,
            0.13,
            trim,
            wood,
            Math.atan2(inner, bay) * (i === 0 ? 1 : -1),
          );
          continue;
        }
        const wh = sacred ? story * 0.73 : Math.min(1.64, story * 0.51);
        b.panel(cx, cy, wall + 0.06, 1.18, wh, white, windowPane);
        b.box(cx, cy - wh * 0.5 - 0.08, wall + 0.08, 1.59, 0.16, 0.4, trim);
        if (!sacred && side === 0 && l === 1 && rand() < 0.65) {
          const sill = cy - wh * 0.5;
          b.box(cx, sill, wall + 0.29, 1.5, 0.3, 0.32, frame, wood);
          b.box(cx, sill + 0.14, wall + 0.31, 1.56, 0.17, 0.37, 0x435e29);
          for (let f = 0; f < 8; f++) {
            b.panel(
              cx - 0.67 + f * 0.19,
              sill + 0.18 + 0.19 * rand(),
              wall + 0.51,
              0.14,
              0.14,
              f % 3 === 0 ? 0xffb589 : 0xd34436,
            );
          }
        }
        if (!sacred)
          for (const s of [-1, 1]) {
            b.panel(cx + s * 0.878, cy, wall + 0.05, 0.5, wh, shutter, wood);
            for (const k of [-1, 1])
              b.panel(cx + s * 0.878, cy + k * 0.32 * wh, wall + 0.062, 0.51, 0.058, frame);
          }
      }
    }
  }
}

function smoke(scene, vents) {
  const count = vents.length * 7;
  const geo = new T.BufferGeometry();
  const p = new T.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute('position', p);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'),
    g = c.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, '#ece7dfa0');
  g.addColorStop(1, '#e9e3db00');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  const cloud = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 4,
      map: new T.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
  cloud.frustumCulled = false;
  scene.add(cloud);
  return (time) => {
    for (let i = 0; i < count; i++) {
      const v = vents[Math.floor(i / 7)];
      const t = (time * 0.139 + i * 0.142857 + v.x * 0.011 + 10000) % 1;
      p.setXYZ(i, v.x + t * t * 3.8, v.y + 8 * t, v.z + 0.4 * t * Math.sin(i + time * 0.75));
    }
    p.needsUpdate = true;
  };
}

export function createHouses(scene, buildings, distant = false) {
  const b = new Batch(),
    vents = [],
    wheels = [],
    material = materials();
  for (const building of buildings) {
    house(b, building, vents, distant);
    if (!distant && building.kind === 'mill') wheels.push(wheel(scene, material, building));
  }
  if (buildings.length) b.mesh(scene, material);
  if (distant) return () => {};
  const rise = smoke(scene, vents);
  let time = 0;
  rise(0);
  return (dt) => {
    time += dt;
    for (const mesh of wheels) mesh.rotation.z -= dt * 0.46;
    rise(time);
  };
}
