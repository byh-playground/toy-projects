import { Scarf } from './scarf.js';
import * as T from 'three';

const V = T.Vector3;
const up = new V(0, 1, 0);
// 블룸 태권도 캐릭터 문법 (src/dojang/scene.js 실측):
// 피부 0xffbb84, 머리 r0.192·세로 0.92, 흰자 r0.083이 중심 앞 0.177·옆 0.081에서
// 머리 표면 밖으로 튀어나오고 동공 r0.023, 네이비 머리캡(라테 프로파일)+팀 밴드,
// 납작한 귀 r0.049. 피격 시 눈 찌그러짐/한쪽 팝, KO 시 X 눈. roughness 0.83.
// 옷은 상의·바지·신발을 색으로 분리한다 — 피부/맨다리/상의가 한 색으로 뭉개지면
// 유령처럼 보인다. 스팬은 테이퍼(굵→얇 구간 겹침)로 팔다리 실루엣을 만든다.
const ink = 0x11182e,
  ivory = 0xfff5da, // 주인공 상의(도복풍) 전용. 피부·다리에는 쓰지 않는다.
  skinTone = 0xffbb84,
  pantsNavy = 0x2f3a5e,
  shoeBrown = 0x4a3626,
  red = 0xf31a21,
  eyeWhite = 0xfffaf1,
  hairNavy = 0x192039;
const offset = (a, dir, n) => a.clone().addScaledVector(dir, n);
const shade = (color, f) => new T.Color(color).multiplyScalar(f).getHex();
// 바지를 안 넘긴 NPC는 상의에서 어둡고 채도 낮은 톤을 뽑아 상의와 분리한다.
const derivePants = (suit) => {
  const c = new T.Color(suit);
  const hsl = {};
  c.getHSL(hsl);
  return c.setHSL(hsl.h, Math.min(0.55, hsl.s * 0.72), Math.min(0.3, hsl.l * 0.52)).getHex();
};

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
    this.skin = options.skin ?? skinTone;
    // 주인공(상의 미지정)은 네이비 바지, NPC는 지정값 또는 상의 파생 톤.
    this.pants = options.pants ?? (options.suit == null ? pantsNavy : derivePants(this.suit));
    this.shoes = options.shoes ?? shoeBrown;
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
    roll = null, // {t, dir} 구르기: 웅크려 지면을 따라 회전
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
    // 구르기 모션: 한 바퀴 돌려놓는 게 아니라, 손 짚고 웅크려 등→엉덩이→발
    // 순서로 지면에 닿으며 회전한다. 척추가 회전축(구르는 방향의 수평 수직축)
    // 둘레로 실제로 돌고, 골반 높이가 낮아졌다 일어선다.
    let rollAxis = null, rollAngle = 0;
    if (roll && !failed) {
      const rt = Math.min(1, Math.max(0, roll.t));
      const ease = rt * rt * (3 - 2 * rt);
      rollAngle = ease * Math.PI * 2;
      rollAxis = new V().crossVectors(up, roll.dir).normalize();
      const spineDir = up.clone().applyAxisAngle(rollAxis, rollAngle);
      // 골반: 웅크리며 낮아지고(0.92→0.46), 구르는 방향으로 살짝 앞서간다
      this.hip.y = p.y + (0.925 - Math.sin(Math.min(1, rt * 1.15) * Math.PI) * 0.46) * this.scale;
      this.hip.addScaledVector(roll.dir, Math.sin(rt * Math.PI) * 0.18);
      lean.copy(spineDir);
    }
    this.chest.goal.copy(lean.normalize()).multiplyScalar(this.chest.length);
    this.head.goal
      .copy(this.chest.goal)
      .addScaledVector(lean.clone().lerp(up, roll ? 0.12 : 0.54).normalize(), this.head.length);
    for (const leg of this.legs) {
      const s = leg.side;
      const stride = s * Math.sin(this.phase) * run;
      let reach;
      if (roll) {
        // 다리 웅크림: 무릎을 가슴 쪽으로 당기고 발은 엉덩이 아래로 접는다.
        // 회전과 함께 발이 지면을 차고 나가는 위치로 돌아온다.
        const tuck = Math.sin(Math.min(1, roll.t * 1.2) * Math.PI);
        reach = local(s * 0.16, -0.18 - 0.3 * (1 - tuck), 0.42 * tuck - 0.1)
          .applyAxisAngle(rollAxis, rollAngle * 0.92);
      } else if (grounded) {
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
      if (roll) {
        // 팔: 처음엔 앞 지면을 짚고(손 닿는 게 보임), 중간엔 정강이를 감싸 웅크리고,
        // 끝엔 지면을 밀며 일어선다.
        const rt = roll.t;
        if (rt < 0.22) reach = local(s * 0.3, -0.85 + rt * 1.2, 0.55);
        else if (rt < 0.78) reach = local(s * 0.34, -0.05, 0.48).applyAxisAngle(rollAxis, rollAngle * 0.9);
        else reach = local(s * 0.32, -0.7 + (rt - 0.78) * 2.2, 0.3);
      } else if (pose === 'wave') {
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

  // 굵은 쪽(w0)→얇은 쪽(w1)으로 좁아지는 스팬. 균일 굵기 막대 실루엣을 피한다.
  tapered(color, a, b, w0, w1) {
    this.span(color, a, a.clone().lerp(b, 0.58), w0, 0.035);
    this.span(color, a.clone().lerp(b, 0.42), b, w1, 0.035);
  }

  draw(right, forward, grounded, kick, charge, flash = 0) {
    this.parts.position.copy(this.hip);
    this.parts.scale.setScalar(this.scale);
    this.parts.count = 0;
    const c = this.chest.point,
      h = this.head.point,
      base = this.pelvis.point;
    const spine = c.clone().sub(base).normalize();
    const belly = this.belly;
    const waist = base.clone().lerp(c, 0.42);
    // 몸통: 골반(바지) → 잘록한 허리 → 어깨. 상의/바지 경계에 액센트 벨트.
    this.tapered(this.suit, offset(base, spine, 0.04), waist, 0.188 * belly, 0.163 * belly);
    this.tapered(this.suit, waist, c, 0.163 * belly, 0.192 * belly);
    this.oval(this.pants, offset(base, spine, 0.01), 0.158 * belly, 0.205 * belly, 0.158 * belly, right);
    this.oval(this.suit, c, 0.148 * belly, 0.238 * belly, 0.148 * belly, right);
    if (belly > 1.1)
      this.oval(this.suit, offset(waist, forward, 0.1), 0.185, 0.2, 0.165, spine);
    this.oval(this.accent, offset(base, spine, 0.15), 0.188 * belly, 0.034, 0.188 * belly, spine);
    // 목 + 칼라(스카프 없는 NPC는 액센트 목둘레로 상의 경계를 읽히게)
    this.span(this.skin, offset(c, spine, 0.1), offset(h, spine, -0.1), 0.074, 0.03);
    this.oval(this.accent, offset(c, spine, 0.155), 0.148, 0.042, 0.148, spine);
    if (this.hasScarf) this.oval(this.accent, this.knot, 0.095, 0.088, 0.092);
    if (this.sack) {
      this.oval(0xa9834f, offset(c, forward, -0.3).addScaledVector(spine, -0.05), 0.24, 0.3, 0.2, spine);
      this.oval(0x96754a, offset(c, forward, -0.3).addScaledVector(spine, 0.28), 0.1, 0.12, 0.1, spine);
    }
    // 머리: 태권도 실측 r0.192·세로 0.92배(ry0.177) + 납작한 귀 r0.049
    this.oval(this.skin, h, 0.192, 0.177, 0.192, spine);
    for (const s of [-1, 1])
      this.oval(
        this.skin,
        offset(h, right, 0.182 * s).addScaledVector(forward, -0.012).addScaledVector(spine, -0.018),
        0.028, 0.049, 0.041, spine,
      );
    // 코·볼·입: 눈만 떠 있는 얼굴을 막는 최소 표정. 복면은 아래에서 가린다.
    if (!this.mask) {
      const nose = offset(h, forward, 0.182).addScaledVector(spine, -0.048);
      this.oval(shade(this.skin, 0.88), nose, 0.023, 0.019, 0.021, spine);
      for (const s of [-1, 1])
        this.oval(
          0xef8f6f,
          offset(h, forward, 0.148).addScaledVector(right, 0.118 * s).addScaledVector(spine, -0.062),
          0.034, 0.021, 0.02, spine,
        );
      const mouth = offset(h, forward, 0.172).addScaledVector(spine, -0.098);
      if (this.exprFailed || (this.exprFlash || 0) > 0.08) {
        this.oval(ink, mouth, 0.021, 0.026, 0.014, spine); // 놀란 O 입
      } else {
        const corner = (s) =>
          mouth.clone().addScaledVector(right, 0.03 * s).addScaledVector(spine, 0.009);
        const mid = mouth.clone().addScaledVector(spine, -0.004);
        this.span(ink, corner(-1), mid, 0.0085, 0.002);
        this.span(ink, mid, corner(1), 0.0085, 0.002);
      }
    }
    // 눈: 표면 밖으로 튀어나온 흰자 + 먹 동공 (태권도 FighterEyes)
    // 피격(flash): 양눈 찌그러짐, 강하면 한쪽 팝. KO(failed): X 눈.
    const hit = Math.min(1, (this.exprFlash || 0) / 0.16);
    const ko = !!this.exprFailed;
    const drawEyes = () => {
      for (const s of [-1, 1]) {
        const pop = hit > 0.55 && s === 1 ? (hit - 0.55) / 0.45 : 0;
        const squeeze = ko ? 0 : hit * (s === 1 && pop ? 0.25 : 1);
        const w = 0.083 * (1 + 0.42 * pop - 0.1 * squeeze);
        // 태권도 실측: 흰자 중심 앞 0.177·옆 0.081 — 머리(r0.192) 밖으로 튀어나온다.
        const eyeC = offset(h, forward, 0.177 + 0.03 * pop)
          .addScaledVector(right, 0.081 * s)
          .addScaledVector(spine, 0.01);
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
          const pr = 0.023 * (1 - 0.35 * pop) * (1 - 0.3 * squeeze);
          const pupil = offset(eyeC, forward, w * 0.78);
          this.oval(ink, pupil, pr, pr * 1.1 * (1 - 0.44 * squeeze), pr, spine);
          // 동공 하이라이트: 먹 동공이 평면 점으로 죽지 않게
          this.oval(
            eyeWhite,
            offset(pupil, forward, pr * 0.82)
              .addScaledVector(right, -0.008 * s)
              .addScaledVector(spine, 0.009),
            0.007, 0.007, 0.005, spine,
          );
        }
      }
    };
    // 모자·머리는 머리(r0.192)에 붙는 크기만 쓴다. 머리보다 넓은 버섯형 금지.
    if (this.mask) {
      // 복면: 두건 캡 + 코·입을 가리는 하관 천, 눈은 그 위로 튀어나온다
      this.oval(0x2e2e3a, offset(h, spine, 0.075).addScaledVector(forward, -0.035), 0.205, 0.135, 0.205, spine);
      this.oval(0x23232e, offset(h, forward, 0.098).addScaledVector(spine, -0.078), 0.152, 0.102, 0.098, spine);
      this.oval(0x23232e, offset(h, spine, 0.02).addScaledVector(forward, -0.19).addScaledVector(right, 0.09), 0.055, 0.055, 0.055);
      drawEyes();
    } else {
      drawEyes();
      if (this.hat === 'straw') {
        // 밀짚: 얇은 챙 + 위로 좁아지는 크라운 + 액센트 띠
        this.oval(0xe3c878, offset(h, spine, 0.125), 0.365, 0.026, 0.365, spine);
        this.oval(0xd9b95c, offset(h, spine, 0.165), 0.198, 0.085, 0.198, spine);
        this.oval(0xe3c878, offset(h, spine, 0.228), 0.152, 0.062, 0.152, spine);
        this.oval(this.accent, offset(h, spine, 0.138), 0.204, 0.022, 0.204, spine);
      } else if (this.hat === 'scarf') {
        // 두건: 머리 곡선을 따르는 캡 + 옆 매듭 + 늘어진 꼬리
        this.oval(this.accent, offset(h, spine, 0.075).addScaledVector(forward, -0.03), 0.203, 0.13, 0.203, spine);
        const knot = offset(h, right, 0.175).addScaledVector(spine, 0.01).addScaledVector(forward, -0.07);
        this.oval(shade(this.accent, 0.82), knot, 0.058, 0.058, 0.058);
        this.tapered(
          this.accent,
          knot,
          offset(h, right, 0.21).addScaledVector(spine, -0.24).addScaledVector(forward, -0.13),
          0.052, 0.034,
        );
      } else if (this.hat === 'hair') {
        // 쪽머리: 갈색 캡 + 뒤쪽 상투 + 옆머리 가닥
        this.oval(0x4a3220, offset(h, spine, 0.08).addScaledVector(forward, -0.035), 0.2, 0.125, 0.2, spine);
        this.oval(0x3d2919, offset(h, spine, 0.185).addScaledVector(forward, -0.125), 0.084, 0.08, 0.084, spine);
        for (const s of [-1, 1])
          this.tapered(
            0x4a3220,
            offset(h, right, 0.172 * s).addScaledVector(spine, 0.03).addScaledVector(forward, -0.01),
            offset(h, right, 0.185 * s).addScaledVector(spine, -0.15).addScaledVector(forward, -0.03),
            0.046, 0.032,
          );
      } else if (this.hat === 'cap') {
        // 캡: 낮은 크라운 + 짧은 챙 + 단추
        this.oval(0x3c4a3a, offset(h, spine, 0.085).addScaledVector(forward, -0.02), 0.203, 0.115, 0.203, spine);
        this.oval(0x33402f, offset(h, forward, 0.205).addScaledVector(spine, 0.058), 0.142, 0.023, 0.148, spine);
        this.oval(0x2c382a, offset(h, spine, 0.192).addScaledVector(forward, -0.02), 0.038, 0.03, 0.038, spine);
      } else {
        // 태권도 머리캡: 네이비 라테 프로파일(아래 넓고 위로 좁아짐) + 팀 밴드
        this.oval(hairNavy, offset(h, spine, 0.092).addScaledVector(forward, -0.024), 0.198, 0.108, 0.198, spine);
        this.oval(hairNavy, offset(h, spine, 0.148).addScaledVector(forward, -0.036), 0.168, 0.082, 0.168, spine);
        this.oval(hairNavy, offset(h, spine, 0.188).addScaledVector(forward, -0.046), 0.128, 0.056, 0.128, spine);
        this.oval(this.accent, offset(h, spine, 0.068).addScaledVector(forward, -0.02), 0.204, 0.024, 0.204, spine);
      }
    }
    for (const leg of this.legs) {
      const a = leg.base.point,
        b = leg.hinge.point,
        d = leg.tip.point;
      // 다리 전체가 바지색(맨다리·흰 다리 금지), 허벅지→발목으로 테이퍼.
      this.tapered(this.pants, a, b, 0.118, 0.098);
      this.oval(this.pants, b, 0.09, 0.09, 0.09);
      this.tapered(this.pants, b, d, 0.086, 0.064);
      // 양말 띠 + 신발(본체+밝은 코+액센트 밑창). 차기 발은 밑창이 보인다.
      this.span(ivory, b.clone().lerp(d, 0.84), d, 0.058, 0.02);
      const toeDir = kick && leg.side === this.strikeSide ? kick : forward;
      const toe = offset(d, toeDir, 0.125);
      if (!grounded && !kick) toe.y -= 0.074;
      this.span(this.shoes, d, toe, 0.07, 0.055);
      this.oval(shade(this.shoes, 1.35), toe, 0.066, 0.058, 0.066, spine);
      const soleA = d.clone();
      soleA.y -= 0.045;
      const soleB = toe.clone();
      soleB.y -= 0.045;
      this.span(this.accent, soleA, soleB, 0.034, 0.04);
    }
    for (const arm of this.arms) {
      const a = arm.base.point,
        b = arm.hinge.point,
        d = arm.tip.point;
      // 반소매: 윗팔은 상의+어두운 커프, 아래팔·손은 피부.
      this.tapered(this.suit, a, b, 0.094, 0.08);
      this.oval(shade(this.suit, 0.78), b, 0.079, 0.079, 0.079);
      this.tapered(this.skin, b, d, 0.068, 0.056);
      this.oval(this.skin, d, 0.072, 0.082, 0.072);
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
