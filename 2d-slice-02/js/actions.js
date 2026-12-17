'use strict';

const Input = { keys: new Set(), eHeld: false, moveX: 0, moveY: 0 };
const CANCELABLE_ACTION_TYPES = ['decode', 'reexport', 'verify', 'enterLocker'];

function getPlayerMoveInput() {
  let dx = Input.moveX || 0, dy = Input.moveY || 0;
  if (Input.keys.has('KeyW') || Input.keys.has('ArrowUp')) dy -= 1;
  if (Input.keys.has('KeyS') || Input.keys.has('ArrowDown')) dy += 1;
  if (Input.keys.has('KeyA') || Input.keys.has('ArrowLeft')) dx -= 1;
  if (Input.keys.has('KeyD') || Input.keys.has('ArrowRight')) dx += 1;
  const mag = Math.hypot(dx, dy);
  if (mag > 1) { dx /= mag; dy /= mag; }
  return { dx, dy, moving: mag > .01 };
}

function hasOtherDecoder(archiveId, actor) {
  return game.survivors.some(s => s !== actor && s.action?.type === 'decode' && s.action.archiveId === archiveId);
}

function circleRectHit(x, y, r, rect) {
  const cx = clamp(x, rect.x, rect.x + rect.w);
  const cy = clamp(y, rect.y, rect.y + rect.h);
  return (x - cx) ** 2 + (y - cy) ** 2 < r * r;
}

function canOccupy(x, y, actor) {
  const r = actor.r || CONFIG.actorRadius;
  const W = CONFIG.world.w, H = CONFIG.world.h, wall = CONFIG.world.wall;
  if (x < wall + r || x > W - wall - r || y < wall + r || y > H - wall - r) return false;

  for (const c of MAP.colliders) {
    if (circleRectHit(x, y, r, c)) return false;
  }
  for (const p of MAP.pallets) {
    if (p.state === 'dropped' && circleRectHit(x, y, r, p)) return false;
  }
  if (!actor.vault) {
    for (const w of MAP.windows) {
      if (circleRectHit(x, y, r, w)) return false;
    }
  }
  if (actor.role === 'killer' && isInGuest(x, y, -2)) {
    return false;
  }
  return true;
}

function moveActor(actor, dx, dy, speed, dt) {
  if (actor.hiddenIn || actor.vault || actor.action || actor.health === 'downed') return false;
  const len = Math.hypot(dx, dy);
  if (len < .001) return false;
  dx /= len; dy /= len;
  actor.facingX = dx; actor.facingY = dy;
  actor.walk += dt * 10;
  const step = speed * dt;
  let moved = false;
  if (canOccupy(actor.x + dx * step, actor.y, actor)) { actor.x += dx * step; moved = true; }
  if (canOccupy(actor.x, actor.y + dy * step, actor)) { actor.y += dy * step; moved = true; }

  // 队友之间做轻量软分离，避免四个角色完全叠在同一个寻路点。
  if (actor.role === 'detective' && typeof game !== 'undefined' && game?.survivors) {
    for (const other of game.survivors) {
      if (other === actor) continue;
      const sx = actor.x - other.x, sy = actor.y - other.y;
      const d = Math.hypot(sx, sy), minD = 23;
      if (d > .01 && d < minD) {
        const push = (minD - d) * .35;
        const px = actor.x + sx / d * push;
        const py = actor.y + sy / d * push;
        if (canOccupy(px, actor.y, actor)) actor.x = px;
        if (canOccupy(actor.x, py, actor)) actor.y = py;
      }
    }
  }

  if (actor.role === 'detective') {
    const inside = isInGuest(actor.x, actor.y);
    if (actor.wasInGuest && !inside) {
      actor.invulnUntil = game.elapsed + CONFIG.spawnProtectionSec;
      actor.wasInGuest = false;
    }
    if (inside) actor.wasInGuest = true;
  }
  return moved;
}

function findInteraction(actor) {
  if (actor.health === 'downed' || actor.vault) return null;
  const p = actor;
  let best = null;
  const consider = (x, y, data) => {
    const d = dist(p.x, p.y, x, y);
    if (d <= CONFIG.interactRadius && (!best || d < best.d)) best = { d, x, y, ...data };
  };

  if (actor.diskId) {
    for (const t of MAP.verifyTerminals) {
      consider(t.cx ?? t.x, t.cy ?? t.y, {
        kind: 'verify', terminalId: t.id, duration: CONFIG.verifyTimeSec, archiveId: actor.diskId,
        prompt: `校验档案 ${actor.diskId}`
      });
    }
    for (const t of MAP.submitTerminals) {
      consider(t.x, t.y, {
        kind: 'submit', terminalId: t.id, archiveId: actor.diskId,
        prompt: `在 ${t.id} 定稿档案 ${actor.diskId}`
      });
    }
    return best;
  }

  for (const d of Object.values(game.disks)) {
    if (d && d.state === 'dropped') {
      consider(d.x, d.y, { kind: 'pickup', disk: d, prompt: `拾起档案 ${d.archiveId} 的 U 盘` });
    }
  }

  for (const id of CONFIG.archiveIds) {
    const a = game.archives[id];
    const pos = MAP.machines[id];
    const disk = game.disks[id];
    if (a.completed) continue;
    if (disk && disk.state === 'on_machine') {
      consider(pos.x, pos.y - 26, { kind: 'pickup', disk, prompt: `取走档案 ${id} 的 U 盘` });
    } else if (!a.decoded) {
      if (!hasOtherDecoder(id, actor)) {
        consider(pos.x, pos.y, { kind: 'decode', archiveId: id, duration: CONFIG.decodeTimeSec, prompt: `破译档案 ${id}` });
      }
    } else if (a.needsReexport && !disk) {
      consider(pos.x, pos.y, { kind: 'reexport', archiveId: id, duration: CONFIG.reexportTimeSec, prompt: `重新导出档案 ${id}` });
    }
  }
  return best;
}

function findBoardAction(actor) {
  if (actor.health === 'downed' || actor.vault || actor.action) return null;
  for (const p of MAP.pallets) {
    if (p.state === 'ready' && dist(actor.x, actor.y, p.cx, p.cy) <= 58 &&
        !circleRectHit(actor.x, actor.y, actor.r || CONFIG.actorRadius, p)) {
      return { kind: 'pallet', pallet: p, prompt: '放下木板' };
    }
  }
  if (actor.vaultCooldown <= 0) {
    for (const w of MAP.windows) {
      if (dist(actor.x, actor.y, w.cx, w.cy) <= 56) {
        return { kind: 'window', window: w, prompt: '翻越窗户' };
      }
    }
  }
  return null;
}

function getLocker(id) {
  return MAP.lockers.find(l => l.id === id) || null;
}

function pointInRectExpanded(x, y, r, pad = 0) {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

function hasLineOfSight(x1, y1, x2, y2) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.ceil(length / 9));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    for (const c of MAP.colliders) {
      if (pointInRectExpanded(x, y, c, 1.5)) return false;
    }
    for (const p of MAP.pallets) {
      if (p.state === 'dropped' && pointInRectExpanded(x, y, p, 1.5)) return false;
    }
  }
  return true;
}

function killerCanSeePoint(k, x, y, range = CONFIG.killerVisionRange) {
  const dx = x - k.x, dy = y - k.y;
  const d = Math.hypot(dx, dy);
  if (d > range) return false;
  if (!hasLineOfSight(k.x, k.y, x, y)) return false;
  if (d <= CONFIG.killerPeripheralRange) return true;
  const fx = k.facingX || 0, fy = k.facingY || 0;
  const fl = Math.hypot(fx, fy) || 1;
  const dot = (dx / d) * (fx / fl) + (dy / d) * (fy / fl);
  return dot >= CONFIG.killerVisionCos;
}

function killerCanSeeSurvivor(k, s, range = CONFIG.killerVisionRange) {
  if (!s || s.hiddenIn || s.health === 'downed') return false;
  return killerCanSeePoint(k, s.x, s.y, range);
}

function findInteractionContext(actor) {
  if (!actor || actor.health === 'downed' || actor.vault) return null;
  const target = findInteraction(actor);
  const locker = findLockerAction(actor);
  // 同时靠近机器/终端和柜子时，按距离取最近目标；平手时优先交互目标。
  if (target && locker) return target.d <= locker.d ? target : locker;
  return target || locker;
}

function findLockerAction(actor) {
  if (actor.health === 'downed' || actor.vault) return null;
  if (actor.hiddenIn) {
    const locker = getLocker(actor.hiddenIn);
    return locker ? { kind: 'exitLocker', locker, prompt: '离开柜子' } : null;
  }
  if (actor.action) return null;
  let best = null;
  for (const l of MAP.lockers) {
    if (l.occupantId) continue;
    const d = dist(actor.x, actor.y, l.fx, l.fy);
    if (d <= CONFIG.interactRadius + 4 && (!best || d < best.d)) {
      best = { d, kind: 'enterLocker', lockerId: l.id, locker: l, duration: CONFIG.lockerEnterSec, prompt: `躲入柜子 ${l.id}` };
    }
  }
  return best;
}

function enterLocker(actor, locker) {
  if (!actor || actor.role !== 'detective' || actor.hiddenIn || actor.health === 'downed') return false;
  if (!locker || locker.occupantId) return false;
  cancelAction(actor);
  locker.occupantId = actor.id;
  actor.hiddenIn = locker.id;
  actor.x = locker.fx;
  actor.y = locker.fy;
  actor.path = [];
  actor.action = null;
  game.stats.lockerHides++;
  if (actor.ai) actor.ai.hideUntil = game.elapsed + CONFIG.lockerBotHoldSec;

  const k = game.killer;
  if (k && k.stunUntil <= game.elapsed &&
      killerCanSeePoint(k, locker.fx, locker.fy, CONFIG.lockerWitnessRange)) {
    locker.witnessUntil = game.elapsed + CONFIG.lockerWitnessMemorySec;
    k.knownLockerId = locker.id;
    k.targetId = actor.id;
    k.lastKnown = { x: locker.fx, y: locker.fy, until: locker.witnessUntil };
    game.stats.witnessedEntries++;
    if (actor.isPlayer) {
      showToast('污身看见你进柜了！', '它会直接过来开柜；被拽出时会吃一次伤害。', 'bad', 3600);
    } else if (typeof showToast === 'function') {
      showToast(`${actor.name} 当面进柜被发现`, '污身正在逼近对应柜子。', 'bad', 2400);
    }
    AudioSys.abnormal();
  }
  return true;
}

function exitLocker(actor, forced = false) {
  if (!actor?.hiddenIn) return false;
  const locker = getLocker(actor.hiddenIn);
  actor.hiddenIn = null;
  actor.path = [];
  actor.action = null;
  if (locker) {
    if (locker.occupantId === actor.id) locker.occupantId = null;
    actor.x = locker.fx;
    actor.y = locker.fy;
    if (forced) {
      locker.witnessUntil = 0;
      if (game.killer.knownLockerId === locker.id) game.killer.knownLockerId = null;
    }
  }
  return true;
}

function startKillerLockerAction(killer, locker, emptySearch = false) {
  const witnessed = locker.witnessUntil > game.elapsed;
  const duration = emptySearch
    ? CONFIG.lockerSearchSec * .72
    : witnessed ? CONFIG.lockerGrabWitnessedSec : CONFIG.lockerSearchSec;
  startChannel(killer, {
    kind: emptySearch ? 'searchLocker' : 'pullLocker',
    lockerId: locker.id,
    duration
  }, false, { witnessed });
}

function startChannel(actor, target, hold = false, extra = {}) {
  if (!target || target.duration == null) return false;
  if (target.kind === 'decode' && target.archiveId) {
    if (hasOtherDecoder(target.archiveId, actor)) return false;
  }
  let duration = target.duration;
  if (target.kind === 'decode' && target.archiveId && game.archives[target.archiveId]) {
    const progress = game.archives[target.archiveId].decodeProgress || 0;
    // 公共进度已经存在的部分不重复修；只补剩余时间。
    duration = Math.max(.01, CONFIG.decodeTimeSec - progress);
  }
  actor.action = {
    type: target.kind,
    archiveId: target.archiveId || null,
    terminalId: target.terminalId || null,
    palletId: target.palletId || null,
    lockerId: target.lockerId || null,
    diskId: actor.diskId,
    side: extra.side || null,
    mode: extra.mode || null,
    elapsed: 0,
    duration,
    hold,
    tick: 0,
    hitApplied: false,
    witnessed: !!extra.witnessed,
    startedMoving: false
  };
  return true;
}

function cancelAction(actor, reason = '') {
  if (!actor.action) return;
  if (actor.isPlayer && actor.action.type === 'submit' && game.modal === 'submit' && typeof closeModals === 'function') {
    closeModals();
  }
  actor.action = null;
  if (reason && actor.isPlayer) addEvent(reason);
}

function pickupDisk(actor, disk) {
  if (!disk || actor.diskId || actor.health === 'downed') return false;
  if (disk.state !== 'on_machine' && disk.state !== 'dropped') return false;
  disk.state = 'carried';
  disk.carrierId = actor.id;
  actor.diskId = disk.archiveId;
  disk.x = actor.x; disk.y = actor.y;
  if (actor.isPlayer) AudioSys.pickup();
  return true;
}

function dropCarriedDisk(actor) {
  const disk = getCarriedDisk(actor);
  if (!disk) return;
  cancelAction(actor);
  disk.state = 'dropped';
  disk.carrierId = null;
  disk.x = clamp(actor.x + actor.facingX * 22, 40, CONFIG.world.w - 40);
  disk.y = clamp(actor.y + actor.facingY * 22, 40, CONFIG.world.h - 40);
  actor.diskId = null;
  if (actor.isPlayer) {
    AudioSys.drop();
    showToast(`档案 ${disk.archiveId} 的 U 盘已落地`, '队友或恶灵都能接触它；恶灵可开始毁盘。', 'info', 2400);
  }
}

function validateAction(a, actor) {
  if (actor.health === 'downed') return false;
  if (a.type === 'decode') {
    const ar = game.archives[a.archiveId], pos = MAP.machines[a.archiveId];
    return ar && !ar.decoded && !hasOtherDecoder(a.archiveId, actor) &&
      dist(actor.x, actor.y, pos.x, pos.y) <= CONFIG.interactRadius + 14;
  }
  if (a.type === 'reexport') {
    const ar = game.archives[a.archiveId], pos = MAP.machines[a.archiveId];
    return ar?.needsReexport && !game.disks[a.archiveId] && dist(actor.x, actor.y, pos.x, pos.y) <= CONFIG.interactRadius + 14;
  }
  if (a.type === 'verify') {
    const t = MAP.verifyTerminals.find(x => x.id === a.terminalId);
    const d = getCarriedDisk(actor);
    return t && d && d.archiveId === a.archiveId && dist(actor.x, actor.y, t.x, t.y) <= CONFIG.interactRadius + 14;
  }
  if (a.type === 'submit') {
    const t = MAP.submitTerminals.find(x => x.id === a.terminalId);
    const d = getCarriedDisk(actor);
    return t && d && d.archiveId === a.archiveId && dist(actor.x, actor.y, t.x, t.y) <= CONFIG.interactRadius + 14;
  }
  if (a.type === 'destroy') {
    const d = game.disks[a.archiveId];
    return d && d.state === 'dropped' && dist(actor.x, actor.y, d.x, d.y) <= CONFIG.interactRadius + 8;
  }
  if (a.type === 'rewrite') {
    const t = MAP.verifyTerminals.find(x => x.id === a.terminalId);
    return t && dist(actor.x, actor.y, t.x, t.y) <= CONFIG.interactRadius + 8;
  }
  if (a.type === 'breakPallet') {
    const p = MAP.pallets.find(x => x.id === a.palletId);
    return p && p.state === 'dropped' && dist(actor.x, actor.y, p.cx, p.cy) <= CONFIG.interactRadius + 8;
  }
  if (a.type === 'enterLocker') {
    const l = getLocker(a.lockerId);
    return l && !l.occupantId && dist(actor.x, actor.y, l.fx, l.fy) <= CONFIG.interactRadius + 14;
  }
  if (a.type === 'pullLocker' || a.type === 'searchLocker') {
    const l = getLocker(a.lockerId);
    return l && dist(actor.x, actor.y, l.fx, l.fy) <= CONFIG.lockerPullRange + 18;
  }
  if (a.type === 'attack') return true;
  return false;
}

function updateVault(actor, dt) {
  actor.vaultCooldown = Math.max(0, actor.vaultCooldown - dt);
  const v = actor.vault;
  if (!v) return false;
  v.t += dt;
  const ratio = clamp(v.t / v.duration, 0, 1);
  const ease = ratio < .5 ? 2 * ratio * ratio : 1 - Math.pow(-2 * ratio + 2, 2) / 2;
  actor.x = v.fx + (v.tx - v.fx) * ease;
  actor.y = v.fy + (v.ty - v.fy) * ease;
  if (ratio >= 1) {
    actor.x = v.tx; actor.y = v.ty;
    actor.vault = null;
    actor.vaultCooldown = CONFIG.vaultCooldownSec;
  }
  return true;
}

function tryVault(actor, windowOverride = null) {
  let w = windowOverride;
  if (!w) {
    const board = findBoardAction(actor);
    if (!board || board.kind !== 'window') return false;
    w = board.window;
  }
  if (actor.vaultCooldown > 0) return false;
  // 侦探 Bot 对同一扇窗有短时“防打转”限制，避免在追逃中反复翻同一扇窗。
  if (actor.role === 'detective' && actor.ai && actor.lastVaultId === w.id &&
      game.elapsed - (actor.lastVaultAt ?? -99) < 2.4) return false;
  const duration = actor.role === 'killer' ? CONFIG.vaultKillerSec : CONFIG.vaultSurvivorSec;
  let tx = actor.x, ty = actor.y;
  const r = actor.r || CONFIG.actorRadius;
  if (w.orient === 'h') {
    // 从墙的一侧翻到另一侧：上方(y 更小)起跳时落点在下方，符号必须取反。
    const dir = actor.y < w.cy ? 1 : -1;
    ty = w.cy + dir * (w.h / 2 + r + 8);
    tx = clamp(actor.x, w.x + 10, w.x + w.w - 10);
  } else {
    const dir = actor.x < w.cx ? 1 : -1;
    tx = w.cx + dir * (w.w / 2 + r + 8);
    ty = clamp(actor.y, w.y + 10, w.y + w.h - 10);
  }
  actor.vault = { fx: actor.x, fy: actor.y, tx, ty, t: 0, duration, windowId: w.id };
  actor.lastVaultId = w.id;
  actor.lastVaultAt = game.elapsed;
  actor.path = [];
  game.stats.vaults++;
  if (actor.isPlayer) AudioSys.click();
  return true;
}

function tryDropPallet(actor) {
  const board = findBoardAction(actor);
  if (!board || board.kind !== 'pallet') return false;
  const p = board.pallet;
  // 站在木板格里时先走开；否则木板落下会把放置者自己困住。
  if (circleRectHit(actor.x, actor.y, actor.r || CONFIG.actorRadius, p)) return false;
  p.state = 'dropped';
  PathGrid.rebuild();
  game.stats.palletsDropped++;
  AudioSys.pallet();
  const k = game.killer;
  if (k.stunUntil <= game.elapsed && dist(k.x, k.y, p.cx, p.cy) <= 92) {
    k.stunUntil = game.elapsed + CONFIG.palletStunSec;
    k.action = null;
    k.path = [];
    if (actor.isPlayer) showToast('木板命中污身！', '它被短暂眩晕，立刻转点或继续提交。', 'good', 2600);
  } else if (actor.isPlayer) {
    showToast('木板已放下', '污身需要时间破板。', 'info', 2000);
  }
  return true;
}

function startKillerBreak(killer, pallet) {
  startChannel(killer, {
    kind: 'breakPallet', palletId: pallet.id, duration: CONFIG.palletBreakSec
  }, false);
}

function startKillerDestroy(killer, disk) {
  startChannel(killer, {
    kind: 'destroy', archiveId: disk.archiveId, duration: CONFIG.destroyDiskSec
  }, false);
}

function startKillerRewrite(killer, terminal, mode) {
  if (!terminal || !['normal_trap', 'reverse'].includes(mode)) return false;
  startChannel(killer, {
    kind: 'rewrite', terminalId: terminal.id, duration: CONFIG.rewriteTimeSec
  }, false, { mode });
  return true;
}

function damageSurvivor(survivor) {
  if (survivor.role !== 'detective' || survivor.health === 'downed') return;
  if (isInGuest(survivor.x, survivor.y, 2)) return;
  if (game.elapsed < survivor.invulnUntil) return;
  if (survivor.vault || survivor.hiddenIn) return;

  AudioSys.hit();
  game.stats.attacks++;
  if (survivor.isPlayer && typeof flashDamage === 'function') flashDamage();

  cancelAction(survivor);
  if (survivor.health === 'healthy') {
    survivor.health = 'injured';
    if (survivor.isPlayer) showToast('第一刀：受伤', '再被命中就会倒地并掉落 U 盘。', 'bad', 2600);
  } else {
    survivor.health = 'downed';
    survivor.downTimer = CONFIG.reviveDelaySec;
    game.stats.downs++;
    cancelAction(survivor);
    const disk = getCarriedDisk(survivor);
    if (disk) {
      disk.state = 'dropped';
      disk.carrierId = null;
      disk.x = survivor.x; disk.y = survivor.y;
      survivor.diskId = null;
    }
    survivor.path = [];
    if (survivor.isPlayer) {
      showToast('你已倒地，U 盘掉落', `${CONFIG.reviveDelaySec} 秒后在客房满状态复活；掉落盘不会自动回房。`, 'bad', 4200);
    } else if (typeof showToast === 'function') {
      showToast(`${survivor.name} 倒地`, '掉落 U 盘仍可被队友抢回。', 'bad', 2400);
    }
  }
}

function updateDowned(s, dt) {
  if (s.health !== 'downed') return;
  s.downTimer -= dt;
  if (s.downTimer <= 0) {
    const idx = game.survivors.indexOf(s);
    const points = [MAP.spawn, { x: 120, y: 610 }, { x: 190, y: 620 }, { x: 250, y: 610 }];
    const p = points[idx] || MAP.spawn;
    s.x = p.x; s.y = p.y;
    s.health = 'healthy';
    s.downTimer = 0;
    s.wasInGuest = true;
    s.invulnUntil = 0;
    s.action = null; s.vault = null; s.path = [];
    if (s.isPlayer) showToast('已在客房复活', '离开客房后有 1 秒保护；U 盘仍留在原地。', 'good', 3200);
  }
}

function resolveSubmit(actor, archiveId, selectedSide) {
  const disk = getCarriedDisk(actor);
  const ar = game.archives[archiveId];
  if (actor.isPlayer && typeof closeModals === 'function') closeModals();
  actor.action = null;
  if (!disk || !ar) return;

  const correct = selectedSide === ar.truthSide;
  // 只记录人类玩家面对异常结果时的历史倾向，恶灵据此选择下一次改写方式。
  // 不论这次提交正确与否都记录，避免 AI 只学习错误样本。
  if (actor.isPlayer && disk.lastState === 'abnormal' && disk.lastRecommended) {
    if (selectedSide === disk.lastRecommended) game.aiMind.humanTrust++;
    else game.aiMind.humanFlip++;
  }
  game.disks[archiveId] = null;
  actor.diskId = null;
  actor.ai && (actor.ai.choice = null);

  if (correct) {
    ar.completed = true;
    ar.needsReexport = false;
    ar.decodeProgress = CONFIG.decodeTimeSec;
    if (!game.correctIds.includes(archiveId)) game.correctIds.push(archiveId);
    game.correctCount = game.correctIds.length;
    AudioSys.correct();
    if (actor.isPlayer) {
      showToast(`档案 ${archiveId} 定稿正确`, `${game.correctCount}/${CONFIG.requiredCorrect} 份真稿。`, 'gold', 3000);
    } else {
      showToast(`${actor.name} 提交了 ${archiveId} 真稿`, `${game.correctCount}/${CONFIG.requiredCorrect}。`, 'gold', 2600);
    }
    if (game.correctCount >= CONFIG.requiredCorrect) endMatch('detective');
  } else {
    ar.needsReexport = true;
    game.timeLeft -= CONFIG.wrongSubmitPenaltySec;
    game.stats.wrongSubmits++;
    AudioSys.wrong();
    if (actor.isPlayer) {
      showToast(`档案 ${archiveId} 是伪稿`, `扣 ${CONFIG.wrongSubmitPenaltySec} 秒，必须回原机重新导出。`, 'bad', 4300);
    } else {
      showToast(`${actor.name} 错交 ${archiveId}`, `扣 ${CONFIG.wrongSubmitPenaltySec} 秒，正在重新评估。`, 'bad', 3000);
    }
    if (game.timeLeft <= 0) endMatch('killer');
  }
}

function completeAction(actor) {
  const a = actor.action;
  if (!a) return;
  actor.action = null;

  if (a.type === 'decode') {
    const ar = game.archives[a.archiveId];
    ar.decoded = true; ar.decodeProgress = CONFIG.decodeTimeSec; ar.needsReexport = false;
    const p = MAP.machines[a.archiveId];
    game.disks[a.archiveId] = makeDisk(a.archiveId, 'on_machine', p.x, p.y - 36);
    game.stats.decodeCompleted++;
    AudioSys.done();
    if (actor.isPlayer) showToast(`档案 ${a.archiveId} 破译完成`, '机器已弹出 U 盘。', 'good');
  }

  if (a.type === 'reexport') {
    const ar = game.archives[a.archiveId];
    ar.needsReexport = false;
    const p = MAP.machines[a.archiveId];
    game.disks[a.archiveId] = makeDisk(a.archiveId, 'on_machine', p.x, p.y - 36);
    game.stats.reexports++;
    AudioSys.done();
    if (actor.isPlayer) showToast(`档案 ${a.archiveId} 重新导出完成`, '新 U 盘在原机器上。', 'good', 2400);
  }

  if (a.type === 'verify') {
    const disk = game.disks[a.diskId];
    const ar = game.archives[a.archiveId];
    const terminal = MAP.verifyTerminals.find(t => t.id === a.terminalId);
    if (!disk || !ar || !terminal) return;
    const result = resolveVerifyResult(ar.id, terminal.id);
    disk.verifyCount++;
    disk.lastState = result.displayState;
    disk.lastRecommended = result.recommended;
    game.stats.verifyCount++;
    terminal.lastState = result.displayState;
    // 不把“待生效改写”直接显示在场景里；只在校验出结果后短暂显示异常/正常。
    terminal.altered = false;
    terminal.floatText = result.displayState === 'abnormal' ? '异常' : '正常';
    terminal.floatUntil = game.elapsed + 2.8;
    if (result.displayState === 'abnormal') AudioSys.abnormal();
    else AudioSys.normal();
    const visibleResult = { recommended: result.recommended, displayState: result.displayState };
    if (actor.isPlayer) {
      openVerifyModal({ ...visibleResult, archiveId: ar.id }, terminal.id);
    } else if (typeof decideBotVerify === 'function') {
      decideBotVerify(actor, visibleResult, disk);
    }
  }

  if (a.type === 'rewrite') {
    const terminal = MAP.verifyTerminals.find(t => t.id === a.terminalId);
    if (terminal) {
      game.pendingRewrite = { terminalId: terminal.id, mode: a.mode === 'reverse' ? 'reverse' : 'normal_trap' };
      game.stats.rewrites++;
      if (game.debug) addEvent(`污身在 ${terminal.id} 留下了一次改写`);
    }
  }

  if (a.type === 'submit') resolveSubmit(actor, a.archiveId, a.side);

  if (a.type === 'destroy') {
    const id = a.archiveId;
    const disk = game.disks[id];
    if (disk && disk.state === 'dropped') {
      game.disks[id] = null;
      game.archives[id].needsReexport = true;
      game.stats.destroyedDisks++;
      AudioSys.wrong();
      if (actor.isPlayer) showToast('毁盘完成', '档案仍在，需要回原机重导。', 'bad');
    }
  }

  if (a.type === 'breakPallet') {
    const p = MAP.pallets.find(x => x.id === a.palletId);
    if (p && p.state === 'dropped') {
      p.state = 'broken';
      PathGrid.rebuild();
      game.stats.palletsBroken++;
      AudioSys.pallet();
    }
  }

  if (a.type === 'enterLocker') {
    const locker = getLocker(a.lockerId);
    if (locker && !locker.occupantId) enterLocker(actor, locker);
  }

  if (a.type === 'pullLocker' || a.type === 'searchLocker') {
    const locker = getLocker(a.lockerId);
    if (locker) {
      const occupant = locker.occupantId ? getSurvivor(locker.occupantId) : null;
      if (a.type === 'pullLocker' && occupant?.hiddenIn === locker.id) {
        exitLocker(occupant, true);
        game.stats.lockerPulls++;
        AudioSys.hit();
        if (occupant.isPlayer) {
          showToast('你被从柜子里拽了出来！', '当面进柜被目击，污身直接完成开柜攻击。', 'bad', 3600);
        } else {
          showToast(`${occupant.name} 被拽出柜子`, '躲藏没有摆脱已经看见落点的污身。', 'bad', 2600);
        }
        damageSurvivor(occupant);
      }
      locker.witnessUntil = 0;
      locker.lastSearchAt = game.elapsed;
      if (game.killer.knownLockerId === locker.id) game.killer.knownLockerId = null;
      if (game.killer.lastKnown && dist(game.killer.lastKnown.x, game.killer.lastKnown.y, locker.fx, locker.fy) < 40) {
        game.killer.lastKnown = null;
      }
    }
  }
}

function updateAction(actor, dt) {
  const a = actor.action;
  if (!a) return;
  if (a.hold && !Input.eHeld) { cancelAction(actor); return; }
  if (!validateAction(a, actor)) { cancelAction(actor); return; }

  a.elapsed += dt;
  a.tick -= dt;
  if (['decode', 'reexport', 'verify', 'destroy', 'breakPallet', 'enterLocker', 'pullLocker', 'searchLocker'].includes(a.type) && a.tick <= 0) {
    AudioSys.tick(); a.tick = .45;
  }
  if (a.type === 'decode') {
    const ar = game.archives[a.archiveId];
    ar.decodeProgress = Math.min(CONFIG.decodeTimeSec, ar.decodeProgress + dt);
    if (ar.decodeProgress >= CONFIG.decodeTimeSec - 1e-6) {
      completeAction(actor);
      return;
    }
  }
  if (a.type === 'attack' && !a.hitApplied && a.elapsed >= CONFIG.attackWindupSec) {
    a.hitApplied = true;
    const k = game.killer;
    let best = null, bd = CONFIG.attackRange;
    for (const s of game.survivors) {
      if (s.health === 'downed' || s.vault || s.hiddenIn) continue;
      if (isInGuest(s.x, s.y, 2) || game.elapsed < s.invulnUntil) continue;
      const d = dist(k.x, k.y, s.x, s.y);
      if (d < bd) { bd = d; best = s; }
    }
    if (best) damageSurvivor(best);
  }
  if (a.elapsed >= a.duration) completeAction(actor);
}

function beginPlayerSubmit(side) {
  const p = game.survivors[0];
  if (game.modal !== 'submit' || p.action) return;
  const { terminalId, archiveId } = game.submit;
  p.action = {
    type: 'submit', terminalId, archiveId, diskId: p.diskId, side,
    elapsed: 0, duration: CONFIG.submitTimeSec, hold: false, tick: 0, hitApplied: false
  };
  AudioSys.click();
}

function pressPlayerInteract() {
  const p = game.survivors[0];
  if (game.phase !== 'playing' || game.modal || p.health === 'downed') return;

  if (p.hiddenIn) {
    exitLocker(p);
    AudioSys.click();
    return;
  }
  if (p.action) {
    // 再次按 E（或触屏主按钮）可以主动中断当前读条。
    if (CANCELABLE_ACTION_TYPES.includes(p.action.type)) {
      cancelAction(p, '你停止了当前读条。');
      AudioSys.click();
    }
    return;
  }

  const context = findInteractionContext(p);
  if (!context) return;
  if (context.kind === 'exitLocker') exitLocker(p);
  else if (context.kind === 'enterLocker') startChannel(p, context, false);
  else if (context.kind === 'pickup') pickupDisk(p, context.disk);
  else if (context.kind === 'submit') openSubmitModal(context.terminalId, context.archiveId);
  else startChannel(p, context, false);
  if (p.action) p.action.startedMoving = getPlayerMoveInput().moving;
  AudioSys.click();
}
