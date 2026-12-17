'use strict';

const $ = id => document.getElementById(id);
const ui = {
  hud: $('hud'), slots: $('slots'), archiveStrip: $('archiveStrip'), survivorList: $('survivorList'),
  timer: $('timer'), killerState: $('killerState'), carry: $('carry'), stats: $('stats'),
  prompt: $('prompt'), promptKey: $('promptKey'), promptText: $('promptText'), promptBar: $('promptBar'),
  toastLayer: $('toastLayer'), danger: $('dangerVignette'),
  verifyModal: $('verifyModal'), verifyTerminal: $('verifyTerminal'), verifyBadge: $('verifyBadge'),
  verifyRecommend: $('verifyRecommend'), verifyHint: $('verifyHint'),
  submitModal: $('submitModal'), submitTerminal: $('submitTerminal'), submitArchive: $('submitArchive'),
  submitProgress: $('submitProgress'), submitBar: $('submitBar'), submitHint: $('submitHint'),
  submitChoices: document.querySelectorAll('.file-btn'),
  startScreen: $('startScreen'), endScreen: $('endScreen'), endTitle: $('endTitle'), endSub: $('endSub'), endStats: $('endStats')
};

function showToast(title, sub = '', tone = 'info', duration = 3200) {
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
  ui.toastLayer.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('fade');
    window.setTimeout(() => el.remove(), 380);
  }, duration);
}

function flashDamage() {
  ui.danger.classList.add('hit');
  window.setTimeout(() => ui.danger.classList.remove('hit'), 170);
}

function closeModals() {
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
  if (result.triggered) {
    ui.verifyBadge.textContent = '异常 · 装置已变色';
    ui.verifyHint.textContent = '本次校验触发随机干扰。推荐可能为真，也可能已被反转；可相信、反选或再次复核。';
  } else {
    ui.verifyBadge.textContent = '正常 · 未触发干扰';
    ui.verifyHint.textContent = '装置没有变色，本次推荐为真稿。仍需前往定稿终端提交。';
  }
  ui.verifyModal.classList.remove('hidden');
}

function openSubmitModal(terminalId, archiveId) {
  game.modal = 'submit';
  game.submit = { terminalId, archiveId, side: null };
  ui.submitTerminal.textContent = terminalId;
  ui.submitArchive.textContent = archiveId;
  ui.submitBar.style.width = '0%';
  ui.submitProgress.classList.add('hidden');
  ui.submitHint.textContent = '提交读条 2 秒；被击倒会失败并掉落 U 盘，提交后当前 U 盘消耗。';
  ui.submitChoices.forEach(btn => btn.disabled = false);
  ui.submitModal.classList.remove('hidden');
}

function updateHUD() {
  if (game.phase !== 'playing') return;
  const p = game.survivors[0];
  ui.timer.textContent = formatTime(game.timeLeft);
  ui.timer.classList.toggle('urgent', game.timeLeft <= CONFIG.urgentTimeSec);

  ui.slots.innerHTML = Array.from({ length: CONFIG.requiredCorrect }, (_, i) => {
    const id = game.correctIds[i];
    return `<div class="slot ${id ? 'done' : ''}">${id || ''}</div>`;
  }).join('');

  ui.archiveStrip.innerHTML = CONFIG.archiveIds.map(id => {
    const a = game.archives[id], d = game.disks[id];
    let cls = '', txt = id;
    if (a.completed) { cls = 'done'; txt = `${id}✓`; }
    else if (d?.state === 'carried') { cls = 'carry'; txt = `${id}·${d.carrierId === 's0' ? '你携' : '队友'}`; }
    else if (d?.state === 'dropped') { cls = 'drop'; txt = `${id}·落地`; }
    else if (d?.state === 'on_machine') { cls = 'ready'; txt = `${id}·机上`; }
    else if (!a.decoded) { cls = 'decode'; txt = `${id}·${Math.floor(a.decodeProgress / CONFIG.decodeTimeSec * 100)}%`; }
    else if (a.needsReexport) { cls = 'reexport'; txt = `${id}·重导`; }
    return `<span class="chip ${cls}">${txt}</span>`;
  }).join('');

  ui.survivorList.innerHTML = game.survivors.map((s, i) => {
    const stateText = s.health === 'downed'
      ? `倒地 ${Math.ceil(s.downTimer)}s`
      : s.hiddenIn ? '藏柜中'
      : s.health === 'injured' ? '受伤' : s.diskId ? `携 ${s.diskId}` : '正常';
    return `<div class="survivor-card ${s.health}">
      <img src="${CONFIG.art.detectives[i]}" alt="${s.name}">
      <b>${s.isPlayer ? '你' : s.name}</b><span>${stateText}</span>
    </div>`;
  }).join('');

  const disk = getCarriedDisk(p);
  ui.carry.textContent = disk ? `携带档案 ${disk.archiveId} 的 U 盘` : '未携带 U 盘';
  ui.carry.classList.toggle('has', !!disk);
  ui.stats.textContent = `错稿 ${game.stats.wrongSubmits} · 破译 ${game.stats.decodeCompleted} · 击倒 ${game.stats.downs} · 拽柜 ${game.stats.lockerPulls} · 毁盘 ${game.stats.destroyedDisks}`;

  const k = game.killer;
  if (k.stunUntil > game.elapsed) ui.killerState.textContent = '污身被木板眩晕';
  else if (k.action?.type === 'breakPallet') ui.killerState.textContent = '污身正在破板';
  else if (k.action?.type === 'destroy') ui.killerState.textContent = '污身正在毁盘';
  else if (k.action?.type === 'pullLocker') ui.killerState.textContent = k.action.witnessed ? '污身正把人拽出柜子！' : '污身正在搜查柜子';
  else if (k.action?.type === 'searchLocker') ui.killerState.textContent = '污身正在搜查空柜';
  else if (k.knownLockerId) ui.killerState.textContent = '污身走向被目击的柜子';
  else if (dist(k.x, k.y, p.x, p.y) < 300) ui.killerState.textContent = '污身正在接近！';
  else ui.killerState.textContent = '污身正在巡游';

  if (game.modal) {
    ui.prompt.classList.add('hidden');
  } else if (p.health === 'downed') {
    ui.prompt.classList.remove('hidden');
    ui.promptKey.textContent = '…';
    ui.promptText.textContent = `倒地中，${Math.ceil(p.downTimer)} 秒后返回客房；U 盘留在掉落点`;
    ui.promptBar.style.width = `${(1 - p.downTimer / CONFIG.reviveDelaySec) * 100}%`;
  } else if (p.hiddenIn) {
    ui.prompt.classList.remove('hidden');
    ui.promptKey.textContent = 'E';
    ui.promptText.textContent = '离开柜子；若污身看见你进柜，它会直接开柜';
    ui.promptBar.style.width = '0%';
  } else if (p.vault) {
    ui.prompt.classList.remove('hidden');
    ui.promptKey.textContent = '…';
    ui.promptText.textContent = '正在翻越窗户';
    ui.promptBar.style.width = `${clamp(p.vault.t / p.vault.duration, 0, 1) * 100}%`;
  } else if (p.action) {
    const labels = {
      decode: `破译档案 ${p.action.archiveId}`, reexport: `重新导出 ${p.action.archiveId}`,
      verify: `校验 ${p.action.terminalId}`, submit: `提交档案 ${p.action.archiveId}`,
      enterLocker: '躲入柜子'
    };
    ui.prompt.classList.remove('hidden');
    ui.promptKey.textContent = p.action.type === 'submit' ? '…' : 'E';
    ui.promptText.textContent = `${labels[p.action.type] || '读条中'}（移动或 Esc 取消）`;
    ui.promptBar.style.width = `${clamp(p.action.elapsed / p.action.duration, 0, 1) * 100}%`;
  } else {
    const board = findBoardAction(p);
    const locker = findLockerAction(p);
    const target = findInteraction(p);
    if (locker) {
      ui.prompt.classList.remove('hidden');
      ui.promptKey.textContent = 'E';
      ui.promptText.textContent = locker.prompt;
      ui.promptBar.style.width = '0%';
    } else if (board) {
      ui.prompt.classList.remove('hidden');
      ui.promptKey.textContent = '空格';
      ui.promptText.textContent = board.prompt;
      ui.promptBar.style.width = '0%';
    } else if (target) {
      ui.prompt.classList.remove('hidden');
      ui.promptKey.textContent = 'E';
      ui.promptText.textContent = target.prompt;
      ui.promptBar.style.width = '0%';
    } else if (disk) {
      ui.prompt.classList.remove('hidden');
      ui.promptKey.textContent = 'Q';
      ui.promptText.textContent = `丢下档案 ${disk.archiveId} 的 U 盘`;
      ui.promptBar.style.width = '0%';
    } else {
      ui.prompt.classList.add('hidden');
    }
  }

  if (game.modal === 'submit' && p.action?.type === 'submit') {
    ui.submitProgress.classList.remove('hidden');
    ui.submitBar.style.width = `${clamp(p.action.elapsed / CONFIG.submitTimeSec, 0, 1) * 100}%`;
    ui.submitChoices.forEach(btn => btn.disabled = true);
  }
}

function endMatch(winner) {
  if (game.phase !== 'playing') return;
  game.phase = 'ended';
  game.winner = winner;
  for (const s of game.survivors) cancelAction(s);
  closeModals();
  if (winner === 'detective') AudioSys.endWin(); else AudioSys.endLose();

  const win = winner === 'detective';
  ui.endTitle.textContent = win ? '三份真稿赶在截稿前完成' : '截稿时间到，真稿不足';
  ui.endSub.textContent = win
    ? `侦探方完成了 ${game.correctCount} 份不同档案的正确提交；板窗拉扯为破译和定稿争取了时间。`
    : `正确提交 ${game.correctCount}/${CONFIG.requiredCorrect}。污身的追击、毁盘与错稿惩罚最终耗尽了时间。`;
  const items = [
    [`${Math.floor(game.elapsed / 60)}:${String(Math.floor(game.elapsed % 60)).padStart(2, '0')}`, '对局用时'],
    [game.correctCount, '正确提交'],
    [game.stats.wrongSubmits, '错误提交'],
    [game.stats.decodeCompleted, '完成破译'],
    [game.stats.downs, '击倒次数'],
    [game.stats.destroyedDisks, '毁盘次数'],
    [game.stats.palletsDropped, '放板'],
    [game.stats.palletsBroken, '破板'],
    [game.stats.vaults, '翻窗'],
    [game.stats.lockerHides, '藏柜'],
    [game.stats.lockerPulls, '柜中拽出']
  ];
  ui.endStats.innerHTML = items.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
  ui.endScreen.classList.remove('hidden');
  window.MobileControls?.setActive(false);
}

document.querySelectorAll('.duration-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    selectedDuration = Number(btn.dataset.sec);
    document.querySelectorAll('.duration-btn').forEach(b => b.classList.toggle('active', b === btn));
    AudioSys.init(); AudioSys.click();
  });
});
$('startBtn').addEventListener('click', () => startMatch());
$('restartBtn').addEventListener('click', () => startMatch());
$('verifyClose').addEventListener('click', () => { AudioSys.click(); closeModals(); });
$('verifyRecheck').addEventListener('click', () => {
  const terminalId = game.verifyResult?.terminalId;
  closeModals();
  const p = game.survivors[0];
  if (!terminalId || !p.diskId) return;
  const t = MAP.verifyTerminals.find(x => x.id === terminalId);
  startChannel(p, { kind: 'verify', terminalId, archiveId: p.diskId, duration: CONFIG.verifyTimeSec }, false);
});
$('submitCancel').addEventListener('click', () => {
  const p = game.survivors[0];
  cancelAction(p);
  closeModals();
});
ui.submitChoices.forEach(btn => btn.addEventListener('click', () => beginPlayerSubmit(btn.dataset.side)));
