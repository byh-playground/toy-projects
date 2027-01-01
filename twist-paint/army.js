// Simulation only. The worker owns the fixed step and publishes render snapshots.
class Army {
    static math = GameKit.deterministic.deterministicMath;
    static columns = Balance.columns;
    static formationDepth = 1200;
    static entryZ = -1550;
    static windupMs = 200;
    static recoveryMs = 150;
    static hitMs = 160;
    static refreshMs = 300;
    static separationScale = 1.07;

    constructor(core, fx, config) {
        this.config = config;
        this.core = core;
        this.fx = fx;
        this.solve = createContacts(core);
        this.uid = this.serial = this.kills = this.earned = 0;
        this.arrival = 0;
        this.team = [];
        this.foes = [];
        // One long formation. Depth offsets spread the front rank's arrival times.
        for (let rank = 0; rank < config.opening; rank++) {
            for (let file = 0; file < Army.columns; file++) {
                this.reinforce(-310 - ((rank + file / Army.columns) * Army.formationDepth) / config.opening);
            }
        }
    }

    unit(x, z, r, hostile, boss = false) {
        const power = hostile ? 0 : Battlefield.strength(r);
        const max = hostile ? (boss ? 12 : 3) : 3 * power;
        const body = r * Army.separationScale + 4.5;
        return {
            id: ++this.uid,
            x,
            z,
            r,
            y: 0,
            body,
            mass: (body / 18) ** 2,
            rx: 0,
            ry: 0,
            vx: 0,
            vz: 0,
            kx: 0,
            kz: 0,
            hostile,
            boss,
            max,
            hp: max,
            age: 0,
            target: null,
            refresh: 0,
            wind: 0,
            windLeft: 0,
            cool: 0,
            recoil: 0,
            recoveryLeft: 0,
            hit: 0,
            impactLeft: 0,
            power: hostile ? (boss ? 1.9 : 1) : power,
            ux: hostile ? -1 : 1,
            uz: 0,
        };
    }

    reinforce(z) {
        const rank = Math.floor(this.serial / Army.columns);
        const lane = ((this.serial * 3) % Army.columns) - 3;
        const offset = lane * 0.29 + (rank % 2 ? 0.045 : -0.045);
        const boss = (this.serial + 1) % Balance.bossEvery === 0;
        const a = this.unit(
            Battlefield.center(z) + offset * (Battlefield.width(z) - (boss ? 36 : 24)),
            z,
            boss ? 29 : 18,
            true,
            boss,
        );
        a.offset = offset;
        this.foes.push(a);
        this.serial++;
    }

    spawn(x, r, z = 0) {
        if (this.core.hp <= 0) return;
        this.fx.burst(x, 4, z, 0, 6, 95);
        const a = this.unit(x, z, r, false);
        const base = this.core;
        // Pick an unoccupied exit near the outlet, then try the next ring.
        const heading = Army.math.atan2(z - base.z, x - base.x);
        let best = Infinity;
        const actors = this.team.concat(this.foes);
        for (let j = 0; j < 88; j++) {
            const ring = base.r + a.body + 2 + 16 * Math.floor(j / 22);
            const q = heading + ((j % 2 ? -1 : 1) * Math.ceil((j % 22) / 2) * Math.PI) / 11;
            const px = base.x + ring * Army.math.cos(q),
                pz = base.z + ring * Army.math.sin(q);
            let overlap = 0;
            for (const b of actors) {
                const dx = px - b.x,
                    dz = pz - b.z;
                overlap += Math.max(0, (a.body + b.body + 1) ** 2 - dx * dx - dz * dz);
                if (overlap >= best) break;
            }
            if (overlap < best) {
                a.x = px;
                a.z = pz;
                best = overlap;
            }
            if (!best) break;
        }
        a.offset = (((a.id * 3) % Army.columns) - 3) * 0.28;
        a.kx = (a.x - base.x) * 1.7;
        a.kz = (a.z - base.z) * 1.7;
        this.team.push(a);
    }

    static distanceSq(a, b) {
        const dx = a.x - b.x,
            dz = a.z - b.z;
        return dx * dx + dz * dz;
    }

    acquire(a) {
        let target = a.target;
        let best = target ? Army.distanceSq(a, target) : Infinity;
        const other = a.hostile ? this.team : this.foes;
        const range = a.hostile ? 170 : 280;
        for (const b of other) {
            if (b.hp <= 0) continue;
            const d = Army.distanceSq(a, b);
            // Turn back for enemies who slipped past, even beyond normal sight.
            if (d > range ** 2 && (a.hostile || b.z < a.z - 75)) continue;
            if (d * 1.2 < best) {
                target = b;
                best = d;
            }
        }
        if (a.hostile && a.z >= -180 && (!target || Army.distanceSq(a, this.core) < best * 0.76)) target = this.core;
        a.target = target;
        a.refresh = this.clock.start(Army.refreshMs);
    }

    steer(a, dx, dz, stride) {
        const length = Army.math.hypot(dx, dz) || 1;
        a.ux = dx / length;
        a.uz = dz / length;
        const cx = a.x - this.core.x,
            cz = a.z - this.core.z;
        const n = Army.math.hypot(cx, cz) || 1;
        if (!a.target?.core && n < this.core.r + a.body + 18 && cx * a.ux + cz * a.uz < 0) {
            const side = cx * a.uz - cz * a.ux >= 0 ? 1 : -1;
            a.ux = (-side * cz) / n;
            a.uz = (side * cx) / n;
        }
        a.vx = stride * a.ux;
        a.vz = stride * a.uz;
        // A blocked fighter peels off to one side until it can approach again.
        if (a.blocked > 0.15) {
            const side = a.id % 2 ? 1 : -1;
            a.vx = stride * (0.4 * a.ux - side * a.uz);
            a.vz = stride * (0.4 * a.uz + side * a.ux);
        }
        const center = Battlefield.center(a.z);
        const edge = Battlefield.width(a.z) - a.body;
        const error = a.x - center;
        if (Math.abs(error) > edge) {
            const inward = Math.min(stride, (Math.abs(error) - edge) * 5);
            a.vx = error > 0 ? Math.min(a.vx, -inward) : Math.max(a.vx, inward);
        }
    }

    formation(a, speed) {
        const ahead = Math.max(Army.entryZ, Math.min(0, a.z + (a.hostile ? 90 : -90)));
        const x = Battlefield.center(ahead) + a.offset * (Battlefield.width(ahead) - a.body);
        const distance = Army.math.hypot(x - a.x, ahead - a.z);
        this.steer(a, x - a.x, ahead - a.z, Math.min(a.hostile ? speed : 105, 3 * distance));
        const hop = a.hostile ? 4 : 8;
        a.y = hop * Math.abs(Army.math.sin(a.age * 9 + a.id)) * Math.min(1, (Math.abs(a.vx) + Math.abs(a.vz)) / 30);
    }
    pursue(a, dt, speed) {
        a.age += dt;
        const progress = (a.x - a.prevX) * a.ux + (a.z - a.prevZ) * a.uz;
        a.blocked = (a.vx || a.vz) && progress < 10 * dt && a.blocked < 0.55 ? a.blocked + dt : 0;
        a.prevX = a.x;
        a.prevZ = a.z;
        a.vx = a.vz = 0;
        a.cool = this.clock.advance(a.cool);
        a.recoveryLeft = this.clock.advance(a.recoveryLeft);
        a.recoil = this.clock.remainingMs(a.recoveryLeft) / 1000;
        a.impactLeft = this.clock.advance(a.impactLeft);
        a.hit = this.clock.remainingMs(a.impactLeft) / 1000;
        a.refresh = this.clock.advance(a.refresh);
        if (a.target && a.target.hp <= 0) {
            a.wind = a.windLeft = 0;
            a.target = null;
            a.refresh = 0;
        }
        if (!a.hostile && a.age < 0.14) return;
        if (!a.wind && a.refresh <= 0) this.acquire(a);
        const b = a.target;
        if (!b) return this.formation(a, speed);
        const d = Math.sqrt(Army.distanceSq(a, b)) || 0.001;
        a.ux = (b.x - a.x) / d;
        a.uz = (b.z - a.z) / d;
        const reach = Army.separationScale * (a.r + b.r) + 13;
        const dy = Battlefield.height(a.z) + a.y + a.r - Battlefield.height(b.z) - b.y - b.r;
        if (d * d + dy * dy > reach * reach) {
            a.wind = a.windLeft = 0;
            if (!a.recoil) {
                this.steer(a, b.x - a.x, b.z - a.z, a.hostile ? 88 : 135);
            }
            a.y = (a.hostile ? 4 : 11) * Math.abs(Army.math.sin(a.age * 10));
            return;
        }
        a.y *= Army.math.exp(-18 * dt);
        if (a.cool > 0) return;
        if (!a.windLeft) a.windLeft = this.clock.start(Army.windupMs);
        a.windLeft = this.clock.advance(a.windLeft);
        a.wind = this.clock.remainingMs(a.windLeft) / 1000;
        if (!a.wind) this.strike(a, b);
    }

    strike(a, b) {
        a.cool = this.clock.start(a.hostile ? 540 : 480);
        a.recoveryLeft = this.clock.start(Army.recoveryMs);
        a.recoil = Army.recoveryMs / 1000;
        b.impactLeft = this.clock.start(Army.hitMs);
        b.hit = Army.hitMs / 1000;
        b.hp = Math.max(0, b.hp - (b.core ? (a.boss ? 12 : 4) : a.power));
        if (!b.core) {
            const impulse = 112 * Math.min(1.6, a.mass / b.mass);
            b.kx += a.ux * impulse;
            b.kz += a.uz * impulse;
        }
        a.kx -= a.ux * 53;
        a.kz -= a.uz * 53;
        this.fx.burst((a.x + b.x) * 0.5, 17, (a.z + b.z) * 0.5, 1, 4, 110);
    }

    removeFallen(units) {
        let count = 0;
        for (const a of units) {
            if (a.hp > 0) {
                units[count++] = a;
                continue;
            }
            a.target = null;
            if (a.hostile) {
                this.kills++;
                this.earned += a.boss ? 25 : 5;
            }
            this.fx.burst(a.x, a.r, a.z, a.hostile ? 2 : 0, 11, 165);
            this.fx.death(a);
        }
        units.length = count;
    }

    step(dt) {
        if (this.core.hp <= 0) return;
        this.clock ??= GameKit.deterministic.tickTime({ tickRate: Math.round(1 / dt) });
        const speed = this.config.speed;
        if (this.serial < this.config.total) {
            this.arrival = this.clock.every(this.arrival, this.config.spacing, () => {
                if (this.serial < this.config.total) this.reinforce(Army.entryZ);
            });
        }
        const all = this.team.concat(this.foes);
        for (const a of all) if (a.hp > 0) this.pursue(a, dt, speed);
        this.solve(all, dt);
        this.core.impactLeft = this.clock.advance(this.core.impactLeft || 0);
        this.core.hit = this.clock.remainingMs(this.core.impactLeft) / 1000;
        this.removeFallen(this.team);
        this.removeFallen(this.foes);
    }
}
