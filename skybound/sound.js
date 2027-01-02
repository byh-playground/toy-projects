// WebAudio 합성 사운드. 외부 파일 없이 짐마다 특징 있는 소리를 낸다.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
  }
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.42;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
  }
  tone(freq, dur, { type = 'sine', gain = 0.2, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  noise(dur, { freq = 1200, type = 'bandpass', gain = 0.2, q = 1, delay = 0, slideTo = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, (dur * this.ctx.sampleRate) | 0);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }
  // 금속 울림 (프라이팬·종): 비조화 배음
  clang(base = 620, dur = 0.7, gain = 0.22) {
    for (const [mul, g] of [[1, 1], [2.76, 0.55], [5.4, 0.3], [8.9, 0.14]])
      this.tone(base * mul * (0.98 + Math.random() * 0.04), dur * (1.1 - mul * 0.07), { gain: gain * g });
    this.noise(0.05, { freq: 3200, type: 'highpass', gain: gain * 0.5 });
  }
  bell() {
    this.clang(196, 2.2, 0.3);
    this.tone(98, 2.4, { gain: 0.16 });
  }
  coins(n = 7) {
    for (let i = 0; i < n; i++)
      this.tone(2400 + Math.random() * 2200, 0.16, { gain: 0.07, delay: i * 0.035 + Math.random() * 0.02 });
  }
  cluck(big = false) {
    const base = big ? 520 : 760;
    for (let i = 0; i < (big ? 3 : 2); i++)
      this.tone(base + Math.random() * 160, 0.09, { type: 'square', gain: 0.06, slide: -260, delay: i * 0.1 });
  }
  splat() {
    this.noise(0.16, { freq: 500, type: 'lowpass', gain: 0.3, slideTo: 140 });
    this.tone(160, 0.14, { gain: 0.14, slide: -90 });
  }
  crack() {
    this.noise(0.12, { freq: 2600, type: 'highpass', gain: 0.26 });
    for (let i = 0; i < 4; i++) this.tone(1500 + Math.random() * 1600, 0.1, { gain: 0.05, delay: 0.03 + i * 0.045 });
  }
  explode() {
    this.noise(0.55, { freq: 900, type: 'lowpass', gain: 0.55, slideTo: 90 });
    this.tone(72, 0.5, { gain: 0.4, slide: -38 });
    for (let i = 0; i < 9; i++)
      this.tone(1800 + Math.random() * 2600, 0.22, { gain: 0.05, delay: 0.08 + Math.random() * 0.3, slide: -900 });
  }
  whoosh(speed = 1) {
    this.noise(0.16 / speed, { freq: 700 * speed, gain: 0.13, q: 2.2, slideTo: 1900 * speed });
  }
  thud(gain = 0.26, freq = 110) {
    this.tone(freq, 0.16, { gain, slide: -freq * 0.45 });
    this.noise(0.09, { freq: 420, type: 'lowpass', gain: gain * 0.7 });
  }
  squeak() {
    this.tone(1250 + Math.random() * 500, 0.13, { gain: 0.09, slide: 700 });
    this.tone(900 + Math.random() * 300, 0.1, { gain: 0.06, slide: -350, delay: 0.07 });
  }
  strum() {
    // 기타 현: 감쇠하는 배음 뭉치
    for (const [i, f] of [164.8, 220, 261.6, 329.6, 392].entries()) {
      this.tone(f, 0.85, { type: 'triangle', gain: 0.11, delay: i * 0.022 });
      this.tone(f * 2, 0.4, { gain: 0.04, delay: i * 0.022 });
    }
    this.noise(0.08, { freq: 2400, type: 'highpass', gain: 0.05 });
  }
  grunt() {
    this.tone(150 + Math.random() * 60, 0.13, { type: 'sawtooth', gain: 0.09, slide: -70 });
  }
  hurt() {
    this.tone(330, 0.16, { type: 'triangle', gain: 0.16, slide: -140 });
    this.thud(0.18, 90);
  }
  cheer() {
    for (let i = 0; i < 5; i++)
      this.tone(620 + Math.random() * 420, 0.14, { type: 'triangle', gain: 0.05, slide: 180, delay: i * 0.09 });
  }
  pop() {
    this.tone(520, 0.08, { gain: 0.12, slide: 420 });
  }
  // 대공 예고 비프 (발사 직전일수록 높고 빠르게 호출된다)
  warnBeep(step = 0) {
    this.tone(880 + step * 220, 0.09, { type: 'square', gain: 0.055 });
  }
  cannon() {
    this.noise(0.5, { freq: 500, type: 'lowpass', gain: 0.6, slideTo: 70 });
    this.tone(58, 0.55, { gain: 0.5, slide: -26 });
  }
  rocket() {
    this.noise(0.9, { freq: 900, type: 'bandpass', gain: 0.34, q: 0.8, slideTo: 2600 });
    this.tone(180, 0.7, { type: 'sawtooth', gain: 0.08, slide: 420 });
  }
  blast(big = false) {
    this.noise(big ? 0.8 : 0.45, { freq: 700, type: 'lowpass', gain: big ? 0.65 : 0.45, slideTo: 60 });
    this.tone(big ? 46 : 64, big ? 0.8 : 0.5, { gain: 0.5, slide: -24 });
  }
  // 거인: 낮은 포효·발소리·먹는 소리·충돌
  roar(pain = false) {
    const base = pain ? 118 : 82;
    this.tone(base, 0.85, { type: 'sawtooth', gain: 0.3, slide: pain ? 90 : -28 });
    this.tone(base * 1.5, 0.7, { type: 'square', gain: 0.12, slide: pain ? 60 : -18, delay: 0.05 });
    this.noise(0.6, { freq: 320, type: 'lowpass', gain: 0.24, slideTo: 140 });
  }
  stomp() {
    this.tone(52, 0.28, { gain: 0.42, slide: -18 });
    this.noise(0.16, { freq: 240, type: 'lowpass', gain: 0.3 });
  }
  chomp() {
    this.noise(0.1, { freq: 600, type: 'lowpass', gain: 0.3, slideTo: 180 });
    this.tone(140, 0.12, { gain: 0.16, slide: -60, delay: 0.02 });
  }
  giantHit(strength = 1) {
    this.thud(0.3 + 0.3 * strength, 62);
    this.noise(0.3, { freq: 380, type: 'lowpass', gain: 0.34 * strength, slideTo: 110 });
  }
  // 짐별 타격음
  hit(id) {
    switch (id) {
      case 'pan': this.clang(587, 0.8, 0.24); break;
      case 'bell': this.bell(); break;
      case 'gold': this.thud(0.3, 82); this.coins(9); break;
      case 'guitar': this.strum(); this.thud(0.14, 130); break;
      case 'balloons': this.squeak(); break;
      case 'broom': this.noise(0.2, { freq: 1500, gain: 0.16, q: 0.8, slideTo: 600 }); break;
      case 'baguette': this.thud(0.2, 170); this.noise(0.07, { freq: 2000, type: 'highpass', gain: 0.07 }); break;
      case 'tuna': this.splat(); this.thud(0.24, 95); break;
      case 'bat': this.thud(0.3, 140); this.noise(0.05, { freq: 1800, gain: 0.1 }); break;
      case 'bowling': this.thud(0.36, 64); break;
      case 'watermelon': case 'pumpkin': this.splat(); this.thud(0.22, 100); break;
      case 'eggs': this.splat(); this.crack(); break;
      case 'ice': this.crack(); break;
      case 'chicken': this.cluck(true); break;
      case 'fireworks': this.explode(); break;
      default: this.thud();
    }
  }
  swing(id) {
    if (id === 'balloons') this.squeak();
    else if (id === 'gold') this.coins(4);
    else if (id === 'bell') this.tone(392, 0.5, { gain: 0.05 });
    else if (id === 'chicken') this.cluck();
    else this.whoosh(id === 'baguette' || id === 'broom' ? 1.35 : 0.9);
  }
}
