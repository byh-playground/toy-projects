import * as T from 'three';
import { floorAt, wallAt } from './regions.js';
import { findPath } from './path.js';
import { buildCargoMesh } from './cargo.js';

// 배달 연출 (사용자 검수 피드백): 글로 넘어가지 않는다.
// 마을 외곽에 도착하면(도둑이 없으면 바로, 있으면 다 잡은 뒤) 주인공이
// A* 경로로 중앙 공터 우체국까지 걸어오고, 카운터 앞에서 직원에게
// 배달품을 건네고 다음 짐을 건네받은 뒤에야 다음 마을 미리보기가 나온다.

const V = T.Vector3;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => {
  v = clamp01(v);
  return v * v * (3 - 2 * v);
};

export class Delivery {
  active = false;
  stage = 'idle'; // approach | greet | give | receive | done
  t = 0;
  path = null;
  pathIndex = 0;
  constructor(scene, journey, combat, sfx) {
    this.scene = scene;
    this.journey = journey;
    this.combat = combat;
    this.sfx = sfx;
    this.nextProp = null;
    this.givenProp = null;
  }
  start() {
    const j = this.journey;
    const post = this.combat.postOffice(j.leg.to.id);
    this.post = post;
    this.clerk = this.combat.clerk(j.leg.to.id);
    this.active = true;
    this.stage = 'approach';
    this.t = 0;
    this.nextCargo = j.prepareNextCargo();
    if (!post) {
      // 우체국이 없는 마을(출발지 등)은 바로 완료 (근사)
      this.finish();
      return;
    }
    const f = j.f;
    const blocked = (x, z) => {
      if (wallAt(x, z, floorAt(x, z))) return true;
      const c = post.collider;
      return Math.hypot(x - c.x, z - c.z) < c.r;
    };
    this.path = findPath({ x: f.p.x, z: f.p.z }, { x: post.playerSpot.x, z: post.playerSpot.z }, blocked);
    if (!this.path) {
      // 경로를 못 찾으면 직선으로 (벽 슬라이드 근사)
      this.path = [
        { x: f.p.x, z: f.p.z },
        { x: post.playerSpot.x, z: post.playerSpot.z },
      ];
    }
    this.pathIndex = 1;
    // 직원: 카운터 앞으로, 나머지 주민은 공터로 모인다 (combat gather)
    if (this.clerk) {
      this.clerk.state = 'gather';
      this.clerk.stageTarget = post.counter.clone();
      this.clerk.stageFace = post.playerSpot;
      this.clerk.poseOverride = null;
    }
    for (const entry of this.combat.villages.values())
      for (const v of entry.list)
        if (v !== this.clerk && v.state !== 'dead') {
          v.stageTarget = null;
          v.poseOverride = null;
        }
  }
  get cameraPose() {
    if (!this.active || !this.post) return null;
    const { center, dir } = this.post;
    const side = new V(-dir.z, 0, dir.x);
    if (this.stage === 'approach') {
      // 걸어오는 주인공을 옆에서 따라간다
      const f = this.journey.f;
      const pos = f.p.clone().addScaledVector(side, 7.5).addScaledVector(dir, -4).add(new V(0, 3.2, 0));
      pos.y = Math.max(pos.y, floorAt(pos.x, pos.z) + 2.4);
      const look = f.p.clone().addScaledVector(dir, 3).add(new V(0, 1.1, 0));
      return { pos, look };
    }
    // 공터 옆에서 카운터·주인공·직원이 한 화면에 들어오게
    const pos = center
      .clone()
      .addScaledVector(dir, -3.5)
      .addScaledVector(side, 8.5)
      .add(new V(0, 3.4, 0));
    pos.y = Math.max(pos.y, floorAt(pos.x, pos.z) + 2.6);
    const look = center.clone().addScaledVector(dir, 5.2).add(new V(0, 1.15, 0));
    return { pos, look };
  }
  update(dt) {
    if (!this.active) return;
    const j = this.journey;
    const f = j.f;
    this.t += dt;
    if (this.stage === 'approach') {
      const speed = 5.6;
      let remaining = speed * dt;
      let moved = false;
      while (remaining > 0 && this.pathIndex < this.path.length) {
        const target = this.path[this.pathIndex];
        const dx = target.x - f.p.x;
        const dz = target.z - f.p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.15) {
          this.pathIndex++;
          continue;
        }
        const step = Math.min(d, remaining);
        f.p.x += (dx / d) * step;
        f.p.z += (dz / d) * step;
        f.yaw = Math.atan2(dx, -dz);
        f.v.set((dx / d) * speed, 0, (dz / d) * speed);
        remaining -= step;
        moved = true;
      }
      f.p.y = floorAt(f.p.x, f.p.z);
      f.grounded = true;
      f.look(0, 0);
      if (!moved || this.pathIndex >= this.path.length) {
        f.v.set(0, 0, 0);
        this.stage = 'greet';
        this.t = 0;
      }
      return;
    }
    // 카운터 앞: 직원과 마주 본다
    const clerkPos = this.clerk && this.clerk.state !== 'dead' ? this.clerk.pos : this.post.counter;
    const faceYaw = Math.atan2(clerkPos.x - f.p.x, -(clerkPos.z - f.p.z));
    const turn = Math.atan2(Math.sin(faceYaw - f.yaw), Math.cos(faceYaw - f.yaw));
    f.yaw += turn * Math.min(1, dt * 6);
    f.pitch = -0.3;
    f.look(0, 0);
    f.v.set(0, 0, 0);
    if (this.clerk && this.clerk.state !== 'dead') {
      this.clerk.yaw = Math.atan2(f.p.x - this.clerk.pos.x, f.p.z - this.clerk.pos.z);
      this.clerk.poseOverride = this.stage === 'greet' ? 'wave' : 'reach';
    }
    const clerkHand = () =>
      this.clerk && this.clerk.state !== 'dead'
        ? this.clerk.body.hand.clone()
        : this.post.counter.clone().add(new V(0, 1.25, 0));
    if (this.stage === 'greet') {
      if (this.t >= 0.7) {
        this.stage = 'give';
        this.t = 0;
      }
    } else if (this.stage === 'give') {
      // 배달품을 직원에게 건넨다 (든 짐이 손에서 손으로 이동)
      const k = smooth(this.t / 1.0);
      this.combat.handover = { target: clerkHand(), t: k };
      if (this.t >= 1.0) {
        this.combat.handover = null;
        this.combat.held.introHidden = true;
        // 직원이 받은 짐을 카운터에 올려둔다
        this.givenProp = buildCargoMesh(j.cargo.id);
        this.givenProp.position.copy(this.post.counter).add(new V(0, 1.35, 0));
        this.scene.add(this.givenProp);
        this.sfx.pop();
        // 다음 짐을 직원이 들고 나온다
        this.nextProp = buildCargoMesh(this.nextCargo.id);
        this.nextProp.position.copy(clerkHand());
        this.scene.add(this.nextProp);
        this.stage = 'receive';
        this.t = 0;
      }
    } else if (this.stage === 'receive') {
      // 다음 짐을 건네받는다
      const k = smooth(this.t / 1.0);
      const from = clerkHand();
      const to = f.p.clone().addScaledVector(f.forward, 0.55).add(new V(0, 1.25, 0));
      if (this.nextProp) this.nextProp.position.lerpVectors(from, to, k);
      if (this.t >= 1.0) {
        this.finish();
      }
    }
  }
  finish() {
    if (!this.active) return;
    this.active = false;
    this.stage = 'done';
    this.combat.handover = null;
    this.combat.held.introHidden = false;
    if (this.nextProp) {
      this.scene.remove(this.nextProp);
      this.nextProp = null;
    }
    if (this.givenProp) {
      this.scene.remove(this.givenProp);
      this.givenProp = null;
    }
    if (this.clerk) {
      this.clerk.stageTarget = null;
      this.clerk.poseOverride = null;
      if (this.clerk.state !== 'dead') this.clerk.state = 'wander';
    }
    for (const entry of this.combat.villages.values())
      for (const v of entry.list)
        if (v.state === 'gather') v.state = 'wander';
    // 여기서 구간이 바뀌고 다음 마을 미리보기(flyover)가 나온다
    this.journey.finishDelivery();
  }
  // 검수용 단계 고정
  setStage(stage) {
    if (!this.active) this.start();
    this.stage = stage;
    this.t = stage === 'give' || stage === 'receive' ? 0.55 : 0;
    if (stage !== 'approach') {
      const f = this.journey.f;
      f.p.copy(this.post.playerSpot);
      f.grounded = true;
      if (this.clerk) this.clerk.pos.copy(this.post.counter);
      if (stage === 'receive' && !this.nextProp) {
        this.combat.held.introHidden = true;
        this.nextProp = buildCargoMesh(this.nextCargo.id);
        this.scene.add(this.nextProp);
      }
    }
    this.update(0.016);
  }
}
