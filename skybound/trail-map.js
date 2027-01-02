import { height } from './landform.js';
import { regionAt } from './regions.js';
import { buildings, roads, channel } from './valley.js';

const TAU = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));
const valley = [];
for (let s = 0; s <= 880; s += 8) valley.push({ ...channel(s), z: -s });
const opening = { river: { points: valley }, town: { buildings, roads } };

// Extra map area lets the camera pan and zoom continuously while the next
// sheet is sampled a few rows at a time. No terrain readback or WebGL pass.
class Sheet {
  constructor(x, z, span, size) {
    this.x = x;
    this.z = z;
    this.span = span;
    this.size = size;
    this.step = span / size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.image = this.ctx.createImageData(size, size);
    this.row = 0;
    this.above = new Float32Array(size);
  }
  rowSample() {
    const { x, z, step, row, size, above } = this;
    const data = this.image.data;
    let left = 0;
    for (let i = 0; i < size; i++) {
      const h = height(x + (i - size / 2 + 0.5) * step, z + (row - size / 2 + 0.5) * step);
      const dx = i ? (h - left) / step : 0,
        dz = row ? (h - above[i]) / step : 0;
      const gradient = Math.sqrt(dx * dx + dz * dz);
      const relief = clamp((0.58 * dx + 0.55 * dz + 0.7) / Math.sqrt(1 + gradient * gradient));
      const rock = clamp(gradient * 0.84 + Math.max(0, h - 370) / 470);
      const snow = clamp((h - 730) / 270);
      const contour =
        Math.floor(h / 58) !== Math.floor(left / 58) || Math.floor(h / 58) !== Math.floor(above[i] / 58);
      const shade = 0.66 + relief * 0.44 - (contour ? 0.085 : 0);
      const k = (row * size + i) * 4;
      if (h < 0) {
        const edge = clamp(1 + h / 95);
        data[k] = 37 + 36 * edge;
        data[k + 1] = 116 + 56 * edge;
        data[k + 2] = 135 + 35 * edge;
      } else {
        data[k] = (106 + 87 * rock + 33 * snow) * shade;
        data[k + 1] = (151 + 22 * rock + 50 * snow) * shade;
        data[k + 2] = (111 + 24 * rock + 80 * snow) * shade;
      }
      data[k + 3] = 255;
      left = above[i] = h;
    }
    this.row++;
    if (this.row === size) this.ctx.putImageData(this.image, 0, 0);
  }
  draw(ctx, cx, cz, scale) {
    const width = this.span * scale;
    ctx.drawImage(
      this.canvas,
      (this.x - cx) * scale - width / 2,
      (this.z - cz) * scale - width / 2,
      width,
      width,
    );
  }
}

function ink(c, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function circle(c, x, y, r, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

export class TrailMap {
  constructor(canvas) {
    canvas.width = canvas.height = 308;
    this.ctx = canvas.getContext('2d');
    this.regions = new Set();
    const overlay = document.createElement('canvas');
    overlay.width = overlay.height = 512;
    this.inkCtx = overlay.getContext('2d');
    this.inkCtx.lineJoin = this.inkCtx.lineCap = 'round';
  }
  features(area, sign) {
    const c = this.inkCtx,
      scale = 512 / this.sheet.span;
    const points = area.river?.points;
    if (points) {
      c.strokeStyle = '#52bbc2';
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        c.beginPath();
        c.moveTo(a.x, a.z);
        c.lineTo(b.x, b.z);
        c.lineWidth = Math.max(1.5 / scale, (a.width + b.width) * 0.5);
        c.stroke();
      }
    }
    if (!area.town) return;
    for (const road of area.town.roads) {
      c.beginPath();
      for (const [x, z] of road.pts) c.lineTo(x, z * sign);
      ink(c, '#e6d5a8', Math.max(road.width, 0.84 / scale));
    }
    c.fillStyle = '#78513b';
    for (const b of area.town.buildings) {
      const w = Math.max(1.2 / scale, b.w),
        d = Math.max(1.2 / scale, b.d);
      c.save();
      c.translate(b.x, b.z);
      c.rotate(-b.yaw);
      c.fillRect(-w / 2, -d / 2, w, d);
      c.restore();
    }
  }
  drawInk(x, z, scale) {
    const c = this.inkCtx,
      s = this.sheet;
    if (this.inkSheet !== s) {
      this.inkSheet = s;
      const k = 512 / s.span;
      c.setTransform(k, 0, 0, k, 256 - s.x * k, 256 - s.z * k);
      c.clearRect(s.x - s.span / 2, s.z - s.span / 2, s.span, s.span);
      if (Math.abs(s.x) < s.span * 0.5 + 310 && Math.abs(s.z + 440) < s.span * 0.5 + 500)
        this.features(opening, -1);
      for (const area of this.regions) this.features(area, 1);
    }
    const width = s.span * scale;
    this.ctx.drawImage(c.canvas, (s.x - x) * scale - width / 2, (s.z - z) * scale - width / 2, width, width);
  }
  update(leg, p, yaw, dt) {
    if (!leg?.to) return;
    const { to, from } = leg,
      c = this.ctx;
    const length = Math.hypot(to.x - p.x, to.z - p.z);
    const span = Math.max(214, length * 1.51);
    const x = (p.x + to.x) * 0.5,
      z = (p.z + to.z) * 0.5;
    if (this.goal !== to.id || !this.sheet) {
      this.goal = to.id;
      this.span = span;
      this.regions.clear();
      this.inkSheet = null;
      this.regions.add(regionAt(to.x, to.z));
      this.regions.add(regionAt(from.x, from.z));
    }
    const here = regionAt(p.x, p.z);
    if (!this.regions.has(here)) {
      this.regions.add(here);
      this.inkSheet = null;
    }
    if (this.regions.size > 5) this.regions.delete(this.regions.values().next().value);
    this.span = Math.max(span, this.span + (span - this.span) * (1 - Math.exp(-5 * dt)));
    this.scale = 154 / this.span;
    const scale = this.scale;
    const outside = (sheet) =>
      Math.max(Math.abs(sheet.x - x), Math.abs(sheet.z - z)) + this.span * 0.5 > sheet.span * 0.5;
    if (!this.sheet || outside(this.sheet)) {
      this.sheet = new Sheet(x, z, this.span * 2.2, 24);
      while (this.sheet.row < this.sheet.size) this.sheet.rowSample();
    }
    if (this.pending && outside(this.pending)) this.pending = null;
    if (
      !this.pending &&
      (this.sheet.size === 24 ||
        this.span * 2.32 < this.sheet.span ||
        Math.max(Math.abs(this.sheet.x - x), Math.abs(this.sheet.z - z)) > 0.14 * this.sheet.span)
    ) {
      this.pending = new Sheet(x, z, this.span * 1.63, 176);
    }
    if (this.pending) {
      const end = performance.now() + 0.85;
      do {
        this.pending.rowSample();
        if (this.pending.row === this.pending.size) {
          this.sheet = this.pending;
          this.pending = null;
          break;
        }
      } while (performance.now() < end);
    }
    c.setTransform(2, 0, 0, 2, 154, 154);
    c.clearRect(-77, -77, 154, 154);
    c.save();
    c.beginPath();
    c.arc(0, 0, 76, 0, TAU);
    c.clip();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    this.sheet.draw(c, x, z, scale);
    this.drawInk(x, z, scale);
    const tx = (to.x - x) * scale,
      tz = (to.z - z) * scale;
    const ox = (from.x - x) * scale,
      oz = (from.z - z) * scale;
    const trim = Math.max(1, Math.hypot(ox, oz) / 69);
    circle(c, ox / trim, oz / trim, 3.3, '#27453c');
    ink(c, '#f9f0da', 1.4);
    c.beginPath();
    c.moveTo(-tx, -tz);
    c.lineTo(tx, tz);
    ink(c, '#24362eaa', 3.6);
    c.setLineDash([3, 3]);
    ink(c, '#ffeaad', 1.85);
    c.setLineDash([]);
    const dark = '#24342e',
      gold = '#ffc14b';
    c.save();
    c.translate(tx, tz);
    if (tx > 31) c.scale(-1, 1);
    circle(c, 0, 0, 4, gold);
    ink(c, dark, 1.4);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -15);
    ink(c, dark, 1.65);
    c.beginPath();
    c.moveTo(0, -15);
    c.lineTo(12, -11);
    c.lineTo(0, -7);
    c.closePath();
    c.fillStyle = gold;
    c.fill();
    ink(c, dark, 1.65);
    c.restore();
    c.save();
    c.translate(-tx, -tz);
    c.rotate(yaw);
    circle(c, 0, 0, 10.5, '#10372b55');
    c.beginPath();
    c.moveTo(0, -9);
    c.lineTo(6.5, 6.5);
    c.lineTo(0, 3.8);
    c.lineTo(-6.5, 6.5);
    c.closePath();
    c.fillStyle = 'white';
    c.fill();
    ink(c, dark, 1.5);
    c.restore();
    c.restore();
    c.beginPath();
    c.arc(0, 0, 75, 0, TAU);
    ink(c, '#142b2dbe', 3.6);
    ink(c, '#fffae3ca', 1.15);
    c.beginPath();
    c.moveTo(-3, -74);
    c.lineTo(0, -67);
    c.lineTo(3, -74);
    c.closePath();
    c.fillStyle = '#fff9e9';
    c.fill();
    ink(c, dark, 1);
  }
}
