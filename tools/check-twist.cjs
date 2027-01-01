const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
async function test() {
    const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await browser.newPage({ viewport: { width: 420, height: 800 }, hasTouch: true, isMobile: true });
        const errors = [];
        // Fix only the seed and clock in this replay. Use production combat, input and rendering.
        await p.route('**/host.js', async (route) => {
            const source = require('node:fs').readFileSync(path.resolve(__dirname, '../twist-paint/host.js'), 'utf8');
            await route.fulfill({
                contentType: 'text/javascript',
                body: source
                    .replace(/new ToySimulation\(crypto.*\)/, 'new ToySimulation(42)')
                    .replace(
                        'debt+=Math.min((now-last)*.001,.12)',
                        'debt = Math.min(60,Math.max(0,(globalThis.replaySeconds||0)*tickRate-tick))*stepSeconds + 1e-9',
                    ),
            });
        });
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
        await p.locator('a[href*="twist-paint"]').tap();
        await p.waitForURL('**/twist-paint/index.html');
        await p.waitForFunction(() => typeof pose !== 'undefined' && pose);
        const initial = await p.evaluate(() => pose.units.filter((u) => u.hostile).map(({ id, z }) => [id, z]));
        assert(initial.length >= 40 && initial.some(([, z]) => z < -1200));
        const touch = await p.context().newCDPSession(p);
        async function gesture(coords) {
            for (const [i, [x, y]] of coords.entries())
                await touch.send('Input.dispatchTouchEvent', {
                    type: i ? 'touchMove' : 'touchStart',
                    touchPoints: [{ x, y }],
                });
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        }
        await p.evaluate(() => (window.replaySeconds = 1));
        await gesture([
            [325, 425],
            [301, 425],
            [270, 425],
        ]);
        assert(await p.evaluate(() => yaw > 0));
        const crank = await p.evaluate(() =>
            Array.from({ length: 24 }, (_, i) => {
                const v = new THREE.Vector3(X + 84 * Math.cos(i * 0.35), 394, 84 * Math.sin(i * 0.35)).project(camera);
                return [(v.x + 1) * 210, (1 - v.y) * 296];
            }),
        );
        await gesture(crank);
        assert.deepEqual(errors, []);
        await p.reload();
        await p.evaluate(() => (window.replaySeconds = 15));
        await p.waitForFunction(
            () => typeof pose !== 'undefined' && pose && pose.time > 14.99 && pose.coins >= pose.cost[1],
            null,
            { timeout: 60000 },
        );
        await p.locator('footer button').nth(1).tap();
        await p.evaluate(() => (window.replaySeconds = 26));
        await p.waitForFunction(() => pose.time >= 25.99 && pose.lv[1] === 2, null, { timeout: 60000 });
        const result = await p.evaluate((initial) => {
            const allies = pose.units.filter((u) => !u.hostile);
            const marched = pose.units.some((u) =>
                initial.some(([id, z]) => id === u.id && z < -1100 && u.z - z > 100),
            );
            return { allies: allies.length, marched, kills: pose.kills, core: pose.hp };
        }, initial);
        console.log(result);
        assert(result.marched && result.kills > 0 && result.core > 0 && result.allies > 11);
        await p.evaluate(() => (window.replaySeconds = 40));
        await p.waitForFunction(() => pose.cleared && defeat.open, null, { timeout: 90000 });
        const won = await p.evaluate(() => [pose.stage, pose.seed, pose.kills, pose.total, pose.coins, pose.lv]);
        assert.equal(won[2], 56);
        await p.locator('#again').tap();
        await p.evaluate(() => (window.replaySeconds += 0.5));
        await p.waitForFunction(() => pose.stage === 2 && !defeat.open);
        const second = await p.evaluate(() => [pose.stage, pose.seed, pose.kills, pose.total, pose.coins, pose.lv]);
        assert.notEqual(second[1], won[1]);
        assert.deepEqual(second.slice(2), [0, 91, won[4], won[5]]);

        const [x, y] = await p.evaluate(() => {
            const v = new THREE.Vector3(X, 394, 0).project(camera);
            return [(v.x + 1) * 210, (1 - v.y) * 296];
        });
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.evaluate(() => (window.replaySeconds += 24));
        await p.locator('dialog').waitFor({ state: 'visible', timeout: 45000 });
        await p.mouse.up();
        await p.locator('#again').tap();
        await p.evaluate(() => (window.replaySeconds += 0.5));
        await p.waitForFunction(() => pose.hp === 100 && pose.kills === 0 && !defeat.open);
        assert(await p.evaluate(() => pose.stage === 2 && pose.lv[1] === 2));
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
test().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
