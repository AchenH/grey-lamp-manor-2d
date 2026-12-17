'use strict';

const PathGrid = {
  // 寻路网格比渲染地砖更细：板窗、柜机之间常见 50–70px 窄口，
  // 40px 网格叠加碰撞膨胀后会把真实可通过的缝隙误判成封闭房间。
  tile: 20,
  cols: CONFIG.world.w / 20,
  rows: CONFIG.world.h / 20,
  blocked: null,

  idx(cx, cy) { return cy * this.cols + cx; },
  inBounds(cx, cy) { return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows; },
  isBlocked(cx, cy) {
    if (!this.inBounds(cx, cy)) return true;
    return !!this.blocked[this.idx(cx, cy)];
  },

  rebuild() {
    this.blocked = new Uint8Array(this.cols * this.rows);
    const markRect = (r, pad = 9) => {
      const x0 = Math.floor((r.x - pad) / this.tile);
      const y0 = Math.floor((r.y - pad) / this.tile);
      const x1 = Math.floor((r.x + r.w + pad) / this.tile);
      const y1 = Math.floor((r.y + r.h + pad) / this.tile);
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (this.inBounds(cx, cy)) this.blocked[this.idx(cx, cy)] = 1;
        }
      }
    };

    for (const r of MAP.colliders) markRect(r);
    for (const p of MAP.pallets) {
      if (p.state === 'dropped') markRect(p, 7);
    }
    // 窗户在寻路网格中保留为可通过格；实际移动由翻越动作处理。
  },

  worldToCell(x, y) {
    return { cx: clamp(Math.floor(x / this.tile), 0, this.cols - 1), cy: clamp(Math.floor(y / this.tile), 0, this.rows - 1) };
  },
  cellCenter(cx, cy) {
    return { x: cx * this.tile + this.tile / 2, y: cy * this.tile + this.tile / 2 };
  },

  nearestWalkable(x, y) {
    const { cx, cy } = this.worldToCell(x, y);
    if (!this.isBlocked(cx, cy)) return this.cellCenter(cx, cy);
    for (let radius = 1; radius < Math.max(this.cols, this.rows); radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const nx = cx + dx, ny = cy + dy;
          if (this.inBounds(nx, ny) && !this.isBlocked(nx, ny)) return this.cellCenter(nx, ny);
        }
      }
    }
    return { x, y };
  },

  findPath(sx, sy, tx, ty) {
    const start = this.worldToCell(sx, sy);
    const rawGoal = this.nearestWalkable(tx, ty);
    const goal = this.worldToCell(rawGoal.x, rawGoal.y);
    if (this.isBlocked(start.cx, start.cy)) {
      const fixed = this.nearestWalkable(sx, sy);
      Object.assign(start, this.worldToCell(fixed.x, fixed.y));
    }

    const startKey = this.idx(start.cx, start.cy);
    const goalKey = this.idx(goal.cx, goal.cy);
    if (startKey === goalKey) return [rawGoal];

    const open = [{ cx: start.cx, cy: start.cy, g: 0, f: 0, key: startKey }];
    const came = new Map();
    const gScore = new Map([[startKey, 0]]);
    const closed = new Set();
    let bestKey = startKey;
    let bestNode = { cx: start.cx, cy: start.cy };
    let bestDistance = Math.hypot(start.cx - goal.cx, start.cy - goal.cy);
    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
    ];

    const reconstruct = (endCx, endCy, endKey, finalPoint) => {
      const cells = [];
      let key = endKey;
      let node = { cx: endCx, cy: endCy };
      while (key !== startKey) {
        cells.push(this.cellCenter(node.cx, node.cy));
        const prev = came.get(key);
        if (!prev) break;
        node = prev;
        key = this.idx(node.cx, node.cy);
      }
      cells.reverse();
      if (finalPoint) cells.push(finalPoint);
      return cells;
    };

    while (open.length) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift();
      if (cur.key === goalKey) {
        return reconstruct(goal.cx, goal.cy, goalKey, rawGoal);
      }
      if (closed.has(cur.key)) continue;
      closed.add(cur.key);

      const distanceToGoal = Math.hypot(cur.cx - goal.cx, cur.cy - goal.cy);
      if (distanceToGoal < bestDistance) {
        bestDistance = distanceToGoal;
        bestKey = cur.key;
        bestNode = { cx: cur.cx, cy: cur.cy };
      }

      for (const [dx, dy, cost] of dirs) {
        const nx = cur.cx + dx, ny = cur.cy + dy;
        if (!this.inBounds(nx, ny) || this.isBlocked(nx, ny)) continue;
        if (dx !== 0 && dy !== 0) {
          if (this.isBlocked(cur.cx + dx, cur.cy) || this.isBlocked(cur.cx, cur.cy + dy)) continue;
        }
        const nkey = this.idx(nx, ny);
        if (closed.has(nkey)) continue;
        const tentative = cur.g + cost;
        if (tentative >= (gScore.get(nkey) ?? Infinity)) continue;
        gScore.set(nkey, tentative);
        came.set(nkey, { cx: cur.cx, cy: cur.cy });
        const h = Math.hypot(goal.cx - nx, goal.cy - ny);
        open.push({ cx: nx, cy: ny, key: nkey, g: tentative, f: tentative + h });
      }
    }

    // 机器/柜子中心可能被膨胀网格围入不可达格；返回到达范围内最近的连通格，
    // 实际交互由距离判定与角色碰撞完成，避免 Bot 因终点在障碍内而完全无路径。
    if (bestKey !== startKey) {
      return reconstruct(bestNode.cx, bestNode.cy, bestKey, this.cellCenter(bestNode.cx, bestNode.cy));
    }
    return null;
  }
};

PathGrid.rebuild();
