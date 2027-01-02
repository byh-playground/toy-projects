import { nextLeg } from './route.js';
import { Splash } from './splash.js';
import { Flyover } from './flyover.js';
import { Journey } from './journey.js';
import { HUD } from './hud.js';
import { focusHouses } from './houses.js';
import { createVillages } from './villages.js';
import { floorAt, wallAt, solidAtPoint, waterAt } from './regions.js';
import { Finish } from './finish.js';
import * as T from 'three';
import { Flight, tick } from './flight.js';
import { createWorld } from './world.js';
import { createBody } from './body.js';
import { createBird } from './bird.js';
import { Combat } from './combat.js';
import { Intro } from './intro.js';
import { createTouchControls } from './touch.js';
import { Delivery } from './delivery.js';
import { Sfx } from './sound.js';
import { cargoById, CARGO, preloadCargoModels, cargoModelsLoaded } from './cargo.js';
import { preloadGiantModels, giantModelsLoaded } from './threats.js';

import { loadGround } from './surface.js';
import { createSky, air } from './atmosphere.js';
async function boot() {
  const cargoModels = Promise.all([preloadCargoModels(), preloadGiantModels()]);
  const groundMaterial = await loadGround();
  const scene = new T.Scene(),
    V = T.Vector3;
  const camera = new T.PerspectiveCamera(60, 1, 0.09, 14000);
  const renderer = new T.WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  canvas.id = 'game';
  document.body.append(canvas);
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
  }
  resize();
  addEventListener('resize', resize);
  scene.fog = new T.FogExp2(0xb4cedc, 0.00023);
  const sun = new T.DirectionalLight(0xffebca, 2.35);
  sun.position.set(-0.8, 0.55, -0.42);
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xb5b5ad, 1.65));
  const sky = await createSky(scene);
  const ground = floorAt;
  const f = new Flight(solidAtPoint, GameKit.motion, wallAt, waterAt);
  const splash = new Splash(scene);
  const journey = new Journey(f, { fixedFirstCargo: 'pan', introRaid: true });
  const hud = new HUD(journey);
  const villages = createVillages(scene);
  const world = createWorld(scene, groundMaterial),
    body = createBody(scene),
    bird = createBird(scene);
  const sfx = new Sfx();
  await cargoModels;
  const combat = new Combat(scene, journey, sfx);
  const delivery = new Delivery(scene, journey, combat, sfx);
  journey.onEvent = (kind, data) => {
    combat.handleEvent(kind, data);
    if (kind === 'deliver') delivery.start();
  };
  const intro = new Intro(scene, journey, combat, ground);
  document.body.classList.add('intro');
  let birdPerched = true;
  intro.onDone = () => {
    document.body.classList.remove('intro');
    heading = f.yaw;
    facing.copy(f.forward);
  };
  const $ = (id) => document.getElementById(id);
  let frozenCamera = null;
  let flyover = null,
    showTime = 0;
  function endPreview() {
    if (!flyover) return;
    camera.position.copy(flyover.start);
    camera.quaternion.copy(flyover.rotation);
    camera.fov = flyover.fov;
    camera.updateProjectionMatrix();
    flyover = null;
    journey.notice = null;
    acc = 0;
    document.body.classList.remove('tour', 'destination');
    resetInput();
  }
  let playing = false,
    previous,
    acc = 0;
  const bursts = Array.from({ length: 6 }, () => {
    const mesh = new T.Mesh(
      new T.RingGeometry(0.94, 1, 52),
      new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false }),
    );
    scene.add(mesh);
    mesh.visible = false;
    return mesh;
  });
  function burst(dir, scale, source = f.p) {
    const mesh = bursts.shift();
    bursts.push(mesh);
    mesh.position.copy(source);
    if (!dir) mesh.position.y += 0.24;
    mesh.quaternion.setFromUnitVectors(new V(0, 0, 1), dir || new V(0, 1, 0));
    mesh.userData = { start: f.time, scale };
    mesh.visible = true;
  }
  // Streaks stay in the world while the player passes through them.
  const streaks = new T.BufferGeometry();
  const lines = new T.BufferAttribute(new Float32Array(72 * 6), 3);
  streaks.setAttribute('position', lines);
  const wind = new T.LineSegments(
    streaks,
    new T.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
  );
  wind.frustumCulled = false;
  scene.add(wind);
  function airflow(speed) {
    wind.visible = speed > 45;
    if (!wind.visible) return;
    wind.material.opacity = Math.min(0.34, (speed - 45) * 0.003);
    wind.position.copy(f.p);
    const direction = f.v.clone().normalize();
    const side = direction.clone().cross(f.right).normalize();
    const across = side.clone().cross(direction);
    for (let i = 0; i < lines.count / 2; i++) {
      const distance = 4 + ((i * 41) % 13);
      const along = 45 - ((i * 0.0371 + f.time * 1.55) % 1) * 56;
      const a = side
        .clone()
        .multiplyScalar(Math.cos(i * 7.1) * distance)
        .addScaledVector(across, Math.sin(i * 7.1) * distance)
        .addScaledVector(direction, along);
      lines.setXYZ(i * 2, a.x, a.y, a.z);
      a.addScaledVector(direction, speed * 0.024);
      lines.setXYZ(i * 2 + 1, a.x, a.y, a.z);
    }
    lines.needsUpdate = true;
  }
  const arrow = new T.ArrowHelper(new V(0, 1, 0), f.p, 2, 0xffca44, 0.4, 0.22);
  scene.add(arrow);
  function resetInput() {
    f.release();
    f.keys.clear();
    f.stick = null;
    f.aim = null;
    f.charge = 0;
    f.charging = false;
  }
  let touchMode = matchMedia('(pointer: coarse)').matches; // 터치스크린 노트북은 데스크톱 조작 유지, 첫 터치 때 전환
  if (touchMode) document.body.classList.add('touch');
  $('hint').textContent = touchMode ? '터치해서 시작' : '클릭해서 시작';
  function startPlaying() {
    if (playing) return;
    playing = true;
    sfx.ensure();
    $('hint').hidden = true;
    if (!intro.done) intro.start();
  }
  document.addEventListener('pointerlockchange', () => {
    if (touchMode) return;
    playing = document.pointerLockElement === canvas;
    resetInput();
    if (!playing) document.body.classList.remove('tour', 'destination');
    else if (!intro.done) intro.start();
    $('hint').hidden = playing;
    $('hint').textContent = '클릭해서 계속';
  });
  document.addEventListener('pointerlockerror', () => {
    $('hint').textContent = '마우스 잠금을 허용하고 다시 클릭해 주세요';
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.onmousedown = (e) => {
    if (touchMode) return;
    if (!playing) {
      canvas.requestPointerLock();
      return;
    }
    if (!intro.done) {
      intro.skip();
      return;
    }
    if (flyover) {
      if (e.button === 0) endPreview();
      return;
    }
    sfx.ensure();
    // 지상 좌클릭 = 짐 평타, 공중 좌클릭 = 기존 발차기 조준.
    if (e.button === 0) {
      if (f.grounded && !f.charging) combat.tryAttack();
      else journey.startKick();
    }
    if (e.button === 2) {
      // A flick and click can arrive between two rendered frames.
      aimCamera(f.v.length(), 0);
      journey.shoot(camera.position, camera.getWorldDirection(new V()));
    }
  };
  addEventListener('mousemove', (e) => {
    if (playing && !flyover && intro.done) f.look(e.movementX, e.movementY);
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0 && f.aim) {
      journey.releaseKick();
    }
    if (e.button === 2) f.release();
  });
  addEventListener('keydown', (e) => {
    sfx.ensure();
    if (!playing || e.repeat) return;
    if (!intro.done) {
      if (e.code === 'Space') intro.skip();
      return;
    }
    if (flyover) {
      if (e.code === 'Space') endPreview();
      return;
    }
    if (e.code === 'KeyR') {
      journey.retry();
      return;
    }
    if (journey.failed) return;
    f.keys.add(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (f.startRoll()) { combat.attack = null; sfx.whoosh(0.9); } }
    if (e.code === 'Space') journey.beginCharge();
  });
  addEventListener('keyup', (e) => {
    f.keys.delete(e.code);
    if (e.code === 'Space' && f.charging) {
      const size = 3 + f.charge * 12;
      if (journey.jump()) burst(null, size);
    }
  });
  addEventListener('blur', () => {
    resetInput();
    if (!touchMode) document.exitPointerLock();
  });
  $('skip').addEventListener('click', () => {
    if (!intro.done) intro.skip();
    else if (flyover) endPreview();
  });
  // 모바일: 좌클릭=터치, 우클릭=프레스 (touch.js)
  const touch = createTouchControls({
    stick(x, y) {
      f.stick = x || y ? { x, y } : null;
    },
    look(dx, dy) {
      if (playing && !flyover && intro.done) f.look(dx, dy);
    },
    screenTap() {
      if (!touchMode) {
        touchMode = true;
        document.body.classList.add('touch');
      }
      if (!playing) startPlaying();
      else if (flyover) endPreview();
    },
    jumpStart() {
      if (!playing || flyover || !intro.done || journey.failed) return;
      sfx.ensure();
      journey.beginCharge();
    },
    jumpEnd() {
      if (f.charging) {
        const size = 3 + f.charge * 12;
        if (journey.jump()) burst(null, size);
      }
    },
    attackStart() {
      if (!playing || flyover || !intro.done || journey.failed) return;
      sfx.ensure();
      if (f.grounded && !f.charging) combat.tryAttack();
      else journey.startKick();
    },
    attackDrag(dx, dy) {
      if (f.aim) f.look(dx * 2.4, dy * 2.4);
    },
    attackEnd() {
      if (f.aim) journey.releaseKick();
    },
    swingStart() {
      if (!playing || flyover || !intro.done || journey.failed) return;
      sfx.ensure();
      aimCamera(f.v.length(), 0);
      journey.shoot(camera.position, camera.getWorldDirection(new V()));
    },
    swingEnd() {
      f.release();
    },
    roll() {
      if (!playing || flyover || !intro.done || journey.failed) return;
      sfx.ensure();
      if (f.startRoll()) { combat.attack = null; sfx.whoosh(0.9); }
    },
    retry() {
      if (playing && intro.done && !flyover) journey.retry();
    },
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && touchMode && playing) {
      playing = false;
      resetInput();
      f.stick = null;
      $('hint').hidden = false;
      $('hint').textContent = '터치해서 계속';
    }
  });
  // Keep an idle figure facing the last direction of travel as the camera orbits.
  const facing = new V(0, 0, -1);
  let heading = 0;
  let avoidance = 0;
  function pose(dt = tick) {
    if (!f.grounded || f.charging || f.v.lengthSq() > 1 || f.anchor) {
      const direction = f.grounded && !f.charging && !f.anchor ? f.v : f.forward;
      const turn = Math.atan2(direction.x, -direction.z) - heading;
      heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.12;
      facing.set(Math.sin(heading), 0, -Math.cos(heading));
    }
    body.step({ ...f, forward: facing, dt, failed: journey.failed, attack: combat.bodyAttack, carrySling: combat.held.sling, roll: f.roll });
  }
  function aimCamera(speed, dt) {
    const distance = 6.3 + Math.min(2.4, speed * 0.019) + (combat.threats?.cameraPull || 0);
    const lift = f.right.clone().cross(f.view);
    const focus = f.p.clone();
    focus.y += 1.15;
    if (journey.failed && !f.entry) focus.add(body.pelvis.point);
    const clearance = f.p.y - ground(f.p.x, f.p.z);
    const steep = T.MathUtils.smoothstep(f.pitch, 0.22, 1.1) * (1 - T.MathUtils.smoothstep(clearance, 0, 8));
    focus.addScaledVector(lift, 1.05 - 0.91 * steep).addScaledVector(f.right, 0.36 * steep);
    // Orbit up over an obstructing slope without zooming into the player's head.
    const gaze = f.view.clone();
    const clearAt = (angle) => {
      gaze.copy(f.forward).multiplyScalar(Math.cos(angle));
      gaze.y = Math.sin(angle);
      camera.position.copy(focus).addScaledVector(gaze, -distance);
      // Check against the torso, not the higher aim point. A ridge can clear
      // the reticle while its grass still hides the entire crouched figure.
      const ray = f.p.clone();
      ray.y += 0.84;
      for (let i = 1; i <= 8; i++) {
        const point = ray.clone().lerp(camera.position, i / 8);
        if (point.y < ground(point.x, point.z) + 0.56 + i * 0.075) return false;
      }
      return true;
    };
    let pitch = f.pitch;
    if (!clearAt(pitch)) {
      let low = -1.52,
        high = pitch;
      for (let i = 0; i < 9; i++) {
        const mid = (low + high) / 2;
        if (clearAt(mid)) low = mid;
        else high = mid;
      }
      pitch = low;
    }
    // Ease back to mouse control after a cliff or take-off.
    avoidance = Math.max(f.pitch - pitch, avoidance * Math.exp(-dt * 6));
    const resolved = Math.max(-1.52, f.pitch - avoidance);
    // Move the boom clear of projecting eaves in the overhead view.
    if (!clearAt(resolved) && resolved < -1.47) {
      camera.position.addScaledVector(f.forward, 1.85);
      focus.addScaledVector(f.forward, 1.55);
    }
    camera.lookAt(focus);
  }
  const finish = new Finish(renderer, scene, camera, air);
  let resets = 0,
    planned = null,
    forecastFor = null;
  function frame(now) {
    const elapsed = Math.min(0.1, (now - (previous ?? now - 17)) * 0.001);
    previous = now;
    const dt = elapsed * (f.aim ? 0.34 : 1);
    if (playing) showTime += elapsed;
    let arrived = false;
    if (playing && !flyover && intro.done) combat.preStep(dt);
    if (playing && intro.done && delivery.active) {
      const legBefore = journey.leg;
      delivery.update(elapsed);
      if (legBefore !== journey.leg) arrived = true; // 배달 완료 → 다음 마을 미리보기
    }
    if (!intro.done) {
      intro.update(playing ? elapsed : 0, camera);
      pose(playing ? Math.min(elapsed, 1 / 30) : tick);
      acc = 0;
    } else if (playing && !flyover) acc += dt;
    else if (!body.ready) pose();
    while (acc >= tick) {
      const landed = f.grounded;
      const leg = journey.leg;
      journey.step();
      arrived = arrived || leg !== journey.leg;
      if (resets !== journey.resets) {
        resets = journey.resets;
        body.ready = false;
        heading = f.yaw;
        facing.copy(f.forward);
        avoidance = 0;
        for (const mesh of bursts) mesh.visible = false;
      }
      if (!landed && f.grounded && f.impact > 0.3) burst(null, 12 * f.impact);
      pose();
      if (f.kick && f.kickTime <= 0.145 && f.kickTime + tick > 0.145) burst(f.kick, 4, body.kickFoot);
      acc -= tick;
      if (arrived) {
        acc = 0;
        break;
      }
    }
    combat.resolveColliders(f);
    const speed = f.v.length();
    if (!flyover && intro.done) {
      const departure = arrived ? camera.clone() : null;
      if (arrived) {
        heading = f.yaw;
        facing.copy(f.forward);
        avoidance = 0;
      }
      if (frozenCamera) {
        camera.position.copy(frozenCamera.pos);
        camera.lookAt(frozenCamera.look);
      } else if (delivery.active && delivery.cameraPose) {
        const poseCam = delivery.cameraPose;
        camera.position.lerp(poseCam.pos, 1 - Math.exp(-dt * 3.2));
        camera.lookAt(poseCam.look);
      } else aimCamera(speed, dt);
      camera.fov = T.MathUtils.lerp(
        camera.fov,
        56 + Math.min(speed * 0.155, 26) - f.charge * 6,
        1 - Math.exp(-dt * 7),
      );
      if (arrived) {
        camera.fov = 56;
        flyover = new Flyover(camera, journey.leg, ground, departure);
        $('tourName').textContent = journey.leg.to.name;
        $('tourInfo').textContent =
          Math.round(journey.leg.distance).toLocaleString('ko-KR') + ' m · 체력 ' + journey.leg.budget;
        for (const mesh of bursts) mesh.visible = false;
      }
    }
    if (flyover) {
      if (!flyover.advance(camera, playing ? elapsed : 0)) endPreview();
      else {
        if (flyover.elapsed > flyover.travel * 0.59) journey.notice = null;
        document.body.classList.toggle('tour', playing);
        document.body.classList.toggle('destination', playing && flyover.progress > 0.59);
      }
    }
    camera.updateProjectionMatrix();
    const center = flyover ? camera.position : f.p;
    // Do not rebuild terrain, trees and settlements at camera speed.
    if (!flyover && intro.done && playing && forecastFor !== journey.leg && f.time > 0.2) {
      forecastFor = journey.leg;
      planned = nextLeg(forecastFor.to, new Set([...journey.visited, forecastFor.to.id]));
    }
    world(f.p, playing ? dt : 0, flyover, planned);
    splash.step(f.entry, playing ? dt : 0);
    villages(playing ? dt : 0);
    airflow(speed);
    if (birdPerched && intro.done && (!f.grounded || f.p.distanceTo(intro.perch) > 16)) birdPerched = false;
    bird({
      ...f,
      hand: body.hand,
      dt: playing ? dt : 0,
      perch: birdPerched ? intro.perch : null,
      perchFlap: intro.birdExcited,
    });
    combat.update(playing ? dt : 0, { body, camera, playing });
    if (!flyover && combat.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * combat.shake * 0.22;
      camera.position.y += (Math.random() - 0.5) * combat.shake * 0.18;
    }
    for (const mesh of bursts)
      if (mesh.visible) {
        const age = (f.time - mesh.userData.start) / 0.43;
        mesh.visible = age < 1;
        mesh.scale.setScalar(0.4 + age * mesh.userData.scale);
        mesh.material.opacity = 0.9 * (1 - age);
      }
    arrow.visible = !!f.aim;
    if (f.aim) {
      arrow.position.copy(body.hip);
      arrow.setDirection(f.aim);
    }
    camera.updateMatrixWorld();
    if (intro.done && (!flyover || !playing || arrived)) hud.render(camera, dt, playing, combat);
    $('speed').textContent = Math.round(speed * 3.6);
    $('alt').textContent = '고도 ' + Math.round(f.p.y) + ' m';
    $('aim').style.setProperty('--power', f.charge * 100 + '%');
    document.querySelector('footer').style.opacity = playing && f.time > 4 ? 0 : 1;
    focusHouses(f.p);
    sky(camera, playing ? dt : 0, renderer);
    finish.render(center, showTime);
    requestAnimationFrame(frame);
  }
  // 검수·자동화 훅 (배포본 마커: skybound-prd-1)
  window.__skybound = {
    version: 'skybound-combat-1',
    journey,
    flight: f,
    combat,
    threats: combat.threats,
    body,
    camera,
    scene,
    renderer,
    cargoList: CARGO.map((c) => c.id),
    cargoModelsLoaded: cargoModelsLoaded(),
    giantModelsLoaded: giantModelsLoaded(),
    capture() {
      finish.render(f.p, showTime);
      return canvas.toDataURL('image/png');
    },
    intro,
    touch,
    delivery,
    freezeCamera(pos, look) {
      frozenCamera = pos ? { pos: new V(...pos), look: new V(...look) } : null;
    },
    start() {
      startPlaying();
    },
    skipIntro() {
      startPlaying();
      intro.skip();
    },
    setCargo(id) {
      journey.cargo = cargoById(id);
      journey.cargoAge = 0;
      journey.applyCargo();
      combat.held.setCargo(id);
    },
    forceAA(kind = 'cannon', ahead = 46, lateral = 16) {
      return combat.threats.forceAA(kind, ahead, lateral);
    },
    forceBoss() {
      const to = journey.leg.to;
      f.p.set(to.x, ground(to.x, to.z), to.z);
      f.v.set(0, 0, 0);
      f.grounded = true;
      journey.phase = 'travel';
      journey.hp = Math.max(journey.hp, 60);
      journey.startBoss();
    },
    forceRaid() {
      const to = journey.leg.to;
      f.p.set(to.x, ground(to.x, to.z), to.z);
      f.v.set(0, 0, 0);
      f.grounded = true;
      journey.phase = 'travel';
      journey.startRaid();
    },
  };
  requestAnimationFrame(frame);
}
boot().catch((error) => {
  document.getElementById('hint').textContent = '3D 장면을 불러올 수 없습니다';
  throw error;
});
