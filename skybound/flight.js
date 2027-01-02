import { Vector3 as V } from 'three';
const up = new V(0, 1, 0);
export const tick = 1 / 120;
const gravity = 25,
  drag = 0.014;
const fullRange = 300,
  fullRise = 150;
const defaultPitch = -0.36;
export class Flight {
  p = new V();
  v = new V();
  forward = new V(0, 0, -1);
  right = new V(1, 0, 0);
  view = new V();
  keys = new Set();
  stick = null; // 모바일 가상 스틱 {x: 오른쪽, y: 전진}, 크기 0~1
  charge = 0;
  grounded = true;
  drive = 0;
  steering = new V();
  walked = 0;
  landingSpeed = 0;
  wallSpeed = 0;
  impact = 0;
  yaw = 0;
  pitch = defaultPitch;
  time = 0;
  kickTime = 0;
  rollT = 0; rollDur = 0.55; rollCd = 0; rollDir = new V(0,0,-1);
  get rolling(){ return this.rollT > 0; }
  get roll(){ return this.rollT > 0 ? { t: 1 - this.rollT / this.rollDur, dir: this.rollDir } : null; }
  anchor = null;
  // 짐 성질(수치 근사): Journey가 짐에 맞춰 채운다. 질량 배율이 점프·발차기
  // 충격과 낙하를 바꾸고, 부력(풍선)은 공중에서 계속 떠오르게 한다.
  cargoMass = 1;
  buoyancy = 0;
  progress = 0;
  taut = false;
  constructor(ground, motion, blocked, water) {
    this.water = water;
    this.entry = null;
    this.blocked = blocked;
    this.ground = ground;
    this.motion = motion;
    this.p.y = ground(0, 0);
    this.look(0, 0);
  }
  faceDestination(to) {
    this.yaw = Math.atan2(to.x - this.p.x, this.p.z - to.z);
    this.pitch = defaultPitch;
    this.look(0, 0);
  }
  look(dx, dy) {
    if (this.aim) {
      this.drag.x += dx;
      this.drag.y -= dy;
      const angle = Math.min(2.93, this.drag.length() * 0.012);
      const side = this.right
        .clone()
        .multiplyScalar(this.drag.x)
        .addScaledVector(this.right.clone().cross(this.view), this.drag.y)
        .normalize();
      this.aim.copy(this.view).multiplyScalar(-Math.cos(angle)).addScaledVector(side, Math.sin(angle));
      return;
    }
    this.yaw += dx * 0.003;
    this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - dy * 0.003));
    this.forward.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.crossVectors(this.forward, up);
    this.view
      .copy(this.forward)
      .multiplyScalar(Math.cos(this.pitch))
      .addScaledVector(up, Math.sin(this.pitch));
  }
  // 구르기(Shift/모바일 버튼): 패턴 회피. 입력 방향으로 몸을 던져 지면을 구른다.
  startRoll() {
    if (!this.grounded || this.charging || this.rollT > 0 || this.rollCd > 0 || this.anchor) return false;
    const move = this.forward.clone().multiplyScalar(this.keys.has('KeyW') - this.keys.has('KeyS'))
      .addScaledVector(this.right, this.keys.has('KeyD') - this.keys.has('KeyA'));
    if (this.stick) move.addScaledVector(this.forward, this.stick.y).addScaledVector(this.right, this.stick.x);
    this.rollDir.copy(move.lengthSq() > 0.04 ? move.normalize() : this.forward);
    this.rollT = this.rollDur;
    this.rollCd = this.rollDur + 0.28;
    this.v.x = this.rollDir.x * 12.5; this.v.z = this.rollDir.z * 12.5; this.v.y = 0;
    this.drive = 0;
    return true;
  }
  startKick() {
    if (this.grounded || this.kickTime > 0) return;
    this.aim = this.view.clone().negate();
    this.drag = new V();
  }
  releaseKick() {
    if (!this.aim) return;
    if (!this.grounded) {
      this.kick = this.aim;
      this.v.addScaledVector(this.kick, -39 * Math.pow(this.cargoMass, -0.25));
      this.kickTime = 0.24;
    }
    this.aim = null;
  }
  shoot(eye, ray = this.view) {
    const reach = 32 + Math.min(200, this.v.length() * 0.96);
    this.anchor = eye.clone().addScaledVector(ray, reach + eye.distanceTo(this.p));
    // Clamp to the first hillside crossed by the camera ray.
    const delta = this.anchor.clone().sub(eye);
    const steps = Math.ceil(delta.length() / 1.5);
    for (let i = 1; i <= steps; i++) {
      const point = eye.clone().addScaledVector(delta, i / steps);
      if (point.y <= this.ground(point.x, point.z)) {
        // Refine the contact so the bird never dives through a steep face.
        let lo = (i - 1) / steps,
          hi = i / steps;
        for (let j = 0; j < 9; j++) {
          const mid = (lo + hi) / 2;
          point.copy(eye).addScaledVector(delta, mid);
          if (point.y > this.ground(point.x, point.z)) lo = mid;
          else hi = mid;
        }
        this.anchor.copy(eye).addScaledVector(delta, lo);
        break;
      }
    }
    this.progress = 0;
    this.taut = false;
  }
  release() {
    this.anchor = null;
    this.progress = 0;
    this.taut = false;
  }
  jump() {
    if (this.grounded && this.charging) {
      // Preserve the charge-to-impulse curve. Integrating gravity before
      // position shifts the effective launch velocity by half a tick.
      const strength = (10 + 105 * this.charge) / 115;
      const rise = fullRise * strength ** 2;
      const range = fullRange * strength ** 2;
      const vertical = Math.sqrt(2 * gravity * rise);
      const duration = (2 * vertical) / gravity;
      // Invert the geometric sum of GameKit's exponentially damped steps.
      const horizontal = (range * Math.expm1(drag * tick)) / (-tick * Math.expm1(-drag * duration));
      const normal = this.normal(this.p.x, this.p.z);
      const slope = Math.atan2(-normal.dot(this.forward), normal.y);
      const base = Math.atan2(vertical, horizontal);
      const tilt = Math.min(0, this.pitch - defaultPitch) + Math.max(0, this.pitch);
      const elevation = Math.min(Math.PI / 2, Math.max(0.25, slope + 0.16, base + tilt * 0.72));
      const power = Math.hypot(vertical, horizontal) * Math.pow(this.cargoMass, -0.18);
      this.v.addScaledVector(this.forward, power * Math.cos(elevation));
      this.v.y =
        Math.max(0, this.v.y) + Math.min(vertical, power * Math.sin(elevation)) + (gravity * tick) / 2;
      this.grounded = false;
    }
    this.charge = 0;
    this.charging = false;
  }
  // Integrate the swing in polar coordinates. The line is already under
  // load at capture. Only its short elastic end can stretch.
  constrain() {
    if (!this.anchor) return;
    this.progress = Math.min(1, this.progress + tick / 0.12);
    if (this.progress < 1) return;
    const radial = this.p.clone().addScaledVector(up, 1.1).sub(this.anchor);
    const distance = radial.length();
    if (distance < 0.01) {
      this.release();
      return;
    }
    radial.normalize();
    let out = this.v.dot(radial);
    const tangent = this.v.clone().addScaledVector(radial, -out);
    const speed = tangent.length();
    if (!this.taut) {
      this.taut = true;
      this.length = distance;
      this.rest = distance - Math.min(distance * 0.013, 1.0);
      // The first wingbeat pulls against the hand even during an approach.
      out = Math.min(0, out) - Math.min(10, distance * 0.35);
    }
    // A one-way take-up mechanism follows inward motion continuously.
    // The spring only acts in tension. Cap extension at 1.5% under a dive.
    this.rest = Math.min(this.rest, distance);
    const extension = distance - this.rest;
    const centrifugal = (speed * speed) / distance;
    const force = Math.max(0, 21 * 21 * extension + 32 * out);
    out += centrifugal * tick;
    out -= force * tick;
    const limit = this.rest + Math.min(1.1, this.rest * 0.015);
    if (out > 0 && distance + out * tick > limit) out = Math.max(0, (limit - distance) / tick);
    // Brake a head-on approach before the harness can pass the attachment.
    if (out < 0) out = Math.max(out, -Math.max(0, distance - 1.3) * 14);
    const radius = distance + out * tick;
    this.length = radius;
    // Rotate both radial and tangential axes together to avoid losing speed
    // over many short steps, especially in tight turns.
    const angle = (speed * tick) / ((distance + radius) * 0.5);
    const axis = tangent.normalize();
    const next = radial.clone().multiplyScalar(Math.cos(angle)).addScaledVector(axis, Math.sin(angle));
    const along = axis.multiplyScalar(Math.cos(angle)).addScaledVector(radial, -Math.sin(angle));
    this.p.copy(this.anchor).addScaledVector(next, radius).addScaledVector(up, -1.1);
    this.v
      .copy(along)
      .multiplyScalar((speed * distance) / radius)
      .addScaledVector(next, out);
  }
  normal(x, z) {
    const { ground } = this;
    return new V(
      ground(x - 0.5, z) - ground(x + 0.5, z),
      1,
      ground(x, z - 0.5) - ground(x, z + 0.5),
    ).normalize();
  }
  step() {
    const { p, v, keys, ground } = this;
    this.time += tick;
    const onFoot = this.grounded,
      oldY = p.y;
    this.walked = this.landingSpeed = this.wallSpeed = 0;
    this.impact = Math.max(0, this.impact - tick * 2.4);
    this.kickTime = Math.max(0, this.kickTime - tick);
    this.rollCd = Math.max(0, this.rollCd - tick);
    if (!this.kickTime) this.kick = null;
    const move = this.forward
      .clone()
      .multiplyScalar(keys.has('KeyW') - keys.has('KeyS'))
      .addScaledVector(this.right, keys.has('KeyD') - keys.has('KeyA'));
    if (this.stick) move.addScaledVector(this.forward, this.stick.y).addScaledVector(this.right, this.stick.x);
    const moveMag = Math.min(1, move.length());
    if (moveMag > 0) move.normalize();
    if (this.rollT > 0) {
      // 구르기 속도 곡선: 진입 빠르게, 등 구를 때 유지, 일어설 때 감속
      this.rollT = Math.max(0, this.rollT - tick);
      const rt = 1 - this.rollT / this.rollDur;
      const speed = 12.5 - 5.5 * rt * rt;
      v.x = this.rollDir.x * speed; v.z = this.rollDir.z * speed; v.y = Math.min(v.y, 0);
      this.drive = 0;
    } else if (this.grounded) {
      if (this.charging) this.charge = Math.min(1, this.charge + tick / (0.88 * (0.8 + 0.2 * this.cargoMass)));
      const speed = v.length();
      if (speed < 15) {
        const slope = this.normal(p.x, p.z);
        move.projectOnPlane(slope).normalize();
        // Track only the speed supplied by walking, including its brief run-out.
        const walkSpeed = 11 * Math.pow(this.cargoMass, -0.12) * moveMag;
        this.drive += ((move.lengthSq() ? walkSpeed : 0) - this.drive) * 0.12;
        v.lerp(move.multiplyScalar(walkSpeed), 0.12);
      } else {
        this.drive = move.lengthSq() ? 11 * Math.pow(this.cargoMass, -0.12) * moveMag : 0;
        v.addScaledVector(move, tick * 13);
      }
    } else {
      this.drive = 0;
      // Steer relative to the existing ballistic velocity. A short input is
      // responsive, but holding it supplies at most 22 m/s of horizontal control.
      const input = move.lengthSq() > 0;
      const factor = 1 - Math.exp(-(input ? 5.5 : 3.8) * tick);
      const delta = move.multiplyScalar(22 * moveMag).sub(this.steering).multiplyScalar(factor);
      this.steering.add(delta);
      v.add(delta);
    }
    const state = { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z };
    this.motion.drift(state, tick * 1000, this.grounded ? 0.23 : drag * (0.75 + 0.25 / this.cargoMass));
    const fall = gravity * (0.9 + 0.1 * this.cargoMass) - (this.grounded ? 0 : this.buoyancy);
    this.motion.gravity(state, -fall, tick * 1000);
    v.set(state.vx, state.vy, state.vz);
    const fromX = p.x,
      fromZ = p.z;
    this.constrain();
    if (!this.taut) p.set(state.x, state.y, state.z);
    if (this.blocked?.(p.x, p.z, p.y)) {
      if (!this.blocked(fromX, p.z, p.y)) {
        this.wallSpeed = Math.abs(v.x);
        p.x = fromX;
        v.x = 0;
      } else if (!this.blocked(p.x, fromZ, p.y)) {
        this.wallSpeed = Math.abs(v.z);
        p.z = fromZ;
        v.z = 0;
      } else {
        p.x = fromX;
        p.z = fromZ;
        this.wallSpeed = Math.hypot(v.x, v.z);
        v.x = v.z = 0;
      }
    }
    const floor = ground(p.x, p.z);
    // Test water before resolving solid contact, including a fast dive through
    // the entire stream depth. A bridge or roof above the surface wins.
    if (this.water) {
      const level = this.water(p.x, p.z);
      if (level > floor + 0.015 && p.y <= level) {
        p.y = Math.min(oldY, level);
        this.entry = { x: p.x, y: p.y, z: p.z, speed: v.length() };
        this.grounded = false;
        return;
      }
    }
    const touch = p.y <= floor || (this.grounded && p.y - floor < 0.06 && v.length() < 15);
    if (touch) {
      const normal = this.normal(p.x, p.z);
      const closing = Math.max(0, -v.dot(normal));
      if (!this.grounded) {
        this.landingSpeed = closing;
        this.impact = Math.min(1, closing / 46);
        this.aim = null;
        if (closing > v.length() * 0.65) v.multiplyScalar(0.23);
      }
      v.addScaledVector(normal, -v.dot(normal));
      p.y = floor;
      if (move.lengthSq() === 0 && v.length() < 1.8) v.set(0, 0, 0);
    } else if (this.grounded) {
      this.charge = 0;
      this.charging = false;
    }
    if (onFoot && this.drive > 0) {
      this.walked = Math.min(this.drive * tick, Math.hypot(p.x - fromX, p.y - oldY, p.z - fromZ));
    }
    if (touch) this.steering.set(0, 0, 0);
    else this.steering.multiplyScalar(Math.exp(-drag * tick));
    this.grounded = touch;
  }
}
