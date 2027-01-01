// ContactSolver maps the XZ floor onto its XY plane, with Y as body height.
function createContacts(core) {
    const K = GameKit.contacts,
        G = GameKit.geometry,
        fp = 100;
    const ox = 530,
        oz = 1650;
    const field = new G.ObstacleField({
        width: 1290,
        height: 1855,
        fixedPoint: fp,
        polygons: [],
        circles: [{ id: 1, x: ox + core.x, y: oz + core.z, r: core.r }],
    });
    const solver = new K.ContactSolver({
        surface: new G.SurfaceMotion(field),
        fixedPoint: fp,
        cellSize: 64,
        remainderScale: 10000,
        softPasses: 8,
        softFraction: 0.95,
        hardPasses: 5,
        pairBudget: 96,
        maxZeroTimeRepeats: 24,
    });
    solver.setRelations(2, Uint8Array.of(K.SOFT, K.SOLID, K.SOLID, K.SOFT));
    const hit = new K.ContactEvent();
    return function solve(all, dt) {
        const B = solver.begin(all.length, dt);
        for (const [i, u] of all.entries()) {
            B.key[i] = u.id;
            B.group[i] = +u.hostile;
            B.x[i] = Math.round(fp * (ox + u.x));
            B.y[i] = Math.round(fp * (oz + u.z));
            B.steerX[i] = B.x[i] + Math.round(fp * dt * u.vx);
            B.steerY[i] = B.y[i] + Math.round(fp * dt * u.vz);
            B.ivx[i] = Math.round(fp * u.kx);
            B.ivy[i] = Math.round(fp * u.kz);
            B.rx[i] = u.rx;
            B.ry[i] = u.ry;
            B.z[i] = u.y + Battlefield.height(u.z);
            B.radius[i] = u.body;
            B.mass[i] = u.mass;
            B.softCap[i] = fp * 8;
            B.flags[i] = K.ACTIVE | K.PAIRS | K.VERTICAL | K.SEPARATE | (B.ivx[i] || B.ivy[i] ? K.DYNAMIC : 0);
        }
        while (solver.next(hit)) solver.resolve(hit);
        solver.end();
        solver.separate();
        const damping = Math.exp(-10 * dt);
        for (const [i, u] of all.entries()) {
            u.x = B.x[i] / fp - ox;
            u.z = B.y[i] / fp - oz;
            u.kx = (B.ivx[i] / fp) * damping;
            u.kz = (B.ivy[i] / fp) * damping;
            u.rx = B.rx[i];
            u.ry = B.ry[i];
            if (Math.abs(u.kx) < 1) u.kx = 0;
            if (Math.abs(u.kz) < 1) u.kz = 0;
        }
    };
}
