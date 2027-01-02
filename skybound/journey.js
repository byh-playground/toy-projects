import { origin, nextLeg } from './route.js';
import { tick } from './flight.js';
import { pickCargo, massAt } from './cargo.js';

export const costs = { kick: 10, rope: 5, walk: 1 / 5 };
const chargePrices = [3, 5, 9, 14, 20];
export function jumpCost(charge) {
  const q = Math.max(0, Math.min(1, charge)) * 4;
  const i = Math.min(3, Math.floor(q));
  return chargePrices[i] + (chargePrices[i + 1] - chargePrices[i]) * (q - i);
}
function maxCharge(hp) {
  if (hp >= 20) return 1;
  const i = chargePrices.findIndex((c) => c > hp);
  if (i <= 0) return 0;
  return (i - 1 + (hp - chargePrices[i - 1]) / (chargePrices[i] - chargePrices[i - 1])) / 4;
}
// Normal impact is the only component that hurts. A normal full jump
// returns to level ground at 86.6 m/s. Sliding along a slope is safe.
export function damage(landing, wall) {
  return Math.min(45, Math.round(Math.max(0, (landing - 88) * 0.55, (wall - 16) * 0.47)));
}
// 습격 확률: 배달품별 가중치(미확정 수치 근사) + 먼 마을일수록 조금 증가.
export function raidChance(cargo, distance) {
  return Math.min(0.9, cargo.raid + Math.min(0.15, distance / 4000));
}
// 습격 도둑 구성(미확정 난이도 곡선 근사): 배달 완료 수에 따라 늘고
// 덩치·투석이 섞인다.
export function raidComposition(score) {
  const count = Math.min(6, 2 + Math.floor(score / 2));
  const kinds = Array.from({ length: count }, () => 'grunt');
  if (score >= 1 && count >= 2) kinds[count - 1] = 'brute';
  if (score >= 2 && count >= 3) kinds[count - 2] = 'thrower';
  if (score >= 5 && count >= 5) kinds[1] = 'thrower';
  if (score >= 7 && count >= 6) kinds[0] = 'brute';
  return kinds;
}

// 여정 상태기계: travel(비행) → 도착 시 습격이면 combat(남은 체력으로 전투,
// 도착 즉시 리필 금지) → receiving(주민이 나와 받음) → 다음 구간에서 리필.
// 전투에서 지면 처음부터(점수 리셋). 점수는 배달 완료 수.
export class Journey {
  visited = new Set();
  leg = nextLeg(origin, this.visited);
  hp = this.leg.budget;
  notice = null;
  failed = false;
  resets = 0;
  score = 0;
  phase = 'travel';
  raid = null;
  receiving = 0;
  cargoAge = 0;
  defeatPending = false;
  onEvent = null;
  constructor(flight, options = {}) {
    this.f = flight;
    this.rng = options.rng || Math.random;
    // 초입 연출 단계에서 첫 짐을 프라이팬으로 고정할 수 있는 구조.
    this.fixedFirstCargo = options.fixedFirstCargo || null;
    this.cargo = pickCargo(this.rng, null, this.fixedFirstCargo);
    this.chickenTimer = 2.5;
    this.applyCargo();
  }
  emit(kind, data) {
    if (this.onEvent) this.onEvent(kind, data);
  }
  applyCargo() {
    this.f.cargoMass = massAt(this.cargo, this.cargoAge);
    this.f.buoyancy = this.cargo.buoyancy || 0;
  }
  assignCargo(fixedId = null) {
    this.cargo = pickCargo(this.rng, this.cargo?.id, fixedId);
    this.cargoAge = 0;
    this.chickenTimer = 2 + this.rng() * 2;
    this.applyCargo();
  }
  message(text, duration = 1.35, kind = 'cost') {
    this.notice = { text, until: this.f.time + duration, kind };
  }
  spend(amount) {
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp < 1e-7) this.hp = 0;
  }
  afford(cost) {
    if (this.failed) return false;
    if (this.hp + 1e-7 >= cost) return true;
    this.message('체력 ' + cost + ' 필요', 1, 'damage');
    return false;
  }
  beginCharge() {
    if (this.phase === 'receiving') return;
    if (this.f.grounded && this.afford(3)) this.f.charging = true;
  }
  get preview() {
    return this.f.charging ? jumpCost(this.f.charge) : 0;
  }
  jump() {
    const f = this.f;
    if (!f.charging || !f.grounded || this.failed) return false;
    if (!this.afford(3)) {
      f.charging = false;
      f.charge = 0;
      return false;
    }
    f.charge = Math.min(f.charge, maxCharge(this.hp));
    const cost = jumpCost(f.charge);
    f.jump();
    this.spend(cost);
    this.message('점프 −' + Number(cost.toFixed(1)));
    return true;
  }
  startKick() {
    if (this.phase === 'receiving') return;
    if (!this.f.grounded && !this.f.kickTime && this.afford(costs.kick)) this.f.startKick();
  }
  releaseKick() {
    if (!this.f.aim || this.f.grounded || !this.afford(costs.kick)) {
      this.f.aim = null;
      return false;
    }
    this.f.releaseKick();
    this.spend(costs.kick);
    this.message('발차기 −' + costs.kick);
    return true;
  }
  shoot(eye, dir) {
    if (this.phase === 'receiving') return;
    if (this.f.anchor || !this.afford(costs.rope)) return;
    this.f.shoot(eye, dir);
    this.spend(costs.rope);
    this.message('스윙 −' + costs.rope);
  }
  resetMotion() {
    const f = this.f;
    f.release();
    f.v.set(0, 0, 0);
    f.steering.set(0, 0, 0);
    f.keys.clear();
    f.aim = f.kick = null;
    f.charge = f.kickTime = f.impact = f.drive = 0;
    f.charging = false;
    f.grounded = true;
  }
  retry() {
    const { from, to, budget } = this.leg;
    const f = this.f;
    this.resetMotion();
    f.p.set(from.x, f.ground(from.x, from.z), from.z);
    f.faceDestination(to);
    f.entry = null;
    this.failed = false;
    this.defeatPending = false;
    this.phase = 'travel';
    this.raid = null;
    this.resets++;
    this.hp = budget;
    this.message(from.name + '에서 다시 출발', 1.4, 'retry');
    this.emit('retry');
  }
  // 전투 패배: 처음부터. 점수 리셋, 방문 기록 초기화, 출발 마을로.
  defeat() {
    if (this.failed) return;
    this.failed = true;
    this.defeatPending = true;
    this.phase = 'travel';
    this.raid = null;
    this.resetMotion();
    this.message('짐을 빼앗겼다 · 처음부터 다시', 1.9, 'failure');
    this.emit('defeat');
  }
  restartFromOrigin() {
    const f = this.f;
    this.visited.clear();
    this.score = 0;
    this.leg = nextLeg(origin, this.visited);
    this.hp = this.leg.budget;
    this.assignCargo(this.fixedFirstCargo);
    this.resetMotion();
    f.p.set(origin.x, f.ground(origin.x, origin.z), origin.z);
    f.faceDestination(this.leg.to);
    f.entry = null;
    this.failed = false;
    this.defeatPending = false;
    this.phase = 'travel';
    this.raid = null;
    this.resets++;
    this.message(origin.name + '에서 다시 출발 · 새 짐 ' + this.cargo.name, 1.8, 'retry');
    this.emit('restart');
  }
  // 적에게 맞음(강탈): 체력 감소. 넉백은 combat이 비행 속도에 적용한다.
  hurt(amount) {
    if (this.failed || this.phase === 'receiving') return this.hp;
    this.spend(amount);
    this.emit('hurt', amount);
    if (this.hp <= 0 && this.phase === 'combat') this.defeat();
    return this.hp;
  }
  startRaid() {
    this.phase = 'combat';
    this.raid = { village: this.leg.to, kinds: raidComposition(this.score) };
    this.message(this.leg.to.name + ' 습격! 도둑을 쫓아내세요', 2.4, 'damage');
    this.emit('raid', this.raid);
  }
  // 도둑을 다 쫓아냄 → 주민이 나와 배달품을 받는다.
  winRaid() {
    if (this.phase !== 'combat') return;
    this.raid = null;
    this.startReceiving(true);
  }
  startReceiving(afterRaid = false) {
    this.phase = 'receiving';
    this.receiving = 1.7;
    if (this.f.grounded) this.resetMotion();
    else {
      this.f.keys.clear();
      this.f.charging = false;
      this.f.charge = 0;
    }
    if (!afterRaid) this.message(this.leg.to.name + ' 도착', 1.6, 'arrival');
    else this.message('도둑을 쫓아냈다!', 1.6, 'arrival');
    this.emit('receiving', { afterRaid });
  }
  finishDelivery() {
    const home = this.leg.to;
    this.visited.add(home.id);
    this.score++;
    this.leg = nextLeg(home, this.visited);
    this.hp = this.leg.budget;
    this.assignCargo();
    this.phase = 'travel';
    this.resetMotion();
    this.f.faceDestination(this.leg.to);
    this.message(
      '배달 완료 ' + this.score + ' · 새 짐 ' + this.cargo.name + ' · 체력 회복',
      2.6,
      'arrival',
    );
    this.emit('delivered', { score: this.score, cargo: this.cargo });
  }
  step() {
    const f = this.f;
    if (this.failed) {
      f.time += tick;
      if (f.time >= this.notice.until) {
        if (this.defeatPending) this.restartFromOrigin();
        else this.retry();
      }
      return;
    }
    if (this.notice && f.time >= this.notice.until) this.notice = null;
    this.cargoAge += tick;
    if (this.cargo.melt) this.applyCargo();
    if (this.phase === 'receiving') {
      f.keys.clear();
      f.charging = false;
      f.charge = 0;
      this.receiving -= tick;
    }
    f.step();
    // 살아있는 닭: 비행 중 가끔 퍼덕여 위쪽 충격량을 준다.
    if (this.cargo.id === 'chicken' && !f.grounded && this.phase === 'travel') {
      this.chickenTimer -= tick;
      if (this.chickenTimer <= 0) {
        this.chickenTimer = 2.2 + this.rng() * 2.4;
        f.v.y += 6.5 + this.rng() * 2.5;
        this.emit('chickenFlap');
      }
    }
    if (f.entry) {
      this.hp = 0;
      if (this.phase === 'combat') {
        this.defeat();
        return;
      }
      this.failed = true;
      this.resetMotion();
      f.grounded = false;
      this.message('물에 빠졌어요 · ' + this.leg.from.name + '에서 재도전', 1.45, 'failure');
      return;
    }
    // 전투 중 걷기는 체력을 소모하지 않는다(남은 체력은 피격으로만 준다).
    if (this.phase === 'travel') this.spend(f.walked * costs.walk);
    let hit = damage(f.landingSpeed, f.wallSpeed);
    if (hit && this.cargo.landingMul) hit = Math.round(hit * this.cargo.landingMul);
    if (hit) {
      this.spend(hit);
      this.message(
        (f.wallSpeed > 0 ? '충돌' : '추락') + ' −' + hit + (this.cargo.landingMul ? ' (달걀 조심!)' : ''),
        1.5,
        'damage',
      );
      if (this.hp <= 0 && this.phase === 'combat') {
        this.defeat();
        return;
      }
    }
    if (f.charging) {
      if (this.hp < 3) {
        f.charging = false;
        f.charge = 0;
      } else f.charge = Math.min(f.charge, maxCharge(this.hp));
    }
    if (this.phase === 'receiving') {
      if (this.receiving <= 0) this.finishDelivery();
      return;
    }
    if (!f.grounded) return;
    if (this.phase === 'travel' && this.leg.to.contains(f.p)) {
      // 도착: 습격이면 남은 체력으로 싸우고, 아니면 주민이 나와 받는다.
      // 체력이 거의 없이 도착한 경우엔 습격을 굴리지 않는다(기존 도착 보장 유지).
      if (this.hp >= 5 && this.rng() < raidChance(this.cargo, this.leg.distance)) this.startRaid();
      else this.startReceiving();
    } else if (this.hp === 0 && this.phase === 'travel') {
      this.failed = true;
      this.resetMotion();
      this.message('체력 소진 · ' + this.leg.from.name + '에서 재도전', 1.45, 'failure');
    } else if (this.hp === 0 && this.phase === 'combat') {
      this.defeat();
    }
  }
}
