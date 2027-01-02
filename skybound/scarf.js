import * as T from 'three';

const V = T.Vector3;
const count = 23,
  spacing = 0.105;
const up = new V(0, 1, 0);
const chain = () => Array.from({ length: count }, () => new V());

// Simulate in the moving frame of the neck. A constant flight velocity
// supplies airflow; changes in velocity tug the loose end independently.
export class Scarf {
  points = chain();
  previous = chain();
  rest = chain();
  velocity = new V();
  pin = new V();
  delta = new V();
  tangent = new V();
  width = new V();
  across = new V();
  phase = 0;
  initialized = false;
  constructor(scene) {
    const geometry = new T.BufferGeometry(),
      indices = [],
      shades = [];
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < 3; j++) {
        const k = i * 3 + j;
        if (i && j < 2) indices.push(k - 3, k, k - 2, k - 2, k, k + 1);
        const shade = j === 1 ? 1 : j === 0 ? 0.72 : 0.89;
        shades.push(shade, shade, shade);
      }
    }
    geometry.setIndex(indices);
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(count * 9), 3).setUsage(T.DynamicDrawUsage),
    );
    geometry.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
    this.tail = new T.Mesh(
      geometry,
      new T.MeshLambertMaterial({
        color: 0xfa101b,
        emissive: 0x950007,
        vertexColors: true,
        side: T.DoubleSide,
      }),
    );
    this.tail.frustumCulled = false;
    scene.add(this.tail);
  }
  distance(a, b, length, factor) {
    const d = this.delta.subVectors(this.points[b], this.points[a]);
    const n = d.length();
    if (n < 1e-7) return;
    d.multiplyScalar(factor * (1 - length / n) * (a === 0 ? 1 : 0.5));
    this.points[b].sub(d);
    if (a !== 0) this.points[a].add(d);
  }
  repel(p, center, radius) {
    const d = this.delta.subVectors(p, center);
    if (d.lengthSq() < radius * radius) p.copy(center).add(d.setLength(radius));
  }
  step({ neck, forward, right, v, ground, dt, reset, failed, head, hip }) {
    reset = reset || !this.initialized || this.pin.distanceToSquared(neck) > 100;
    this.pin.copy(neck);
    this.initialized = true;
    this.tail.position.copy(neck);
    const speed = Math.min(1, v.length() / 38);
    this.phase += dt * (5.6 + speed * 8);
    const wind = v
      .clone()
      .clampLength(0, 38)
      .multiplyScalar(-0.035)
      .addScaledVector(forward, -0.31)
      .addScaledVector(right, -0.84 + speed * 0.28);
    const impulse = this.velocity.clone().sub(v).clampLength(0, 11);
    this.velocity.copy(v);
    const skull = head.clone().sub(neck);
    const back = hip.clone().lerp(neck, 0.53).sub(neck).addScaledVector(forward, 0.12);
    const close = neck.y - ground(neck.x, neck.z) < 3.1;
    const damp = Math.exp(-dt * (failed ? 4.7 : 8.4));
    const h2 = dt * dt;
    for (let i = 1; i < count; i++) {
      const t = i / (count - 1),
        phase = this.phase - i * 0.415;
      const p = this.points[i],
        last = this.previous[i];
      const air = this.delta
        .copy(wind)
        .addScaledVector(right, (0.24 + 0.27 * t) * Math.cos(phase * 0.7) - 0.2 * Math.sin(phase))
        .addScaledVector(
          up,
          -0.32 + 0.43 * speed + (0.37 + 0.42 * t) * Math.sin(phase) + 0.14 * Math.sin(phase * 1.73),
        );
      this.rest[i].copy(this.rest[i - 1]).addScaledVector(air.normalize(), spacing);
      if (reset) {
        p.copy(this.rest[i]);
        last.copy(p);
      } else {
        const displacement = this.delta
          .subVectors(p, last)
          .multiplyScalar(damp)
          .addScaledVector(impulse, dt * 0.65);
        last.copy(p);
        p.add(displacement);
        p.y -= h2 * 11;
        if (!failed) p.lerp(this.rest[i], h2 * (222 - 86 * t + speed * 105));
      }
    }
    // Alternating stretch and bend constraints preserve length on sharp turns.
    for (let pass = 0; pass < 7; pass++) {
      for (let i = 2; i < count; i++) this.distance(i - 2, i, spacing * 1.96, failed ? 0.12 : 0.31);
      for (let i = 1; i < count; i++) {
        const p = this.points[i];
        this.distance(i - 1, i, spacing, 1);
        this.repel(p, skull, 0.266);
        this.repel(p, back, 0.239);
        if (close && (pass === 2 || pass === 6)) {
          const floor = ground(neck.x + p.x, neck.z + p.z) - neck.y;
          // A roof several metres above a neighbouring point is a wall.
          if (floor < 0.25 && p.y < floor + 0.046) {
            p.y = floor + 0.046;
            this.previous[i].lerp(p, 0.44);
          }
        }
      }
    }
    this.draw(forward, right, failed, close, ground);
  }
  draw(forward, right, failed, close, ground) {
    const geometry = this.tail.geometry,
      pos = geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      const p = this.points[i],
        t = i / (count - 1);
      const tangent = this.tangent
        .subVectors(this.points[Math.min(count - 1, i + 1)], this.points[Math.max(0, i - 1)])
        .normalize();
      // Transport the width axis instead of flipping when a dive turns vertical.
      const axis = this.width;
      if (!i) axis.copy(up).addScaledVector(right, 0.18);
      axis.projectOnPlane(tangent);
      if (axis.lengthSq() < 0.01) axis.copy(right).projectOnPlane(tangent);
      if (axis.lengthSq() < 0.01) axis.copy(forward).projectOnPlane(tangent);
      axis.normalize();
      if (i > 0) {
        const flat = failed ? 1 : 0;
        this.across
          .copy(up)
          .multiplyScalar(1 - flat)
          .addScaledVector(right, flat)
          .addScaledVector(forward, 0.44 * Math.sin(this.phase * 0.77 - i * 0.34))
          .projectOnPlane(tangent);
        if (axis.dot(this.across) < 0) this.across.negate();
        axis.lerp(this.across, 0.19).normalize();
      }
      const normal = this.across.crossVectors(tangent, axis).normalize();
      for (let j = 0; j < 3; j++) {
        const q = this.delta.copy(p).addScaledVector(axis, (j - 1) * (0.122 - 0.019 * t));
        if (j === 1) q.addScaledVector(normal, 0.025 * Math.cos(this.phase - i * 0.36));
        if (i === count - 1 && j === 1) q.addScaledVector(tangent, -0.069);
        if (close && q.y < 0.18) {
          const floor = ground(this.pin.x + q.x, this.pin.z + q.z) - this.pin.y;
          if (floor < 0.25) q.y = Math.max(q.y, floor + 0.013);
        }
        pos.setXYZ(i * 3 + j, q.x, q.y, q.z);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }
}
