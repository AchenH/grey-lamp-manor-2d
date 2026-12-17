'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const oppositeSide = side => side === 'JIA' ? 'YI' : 'JIA';
const sideName = side => side === 'JIA' ? '甲' : '乙';
const formatTime = sec => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const AudioSys = {
  ctx: null, muted: false,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur = .08, type = 'sine', vol = .032, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + .03);
  },
  click() { this.tone(420, .045, 'triangle', .022); },
  pickup() { this.tone(560, .07, 'triangle', .032); this.tone(760, .08, 'triangle', .024, .06); },
  drop() { this.tone(240, .08, 'square', .02); },
  tick() { this.tone(300 + Math.random() * 40, .035, 'square', .01); },
  done() { [523, 659, 784].forEach((f, i) => this.tone(f, .12, 'triangle', .03, i * .07)); },
  normal() { this.tone(620, .1, 'sine', .028); this.tone(820, .12, 'sine', .024, .09); },
  abnormal() { this.tone(190, .18, 'sawtooth', .032); this.tone(145, .24, 'sawtooth', .028, .12); },
  hit() { this.tone(110, .16, 'sawtooth', .04); this.tone(70, .22, 'square', .025, .05); },
  pallet() { this.tone(90, .18, 'square', .05); this.tone(55, .25, 'sawtooth', .035, .08); },
  correct() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .16, 'triangle', .032, i * .08)); },
  wrong() { this.tone(150, .22, 'sawtooth', .038); this.tone(92, .34, 'sawtooth', .032, .12); },
  endWin() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, .22, 'triangle', .032, i * .12)); },
  endLose() { [220, 185, 147, 110].forEach((f, i) => this.tone(f, .3, 'sine', .038, i * .16)); }
};

let game;
let selectedDuration = CONFIG.matchDurationSec;
let nowSec = 0;

function makeDisk(archiveId, state, x, y) {
  return { archiveId, state, x, y, carrierId: null, verifyCount: 0, lastState: null, lastRecommended: null, choice: null, bob: Math.random() * 6 };
}

function makeSurvivor(id, name, artIndex, isPlayer, x, y, policy) {
  return {
    id, name, role: 'detective', artIndex, isPlayer,
    x, y, r: CONFIG.actorRadius, facingX: 0, facingY: 1, walk: Math.random() * 6,
    health: 'healthy', downTimer: 0, invulnUntil: 0, wasInGuest: true,
    diskId: null, action: null, vault: null, vaultCooldown: 0, hiddenIn: null,
    lastVaultId: null, lastVaultAt: -99,
    path: [], repath: Math.random() * .3, stuckTime: 0,
    ai: isPlayer ? null : { state: 'idle', policy, choice: null, verifyCount: 0, decisionTimer: 0, fleeUntil: 0, targetKey: '', hideUntil: 0 }
  };
}

function createGame(duration) {
  for (const p of MAP.pallets) p.state = 'ready';
  for (const l of MAP.lockers) {
    l.occupantId = null;
    l.witnessUntil = 0;
    l.lastSearchAt = -99;
  }
  for (const t of MAP.verifyTerminals) {
    t.altered = false; t.lastState = null; t.floatText = ''; t.floatUntil = 0;
  }
  PathGrid.rebuild();

  const archives = {}, disks = {};
  for (const id of CONFIG.archiveIds) {
    archives[id] = {
      id,
      decoded: CONFIG.initialUnlocked.includes(id),
      decodeProgress: CONFIG.initialUnlocked.includes(id) ? CONFIG.decodeTimeSec : 0,
      completed: false,
      needsReexport: false,
      truthSide: Math.random() < .5 ? 'JIA' : 'YI'
    };
    if (CONFIG.initialUnlocked.includes(id)) {
      const p = MAP.machines[id];
      disks[id] = makeDisk(id, 'on_machine', p.x, p.y - 36);
    }
  }

  const spawns = [
    MAP.spawn,
    { x: MAP.guest.x + 70, y: MAP.guest.y + 150 },
    { x: MAP.guest.x + 130, y: MAP.guest.y + 150 },
    { x: MAP.guest.x + 190, y: MAP.guest.y + 150 }
  ];
  const policies = ['trust', 'anti', 'checker'];
  const survivors = [
    makeSurvivor('s0', '你', 0, true, spawns[0].x, spawns[0].y, 'player'),
    makeSurvivor('s1', '队友·陆', 1, false, spawns[1].x, spawns[1].y, policies[0]),
    makeSurvivor('s2', '队友·苏', 2, false, spawns[2].x, spawns[2].y, policies[1]),
    makeSurvivor('s3', '队友·季', 3, false, spawns[3].x, spawns[3].y, policies[2])
  ];

  const killer = {
    id: 'killer', role: 'killer', artIndex: 4, name: '污身',
    x: 1450, y: 360, r: 17, facingX: -1, facingY: 0, walk: 0,
    action: null, path: [], repath: 0, attackCooldown: 0, stunUntil: 0,
    targetId: null, lastKnown: null, knownLockerId: null,
    vault: null, vaultCooldown: 0, stuckTime: 0
  };

  return {
    phase: 'menu',
    timeLeft: duration,
    elapsed: 0,
    correctCount: 0,
    correctIds: [],
    archives, disks, survivors, killer,
    pendingRewrite: null,
    modal: null,
    paused: false,
    verifyResult: null,
    submit: { terminalId: null, archiveId: null, side: null, actorId: 's0' },
    stats: {
      wrongSubmits: 0, decodeCompleted: 0, reexports: 0, verifyCount: 0, rewrites: 0,
      downs: 0, destroyedDisks: 0, palletsDropped: 0, palletsBroken: 0, vaults: 0, attacks: 0,
      lockerHides: 0, lockerPulls: 0, witnessedEntries: 0
    },
    aiMind: { humanTrust: 0, humanFlip: 0 },
    debug: false,
    winner: null,
    events: []
  };
}

function getSurvivor(id) { return game.survivors.find(s => s.id === id); }
function getCarriedDisk(actor) { return actor.diskId ? game.disks[actor.diskId] : null; }
function isInGuest(x, y, pad = 0) {
  const g = MAP.guest;
  return x > g.x - pad && x < g.x + g.w + pad && y > g.y - pad && y < g.y + g.h + pad;
}

// 校验只消耗“绑定到该终端”的待生效改写；未绑定终端的校验不受影响。
function resolveVerifyResult(archiveId, terminalId) {
  const archive = game.archives[archiveId];
  if (!archive) return null;
  let recommended = archive.truthSide;
  let displayState = 'normal';
  let consumed = false;
  const rewrite = game.pendingRewrite;
  if (rewrite && rewrite.terminalId === terminalId) {
    if (rewrite.mode === 'reverse') recommended = oppositeSide(archive.truthSide);
    displayState = 'abnormal';
    game.pendingRewrite = null;
    consumed = true;
  }
  return { recommended, displayState, consumed };
}

function addEvent(text) {
  game.events = game.events || [];
  game.events.unshift({ t: game.elapsed, text });
  if (game.events.length > 24) game.events.pop();
}

game = createGame(CONFIG.matchDurationSec);
