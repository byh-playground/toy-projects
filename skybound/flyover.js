import { Vector3, MathUtils } from 'three';
const ease = MathUtils.smootherstep;
const mix = MathUtils.lerp;

// A round trip along the same terrain-clearing arc. Only the render camera moves.
export class Flyover {
  elapsed = 0;
  progress = 0;
  constructor(camera, leg, ground, departure = camera) {
    this.leg = leg;
    this.departure = departure.clone();
    this.start = camera.position.clone();
    this.rotation = camera.quaternion.clone();
    this.fov = camera.fov;
    const { to, distance } = leg;
    const target = (this.target = new Vector3(to.x, to.y + 5, to.z));
    const direction = this.start.clone().sub(target).setY(0).normalize();
    const size = MathUtils.clamp(to.radius, 76, 158);
    const end = (this.end = target.clone().addScaledVector(direction, size * 0.58));
    end.y = target.y + size * 0.94;
    // Raise the viewpoint if a nearby cliff lies between the lens and the square.
    for (let i = 0; i < 20; i++) {
      const t = i / 20,
        x = mix(end.x, target.x, t),
        z = mix(end.z, target.z, t);
      const ridge = ground(x, z) - target.y;
      if (ridge > 32) end.y = Math.max(end.y, target.y + (ridge + 12) / (1 - t));
    }
    this.travel = MathUtils.clamp(1.45 + distance / 1700, 1.65, 2.65);
    this.hold = 1.05;
    this.duration = this.travel * 1.82 + this.hold;
    // A smooth upper envelope follows tall ridges without reacting to every tree or roof.
    const count = Math.max(48, Math.ceil(distance / 4));
    this.path = new Float64Array(count + 1);
    const rise = Math.min(175, 48 + distance * 0.075);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = mix(this.start.x, end.x, t),
        z = mix(this.start.z, end.z, t);
      const baseline = mix(this.start.y + 38, end.y, t) + rise * 4 * t * (1 - t);
      this.path[i] = Math.max(baseline, ground(x, z) + 38);
    }
    // Upper concave hull, then round its corners with a short, padded window.
    const peaks = [];
    for (let i = 0; i <= count; i++) {
      while (peaks.length > 1) {
        const a = peaks.at(-2),
          b = peaks.at(-1);
        if ((this.path[b] - this.path[a]) * (i - b) > (this.path[i] - this.path[b]) * (b - a)) break;
        peaks.pop();
      }
      peaks.push(i);
    }
    for (let k = 1; k < peaks.length; k++) {
      const a = peaks[k - 1],
        b = peaks[k];
      for (let i = a + 1; i < b; i++) this.path[i] = mix(this.path[a], this.path[b], (i - a) / (b - a));
    }
    const raw = this.path.slice();
    for (let i = 1; i < count; i++) {
      let sum = 0;
      for (let j = -5; j <= 5; j++) sum += raw[MathUtils.clamp(i + j, 0, count)];
      this.path[i] = Math.max(raw[i] - 8, sum / 11);
    }
  }
  advance(camera, dt) {
    this.elapsed += dt;
    const u = (this.progress = MathUtils.clamp(
      Math.min(this.elapsed / this.travel, (this.duration - this.elapsed) / (this.travel * 0.82)),
      0,
      1,
    ));
    const t = MathUtils.smoothstep(u, 0.16, 1);
    const v = t * (this.path.length - 1),
      i = Math.min(Math.floor(v), this.path.length - 2);
    camera.position.lerpVectors(this.start, this.end, t);
    camera.position.y = mix(this.start.y, mix(this.path[i], this.path[i + 1], v - i), ease(u, 0, 0.31));
    camera.lookAt(this.target);
    camera.quaternion.slerp(this.rotation, 1 - ease(u, 0, 0.43));
    camera.fov = mix(this.fov, 56, ease(u, 0, 0.5));
    // Blend out of the landing view only on the outbound leg. The return
    // finishes on the same heading that Flight uses for a fresh launch.
    if (this.elapsed < this.travel * 0.34) {
      const w = 1 - ease(u, 0, 0.34);
      camera.position.lerp(this.departure.position, w);
      camera.quaternion.slerp(this.departure.quaternion, w);
      camera.fov = mix(camera.fov, this.departure.fov, w);
    }
    return this.elapsed < this.duration;
  }
}
