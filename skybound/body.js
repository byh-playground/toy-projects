import { Scarf } from './scarf.js';
import * as T from 'three';

const V = T.Vector3;
const up = new V(0, 1, 0);
// 블룸 태권도 캐릭터 문법: 둥근 머리(세로 0.92), 네이비 머리캡+팀 밴드,
// 납작한 귀, 머리 표면 밖으로 튀어나온 큰 흰자(r≈머리 0.43배)+먹 동공,
// 피격 시 눈 찌그러짐/한쪽 팝, KO 시 X 눈. 재질 roughness 0.83.
const ink = 0x11182e,
  ivory = 0xfff5da,
  red = 0xf31a21,
  eyeWhite = 0xfffaf1,
  hairNavy = 0x192039;
const offset = (a, dir, n) => a.clone().addScaledVector(dir, n);

// Solve in the translating frame of the hips. Changes of velocity are felt as
// impulses, while uniform flight at any speed leaves the skeleton intact.
class Joint {
  point = new V();
  previous = new V();
  goal = new V();
  delta = new V();
  constructor(parent, length, radius, mass = 1) {
    this.parent = parent;
    this.length = length;
    this.radius = radius;
    this.weight = 1 / mass;
  }

  advance(impulse, dt, reset, power, damping = 19) {
    if (reset || !this.parent) {
      this.point.copy(this.goal);
      this.previous.copy(this.goal);
      return;
    }
    this.delta.subVectors(this.point, this.previous).multiplyScalar(Math.exp(-damping * dt));
    this.previous.copy(this.point);
    this.point.add(this.delta).addScaledVector(impulse, -dt);
    this.point.y -= 9.8 * dt * dt;
    this.point.lerp(this.goal, 1 - Math.exp(-power * dt * dt));
  }

  project() {
    const parent = this.parent;
    this.delta.subVectors(this.point, parent.point);
    const length = this.delta.length();
    if (!length) return;
    this.delta.multiplyScalar((length - this.length) / (length * (this.weight + parent.weight)));
    this.point.addScaledVector(this.delta, -this.weight);
    parent.point.addScaledVector(this.delta, parent.weight);
  }
}

class Limb {
  constructor(joints, parent, arm, side) {
    this.side = side;
    this.arm = arm;
    this.base = new Joint(parent, arm ? 0.204 : 0.104, 0.09, 3);
    this.hinge = new Joint(this.base, arm ? 0.325 : 0.46, 0.084);
    this.tip = new Joint(this.hinge, arm ? 0.3 : 0.455, arm ? 0.07 : 0.073);
    joints.push(this.base, this.hinge, this.tip);
  }

  // Two-bone reference posture; the solver can deviate on contact or acceleration.
  pose(right, reach, bend) {
    const { base, hinge, tip, side } = this;
    base.goal.copy(base.parent.goal).addScaledVector(right, side * base.length);
    const d = T.MathUtils.clamp(reach.length(), 0.08, hinge.length + tip.length - 0.001);
    reach.normalize();
    const along = (d * d + hinge.length ** 2 - tip.length ** 2) / (2 * d);
    bend.addScaledVector(reach, -reach.dot(bend)).normalize();
    hinge.goal
      .copy(base.goal)
      .addScaledVector(reach, along)
      .addScaledVector(bend, Math.sqrt(Math.max(0, hinge.length ** 2 - along ** 2)));
    tip.goal.copy(base.goal).addScaledVector(reach, d);
  }
}

class Athlete {
  hip = new V();
  hand = new V();
  leftHand = new V();
  velocity = new V();
  time = 0;
  phase = 0;
  ready = false;
  pelvis = new Joint(null, 0, 0.14, Infinity);
  chest = new Joint(this.pelvis, 0.485, 0.16, 4);
  head = new Joint(this.chest, 0.262, 0.157, 2);
  joints = [this.pelvis, this.chest, this.head];
  legs = [-1, 1].map((s) => new Limb(this.joints, this.pelvis, false, s));
  arms = [-1, 1].map((s) => new Limb(this.joints, this.chest, true, s));
  knot = new V();
  recoil = new V();
  recoilSpeed = new V();
  kickFoot = new V();
  strikeSide = 1;
  lastKick = null;
  limp = false;
  transform = new T.Object3D();
  constructor(scene, options = {}) {
    // 유저와 같은 래그돌 문법(관절 솔버 + 구 스팬 렌더)을 주민·도둑도 쓴다.
    // 색·모자·복면·자루만 다르고 형태 언어는 같다.
    this.suit = options.suit ?? ivory;
    this.accent = options.accent ?? red;
    this.skin = options.skin ?? ivory;
    this.hat = options.hat ?? null;
    this.mask = !!options.mask;
    this.sack = !!options.sack;
    this.belly = options.belly ?? 1;
    this.scale = options.scale ?? 1;
    this.hasScarf = options.scarf !== false;
    this.scarf = this.hasScarf ? new Scarf(scene) : null;
    this.parts = new T.InstancedMesh(
      new T.SphereGeometry(1, 18, 12),
      new T.MeshStandardMaterial({ roughness: 0.83 }),
      72,
    );
    this.parts.frustumCulled = false;
    this.parts.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.parts.castShadow = true;
    scene.add(this.parts);
    this.shadow = new T.Mesh(
      new T.CircleGeometry(1, 24),
      new T.MeshBasicMaterial({ color: 0x18223a, transparent: true, depthWrite: false }),
    );
    scene.add(this.shadow);
  }

  step({
    p,
    v,
    forward,
    grounded,
    charge,
    kick,
    kickTime = 0,
    anchor,
    aim,
    impact = 0,
    dt,
    ground,
    failed = false,
    entry = null,
    wallSpeed = 0,
    landingSpeed = 0,
    taut = false,
    attack = null,
    carrySling = false,
    pose = null, // 'wave' | 'flail' | 'reach' | 'carry'
    flash = 0,
  }) {
    const speed = Math.hypot(v.x, v.z);
    const run = Math.min(1, speed / 8);
    const reset = !this.ready || this.hip.distanceToSquared(p) > 100;
    const incoming = this.velocity.clone();
    const impulse = v.clone().sub(incoming).clampLength(0, 10);
    const right = new V().crossVectors(forward, up).normalize();
    const local = (x, y, z) =>
      right.clone().multiplyScalar(x).addScaledVector(up, y).addScaledVector(forward, z);
    if (reset) {
      this.recoil.set(0, 0, 0);
      this.recoilSpeed.set(0, 0, 0);
      this.phase = 0;
      this.limp = false;
      this.lastKick = null;
      this.strikeSide = 1;
      impulse.set(0, 0, 0);
    }
    this.time += dt;
    this.velocity.copy(v);
    if (grounded) this.phase += dt * Math.min(18, speed * 1.85);
    if (!kick && this.lastKick) this.strikeSide *= -1;
    this.lastKick = kick;
    const strike = kick || aim;
    const t = kick ? Math.min(1, Math.max(0, 1 - kickTime / 0.24)) : 0;
    const extension = kick
      ? T.MathUtils.smoothstep(t, 0.02, 0.38) * (1 - T.MathUtils.smoothstep(t, 0.65, 1))
      : 0;
    const side = this.strikeSide;
    const kickTwist = strike ? side * (extension * 1.1 - 0.43) : 0;
    const hips = right.clone().applyAxisAngle(up, kickTwist + 0.18 * run * Math.sin(this.phase));
    const attackTwist = attack ? attack.side * Math.sin(Math.min(1, attack.t) * Math.PI) * 0.85 : 0;
    const shoulders = right
      .clone()
      .applyAxisAngle(up, -kickTwist * 0.87 - attackTwist - 0.27 * run * Math.sin(this.phase));
    // A spring about the balance point absorbs a landing, a taut rope or an abrupt reversal.
    this.recoilSpeed
      .addScaledVector(impulse, -0.65)
      .addScaledVector(this.recoil, -155 * dt)
      .multiplyScalar(Math.exp(-11 * dt));
    this.recoil.addScaledVector(this.recoilSpeed, dt).clampLength(0, 0.32);
    const squat = Math.max(charge, impact * 0.86);
    const bounce = Math.sin(this.time * 3) * 0.009 + run * (0.035 - 0.058 * Math.cos(this.phase * 2));
    const load = Math.min(1, (wallSpeed + landingSpeed) / 85);
    const bank = T.MathUtils.clamp(-v.dot(right) / 48, -0.55, 0.55);
    const flutter = Math.sin(this.time * 6.5);
    const fall = T.MathUtils.smoothstep(-v.y, 5, 100);
    const reachRope = anchor ? anchor.clone().sub(p).normalize() : null;
    if (!failed || reset) {
      this.hip.copy(p).addScaledVector(this.recoil, 0.42);
      this.hip.y += (grounded ? 0.925 + bounce - squat * 0.4 : 0.97) * this.scale;
    }
    const lean = grounded
      ? local(0.085 * run * Math.sin(this.phase) + load * 0.28, 1, 0.07 + 0.49 * run + 0.94 * squat)
      : anchor
        ? reachRope
            .clone()
            .multiplyScalar(taut ? 1.6 : 0.85)
            .addScaledVector(up, 1.02)
        : local(-0.1 + bank + 0.12 * flutter, 0.98 - fall * 0.57, 0.27 + 0.82 * run + fall * 0.57);
    if (strike)
      lean
        .addScaledVector(strike, -0.78 - extension * 0.46)
        .addScaledVector(right, -side * (0.37 + 0.42 * extension));
    lean.addScaledVector(this.recoil, 2.5);
    this.chest.goal.copy(lean.normalize()).multiplyScalar(this.chest.length);
    this.head.goal
      .copy(this.chest.goal)
      .addScaledVector(lean.clone().lerp(up, 0.54).normalize(), this.head.length);
    for (const leg of this.legs) {
      const s = leg.side;
      const stride = s * Math.sin(this.phase) * run;
      let reach;
      if (grounded) {
        reach = local(
          s * (0.082 + 0.13 * squat),
          p.y + 0.077 - this.hip.y + 0.31 * Math.max(0, stride),
          s * 0.113 + 0.46 * run * s * Math.cos(this.phase) + 0.11 * squat,
        );
      } else if (strike && s === side) {
        const chamber = local(s * 0.35, -0.16, 0.25);
        reach = chamber.lerp(strike.clone().multiplyScalar(0.97), extension);
      } else {
        reach = local(s * (0.24 + 0.1 * flutter), s < 0 ? -0.48 : -0.67, s < 0 ? 0.37 : -0.52);
        reach.addScaledVector(v.clone().normalize(), -0.36);
        if (strike) reach = local(-side * 0.42, -0.48, -0.32).addScaledVector(strike, -0.22);
        if (anchor)
          reach.lerp(
            reachRope
              .clone()
              .multiplyScalar(-0.77)
              .addScaledVector(right, s * 0.24),
            0.54,
          );
      }
      leg.pose(hips, reach, local(0.37 * s, 0.5, 1));
    }
    for (const arm of this.arms) {
      const s = arm.side;
      let reach;
      if (pose === 'wave') {
        reach = local(s * 0.42, 0.62 + 0.1 * Math.sin(this.time * 7 + s), 0.12);
      } else if (pose === 'flail') {
        reach = local(s * 0.55, 0.35 + 0.4 * Math.sin(this.time * 11 + s * 2.4), 0.25 * Math.cos(this.time * 9 + s));
      } else if (pose === 'reach' && s === 1) {
        reach = local(0.12, 0.08, 0.62);
      } else if (pose === 'carry') {
        reach = local(s * 0.3, -0.18, 0.52);
      } else if (anchor && s === 1) {
        reach = new V().subVectors(anchor, this.hip).sub(this.chest.goal);
      } else if (attack && s === -1) {
        // 평타: 짐 든 팔이 모션 궤적을 따라간다 (combat이 준 각도).
        const a = attack.angle;
        if (attack.kind === 'slam') {
          const lift = Math.sin(Math.min(1, attack.t) * Math.PI);
          reach = local(-0.34, -0.1 + lift * 0.85 - attack.t * attack.t * 0.55, 0.25 + attack.t * 0.5);
        } else if (attack.kind === 'throw' || attack.kind === 'roll') {
          const wind = attack.t < 0.38 ? attack.t / 0.38 : 1 - (attack.t - 0.38) / 0.62;
          reach = local(-0.42, 0.28 + wind * 0.3, 0.55 - wind * 0.95);
        } else if (attack.kind === 'shake') {
          reach = local(-0.45 - Math.sin(attack.t * 26) * 0.14, 0.42, 0.5 + Math.cos(attack.t * 26) * 0.1);
        } else {
          reach = local(Math.sin(a) * 0.78, 0.18 + Math.sin(attack.t * Math.PI) * 0.22, Math.cos(a) * 0.72);
        }
      } else if (s === -1 && grounded && charge < 0.02) {
        // 왼손은 짐 담당: 옆으로 들어 짐/줄을 잡는다. 오른손은 로프 전용.
        reach = local(-0.58, -0.3 + 0.08 * run * Math.sin(this.phase), 0.2);
      } else if (grounded) {
        reach = local(
          s * (0.1 + 0.16 * squat),
          -0.586 + 0.29 * run + 0.36 * squat,
          0.09 - 0.48 * run * s * Math.cos(this.phase) - 0.55 * squat,
        );
      } else {
        reach = local(s * (0.48 + 0.19 * fall), 0.06 + s * 0.23 + 0.17 * Math.sin(this.time * 5 + s), -0.33);
        if (strike) reach = local(s * 0.57, s === side ? 0.4 : -0.19, s === side ? -0.25 : 0.26);
        if (kick || aim) reach.addScaledVector(kick || aim, -0.37);
      }
      if (attack && s === 1 && grounded && !anchor)
        reach.add(local(attack.side * 0.22, 0.18, -0.3));
      arm.pose(shoulders, reach, local(s * 0.42, -0.55, -1));
    }

    if (failed && !this.limp) {
      // Release the pelvis and all pose motors. Retain the last flight direction.
      if (entry) this.hip.copy(p).y += 0.9;
      const carry = incoming.setY(0).clampLength(0, 3.8);
      if (carry.lengthSq() < 1) carry.copy(forward).multiplyScalar(1.7);
      for (const j of this.joints) {
        const q = j.point;
        j.previous
          .copy(q)
          .addScaledVector(carry, -dt * (0.65 + q.y))
          .addScaledVector(right, -dt * (q.y * 2.3 + 0.48))
          .addScaledVector(up, dt * (1.2 + q.dot(forward) * 2));
      }
    }
    this.limp = failed;
    this.pelvis.weight = failed ? 0.22 : 0;
    for (const j of this.joints) {
      const striking = kick && j === this.legs[side > 0 ? 1 : 0].tip;
      const strong = striking || (anchor && j === this.arms[1].tip);
      const motor = strong ? 5700 : grounded ? 1450 : anchor ? 710 : 640;
      if (failed) {
        j.delta.subVectors(j.point, j.previous).multiplyScalar(Math.exp(-(entry ? 4 : 1.45) * dt));
        j.previous.copy(j.point);
        j.point.add(j.delta);
        j.point.y -= (entry ? 10 : 20) * dt * dt;
      } else j.advance(impulse, dt, reset, motor * (1 - load * 0.82), strong ? 21 : grounded ? 14 : 9);
    }
    const contact = failed || grounded || this.hip.y - ground(p.x, p.z) < 1.55;
    for (let pass = 0; pass < 9; pass++) {
      for (const j of this.joints) if (j.parent) j.project();
      for (const pair of [this.arms, this.legs]) {
        this.separate(pair[0].base, pair[1].base, pair[0].base.length * 1.95);
        this.separate(pair[0].hinge, pair[1].hinge, 0.155);
        for (const limb of pair) {
          this.separate(limb.hinge, this.chest, 0.19);
          this.separate(limb.tip, this.head, 0.26);
          this.separate(limb.tip, this.pelvis, 0.19);
          this.separate(limb.base, limb.tip, limb.arm ? 0.18 : 0.29);
        }
      }
      if (contact && pass % 3 === 2)
        for (const j of this.joints) {
          if (!j.weight) continue;
          const q = j.point;
          const surface = ground(this.hip.x + q.x, this.hip.z + q.z);
          // Vertical building faces cannot serve as floor under an outstretched hand.
          const floor =
            (surface > p.y + 1.45 ? p.y : surface) - this.hip.y + (j === this.head ? 0.228 : j.radius);
          if (q.y < floor) {
            const vy = q.y - j.previous.y;
            q.y = floor;
            j.previous.y = floor + Math.min(0, vy) * 0.16;
            j.previous.x += (q.x - j.previous.x) * 0.46;
            j.previous.z += (q.z - j.previous.z) * 0.46;
          }
        }
    }
    this.hand.copy(this.arms[1].tip.point).multiplyScalar(this.scale).add(this.hip);
    this.leftHand.copy(this.arms[0].tip.point).multiplyScalar(this.scale).add(this.hip);
    this.kickFoot.addVectors(this.hip, this.legs[side > 0 ? 1 : 0].tip.point);
    const spine = this.chest.point.clone().sub(this.pelvis.point).normalize();
    const shoulderAxis = this.arms[1].base.point.clone().sub(this.arms[0].base.point).normalize();
    const face = spine.clone().cross(shoulderAxis).normalize();
    this.knot.copy(this.chest.point).addScaledVector(spine, 0.05).addScaledVector(face, -0.145);
    this.scarf?.step({
      neck: this.knot.clone().add(this.hip),
      forward: face,
      right: shoulderAxis,
      v,
      ground,
      dt,
      reset,
      failed,
      head: this.head.point.clone().add(this.hip),
      hip: this.hip.clone().add(this.pelvis.point),
    });
    this.exprFlash = flash;
    this.exprFailed = failed;
    this.draw(shoulderAxis, face, grounded, kick, charge, flash);
    this.ready = true;
    this.shadow.visible = !entry && this.hip.y - ground(p.x, p.z) < 6;
    if (this.shadow.visible) {
      const h = ground(p.x, p.z);
      this.shadow.position.set(p.x, h + 0.024, p.z);
      this.shadow.material.opacity = 0.29 * Math.max(0, 1 - (p.y - h) / 5);
      this.shadow.scale.set(0.44, 0.31, 1);
      const normal = new V(
        ground(p.x - 0.3, p.z) - ground(p.x + 0.3, p.z),
        0.6,
        ground(p.x, p.z - 0.3) - ground(p.x, p.z + 0.3),
      ).normalize();
      this.shadow.quaternion.setFromUnitVectors(new V(0, 0, 1), normal);
    }
  }

  separate(a, b, min) {
    const delta = a.delta.subVectors(a.point, b.point);
    const d = delta.length();
    if (d >= min || d < 1e-7) return;
    delta.multiplyScalar((min - d) / ((a.weight + b.weight) * d));
    a.point.addScaledVector(delta, a.weight);
    b.point.addScaledVector(delta, -b.weight);
  }
  oval(color, center, rx, ry, rz, direction = up) {
    const t = this.transform;
    t.position.copy(center);
    t.scale.set(rx, ry, rz);
    t.quaternion.setFromUnitVectors(up, direction);
    t.updateMatrix();
    const index = this.parts.count++;
    this.parts.setMatrixAt(index, t.matrix);
    this.parts.setColorAt(index, new T.Color(color));
  }

  span(color, a, b, width, overlap = 0.052) {
    const axis = new V().subVectors(b, a);
    this.oval(color, a.clone().lerp(b, 0.5), width, axis.length() * 0.5 + overlap, width, axis.normalize());
  }

  draw(right, forward, grounded, kick, charge, flash = 0) {
    this.parts.position.copy(this.hip);
    this.parts.scale.setScalar(this.scale);
    this.parts.count = 0;
    const c = this.chest.point,
      h = this.head.point,
      base = this.pelvis.point;
    const spine = c.clone().sub(base).normalize();
    this.span(this.suit, base, c, 0.2 * this.belly, 0.161);
    this.oval(this.suit, base, 0.163 * this.belly, 0.224, 0.163 * this.belly, right);
    this.oval(this.suit, c, 0.13 * this.belly, 0.274, 0.13 * this.belly, right);
    this.oval(this.accent, offset(c, spine, 0.045), 0.231 * this.belly, 0.105, 0.231 * this.belly, spine);
    if (this.hasScarf) this.oval(this.accent, this.knot, 0.109, 0.101, 0.105);
    if (this.sack) {
      this.oval(0xa9834f, offset(c, forward, -0.3).addScaledVector(spine, -0.05), 0.24, 0.3, 0.2, spine);
      this.oval(0x96754a, offset(c, forward, -0.3).addScaledVector(spine, 0.28), 0.1, 0.12, 0.1, spine);
    }
    // 머리: 태권도 비율(반경 0.21, 세로 0.92배) + 납작한 귀
    this.oval(this.skin, h, 0.21, 0.193, 0.21, spine);
    for (const s of [-1, 1])
      this.oval(
        this.skin,
        offset(h, right, 0.198 * s).addScaledVector(forward, -0.03).addScaledVector(spine, -0.03),
        0.035, 0.052, 0.049, spine,
      );
    // 눈: 표면 밖으로 튀어나온 흰자 + 먹 동공 (태권도 FighterEyes)
    // 피격(flash): 양눈 찌그러짐, 강하면 한쪽 팝. KO(failed): X 눈.
    const hit = Math.min(1, (this.exprFlash || 0) / 0.16);
    const ko = !!this.exprFailed;
    const drawEyes = () => {
      for (const s of [-1, 1]) {
        const pop = hit > 0.55 && s === 1 ? (hit - 0.55) / 0.45 : 0;
        const squeeze = ko ? 0 : hit * (s === 1 && pop ? 0.25 : 1);
        const w = 0.083 * (1 + 0.42 * pop - 0.1 * squeeze);
        const eyeC = offset(h, forward, 0.168 + 0.03 * pop)
          .addScaledVector(right, 0.082 * s)
          .addScaledVector(spine, 0.008);
        this.oval(eyeWhite, eyeC, w, w * 1.06 * (1 - 0.55 * squeeze), w, spine);
        if (ko) {
          const c = offset(eyeC, forward, w * 0.82);
          for (const d of [-1, 1])
            this.span(
              ink,
              c.clone().addScaledVector(right, -0.045).addScaledVector(spine, 0.045 * d),
              c.clone().addScaledVector(right, 0.045).addScaledVector(spine, -0.045 * d),
              0.013, 0.004,
            );
        } else {
          const pr = 0.024 * (1 - 0.35 * pop) * (1 - 0.3 * squeeze);
          this.oval(
            ink,
            offset(eyeC, forward, w * 0.78),
            pr, pr * 1.1 * (1 - 0.44 * squeeze), pr, spine,
          );
        }
      }
    };
    if (this.mask) {
      // 복면: 눈 띠 + 머리 두건, 눈은 띠 위로 튀어나온다
      this.oval(0x23232e, offset(h, forward, 0.13).addScaledVector(spine, 0.03), 0.21, 0.075, 0.13, right);
      this.oval(0x2e2e3a, offset(h, spine, 0.09).addScaledVector(forward, -0.03), 0.23, 0.17, 0.23, spine);
      drawEyes();
    } else {
      drawEyes();
      if (this.hat === 'straw') {
        this.oval(0xe3c878, offset(h, spine, 0.16), 0.42, 0.035, 0.42, spine);
        this.oval(0xd9b95c, offset(h, spine, 0.24), 0.22, 0.13, 0.22, spine);
      } else if (this.hat === 'scarf') {
        this.oval(this.accent, offset(h, spine, 0.08).addScaledVector(forward, -0.04), 0.235, 0.18, 0.235, spine);
      } else if (this.hat === 'hair') {
        this.oval(0x4a3220, offset(h, spine, 0.09).addScaledVector(forward, -0.05), 0.235, 0.18, 0.235, spine);
        this.oval(0x4a3220, offset(h, spine, 0.26).addScaledVector(forward, -0.14), 0.1, 0.1, 0.1);
      } else if (this.hat === 'cap') {
        this.oval(0x3c4a3a, offset(h, spine, 0.1).addScaledVector(forward, -0.02), 0.235, 0.15, 0.235, spine);
        this.oval(0x33402f, offset(h, forward, 0.26).addScaledVector(spine, 0.1), 0.17, 0.03, 0.2, spine);
      } else {
        // 태권도 머리캡(네이비 라테 프로파일 근사) + 액센트 팀 밴드
        this.oval(hairNavy, offset(h, spine, 0.085).addScaledVector(forward, -0.014), 0.216, 0.145, 0.216, spine);
        this.oval(hairNavy, offset(h, spine, 0.17).addScaledVector(forward, -0.014), 0.165, 0.09, 0.165, spine);
        this.oval(this.accent, offset(h, spine, 0.088).addScaledVector(forward, -0.014), 0.224, 0.032, 0.224, spine);
      }
    }
    for (const leg of this.legs) {
      const a = leg.base.point,
        b = leg.hinge.point,
        d = leg.tip.point;
      this.span(this.suit, a, b, 0.114, 0.089);
      this.oval(this.suit, b, 0.091, 0.091, 0.091);
      this.span(this.suit, b, d, 0.093, 0.076);
      const toe = offset(d, kick && leg.side === this.strikeSide ? kick : forward, 0.118);
      if (!grounded && !kick) toe.y -= 0.074;
      this.span(0x4a3626, d, toe, 0.079, 0.075);
    }
    for (const arm of this.arms) {
      const a = arm.base.point,
        b = arm.hinge.point,
        d = arm.tip.point;
      this.span(this.suit, a, b, 0.09, 0.083);
      this.oval(this.suit, b, 0.077, 0.077, 0.077);
      this.span(this.suit, b, d, 0.08, 0.064);
      this.oval(this.skin, d, 0.078, 0.087, 0.078);
    }
    this.parts.instanceMatrix.needsUpdate = true;
    if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;
    this.parts.material.emissive.setRGB(0.32 * charge + flash * 2.6, 0.075 * charge + flash * 0.9, 0.01 * charge + flash * 0.6);
  }
  setVisible(visible) {
    this.parts.visible = visible;
    this.shadow.visible = visible && this.shadow.visible;
    if (this.scarf?.tail) this.scarf.mesh.visible = visible;
  }
  dispose(scene) {
    scene.remove(this.parts, this.shadow);
    this.parts.geometry.dispose();
    this.parts.material.dispose();
    if (this.scarf?.tail) scene.remove(this.scarf.mesh);
  }
}

export function createBody(scene, options) {
  return new Athlete(scene, options);
}
