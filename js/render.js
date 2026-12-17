'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewW = innerWidth, viewH = innerHeight, dpr = 1, camX = 0, camY = 0;

const Art = {
  detectives: CONFIG.art.detectives.map(src => { const img = new Image(); img.src = src; return img; }),
  killer: (() => { const img = new Image(); img.src = CONFIG.art.killer; return img; })(),
  ready() { return [...this.detectives, this.killer].every(i => i.complete && i.naturalWidth > 0); }
};

function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const app = document.getElementById('app');
  // 强制横屏使用 CSS rotate：getBoundingClientRect 是旋转后的视觉包围盒，
  // 画布需要的是旋转前的布局尺寸，因此使用 clientWidth/clientHeight。
  viewW = app?.clientWidth || innerWidth;
  viewH = app?.clientHeight || innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
}
window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 180));
resizeCanvas();

function rr(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const decorRnd = mulberry32(20261217);
const inkSpots = Array.from({ length: 100 }, () => ({
  x: decorRnd() * CONFIG.world.w, y: decorRnd() * CONFIG.world.h,
  r: 2 + decorRnd() * 20, a: .025 + decorRnd() * .07
}));
function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function buildFloorPattern() {
  const size = 160, tile = 80;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rnd = mulberry32(731927);
  g.fillStyle = '#24221f';
  g.fillRect(0, 0, size, size);

  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const x = tx * tile, y = ty * tile;
      const light = 34 + Math.floor(rnd() * 10);
      g.fillStyle = `rgb(${light + 3},${light + 1},${light - 3})`;
      g.fillRect(x + 2, y + 2, tile - 4, tile - 4);

      for (let i = 0; i < 34; i++) {
        const px = x + 6 + rnd() * (tile - 12);
        const py = y + 6 + rnd() * (tile - 12);
        const a = .025 + rnd() * .07;
        g.fillStyle = rnd() > .5 ? `rgba(255,244,220,${a})` : `rgba(0,0,0,${a})`;
        const r = .6 + rnd() * 2.2;
        g.fillRect(px, py, r, r);
      }

      if (rnd() < .72) {
        g.strokeStyle = 'rgba(12,11,10,.28)';
        g.lineWidth = 1;
        g.beginPath();
        let cx = x + 12 + rnd() * 48, cy = y + 8 + rnd() * 20;
        g.moveTo(cx, cy);
        for (let i = 0; i < 3; i++) {
          cx += (rnd() - .5) * 22;
          cy += 8 + rnd() * 12;
          g.lineTo(cx, cy);
        }
        g.stroke();
      }

      g.strokeStyle = 'rgba(236,231,218,.055)';
      g.lineWidth = 1;
      g.strokeRect(x + 3.5, y + 3.5, tile - 7, tile - 7);
    }
  }

  g.strokeStyle = 'rgba(8,8,7,.72)';
  g.lineWidth = 4;
  g.strokeRect(0, 0, size, size);
  return ctx.createPattern(c, 'repeat');
}

function buildCarpetPattern() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#681820';
  g.fillRect(0, 0, size, size);

  g.strokeStyle = 'rgba(224,185,92,.16)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(size / 2, 10); g.lineTo(size - 10, size / 2);
  g.lineTo(size / 2, size - 10); g.lineTo(10, size / 2);
  g.closePath(); g.stroke();

  g.fillStyle = 'rgba(232,198,116,.18)';
  g.beginPath();
  g.moveTo(size / 2, 25); g.lineTo(size / 2 + 7, size / 2);
  g.lineTo(size / 2, size / 2 + 7); g.lineTo(size / 2 - 7, size / 2);
  g.closePath(); g.fill();

  g.fillStyle = 'rgba(30,5,8,.16)';
  for (let i = 0; i < 18; i++) {
    const x = (i * 17) % size, y = (i * 29) % size;
    g.fillRect(x, y, 1.2, 1.2);
  }
  return ctx.createPattern(c, 'repeat');
}

function updateCamera() {
  const p = game.survivors[0];
  const W = CONFIG.world.w, H = CONFIG.world.h;
  camX = viewW >= W ? (W - viewW) / 2 : clamp(p.x - viewW / 2, 0, Math.max(0, W - viewW));
  // 角色略低于屏幕中心，给顶部 HUD 和远处入口留出空间。
  camY = viewH >= H ? (H - viewH) / 2 : clamp(p.y - viewH * .58, 0, Math.max(0, H - viewH));
}

function drawCarpets() {
  if (!Art.carpetPattern) Art.carpetPattern = buildCarpetPattern();
  for (const c of MAP.carpets || []) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.34)';
    rr(c.x + 2, c.y + 4, c.w, c.h, 7); ctx.fill();

    const grad = ctx.createLinearGradient(c.x, c.y, c.x + (c.orient === 'v' ? c.w : 0), c.y + (c.orient === 'h' ? c.h : 0));
    grad.addColorStop(0, '#4c1017');
    grad.addColorStop(.18, '#7b2028');
    grad.addColorStop(.5, '#8e2730');
    grad.addColorStop(.82, '#681820');
    grad.addColorStop(1, '#3d0d13');
    ctx.fillStyle = grad;
    rr(c.x, c.y, c.w, c.h, 6); ctx.fill();

    ctx.globalAlpha = .55;
    ctx.fillStyle = Art.carpetPattern;
    rr(c.x + 5, c.y + 5, c.w - 10, c.h - 10, 4); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = '#b9964e';
    ctx.lineWidth = 3;
    rr(c.x + 4, c.y + 4, c.w - 8, c.h - 8, 5); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,226,150,.38)';
    ctx.lineWidth = 1;
    rr(c.x + 9, c.y + 9, c.w - 18, c.h - 18, 3); ctx.stroke();

    ctx.strokeStyle = 'rgba(226,190,105,.5)';
    ctx.lineWidth = 1.4;
    if (c.orient === 'h') {
      for (let x = c.x + 14; x < c.x + c.w - 10; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, c.y + 9); ctx.lineTo(x + 7, c.y + c.h / 2); ctx.lineTo(x, c.y + c.h - 9);
        ctx.stroke();
      }
      for (let x = c.x - 3; x < c.x + 1; x += 2) {
        ctx.beginPath(); ctx.moveTo(x, c.y + 5); ctx.lineTo(x - 5, c.y + c.h - 5); ctx.stroke();
      }
      for (let x = c.x + c.w - 1; x < c.x + c.w + 4; x += 2) {
        ctx.beginPath(); ctx.moveTo(x, c.y + 5); ctx.lineTo(x + 5, c.y + c.h - 5); ctx.stroke();
      }
    } else {
      for (let y = c.y + 14; y < c.y + c.h - 10; y += 22) {
        ctx.beginPath();
        ctx.moveTo(c.x + 9, y); ctx.lineTo(c.x + c.w / 2, y + 7); ctx.lineTo(c.x + c.w - 9, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function roomPalette(type) {
  if (type === 'guest') return { stone: '#34433a', edge: '#8fb99d', gold: 'rgba(185,220,196,.55)', plaque: 'rgba(24,38,31,.82)' };
  if (type === 'hall') return { stone: '#4b3b22', edge: '#d2ad5d', gold: 'rgba(236,202,126,.62)', plaque: 'rgba(43,31,14,.86)' };
  return { stone: '#393631', edge: '#777064', gold: 'rgba(214,198,160,.34)', plaque: 'rgba(24,22,19,.82)' };
}

function drawRoomFrame(r) {
  const pal = roomPalette(r.type);
  ctx.save();
  ctx.lineJoin = 'round';

  // 外层深色石砌收边。
  ctx.strokeStyle = 'rgba(8,7,6,.72)';
  ctx.lineWidth = 13;
  rr(r.x - 5, r.y - 5, r.w + 10, r.h + 10, 18); ctx.stroke();

  ctx.strokeStyle = pal.stone;
  ctx.lineWidth = 7;
  rr(r.x - 3, r.y - 3, r.w + 6, r.h + 6, 16); ctx.stroke();

  ctx.strokeStyle = pal.gold;
  ctx.lineWidth = r.type === 'archive' ? 1.4 : 2;
  if (r.type === 'hall') ctx.setLineDash([13, 8]);
  rr(r.x + 7, r.y + 7, r.w - 14, r.h - 14, 11); ctx.stroke();
  ctx.setLineDash([]);

  // 四角石块/金属包角。
  ctx.fillStyle = pal.edge;
  ctx.globalAlpha = .58;
  const q = 10;
  for (const [cx, cy, sx, sy] of [
    [r.x - 4, r.y - 4, 1, 1], [r.x + r.w + 4, r.y - 4, -1, 1],
    [r.x - 4, r.y + r.h + 4, 1, -1], [r.x + r.w + 4, r.y + r.h + 4, -1, -1]
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + sx * 24, cy);
    ctx.lineTo(cx + sx * 15, cy + sy * 7);
    ctx.lineTo(cx, cy + sy * 15);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 顶边等距石缝。
  ctx.strokeStyle = 'rgba(236,231,218,.08)';
  ctx.lineWidth = 1;
  for (let x = r.x + 42; x < r.x + r.w - 30; x += 46) {
    ctx.beginPath(); ctx.moveTo(x, r.y - 8); ctx.lineTo(x - 5, r.y + 1); ctx.stroke();
  }
  ctx.restore();
}

function drawRoomLabel(r) {
  const pal = roomPalette(r.type);
  const fontSize = r.type === 'guest' ? 13 : 15;
  ctx.save();
  ctx.font = `800 ${fontSize}px "Microsoft YaHei",sans-serif`;
  const text = r.name;
  const tw = ctx.measureText(text).width;
  const pw = tw + 34, ph = 25;
  const x = r.x + 15, y = r.y + 12;

  ctx.fillStyle = 'rgba(0,0,0,.34)';
  rr(x + 2, y + 3, pw, ph, 7); ctx.fill();
  ctx.fillStyle = pal.plaque;
  rr(x, y, pw, ph, 7); ctx.fill();
  ctx.strokeStyle = pal.gold;
  ctx.lineWidth = 1.4;
  rr(x, y, pw, ph, 7); ctx.stroke();

  ctx.fillStyle = pal.edge;
  ctx.beginPath();
  ctx.moveTo(x + 11, y + ph / 2 - 4); ctx.lineTo(x + 15, y + ph / 2);
  ctx.lineTo(x + 11, y + ph / 2 + 4); ctx.lineTo(x + 7, y + ph / 2);
  ctx.closePath(); ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = r.type === 'guest' ? 'rgba(202,232,211,.82)' : 'rgba(240,232,210,.76)';
  ctx.fillText(text, x + 21, y + ph / 2 + 1);
  ctx.restore();
}

function drawPlanter(o) {
  const cx = o.x + o.w / 2, baseY = o.y + o.h;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.34)';
  ctx.beginPath(); ctx.ellipse(cx, baseY + 3, o.w * .62, 6, 0, 0, Math.PI * 2); ctx.fill();

  const pot = ctx.createLinearGradient(o.x, o.y, o.x + o.w, baseY);
  pot.addColorStop(0, '#8b5a3c'); pot.addColorStop(.55, '#5d3827'); pot.addColorStop(1, '#2e1c15');
  ctx.fillStyle = pot;
  ctx.beginPath();
  ctx.moveTo(o.x + 3, o.y + o.h * .38);
  ctx.lineTo(o.x + o.w - 3, o.y + o.h * .38);
  ctx.lineTo(o.x + o.w * .76, baseY);
  ctx.lineTo(o.x + o.w * .24, baseY);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(224,185,130,.24)'; ctx.lineWidth = 1.2; ctx.stroke();

  ctx.fillStyle = '#9b6b48';
  rr(o.x - 1, o.y + o.h * .28, o.w + 2, 8, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,170,.22)'; ctx.stroke();
  ctx.fillStyle = '#241812';
  ctx.beginPath(); ctx.ellipse(cx, o.y + o.h * .31, o.w * .38, 4, 0, 0, Math.PI * 2); ctx.fill();

  const leaf = ctx.createRadialGradient(cx - 5, o.y - 4, 2, cx, o.y + 4, o.w * .58);
  leaf.addColorStop(0, '#526f45'); leaf.addColorStop(1, '#1d3022');
  ctx.fillStyle = leaf;
  for (const [dx, dy, r] of [[-8, 0, 9], [7, 1, 10], [0, -7, 11], [-2, 5, 9]]) {
    ctx.beginPath(); ctx.ellipse(cx + dx, o.y + dy, r * .78, r, dx * .04, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#9e3034';
  for (const [dx, dy] of [[-7, -7], [6, -5], [0, -12], [9, 3]]) {
    ctx.beginPath(); ctx.arc(cx + dx, o.y + dy, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawStatue(o) {
  const cx = o.x + o.w / 2, baseY = o.y + o.h;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.beginPath(); ctx.ellipse(cx, baseY + 3, o.w * .66, 6, 0, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = '#3d3b37';
  rr(o.x + 2, baseY - 9, o.w - 4, 9, 2); ctx.fill();
  ctx.fillStyle = '#5b5851';
  rr(o.x + 5, baseY - 15, o.w - 10, 7, 2); ctx.fill();

  const stone = ctx.createLinearGradient(o.x, o.y, o.x + o.w, baseY);
  stone.addColorStop(0, '#8a867b'); stone.addColorStop(.45, '#68645b'); stone.addColorStop(1, '#34322e');
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.moveTo(cx - 8, baseY - 14);
  ctx.lineTo(cx - 6, o.y + 13);
  ctx.quadraticCurveTo(cx, o.y + 5, cx + 6, o.y + 13);
  ctx.lineTo(cx + 8, baseY - 14);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(235,228,210,.16)'; ctx.lineWidth = 1; ctx.stroke();

  ctx.fillStyle = '#77736a';
  ctx.beginPath(); ctx.arc(cx, o.y + 8, 6.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4b4943';
  ctx.beginPath(); ctx.moveTo(cx - 7, o.y + 9); ctx.quadraticCurveTo(cx, o.y - 3, cx + 7, o.y + 9); ctx.fill();

  ctx.strokeStyle = 'rgba(220,214,196,.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(cx, o.y + 16); ctx.lineTo(cx, baseY - 17); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,19,17,.35)';
  ctx.beginPath(); ctx.moveTo(cx - 4, o.y + 20); ctx.lineTo(cx - 2, baseY - 18); ctx.stroke();

  ctx.fillStyle = 'rgba(120,150,105,.16)';
  ctx.beginPath(); ctx.ellipse(o.x + 7, baseY - 3, 7, 2.4, -.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawMap() {
  const W = CONFIG.world.w, H = CONFIG.world.h;
  if (!Art.floorPattern) Art.floorPattern = buildFloorPattern();
  ctx.fillStyle = Art.floorPattern || CONFIG.colors.floor;
  ctx.fillRect(0, 0, W, H);

  for (const s of inkSpots) {
    ctx.fillStyle = `rgba(0,0,0,${s.a})`;
    ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * .7, s.x * .01, 0, Math.PI * 2); ctx.fill();
  }

  for (const r of MAP.rooms) {
    const guest = r.type === 'guest', hall = r.type === 'hall';
    ctx.fillStyle = guest ? 'rgba(74,112,88,.20)' : hall ? 'rgba(150,105,38,.08)' : 'rgba(226,214,190,.052)';
    rr(r.x, r.y, r.w, r.h, 16); ctx.fill();
  }

  drawCarpets();

  for (const r of MAP.rooms) {
    drawRoomFrame(r);
    drawRoomLabel(r);

    if (r.type === 'guest') {
      ctx.fillStyle = 'rgba(236,231,218,.08)';
      rr(r.x + 28, r.y + 62, 76, 42, 8); ctx.fill();
      rr(r.x + 132, r.y + 62, 76, 42, 8); ctx.fill();
      rr(r.x + 80, r.y + 128, 86, 46, 8); ctx.fill();
      ctx.fillStyle = 'rgba(190,224,201,.34)'; ctx.font = '12px "Microsoft YaHei"';
      ctx.textAlign = 'left';
      ctx.fillText('恶灵禁入 · 离开后 1 秒保护', r.x + 16, r.y + r.h - 18);
    }
  }

  ctx.fillStyle = CONFIG.colors.wall;
  ctx.fillRect(0, 0, W, CONFIG.world.wall); ctx.fillRect(0, H - CONFIG.world.wall, W, CONFIG.world.wall);
  ctx.fillRect(0, 0, CONFIG.world.wall, H); ctx.fillRect(W - CONFIG.world.wall, 0, CONFIG.world.wall, H);

  ctx.strokeStyle = 'rgba(236,231,218,.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 56) {
    ctx.beginPath(); ctx.moveTo(x, 4); ctx.lineTo(x + 18, CONFIG.world.wall - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 20, H - CONFIG.world.wall + 4); ctx.lineTo(x + 4, H - 4); ctx.stroke();
  }
  for (let y = 0; y < H; y += 56) {
    ctx.beginPath(); ctx.moveTo(4, y); ctx.lineTo(CONFIG.world.wall - 4, y + 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W - CONFIG.world.wall + 4, y + 20); ctx.lineTo(W - 4, y + 4); ctx.stroke();
  }

  for (const w of MAP.walls) {
    ctx.fillStyle = '#100f0e'; rr(w.x - 3, w.y - 3, w.w + 6, w.h + 6, 4); ctx.fill();
    ctx.fillStyle = '#24211d'; rr(w.x, w.y, w.w, w.h, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(236,231,218,.12)'; ctx.lineWidth = 1; ctx.stroke();
  }

  for (const o of MAP.obstacles) {
    if (o.kind === 'planter') { drawPlanter(o); continue; }
    if (o.kind === 'statue') { drawStatue(o); continue; }

    if (o.kind === 'table') {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.36)';
      rr(o.x + 3, o.y + 5, o.w, o.h, 7); ctx.fill();
      const wood = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
      wood.addColorStop(0, '#5a3824'); wood.addColorStop(.55, '#352015'); wood.addColorStop(1, '#1d120d');
      ctx.fillStyle = wood;
      rr(o.x, o.y, o.w, o.h, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(202,157,91,.42)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(235,205,150,.13)'; ctx.lineWidth = 1;
      for (let x = o.x + 28; x < o.x + o.w; x += 34) {
        ctx.beginPath(); ctx.moveTo(x, o.y + 4); ctx.lineTo(x - 5, o.y + o.h - 4); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(226,214,184,.55)';
      rr(o.x + o.w * .38, o.y + 7, 34, 22, 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,32,38,.62)';
      rr(o.x + o.w * .38 + 5, o.y + 11, 24, 3, 1); ctx.fill();
      ctx.restore();
      continue;
    }

    if (o.kind === 'crate') {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.34)';
      rr(o.x + 2, o.y + 4, o.w, o.h, 4); ctx.fill();
      const wood = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
      wood.addColorStop(0, '#6b472c'); wood.addColorStop(1, '#332014');
      ctx.fillStyle = wood;
      rr(o.x, o.y, o.w, o.h, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(214,166,101,.42)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.strokeStyle = 'rgba(20,12,8,.5)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(o.x + 5, o.y + 4); ctx.lineTo(o.x + o.w - 5, o.y + o.h - 4);
      ctx.moveTo(o.x + o.w - 5, o.y + 4); ctx.lineTo(o.x + 5, o.y + o.h - 4);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    if (o.kind === 'shelf') {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.34)';
      rr(o.x + 2, o.y + 4, o.w, o.h, 4); ctx.fill();
      const wood = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
      wood.addColorStop(0, '#4b2e1e'); wood.addColorStop(1, '#21140d');
      ctx.fillStyle = wood;
      rr(o.x, o.y, o.w, o.h, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(199,151,88,.34)'; ctx.lineWidth = 1.2; ctx.stroke();
      const bookColors = ['#6e2b31', '#314d52', '#665638', '#4b3b61', '#3f5b3d'];
      let seed = Math.floor(o.x * 13 + o.y * 7);
      for (let x = o.x + 5; x < o.x + o.w - 5; x += 7) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const bh = 5 + (seed % 4);
        ctx.fillStyle = bookColors[seed % bookColors.length];
        ctx.globalAlpha = .72;
        ctx.fillRect(x, o.y + o.h - 3 - bh, 4, bh);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(226,190,125,.22)';
      ctx.beginPath(); ctx.moveTo(o.x + 3, o.y + o.h / 2); ctx.lineTo(o.x + o.w - 3, o.y + o.h / 2); ctx.stroke();
      ctx.restore();
      continue;
    }

    ctx.fillStyle = CONFIG.colors.obstacle;
    rr(o.x, o.y, o.w, o.h, 5); ctx.fill();
    ctx.strokeStyle = CONFIG.colors.line; ctx.lineWidth = 1.5; ctx.stroke();
  }
}

function drawWindowsAndPallets() {
  for (const w of MAP.windows) {
    ctx.save();
    ctx.fillStyle = 'rgba(140,190,220,.16)';
    rr(w.x, w.y, w.w, w.h, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,245,.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(236,231,218,.34)'; ctx.lineWidth = 1.5;
    if (w.orient === 'h') {
      ctx.beginPath(); ctx.moveTo(w.x + w.w / 2, w.y + 2); ctx.lineTo(w.x + w.w / 2, w.y + w.h - 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(w.x + 2, w.y + w.h / 2); ctx.lineTo(w.x + w.w - 2, w.y + w.h / 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(190,225,245,.5)'; ctx.font = '700 10px "Microsoft YaHei"'; ctx.textAlign = 'center';
    ctx.fillText('窗', w.cx, w.orient === 'h' ? w.y - 7 : w.y - 7);
    ctx.restore();
  }

  for (const p of MAP.pallets) {
    ctx.save();
    if (p.state === 'ready') {
      ctx.fillStyle = '#6e4b27';
      if (p.orient === 'h') { rr(p.x + 4, p.y - 5, p.w - 8, 8, 2); ctx.fill(); }
      else { rr(p.x - 5, p.y + 4, 8, p.h - 8, 2); ctx.fill(); }
      ctx.strokeStyle = '#b98a4b'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(236,231,218,.55)'; ctx.font = '700 10px "Microsoft YaHei"'; ctx.textAlign = 'center';
      ctx.fillText('板', p.cx, p.orient === 'h' ? p.y - 9 : p.y - 8);
    } else if (p.state === 'dropped') {
      ctx.fillStyle = '#7a522b';
      rr(p.x - 3, p.y - 3, p.w + 6, p.h + 6, 4); ctx.fill();
      ctx.strokeStyle = '#c49350'; ctx.lineWidth = 2;
      if (p.orient === 'h') {
        for (let x = p.x + 8; x < p.x + p.w; x += 16) { ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x, p.y + p.h); ctx.stroke(); }
      } else {
        for (let y = p.y + 8; y < p.y + p.h; y += 16) { ctx.beginPath(); ctx.moveTo(p.x, y); ctx.lineTo(p.x + p.w, y); ctx.stroke(); }
      }
      ctx.strokeStyle = 'rgba(30,18,8,.7)'; ctx.lineWidth = 2; rr(p.x - 3, p.y - 3, p.w + 6, p.h + 6, 4); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(110,75,39,.45)';
      for (let i = 0; i < 4; i++) {
        const ox = (i - 1.5) * 13, oy = (i % 2) * 8;
        if (p.orient === 'h') ctx.fillRect(p.cx + ox - 8, p.cy + oy - 2, 16, 4);
        else ctx.fillRect(p.cx + oy - 2, p.cy + ox - 8, 4, 16);
      }
    }
    ctx.restore();
  }
}

function drawLockers() {
  const k = game.killer;
  for (const l of MAP.lockers) {
    const occupant = l.occupantId ? getSurvivor(l.occupantId) : null;
    const alert = l.witnessUntil > game.elapsed;
    const searching = k.action?.lockerId === l.id && ['pullLocker', 'searchLocker'].includes(k.action.type);
    const jit = searching ? frameJitter(l.id.charCodeAt(1) * 9, true, 1.2) : { x: 0, y: 0 };
    const pulse = .5 + Math.sin(nowSec * (alert ? 10 : 2.4)) * .5;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.36)';
    ctx.beginPath();
    ctx.ellipse(l.cx ?? (l.x + l.w / 2), l.y + l.h + 7, l.w * .72, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(l.x + l.w / 2 + jit.x, l.y + l.h / 2 + jit.y);
    if (alert) {
      ctx.shadowColor = `rgba(255,76,68,${.55 + pulse * .35})`;
      ctx.shadowBlur = 16 + pulse * 10;
    }
    const grad = ctx.createLinearGradient(0, -l.h / 2, 0, l.h / 2);
    grad.addColorStop(0, alert ? '#5b2928' : '#3a3933');
    grad.addColorStop(.52, alert ? '#321b1b' : '#24241f');
    grad.addColorStop(1, '#11110f');
    ctx.fillStyle = grad;
    rr(-l.w / 2, -l.h / 2, l.w, l.h, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = alert ? '#ff7770' : 'rgba(196,184,154,.34)';
    ctx.lineWidth = alert ? 2 : 1.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(236,231,218,.13)';
    ctx.lineWidth = 1;
    if (l.orient === 'v') {
      ctx.beginPath(); ctx.moveTo(0, -l.h / 2 + 4); ctx.lineTo(0, l.h / 2 - 4); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(-8, -13 + i * 5, 6, 2);
        ctx.fillRect(3, -13 + i * 5, 6, 2);
      }
      ctx.fillStyle = alert ? '#ff9a94' : '#b8a982';
      ctx.fillRect(7, 1, 2.5, 8);
    } else {
      ctx.beginPath(); ctx.moveTo(-l.w / 2 + 4, 0); ctx.lineTo(l.w / 2 - 4, 0); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      for (let i = 0; i < 3; i++) ctx.fillRect(-13 + i * 7, -8, 4, 2);
      ctx.fillStyle = alert ? '#ff9a94' : '#b8a982';
      ctx.fillRect(1, 6, 8, 2.5);
    }

    if (occupant) {
      const dot = occupant.isPlayer ? '#9ed4ff' : '#b9e7c2';
      ctx.fillStyle = dot;
      ctx.globalAlpha = .82;
      ctx.beginPath();
      ctx.arc(l.orient === 'v' ? -7 : 0, l.orient === 'v' ? 12 : 8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (alert) {
      ctx.fillStyle = `rgba(255,118,110,${.75 + pulse * .25})`;
      ctx.font = '900 18px "Microsoft YaHei"';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -l.h / 2 - 8);
    }
    ctx.restore();

    if (searching) {
      const ratio = clamp(k.action.elapsed / k.action.duration, 0, 1);
      progressArc(l.fx, l.fy - 8, ratio, k.action.witnessed ? '#ff6f67' : '#d6a15b', 25);
    }
  }
}

function drawDiskIcon(x, y, scale = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = CONFIG.colors.disk; rr(-11, -7, 22, 14, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(40,32,20,.65)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#6b5d42'; ctx.fillRect(-5, -3, 10, 3);
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(-8, 3, 5, 1.5);
  ctx.restore();
}

function progressArc(x, y, ratio, color, radius = 31) {
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,.42)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(ratio, 0, 1)); ctx.stroke();
  ctx.restore();
}

function frameJitter(seed, active, power = 1) {
  if (!active) return { x: 0, y: 0, frame: 0 };
  const frame = Math.floor(nowSec * 15 + seed);
  const table = [[-1, 0], [1, -1], [0, 1], [1, 0], [-1, 1], [0, -1]];
  const [x, y] = table[frame % table.length];
  return { x: x * power, y: y * power, frame };
}

function drawCipherMachine(id, p, a, disk, acting) {
  const active = !!acting;
  const jit = frameJitter(id.charCodeAt(0) * 3, active, 1.15);
  const body = a.completed ? '#5a4824' : a.needsReexport ? '#663431' : '#285756';
  const edge = a.needsReexport ? '#ff8a82' : a.completed ? '#e0b95c' : '#6fb7b3';
  const pct = !a.decoded ? clamp(a.decodeProgress / CONFIG.decodeTimeSec, 0, 1) : 1;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.34)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 27, 36, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(p.x + jit.x, p.y + jit.y);

  // 外接电缆
  ctx.strokeStyle = 'rgba(10,9,8,.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-25, 17); ctx.quadraticCurveTo(-43, 27, -48, 38); ctx.stroke();

  // 机箱与斜面键盘
  const grad = ctx.createLinearGradient(0, -28, 0, 24);
  grad.addColorStop(0, '#3a403d'); grad.addColorStop(.48, body); grad.addColorStop(1, '#151b1a');
  ctx.fillStyle = grad; rr(-31, -18, 62, 42, 8); ctx.fill();
  ctx.strokeStyle = edge; ctx.globalAlpha = .8; ctx.lineWidth = 1.8; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(7,15,15,.78)';
  ctx.beginPath(); ctx.moveTo(-24, -15); ctx.lineTo(18, -15); ctx.lineTo(25, -2); ctx.lineTo(-27, -2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(159,220,214,.25)'; ctx.lineWidth = 1; ctx.stroke();

  // 屏幕字符
  ctx.fillStyle = a.completed ? '#f3d58a' : a.needsReexport ? '#ffaaa4' : '#c9f1ec';
  ctx.font = '900 14px ui-monospace,Consolas,monospace'; ctx.textAlign = 'center';
  ctx.fillText(a.completed ? '✓' : a.needsReexport ? '!' : id, -5, -4);

  // 键盘格
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      ctx.fillStyle = active && (jit.frame + r + c) % 3 === 0 ? '#9ed4d1' : 'rgba(218,232,226,.34)';
      rr(-22 + c * 9, 5 + r * 7, 5.5, 3.5, 1.2); ctx.fill();
    }
  }

  // 旋转齿轮
  const gearRot = nowSec * (active ? 7 : .7);
  for (const [gx, gy, gr] of [[22, 10, 8], [13, 17, 5]]) {
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(gearRot * (gr > 6 ? 1 : -1.4));
    ctx.fillStyle = 'rgba(224,185,92,.72)';
    for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-1.4, -gr - 2, 2.8, 4); }
    ctx.beginPath(); ctx.arc(0, 0, gr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#18201f'; ctx.beginPath(); ctx.arc(0, 0, gr * .42, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 状态灯
  const lamp = a.needsReexport ? '#ff6f67' : a.completed ? '#f0cf78' : active ? '#8ff0e7' : '#4c807c';
  ctx.shadowColor = lamp; ctx.shadowBlur = active || a.needsReexport ? 12 : 5;
  ctx.fillStyle = lamp; ctx.beginPath(); ctx.arc(24, -12, 4, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;

  // 打印纸
  ctx.save();
  ctx.translate(-2, -24 + (active ? Math.sin(nowSec * 18) * .8 : 0));
  ctx.rotate(-.05);
  ctx.fillStyle = '#ddd4bd'; ctx.fillRect(-13, -10, 26, 13);
  ctx.strokeStyle = 'rgba(60,52,40,.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(8, -6); ctx.moveTo(-8, -2); ctx.lineTo(5, -2); ctx.stroke();
  ctx.restore();

  if (active) {
    ctx.strokeStyle = 'rgba(158,212,209,.55)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const yy = -12 + i * 11 + ((jit.frame % 2) * 2);
      ctx.beginPath(); ctx.moveTo(-38 - i * 3, yy); ctx.lineTo(-33 - i * 3, yy + 2); ctx.stroke();
    }
  }

  // 进度底条
  ctx.fillStyle = 'rgba(0,0,0,.42)'; rr(-27, 25, 54, 6, 3); ctx.fill();
  ctx.fillStyle = a.needsReexport ? '#e0716b' : '#8fd2ce';
  rr(-27, 25, 54 * (a.completed ? 1 : pct), 6, 3); ctx.fill();

  ctx.fillStyle = a.needsReexport ? '#ffb0aa' : 'rgba(236,231,218,.72)';
  ctx.font = '700 10px "Microsoft YaHei"';
  const label = !a.decoded ? `密码机 ${Math.floor(pct * 100)}%` : a.needsReexport ? '需重新导出' : a.completed ? '已完成' : `密码机 ${id}`;
  ctx.fillText(label, 0, 43);

  if (disk?.state === 'on_machine') {
    ctx.shadowColor = 'rgba(230,217,184,.55)'; ctx.shadowBlur = 12;
    drawDiskIcon(27, -39 + Math.sin(nowSec * 2.4 + disk.bob) * 3, .82);
    ctx.shadowBlur = 0;
  }
  if (game.debug) { ctx.fillStyle = '#ff8f88'; ctx.font = '11px Consolas'; ctx.fillText(`真:${sideName(a.truthSide)}`, 0, -48); }
  ctx.restore();

  if (acting) progressArc(p.x, p.y - 1, acting.action.elapsed / acting.action.duration, '#9ed4d1', 35);
}

function drawMachines() {
  for (const id of CONFIG.archiveIds) {
    const a = game.archives[id], p = MAP.machines[id], disk = game.disks[id];
    const acting = game.survivors.find(s => s.action?.archiveId === id && ['decode', 'reexport'].includes(s.action.type));
    drawCipherMachine(id, p, a, disk, acting);
  }
}

function drawVerifyTerminal(t) {
  const actor = game.survivors.find(s => s.action?.type === 'verify' && s.action.terminalId === t.id);
  const active = !!actor;
  const danger = t.altered;
  const jit = frameJitter(t.id.charCodeAt(1) * 5, active || (danger && t.floatUntil > game.elapsed), danger ? 1.5 : 1);
  const main = danger ? '#7d2d2d' : '#4d447f';
  const line = danger ? '#ff7770' : '#a79bff';
  const pulse = .5 + Math.sin(nowSec * (danger ? 9 : 3)) * .5;

  ctx.save();
  const glow = danger ? `rgba(220,70,64,${.22 + pulse * .18})` : `rgba(122,111,176,${.2 + pulse * .08})`;
  const grad = ctx.createRadialGradient(t.x, t.y - 8, 4, t.x, t.y, 68);
  grad.addColorStop(0, glow); grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(t.x, t.y, 68, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,.36)';
  ctx.beginPath(); ctx.ellipse(t.x, t.y + 31, 27, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(t.x + jit.x, t.y + jit.y);

  // 底座、立柱和校验环
  ctx.fillStyle = '#17151c'; rr(-20, 18, 40, 12, 4); ctx.fill();
  ctx.fillStyle = '#292536'; rr(-9, -8, 18, 28, 5); ctx.fill();
  ctx.strokeStyle = line; ctx.globalAlpha = .65; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(0, -22);
  ctx.rotate(active ? nowSec * 2.4 : Math.sin(nowSec * 1.2) * .08);
  ctx.strokeStyle = line; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([8, 7]); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  const headGrad = ctx.createLinearGradient(0, -42, 0, -4);
  headGrad.addColorStop(0, danger ? '#9b3b38' : '#665aa3'); headGrad.addColorStop(1, main);
  ctx.fillStyle = headGrad; rr(-18, -38, 36, 34, 8); ctx.fill();
  ctx.strokeStyle = line; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = 'rgba(8,8,15,.78)'; rr(-12, -32, 24, 20, 4); ctx.fill();

  if (active) {
    const scanY = -31 + ((nowSec * 26) % 18);
    ctx.fillStyle = danger ? 'rgba(255,120,112,.45)' : 'rgba(190,180,255,.42)';
    ctx.fillRect(-11, scanY, 22, 2);
  }
  ctx.fillStyle = danger ? '#ffd0cd' : '#e5e0ff';
  ctx.font = '900 18px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(danger ? '!' : '?', 0, -16);

  // 插卡口与 U 盘
  ctx.fillStyle = '#0d0c12'; rr(-13, 2, 26, 5, 2); ctx.fill();
  if (active || true) {
    const diskY = 10 + (active ? (jit.frame % 2) * 1.2 : Math.sin(nowSec * 2) * .8);
    drawDiskIcon(0, diskY, .58);
  }
  ctx.fillStyle = danger ? '#ff9a94' : 'rgba(236,231,218,.74)';
  ctx.font = '800 11px "Microsoft YaHei"';
  ctx.fillText(`校验 ${t.id}`, 0, 45);

  if (t.floatUntil > game.elapsed && t.floatText) {
    ctx.fillStyle = danger ? '#ff9a94' : '#bfe8d1';
    ctx.font = '900 13px "Microsoft YaHei"';
    ctx.fillText(t.floatText, 0, -55);
  }
  ctx.restore();

  if (actor) progressArc(t.x, t.y - 12, actor.action.elapsed / CONFIG.verifyTimeSec, '#cfc8ff', 35);
}

function drawSubmitTerminal(t) {
  const actor = game.survivors.find(s => s.action?.type === 'submit' && s.action.terminalId === t.id);
  const active = !!actor;
  const jit = frameJitter(t.id.charCodeAt(1) * 7, active, .9);
  ctx.save();
  const grad = ctx.createRadialGradient(t.x, t.y, 4, t.x, t.y, 66);
  grad.addColorStop(0, 'rgba(199,154,58,.28)'); grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(t.x, t.y, 66, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.beginPath(); ctx.ellipse(t.x, t.y + 29, 27, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(t.x + jit.x, t.y + jit.y);

  ctx.fillStyle = '#211a10'; rr(-22, 18, 44, 12, 4); ctx.fill();
  const body = ctx.createLinearGradient(0, -30, 0, 22);
  body.addColorStop(0, '#a47a2e'); body.addColorStop(.55, '#76551f'); body.addColorStop(1, '#2b2113');
  ctx.fillStyle = body; rr(-23, -25, 46, 46, 8); ctx.fill();
  ctx.strokeStyle = CONFIG.colors.submitLine; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,232,160,.16)'; rr(-15, -18, 30, 25, 4); ctx.fill();
  ctx.strokeStyle = '#f4d98e'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9, -11); ctx.lineTo(9, -11);
  ctx.moveTo(-9, -4); ctx.lineTo(9, -4);
  ctx.moveTo(-9, 3); ctx.lineTo(4, 3); ctx.stroke();
  if (active) {
    ctx.fillStyle = '#ffe6a1'; ctx.beginPath(); ctx.arc(17, -18, 3 + Math.sin(nowSec * 14), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(236,231,218,.78)'; ctx.font = '800 11px "Microsoft YaHei"'; ctx.textAlign = 'center';
  ctx.fillText(`定稿 ${t.id}`, 0, 43);
  ctx.restore();
  if (actor) progressArc(t.x, t.y - 2, actor.action.elapsed / CONFIG.submitTimeSec, '#ffe09a', 34);
}

function drawTerminals() {
  for (const t of MAP.verifyTerminals) drawVerifyTerminal(t);
  for (const t of MAP.submitTerminals) drawSubmitTerminal(t);
}

function drawDroppedDisks() {
  for (const d of Object.values(game.disks)) {
    if (!d || d.state !== 'dropped') continue;
    const y = d.y + Math.sin(nowSec * 3 + d.bob) * 3;
    ctx.save();
    ctx.shadowColor = 'rgba(230,217,184,.5)'; ctx.shadowBlur = 14;
    drawDiskIcon(d.x, y, 1.05); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(236,231,218,.75)'; ctx.font = '700 11px "Microsoft YaHei"'; ctx.textAlign = 'center';
    ctx.fillText(d.archiveId, d.x, y - 16);
    const breaker = game.killer.action?.type === 'destroy' && game.killer.action.archiveId === d.archiveId ? game.killer : null;
    if (breaker) progressArc(d.x, d.y, breaker.action.elapsed / CONFIG.destroyDiskSec, '#ff8078');
    ctx.restore();
  }
}

function actorIsMoving(actor) {
  if (actor.health === 'downed' || actor.action) return false;
  if (actor.vault) return true;
  if (actor.isPlayer) {
    return Input.keys.has('KeyW') || Input.keys.has('KeyA') || Input.keys.has('KeyS') || Input.keys.has('KeyD') ||
      Input.keys.has('ArrowUp') || Input.keys.has('ArrowLeft') || Input.keys.has('ArrowDown') || Input.keys.has('ArrowRight');
  }
  return Array.isArray(actor.path) && actor.path.length > 0;
}

function drawActor(actor) {
  if (actor.role === 'detective' && actor.hiddenIn) return;
  const isKiller = actor.role === 'killer';
  const img = isKiller ? Art.killer : Art.detectives[actor.artIndex];
  const h = isKiller ? 90 : 76, w = h * .72;
  const moving = actorIsMoving(actor);
  const walkFrame = moving ? Math.floor(actor.walk * .72) % 4 : Math.floor(nowSec * 1.5) % 2;
  const bobTable = [0, -2.4, -.5, -1.5];
  const leanTable = [-.035, .018, .035, -.012];
  const scaleXTable = [1, .985, 1.012, .992];
  const scaleYTable = [1.01, .985, 1.0, .995];
  const bob = moving ? bobTable[walkFrame] : Math.sin(nowSec * 2.2 + actor.x * .01) * .65;
  const lean = moving ? leanTable[walkFrame] : Math.sin(nowSec * 1.4) * .008;
  const sx = moving ? scaleXTable[walkFrame] : 1;
  const sy = moving ? scaleYTable[walkFrame] : 1 + Math.sin(nowSec * 2.2) * .006;
  const workTypes = ['decode', 'reexport', 'verify', 'submit', 'destroy', 'breakPallet'];
  const workJit = actor.action && workTypes.includes(actor.action.type)
    ? frameJitter(actor.x * .01 + actor.y * .02, true, .55)
    : { x: 0, y: 0 };
  const attackLunge = actor.action?.type === 'attack'
    ? Math.sin(clamp(actor.action.elapsed / CONFIG.attackWindupSec, 0, 1) * Math.PI) * 9
    : 0;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.36)';
  ctx.beginPath(); ctx.ellipse(actor.x, actor.y + 8, isKiller ? 20 : 15, 6, 0, 0, Math.PI * 2); ctx.fill();

  if (moving && walkFrame % 2 === 0 && !actor.vault) {
    ctx.fillStyle = 'rgba(214,202,172,.15)';
    ctx.beginPath();
    ctx.ellipse(actor.x - actor.facingX * 11, actor.y + 9, 8 + walkFrame, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.translate(actor.x + workJit.x, actor.y + 8 + bob + workJit.y);
  if (actor.facingX < -0.1) ctx.scale(-sx, sy); else ctx.scale(sx, sy);
  if (actor.health === 'downed') ctx.rotate(Math.PI / 2.2);
  else ctx.rotate(lean);
  ctx.translate(attackLunge, 0);

  if (img?.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -w / 2, -h + 12, w, h);
    if (actor.health === 'injured') {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(178,45,38,.20)';
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (actor.health === 'downed') {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(70,12,12,.28)';
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  } else {
    ctx.fillStyle = isKiller ? '#0b0b0d' : CONFIG.colors.detective;
    ctx.beginPath(); ctx.arc(0, -24, actor.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  if (actor.health === 'injured') {
    ctx.fillStyle = '#e0b25c'; ctx.font = '900 14px "Microsoft YaHei"'; ctx.textAlign = 'center';
    ctx.fillText('伤', actor.x + 18, actor.y - 50);
  }
  if (actor.health === 'downed') {
    ctx.fillStyle = '#ff8f88'; ctx.font = '900 13px "Microsoft YaHei"'; ctx.textAlign = 'center';
    ctx.fillText(`倒地 ${Math.ceil(actor.downTimer)}s`, actor.x, actor.y - 50);
  }

  if (actor.diskId) {
    drawDiskIcon(actor.x + 17, actor.y - 30 + Math.sin(nowSec * 3) * 1.2, .72);
  }
  if (actor.action && !actor.vault) {
    const colors = { decode: '#9ed4d1', reexport: '#9ed4d1', verify: '#cfc8ff', submit: '#ffe09a', destroy: '#ff8078', breakPallet: '#d6a15b', attack: '#ff5b52' };
    progressArc(actor.x, actor.y - 20, actor.action.elapsed / actor.action.duration, colors[actor.action.type] || '#fff', isKiller ? 25 : 22);
  }
  if (actor.stunUntil > game.elapsed) {
    ctx.fillStyle = '#ffe09a'; ctx.font = '900 18px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('★', actor.x, actor.y - 60 + Math.sin(nowSec * 8) * 3);
  }
  if (actor.isPlayer) {
    ctx.strokeStyle = 'rgba(150,210,255,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(actor.x, actor.y + 8, 19, 8, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = actor.isPlayer ? '#cfe9ff' : 'rgba(236,231,218,.62)';
  ctx.font = `${actor.isPlayer ? '800' : '600'} 10px "Microsoft YaHei"`; ctx.textAlign = 'center';
  ctx.fillText(actor.isPlayer ? '你' : actor.name, actor.x, actor.y + 24);
}

function drawKillerRange() {
  const k = game.killer;
  if (k.action?.type === 'attack') {
    const ratio = clamp(k.action.elapsed / CONFIG.attackWindupSec, 0, 1);
    ctx.save();
    ctx.fillStyle = `rgba(179,58,58,${.08 + ratio * .16})`;
    ctx.beginPath(); ctx.arc(k.x, k.y, CONFIG.attackRange, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,82,.7)'; ctx.setLineDash([7, 6]); ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
}

function drawMinimap() {
  const mw = 178, mh = mw * CONFIG.world.h / CONFIG.world.w, mx = viewW - mw - 18, my = 112;
  ctx.save();
  ctx.fillStyle = 'rgba(12,11,10,.7)'; rr(mx - 8, my - 8, mw + 16, mh + 28, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(236,231,218,.18)'; ctx.stroke();
  const sx = mw / CONFIG.world.w, sy = mh / CONFIG.world.h;
  for (const r of MAP.rooms) {
    ctx.fillStyle = r.type === 'guest' ? 'rgba(95,127,104,.45)' : 'rgba(236,231,218,.15)';
    ctx.fillRect(mx + r.x * sx, my + r.y * sy, r.w * sx, r.h * sy);
  }
  for (const c of MAP.carpets || []) {
    ctx.fillStyle = 'rgba(150,38,46,.55)';
    ctx.fillRect(mx + c.x * sx, my + c.y * sy, Math.max(2, c.w * sx), Math.max(2, c.h * sy));
  }
  for (const w of MAP.windows) { ctx.fillStyle = '#9ed0e8'; ctx.fillRect(mx + w.cx * sx - 1, my + w.cy * sy - 1, 3, 3); }
  for (const p of MAP.pallets) { ctx.fillStyle = p.state === 'dropped' ? '#c49350' : 'rgba(196,147,80,.5)'; ctx.fillRect(mx + p.cx * sx - 1, my + p.cy * sy - 1, 3, 3); }
  for (const l of MAP.lockers) {
    ctx.fillStyle = l.witnessUntil > game.elapsed ? '#ff6f67' : l.occupantId ? '#8fb99a' : 'rgba(196,184,154,.45)';
    ctx.fillRect(mx + (l.x + l.w / 2) * sx - 1.5, my + (l.y + l.h / 2) * sy - 1.5, 3, 3);
  }
  for (const id of CONFIG.archiveIds) {
    const p = MAP.machines[id]; ctx.fillStyle = game.archives[id].completed ? CONFIG.colors.submitLine : CONFIG.colors.machineLine;
    ctx.fillRect(mx + p.x * sx - 2, my + p.y * sy - 2, 4, 4);
  }
  for (const s of game.survivors) {
    ctx.fillStyle = s.health === 'downed' ? '#ff7770' : s.isPlayer ? '#9ed4ff' : '#b9e7c2';
    ctx.beginPath(); ctx.arc(mx + s.x * sx, my + s.y * sy, s.isPlayer ? 3.6 : 2.8, 0, Math.PI * 2); ctx.fill();
  }
  const k = game.killer;
  ctx.fillStyle = '#e34b43'; ctx.beginPath(); ctx.arc(mx + k.x * sx, my + k.y * sy, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(236,231,218,.55)'; ctx.font = '10px "Microsoft YaHei"'; ctx.textAlign = 'left';
  ctx.fillText('山庄平面图', mx, my + mh + 15);
  ctx.restore();
}

function drawOffscreenKiller() {
  const p = game.survivors[0], k = game.killer;
  const sx = k.x - camX, sy = k.y - camY;
  if (sx > -30 && sx < viewW + 30 && sy > -30 && sy < viewH + 30) return;
  const cx = viewW / 2, cy = viewH / 2;
  const ang = Math.atan2(k.y - p.y, k.x - p.x);
  const x = clamp(cx + Math.cos(ang) * Math.min(viewW, viewH) * .38, 40, viewW - 40);
  const y = clamp(cy + Math.sin(ang) * Math.min(viewW, viewH) * .38, 70, viewH - 50);
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(227,75,67,.85)';
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);
  updateCamera();
  ctx.save(); ctx.translate(-camX, -camY);
  drawMap();
  drawWindowsAndPallets();
  drawLockers();
  drawDroppedDisks();
  drawMachines();
  drawTerminals();
  for (const s of game.survivors) drawActor(s);
  drawKillerRange();
  drawActor(game.killer);
  ctx.restore();
  if (game.phase === 'playing') { drawMinimap(); drawOffscreenKiller(); }
}
