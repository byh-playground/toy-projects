// 모바일 조작 (PRD 10장): 좌클릭·우클릭을 터치·프레스에 대입한다.
// - 왼쪽 가상 스틱: WASD (걷기·공중 조절), 아날로그 세기 그대로 전달
// - 평타 버튼 터치 = 지상 좌클릭(짐 평타) / 공중에서는 누른 채 끌기가
//   좌클릭 드래그(발차기 조준), 놓으면 발차기
// - 스윙 버튼 프레스 유지 = 우클릭 유지(새 줄 스윙), 놓으면 해제
// - 점프 버튼 꾹 누르기 = Space 차지, 놓으면 점프
// - 빈 화면 드래그 = 마우스 시점
// 각 입력은 pointerId로 따로 추적해 스틱+버튼+시점 멀티터치가 동시에 된다.

export function createTouchControls(handlers) {
  const root = document.getElementById('touchUI');
  const stickBase = document.getElementById('stickBase');
  const stickKnob = document.getElementById('stickKnob');
  const state = { stick: null, look: null, buttons: {} };
  let stickPointer = null;
  let lookPointer = null;
  let lookLast = null;

  function bindButton(id, name, onDown, onUp, onDrag) {
    const el = document.getElementById(id);
    let pointer = null;
    let last = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (pointer !== null) return;
      pointer = e.pointerId;
      last = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.classList.add('pressed');
      state.buttons[name] = true;
      onDown();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointer || !onDrag) return;
      onDrag(e.clientX - last.x, e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
    });
    const release = (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      el.classList.remove('pressed');
      state.buttons[name] = false;
      onUp();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return el;
  }

  bindButton('btnJump', 'jump', handlers.jumpStart, handlers.jumpEnd);
  bindButton('btnAttack', 'attack', handlers.attackStart, handlers.attackEnd, handlers.attackDrag);
  bindButton('btnSwing', 'swing', handlers.swingStart, handlers.swingEnd);
  bindButton('btnRoll', 'roll', handlers.roll, () => {});
  bindButton('btnRetry', 'retry', handlers.retry, () => {});

  // 가상 스틱: 베이스 중심 기준 아날로그 벡터 (위 = 전진)
  function stickMove(e) {
    const rect = stickBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = (e.clientX - cx) / (rect.width / 2);
    let dy = (e.clientY - cy) / (rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    const dead = 0.14;
    const mag = Math.hypot(dx, dy);
    const scaled = mag <= dead ? 0 : Math.min(1, (mag - dead) / (1 - dead));
    const vec =
      mag > 0 ? { x: (dx / mag) * scaled, y: (-dy / mag) * scaled } : { x: 0, y: 0 };
    state.stick = vec;
    stickKnob.style.transform = `translate(calc(-50% + ${dx * rect.width * 0.32}px), calc(-50% + ${dy * rect.height * 0.32}px))`;
    handlers.stick(vec.x, vec.y);
  }
  stickBase.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (stickPointer !== null) return;
    stickPointer = e.pointerId;
    stickBase.setPointerCapture(e.pointerId);
    stickBase.classList.add('pressed');
    stickMove(e);
  });
  stickBase.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointer) stickMove(e);
  });
  const stickRelease = (e) => {
    if (e.pointerId !== stickPointer) return;
    stickPointer = null;
    stickBase.classList.remove('pressed');
    stickKnob.style.transform = 'translate(-50%, -50%)';
    state.stick = null;
    handlers.stick(0, 0);
  };
  stickBase.addEventListener('pointerup', stickRelease);
  stickBase.addEventListener('pointercancel', stickRelease);

  // 빈 화면 드래그 = 시점. 캔버스에서 시작한 터치만 맡는다
  // (버튼·스틱은 stopPropagation으로 여기 오지 않는다).
  const canvas = document.getElementById('game');
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (lookPointer !== null) return;
    lookPointer = e.pointerId;
    lookLast = { x: e.clientX, y: e.clientY };
    state.look = true;
    handlers.screenTap();
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookPointer) return;
    handlers.look((e.clientX - lookLast.x) * 2.4, (e.clientY - lookLast.y) * 2.4);
    lookLast = { x: e.clientX, y: e.clientY };
  });
  const lookRelease = (e) => {
    if (e.pointerId !== lookPointer) return;
    lookPointer = null;
    state.look = null;
  };
  addEventListener('pointerup', lookRelease);
  addEventListener('pointercancel', lookRelease);

  return { root, state };
}
