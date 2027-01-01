/**
 * Run full campaign rules without WebGL. Examples in docs/stages.md.
 * Each seed is an independent new game. One decision per second.
 */
import { readFile } from 'node:fs/promises';
import { runInThisContext } from 'node:vm';
const sources = [
    'shared/gamekit',
    'twist-paint/balance',
    'twist-paint/terrain',
    'twist-paint/field',
    'twist-paint/physics',
    'twist-paint/army',
    'twist-paint/simulation',
];
const code = await Promise.all(sources.map((file) => readFile(new URL('../' + file + '.js', import.meta.url), 'utf8')));
const { ToySimulation, Balance } = runInThisContext(
    '(()=>{' + code.join('\n') + '\nreturn {ToySimulation,Balance}})()',
);
const plans = { idle: [], speed: [0], nozzle: [1], power: [2], mixed: [1, 2, 0], save: [1, 2, 0], random: [] };
const [plan = 'mixed', inputSeeds = '42', end = '5'] = process.argv.slice(2);
if (!Object.hasOwn(plans, plan) || !Number.isInteger(+end) || +end < 1 || +end > Balance.stages.length)
    throw Error('Expected idle|speed|nozzle|power|mixed|save|random, comma-separated seeds, last stage (1–5)');
for (const seed of inputSeeds.split(',').map(Number)) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw Error('Invalid seed');
    const sim = new ToySimulation(seed);
    let r = seed;
    for (let stage = 1; stage <= +end; stage++) {
        let peak = 0,
            firstGold = null,
            firstDamage = null;
        const rate = 120;
        for (let i = 0; i < rate * 180 && sim.core.hp && !sim.cleared; i++) {
            if (i % rate === 0) {
                let order = plans[plan];
                if (plan === 'random') {
                    r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
                    order = [r % 3];
                }
                if (plan === 'save' && sim.lv[1] < 2) order = [1];
                for (const buy of order) sim.input({ buy });
            }
            sim.step(1 / rate);
            peak = Math.max(peak, sim.army.team.length);
            if (sim.army.kills) firstGold ??= sim.time.toFixed(2);
            if (sim.core.hp < 100) firstDamage ??= sim.time.toFixed(2);
        }
        console.log(
            JSON.stringify({
                seed,
                plan,
                stage,
                map: sim.seed,
                result: sim.cleared ? 'win' : sim.core.hp ? 'timeout' : 'loss',
                kills: sim.army.kills,
                total: sim.rules.total,
                hp: sim.core.hp,
                seconds: +sim.time.toFixed(1),
                peak,
                firstGold,
                firstDamage,
                levels: sim.lv,
                gold: sim.coins,
            }),
        );
        if (!sim.cleared) break;
        if (stage < +end) sim.input({ next: true });
    }
}
