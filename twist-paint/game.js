const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(48, 420 / 592, 1, 4000);
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#world'), antialias: true });
renderer.setSize(840, 1184, false);
const sun = new THREE.DirectionalLight(0xffefca, 2.1);
sun.position.set(-300, 600, 300);
const sky = new THREE.HemisphereLight(0xfff9ed, 0x9fafa9, 1.75);
scene.add(sky, sun);
const world = new THREE.Scene();
world.add(sun.clone(), sky.clone());
let scenery;
const renderWorld = landscapePass(renderer, world, camera);
const X = Battlefield.coreX,
    machine = createMachine(scene, X);
let yaw = 0,
    orbit = null,
    host,
    pose,
    held = false,
    last = null;
function view() {
    camera.position.set(1180 * Math.sin(yaw), 610, 1180 * Math.cos(yaw) - 395);
    camera.lookAt(0, 80, -395);
    camera.updateMatrixWorld();
}
view();
const core = buildCore(scene, X),
    defeat = document.querySelector('dialog');
const c = document.querySelector('#hud'),
    g = c.getContext('2d'),
    battle = new PaperArmy(scene),
    M = Math,
    ink = '#222643',
    golden = '#ffcb37',
    cyan = '#02ceff',
    white = '#fffef5';
g.scale(2, 2);
g.lineCap = g.lineJoin = 'round';
const clamp = (x, l = 0, h = 1) => M.min(h, M.max(l, x)),
    smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
function fill(f, s = 0, col = ink) {
    if (f) {
        g.fillStyle = f;
        g.fill();
    }
    if (s) {
        g.strokeStyle = col;
        g.lineWidth = s;
        g.stroke();
    }
}
function rect(x, y, w, h, r, f, s, col) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    fill(f, s, col);
}
function label(t, x, y, size, col = ink, align = 'center') {
    g.font = '900 ' + size + 'px "Malgun Gothic",sans-serif';
    g.textAlign = align;
    g.fillStyle = col;
    g.fillText(t, x, y);
}
let buttons = [];
const icons = [
    '<path d="M31 13a12 12 0 1 0 0 9M32 4v10H22" fill="none"/><circle cx="18" cy="17" r="4" fill="#ffbf24"/>',
    '<path d="M15 3h10v8h9v9H23v-4h-6v4H6v-9h9z" fill="#bfcff6"/><circle cx="11" cy="27" r="4"/><circle cx="29" cy="27" r="4"/>',
    '<path d="M20 2Q0 29 20 31Q40 29 20 2Z"/><path d="M15 21v3" stroke="white"/>',
];
function ui({ coins, lv, cost }) {
    document.querySelector('#gold').textContent = coins.toLocaleString() + ' G';
    buttons.forEach((b, i) => {
        let max = lv[i] >= Battlefield.maxLevels[i];
        b.disabled = max || coins < cost[i];
        b.querySelector('small').textContent = [
            '×' + Battlefield.speed(lv[0]).toFixed(2),
            lv[1] + '구',
            '위력 ×' + Battlefield.strength(Battlefield.radius(lv[2])).toFixed(2),
        ][i];
        b.querySelector('b').textContent = max ? 'MAX' : cost[i] + ' G';
    });
}
['회전 속도', '노즐 추가', '물감 농도'].forEach((name, i) => {
    const b = document.createElement('button');
    buttons.push(b);
    document.querySelector('footer').append(b);
    b.innerHTML =
        '<svg viewBox="0 0 40 34" fill="#02ceff" stroke="#222643" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
        icons[i] +
        '</svg>' +
        name +
        '<small></small><b></b>';
    b.disabled = true;
    b.onclick = () => host.send({ buy: i });
});
const ray = new THREE.Raycaster(),
    surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), -394);
function drag(e) {
    const b = c.getBoundingClientRect(),
        pt = new THREE.Vector3();
    ray.setFromCamera(
        { x: (2 * (e.clientX - b.left)) / b.width - 1, y: 1 - (2 * (e.clientY - b.top)) / (b.height * 0.74) },
        camera,
    );
    if (!ray.ray.intersectPlane(surface, pt)) return;
    const q = M.atan2(pt.z, pt.x - X);
    if (M.hypot(pt.z, pt.x - X) < 15) {
        last = null;
        return;
    }
    if (last !== null) host.send({ turn: GameKit.input.angleDelta(q, last) });
    last = q;
}
c.onpointerdown = (e) => {
    if (!pose || held || orbit || e.button !== 0) return;
    c.setPointerCapture(e.pointerId);
    const box = c.getBoundingClientRect();
    const knob = new THREE.Vector3(X, 394, 0).project(camera);
    const dx = ((e.clientX - box.left) * 420) / box.width - (knob.x + 1) * 210;
    const dy = ((e.clientY - box.top) * 800) / box.height - (1 - knob.y) * 296;
    if (Math.hypot(dx, dy * 1.8) > 103) {
        orbit = { x: e.clientX, yaw };
        return;
    }
    held = true;
    last = null;
    host.send({ hold: true });
    drag(e);
};
c.onpointermove = (e) => {
    if (!c.hasPointerCapture(e.pointerId)) return;
    if (orbit) {
        yaw = clamp(orbit.yaw - ((e.clientX - orbit.x) / c.clientWidth) * 0.65, -0.21, 0.21);
        view();
    } else if (held) drag(e);
};
c.onlostpointercapture = () => {
    if (orbit) {
        orbit = null;
        return;
    }
    held = false;
    host.send({ hold: false });
};
defeat.oncancel = (e) => e.preventDefault();
const names = ['풍차 초원', '단풍 고개', '붉은 협곡', '눈꽃 능선', '황혼의 성채'];
const action = document.querySelector('#again');
action.onclick = () => host.send(pose.cleared ? { next: true } : { restart: true });
function loadMap(next) {
    const materials = new Set(),
        geometries = new Set();
    for (const item of [...world.children]) {
        if (item.isLight) continue;
        item.traverse((o) => {
            if (o.geometry) geometries.add(o.geometry);
            if (o.material) materials.add(o.material);
            if (o.isInstancedMesh) o.dispose();
        });
        world.remove(item);
    }
    for (const resource of [...materials, ...geometries]) resource.dispose();
    Terrain.configure(next.seed, next.stage);
    scenery = createScenery(world);
    yaw = 0;
    view();
    held = false;
    orbit = null;
    last = null;
}
function receive(next) {
    if (!pose || pose.seed !== next.seed) loadMap(next);
    if (!pose || next.coins !== pose.coins || next.lv.some((v, i) => v !== pose.lv[i])) ui(next);
    pose = next;
    core.hp = next.hp;
    core.hit = next.hit;
    battle.receive(next);
    if (next.hp > 0 && !next.cleared && defeat.open) defeat.close();
}
function frame() {
    const { time, a, swelling, flow, front, tail, kills: lastKills, lv } = pose;
    core.draw(time);
    scenery(time);
    machine(a, swelling, flow, front, tail, time, Battlefield.outlets(lv[1]));
    battle.draw(camera, pose);
    renderWorld(scene);
    g.clearRect(0, 0, 420, 800);
    if ((!core.hp || pose.cleared) && !defeat.open) {
        const final = pose.stage === Balance.stages.length;
        const title = pose.cleared ? (final ? '원정 성공!' : names[pose.stage - 1] + ' 방어 성공') : '코어가 깨졌어요';
        defeat.querySelector('h2').textContent = title;
        const summary = pose.cleared ? '남은 코어 체력 ' + core.hp : '남은 적 ' + (pose.total - lastKills) + '마리';
        const hint = pose.cleared && final ? '새 원정은 처음부터 시작합니다.' : '골드와 강화는 유지됩니다.';
        defeat.querySelector('p').innerHTML = lastKills + '마리 처치 · ' + summary + '<br>' + hint;
        action.textContent = pose.cleared
            ? final
                ? '새 원정 시작'
                : '다음 전장 · ' + names[pose.stage]
            : '다시 도전 · ' + names[pose.stage - 1];
        defeat.showModal();
    }
    if (time < 10 || orbit) {
        rect(225, 553, 181, 28, 13, '#18363cce');
        label('↔  전장을 밀어 시점 회전', 315, 572, 13, white);
    }
    rect(12, 531, 207, 53, 12, core.hit ? '#942737' : '#183340ee', 2, white);
    label('코어  ' + core.hp + ' / 100', 24, 551, 14, white, 'left');
    rect(130, 541, 76, 10, 5, '#56636a');
    if (core.hp) rect(130, 541, 0.76 * core.hp, 10, 5, core.hp > 30 ? '#37ead6' : '#ff755e');
    label('코어 체력이 0이 되면 패배', 24, 573, 13, '#ffe39b', 'left');
    rect(13, 13, 394, 50, 16, '#203537ef', 3, white);
    label('STAGE ' + pose.stage + ' / ' + Balance.stages.length, 29, 37, 13, golden, 'left');
    label(names[pose.stage - 1], 29, 55, 15, white, 'left');
    label('남은 적 ' + (pose.total - lastKills) + ' / ' + pose.total, 387, 40, 15, white, 'right');
    rect(180, 48, 207, 5, 2, '#70817a');
    if (lastKills) rect(180, 48, (207 * lastKills) / pose.total, 5, 2, golden);
    const crank = new THREE.Vector3(X, 394, 0).project(camera);
    const x = (crank.x + 1) * 210,
        y = (1 - crank.y) * 296 - 63;
    rect(x - 53, y - 15, 106, 30, 10, '#183340dd', 1.5, white);
    label(
        held ? '직접 감는 중' : pose.open ? '쭈우욱!' : pose.release ? '다시 채우기' : '손잡이를 돌려요',
        x,
        y + 1,
        11,
        white,
    );
    if (swelling > 0.01) rect(x - 44, y + 6, 88 * swelling, 4, 2, pose.open ? '#37ead6' : golden);
}
function animate() {
    host.readFrame();
    if (pose) frame();
    requestAnimationFrame(animate);
}
async function start() {
    let source = globalThis.toySource;
    if (!source && location.protocol !== 'file:') {
        source = (
            await Promise.all(
                ['balance', 'terrain', 'field', 'physics', 'army', 'simulation'].map(async (name) => {
                    const res = await fetch(name + '.js');
                    if (!res.ok) throw Error('Unable to load ' + name);
                    return res.text();
                }),
            )
        ).join('\n');
    }
    host = await createToyHost(source, receive);
    requestAnimationFrame(animate);
}
start();
