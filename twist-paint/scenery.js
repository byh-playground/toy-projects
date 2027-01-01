/* Right handed world. Positive Y is sky, the advancing column approaches along Z. */
function createScenery(scene) {
    const T = THREE,
        tau = Math.PI * 2;
    const stage = Terrain.stage;
    // Meadow, maple forest, sandstone pass, alpine ridge and the last citadel.
    const [sky, mist, road, meadow, mountain, foliage, glint, sun] = [
        [0x9adeea, 0xc6eee7, 0xeabd78, 0x99c950, 0x397d80, 0x7abe53, 0xffef97, 0xffefca],
        [0xffbc90, 0xffd094, 0xe5af78, 0xd8903d, 0x934358, 0xe6571c, 0xff8e2d, 0xffd698],
        [0x61c5dd, 0xffccae, 0xf5b272, 0xc65b3a, 0xb34332, 0x468e75, 0xffedbb, 0xffdcbb],
        [0x719cda, 0xceeaff, 0x9caec9, 0xe2f6ff, 0x405b90, 0x28597d, 0xffffff, 0xbbe4ff],
        [0x614886, 0xe2899c, 0xb3979b, 0x634777, 0x3a2448, 0xb04669, 0xffbc4d, 0xffb997],
    ][stage - 1];
    scene.background = new T.Color(sky);
    scene.fog = new T.Fog(mist, 1130, stage === 4 ? 2920 : 3300);
    for (const light of scene.children) {
        if (light.isDirectionalLight) light.color.set(sun);
        if (light.isHemisphereLight) light.color.set(stage === 5 ? 0xb8bdff : 0xfff9ed);
    }
    const random = new GameKit.deterministic.SeededPRNG(Terrain.decoration);
    const rand = () => random.nextUint32() / 4294967296;
    const pick = (a) => a[Math.floor(rand() * a.length)];
    const geometry = {
        cube: new T.BoxGeometry(1, 1, 1),
        crown: new T.DodecahedronGeometry(1, 0),
        rock: new T.IcosahedronGeometry(1, 0),
        tower: new T.CylinderGeometry(0.71, 1, 1, 12),
        post: new T.CylinderGeometry(1, 1, 1, 10),
        roof: new T.ConeGeometry(1, 1, 12),

        blob: new T.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
    };
    const solid = new T.MeshLambertMaterial({ flatShading: true });
    const shade = new T.MeshBasicMaterial({ transparent: true, opacity: 0.29, depthWrite: false });
    const twinkle = new T.MeshBasicMaterial({ fog: false });
    const tmp = new T.Object3D(),
        color = new T.Color(),
        groups = {};
    let placement = null;
    function item(type, c, x, y, z, w, h, d, rz = 0, ry = 0, rx = 0) {
        tmp.position.set(x, y, z);
        tmp.scale.set(w, h, d);
        tmp.rotation.set(rx, ry, rz);
        tmp.updateMatrix();
        if (placement) tmp.matrix.premultiply(placement);
        (groups[type] ??= []).push([tmp.matrix.clone(), c]);
    }
    function cube(...args) {
        item('cube', ...args);
    }
    function blob(x, z, r, b = r * 0.6, y = 0.54) {
        item('blob', 0x273737, x, y, z, r, 1, b);
    }
    function finish(parent) {
        for (const [type, items] of Object.entries(groups)) {
            const mesh = new T.InstancedMesh(geometry[type], type === 'blob' ? shade : solid, items.length);
            items.forEach(([matrix, c], i) => {
                mesh.setMatrixAt(i, matrix);
                mesh.setColorAt(i, color.set(c));
            });
            parent.add(mesh);
            delete groups[type];
        }
    }
    // One shared relief mesh replaces the old hill batch. The inner strip
    // follows the exact marching surface; only outer pastures undulate.
    const edge = (z, side) => Terrain.width(z) + 3 + 3 * Math.sin(z * 0.04 + side);
    function relief(x, z) {
        const d = Math.abs(x - Battlefield.center(z));
        const k = Math.min(1, Math.max(0, (d - Terrain.width(z)) / (stage === 3 ? 245 : 410)));
        return (
            Battlefield.height(z) +
            k * k * (3 - 2 * k) * (95 + 57 * Math.sin(z * 0.011 + x * 0.004) + 49 * Math.cos(x * 0.012))
        );
    }
    const verts = [],
        colors = [],
        indices = [],
        terrain = new T.BufferGeometry();
    for (let i = 0; i <= 116; i++) {
        const z = 352 - i * 22;
        for (let j = -28; j <= 28; j++) {
            const u = Math.abs(j),
                s = Math.sign(j),
                width = edge(z, s);
            const x = Battlefield.center(z) + s * (u < 11 ? (width * u) / 10 : width + 6 + (u - 11) * 67);
            verts.push(x, relief(x, z), z);
            color.set(u <= 10 ? road : meadow);
            const fleck = 0.97 + 0.06 * rand();
            color.multiplyScalar(
                u < 11 ? fleck * (u > 8 ? 0.92 : 1) : fleck * (1 + 0.2 * Math.cos(z * 0.018 + x * 0.011)),
            );
            colors.push(color.r, color.g, color.b);
            if (i && j > -28) {
                const n = verts.length / 3 - 1;
                indices.push(n - 58, n - 57, n, n - 58, n, n - 1);
            }
        }
    }
    terrain.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    terrain.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    terrain.setIndex(indices);
    terrain.computeVertexNormals();
    scene.add(new T.Mesh(terrain, new T.MeshLambertMaterial({ vertexColors: true })));
    for (let i = 0; i < 800; i++) {
        const z = rand() * 1940 - 1680,
            x = Battlefield.center(z) + (rand() * 2 - 1) * Terrain.width(z);
        const slope = Math.atan((Battlefield.height(z - 4) - Battlefield.height(z + 4)) / 8);
        item(
            'cube',
            color
                .set(road)
                .multiplyScalar(0.72 + rand() * 0.65)
                .getHex(),
            x,
            Battlefield.height(z) + 0.24,
            z,
            rand() * 11 + 1,
            0.3,
            rand() * 6 + 2,
            0,
            0,
            slope,
        );
    }
    function bouquet(x, z, y = 0, scale = 1) {
        const c = stage > 1 ? foliage : pick([0x508d47, 0x729e35, 0x84ba4b, 0xabc940, 0xcadd59]);
        for (let j = -1; j <= 1; j++)
            cube(
                c,
                x + j * 2.2 * scale,
                y + 3 * scale,
                z,
                1.8 * scale,
                (5 + rand() * 4) * scale,
                1.6 * scale,
                -j * 0.42,
                rand(),
            );
        if (stage < 3 && rand() < 0.37) {
            const k = pick([0xff8467, 0xffefb7, 0xffc635, 0xfffbea, 0xe58898]);
            cube(0x54904a, x, y + 5 * scale, z, 1.2, 10 * scale, 1.2);
            cube(k, x, y + 11 * scale, z, 6 * scale, 3 * scale, 3 * scale);
            cube(k, x, y + 11 * scale, z, 3 * scale, 6 * scale, 3 * scale);
            cube(0xffb122, x, y + 11 * scale, z + 1.6 * scale, 2 * scale, 2 * scale, 1);
        }
    }
    for (let i = 0; i < 670; i++) {
        const z = rand() * 1900 - 1680,
            s = rand() > 0.5 ? 1 : -1;
        const x = Battlefield.center(z) + s * (edge(z, s) - 5 + rand() ** 2 * 125);
        bouquet(x, z, relief(x, z), 1 + rand());
    }
    function tree(x, z, h) {
        const r = 0.35 * h,
            base = relief(x, z);
        blob(x + 9, z + 2, r * 0.95, r * 0.65, base + 2);
        if (stage === 3) {
            for (let i = 0; i < 4; i++) {
                const width = r * (1 - i * 0.12);
                item('post', i % 2 ? 0xb44329 : 0xe37649, x, base + h * (i * 0.2 + 0.04), z, width, h * 0.225, width);
                item('post', 0xffc479, x, base + h * (i * 0.2 + 0.147), z, width * 1.03, h * 0.04, width * 1.03);
            }
            return;
        }
        if (stage === 4) {
            for (let i = 0; i < 3; i++) {
                const w = r * (1 - i * 0.23);
                item('roof', foliage, x, base + h * (0.2 + i * 0.24), z, w, h * 0.55, w);
                item('roof', 0xf4ffff, x, base + h * (0.26 + i * 0.24), z, w * 0.86, h * 0.5, w * 0.86);
            }
            return;
        }
        if (stage === 5) {
            item('tower', 0x493552, x, base + h * 0.31, z, r * 0.68, h * 0.82, r * 0.68);
            item('roof', 0x96344e, x, base + h * 0.91, z, r * 0.74, h * 0.52, r * 0.74);
            cube(0xff9e42, x, base + h * 0.49, z + r * 0.59, 9, h * 0.18, 6);
            item('post', 0xe9ad57, x, base + h * 0.72, z, r * 0.64, 6, r * 0.64);
            return;
        }
        item('tower', 0x775047, x, base + h * 0.19, z, r * 0.24, h * 0.58, r * 0.24);
        for (const s of [-1, 1])
            cube(0x86563e, x + s * r * 0.26, base + h * 0.36, z, r * 0.24, h * 0.33, r * 0.24, -s * 0.7);
        const pal =
            stage === 2
                ? pick([
                      [0, 0xa53819, 0xe95417, 0xff9623],
                      [0, 0xce5b20, 0xff9212, 0xffd130],
                  ])
                : pick([
                      [0x185758, 0x2d8360, 0x60b35b, 0x90c853],
                      [0x245f56, 0x549747, 0x81bd4c, 0xcada57],
                      [0x144856, 0x2b765c, 0x4e9c55, 0x75b447],
                  ]);
        for (let j = 0; j < 7; j++) {
            const u = (j * tau) / 6,
                k = j === 6 ? 0 : 0.47 * r;
            const cx = x + k * Math.cos(u),
                cy = base + h * (j === 6 ? 0.86 : 0.62) + rand() * 6,
                cz = z + k * Math.sin(u);
            item('crown', pal[j === 6 ? 2 : 1], cx, cy, cz, r * 0.77, r * 0.82, r * 0.77, 0.2, u);
            item(
                'rock',
                pal[j === 6 ? 3 : 2],
                cx - r * 0.15,
                cy + r * 0.36,
                cz + r * 0.18,
                r * 0.57,
                r * 0.57,
                r * 0.55,
                0.2,
                u,
            );
        }
    }
    for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
            for (let z = -1900; z < 210; z += 78 + rand() * 95) {
                const x = Battlefield.center(z) + s * (Terrain.width(z) + 103 + j * 157 + rand() * 94);
                if (stage === 1 && s < 0 && z < -800 && z > -1300 && j < 2) continue;
                tree(x, z, 65 + j * 53 + rand() * 105);
            }
        }
    for (let x = -1350; x < 1510; x += 86) tree(x, -1950 - rand() * 140, 143 + rand() * 104);
    for (let i = 0; i < 138; i++) {
        const z = rand() * 1820 - 1680,
            x = Battlefield.center(z) + (rand() < 0.5 ? 1 : -1) * (Terrain.width(z) + 33 + rand() * 82),
            r = 8 + rand() * 24;
        item('crown', stage === 3 ? 0xb7523b : foliage, x, relief(x, z), z, r, r * 0.89, r);
    }
    for (let x = -1850; x < 1950; x += 287) {
        item(
            stage === 4 ? 'roof' : 'crown',
            mountain,
            x,
            0,
            -2100,
            396,
            (stage === 4 ? 905 : 355) + rand() * 198,
            279,
            rand() * 0.35,
        );
    }
    for (let i = 0; i < 10; i++) {
        const x = rand() * 2400 - 1200,
            y = 470 + rand() * 113,
            z = -1420 - rand() * 610;
        for (let j = -2; j <= 2; j++)
            item('crown', stage === 5 ? 0xd26489 : 0xfff6e2, x + j * 58, y, z, 88, 23 + rand() * 28, 48);
    }
    const sideX = (z) => Battlefield.center(z) - Terrain.width(z) - 36;
    for (let i = 0; i < 27; i++) {
        const z = -1400 + i * 39,
            x = sideX(z),
            y = relief(x, z);
        if (stage === 1 || stage === 2) {
            cube(0xb57946, x, y + 12, z, 6, 33, 6);
            cube(0xffd08a, x, y + 28, z, 7, 3, 7);
            const dx = sideX(z + 39) - x,
                dy = relief(x + dx, z + 39) - y;
            if (i < 26)
                for (let h of [10, 21])
                    cube(
                        0xd69d5b,
                        x + dx / 2,
                        y + h + dy / 2,
                        z + 19.5,
                        4,
                        5,
                        Math.hypot(dx, dy, 39) + 2,
                        0,
                        Math.atan2(dx, 39),
                        -Math.atan2(dy, 39),
                    );
        } else if (i % 3 === 0) {
            for (const px of [x, 2 * Battlefield.center(z) - x]) {
                const ground = relief(px, z);
                if (stage === 3) {
                    item('post', foliage, px, ground + 21, z, 7, 43, 7);
                    cube(foliage, px, ground + 21, z, 31, 7, 7);
                    for (const d of [-1, 1]) cube(foliage, px + 13 * d, ground + 28, z, 7, 19, 7);
                } else {
                    cube(0x573a4c, px, ground + 35, z, 4, 75, 4);
                    cube(stage === 4 ? 0xde5334 : 0xf19738, px, ground + 58, z, 22, 29, 4);
                    cube(0xffe6ae, px, ground + 58, z + 3, 8, 8, 2, 0.78);
                }
            }
        }
    }
    let blades;
    if (stage === 1) {
        const mill = new T.Group(),
            mx = 0,
            mz = 0;
        const millX = sideX(-1100) - 88;
        mill.position.set(millX, relief(millX, -1100) - 12, -1100);
        mill.scale.setScalar(1.26);
        scene.add(mill);
        // Bake the tower into the static batches. Only the rotor moves.
        mill.updateMatrix();
        placement = mill.matrix;
        blob(18, 4, 69, 49, 13);
        item('tower', 0xffe0a2, mx, 58, mz, 44, 116, 44);
        for (let j = 0; j < 3; j++) item('post', 0x764633, mx, 4 + j * 52, mz, 46 - j * 5.8, 6, 46 - j * 5.8);
        for (let j = 0; j < 6; j++) {
            const a = (tau * j) / 6;
            cube(0x945333, mx + Math.sin(a) * 38.5, 57, mz + Math.cos(a) * 38.5, 4, 111, 4, 0, a, -0.11);
            for (let k = 0; k < 2; k++) {
                const r = 44 - k * 5,
                    y = 29 + k * 51;
                const pane = (col, off, w, h, y2 = y) =>
                    cube(col, mx + Math.sin(a) * (r + off), y2, mz + Math.cos(a) * (r + off), w, h, 4, 0, a);
                pane(0x653937, 0, 16, 24);
                pane(0xffb64c, 1, 11, 19);
                pane(0x885148, 2, 2, 20);
                pane(0x885148, 2, 13, 2);
                pane(0x9e5542, 3, 21, 4, y - 11);
            }
        }
        cube(0x7a3b2a, mx, 21, mz + 44, 28, 42, 7);
        cube(0x4c3535, mx, 18, mz + 48, 20, 36, 3);
        cube(0xe89643, mx + 6, 16, mz + 51, 4, 4, 3);
        for (let i = 0; i < 5; i++) {
            const r = 55 - 10 * i;
            item('roof', i % 2 ? 0xd55534 : 0xda6837, mx, 113 + r * 0.57 + i * 10, mz, r, r * 1.15, r);
            item('post', 0x8d4730, mx, 113 + i * 10, mz, r, 3, r);
        }
        item('crown', 0xffce65, mx, 178, mz, 6, 7, 6);
        placement = null;
        finish(scene);
        blades = new T.Group();
        mill.add(blades);
        blades.position.set(mx, 114, mz + 59);
        for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2,
                s = Math.sin(a),
                c = Math.cos(a);
            function slat(col, x, y, w, h, z) {
                cube(col, x * c - y * s, y * c + x * s, z, w, h, 3, a);
            }
            slat(0x744432, 0, 39, 5, 80, 0);
            slat(0x9f5b35, 8, 53, 18, 53, 1);
            slat(0xffefbe, 9, 53, 12, 50, 3);
            for (let j = 0; j < 5; j++) slat(0xd4944b, 9, 31 + j * 11, 14, 2, 4);
        }
        item('post', 0x723b2c, 0, 0, -19, 9, 61, 9, 0, 0, Math.PI / 2);
        item('crown', 0xffbf54, 0, 0, 12, 6, 6, 4);
        finish(blades);
    } else finish(scene);
    const dust = new T.InstancedMesh(geometry.rock, twinkle, 50);
    twinkle.color.set(glint);
    scene.add(dust);
    const motes = Array.from({ length: 50 }, () => [rand() * 760 - 380, rand() * 480, -rand() * 440, rand() * tau]);
    dust.frustumCulled = false;
    return function (t) {
        if (blades) blades.rotation.z = 0.45 - t * 0.44;
        motes.forEach(([x, y, z, q], i) => {
            tmp.position.set(
                x + 17 * Math.sin(t * 0.53 + q),
                stage === 4 ? 480 - ((y + t * 40) % 480) : (y + t * 10) % 480,
                z,
            );
            tmp.scale.setScalar(1.4 + 1.1 * Math.sin(t * 2 + q));
            tmp.updateMatrix();
            dust.setMatrixAt(i, tmp.matrix);
        });
        dust.instanceMatrix.needsUpdate = true;
    };
}

// Photograph the scenery first. A lower-resolution world pass preserves
// pixel edges near the road while the far woods fall out of focus.
function landscapePass(renderer, world, camera) {
    const T = THREE,
        buffer = new T.WebGLRenderTarget(525, 740, {
            depthTexture: new T.DepthTexture(525, 740),
            magFilter: T.NearestFilter,
        });
    const screen = new T.Scene(),
        lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    screen.add(
        new T.Mesh(
            new T.PlaneGeometry(2, 2),
            new T.ShaderMaterial({
                uniforms: {
                    photo: { value: buffer.texture },
                    depthMap: { value: buffer.depthTexture },
                    near: { value: camera.near },
                    far: { value: camera.far },
                },
                vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
                fragmentShader: `
      uniform sampler2D photo,depthMap;
      uniform float near,far;
      varying vec2 p;
      void main(){
        float d=near*far/(far-texture2D(depthMap,p).x*(far-near));
        float radius=3.8*smoothstep(1720.,2660.,d)+2.*(1.-smoothstep(670.,810.,d));
        vec3 col=texture2D(photo,p).rgb;
        if(radius>.35){
          for(int i=1;i<=12;i++){
            float a=float(i)*2.4;
            vec2 off=vec2(cos(a),sin(a))*sqrt(float(i)/12.)*radius/vec2(525.,740.);
            col+=texture2D(photo,p+off).rgb;
          }
          col/=13.;
        }
        col+=vec3(.12,.093,.04)*smoothstep(.15,1.3,p.y+.4*(1.-p.x));
        col*=1.-.32*dot(p-.5,p-.5);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
            }),
        ),
    );
    return function render(scene) {
        renderer.setRenderTarget(buffer);
        renderer.render(world, camera);
        renderer.setRenderTarget(null);
        renderer.render(screen, lens);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, camera);
        renderer.autoClear = true;
    };
}
