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
  ui.helpModal.classList.add('hidden');
  closeModals();
  ui.startScreen.classList.add('hidden');
  ui.endScreen.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.contextDock.classList.add('hidden');
  updateHUD();
  window.MobileControls?.enterImmersive?.();
}

function pressEscape() {
  if (game.phase !== 'playing') return;
  const p = game.survivors[0];
  if (game.modal === 'help') { closeHelp(); return; }
  if (p.hiddenIn) { exitLocker(p); return; }
  if (game.modal === 'verify') { closeModals(); updateHUD(); return; }
  if (game.modal === 'submit') { cancelAction(p); closeModals(); updateHUD(); return; }
  if (!game.modal) cancelAction(p, '');
}

function pressBoardAction() {
  if (game.phase !== 'playing' || game.paused || game.modal) return;
  const p = game.survivors[0];
  if (p.health === 'downed') return;
  const board = findBoardAction(p);
  if (board?.kind === 'pallet') tryDropPallet(p);
  else if (board?.kind === 'window') tryVault(p);
}

function pressDrop() {
  if (game.phase !== 'playing' || game.paused || game.modal) return;
  const p = game.survivors[0];
  if (p.health !== 'downed') dropCarriedDisk(p);
}

function releaseInput() {
  Input.keys.clear();
  Input.eHeld = false;
  Input.moveX = 0;
  Input.moveY = 0;
}

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') {
    AudioSys.muted = !AudioSys.muted;
    showToast(AudioSys.muted ? '已静音' : '声音开启', '', 'info', 1000);
    return;
  }
  if (e.code === 'F1') {
    game.debug = !game.debug;
    return;
  }
  if (game.modal === 'help') {
    if (e.code === 'Escape') closeHelp();
    return;
  }
  if (game.phase === 'menu' && e.code === 'Enter') { startMatch(); return; }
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
  releaseInput();
  window.MobileControls?.reset?.();
  const p = game?.survivors?.[0];
  if (p?.action && p.action.type !== 'submit') cancelAction(p, '窗口失焦，读条中断。');
  updateHUD();
});

function updatePlayer(dt) {
  const p = game.survivors[0];
  p.vaultCooldown = Math.max(0, p.vaultCooldown - dt);
  updateDowned(p, dt);
  if (p.health === 'downed') return;

  if (p.vault) { updateVault(p, dt); return; }
  if (p.hiddenIn) return;

  const move = getPlayerMoveInput();
  if (p.action) {
    // 读条中开始移动即可中断；如果读条开始时已经在走，先松开再走才触发。
    if (!game.modal && CANCELABLE_ACTION_TYPES.includes(p.action.type)) {
      if (p.action.startedMoving) {
        if (!move.moving) p.action.startedMoving = false;
      } else if (move.moving) {
        cancelAction(p, '移动中断了读条。');
      }
    }
    if (p.action) { updateAction(p, dt); return; }
  }
  if (game.modal) return;
  if (move.moving) moveActor(p, move.dx, move.dy, CONFIG.detectiveSpeed, dt);
}

function update(dt) {
  if (game.phase !== 'playing' || game.paused) return;
  game.elapsed += dt;
  game.timeLeft -= dt;

  updatePlayer(dt);
  for (const s of game.survivors.slice(1)) updateDetectiveAI(s, dt);
  updateKillerAI(dt);

  if (game.timeLeft <= 0) endMatch('killer');
}

let last = performance.now();
let accumulator = 0;
let lastHud = 0;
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
  if (now - lastHud >= 50) {
    lastHud = now;
    updateHUD();
  }
  render();
  requestAnimationFrame(frame);
}

window.GreyLamp = {
  CONFIG, MAP, PathGrid, Art,
  get game() { return game; },
  startMatch,
  actions: {
    pickupDisk, dropCarriedDisk, tryVault, tryDropPallet, damageSurvivor,
    startKillerBreak, startKillerDestroy, startKillerRewrite, resolveSubmit,
    resolveVerifyResult, completeAction, update, enterLocker, exitLocker,
    findLockerAction, findInteractionContext, findInteraction, hasOtherDecoder,
    getPlayerMoveInput, pressPlayerInteract, killerCanSeePoint,
    hasLineOfSight, updateDetectiveAI, updateKillerAI, startKillerLockerAction,
    chooseRewriteMode, killerRewriteOpportunity
  }
};

requestAnimationFrame(frame);
console.info(`灰灯山庄技术切片 02 已加载：${CONFIG.rulesetId}。`);
