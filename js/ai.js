'use strict';

function followPath(actor, dt, speed) {
  if (actor.vault) return updateVault(actor, dt);
  if (!actor.path || !actor.path.length) return false;
  const wp = actor.path[0];
  if (dist(actor.x, actor.y, wp.x, wp.y) < 22) actor.path.shift();
  if (!actor.path.length) return false;

  const target = actor.path[0];
  const dx = target.x - actor.x, dy = target.y - actor.y;

  // 寻路网格允许穿过窗户；接近窗点且当前路径穿过墙时直接翻越。
  const board = findBoardAction(actor);
  if (board?.kind === 'window' && dist(actor.x, actor.y, board.window.cx, board.window.cy) < 52) {
    tryVault(actor);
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

function botKiteGoal(s) {
  const k = game.killer;
  const options = [];
  for (const w of MAP.windows) {
    options.push({ x: w.cx, y: w.cy, d: dist(s.x, s.y, w.cx, w.cy), kd: dist(k.x, k.y, w.cx, w.cy) });
  }
  for (const p of MAP.pallets) {
    if (p.state === 'ready') options.push({ x: p.cx, y: p.cy, d: dist(s.x, s.y, p.cx, p.cy), kd: dist(k.x, k.y, p.cx, p.cy) });
  }
  const near = options.filter(o => o.d < 430);
  if (!near.length) return null;
  near.sort((a, b) => {
    // 优先自己能快速到达、且恶灵仍有一段距离的板窗。
    const sa = a.d * .9 + Math.max(0, 190 - a.kd) * .35;
    const sb = b.d * .9 + Math.max(0, 190 - b.kd) * .35;
    return sa - sb;
  });
  return near[0];
}

function botLockerGoal(s) {
  const k = game.killer;
  const kd = dist(s.x, s.y, k.x, k.y);
  let best = null;
  for (const l of MAP.lockers) {
    if (l.occupantId) continue;
    const d = dist(s.x, s.y, l.fx, l.fy);
    if (d > 310) continue;
    const seen = killerCanSeePoint(k, l.fx, l.fy, CONFIG.lockerWitnessRange);
    // 已经被正面盯住时，进柜大概率被直接拽出；除非贴脸无路可走，否则不推荐。
    if (seen && kd < 235 && d > 55) continue;
    const score = d + (seen ? 180 : 0) + Math.max(0, 180 - kd) * .25;
    if (!best || score < best.score) best = { x: l.fx, y: l.fy, locker: l, d, score };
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
    if (board?.kind === 'window' && kd < 230) { tryVault(s); return; }
  }

  s.repath -= dt;
  s.ai.decisionTimer -= dt;
  const disk = getCarriedDisk(s);

  if (threatened) {
    s.ai.state = 'flee';
    s.ai.targetKey = 'flee';

    const lockerGoal = botLockerGoal(s);
    if (lockerGoal && lockerGoal.d <= CONFIG.interactRadius + 8 && !s.action) {
      startChannel(s, {
        kind: 'enterLocker', lockerId: lockerGoal.locker.id,
        duration: CONFIG.lockerEnterSec
      }, false);
      followPath(s, dt, 0);
      return;
    }

    if (s.repath <= 0 || !s.path.length) {
      const kite = botKiteGoal(s);
      const goal = kite || lockerGoal || botFleeGoal(s);
      pathTo(s, goal.x, goal.y);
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
      const terminals = MAP.verifyTerminals.map(t => ({ x: t.x, y: t.y, id: t.id, duration: CONFIG.verifyTimeSec, kind: 'verify', archiveId: disk.archiveId }));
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
    const terminals = MAP.submitTerminals.map(t => ({ x: t.x, y: t.y, id: t.id, duration: CONFIG.submitTimeSec, kind: 'submit', archiveId: disk.archiveId }));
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
    const patrolIndex = Math.floor(game.elapsed / 5) % MAP.fleeNodes.length;
    goal = MAP.fleeNodes[patrolIndex] || { x: 900, y: 560 };
  }

  if (goal && isInGuest(goal.x, goal.y, 4)) {
    const door = MAP.guest;
    if (dist(k.x, k.y, door.doorX, door.doorY) < 54) {
      // 恶灵不能进客房；堵门一小段后放弃屋内目标，避免在门口空寻路。
      k.lastKnown = null;
      k.targetId = null;
      goal = MAP.fleeNodes[Math.floor(game.elapsed / 5) % MAP.fleeNodes.length] || { x: 900, y: 560 };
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
