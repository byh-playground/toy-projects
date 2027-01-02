import { Vector3 } from 'three';
import { TrailMap } from './trail-map.js';
import { massAt } from './cargo.js';
const el = (id) => document.getElementById(id);
const meters = (n) => Math.round(n).toLocaleString('ko-KR') + ' m';
export class HUD {
  constructor(trip) {
    this.trip = trip;
    this.map = new TrailMap(el('map'));
    this.pos = new Vector3();
  }
  render(camera, dt, playing, combat = null) {
    const { leg, hp, visited, notice, preview, f } = this.trip;
    const { from, to, budget } = leg;
    const distance = Math.hypot(to.x - f.p.x, to.z - f.p.z);
    this.map.update(leg, f.p, f.yaw, dt);
    if (this.leg !== leg) {
      this.leg = leg;
      el('place').textContent = to.name;
      el('route').textContent = from.name + '  →  ' + to.name;
      el('goalCount').textContent = visited.size + '곳 방문';
      el('maxHP').textContent = ' / ' + budget;
      el('legInfo').textContent = meters(leg.distance) + ' · 구간 체력 ' + budget;
    }
    el('distance').textContent = meters(distance);
    const cargo = this.trip.cargo;
    const cargoKey = cargo.id + ':' + this.trip.score + ':' + this.trip.phase + ':' + (combat?.remaining ?? 0) + ':' + (combat?.threats?.bossActive ? 1 : 0);
    if (this.cargoKey !== cargoKey) {
      this.cargoKey = cargoKey;
      el('cargoName').textContent = '짐 ' + cargo.name;
      el('score').textContent = '배달 완료 ' + this.trip.score;
      el('thieves').textContent =
        this.trip.phase === 'combat'
          ? '도둑 ' + (combat?.remaining ?? 0) + '명 남음'
          : this.trip.phase === 'boss'
            ? '거인: 속도로 부딪혀라'
            : '';
      el('thieves').hidden = this.trip.phase !== 'combat' && this.trip.phase !== 'boss';
    }
    // 운반 상태 UI: 짐 이름만이 아니라 질량·특성이 체감에 주는 영향을 읽게 한다.
    // (블랙박스 방지: "아 이래서 이랬구나"가 화면에서 납득돼야 한다)
    const mass = massAt(cargo, this.trip.cargoAge || 0);
    const traits = ['질량 ×' + mass.toFixed(2).replace(/0$/, '')];
    if (mass >= 1.5) traits.push('무거움·낙하 빠름');
    else if (mass <= 0.6) traits.push('가벼움');
    if (cargo.landingMul) traits.push('착지피해 ×' + cargo.landingMul);
    if (cargo.buoyancy) traits.push('부력·계속 떠오름');
    if (cargo.melt) traits.push('녹는 중·점점 가벼워짐');
    if (cargo.blind) traits.push('퍼덕임·얼굴 가림');
    if (cargo.explode) traits.push('폭발');
    else if (cargo.aoe) traits.push('범위 충격');
    if (cargo.shake) traits.push('3콤보 흔들기');
    traits.push('평타 피해 ' + cargo.damage);
    const traitText = traits.join(' · ');
    if (this.traitText !== traitText) { this.traitText = traitText; el('cargoTraits').textContent = traitText; }
    el('hp').textContent = hp > 0 && hp < 1 ? '<1' : Math.floor(hp + 1e-7);
    el('health').classList.toggle('low', hp < Math.max(10, budget * 0.2));
    el('life').style.width = (100 * hp) / budget + '%';
    el('reserve').style.width = (100 * Math.max(0, hp - preview)) / budget + '%';
    el('cost').textContent = preview
      ? '점프 −' + Number(preview.toFixed(1))
      : !this.trip.failed && !hp && !f.grounded
        ? '관성으로 착지'
        : '';
    const threats = combat?.threats;
    el('aaWarn').hidden = !(threats && threats.warning > 0);
    const bossOn = !!(threats && threats.bossActive && this.trip.phase === 'boss');
    el('bossBar').hidden = !bossOn;
    if (bossOn) el('bossLife').style.width = threats.bossRatio * 100 + '%';
    const note = el('notice');
    note.hidden = !notice;
    if (notice) {
      note.className = notice.kind;
      note.textContent = notice.text;
    }
    el('brief').hidden = playing;
    // Project the real destination. Clamp to the field of view, leaving
    // a turn arrow when the goal is over the shoulder or directly below.
    const mark = el('waypoint');
    const v = this.pos.set(to.x, to.y + 8, to.z).applyMatrix4(camera.matrixWorldInverse);
    const back = v.z >= 0;
    if (back) {
      v.x = v.x < 0 ? -2 : 2;
      v.y = 0;
    } else v.applyMatrix4(camera.projectionMatrix);
    const w = innerWidth * 0.5,
      h = innerHeight * 0.5;
    const scale = Math.max(1, Math.abs(v.x) / 0.89, Math.abs(v.y) / 0.63);
    const x = (v.x / scale) * w;
    let y = (-v.y / scale) * h;
    // Keep the marker outside the crosshair and the player's silhouette.
    if (scale === 1 && Math.abs(x) < 38 && y > -45 && y < h * 0.78) y = -46;
    mark.style.transform = 'translate(-50%,-50%) translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    mark.style.setProperty('--turn', Math.atan2(y, x) + Math.PI / 2 + 'rad');
    mark.classList.toggle('edge', scale > 1);
    const inside = to.contains(f.p);
    mark.hidden = !playing || inside || this.trip.failed;
    el('land').hidden = !playing || !inside || f.grounded;
  }
}
