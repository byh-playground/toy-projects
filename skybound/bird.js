import * as T from 'three';

const cream = 0xfff3d0,
  snow = 0xfffdf3,
  ink = 0x142539,
  teal = 0x129e9b,
  gold = 0xffb536;
const V = T.Vector3;

// Loft each feather around a raised shaft. Both wings share this mesh.
function plumage(wing) {
  const positions = [],
    colors = [];
  function triangle(a, b, c, tint) {
    positions.push(...a, ...b, ...c);
    const color = new T.Color(tint);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function strip(rows) {
    let previous;
    for (const [row, tint] of rows) {
      if (previous)
        for (let i = 1; i < row.length; i++) {
          triangle(previous[i - 1], previous[i], row[i], tint);
          triangle(previous[i - 1], row[i], row[i - 1], tint);
        }
      previous = row;
    }
  }
  function plume(x, y, z, dx, dy, dz, w, base, tip) {
    const length = Math.hypot(dx, dz);
    strip(
      [
        [0, 0.52, base],
        [0.43, 1, base],
        [0.65, 0.86, gold],
        [0.83, 0.64, tip],
        [1, 0, tip],
      ].map(([t, width, color]) => {
        const r = (w * width) / length;
        return [
          [-1, 0, 1].map((s) => [
            x + t * dx + s * dz * r,
            y + t * t * dy + (s === 0 ? 0.07 * width : 0),
            z + t * dz - s * dx * r,
          ]),
          color,
        ];
      }),
    );
  }
  if (wing) {
    // Fingered primaries fan back from the wrist, secondaries close the wing root.
    for (let i = 0; i < 8; i++) {
      const f = i / 7;
      plume(
        0.89 + f * 0.24,
        0.34 - f * 0.13,
        -0.44 + f * 0.5,
        1.54 - 0.94 * f * f,
        0.23 - 0.39 * f,
        0.19 + f * 0.84,
        0.156,
        i % 2 ? cream : snow,
        i === 1 ? teal : ink,
      );
    }
    for (let i = 0; i < 8; i++) {
      const f = i / 7;
      plume(
        0.07 + f,
        0.2 + 0.09 * f,
        -0.18 - f * 0.22,
        0.24 + 0.32 * f,
        -0.25,
        1 + 0.17 * f,
        0.16,
        cream,
        i % 2 ? 0x294255 : ink,
      );
    }
    for (let i = 0; i < 8; i++) {
      const f = i / 7;
      plume(
        0.03 + f * 1.1,
        0.31 + 0.09 * f,
        -0.24 - f * 0.24,
        0.17 + 0.59 * f,
        -0.14,
        0.69 - 0.17 * f,
        0.17,
        snow,
        teal,
      );
    }
  } else {
    for (let i = -3; i <= 3; i++)
      plume(
        i * 0.045,
        0.18,
        0.29,
        i * 0.16,
        -0.18,
        1.21 - 0.1 * Math.abs(i),
        0.133,
        ink,
        i === 0 ? teal : cream,
      );
    // Axial cross sections from tail to hooked bill.
    strip(
      [
        [0.82, 0.21, 0, 0, ink],
        [0.34, 0.27, 0.245, 0.18, ink],
        [-0.15, 0.3, 0.3, 0.26, teal],
        [-0.27, 0.31, 0.286, 0.25, gold],
        [-0.47, 0.35, 0.22, 0.19, cream],
        [-0.64, 0.4, 0.205, 0.184, snow],
        [-0.76, 0.39, 0.132, 0.114, cream],
        [-0.91, 0.34, 0.058, 0.076, gold],
        [-0.92, 0.23, 0, 0, ink],
      ].map(([z, y, w, h, color]) => [
        Array.from({ length: 11 }, (_, i) => [
          w * Math.sin((i * Math.PI) / 5),
          y + h * Math.cos((i * Math.PI) / 5),
          z,
        ]),
        color,
      ]),
    );
    for (const s of [-1, 1]) {
      triangle([s * 0.152, 0.405, -0.759], [s * 0.232, 0.456, -0.57], [s * 0.207, 0.37, -0.65], ink);
      plume(s * 0.09, 0.16, 0.09, s * 0.02, -0.17, -0.18, 0.064, gold, gold);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Use a tapered tube so the line stays readable against both sky and trees.
function cable(scene) {
  const n = 24,
    sides = 6;
  const geometry = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array((n + 1) * sides * 3), 3).setUsage(T.DynamicDrawUsage);
  const indices = [],
    colors = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides);
      if (i < n) indices.push(a, b, a + sides, b, b + sides, a + sides);
      const c = new T.Color(i === n ? cream : [gold, cream, 0xffea84, 0xc07527, 0x683d27, gold][j]);
      colors.push(c.r, c.g, c.b);
    }
  geometry.setIndex(indices);
  geometry.setAttribute('position', points);
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const rope = new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  rope.frustumCulled = false;
  scene.add(rope);
  const end = new V(),
    center = new V(),
    dir = new V(),
    u = new V(),
    w = new V(),
    offset = new V();
  return (hand, anchor, progress) => {
    rope.visible = !!anchor;
    if (!anchor) return;
    end.lerpVectors(hand, anchor, progress);
    dir.subVectors(end, hand);
    const length = dir.length();
    dir.normalize();
    u.set(1, 0, 0);
    if (Math.abs(dir.x) > 0.92) u.set(0, 0, 1);
    u.cross(dir).normalize();
    w.crossVectors(dir, u);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      center.lerpVectors(hand, end, f);

      const r = 0.019 + f * length * 0.0016;
      for (let j = 0; j < sides; j++) {
        const a = (j * 2 * Math.PI) / sides;
        offset
          .copy(center)
          .addScaledVector(u, r * Math.sin(a))
          .addScaledVector(w, r * Math.cos(a));
        points.setXYZ(i * sides + j, offset.x, offset.y, offset.z);
      }
    }
    points.needsUpdate = true;
  };
}

function slipstream(scene) {
  const n = 16;
  const geo = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage);
  const colors = [],
    indices = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 2; j++) colors.push(0.51, 1, 0.93, (1 - i / (n - 1)) ** 2);
    const a = i * 2;
    if (i) indices.push(a - 2, a - 1, a, a - 1, a + 1, a);
  }
  geo.setIndex(indices);
  geo.setAttribute('position', points);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true, vertexColors: true, depthWrite: false }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  const trail = Array.from({ length: n }, () => new V());
  return (tip, dt, dash) => {
    if (trail[0].distanceTo(tip) > 260 || !trail[0].lengthSq()) for (const point of trail) point.copy(tip);
    for (let i = n - 1; i > 0; i--) trail[i].lerp(trail[i - 1], 1 - Math.exp(-90 * dt));
    trail[0].copy(tip);
    for (let i = 0; i < n; i++) {
      const { x, y, z } = trail[i],
        width = (dash ? 0.18 : 0.05) * (1 - i / n);
      points.setXYZ(i * 2, x, y + width, z);
      points.setXYZ(i * 2 + 1, x, y - width, z);
    }
    mesh.material.opacity = dash ? 0.95 : 0.54;
    points.needsUpdate = true;
  };
}

export function createBird(scene) {
  const bird = new T.Group();
  const paint = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: 0x151010 });
  bird.add(new T.Mesh(plumage(false), paint));
  const wing = plumage(true);
  const wings = [-1, 1].map((side) => {
    const mesh = new T.Mesh(wing, paint);
    mesh.scale.x = side;
    bird.add(mesh);
    return { mesh, side, trail: slipstream(scene) };
  });
  scene.add(bird);
  const rope = cable(scene);
  const launch = new V(),
    target = new V(),
    tip = new V(),
    toBird = new V();
  let initialized = false,
    previousProgress = -1,
    beat = 0;
  return function update({ dt, time, p, v, forward, right, hand, anchor, progress, ground, perch = null, perchFlap = false }) {
    const flying = anchor && progress < 1;
    const speed = v.length();
    target
      .copy(p)
      .addScaledVector(forward, 12 + Math.min(12, speed * 0.08))
      .addScaledVector(right, 4 + 1.6 * Math.sin(time * 0.6));
    target.y += 4.4 + 0.62 * Math.sin(time * 1.68);
    target.y = Math.max(ground(target.x, target.z) + 3, target.y);
    if (!initialized || (!anchor && !perch && bird.position.distanceToSquared(target) > 300 ** 2))
      bird.position.copy(perch || target);
    if (perch && !anchor) {
      // 초입 연출: 주인공 옆 횃대에 앉아 지켜본다. 날아오르면 따라온다.
      bird.position.lerp(perch, 1 - Math.exp(-dt * 10));
      const face = Math.atan2(-(p.x - perch.x), -(p.z - perch.z));
      const turnP = Math.atan2(Math.sin(face - bird.rotation.y), Math.cos(face - bird.rotation.y));
      beat += dt * (perchFlap ? 11 : 1.6);
      const flapP = perchFlap ? Math.sin(beat) * 0.75 : Math.sin(beat) * 0.05;
      bird.rotation.set(0.32, bird.rotation.y + turnP * (1 - Math.exp(-dt * 6)), 0, 'YXZ');
      bird.scale.setScalar(0.92);
      for (const { mesh, side, trail } of wings) {
        mesh.rotation.z = side * (perchFlap ? flapP : -0.52);
        mesh.rotation.y = side * -0.85;
        tip.set(2.43, 0.57, -0.25);
        trail(mesh.localToWorld(tip), dt, false);
      }
      rope(hand, null, 0);
      initialized = true;
      previousProgress = -1;
      return;
    }
    if (anchor) {
      if (previousProgress < 0 || progress < previousProgress) launch.copy(bird.position);
      bird.position.lerpVectors(launch, anchor, progress);
      bird.position.y += Math.sin(Math.PI * progress) * Math.min(8, launch.distanceTo(anchor) * 0.12);
    } else {
      bird.position.lerp(target, 1 - Math.exp(-dt * (8 + speed * 0.15)));
      bird.position.y = Math.max(ground(bird.position.x, bird.position.z) + 2, bird.position.y);
    }
    previousProgress = anchor ? progress : -1;
    rope(hand, anchor, progress);
    toBird.copy(forward);
    if (flying) toBird.subVectors(anchor, launch).normalize();
    else if (anchor) toBird.subVectors(hand, anchor).normalize();
    const yaw = Math.atan2(-toBird.x, -toBird.z);
    const turn = Math.atan2(Math.sin(yaw - bird.rotation.y), Math.cos(yaw - bird.rotation.y));
    beat += dt * (anchor ? 8.6 : 4.3);
    const flap = Math.sin(beat) * (anchor ? 0.56 : 0.12 + 0.28 * Math.max(0, Math.sin(time * 1.55)));
    bird.rotation.set(
      flying ? Math.asin(toBird.y) : anchor ? 0.49 : 0.08 + 0.04 * flap,
      initialized ? bird.rotation.y + turn * (1 - Math.exp(-dt * 15)) : yaw,
      anchor ? 0 : 0.16 * Math.sin(time * 0.95) - 0.23 * Math.sin(turn),
      'YXZ',
    );
    bird.scale.setScalar(anchor ? 1 + progress * Math.min(1.45, hand.distanceTo(anchor) * 0.012) : 1);
    for (const { mesh, side, trail } of wings) {
      mesh.rotation.z = side * (flying ? -0.27 : flap);
      mesh.rotation.y = side * (flying ? -1.1 : -0.07);
      tip.set(2.43, 0.57, -0.25);
      trail(mesh.localToWorld(tip), dt, flying);
    }
    initialized = true;
  };
}
