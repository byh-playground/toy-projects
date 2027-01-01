const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
async function test() {
    const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await browser.newPage({ viewport: { width: 420, height: 800 }, hasTouch: true, isMobile: true });
        const errors = [];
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
        await p.waitForFunction(() => pose.coins >= 25);
        await p.locator('footer button').nth(1).tap();
        await p.waitForFunction(() => pose.lv[1] === 2);
        await p.waitForFunction(() => pose.units.filter((u) => !u.hostile).length > 11, null, { timeout: 40000 });
        const result = await p.evaluate((initial) => {
            const allies = pose.units.filter((u) => !u.hostile);
            const marched = pose.units.some((u) =>
                initial.some(([id, z]) => id === u.id && z < -1100 && u.z - z > 100),
            );
            return { allies: allies.length, marched, kills: pose.kills, core: pose.hp };
        }, initial);
        console.log(result);
        assert(result.marched && result.kills > 0 && result.core > 0);
        await p.reload();
        await p.waitForFunction(() => typeof pose !== 'undefined' && pose);
        const [x, y] = await p.evaluate(() => {
            const v = new THREE.Vector3(X, 394, 0).project(camera);
            return [(v.x + 1) * 210, (1 - v.y) * 296];
        });
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.locator('dialog').waitFor({ state: 'visible', timeout: 45000 });
        await p.mouse.up();
        await p.locator('#again').tap();
        await p.waitForFunction(() => pose.hp === 100 && pose.kills === 0 && !defeat.open);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
test().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
