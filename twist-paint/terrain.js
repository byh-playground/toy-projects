// A stage is reconstructed identically by the simulation and renderer.
// Distances are world units; width is the usable half-width, not the whole road.
class Terrain {
    static math = GameKit.deterministic.deterministicMath;

    static configure(seed, stage) {
        this.seed = seed >>> 0;
        this.stage = stage;
        const key = this.seed ^ Math.imul(stage, 0x9e3779b9);
        const random = new GameKit.deterministic.SeededPRNG(key >>> 0);
        const draw = () => random.nextUint32() / 4294967296;
        this.phase = draw() * 6.283185307;
        this.turn = (draw() * 0.3 + 0.8) * [0, 43, 112, 68, 82, 96][stage];
        this.run = [0, 153, 101, 137, 169, 114][stage] + 80 * draw();
        this.rise = [0, 152, 176, 144, 214, 190][stage] + 22 * draw();
        this.pass = 0.35 + 0.31 * draw();
        this.frequency = [0, 4, 6, 4.6, 5, 6.2][stage] + draw() * 0.45;
        this.decoration = Math.floor(draw() * 2147483646) + 1;
    }

    static center(z) {
        const t = Math.max(0, Math.min(1, -z / 1700));
        const bend = this.turn * this.math.sin(this.phase + this.frequency * t);
        return t * this.run + bend * t * (3 - 2 * t);
    }

    static height(z) {
        // Smooth uphill grades flatten at the core and the spawn line.
        const t = Math.max(0, Math.min(1, (-z - 225) / 1430));
        const ripple = (this.stage === 4 ? 0.25 : 0.1) * this.math.sin(t * 8 + this.phase);
        const u = t + ripple * t * (1 - t);
        return this.rise * u * u * (3 - 2 * u);
    }

    static width(z) {
        const t = Math.max(0, Math.min(1, -z / 1550));
        const waist = Math.max(0, 1 - Math.abs(t - this.pass) * 3.4);
        const road = [0, 239, 225, 220, 213, 234][this.stage];
        const taper = [0, 7, 12, 50, 18, 23][this.stage] * waist * waist * (3 - 2 * waist);
        const waves = 10 * this.math.sin(this.phase + t * 13);
        return Math.min(265, Math.max(178, road + waves - taper + 31 * Math.max(0, 1 - 4 * t)));
    }
}
