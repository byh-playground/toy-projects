function makeAtlas() {
    const ink = '#211f42',
        cream = '#fff7d8';
    const images = [];

    // Each illustration is stamped once. Per-frame updates only move world objects.
    function stamp(painter) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const c = canvas.getContext('2d');
        c.scale(4, 4);
        c.translate(32, 56);
        c.lineCap = c.lineJoin = 'round';
        function paint(color, width = 0) {
            c.fillStyle = color;
            c.fill();
            if (width) {
                c.strokeStyle = ink;
                c.lineWidth = width;
                c.stroke();
            }
        }
        function oval(x, y, w, h, color, l = 0) {
            c.beginPath();
            c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
            paint(color, l);
        }
        function path(d, col, l = 0) {
            const p = new Path2D(d);
            if (l >= 2) {
                c.save();
                c.translate(2, 3);
                c.strokeStyle = '#30263d55';
                c.lineWidth = l + 7;
                c.stroke(p);
                c.restore();
                c.strokeStyle = '#fffefa';
                c.lineWidth = l + 6;
                c.stroke(p);
                l = 1.6;
            }
            c.fillStyle = col;
            c.fill(p);
            if (l) {
                c.strokeStyle = ink;
                c.lineWidth = l;
                c.stroke(p);
            }
        }
        painter(c, path, oval);
        return images.push(canvas) - 1;
    }
    const monster = (boss, hit) =>
        stamp((c, path, oval) => {
            const e = { boss },
                k = hit ? 1 : 0;
            path(
                'M-18 -7 Q-22 -12 -17 -21 L-22 -28 L-11 -27 L-10 -37 L-2 -31 L5 -40 L9 -31 L20 -34 L17 -24 L24 -20 L19 -16 Q23 -3 13 -3 Q8 3 3 -3 L-6 -3 Q-15 3 -18 -7Z',
                k > 0.72 ? '#ff967b' : '#473675',
                3,
            );
            path('M-16 -24 L-9 -24 L-8 -31 L-1 -26 L4 -34 L7 -26 L15 -29 L13 -23 Q5 -28 -16 -20Z', '#8963d3');
            path(
                'M-17 -21 L-5 -16 Q-7 -8 -14 -12 Q-17 -14 -17 -21 M-1 -16 L12 -22 Q12 -12 4 -11 Q0 -11 -1 -16',
                cream,
                1.7,
            );
            oval(-12, -16, 1.6, 2.6, ink);
            oval(4, -16, 1.6, 2.6, ink);
            if (e.boss) path('M-13 -32 L-16 -46 L-5 -40 L0 -50 L6 -40 L16 -46 L12 -32Z', '#ffd03e', 2);
        });
    const slime = stamp((c, path, oval) => {
        path(
            'M-17 -8 Q-17 -17 -10 -23 Q-6 -26 -9 -32 Q-1 -31 3 -26 Q15 -24 17 -10 Q18 0 7 -1 L-8 -1 Q-17 0 -17 -8Z',
            '#00c9ff',
            2.8,
        );
        path('M-15 -10 Q-8 -3 15 -10 Q15 -2 6 -3 L-9 -3 Q-15 -3 -15 -10', '#1685ee');
        oval(-7, -21, 3.6, 2.6, 'white');
        oval(-11, -16, 1.5, 1.5, 'white');
        oval(1, -14, 2.2, 4, ink);
        oval(11, -14, 2.2, 4, ink);
    });
    const enemies = [monster(false, false), monster(true, false), monster(false, true), monster(true, true)];
    const coin = [5, 25].map((value) =>
        stamp((c) => {
            c.font = '900 20px sans-serif';
            c.textAlign = 'center';
            c.strokeStyle = ink;
            c.lineWidth = 5;
            c.fillStyle = '#ffe15b';
            c.strokeText('+' + value, 0, -18);
            c.fillText('+' + value, 0, -18);
        }),
    );
    const solid = (color) =>
        stamp((c) => {
            c.fillStyle = color;
            c.fillRect(-32, -56, 64, 64);
        });
    const bars = [solid(ink), solid('#ff677f'), solid('#ffcc42'), solid('#00d9ff')];
    const paints = ['#00c9ff', '#fff8bc', '#7651d4'].map((color) =>
        stamp((c, path, oval) => oval(0, -24, 30, 30, color)),
    );

    const shadow = stamp((c, path, oval) => oval(0, -24, 31, 31, '#25233d55'));
    const atlas = document.createElement('canvas');
    atlas.width = atlas.height = 1024;
    const ctx = atlas.getContext('2d');
    images.forEach((im, i) => ctx.drawImage(im, (i % 4) * 256, Math.floor(i / 4) * 256));
    const texture = new THREE.CanvasTexture(atlas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { texture, slime, enemies, coin, bars, paints, shadow };
}

// One atlas for every paper figure. Instance storage grows without limiting production.
class PaperArmy {
    constructor(scene) {
        this.scene = scene;
        this.atlas = makeAtlas();
        this.transform = new THREE.Object3D();
        this.effects = [];
        this.material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: { sheet: { value: this.atlas.texture } },
            vertexShader: `
        attribute float tile;
        varying vec2 v;
        void main(){
          vec2 origin=vec2(mod(tile,4.),3.-floor(tile/4.));
          v=(origin+.024+.952*uv)*.25;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
            fragmentShader: `
        uniform sampler2D sheet;
        varying vec2 v;
        void main(){
          gl_FragColor=texture2D(sheet,v);
          #include <colorspace_fragment>
        }`,
        });
        this.resize(512);
    }
    resize(count) {
        if (this.batch) {
            this.scene.remove(this.batch);
            this.batch.geometry.dispose();
            this.batch.dispose();
        }
        this.capacity = 2 ** Math.ceil(Math.log2(count));
        const geo = new THREE.PlaneGeometry(1, 1);
        this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1);
        geo.setAttribute('tile', this.tiles);
        this.batch = new THREE.InstancedMesh(geo, this.material, this.capacity);
        this.batch.frustumCulled = false;
        this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.batch);
    }
    add(tile, x, y, z, w, h, flat = false) {
        const o = this.transform;
        o.position.set(x, y, z);
        if (flat) o.rotation.set(-Math.PI / 2, 0, 0);
        else o.quaternion.copy(this.camera.quaternion);
        o.scale.set(w, h, 1);
        o.updateMatrix();
        this.batch.setMatrixAt(this.count, o.matrix);
        this.tiles.setX(this.count++, tile);
    }
    receive(state) {
        if (state.time < this.time) this.effects = [];
        this.time = state.time;
        for (const [x, y, z, color, n, speed] of state.bursts) {
            for (let i = 0; i < n; i++) {
                const angle = i * 2.4;
                this.effects.push({
                    start: this.time,
                    tile: this.atlas.paints[color],
                    x,
                    y,
                    z,
                    vx: Math.cos(angle) * speed * 0.6,
                    vz: Math.sin(angle) * speed * 0.6,
                    vy: speed * 0.65,
                });
            }
        }
        for (const [x, y, z, r, hostile, boss] of state.deaths) {
            this.effects.push({
                start: this.time,
                x,
                y,
                z,
                r,
                tile: hostile ? this.atlas.enemies[+boss] : this.atlas.slime,
            });
            if (hostile)
                this.effects.push({
                    start: this.time,
                    x,
                    y: y + 2 * r + 12,
                    z,
                    coin: true,
                    tile: this.atlas.coin[+boss],
                });
        }
        this.effects = this.effects.filter((f) => this.time - f.start < (f.coin ? 0.8 : f.r ? 0.23 : 0.4));
    }
    draw(camera, state) {
        const units = state.units,
            atlas = this.atlas;
        this.camera = camera;
        this.count = 0;
        const needed = units.length * 4 + this.effects.length;
        if (needed > this.capacity) this.resize(needed);
        const m = camera.matrixWorldInverse.elements;
        const depth = (u) => m[2] * u.x + m[10] * u.z + m[6] * (u.y + Battlefield.height(u.z));
        units.sort((a, b) => depth(a) - depth(b));
        for (const u of units) {
            this.add(atlas.shadow, u.x, Battlefield.height(u.z) + 0.5, u.z, u.r * 2.65, u.r * 1.4, true);
        }
        for (const u of units) {
            const base = Battlefield.height(u.z) + u.y;
            const k = u.hit / 0.16;
            const squash =
                (u.hostile ? 0 : Math.max(0, 1 - u.age / 0.14) * 0.5) +
                0.16 * k -
                0.008 * u.y +
                0.12 * Math.sin((u.wind / 0.2) * Math.PI);
            const d = (64 * u.r * 1.07) / (u.hostile ? 20 : 16);
            const lunge = (u.recoil / 0.15) * 12 - Math.sin((u.wind / 0.2) * Math.PI) * 6;
            const h = d * (1 - squash);
            this.add(
                u.hostile ? atlas.enemies[+u.boss + (k > 0.72 ? 2 : 0)] : atlas.slime,
                u.x + lunge * u.ux,
                base + h * 0.4,
                u.z + lunge * u.uz,
                d * (1 + squash),
                h,
            );
            if (u.hp < u.max || u.boss) {
                const w = u.r * 2.2,
                    y = base + u.r * (u.boss ? 3 : 2.5) + 9;
                this.add(atlas.bars[0], u.x, y, u.z, w, 6);
                const width = ((w - 3) * u.hp) / u.max;
                this.add(atlas.bars[u.hostile ? (u.boss ? 2 : 1) : 3], u.x + (width - w + 3) / 2, y, u.z, width, 3);
            }
        }
        for (const f of this.effects) {
            const t = state.time - f.start,
                y = f.y + Battlefield.height(f.z);
            if (f.coin) this.add(f.tile, f.x, y + 48 * Math.sqrt(t), f.z, 78, 78);
            else if (f.r) {
                const d = f.r * 3 * (1 - t / 0.23);
                this.add(f.tile, f.x, y + d * 0.4 + 14 * Math.sin((Math.PI * t) / 0.23), f.z, d, d);
            } else if (f.y + f.vy * t - 270 * t * t > 0)
                this.add(f.tile, f.x + f.vx * t, y + f.vy * t - 270 * t * t, f.z + f.vz * t, 6, 6);
        }
        this.batch.count = this.count;
        this.batch.instanceMatrix.needsUpdate = this.tiles.needsUpdate = true;
    }
}
