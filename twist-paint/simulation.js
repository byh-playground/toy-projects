class ToySimulation {
    constructor(seed = 1) {
        this.seed = seed;
        this.newRun();
    }
    newRun() {
        this.stage = 1;
        this.coins = Balance.startingGold;
        this.lv = [1, 1, 1];
        this.cost = Balance.cost(this.lv);
        this.reset();
    }
    reset() {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        Terrain.configure(this.seed, this.stage);
        this.rules = Balance.stages[this.stage - 1];
        this.cleared = false;
        this.time =
            this.a =
            this.w =
            this.delay =
            this.stored =
            this.flow =
            this.swelling =
            this.high =
            this.front =
            this.tail =
            this.paint =
                0;
        this.held = this.release = this.open = false;
        this.bursts = [];
        this.deaths = [];
        this.core = { x: Battlefield.coreX, y: 0, z: 0, r: 33, hp: 100, max: 100, hit: 0, core: true };
        this.army = new Army(
            this.core,
            {
                burst: (...args) => this.bursts.push(args),
                death: (u) => this.deaths.push([u.x, u.y, u.z, u.r, u.hostile, u.boss]),
            },
            this.rules,
        );
    }
    input(cmd) {
        if (this.cleared) {
            if (cmd.next) {
                if (this.stage === Balance.stages.length) this.newRun();
                else {
                    this.stage++;
                    this.reset();
                }
            }
            return;
        }
        if (!this.core.hp) {
            if (cmd.restart) this.reset();
            return;
        }
        if (cmd.buy !== undefined) {
            const i = cmd.buy;
            if (this.lv[i] < Battlefield.maxLevels[i] && this.coins >= this.cost[i]) {
                this.coins -= this.cost[i];

                this.lv[i]++;
                this.cost = Balance.cost(this.lv);
            }
        } else if (cmd.hold === true) {
            if (this.release && !this.open) this.high = Math.min(1, Math.abs(this.a) / (4 * Math.PI));
            this.held = true;
            this.release = false;
            this.w = 0;
        } else if (cmd.hold === false) {
            this.held = false;
            this.release = true;
            this.delay = 0;
        } else if (this.held && Number.isFinite(cmd.turn)) this.wind(cmd.turn);
    }
    wind(delta) {
        const limit = 4 * Math.PI;
        this.a = Math.max(-limit, Math.min(limit, this.a + delta));
        const turn = Math.abs(this.a) / limit;
        this.stored += Math.max(0, turn - this.high);
        this.high = Math.max(turn, this.high);
    }
    step(dt) {
        if (this.core.hp <= 0 || this.cleared) return;
        this.time += dt;
        const speed = Battlefield.speed(this.lv[0]);
        if (!this.held && !this.release) {
            this.wind(dt * 3.85 * speed);
            if (this.a >= 4 * Math.PI) {
                this.release = true;
                this.delay = 0;
            }
        }
        if (this.stored >= 0.47 || (this.release && this.stored > 0)) this.open = true;
        const rate = this.open ? Math.min(this.stored / dt, speed * (0.32 + this.stored * 0.69)) : 0;
        this.stored = Math.max(0, this.stored - rate * dt);
        if (this.stored < 1e-7) {
            this.open = false;
            this.stored = 0;
        }
        this.flow += (Math.min(1, rate / 0.52) - this.flow) * (1 - Math.exp(-dt * 19));
        this.swelling += (Math.min(1, this.stored / 0.43) - this.swelling) * (1 - Math.exp(-dt * 12));
        if (this.release && !this.open) {
            this.delay += dt;
            this.w = GameKit.motion.springVelocity(-this.a, this.w, 132, 7.8, dt * 1000);
            this.a += this.w * dt;
            if (this.delay > 0.9) {
                this.a = this.w = this.high = 0;
                this.release = false;
            }
        }
        if (rate > 0) {
            this.front = Math.min(1, this.front + dt * 5.8);
            this.tail = 0;
            this.paint += rate * dt * 6;
        } else if (this.front > 0) {
            this.front = Math.min(1, this.front + dt * 5.8);
            this.tail = Math.min(1, this.tail + dt * 5.8);
        }
        if (this.front >= 1) {
            while (this.paint >= 1 - 1e-7) {
                this.paint = Math.max(0, this.paint - 1);
                for (const port of Battlefield.outlets(this.lv[1]))
                    this.army.spawn(port.x, Battlefield.radius(this.lv[2]), port.z);
            }
            if (this.tail >= 1) this.front = this.tail = 0;
        }
        const before = this.army.earned;
        this.army.step(dt);
        this.coins += this.army.earned - before;
        this.cleared = this.core.hp > 0 && this.army.kills === this.rules.total;
    }
    snapshot() {
        const { time, a, swelling, flow, front, tail, held, open, release, coins, lv, cost, army, core } = this;
        const units = army.team
            .concat(army.foes)
            .map(({ id, x, y, z, r, hostile, boss, hp, max, hit, wind, recoil, ux, uz, age }) => ({
                id,
                x,
                y,
                z,
                r,
                hostile,
                boss,
                hp,
                max,
                hit,
                wind,
                recoil,
                ux,
                uz,
                age,
            }));
        return {
            time,
            a,
            swelling,
            flow,
            front,
            tail,
            held,
            open,
            release,
            coins,
            lv: lv.slice(),
            cost: cost.slice(),
            kills: army.kills,
            stage: this.stage,
            total: this.rules.total,
            seed: this.seed,
            cleared: this.cleared,
            hp: core.hp,
            hit: core.hit,
            units,
            bursts: this.bursts.splice(0),
            deaths: this.deaths.splice(0),
        };
    }
}
