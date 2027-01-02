import { reserved as cleared } from './regions.js';
import { Spruce } from './spruce.js';
import * as T from 'three';

// Cells are seeded by their world coordinates, including the jitter in each cell.
function hash(x, z) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + 113;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function grove(x, z) {
  return (
    0.48 +
    0.21 * Math.sin(x * 0.028 + Math.cos(z * 0.034) * 1.8) +
    0.19 * Math.sin(z * 0.041 + 0.9 * Math.sin(x * 0.06)) +
    0.115 * Math.sin((x + z) * 0.083)
  );
}

// Bake the evergreen whorls, aspen leaf clusters and individual blades once.
// Each species fits a square of the atlas, scaled to its own world aspect ratio.
let sharedAtlas;
function canopyAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  let seed = 249;
  const rand = () => hash(++seed, 947);
  function line(x, y, u, v, w, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
  }
  function dot(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  function pine(slim) {
    const wood = '#392f24';
    const shades = ['#102622', '#173530', '#203f34', '#285236', '#36623b', '#577934', '#8b9a49', '#baba63'];
    line(256, 507, 255, 123, 12, wood);
    line(255, 431, 255, 12, 5, '#233529');
    for (let j = 0; j < 164; j++) {
      const y = 424 - j * 2.49 + rand() * 11;
      const angle = j * 2.4 + rand() * 0.4;
      const side = Math.sin(angle);
      const reach = (10 + 191 * (y / 435) ** 0.83) * (0.57 + rand() * 0.47) * (slim ? 0.81 : 1.04);
      const rise = reach * (0.13 + 0.1 * rand()) - 9;
      const x = 255 + side * reach;
      const lit = Math.sin(angle - 1.26) * 0.95 + 1.2 - y / 460 + rand();
      line(256, y, x, y + rise, 2, wood);
      for (let k = 0; k < 28; k++) {
        const t = k / 28;
        const cx = 256 + (x - 256) * t,
          cy = y + rise * t - 3 * Math.sin(t * 4);
        const length = (reach * 0.17 + 4) * (1.1 - 0.6 * t) * (0.45 + rand());
        const lx = cx + side * length * 0.68 + (rand() - 0.5) * length * 0.5;
        const ly = cy + length * (rand() - 0.33);
        const tone = Math.min(6, Math.max(0, Math.floor(lit + 1.5 * t + rand())));
        line(cx, cy, lx, ly, Math.max(1, length * 0.39), shades[tone]);
        line(
          lx,
          ly,
          lx + side * length * 0.32,
          ly - length * 0.21,
          Math.max(0.8, length * 0.16),
          shades[tone + 1],
        );
        if (k % 2 === 0)
          line(cx, cy, cx + side * length * 0.48, cy + length * 0.78, 2, shades[Math.max(0, tone - 1)]);
      }
    }
  }
  function aspen() {
    const leaves = ['#5b4c1e', '#77611d', '#8b7321', '#ac861e', '#cba42b', '#e4bd36', '#f2d364', '#fff8ac'];
    line(253, 505, 265, 70, 9, '#a59c86');
    line(250, 504, 263, 82, 3, '#ede8d8');
    for (let j = 0; j < 23; j++) {
      const x = 256 + (rand() - 0.5) * 310,
        y = 50 + rand() * 253 + Math.abs(x - 256) * 0.39;
      line(256, Math.min(429, y + 96), x, y, 4, '#564632');
      for (let k = 0; k < 12; k++) {
        const cx = x + (rand() - 0.5) * 86,
          cy = y + (rand() - 0.5) * 66;
        const tone = Math.floor(rand() * 2.2 + 1.8 + (256 - cx) / 154);
        dot(cx, cy, 29, 17, leaves[tone]);
        for (let i = 0; i < 84; i++) {
          const dx = rand() - 0.5,
            dy = rand() - 0.5;
          const index = Math.min(7, Math.max(0, Math.floor(tone + rand() * 2 - dy * 3 - dx)));
          dot(cx + dx * 76, cy + dy * 53, 2 + rand() * 6, 2 + rand() * 4, leaves[index]);
        }
      }
    }
  }
  function grass(style) {
    const greens = ['#526326', '#6a842e', '#83983f', '#95a64a', '#bdbe5c', '#dfd180', '#f3df96'];
    for (let i = 0; i < 132; i++) {
      const x = 75 + rand() * 360;
      const lean = (x - 256) * 0.36 + (rand() - 0.5) * 72;
      const h = 70 + rand() * Math.min(400, 470 - Math.abs(x - 256) * 1.5);
      const width = 3 + rand() * 8;
      const g = ctx.createLinearGradient(x, 504, x, 504 - h);
      g.addColorStop(0, '#28361e');
      g.addColorStop(0.45, greens[Math.floor(rand() * 3)]);
      g.addColorStop(1, greens[2 + Math.floor(rand() * (style === 4 ? 3 : 5))]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - width, 506);
      ctx.quadraticCurveTo(x + lean * 0.23, 506 - h * 0.72, x + lean, 506 - h);
      ctx.quadraticCurveTo(x + lean * 0.3, 506 - h * 0.72, x + width, 506);
      ctx.fill();
    }
    if (style === 6) {
      for (let i = 0; i < 12; i++) {
        const x = 80 + rand() * 350,
          y = 28 + rand() * 180;
        line(255 + (x - 255) * 0.7, 500, x, y, 5, '#86944b');
        for (let j = 0; j < 7; j++)
          dot(
            x + 15 * Math.sin(j * 0.898),
            y + 12 * Math.cos(j * 0.898),
            12,
            7,
            i % 3 ? '#fff7dd' : '#ffe36d',
          );
        dot(x, y, 8, 8, '#eda52e');
      }
    }
  }
  for (let k = 0; k < 8; k++) {
    ctx.save();
    ctx.translate((k % 4) * 512, Math.floor(k / 4) * 512);
    ctx.beginPath();
    ctx.rect(3, 3, 506, 506);
    ctx.clip();
    if (k < 2) pine(k === 0);
    if (k === 2) aspen();
    if (k === 3) pine(false);
    if (k >= 4 && k < 7) grass(k);
    if (k === 7) {
      const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 250);
      g.addColorStop(0, 'rgba(9,20,22,.7)');
      g.addColorStop(0.44, 'rgba(9,20,22,.36)');
      g.addColorStop(1, 'rgba(9,20,22,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
    }
    ctx.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

class Vegetation {
  constructor(scene, map, clock, capacity) {
    const geo = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.tiles = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
    geo.setAttribute('tile', this.tiles);
    const material = new T.MeshBasicMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.33,
      fog: false,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = clock;
      shader.fragmentShader =
        'varying vec3 canopyAir; varying float canopyHaze;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        outgoingLight=mix(outgoingLight,canopyAir,canopyHaze);
        #include <opaque_fragment>
      `,
        );
      shader.vertexShader =
        'attribute float tile; uniform float windTime; varying vec3 canopyAir; varying float canopyHaze;\n' +
        shader.vertexShader
          .replace(
            '#include <uv_vertex>',
            `
   #include <uv_vertex>
   vMapUv=(uv+vec2(mod(tile,4.),1.-floor(tile/4.)))*vec2(.25,.5);
   `,
          )
          .replace(
            '#include <project_vertex>',
            `
   vec3 root=instanceMatrix[3].xyz;
   vec3 eye=normalize(cameraPosition-root);
   float dist=length(cameraPosition-root);
   float glare=pow(max(0.,dot(-eye,normalize(vec3(-.8,.55,-.42)))),5.);
   canopyAir=mix(vec3(.29,.462,.627),vec3(1.,.83,.59),glare*.44);
   canopyHaze=1.-exp(-dist*.000090-pow(dist*.000205,2.));
   vec3 right=normalize(vec3(eye.z,0.,-eye.x)+vec3(.00001,0,0));
   if(tile>=4.){float turn=root.z*32.+root.x*13.;right=vec3(cos(turn),0.,sin(turn));}
   vec3 up=mix(vec3(0,1,0),cross(eye,right),tile>=4.?0.:smoothstep(.45,.99,eye.y));
   float sway=sin(root.x*1.7+root.z*.67+windTime*2.7)+.35*sin(root.z*2.1+windTime*4.);
   float w=instanceMatrix[0].x,h=instanceMatrix[1].y;
   vec3 pos=root+right*position.x*w+up*h*position.y;
   pos.x+=position.y*position.y*sway*h*(tile>=4.?.095:.003);
   vec4 mvPosition=viewMatrix*vec4(pos,1.);
   gl_Position=projectionMatrix*mvPosition;
   `,
          );
    };
    const mesh = new T.InstancedMesh(geo, material, capacity);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    this.mesh = mesh;
  }
  put(x, y, z, width, height, tile, tone) {
    const mesh = this.mesh;
    const i = mesh.count++;
    const a = mesh.instanceMatrix.array;
    a[16 * i] = width;
    a[16 * i + 5] = height;
    a[16 * i + 12] = x;
    a[16 * i + 13] = y;
    a[16 * i + 14] = z;
    this.tiles.setX(i, tile);
    mesh.setColorAt(i, tone);
  }
  commit() {
    this.tiles.clearUpdateRanges();
    if (this.mesh.count) this.tiles.addUpdateRange(0, this.mesh.count);
    this.tiles.needsUpdate = true;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.mesh.count * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.clearUpdateRanges();
      this.mesh.instanceColor.addUpdateRange(0, this.mesh.count * 3);
      this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// Interpolate the very triangle being rendered, including the lower-resolution
// valley across the water. Evaluating full-detail terrain there would float trees.
function sample(rings, x, z, out) {
  for (const ring of rings) {
    const pos = ring.ground.attributes.position;
    const stride = Math.sqrt(pos.count),
      n = stride - 1;
    const u = (x - ring.x) / ring.step + n / 2,
      v = (z - ring.z) / ring.step + n / 2;
    if (u < 0 || u >= n || v < 0 || v >= n) continue;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      k = j * stride + i;
    const l = pos.getY(k + stride),
      r = pos.getY(k + 1);
    if (a + b <= 1) {
      const h = pos.getY(k);
      out.y = h * (1 - a - b) + l * b + r * a;
      out.x = (r - h) / ring.step;
      out.z = (l - h) / ring.step;
    } else {
      const h = pos.getY(k + stride + 1);
      out.y = h * (a + b - 1) + l * (1 - a) + r * (1 - b);
      out.x = (h - l) / ring.step;
      out.z = (h - r) / ring.step;
    }
    return;
  }
  out.y = -1;
}

function boulders(scene) {
  const geo = new T.DodecahedronGeometry(1, 2);
  const a = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    const bulge = 1 + 0.17 * Math.sin(x * 7 + y * 2) * Math.cos(z * 8 - 1);
    a.setXYZ(i, x * bulge + 0.23 * y, Math.min(0.75, y * bulge) + 0.16 * x - 0.11 * z, z * bulge);
    const shade = 0.21 + 0.51 * (y + 1) + 0.19 * Math.cos(z * 32 + x * 18);
    colors.push(0.29 * shade, 0.273 * shade, 0.239 * shade);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ vertexColors: true }), 2500);
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 localStone;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalStone=position;');
    shader.fragmentShader =
      'varying vec3 localStone;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 q=localStone*vec3(15.,22.,18.);
      float veins=sin(q.y*2.1+sin(q.x)*.57+cos(q.z)*.54);
      float chips=fract(sin(dot(floor(q*17.), vec3(3.18,21.2,7.8)))*1921.);
      diffuseColor.rgb*=.69+.26*chips+.12*veins+.08*cos(q.x+q.z);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.195,.075),smoothstep(.65,1.02,localStone.y+veins*.09+chips*.12)*.72);
    `,
      );
  };
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
function shadowField(scene, atlas) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 3) / 4, uv.getY(i) / 2);
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({
      map: atlas,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    7500,
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function scatter(player, cell, radius, snap, draw) {
  const a = Math.round(player.x / (cell * snap)) * snap,
    b = Math.round(player.z / (cell * snap)) * snap;
  for (let i = a - radius; i < a + radius; i++)
    for (let j = b - radius; j < b + radius; j++) {
      const r = hash(i + 18, j - 34),
        s = hash(i + 910, j);
      const x = (i + 0.02 + 0.96 * r) * cell,
        z = (j + 0.02 + 0.96 * s) * cell;
      const d = (x - player.x) ** 2 + (z - player.z) ** 2;
      if (d > (cell * radius) ** 2) continue;
      if (cleared(x, z, cell > 1 ? 4 : 0.2) || (cell > 1 && z < 0 && z > -198 && Math.abs(x) < 18 - z * 0.19))
        continue;
      draw(x, z, hash(i + 2, j), hash(i, j - 951), hash(i - 83, j + 2), d);
    }
}

export function scenery(scene, rings, height, survey = false) {
  const atlas = (sharedAtlas ??= canopyAtlas()),
    clock = { value: 0 };
  const trees = new Vegetation(scene, atlas, clock, 164 * 164 + 8);
  const distant = new Vegetation(scene, atlas, clock, survey ? 3 * 172 * 172 : 3 * 304 * 304);
  const spruce = new Spruce(scene);
  let farX = Infinity,
    farZ = Infinity;
  const field = new Vegetation(scene, atlas, clock, 160 * 160);
  const stone = boulders(scene);
  const shadows = shadowField(scene, atlas);
  const ground = new T.Vector3(),
    mat = new T.Matrix4(),
    tone = new T.Color();
  const obj = new T.Object3D();
  function shadow(x, z, w, h) {
    const dx = ground.x,
      dz = ground.z;
    mat.set(w, 0, 0, x, w * dx, 1, h * dz, ground.y + 0.055, 0, 0, h, z, 0, 0, 0, 1);
    shadows.setMatrixAt(shadows.count++, mat);
  }
  function tree(x, z, r, t, chance, d) {
    if (x * x + z * z < 12 ** 2 || (z < 0 && z > -95 && Math.abs(x) < 12 - 0.06 * z)) return;
    const density = grove(x, z);
    if (chance > density + 0.12) return;
    sample(rings, x, z, ground);
    const h = ground.y,
      slope = ground.x ** 2 + ground.z ** 2;
    if (h < 3 || h > 500 + 134 * t || slope > 0.56 + 1.21 * r) return;
    const aspen = grove(x + 220, z - 220) > 0.69 && t < 0.72;
    const size = (aspen ? 8 : 10) + r * (aspen ? 9 : 16);
    const w = size * (aspen ? 0.53 + 0.29 * t : 0.29 + 0.19 * t);
    tone
      .setHex(aspen ? 0xfff4d8 : 0xd7ede8)
      .multiplyScalar(0.65 + t * 0.66 + Math.max(-0.34, ground.x * 0.22 + ground.z * 0.13));
    if (!aspen && d < 68 ** 2) spruce.put(x, h - 0.12, z, size, r * 43);
    else trees.put(x, h - 0.48, z, w, size, aspen ? 2 : r < 0.55 ? 0 : 1, tone);
    if (d < 180 ** 2) shadow(x, z, w * 1.56, w * 1.3);
  }
  function groveClump(x, z, r, t, chance, d) {
    if (d < 334 ** 2 || chance > grove(x, z) + 0.22) return;
    sample(rings, x, z, ground);
    const h = ground.y,
      slope = ground.x ** 2 + ground.z ** 2;
    if (h < 4 || h > 500 + 135 * t || slope > 2.42) return;
    // Offset each crown independently on the terrain. At a distance a single
    // row of several trees on a shared card would read as a horizontal stamp.
    const size = 13 + r * 14;
    tone.setHex(0xd6e6d0).multiplyScalar(0.81 + 1.14 * t);
    distant.put(x, h - 0.88, z, size * (0.32 + t * 0.12), size, t > 0.5 ? 1 : 3, tone);
    for (let j = 0; j < 2; j++) {
      const angle = t * 6.283 + j * 2.6;
      const X = x + Math.cos(angle) * (4 + chance * 7),
        Z = z + Math.sin(angle) * (5 + r * 6);
      sample(rings, X, Z, ground);
      if (ground.y < 4 || ground.x ** 2 + ground.z ** 2 > 2.33) continue;
      const h2 = 10 + ((r + j * 0.39 + t) % 1) * 11;
      tone.setHex(0xc1dbcc).multiplyScalar(0.73 + 0.62 * chance);
      distant.put(X, ground.y - 0.67, Z, h2 * 0.39, h2, j, tone);
    }
  }
  function boulder(x, z, r, t, chance) {
    if (x * x + z * z < 9 || chance > 0.21 || (z < 0 && z > -18 && Math.abs(x) < 4)) return;
    sample(rings, x, z, ground);
    if (ground.y < 0) return;
    const size = 0.24 + (x * x + z * z < 180 ? 1.35 : 2.5) * r * r;
    obj.position.set(x, ground.y - 0.13 * size, z);
    obj.rotation.set(0.27 * t, 12 * r, 0.53 * chance);
    obj.scale.set(size, size * (0.4 + t * 0.59), size * 0.73);
    obj.updateMatrix();
    stone.setMatrixAt(stone.count++, obj.matrix);
    shadow(x, z, size * 3.8, size * 3.2);
  }
  function grass(x, z, r, t, chance, d) {
    if (d > 15 ** 2 && r < 0.48) return;
    sample(rings, x, z, ground);
    if (ground.y < 2 || ground.y > 575 || ground.x ** 2 + ground.z ** 2 > 0.8) return;
    const lush = grove(x * 6, z * 6);
    if (chance > 0.56 + lush * 0.63) return;
    const size = 0.23 + 0.23 * t + lush * 0.18;
    const flower = chance < 0.007 + Math.max(0, lush - 0.7) * 0.053;
    tone.setHex(flower ? 0xfffdeb : 0xd9e9cd).multiplyScalar(0.8 + 0.62 * r);
    field.put(
      x,
      ground.y - 0.035,
      z,
      0.51 + 0.42 * r,
      size * (flower ? 1.53 : 1),
      flower ? 6 : t < 0.7 ? 4 : 5,
      tone,
    );
  }
  let centerX = Infinity,
    centerZ = Infinity,
    meadowX = Infinity,
    meadowZ = Infinity;
  return (p, dt = 0) => {
    clock.value += dt;
    if (Math.abs(centerX - p.x) > 32 || Math.abs(centerZ - p.z) > 32) {
      centerX = p.x;
      centerZ = p.z;
      spruce.clear();
      trees.mesh.count = 0;
      stone.count = 0;
      shadows.count = 0;
      scatter(p, 5.6, 82, 2, tree);

      // The starting meadow opens onto the pass between two young firs.
      if (p.x * p.x + p.z * p.z < 400 ** 2) {
        for (const [x, z, h] of [
          [-9.5, -6, 8.1],
          [10.7, -7, 11.8],
          [11.9, -8, 6.4],
          [-12.6, -10.9, 7.1],
        ]) {
          sample(rings, x, z, ground);
          spruce.put(x, ground.y - 0.12, z, h, x * 9);
          shadow(x, z, h * 0.68, h * 0.54);
        }
      }
      scatter(p, 6, 25, 1, boulder);
      trees.commit();
      spruce.commit();
      stone.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
    }
    if (Math.abs(p.x - farX) > 108 || Math.abs(p.z - farZ) > 108) {
      farX = p.x;
      farZ = p.z;
      distant.mesh.count = 0;
      scatter(p, survey ? 21 : 14.8, survey ? 86 : 152, 2, groveClump);
      distant.commit();
    }
    const clearance = p.y - height(p.x, p.z);
    field.mesh.visible = clearance < 65;
    if (field.mesh.visible && (Math.abs(p.x - meadowX) > 5 || Math.abs(p.z - meadowZ) > 5)) {
      field.mesh.count = 0;
      meadowX = p.x;
      meadowZ = p.z;
      scatter(p, 0.255, 80, 2, grass);
      field.commit();
    }
  };
}
