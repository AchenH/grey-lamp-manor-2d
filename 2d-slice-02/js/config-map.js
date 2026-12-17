'use strict';

const CONFIG = {
  rulesetId: 'grey-lamp-slice-02',
  matchDurationSec: 600,
  durationOptions: [420, 600],
  requiredCorrect: 3,
  archiveIds: ['A', 'B', 'C', 'D', 'E'],
  initialUnlocked: ['A', 'B'],

  decodeTimeSec: 60,
  reexportTimeSec: 8,
  verifyTimeSec: 3,
  rewriteTimeSec: 2,
  submitTimeSec: 2,
  wrongSubmitPenaltySec: 10,
  reviveDelaySec: 8,
  spawnProtectionSec: 1,
  carryLimit: 1,

  detectiveSpeed: 236,
  killerSpeed: 220,
  actorRadius: 14,
  interactRadius: 68,

  attackRange: 46,
  attackWindupSec: 0.28,
  attackCooldownSec: 1.65,
  palletStunSec: 2.8,
  palletBreakSec: 2.2,
  destroyDiskSec: 4,
  vaultSurvivorSec: 0.52,
  vaultKillerSec: 0.82,
  vaultCooldownSec: 0.7,

  lockerEnterSec: 0.48,
  lockerExitSec: 0.34,
  lockerGrabWitnessedSec: 0.58,
  lockerSearchSec: 1.05,
  lockerWitnessMemorySec: 6.5,
  lockerWitnessRange: 360,
  lockerSearchRange: 62,
  lockerPullRange: 68,
  lockerBotHoldSec: 2.2,

  killerVisionRange: 390,
  killerVisionCos: 0.22,
  killerPeripheralRange: 76,
  killerProximitySense: 118,
  killerLastKnownSec: 3.2,

  urgentTimeSec: 60,
  detectiveArtHeight: 80,
  killerArtHeight: 96,

  botRepathSec: 0.45,
  botDangerRadius: 205,
  botSafeRadius: 300,

  world: { w: 1800, h: 1120, tile: 40, cols: 45, rows: 28, wall: 24 },
  colors: {
    floor: '#262522', wall: '#141312', obstacle: '#181715', line: '#403a31',
    guest: '#5f7f68', machine: '#315f5e', machineLine: '#6fb7b3',
    verify: '#5b518f', verifyLine: '#a79bff', danger: '#963434', dangerLine: '#ff7770',
    submit: '#8a6727', submitLine: '#e0b95c', disk: '#e6d9b8',
    detective: '#6fa8dc', killer: '#111111'
  },
  art: {
    detectives: [
      'assets/characters/detective-1.png',
      'assets/characters/detective-2.png',
      'assets/characters/detective-3.png',
      'assets/characters/detective-4.png'
    ],
    killer: 'assets/characters/killer-ink.png'
  }
};

const MAP = {
  rooms: [
    { id: 'guest', name: '客房 · 恶灵禁入 / 复活点', x: 64, y: 462, w: 252, h: 214, type: 'guest' },
    { id: 'A', name: 'A 档案室', x: 380, y: 104, w: 260, h: 190, type: 'archive' },
    { id: 'B', name: 'B 档案室', x: 1160, y: 104, w: 260, h: 190, type: 'archive' },
    { id: 'C', name: 'C 档案室', x: 380, y: 462, w: 260, h: 214, type: 'archive' },
    { id: 'D', name: 'D 档案室', x: 770, y: 462, w: 260, h: 214, type: 'archive' },
    { id: 'E', name: 'E 档案室', x: 1160, y: 462, w: 260, h: 214, type: 'archive' },
    { id: 'hall', name: '定稿大厅', x: 700, y: 780, w: 400, h: 190, type: 'hall' }
  ],
  guest: { x: 64, y: 462, w: 252, h: 214, doorX: 318, doorY: 575 },
  spawn: { x: 188, y: 575 },
  // 红地毯只做地面装饰，不参与碰撞；横竖方向决定金边纹样方向。
  carpets: [
    { id: 'R1', x: 664, y: 326, w: 472, h: 34, orient: 'h' },
    { id: 'R2', x: 872, y: 398, w: 56, h: 318, orient: 'v' },
    { id: 'R3', x: 718, y: 806, w: 364, h: 142, orient: 'h' },
    { id: 'RA', x: 430, y: 244, w: 150, h: 30, orient: 'h' },
    { id: 'RB', x: 1220, y: 244, w: 150, h: 30, orient: 'h' },
    { id: 'RC', x: 430, y: 604, w: 150, h: 24, orient: 'h' },
    { id: 'RD', x: 820, y: 604, w: 160, h: 24, orient: 'h' },
    { id: 'RE', x: 1220, y: 604, w: 150, h: 24, orient: 'h' }
  ],
  machines: {
    A: { x: 510, y: 202 }, B: { x: 1290, y: 202 },
    C: { x: 510, y: 574 }, D: { x: 900, y: 574 }, E: { x: 1290, y: 574 }
  },
  verifyTerminals: [
    { id: 'V1', x: 735, y: 205, altered: false, lastState: null, floatText: '', floatUntil: 0 },
    { id: 'V2', x: 965, y: 205, altered: false, lastState: null, floatText: '', floatUntil: 0 }
  ],
  submitTerminals: [
    { id: 'S1', x: 810, y: 860 },
    { id: 'S2', x: 990, y: 860 }
  ],
  // 柜子贴墙摆放；fx/fy 是柜门外的交互/被拽出落点。
  lockers: [
    { id: 'K1', x: 398, y: 210, w: 26, h: 40, orient: 'v', fx: 442, fy: 230 },
    { id: 'K2', x: 1376, y: 210, w: 26, h: 40, orient: 'v', fx: 1358, fy: 230 },
    { id: 'K3', x: 398, y: 556, w: 26, h: 40, orient: 'v', fx: 442, fy: 576 },
    { id: 'K4', x: 786, y: 556, w: 26, h: 40, orient: 'v', fx: 830, fy: 576 },
    { id: 'K5', x: 1376, y: 556, w: 26, h: 40, orient: 'v', fx: 1358, fy: 576 },
    { id: 'K6', x: 430, y: 930, w: 40, h: 26, orient: 'h', fx: 450, fy: 974 },
    { id: 'K7', x: 1330, y: 930, w: 40, h: 26, orient: 'h', fx: 1350, fy: 974 },
    { id: 'K8', x: 880, y: 42, w: 40, h: 26, orient: 'h', fx: 900, fy: 88 }
  ],
  // 板窗墙由 boardLanes 生成：每条窄墙包含一个窗点和一个板点，墙端保留绕行口。
  walls: [],
  windows: [],
  pallets: [],
  boardLanes: [
    { id: 'L1', orient: 'h', x: 650, y: 386, length: 500, openings: [
      { type: 'window', start: 70, size: 72 }, { type: 'pallet', start: 280, size: 72 }
    ]},
    { id: 'L2', orient: 'h', x: 650, y: 724, length: 500, openings: [
      { type: 'window', start: 70, size: 72 }, { type: 'pallet', start: 280, size: 72 }
    ]},
    { id: 'L3', orient: 'v', x: 342, y: 462, length: 214, openings: [
      { type: 'window', start: 38, size: 72 }, { type: 'pallet', start: 132, size: 72 }
    ]},
    { id: 'L4', orient: 'v', x: 1458, y: 462, length: 214, openings: [
      { type: 'window', start: 38, size: 72 }, { type: 'pallet', start: 132, size: 72 }
    ]},
    // A-C、B-E 之间的短板区，破译后不必长距离转点。
    { id: 'L5', orient: 'h', x: 392, y: 382, length: 214, openings: [
      { type: 'window', start: 24, size: 64 }, { type: 'pallet', start: 126, size: 64 }
    ]},
    { id: 'L6', orient: 'h', x: 1194, y: 382, length: 214, openings: [
      { type: 'window', start: 24, size: 64 }, { type: 'pallet', start: 126, size: 64 }
    ]},
    // C-D、D-E 之间的纵向博弈墙，墙的上下端均可绕。
    { id: 'L7', orient: 'v', x: 696, y: 470, length: 198, openings: [
      { type: 'window', start: 24, size: 64 }, { type: 'pallet', start: 110, size: 64 }
    ]},
    { id: 'L8', orient: 'v', x: 1086, y: 470, length: 198, openings: [
      { type: 'window', start: 24, size: 64 }, { type: 'pallet', start: 110, size: 64 }
    ]}
  ],
  obstacles: [
    { x: 410, y: 148, w: 80, h: 14, kind: 'shelf' }, { x: 530, y: 148, w: 80, h: 14, kind: 'shelf' },
    { x: 1190, y: 148, w: 80, h: 14, kind: 'shelf' }, { x: 1310, y: 148, w: 80, h: 14, kind: 'shelf' },
    // C/D/E 机器下方的书架留出足够通道，避免形成恶灵进不去的窄缝。
    { x: 410, y: 660, w: 200, h: 14, kind: 'shelf' },
    { x: 800, y: 660, w: 200, h: 14, kind: 'shelf' },
    { x: 1190, y: 660, w: 200, h: 14, kind: 'shelf' },
    { x: 810, y: 310, w: 180, h: 34, kind: 'table' },
    { x: 760, y: 930, w: 280, h: 16, kind: 'shelf' },
    // 侧院箱堆：拉长板区并提供短视野遮挡。
    { x: 392, y: 812, w: 118, h: 28, kind: 'crate' },
    { x: 548, y: 858, w: 72, h: 24, kind: 'crate' },
    { x: 1268, y: 812, w: 118, h: 28, kind: 'crate' },
    { x: 1180, y: 872, w: 72, h: 24, kind: 'crate' },
    { x: 420, y: 318, w: 92, h: 24, kind: 'crate' },
    { x: 1288, y: 318, w: 92, h: 24, kind: 'crate' },

    // 中世纪庄园软装：花盆与石像均为实体障碍，可参与短距离绕点。
    { x: 600, y: 250, w: 28, h: 28, kind: 'planter' },
    { x: 1174, y: 250, w: 28, h: 28, kind: 'planter' },
    { x: 600, y: 474, w: 28, h: 28, kind: 'planter' },
    { x: 996, y: 474, w: 28, h: 28, kind: 'planter' },
    { x: 1174, y: 474, w: 28, h: 28, kind: 'planter' },
    { x: 430, y: 48, w: 34, h: 34, kind: 'statue' },
    { x: 1336, y: 48, w: 34, h: 34, kind: 'statue' },
    { x: 654, y: 792, w: 36, h: 36, kind: 'statue' },
    { x: 1110, y: 792, w: 36, h: 36, kind: 'statue' }
  ],
  fleeNodes: [
    { x: 700, y: 330 }, { x: 1100, y: 330 }, { x: 700, y: 690 }, { x: 1100, y: 690 },
    { x: 300, y: 390 }, { x: 1500, y: 390 }, { x: 300, y: 760 }, { x: 1500, y: 760 },
    { x: 900, y: 1000 }, { x: 900, y: 90 },
    { x: 520, y: 420 }, { x: 1280, y: 420 }, { x: 650, y: 560 }, { x: 1130, y: 560 },
    { x: 470, y: 900 }, { x: 1330, y: 900 }
  ],
  colliders: []
};

function buildBoardLanes() {
  for (const lane of MAP.boardLanes) {
    const horizontal = lane.orient === 'h';
    const thickness = 18;
    let cursor = 0;
    const openings = [...lane.openings].sort((a, b) => a.start - b.start);

    const addWall = (start, size) => {
      if (size <= 2) return;
      MAP.walls.push(horizontal
        ? { x: lane.x + start, y: lane.y, w: size, h: thickness, laneId: lane.id }
        : { x: lane.x, y: lane.y + start, w: thickness, h: size, laneId: lane.id });
    };

    for (const op of openings) {
      addWall(cursor, op.start - cursor);
      const rect = horizontal
        ? { x: lane.x + op.start, y: lane.y, w: op.size, h: thickness }
        : { x: lane.x, y: lane.y + op.start, w: thickness, h: op.size };
      const item = {
        id: `${lane.id}-${op.type === 'window' ? 'W' : 'P'}`,
        ...rect,
        orient: lane.orient,
        cx: rect.x + rect.w / 2,
        cy: rect.y + rect.h / 2
      };
      if (op.type === 'window') MAP.windows.push(item);
      else MAP.pallets.push({ ...item, state: 'ready' });
      cursor = op.start + op.size;
    }
    addWall(cursor, lane.length - cursor);
  }
}

function buildMapColliders() {
  MAP.colliders = [...MAP.walls, ...MAP.obstacles];
  for (const id of CONFIG.archiveIds) {
    const p = MAP.machines[id];
    MAP.colliders.push({ x: p.x - 28, y: p.y - 23, w: 56, h: 46, kind: 'machine', id });
  }
  for (const t of MAP.verifyTerminals) {
    MAP.colliders.push({ x: t.x - 22, y: t.y - 27, w: 44, h: 54, kind: 'verify', id: t.id });
  }
  for (const t of MAP.submitTerminals) {
    MAP.colliders.push({ x: t.x - 24, y: t.y - 25, w: 48, h: 50, kind: 'submit', id: t.id });
  }
  for (const l of MAP.lockers) {
    MAP.colliders.push({ x: l.x, y: l.y, w: l.w, h: l.h, kind: 'locker', id: l.id });
  }
}
buildBoardLanes();
buildMapColliders();
