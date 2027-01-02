import { origin, nextLeg } from './route.js';
import { tick } from './flight.js';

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
export class Journey {
  visited = new Set();
  leg = nextLeg(origin, this.visited);
  hp = this.leg.budget;
  notice = null;
  failed = false;
  resets = 0;
  constructor(flight) {
    this.f = flight;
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
    this.resets++;
    this.hp = budget;
    this.message(from.name + '에서 다시 출발', 1.4, 'retry');
  }
  step() {
    const f = this.f;
    if (this.failed) {
      f.time += tick;
      if (f.time >= this.notice.until) this.retry();
      return;
    }
    if (this.notice && f.time >= this.notice.until) this.notice = null;
    f.step();
    if (f.entry) {
      this.hp = 0;
      this.failed = true;
      this.resetMotion();
      f.grounded = false;
      this.message('물에 빠졌어요 · ' + this.leg.from.name + '에서 재도전', 1.45, 'failure');
      return;
    }
    this.spend(f.walked * costs.walk);
    const hit = damage(f.landingSpeed, f.wallSpeed);
    if (hit) {
      this.spend(hit);
      this.message((f.wallSpeed > 0 ? '충돌' : '추락') + ' −' + hit, 1.5, 'damage');
    }
    if (f.charging) {
      if (this.hp < 3) {
        f.charging = false;
        f.charge = 0;
      } else f.charge = Math.min(f.charge, maxCharge(this.hp));
    }
    if (!f.grounded) return;
    // A last jump may land inside the village with no health remaining.
    if (this.leg.to.contains(f.p)) {
      const home = this.leg.to;
      this.visited.add(home.id);
      this.leg = nextLeg(home, this.visited);
      this.hp = this.leg.budget;
      this.resetMotion();
      f.faceDestination(this.leg.to);
      this.message(home.name + ' 도착' + (hit ? ' · 착지 −' + hit : '') + '　체력 회복', 2.5, 'arrival');
    } else if (this.hp === 0) {
      this.failed = true;
      this.resetMotion();
      this.message('체력 소진 · ' + this.leg.from.name + '에서 재도전', 1.45, 'failure');
    }
  }
}
