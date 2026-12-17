'use strict';

function startMatch() {
  AudioSys.init();
  game = createGame(selectedDuration);
  game.phase = 'playing';
  Input.keys.clear();
  Input.eHeld = false;
  Input.moveX = 0;
  Input.moveY = 0;
  window.MobileControls?.reset?.();
  ui.toastLayer.innerHTML = '';
  ui.startScreen.classList.add('hidden');
  ui.endScreen.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  closeModals();
  window.MobileControls?.enterImmersive();
  showToast('截稿开始', 'A/B 已有 U 盘；利用空格翻窗、放板牵制污身。', 'gold', 4200);
}

function pressEscape() {
  if (game.phase !== 'playing') return;
  const p = game.survivors[0];
  if (p.hiddenIn) { exitLocker(p); return; }
  if (game.modal === 'verify') { closeModals(); return; }
  if (game.modal === 'submit') { cancelAction(p); closeModals(); return; }
  if (!game.modal) cancelAction(p);
}

function pressBoardAction() {
  if (game.phase !== 'playing' || game.modal) return;
  const p = game.survivors[0];
  if (p.health === 'downed') return;
  const board = findBoardAction(p);
  if (board?.kind === 'pallet') tryDropPallet(p);
  else if (board?.kind === 'window') tryVault(p);
}

function pressDrop() {
  if (game.phase !== 'playing' || game.modal) return;
  const p = game.survivors[0];
  if (p.health !== 'downed') dropCarriedDisk(p);
}

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') {
    AudioSys.muted = !AudioSys.muted;
    showToast(AudioSys.muted ? '已静音' : '声音开启', '', 'info', 1200);
    return;
  }
  if (e.code === 'F1') {
    game.debug = !game.debug;
    return;
  }
  if (game.phase === 'ended' && e.code === 'Enter') { startMatch(); return; }
  if (game.phase !== 'playing') return;

  Input.keys.add(e.code);
  const p = game.survivors[0];

  if (e.code === 'KeyE' && !e.repeat) {
    Input.eHeld = true;
    pressPlayerInteract();
  }
  if (e.code === 'KeyQ' && !e.repeat) pressDrop();
  if ((e.code === 'Space' || e.code === 'KeyF') && !e.repeat) pressBoardAction();
  if (e.code === 'Escape') pressEscape();
  if (game.modal === 'submit' && !p.action) {
    if (e.code === 'Digit1') beginPlayerSubmit('JIA');
    if (e.code === 'Digit2') beginPlayerSubmit('YI');
  }
});

window.addEventListener('keyup', e => {
  Input.keys.delete(e.code);
  if (e.code === 'KeyE') Input.eHeld = false;
});

window.addEventListener('blur', () => {
  Input.keys.clear();
  Input.eHeld = false;
  Input.moveX = 0;
  Input.moveY = 0;
  window.MobileControls?.reset?.();
  const p = game?.survivors?.[0];
  if (p?.action && p.action.type !== 'submit') cancelAction(p, '窗口失焦，读条中断。');
});

function updatePlayer(dt) {
  const p = game.survivors[0];
  p.vaultCooldown = Math.max(0, p.vaultCooldown - dt);
  updateDowned(p, dt);
  if (p.health === 'downed') return;

  if (p.vault) { updateVault(p, dt); return; }
  if (p.hiddenIn) return;
  if (p.action) { updateAction(p, dt); return; }
  if (game.modal) return;

  let dx = Input.moveX || 0, dy = Input.moveY || 0;
  if (Input.keys.has('KeyW') || Input.keys.has('ArrowUp')) dy -= 1;
  if (Input.keys.has('KeyS') || Input.keys.has('ArrowDown')) dy += 1;
  if (Input.keys.has('KeyA') || Input.keys.has('ArrowLeft')) dx -= 1;
  if (Input.keys.has('KeyD') || Input.keys.has('ArrowRight')) dx += 1;
  const mag = Math.hypot(dx, dy);
  if (mag > 1) { dx /= mag; dy /= mag; }
  moveActor(p, dx, dy, CONFIG.detectiveSpeed, dt);
}

function update(dt) {
  if (game.phase !== 'playing') return;
  game.elapsed += dt;
  game.timeLeft -= dt;

  updatePlayer(dt);
  for (const s of game.survivors.slice(1)) updateDetectiveAI(s, dt);
  updateKillerAI(dt);

  if (game.timeLeft <= 0) endMatch('killer');
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 30;
function frame(now) {
  const dt = Math.min((now - last) / 1000, .1);
  last = now;
  nowSec = now / 1000;

  if (game.phase === 'playing') {
    accumulator += dt;
    while (accumulator >= STEP) {
      update(STEP);
      accumulator -= STEP;
      if (game.phase !== 'playing') { accumulator = 0; break; }
    }
  }
  updateHUD();
  render();
  requestAnimationFrame(frame);
}

function runRuleTests() {
  const results = [];
  const assert = (name, ok, extra) => results.push({ name, passed: !!ok, extra });
  const seq = values => () => values.shift();

  const none = rollVerify('JIA', seq([.9]));
  assert('无触发为真稿正常', !none.triggered && none.recommended === 'JIA' && none.displayState === 'normal');
  const trap = rollVerify('JIA', seq([.1, .9]));
  assert('正向陷阱为真稿异常', trap.mode === 'normal_trap' && trap.recommended === 'JIA' && trap.displayState === 'abnormal');
  const rev = rollVerify('JIA', seq([.1, .1]));
  assert('逆向为假稿异常', rev.mode === 'reverse' && rev.recommended === 'YI' && rev.displayState === 'abnormal');

  const g = createGame(600);
  assert('四名侦探与一名恶灵', g.survivors.length === 4 && !!g.killer);
  assert('A/B 初始机上盘', g.disks.A.state === 'on_machine' && g.disks.B.state === 'on_machine');
  assert('C/D/E 未破译', ['C', 'D', 'E'].every(id => !g.archives[id].decoded));
  assert('全局八块板八扇窗', MAP.pallets.length === 8 && MAP.windows.length === 8);
  assert('客房禁入恶灵', !canOccupy(MAP.guest.x + 20, MAP.guest.y + 20, g.killer));
  assert('客房允许侦探', canOccupy(MAP.guest.x + 20, MAP.guest.y + 20, g.survivors[0]));
  assert('地图布置八组柜子', MAP.lockers.length === 8);
  assert('红地毯覆盖主要走廊与房间', MAP.carpets.length >= 8);
  assert('花盆与雕像作为实体装饰', MAP.obstacles.filter(o => ['planter', 'statue'].includes(o.kind)).length >= 9);
  assert('装饰障碍均进入碰撞表', MAP.obstacles.every(o => MAP.colliders.some(c => c === o)));

  const sightLocker = MAP.lockers[0];
  g.killer.x = sightLocker.fx + 150;
  g.killer.y = sightLocker.fy;
  g.killer.facingX = 1; g.killer.facingY = 0;
  assert('恶灵背向时不构成正面视线', !killerCanSeePoint(g.killer, sightLocker.fx, sightLocker.fy));
  g.killer.facingX = -1;
  assert('恶灵面向时可目击柜点', killerCanSeePoint(g.killer, sightLocker.fx, sightLocker.fy));

  const passed = results.every(r => r.passed);
  console.table(results);
  console.log(`[${CONFIG.rulesetId}] ${passed ? '全部通过' : '存在失败'}`);
  return { passed, results };
}

requestAnimationFrame(frame);

window.GreyLamp = {
  CONFIG, MAP, PathGrid, Art,
  get game() { return game; },
  startMatch, runRuleTests,
  actions: {
    pickupDisk, dropCarriedDisk, tryVault, tryDropPallet, damageSurvivor,
    startKillerBreak, startKillerDestroy, resolveSubmit, update,
    enterLocker, exitLocker, findLockerAction, killerCanSeePoint,
    hasLineOfSight, updateKillerAI, startKillerLockerAction
  }
};
console.info(`灰灯山庄完整版已加载：${CONFIG.rulesetId}。GreyLamp.runRuleTests() 可运行断言。`);
