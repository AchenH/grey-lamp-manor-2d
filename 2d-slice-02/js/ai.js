'use strict';

function pathCrossesWindow(actor, w) {
  const side = p => w.orient === 'h' ? p.y - w.cy : p.x - w.cx;
  const actorSide = Math.sign(side(actor));
  if (actorSide === 0) return true;
  // 只有路径后方的路点确实穿过窗墙时才翻窗，避免路过窗户被反复吸过去。
  return actor.path.slice(0, 5).some(p => {
    const s = Math.sign(side(p));
    return s !== 0 && s !== actorSide;
  });
}

function findPathVault(actor) {
  if (actor.vaultCooldown > 0) return null;
  let best = null;
  for (const w of MAP.windows) {
    if (actor.role === 'detective' && actor.ai && actor.lastVaultId === w.id &&
        game.elapsed - (actor.lastVaultAt ?? -99) < 2.4) continue;
    const d = dist(actor.x, actor.y, w.cx, w.cy);
    if (d > 56 || !pathCrossesWindow(actor, w)) continue;
    if (!best || d < best.d) best = { kind: 'window', window: w, d };
  }
  return best;
}

function followPath(actor, dt, speed) {
  if (actor.vault) return updateVault(actor, dt);
  if (!actor.path || !actor.path.length) return false;
  const wp = actor.path[0];
  if (dist(actor.x, actor.y, wp.x, wp.y) < 22) actor.path.shift();
  if (!actor.path.length) return false;

  const target = actor.path[0];
  const dx = target.x - actor.x, dy = target.y - actor.y;

  // 寻路网格允许穿过窗户；只对真正穿过窗墙的路径执行翻窗。
  const vault = findPathVault(actor);
  if (vault) {
    tryVault(actor, vault.window);
    return true;
  }

  return moveActor(actor, dx, dy, speed, dt);
}

function pathTo(actor, x, y) {
  const path = PathGrid.findPath(actor.x, actor.y, x, y);
  actor.path = path || [];
  actor.repath = CONFIG.botRepathSec + Math.random() * .25;
  return actor.path.length > 0;
}

function nearestInteractionObject(actor, kinds) {
  let best = null;
  for (const target of kinds) {
    const d = dist(actor.x, actor.y, target.x, target.y);
    if (!best || d < best.d) best = { d, ...target };
  }
  return best;
}

function chooseRewriteMode() {
  const mind = game.aiMind || { humanTrust: 0, humanFlip: 0 };
  if (mind.humanTrust + mind.humanFlip < 2) {
    return Math.random() < .5 ? 'normal_trap' : 'reverse';
  }
  if (mind.humanTrust > mind.humanFlip) return 'reverse';
  if (mind.humanFlip > mind.humanTrust) return 'normal_trap';
  return Math.random() < .5 ? 'normal_trap' : 'reverse';
}

function killerRewriteOpportunity(k) {
  if (!k || k.vault || k.stunUntil > game.elapsed) return null;
  if (game.survivors.some(s => s.health !== 'downed' && !s.hiddenIn && !isInGuest(s.x, s.y, 2) &&
      dist(k.x, k.y, s.x, s.y) <= CONFIG.attackRange + 12)) return null;

  const activeVerify = game.survivors.find(s => s.health !== 'downed' && s.action?.type === 'verify');
  if (activeVerify) {
    const terminal = MAP.verifyTerminals.find(t => t.id === activeVerify.action.terminalId);
    if (!terminal) return null;
    // 同一终端已有待生效改写时，重复改写只会浪费读条。
    if (game.pendingRewrite?.terminalId === terminal.id) return null;
    return dist(k.x, k.y, terminal.x, terminal.y) <= 360 ? terminal : null;
  }

  if (game.pendingRewrite) return null;
  let best = null, bestKillerDist = 300;
  for (const s of game.survivors) {
    if (s.health === 'downed' || s.hiddenIn || !s.diskId) continue;
    if (s.action && s.action.type !== 'verify') continue;
    for (const terminal of MAP.verifyTerminals) {
      const ds = dist(s.x, s.y, terminal.x, terminal.y);
      const dk = dist(k.x, k.y, terminal.x, terminal.y);
      if (ds <= 155 && dk <= 300 && dk < bestKillerDist) {
        best = terminal;
        bestKillerDist = dk;
      }
    }
  }
  return best;
}

function decideBotVerify(s, result, disk) {
  const policy = s.ai.policy;
  if (policy === 'checker' && result.displayState === 'abnormal' && disk.verifyCount < 2) {
    disk.aiChoice = null;
    s.ai.verifyCount = disk.verifyCount;
    return;
  }
  if (result.displayState === 'normal') {
    disk.aiChoice = result.recommended;
  } else if (policy === 'trust') {
    disk.aiChoice = result.recommended;
  } else {
    // anti 与 checker 复核后都采用“异常时反选”的简单策略。
    disk.aiChoice = oppositeSide(result.recommended);
  }
  s.ai.choice = disk.aiChoice;
}

function botFleeGoal(s) {
  const k = game.killer;
  let best = MAP.fleeNodes[0], bestScore = -Infinity;
  for (const n of MAP.fleeNodes) {
    const dk = dist(k.x, k.y, n.x, n.y);
    const ds = dist(s.x, s.y, n.x, n.y);
    const score = dk * 1.4 - ds * .25 + Math.random() * 30;
    if (score > bestScore) { bestScore = score; best = n; }
  }
  return best;
}

function updateDetectiveAI(s, dt) {
  s.vaultCooldown = Math.max(0, (s.vaultCooldown || 0) - dt);
  if (s.health === 'downed') { updateDowned(s, dt); return; }
  if (s.vault) { updateVault(s, dt); return; }

  const k = game.killer;
  if (s.hiddenIn) {
    const locker = getLocker(s.hiddenIn);
    const kd = locker ? dist(s.x, s.y, k.x, k.y) : 999;
    const searched = k.action?.lockerId === s.hiddenIn;
    if (locker && !searched && k.stunUntil <= game.elapsed &&
        kd > CONFIG.botSafeRadius && game.elapsed >= (s.ai.hideUntil || 0)) {
      exitLocker(s);
    }
    return;
  }

  const kd = dist(s.x, s.y, k.x, k.y);
  const killerActive = k.stunUntil <= game.elapsed;
  const threatened = killerActive && kd < CONFIG.botDangerRadius;

  if (s.action) {
    const interruptible = ['decode', 'reexport', 'verify'].includes(s.action.type);
    if (threatened && interruptible && kd < 165) cancelAction(s, '恶灵接近，Bot 中断读条逃跑。');
    else { updateAction(s, dt); return; }
  }

  // 板窗博弈：逃跑时优先放板/翻窗。
  if (threatened) {
    const board = findBoardAction(s);
    if (board?.kind === 'pallet' && kd < 145) { tryDropPallet(s); return; }
    // 允许翻窗脱身，但同一扇窗有防打转冷却；失败时继续正常逃跑寻路。
    if (board?.kind === 'window' && kd < 230 && tryVault(s, board.window)) return;
  }

  s.repath -= dt;
  s.ai.decisionTimer -= dt;
  const disk = getCarriedDisk(s);

  if (threatened) {
    s.ai.state = 'flee';
    s.ai.targetKey = 'flee';

    // Bot 不用柜子躲藏：柜子留给人类玩家。AI 直接拉开距离更稳定。
    if (s.repath <= 0 || !s.path.length) {
      const stale = game.elapsed >= (s.ai.fleeUntil || 0);
      const targetByKiller = s.ai.fleeGoal &&
        dist(k.x, k.y, s.ai.fleeGoal.x, s.ai.fleeGoal.y) < 150;
      if (!s.ai.fleeGoal || stale || targetByKiller ||
          dist(s.x, s.y, s.ai.fleeGoal.x, s.ai.fleeGoal.y) < 45) {
        s.ai.fleeGoal = botFleeGoal(s);
        s.ai.fleeUntil = game.elapsed + 1.8;
      }
      pathTo(s, s.ai.fleeGoal.x, s.ai.fleeGoal.y);
    }
    followPath(s, dt, CONFIG.detectiveSpeed * 1.03);
    return;
  }

  if (s.ai.state === 'flee' && kd > CONFIG.botSafeRadius) s.ai.state = 'idle';

  // 携带 U 盘：校验后定稿。
  if (disk) {
    const needsVerify = !disk.aiChoice && (
      disk.verifyCount === 0 ||
      (s.ai.policy === 'checker' && disk.lastState === 'abnormal' && disk.verifyCount < 2)
    );
    if (needsVerify) {
      s.ai.targetKey = `verify:${disk.archiveId}`;
      const terminals = MAP.verifyTerminals.map(t => ({ x: t.x, y: t.y, id: t.id, terminalId: t.id, duration: CONFIG.verifyTimeSec, kind: 'verify', archiveId: disk.archiveId }));
      const t = nearestInteractionObject(s, terminals);
      if (t.d <= CONFIG.interactRadius + 8) {
        startChannel(s, t, false);
      } else if (s.repath <= 0 || !s.path.length) {
        pathTo(s, t.x, t.y);
      }
      followPath(s, dt, CONFIG.detectiveSpeed);
      return;
    }

    if (!disk.aiChoice) {
      // anti 策略或复核结束后直接选择。
      disk.aiChoice = disk.lastRecommended
        ? (disk.lastState === 'abnormal' ? oppositeSide(disk.lastRecommended) : disk.lastRecommended)
        : (Math.random() < .5 ? 'JIA' : 'YI');
    }

    s.ai.targetKey = `submit:${disk.archiveId}`;
    const terminals = MAP.submitTerminals.map(t => ({ x: t.x, y: t.y, id: t.id, terminalId: t.id, duration: CONFIG.submitTimeSec, kind: 'submit', archiveId: disk.archiveId }));
    const t = nearestInteractionObject(s, terminals);
    if (t.d <= CONFIG.interactRadius + 8) {
      startChannel(s, t, false, { side: disk.aiChoice });
    } else if (s.repath <= 0 || !s.path.length) {
      pathTo(s, t.x, t.y);
    }
    followPath(s, dt, CONFIG.detectiveSpeed);
    return;
  }

  // 无盘：落地盘 > 机上盘/重导 > 破译。
  const dropped = Object.values(game.disks)
    .filter(d => d && d.state === 'dropped')
    .map(d => ({ x: d.x, y: d.y, id: d.archiveId, kind: 'pickup', disk: d }))
    .sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y))[0];

  if (dropped) {
    s.ai.targetKey = `dropped:${dropped.id}`;
    if (dist(s.x, s.y, dropped.x, dropped.y) <= CONFIG.interactRadius) pickupDisk(s, dropped.disk);
    else {
      if (s.repath <= 0 || !s.path.length) pathTo(s, dropped.x, dropped.y);
      followPath(s, dt, CONFIG.detectiveSpeed);
    }
    return;
  }

  const machineTargets = [];
  for (const id of CONFIG.archiveIds) {
    const a = game.archives[id];
    const p = MAP.machines[id];
    const d = game.disks[id];
    if (a.completed) continue;
    if (d && d.state === 'on_machine') {
      machineTargets.push({ x: p.x, y: p.y - 24, id, kind: 'pickup', disk: d, priority: 0 });
    } else if (a.needsReexport && !d) {
      machineTargets.push({ x: p.x, y: p.y, id, kind: 'reexport', archiveId: id, duration: CONFIG.reexportTimeSec, priority: 1 });
    } else if (!a.decoded) {
      machineTargets.push({ x: p.x, y: p.y, id, kind: 'decode', archiveId: id, duration: CONFIG.decodeTimeSec, priority: 2 + a.decodeProgress / CONFIG.decodeTimeSec });
    }
  }
  for (const t of machineTargets) {
    t.occupied = game.survivors.some(o => o !== s && (
      o.action?.archiveId === t.id || o.ai?.targetKey === `machine:${t.id}`
    ));
  }
  machineTargets.sort((a, b) => {
    const da = dist(s.x, s.y, a.x, a.y) - a.priority * 35 + (a.occupied ? 430 : 0);
    const db = dist(s.x, s.y, b.x, b.y) - b.priority * 35 + (b.occupied ? 430 : 0);
    return da - db;
  });
  const target = machineTargets[0];
  if (!target) return;
  s.ai.targetKey = `machine:${target.id}`;

  if (dist(s.x, s.y, target.x, target.y) <= CONFIG.interactRadius + 6) {
    if (target.kind === 'pickup') pickupDisk(s, target.disk);
    else if (!s.action) startChannel(s, target, false);
  } else {
    if (s.repath <= 0 || !s.path.length) pathTo(s, target.x, target.y);
    followPath(s, dt, CONFIG.detectiveSpeed);
  }
}

function updateKillerAI(dt) {
  const k = game.killer;
  k.attackCooldown = Math.max(0, k.attackCooldown - dt);
  k.vaultCooldown = Math.max(0, (k.vaultCooldown || 0) - dt);
  if (k.vault) { updateVault(k, dt); return; }
  if (k.stunUntil > game.elapsed) return;
  if (k.action) { updateAction(k, dt); return; }

  // 近身木板优先破坏。
  for (const p of MAP.pallets) {
    if (p.state === 'dropped' && dist(k.x, k.y, p.cx, p.cy) < 62) {
      startKillerBreak(k, p);
      return;
    }
  }

  // 主动改写：优先干扰正在进行的校验，或在携带者贴近终端时提前布下陷阱。
  const rewriteTerminal = killerRewriteOpportunity(k);
  if (rewriteTerminal) {
    if (dist(k.x, k.y, rewriteTerminal.x, rewriteTerminal.y) <= CONFIG.interactRadius + 8) {
      startKillerRewrite(k, rewriteTerminal, chooseRewriteMode());
      k.path = [];
      return;
    }
    k.repath -= dt;
    if (k.repath <= 0 || !k.path.length) pathTo(k, rewriteTerminal.x, rewriteTerminal.y);
    followPath(k, dt, CONFIG.killerSpeed);
    return;
  }

  // 被目击的柜子：保留明确记忆并直接开柜；路过贴脸的藏人柜也会搜查。
  let alertLocker = MAP.lockers.find(l =>
    l.id === k.knownLockerId && l.witnessUntil > game.elapsed
  ) || MAP.lockers.find(l => l.witnessUntil > game.elapsed);
  if (alertLocker && alertLocker.witnessUntil <= game.elapsed) {
    alertLocker = null;
    k.knownLockerId = null;
  }

  const adjacentOccupied = MAP.lockers
    .filter(l => l.occupantId && dist(k.x, k.y, l.fx, l.fy) <= CONFIG.lockerSearchRange)
    .sort((a, b) => dist(k.x, k.y, a.fx, a.fy) - dist(k.x, k.y, b.fx, b.fy))[0];

  const lockerGoal = alertLocker || adjacentOccupied;
  if (lockerGoal) {
    const d = dist(k.x, k.y, lockerGoal.fx, lockerGoal.fy);
    k.facingX = Math.sign(lockerGoal.fx - k.x) || k.facingX;
    k.facingY = Math.sign(lockerGoal.fy - k.y) || k.facingY;
    if (d <= CONFIG.lockerPullRange) {
      const emptySearch = !lockerGoal.occupantId;
      startKillerLockerAction(k, lockerGoal, emptySearch);
      k.path = [];
      return;
    }
    k.repath -= dt;
    if (k.repath <= 0 || !k.path.length) pathTo(k, lockerGoal.fx, lockerGoal.fy);
    followPath(k, dt, CONFIG.killerSpeed);
    return;
  }

  // 极近的落地盘可销毁。
  const closeDropped = Object.values(game.disks)
    .filter(d => d && d.state === 'dropped' && dist(k.x, k.y, d.x, d.y) < 72)
    .sort((a, b) => dist(k.x, k.y, a.x, a.y) - dist(k.x, k.y, b.x, b.y))[0];
  if (closeDropped) {
    const nearSurvivor = game.survivors.some(s =>
      s.health !== 'downed' && !s.hiddenIn && dist(s.x, s.y, closeDropped.x, closeDropped.y) < 95
    );
    if (!nearSurvivor) {
      startKillerDestroy(k, closeDropped);
      return;
    }
  }

  const visible = game.survivors
    .filter(s => s.health !== 'downed' && !s.hiddenIn && !isInGuest(s.x, s.y, 2))
    .map(s => {
      const d = dist(k.x, k.y, s.x, s.y);
      const sensed = d <= CONFIG.killerProximitySense || killerCanSeeSurvivor(k, s);
      const carried = s.diskId ? 130 : 0;
      const injured = s.health === 'injured' ? 35 : 0;
      return { s, score: d - carried - injured, d, sensed };
    })
    .filter(x => x.sensed)
    .sort((a, b) => a.score - b.score)[0];

  let goal = null;
  if (visible) {
    const s = visible.s;
    k.targetId = s.id;
    k.lastKnown = { x: s.x, y: s.y, until: game.elapsed + CONFIG.killerLastKnownSec };
    if (isInGuest(s.x, s.y, 4)) goal = { x: MAP.guest.doorX, y: MAP.guest.doorY };
    else goal = { x: s.x, y: s.y };

    if (visible.d <= CONFIG.attackRange && k.attackCooldown <= 0 && !k.vault) {
      k.facingX = Math.sign(s.x - k.x) || k.facingX;
      k.facingY = Math.sign(s.y - k.y) || k.facingY;
      k.action = {
        type: 'attack', elapsed: 0, duration: CONFIG.attackWindupSec + .24,
        hitApplied: false, hold: false, tick: 0
      };
      k.attackCooldown = CONFIG.attackCooldownSec;
      k.path = [];
      return;
    }
  } else if (k.lastKnown && k.lastKnown.until > game.elapsed) {
    goal = { x: k.lastKnown.x, y: k.lastKnown.y };
    if (dist(k.x, k.y, goal.x, goal.y) < 34) k.lastKnown = null;
  } else {
    k.targetId = null;
    k.lastKnown = null;
    const patrolNodes = [...MAP.verifyTerminals, ...MAP.submitTerminals];
    const patrolIndex = Math.floor(game.elapsed / 5) % patrolNodes.length;
    goal = patrolNodes[patrolIndex] || { x: 900, y: 560 };
  }

  if (goal && isInGuest(goal.x, goal.y, 4)) {
    const door = MAP.guest;
    if (dist(k.x, k.y, door.doorX, door.doorY) < 54) {
      // 恶灵不能进客房；堵门一小段后放弃屋内目标，避免在门口空寻路。
      k.lastKnown = null;
      k.targetId = null;
      const patrolNodes = [...MAP.verifyTerminals, ...MAP.submitTerminals];
      goal = patrolNodes[Math.floor(game.elapsed / 5) % patrolNodes.length] || { x: 900, y: 560 };
      k.path = [];
      k.repath = 0;
    } else {
      goal = { x: door.doorX, y: door.doorY };
    }
  }

  k.repath -= dt;
  if (goal && (k.repath <= 0 || !k.path.length)) pathTo(k, goal.x, goal.y);
  const beforeX = k.x, beforeY = k.y;
  followPath(k, dt, CONFIG.killerSpeed);

  const actualMoved = Math.hypot(k.x - beforeX, k.y - beforeY) > .05;
  if (goal && !actualMoved && !k.action && !k.vault && k.stunUntil <= game.elapsed) {
    k.stuckTime = (k.stuckTime || 0) + dt;
    if (k.stuckTime > .7) {
      k.path = [];
      k.repath = 0;
    }
    if (k.stuckTime > 2.2) {
      const escapeGoal = MAP.fleeNodes[Math.floor(Math.random() * MAP.fleeNodes.length)] || { x: 900, y: 560 };
      pathTo(k, escapeGoal.x, escapeGoal.y);
      k.stuckTime = 0;
    }
  } else {
    k.stuckTime = 0;
  }
}
