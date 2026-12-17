'use strict';

const $ = id => document.getElementById(id);
const ui = {
  hud: $('hud'), slots: $('slots'), archiveStrip: $('archiveStrip'), timer: $('timer'),
  carry: $('carry'), contextDock: $('contextDock'), promptKey: $('promptKey'),
  promptText: $('promptText'), promptProgress: $('promptProgress'), toastLayer: $('toastLayer'),
  danger: $('dangerVignette'), verifyModal: $('verifyModal'), verifyTerminal: $('verifyTerminal'),
  verifyBadge: $('verifyBadge'), verifyRecommend: $('verifyRecommend'), verifyHint: $('verifyHint'),
  submitModal: $('submitModal'), submitTerminal: $('submitTerminal'), submitArchive: $('submitArchive'),
  submitProgress: $('submitProgress'), submitBar: $('submitBar'), submitHint: $('submitHint'),
  submitChoices: [...document.querySelectorAll('.file-btn')],
  startScreen: $('startScreen'), endScreen: $('endScreen'), endTitle: $('endTitle'), endSub: $('endSub'),
  endStats: $('endStats'), helpModal: $('helpModal'), helpBtn: $('helpBtn'), helpClose: $('helpClose'),
  btnInteract: $('btnInteract'),
  archiveEls: {}, slotSig: ''
};

const ACTION_TEXT = {
  decode: '破译', reexport: '重新导出', verify: '校验', submit: '定稿', enterLocker: '藏入柜子'
};
const SHORT_ACTION = {
  decode: '破译', reexport: '导出', verify: '校验', submit: '定稿', enterLocker: '藏柜'
};
const SHORT_TARGET = {
  pickup: '取盘', decode: '破译', reexport: '导出', verify: '校验', submit: '定稿'
};

function initArchiveChips() {
  ui.archiveStrip.innerHTML = CONFIG.archiveIds
    .map(id => `<span class="chip" data-id="${id}">${id}</span>`).join('');
  ui.archiveStrip.querySelectorAll('.chip').forEach(chip => {
    ui.archiveEls[chip.dataset.id] = chip;
  });
}

function showToast(title, sub = '', tone = 'info', duration = 3200) {
  if (!ui.toastLayer) return;
  // 只保留最近两条，避免事件密集时挡住视野。
  while (ui.toastLayer.children.length >= 2) ui.toastLayer.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  const titleEl = document.createElement('b');
  titleEl.textContent = title;
  el.appendChild(titleEl);
  if (sub) {
    const subEl = document.createElement('span');
    subEl.textContent = sub;
    el.appendChild(subEl);
  }
  ui.toastLayer.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('fade');
    window.setTimeout(() => el.remove(), 340);
  }, duration);
}

function flashDamage() {
  if (!ui.danger) return;
  ui.danger.classList.remove('hit');
  void ui.danger.offsetWidth;
  ui.danger.classList.add('hit');
  window.setTimeout(() => ui.danger.classList.remove('hit'), 360);
}

function closeModals() {
  if (!game) return;
  game.modal = null;
  ui.verifyModal.classList.add('hidden');
  ui.submitModal.classList.add('hidden');
}

function openVerifyModal(result, terminalId) {
  game.modal = 'verify';
  game.verifyResult = { ...result, terminalId };
  ui.verifyTerminal.textContent = terminalId;
  ui.verifyRecommend.textContent = sideName(result.recommended);
  ui.verifyBadge.className = `badge ${result.displayState}`;
  if (result.displayState === 'abnormal') {
    ui.verifyBadge.textContent = '异常 · 结果可疑';
    ui.verifyHint.textContent = '结果被动过，但不知道是保持还是反转。相信推荐、反选，或复核。';
  } else {
    ui.verifyBadge.textContent = '正常 · 未被改写';
    ui.verifyHint.textContent = '推荐为真稿。复核会多花 3 秒。去定稿终端提交。';
  }
  ui.verifyModal.classList.remove('hidden');
  updateHUD();
}

function openSubmitModal(terminalId, archiveId) {
  game.modal = 'submit';
  game.submit = { terminalId, archiveId, side: null };
  ui.submitTerminal.textContent = terminalId;
  ui.submitArchive.textContent = archiveId;
  ui.submitBar.style.width = '0%';
  ui.submitProgress.classList.add('hidden');
  ui.submitHint.textContent = '提交需要 2 秒。被击倒会失败并掉落 U 盘。';
  ui.submitChoices.forEach(btn => { btn.disabled = false; });
  ui.submitModal.classList.remove('hidden');
  updateHUD();
}

function openHelp() {
  if (!game || game.phase !== 'playing' || game.modal) return;
  game.paused = true;
  game.modal = 'help';
  Input.keys.clear();
  Input.eHeld = false;
  Input.moveX = 0;
  Input.moveY = 0;
  window.MobileControls?.reset?.();
  ui.helpModal.classList.remove('hidden');
  updateHUD();
}

function closeHelp() {
  if (!game || game.modal !== 'help') return;
  ui.helpModal.classList.add('hidden');
  game.modal = null;
  game.paused = false;
  Input.keys.clear();
  Input.eHeld = false;
  Input.moveX = 0;
  Input.moveY = 0;
  window.MobileControls?.reset?.();
  updateHUD();
}

function bindUI() {
  initArchiveChips();
  ui.slots.innerHTML = Array.from({ length: CONFIG.requiredCorrect }, () => '<i class="slot"></i>').join('');

  document.querySelectorAll('.duration-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedDuration = Number(btn.dataset.sec);
      document.querySelectorAll('.duration-btn').forEach(b => b.classList.toggle('active', b === btn));
      AudioSys.init();
      AudioSys.click();
    });
  });
  $('startBtn').addEventListener('click', () => startMatch());
  $('restartBtn').addEventListener('click', () => startMatch());
  $('verifyClose').addEventListener('click', () => { AudioSys.click(); closeModals(); updateHUD(); });
  $('verifyRecheck').addEventListener('click', () => {
    const terminalId = game.verifyResult?.terminalId;
    closeModals();
    const p = game.survivors[0];
    if (!terminalId || !p.diskId) { updateHUD(); return; }
    const t = MAP.verifyTerminals.find(x => x.id === terminalId);
    if (t) startChannel(p, { kind: 'verify', terminalId, archiveId: p.diskId, duration: CONFIG.verifyTimeSec }, false);
    updateHUD();
  });
  $('submitCancel').addEventListener('click', () => {
    const p = game.survivors[0];
    cancelAction(p, '已取消提交。');
    closeModals();
    updateHUD();
  });
  ui.submitChoices.forEach(btn => btn.addEventListener('click', () => beginPlayerSubmit(btn.dataset.side)));
  ui.helpBtn.addEventListener('click', openHelp);
  ui.helpClose.addEventListener('click', closeHelp);
}

function archiveView(a, d) {
  if (a.completed) return { cls: 'done', label: '已完成', p: 1 };
  if (d?.state === 'carried') return { cls: 'carry', label: d.carrierId === 's0' ? '你携带' : '队友携带', p: 1 };
  if (d?.state === 'dropped') return { cls: 'drop', label: '落地 U 盘', p: 1 };
  if (d?.state === 'on_machine') return { cls: 'ready', label: '机上 U 盘可拾取', p: 1 };
  if (a.needsReexport && !d) return { cls: 'reexport', label: '可重新导出', p: 0 };
  if (!a.decoded) {
    const p = clamp(a.decodeProgress / CONFIG.decodeTimeSec, 0, 1);
    return { cls: 'decode', label: `破译 ${Math.floor(p * 100)}%`, p };
  }
  return { cls: 'decode', label: '等待导出', p: 0 };
}

function actionText(a) {
  if (!a) return '';
  if (a.type === 'decode') return `破译 ${a.archiveId}`;
  if (a.type === 'reexport') return `重导 ${a.archiveId}`;
  if (a.type === 'verify') return `校验 ${a.terminalId}`;
  if (a.type === 'submit') return `定稿 ${a.archiveId}`;
  if (a.type === 'enterLocker') return '藏入柜子';
  return ACTION_TEXT[a.type] || '读条中';
}

function actionProgress(p) {
  const a = p?.action;
  if (!a) return 0;
  if (a.type === 'decode') return clamp((game.archives[a.archiveId]?.decodeProgress || 0) / CONFIG.decodeTimeSec, 0, 1);
  return clamp(a.elapsed / a.duration, 0, 1);
}

function contextFor(p) {
  if (p.health === 'downed') {
    return {
      key: '…', text: `倒地 · ${Math.ceil(Math.max(0, p.downTimer))} 秒后回房`,
      progress: 1 - p.downTimer / CONFIG.reviveDelaySec
    };
  }
  if (p.hiddenIn) return { key: 'E', text: '离开柜子', progress: 0 };
  if (p.vault) return { key: '…', text: '翻越', progress: p.vault.t / p.vault.duration };
  if (p.action) {
    const cancelable = CANCELABLE_ACTION_TYPES.includes(p.action.type);
    return {
      key: cancelable ? 'E' : 'Esc',
      text: cancelable ? `取消 · ${actionText(p.action)}` : actionText(p.action),
      progress: actionProgress(p)
    };
  }
  const context = findInteractionContext(p);
  if (context) {
    if (context.kind === 'enterLocker') return { key: 'E', text: '藏柜', progress: 0 };
    if (context.kind === 'exitLocker') return { key: 'E', text: '离开柜子', progress: 0 };
    const name = context.disk?.archiveId || context.archiveId || '';
    const text = context.kind === 'pickup' ? `取盘 ${name}`
      : context.kind === 'decode' ? `破译 ${name}`
      : context.kind === 'reexport' ? `导出 ${name}`
      : context.kind === 'verify' ? `校验 ${name}`
      : context.kind === 'submit' ? `定稿 ${name}` : context.prompt;
    return { key: 'E', text, progress: 0 };
  }
  const board = findBoardAction(p);
  if (board) return { key: '空格', text: board.kind === 'window' ? '翻窗' : '放板', progress: 0 };
  return null;
}

function mobileActionLabel(p) {
  if (p.health === 'downed') return '倒地';
  if (p.hiddenIn) return '离开';
  if (p.vault) return '翻越';
  if (p.action) return CANCELABLE_ACTION_TYPES.includes(p.action.type) ? '取消' : (SHORT_ACTION[p.action.type] || '交互');
  const context = findInteractionContext(p);
  if (context?.kind === 'enterLocker') return '藏柜';
  if (context?.kind === 'exitLocker') return '离开';
  if (context) return SHORT_TARGET[context.kind] || '交互';
  return '交互';
}

function setPromptText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function updateHUD() {
  if (!game || game.phase !== 'playing') return;
  const p = game.survivors[0];

  setPromptText(ui.timer, formatTime(game.timeLeft));
  ui.timer.classList.toggle('urgent', game.timeLeft <= CONFIG.urgentTimeSec);

  const slotSig = game.correctIds.join(',');
  if (ui.slotSig !== slotSig) {
    ui.slots.innerHTML = Array.from({ length: CONFIG.requiredCorrect }, (_, i) => {
      const id = game.correctIds[i];
      return `<i class="slot ${id ? 'done' : ''}" title="${id || ''}"></i>`;
    }).join('');
    ui.slotSig = slotSig;
  }

  for (const id of CONFIG.archiveIds) {
    const el = ui.archiveEls[id];
    if (!el) continue;
    const a = game.archives[id], d = game.disks[id];
    const view = archiveView(a, d);
    const cls = `chip ${view.cls}`;
    if (el.className !== cls) el.className = cls;
    el.title = `${id} · ${view.label}`;
    el.setAttribute('aria-label', el.title);
    el.style.setProperty('--p', clamp(view.p, 0, 1).toFixed(3));
  }

  const carryText = p.diskId ? `携带 ${p.diskId}` : '未携带';
  setPromptText(ui.carry, carryText);
  ui.carry.classList.toggle('has', !!p.diskId);

  const context = contextFor(p);
  const modalOpen = !!game.modal;
  if (context && !modalOpen) {
    ui.contextDock.classList.remove('hidden');
    setPromptText(ui.promptKey, context.key);
    setPromptText(ui.promptText, context.text);
    ui.promptProgress.style.transform = `scaleX(${clamp(context.progress || 0, 0, 1)})`;
  } else {
    ui.contextDock.classList.add('hidden');
  }

  // 移动端不出现底部提示条，直接把上下文写进主交互按钮，并在按钮外围画进度环。
  const label = mobileActionLabel(p);
  if (ui.btnInteract && ui.btnInteract.textContent !== label) ui.btnInteract.textContent = label;
  let progress = 0;
  if (p.health === 'downed') progress = 1 - p.downTimer / CONFIG.reviveDelaySec;
  else if (p.action) progress = actionProgress(p);
  ui.btnInteract?.style.setProperty('--p', clamp(progress, 0, 1).toFixed(3));

  if (game.modal === 'submit' && p.action?.type === 'submit') {
    ui.submitProgress.classList.remove('hidden');
    ui.submitBar.style.width = `${clamp(p.action.elapsed / CONFIG.submitTimeSec, 0, 1) * 100}%`;
    ui.submitChoices.forEach(btn => { btn.disabled = true; });
  }
}

function endMatch(winner) {
  if (!game || game.phase !== 'playing') return;
  game.phase = 'ended';
  game.winner = winner;
  for (const s of game.survivors) cancelAction(s);
  const helperOpen = game.modal === 'help';
  closeModals();
  if (helperOpen) { ui.helpModal.classList.add('hidden'); game.paused = false; }
  ui.hud.classList.add('hidden');
  ui.contextDock.classList.add('hidden');
  if (winner === 'detective') AudioSys.endWin(); else AudioSys.endLose();

  const win = winner === 'detective';
  ui.endTitle.textContent = win ? '三份真稿，赶在截稿前完成' : '截稿时间到，真稿不足';
  ui.endSub.textContent = win
    ? '第 3 份真稿完成。山庄的门开了。'
    : `还差 ${Math.max(0, CONFIG.requiredCorrect - game.correctCount)} 份真稿，作者合上了这一章。`;
  const items = [
    [formatTime(game.elapsed), '用时'],
    [`${game.correctCount}/${CONFIG.requiredCorrect}`, '真稿'],
    [game.stats.wrongSubmits, '错稿'],
    [game.stats.downs, '击倒']
  ];
  ui.endStats.innerHTML = items.map(([value, label]) => `<div><b>${value}</b><span>${label}</span></div>`).join('');
  ui.endScreen.classList.remove('hidden');
  window.MobileControls?.setActive(false);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI);
else bindUI();
