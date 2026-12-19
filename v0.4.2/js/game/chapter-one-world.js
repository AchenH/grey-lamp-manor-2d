(function (GL) {
  'use strict';

  var DETECTIVE_SPRITE_H = 420;
  var WUSHEN_SPRITE_H = 470;
  var FRAME_ASPECT = 896 / 768;
  var WALL_T = 26;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexToRgba(hex, alpha) {
    var value = String(hex || '#ffffff').replace('#', '');
    if (value.length === 3) value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    var num = parseInt(value, 16);
    if (!isFinite(num)) return 'rgba(255,255,255,' + alpha + ')';
    var r = (num >> 16) & 255;
    var g = (num >> 8) & 255;
    var b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function ChapterOneWorld(options) {
    options = options || {};
    this.canvas = options.canvas;
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.data = options.data || (GL.chapterOne && GL.chapterOne.map);
    this.chapter = options.chapter || GL.chapterOne;
    this.images = options.images || {};
    this.selectedId = options.selectedId || 'fengyi';
    this.world = this.data;
    this.map = this.data;
    this.cell = this.map.cell || 20;
    this.cols = Math.ceil(this.map.width / this.cell);
    this.rows = Math.ceil(this.map.height / this.cell);
    this.time = 0;
    this.floorMask = new Uint8Array(this.cols * this.rows);
    this.walkMask = new Uint8Array(this.cols * this.rows);
    this.floorEdges = [];
    this.props = [];
    this.customs = this.map.customs || [];
    this.customVisibility = {};
    this.targets = [];
    this.npcs = [];
    this.killer = null;
    this.chaseActive = false;
    this.followPath = [];
    this.pathTimer = 0;
    this.camera = { x: 0, y: 0 };
    this.zoom = 0.8;
    this.view = { w: 1280, h: 720, dpr: 1 };
    this.input = { x: 0, y: 0 };
    this.bgCanvas = null;
    this.bgScale = this.map.bgScale || 0.8;
    this.player = {
      id: this.selectedId,
      x: this.map.playerSpawn.x,
      y: this.map.playerSpawn.y,
      facing: 1,
      moving: false,
      animTime: 0,
      speed: this.map.playerSpeed,
      radius: this.map.playerRadius
    };
    this.playerChar = this.chapter.characters[this.selectedId];
    this.playerIdleImage = this.img(this.playerChar && this.playerChar.idle);
    this.playerFrames = this.getFrameImages(this.playerChar && this.playerChar.walkFrames);
    this.buildMasks();
    this.buildProps();
    this.buildKillerMask();
    this.resize();
    this.teleport(this.player.x, this.player.y, true);
  }

  ChapterOneWorld.prototype.img = function (path) {
    if (!path) return null;
    return this.images[path] || null;
  };

  ChapterOneWorld.prototype.getFrameImages = function (framePaths) {
    var self = this;
    return (framePaths || []).map(function (path) { return self.img(path); }).filter(Boolean);
  };

  ChapterOneWorld.prototype.rectToMask = function (mask, x, y, w, h, value) {
    var cell = this.cell;
    var x0 = Math.round(x / cell);
    var y0 = Math.round(y / cell);
    var x1 = Math.round((x + w) / cell);
    var y1 = Math.round((y + h) / cell);
    for (var cy = Math.max(0, y0); cy < Math.min(this.rows, y1); cy += 1) {
      for (var cx = Math.max(0, x0); cx < Math.min(this.cols, x1); cx += 1) {
        mask[cy * this.cols + cx] = value;
      }
    }
  };

  ChapterOneWorld.prototype.buildMasks = function () {
    this.map.zones.forEach(function (zone) {
      this.rectToMask(this.floorMask, zone.x, zone.y, zone.w, zone.h, 1);
    }, this);
    this.walkMask.set(this.floorMask);
    // Keep a copy of the floor grid boundaries for walls; props do not cut walls.
    var cell = this.cell;
    for (var y = 0; y < this.rows; y += 1) {
      for (var x = 0; x < this.cols; x += 1) {
        var idx = y * this.cols + x;
        if (!this.floorMask[idx]) continue;
        var left = x * cell;
        var top = y * cell;
        if (y === 0 || !this.floorMask[(y - 1) * this.cols + x]) {
          this.floorEdges.push({ side: 'up', x: left, y: top, w: cell, h: 1 });
        }
        if (y === this.rows - 1 || !this.floorMask[(y + 1) * this.cols + x]) {
          this.floorEdges.push({ side: 'down', x: left, y: top + cell, w: cell, h: 1 });
        }
        if (x === 0 || !this.floorMask[y * this.cols + x - 1]) {
          this.floorEdges.push({ side: 'left', x: left, y: top, w: 1, h: cell });
        }
        if (x === this.cols - 1 || !this.floorMask[y * this.cols + x + 1]) {
          this.floorEdges.push({ side: 'right', x: left + cell, y: top, w: 1, h: cell });
        }
      }
    }
  };

  ChapterOneWorld.prototype.buildProps = function () {
    var self = this;
    this.props = (this.map.props || []).map(function (prop) {
      var image = self.img(self.map.propBase + prop.asset + '.webp');
      var w = prop.w;
      var h = prop.h || (image ? w * image.height / image.width : w);
      var full = {
        id: prop.id,
        asset: prop.asset,
        image: image,
        x: prop.x,
        y: prop.y,
        w: w,
        h: h,
        solid: prop.solid !== false,
        wall: prop.wall === true,
        kind: prop.kind || 'prop'
      };
      if (full.solid) {
        var sw = Math.max(26, w * 0.58);
        var sd = Math.max(20, h * 0.20);
        full.solidRect = { x: prop.x - sw / 2, y: prop.y - sd, w: sw, h: sd };
        self.rectToMask(self.walkMask, full.solidRect.x, full.solidRect.y, full.solidRect.w, full.solidRect.h, 0);
      }
      return full;
    });
    var customProps = (this.map.customs || []).map(function (custom) {
      if (custom.style === 'plaques') {
        return {
          id: custom.id, style: custom.style, x: custom.x, y: custom.y,
          w: custom.w, h: custom.h, solid: false, kind: 'custom'
        };
      }
      return { id: custom.id, style: custom.style, x: custom.x, y: custom.y, r: custom.r, solid: false, kind: 'custom' };
    });
    this.thisPropsData = this.props;
    this.customProps = customProps;
    this.pallets = (this.map.pallets || []).map(function (pallet) {
      return {
        id: pallet.id,
        x: pallet.x,
        y: pallet.y,
        w: pallet.w || 150,
        h: pallet.h || 72,
        rotation: pallet.rotation || 0,
        state: pallet.state || 'ready'
      };
    });
  };

  ChapterOneWorld.prototype.buildKillerMask = function () {
    // Dijkstra-for-4Dummies: a clearance-aware path mask for the killer so its
    // feet never wedge into a furniture base when the player changes direction.
    var mask = new Uint8Array(this.cols * this.rows);
    var pad = Math.max(14, this.cell * 1.05);
    var samples = [
      [pad, 0], [-pad, 0], [0, pad], [0, -pad],
      [pad * 0.72, pad * 0.72], [-pad * 0.72, pad * 0.72],
      [pad * 0.72, -pad * 0.72], [-pad * 0.72, -pad * 0.72]
    ];
    for (var y = 0; y < this.rows; y += 1) {
      for (var x = 0; x < this.cols; x += 1) {
        var idx = y * this.cols + x;
        if (!this.walkMask[idx]) continue;
        var cx = (x + 0.5) * this.cell;
        var cy = (y + 0.5) * this.cell;
        var clear = true;
        for (var s = 0; s < samples.length; s += 1) {
          var sampleIdx = this.indexAt(cx + samples[s][0], cy + samples[s][1]);
          if (sampleIdx < 0 || !this.walkMask[sampleIdx]) { clear = false; break; }
        }
        if (clear) mask[idx] = 1;
      }
    }
    this.killerMask = mask;
  };

  ChapterOneWorld.prototype.cellCenter = function (cell) {
    return { x: (cell.x + 0.5) * this.cell, y: (cell.y + 0.5) * this.cell };
  };

  ChapterOneWorld.prototype.indexAt = function (x, y) {
    var cx = Math.floor(x / this.cell);
    var cy = Math.floor(y / this.cell);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1;
    return cy * this.cols + cx;
  };

  ChapterOneWorld.prototype.isWalkableCell = function (x, y) {
    var idx = this.indexAt(x, y);
    return idx >= 0 && this.walkMask[idx] === 1;
  };

  ChapterOneWorld.prototype.isWalkable = function (x, y, radius) {
    radius = radius == null ? this.map.playerRadius : radius;
    if (!this.isWalkableCell(x, y)) return false;
    var samples = [
      [radius, 0], [-radius, 0], [0, radius], [0, -radius],
      [radius * 0.7, radius * 0.7], [-radius * 0.7, radius * 0.7],
      [radius * 0.7, -radius * 0.7], [-radius * 0.7, -radius * 0.7]
    ];
    for (var i = 0; i < samples.length; i += 1) {
      if (!this.isWalkableCell(x + samples[i][0], y + samples[i][1])) return false;
    }
    return true;
  };

  ChapterOneWorld.prototype.findNearestWalkable = function (x, y, maxRadius) {
    if (this.isWalkable(x, y)) return { x: x, y: y };
    var cell = this.cell;
    var maxSteps = Math.ceil((maxRadius || 240) / cell);
    var cx = Math.floor(x / cell);
    var cy = Math.floor(y / cell);
    for (var r = 1; r <= maxSteps; r += 1) {
      for (var dy = -r; dy <= r; dy += 1) {
        for (var dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          var nx = cx + dx;
          var ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
          var px = (nx + 0.5) * cell;
          var py = (ny + 0.5) * cell;
          if (this.isWalkable(px, py)) return { x: px, y: py };
        }
      }
    }
    return { x: x, y: y };
  };

  ChapterOneWorld.prototype.getRoomAt = function (x, y) {
    var zones = this.map.zones;
    for (var i = 0; i < zones.length; i += 1) {
      var z = zones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z;
    }
    return null;
  };

  ChapterOneWorld.prototype.resize = function () {
    if (!this.canvas) return;
    var w = this.canvas.clientWidth || 1280;
    var h = this.canvas.clientHeight || 720;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.view = { w: w, h: h, dpr: dpr };
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.zoom = clamp(Math.min(w / 2200, h / 1240), 0.42, 0.82);
    this.clampCamera();
  };

  ChapterOneWorld.prototype.setInput = function (x, y) {
    this.input.x = x;
    this.input.y = y;
  };

  ChapterOneWorld.prototype.setPlayer = function (x, y, charId) {
    if (charId && this.chapter.characters[charId]) {
      this.selectedId = charId;
      this.player.id = charId;
      this.playerChar = this.chapter.characters[charId];
      this.playerIdleImage = this.img(this.playerChar.idle);
      this.playerFrames = this.getFrameImages(this.playerChar.walkFrames);
    }
    var pos = this.findNearestWalkable(x, y);
    this.player.x = pos.x;
    this.player.y = pos.y;
    this.player.moving = false;
    this.player.animTime = 0;
  };

  ChapterOneWorld.prototype.teleport = function (x, y, snapCamera) {
    this.setPlayer(x, y, this.selectedId);
    if (snapCamera) this.snapCamera();
  };

  ChapterOneWorld.prototype.setNpcs = function (list) {
    this.npcs = (list || []).map(function (npc) {
      var charData = this.chapter.characters[npc.id];
      return {
        id: npc.id,
        x: npc.x,
        y: npc.y,
        charData: charData,
        idleImage: charData ? this.img(charData.idle) : null,
        facing: npc.facing || 1,
        animTime: 0
      };
    }, this);
  };

  ChapterOneWorld.prototype.setTargets = function (targets) {
    this.targets = targets || [];
  };

  ChapterOneWorld.prototype.setCustomVisibility = function (visibility) {
    this.customVisibility = visibility || {};
  };

  ChapterOneWorld.prototype.getNearestTarget = function (x, y, maxRadius) {
    var best = null;
    var bestDist = Infinity;
    this.targets.forEach(function (target) {
      if (target.available === false) return;
      var dx = target.x - x;
      var dy = target.y - y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var limit = maxRadius == null ? target.radius : maxRadius;
      if (dist <= limit && dist < bestDist) {
        best = target;
        bestDist = dist;
      }
    });
    return best;
  };

  ChapterOneWorld.prototype.startChase = function (killerSpawn, playerSpawn) {
    if (playerSpawn) {
      var p = this.findNearestWalkable(playerSpawn.x, playerSpawn.y);
      this.player.x = p.x;
      this.player.y = p.y;
      this.snapCamera();
    }
    var k = this.findNearestWalkable(killerSpawn.x, killerSpawn.y);
    var kCell = this.findNearestWalkableCell(Math.floor(k.x / this.cell), Math.floor(k.y / this.cell), this.killerMask);
    if (kCell) k = this.cellCenter(kCell);
    var frames = this.getFrameImages(this.chapter.characters.wushen.chaseFrames);
    this.killer = {
      id: 'wushen',
      x: k.x,
      y: k.y,
      facing: 1,
      moving: false,
      animTime: 0,
      radius: 26,
      speed: (this.chapter.chase && this.chapter.chase.killerSpeed) || 236,
      frames: frames,
      idle: this.img(this.chapter.characters.wushen.idle),
      stunnedUntil: 0,
      path: []
    };
    this.chaseActive = true;
    this.pathTimer = 0;
    this.player.speed = (this.chapter.chase && this.chapter.chase.playerSpeed) || this.map.playerSpeed;
  };

  ChapterOneWorld.prototype.stopChase = function () {
    this.chaseActive = false;
    this.killer = null;
    this.followPath = [];
    this.player.speed = this.map.playerSpeed;
  };

  ChapterOneWorld.prototype.stunKiller = function (seconds) {
    if (!this.killer) return false;
    this.killer.stunnedUntil = this.time + seconds;
    this.killer.moving = false;
    this.killer.path = [];
    return true;
  };

  ChapterOneWorld.prototype.isKillerStunned = function () {
    return !!this.killer && this.time < this.killer.stunnedUntil;
  };

  ChapterOneWorld.prototype.update = function (dt) {
    dt = Math.min(0.05, Math.max(0, dt || 0));
    this.time += dt;
    this.updatePlayer(dt);
    this.updateNpcs(dt);
    this.updateKiller(dt);
    this.updateCamera(dt);
  };

  ChapterOneWorld.prototype.updatePlayer = function (dt) {
    var player = this.player;
    var ix = this.input.x;
    var iy = this.input.y;
    var len = Math.sqrt(ix * ix + iy * iy);
    var moved = false;
    player.moving = false;
    if (len > 0.08) {
      ix /= len;
      iy /= len;
      var speed = player.speed;
      var nextX = player.x + ix * speed * dt;
      var nextY = player.y + iy * speed * dt;
      if (this.isWalkable(nextX, player.y, player.radius)) {
        player.x = nextX;
        moved = true;
      }
      if (this.isWalkable(player.x, nextY, player.radius)) {
        player.y = nextY;
        moved = true;
      }
      if (ix < -0.1) player.facing = -1;
      else if (ix > 0.1) player.facing = 1;
    }
    player.moving = moved;
    if (moved) player.animTime += dt;
  };

  ChapterOneWorld.prototype.updateNpcs = function (dt) {
    this.npcs.forEach(function (npc) { npc.animTime += dt; });
  };

  ChapterOneWorld.prototype.updateKiller = function (dt) {
    var killer = this.killer;
    if (!killer || !this.chaseActive) return;
    killer.moving = false;
    if (this.time < killer.stunnedUntil) return;
    var dx = this.player.x - killer.x;
    var dy = this.player.y - killer.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 62) return;
    this.pathTimer -= dt;
    if (this.pathTimer <= 0 || !killer.path || killer.path.length === 0) {
      // Clearance-aware grid first, floor-only fallback second. The killer
      // follows cell centres and never applies a second ad-hoc radius check,
      // so a shrinking corner can no longer wedge it permanently against a
      // table leg or crate base.
      var path = this.findPath(killer.x, killer.y, this.player.x, this.player.y, this.killerMask);
      if (!path || path.length === 0) {
        path = this.findPath(killer.x, killer.y, this.player.x, this.player.y, this.walkMask);
      }
      killer.path = path || [];
      this.pathTimer = 0.28;
    }
    if (!killer.path || killer.path.length === 0) return;
    var target = killer.path[0];
    var tdx = target.x - killer.x;
    var tdy = target.y - killer.y;
    var tdist = Math.sqrt(tdx * tdx + tdy * tdy);
    while (tdist < 6 && killer.path.length > 1) {
      killer.path.shift();
      target = killer.path[0];
      tdx = target.x - killer.x;
      tdy = target.y - killer.y;
      tdist = Math.sqrt(tdx * tdx + tdy * tdy);
    }
    if (tdist < 0.01) return;
    var step = Math.min(tdist, killer.speed * dt);
    killer.x += (tdx / tdist) * step;
    killer.y += (tdy / tdist) * step;
    killer.moving = true;
    killer.animTime += dt;
    if (tdx < -0.1) killer.facing = -1;
    else if (tdx > 0.1) killer.facing = 1;
    if (killer.path.length && tdist < 24) killer.path.shift();
  };

  ChapterOneWorld.prototype.updateCamera = function (dt) {
    var viewW = this.view.w / this.zoom;
    var viewH = this.view.h / this.zoom;
    var tx = this.player.x - viewW / 2;
    var ty = this.player.y - viewH / 2;
    tx = this.clampAxis(tx, this.map.width, viewW);
    ty = this.clampAxis(ty, this.map.height, viewH);
    var amount = 1 - Math.exp(-7 * dt);
    this.camera.x = lerp(this.camera.x, tx, amount);
    this.camera.y = lerp(this.camera.y, ty, amount);
    this.clampCamera();
  };

  ChapterOneWorld.prototype.clampAxis = function (value, worldSize, viewSize) {
    if (viewSize >= worldSize) return (worldSize - viewSize) / 2;
    return clamp(value, 0, worldSize - viewSize);
  };

  ChapterOneWorld.prototype.clampCamera = function () {
    var viewW = this.view.w / this.zoom;
    var viewH = this.view.h / this.zoom;
    this.camera.x = this.clampAxis(this.camera.x, this.map.width, viewW);
    this.camera.y = this.clampAxis(this.camera.y, this.map.height, viewH);
  };

  ChapterOneWorld.prototype.snapCamera = function () {
    var viewW = this.view.w / this.zoom;
    var viewH = this.view.h / this.zoom;
    this.camera.x = this.clampAxis(this.player.x - viewW / 2, this.map.width, viewW);
    this.camera.y = this.clampAxis(this.player.y - viewH / 2, this.map.height, viewH);
  };

  /* ---------- Pathfinding ---------- */
  ChapterOneWorld.prototype.findPath = function (sx, sy, tx, ty, mask) {
    var cell = this.cell;
    var cols = this.cols;
    var rows = this.rows;
    var useMask = mask || this.walkMask;
    var start = { x: Math.floor(sx / cell), y: Math.floor(sy / cell) };
    if (start.x < 0 || start.y < 0 || start.x >= cols || start.y >= rows) return [];
    var startIdx = start.y * cols + start.x;
    if (!useMask[startIdx]) {
      var nearStart = this.findNearestWalkableCell(start.x, start.y, useMask);
      if (!nearStart) return [];
      start = nearStart;
      startIdx = start.y * cols + start.x;
    }
    var goal = { x: Math.floor(tx / cell), y: Math.floor(ty / cell) };
    if (goal.x < 0 || goal.y < 0 || goal.x >= cols || goal.y >= rows) return [];
    var goalIdx = goal.y * cols + goal.x;
    if (!useMask[goalIdx]) {
      var near = this.findNearestWalkableCell(goal.x, goal.y, useMask);
      if (!near) return [];
      goal = near;
      goalIdx = goal.y * cols + goal.x;
    }
    if (startIdx === goalIdx) return [this.cellCenter(goal)];
    var total = this.walkMask.length;
    var gScore = new Float32Array(total);
    var fScore = new Float32Array(total);
    var came = new Int32Array(total);
    var closed = new Uint8Array(total);
    for (var i = 0; i < total; i += 1) {
      gScore[i] = Infinity;
      fScore[i] = Infinity;
      came[i] = -1;
    }
    var startCell = start.y * cols + start.x;
    var load = [];
    gScore[startCell] = 0;
    fScore[startCell] = heuristic(start.x, start.y, goal.x, goal.y);
    heapPush(load, { idx: startCell, f: fScore[startCell] });
    var dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
    ];
    var found = false;
    while (load.length) {
      var current = heapPop(load);
      var currentIdx = current.idx;
      if (closed[currentIdx]) continue;
      if (currentIdx === goalIdx) { found = true; break; }
      closed[currentIdx] = 1;
      var cx = currentIdx % cols;
      var cy = Math.floor(currentIdx / cols);
      for (var d = 0; d < dirs.length; d += 1) {
        var dir = dirs[d];
        var nx = cx + dir[0];
        var ny = cy + dir[1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        var nIdx = ny * cols + nx;
        if (closed[nIdx]) continue;
        if (!useMask[nIdx]) continue;
        if (dir[0] !== 0 && dir[1] !== 0) {
          if (!useMask[cy * cols + nx] || !useMask[ny * cols + cx]) continue;
        }
        var tentative = gScore[currentIdx] + dir[2];
        if (tentative < gScore[nIdx]) {
          gScore[nIdx] = tentative;
          came[nIdx] = currentIdx;
          fScore[nIdx] = tentative + heuristic(nx, ny, goal.x, goal.y);
          heapPush(load, { idx: nIdx, f: fScore[nIdx] });
        }
      }
    }
    if (!found) return [];
    var path = [];
    var cur = goalIdx;
    var guard = 0;
    while (cur !== startCell && cur >= 0 && guard < total) {
      path.push({ x: (cur % cols + 0.5) * cell, y: (Math.floor(cur / cols) + 0.5) * cell });
      cur = came[cur];
      guard += 1;
    }
    path.reverse();
    return path;
  };

  ChapterOneWorld.prototype.findNearestWalkableCell = function (cx, cy, mask) {
    var useMask = mask || this.walkMask;
    for (var r = 1; r <= 6; r += 1) {
      for (var dy = -r; dy <= r; dy += 1) {
        for (var dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          var nx = cx + dx;
          var ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
          if (useMask[ny * this.cols + nx]) return { x: nx, y: ny };
        }
      }
    }
    return null;
  };

  function heuristic(x, y, tx, ty) {
    var dx = Math.abs(x - tx);
    var dy = Math.abs(y - ty);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  }

  function heapPush(heap, item) {
    heap.push(item);
    var index = heap.length - 1;
    while (index > 0) {
      var parent = Math.floor((index - 1) / 2);
      if (heap[parent].f <= heap[index].f) break;
      var tmp = heap[parent];
      heap[parent] = heap[index];
      heap[index] = tmp;
      index = parent;
    }
  }

  function heapPop(heap) {
    var root = heap[0];
    var last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      var index = 0;
      while (true) {
        var left = index * 2 + 1;
        var right = left + 1;
        var smallest = index;
        if (left < heap.length && heap[left].f < heap[smallest].f) smallest = left;
        if (right < heap.length && heap[right].f < heap[smallest].f) smallest = right;
        if (smallest === index) break;
        var tmp = heap[index];
        heap[index] = heap[smallest];
        heap[smallest] = tmp;
        index = smallest;
      }
    }
    return root;
  }

  /* ---------- Static map painting ---------- */
  ChapterOneWorld.prototype.buildBackground = function () {
    if (!this.ctx) return;
    var scale = this.bgScale;
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(this.map.width * scale));
    canvas.height = Math.max(1, Math.ceil(this.map.height * scale));
    var ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#030405';
    ctx.fillRect(0, 0, this.map.width, this.map.height);

    // Rooms first, then corridors and connectors on top of overlap seams.
    var zones = this.map.zones.slice().sort(function (a, b) {
      var order = { room: 0, corridor: 1, connector: 2 };
      return (order[a.kind] || 0) - (order[b.kind] || 0);
    });
    var self = this;
    zones.forEach(function (zone) { self.paintFloor(ctx, zone); });
    this.paintStairs(ctx);
    this.paintRugs(ctx);
    this.paintFloorInlays(ctx);
    this.paintFloorEdgeShadows(ctx);
    this.paintWalls(ctx);
    this.paintWindows(ctx);
    this.paintMainDoor(ctx);
    ctx.fillStyle = 'rgba(3, 6, 9, 0.10)';
    ctx.fillRect(0, 0, this.map.width, this.map.height);
    this.bgCanvas = canvas;
  };

  ChapterOneWorld.prototype.paintFloor = function (ctx, zone) {
    var image = this.img(this.map.floorBase + zone.floor + '.webp');
    ctx.save();
    ctx.beginPath();
    ctx.rect(zone.x, zone.y, zone.w, zone.h);
    ctx.clip();
    if (image) {
      var s = this.map.floorPatternScale && this.map.floorPatternScale[zone.floor]
        ? this.map.floorPatternScale[zone.floor] : 0.75;
      var tw = image.width * s;
      var th = image.height * s;
      var offX = -((zone.x * 0.41 + zone.y * 0.17 + zone.id.length * 37) % tw);
      var offY = -((zone.y * 0.31 + zone.id.length * 23) % th);
      for (var y = zone.y + offY - th; y < zone.y + zone.h; y += th) {
        for (var x = zone.x + offX - tw; x < zone.x + zone.w; x += tw) {
          ctx.drawImage(image, x, y, tw, th);
        }
      }
    } else {
      ctx.fillStyle = '#1d1a16';
      ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    }
    // Slight per-room tint and vignette keep the floor materials from looking flat.
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = zone.kind === 'room' ? 'rgba(126, 112, 94, 0.72)' : 'rgba(112, 114, 118, 0.68)';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.globalCompositeOperation = 'source-over';
    var g = ctx.createRadialGradient(
      zone.x + zone.w / 2, zone.y + zone.h / 2, Math.min(zone.w, zone.h) * 0.18,
      zone.x + zone.w / 2, zone.y + zone.h / 2, Math.max(zone.w, zone.h) * 0.72
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.restore();
  };

  ChapterOneWorld.prototype.paintStairs = function (ctx) {
    // A grand staircase in the connector between the hall and the gallery.
    ctx.save();
    ctx.beginPath();
    ctx.rect(2065, 1424, 470, 372);
    ctx.clip();
    for (var i = 0; i < 11; i += 1) {
      var y = 1432 + i * 33;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(10, 12, 14, 0.32)' : 'rgba(170, 130, 80, 0.08)';
      ctx.fillRect(2070, y, 460, 28);
      ctx.fillStyle = 'rgba(210, 176, 116, 0.20)';
      ctx.fillRect(2070, y, 460, 2);
    }
    ctx.strokeStyle = 'rgba(196, 155, 92, 0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2072, 1432, 456, 346);
    ctx.restore();
  };

  ChapterOneWorld.prototype.paintRugs = function (ctx) {
    var self = this;
    (this.map.rugs || []).forEach(function (rug) {
      var image = self.img(self.map.floorBase + rug.asset + '.webp');
      if (!image) return;
      ctx.save();
      ctx.globalAlpha = rug.alpha == null ? 0.9 : rug.alpha;
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(image, rug.x, rug.y, rug.w, rug.h);
      ctx.restore();
    });
  };

  ChapterOneWorld.prototype.paintFloorInlays = function (ctx) {
    var self = this;
    (this.map.inlays || []).forEach(function (inlay) {
      ctx.save();
      ctx.translate(inlay.x, inlay.y);
      ctx.globalAlpha = inlay.alpha == null ? 0.18 : inlay.alpha;
      ctx.strokeStyle = '#d3ad6c';
      ctx.fillStyle = '#d3ad6c';
      ctx.lineWidth = 3;
      if (inlay.style === 'compass') self.drawCompass(ctx, inlay.r);
      else self.drawManorRose(ctx, inlay.r);
      ctx.restore();
    });
  };

  ChapterOneWorld.prototype.drawCompass = function (ctx, r) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    for (var i = 0; i < 16; i += 1) {
      var a = (Math.PI * 2 / 16) * i;
      var inner = i % 2 === 0 ? r * 0.38 : r * 0.58;
      var outer = i % 2 === 0 ? r * 0.96 : r * 0.80;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    for (var k = 0; k < 4; k += 1) {
      ctx.save();
      ctx.rotate(k * Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(r * 0.12, -r * 0.50);
      ctx.lineTo(0, -r * 0.32);
      ctx.lineTo(-r * 0.12, -r * 0.50);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  };

  ChapterOneWorld.prototype.drawManorRose = function (ctx, r) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.stroke();
    for (var i = 0; i < 12; i += 1) {
      ctx.save();
      ctx.rotate((Math.PI * 2 / 12) * i);
      ctx.beginPath();
      ctx.moveTo(r * 0.24, 0);
      ctx.quadraticCurveTo(r * 0.62, -r * 0.10, r * 0.92, 0);
      ctx.quadraticCurveTo(r * 0.62, r * 0.10, r * 0.24, 0);
      ctx.stroke();
      ctx.restore();
    }
  };

  ChapterOneWorld.prototype.paintFloorEdgeShadows = function (ctx) {
    var cell = this.cell;
    var edge = 9;
    for (var y = 0; y < this.rows; y += 1) {
      for (var x = 0; x < this.cols; x += 1) {
        var idx = y * this.cols + x;
        if (!this.floorMask[idx]) continue;
        var px = x * cell;
        var py = y * cell;
        ctx.fillStyle = 'rgba(0,0,0,0.20)';
        if (y === 0 || !this.floorMask[(y - 1) * this.cols + x]) ctx.fillRect(px, py, cell, edge);
        if (y === this.rows - 1 || !this.floorMask[(y + 1) * this.cols + x]) ctx.fillRect(px, py + cell - edge, cell, edge);
        if (x === 0 || !this.floorMask[y * this.cols + x - 1]) ctx.fillRect(px, py, edge, cell);
        if (x === this.cols - 1 || !this.floorMask[y * this.cols + x + 1]) ctx.fillRect(px + cell - edge, py, edge, cell);
      }
    }
  };

  ChapterOneWorld.prototype.paintWalls = function (ctx) {
    var t = WALL_T;
    // Shadows point into the void, wall bands sit on the void side, trims sit inside the wall band.
    this.floorEdges.forEach(function (edge) {
      var s = edge.side;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      if (s === 'up') ctx.fillRect(edge.x, edge.y - t - 8, edge.w, t + 8);
      else if (s === 'down') ctx.fillRect(edge.x, edge.y, edge.w, t + 8);
      else if (s === 'left') ctx.fillRect(edge.x - t - 8, edge.y, t + 8, edge.h);
      else ctx.fillRect(edge.x, edge.y, t + 8, edge.h);
    });
    this.floorEdges.forEach(function (edge) {
      var s = edge.side;
      ctx.fillStyle = '#211a14';
      if (s === 'up') ctx.fillRect(edge.x, edge.y - t, edge.w, t);
      else if (s === 'down') ctx.fillRect(edge.x, edge.y, edge.w, t);
      else if (s === 'left') ctx.fillRect(edge.x - t, edge.y, t, edge.h);
      else ctx.fillRect(edge.x, edge.y, t, edge.h);
    });
    this.floorEdges.forEach(function (edge) {
      var s = edge.side;
      ctx.fillStyle = 'rgba(191, 153, 94, 0.35)';
      if (s === 'up') ctx.fillRect(edge.x, edge.y - 5, edge.w, 5);
      else if (s === 'down') ctx.fillRect(edge.x, edge.y, edge.w, 5);
      else if (s === 'left') ctx.fillRect(edge.x - 5, edge.y, 5, edge.h);
      else ctx.fillRect(edge.x, edge.y, 5, edge.h);
    });
    // Subtle panel splits along long horizontal walls.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    var cell = this.cell;
    for (var i = 0; i < this.floorEdges.length; i += 1) {
      var e = this.floorEdges[i];
      if (e.side !== 'up' && e.side !== 'down') continue;
      var worldX = e.x;
      if (Math.round(worldX / cell) % 7 === 0) {
        ctx.fillRect(worldX, e.side === 'up' ? e.y - t : e.y, 1.5, t);
      }
    }
  };

  ChapterOneWorld.prototype.paintWindows = function (ctx) {
    (this.map.windows || []).forEach(function (win) {
      var x = win.x - win.w / 2;
      var y = win.y - win.h - 4;
      ctx.save();
      ctx.shadowColor = win.tint || '#79d8ef';
      ctx.shadowBlur = 28;
      var g = ctx.createLinearGradient(0, y, 0, y + win.h);
      g.addColorStop(0, 'rgba(190, 232, 248, 0.66)');
      g.addColorStop(0.45, 'rgba(78, 132, 160, 0.34)');
      g.addColorStop(1, 'rgba(8, 16, 23, 0.88)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, win.w, win.h);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#2e241a';
      ctx.lineWidth = 7;
      ctx.strokeRect(x, y, win.w, win.h);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + win.w / 2, y);
      ctx.lineTo(x + win.w / 2, y + win.h);
      ctx.moveTo(x, y + win.h * 0.38);
      ctx.lineTo(x + win.w, y + win.h * 0.38);
      ctx.moveTo(x, y + win.h * 0.68);
      ctx.lineTo(x + win.w, y + win.h * 0.68);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 187, 117, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 3, y - 3, win.w + 6, win.h + 6);
      if (win.boarded) {
        // 木板封窗：保留玻璃冷光，但让窗像可被翻越/封堵的对局窗位。
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 2, y - 2, win.w + 4, win.h + 4);
        ctx.clip();
        ctx.fillStyle = 'rgba(7, 12, 16, 0.36)';
        ctx.fillRect(x + 1, y + 1, win.w - 2, win.h - 2);
        for (var bi = 0; bi < 4; bi += 1) {
          var by = y + win.h * (0.07 + bi * 0.205);
          var bh = win.h * 0.205;
          var bg = ctx.createLinearGradient(0, by, 0, by + bh);
          bg.addColorStop(0, '#775437');
          bg.addColorStop(0.5, '#563a25');
          bg.addColorStop(1, '#312116');
          ctx.save();
          ctx.translate(x + win.w / 2, by + bh / 2);
          ctx.rotate(bi === 1 ? -0.10 : (bi === 2 ? 0.06 : -0.02));
          ctx.fillStyle = bg;
          ctx.fillRect(-win.w * 0.58, -bh / 2, win.w * 1.16, bh);
          ctx.strokeStyle = 'rgba(18, 11, 7, 0.82)';
          ctx.lineWidth = 2;
          ctx.strokeRect(-win.w * 0.58, -bh / 2, win.w * 1.16, bh);
          ctx.fillStyle = 'rgba(217, 181, 124, 0.14)';
          ctx.fillRect(-win.w * 0.56, -bh / 2 + 2, win.w * 1.12, 1.5);
          ctx.fillStyle = 'rgba(13, 9, 6, 0.75)';
          for (var bi2 = -1; bi2 <= 1; bi2 += 2) {
            ctx.beginPath();
            ctx.arc(bi2 * win.w * 0.38, 0, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(3, 6, 8, 0.58)';
      ctx.fillRect(x, y + win.h, win.w, 6);
      ctx.restore();
    });
  };

  ChapterOneWorld.prototype.paintMainDoor = function (ctx) {
    var door = this.map.mainDoor;
    if (!door) return;
    var w = 250;
    var h = 92;
    var x = door.x - w / 2;
    var y = door.y - h + 8;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(x - 14, y - 14, w + 28, h + 24);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2d2017';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#9b7645';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(door.x, y);
    ctx.lineTo(door.x, y + h);
    ctx.stroke();
    [x + 38, door.x + 38].forEach(function (panelX) {
      ctx.strokeStyle = 'rgba(191, 155, 94, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(panelX, y + 17, w / 2 - 58, h - 34);
    });
    ctx.fillStyle = 'rgba(226, 199, 142, 0.72)';
    ctx.beginPath();
    ctx.arc(door.x - 20, y + h * 0.55, 4, 0, Math.PI * 2);
    ctx.arc(door.x + 20, y + h * 0.55, 4, 0, Math.PI * 2);
    ctx.fill();
    var seam = ctx.createLinearGradient(0, y, 0, y + h);
    seam.addColorStop(0, 'rgba(125, 213, 238, 0.04)');
    seam.addColorStop(0.5, 'rgba(125, 213, 238, 0.22)');
    seam.addColorStop(1, 'rgba(125, 213, 238, 0.04)');
    ctx.fillStyle = seam;
    ctx.fillRect(door.x - 2, y + 4, 4, h - 8);
    ctx.restore();
  };

  /* ---------- Runtime drawing ---------- */
  ChapterOneWorld.prototype.draw = function () {
    if (!this.ctx) return;
    if (!this.bgCanvas) this.buildBackground();
    var ctx = this.ctx;
    var view = this.view;
    var dpr = view.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.fillStyle = '#020405';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0, this.bgCanvas.width, this.bgCanvas.height, 0, 0, this.map.width, this.map.height);
    }

    if (this.customVisibility.clue_fengyi) this.drawRouteRune(ctx);
    this.drawFloorFragments(ctx);
    // 墙面装饰先于角色和地面家具绘制，避免画框压到走在前面的调查员。
    this.props.forEach(function (prop) {
      if (prop.wall) this.drawProp(ctx, prop);
    }, this);
    this.drawPallets(ctx);

    var drawables = [];
    this.props.forEach(function (prop) {
      if (!prop.wall) drawables.push({ type: 'prop', y: prop.y, prop: prop });
    });
    if (this.customVisibility.clue_laoji) {
      this.customProps.forEach(function (custom) {
        if (custom.style === 'plaques') drawables.push({ type: 'plaques', y: custom.y + custom.h, custom: custom });
      });
    }
    this.npcs.forEach(function (npc) { drawables.push({ type: 'npc', y: npc.y, npc: npc }); });
    drawables.push({ type: 'player', y: this.player.y });
    if (this.killer) drawables.push({ type: 'killer', y: this.killer.y });
    drawables.sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < drawables.length; i += 1) {
      var item = drawables[i];
      if (item.type === 'prop') this.drawProp(ctx, item.prop);
      else if (item.type === 'plaques') this.drawPlaques(ctx, item.custom);
      else if (item.type === 'npc') this.drawNpc(ctx, item.npc);
      else if (item.type === 'player') this.drawPlayer(ctx);
      else if (item.type === 'killer') this.drawKiller(ctx);
    }

    this.drawLights(ctx);
    this.drawTargets(ctx);
    ctx.restore();

    this.drawDust(ctx);
    this.drawObjectiveArrow(ctx);
  };

  ChapterOneWorld.prototype.drawFloorFragments = function (ctx) {
    // Reserved for runtime floor anomalies. Kept as a separate pass so the
    // earlier clue glows and later entities stay layered correctly.
    if (!this.chaseActive) return;
    var pulse = 0.04 + 0.02 * Math.sin(this.time * 4);
    ctx.save();
    ctx.fillStyle = 'rgba(126, 22, 29, ' + pulse + ')';
    ctx.fillRect(this.camera.x, this.camera.y, this.view.w / this.zoom, this.view.h / this.zoom);
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawRouteRune = function (ctx) {
    var x = 1500;
    var y = 1340;
    var r = 128;
    var t = this.time;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(0, 0, 10, 0, 0, r);
    g.addColorStop(0, 'rgba(242, 202, 121, 0.22)');
    g.addColorStop(1, 'rgba(242, 202, 121, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeStyle = 'rgba(236, 195, 110, 0.70)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 12]);
    ctx.lineDashOffset = -t * 26;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(244, 207, 130, 0.52)';
    var points = [
      [-r * 0.58, r * 0.25], [-r * 0.28, -r * 0.30], [-r * 0.03, -r * 0.15],
      [r * 0.24, -r * 0.55], [r * 0.51, -r * 0.12], [r * 0.30, r * 0.33], [-r * 0.16, r * 0.44]
    ];
    ctx.beginPath();
    points.forEach(function (pt, idx) {
      if (idx === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
    });
    ctx.stroke();
    for (var i = 0; i < points.length; i += 1) {
      ctx.beginPath();
      ctx.arc(points[i][0], points[i][1], 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 225, 155, 0.85)';
      ctx.fill();
    }
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawPlaques = function (ctx, custom) {
    var x = custom.x - custom.w / 2;
    var y = custom.y - custom.h;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#17110e';
    ctx.fillRect(x, y, custom.w, custom.h);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(180, 141, 82, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, custom.w, custom.h);
    for (var i = 0; i < 5; i += 1) {
      var px = x + 14 + i * ((custom.w - 28) / 5);
      var pw = (custom.w - 28) / 5 - 8;
      ctx.fillStyle = i === 3 ? 'rgba(170, 131, 72, 0.20)' : 'rgba(7, 9, 11, 0.62)';
      ctx.fillRect(px, y + 19, pw, custom.h - 38);
      ctx.strokeStyle = 'rgba(190, 150, 88, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, y + 19, pw, custom.h - 38);
    }
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawProp = function (ctx, prop) {
    if (!prop.image) return;
    ctx.drawImage(prop.image, prop.x - prop.w / 2, prop.y - prop.h, prop.w, prop.h);
  };

  ChapterOneWorld.prototype.drawPallets = function (ctx) {
    this.pallets.forEach(function (pallet) { this.drawPallet(ctx, pallet); }, this);
  };

  ChapterOneWorld.prototype.drawPallet = function (ctx, pallet) {
    // 板子暂用程序化木板绘制，位置/形态与未来放板翻越点一致；
    // 正式对局若交付可翻越板子 SpriteSheet，可直接替换此函数。
    var w = pallet.w;
    var h = pallet.h;
    ctx.save();
    ctx.translate(pallet.x, pallet.y);
    ctx.rotate(pallet.rotation || 0);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(0, -3, w * 0.48, h * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    var planks = 3;
    var gap = 3;
    var ph = (h - gap * (planks - 1)) / planks;
    var offsets = [-4, 3, -2];
    for (var i = 0; i < planks; i += 1) {
      var py = -h + i * (ph + gap);
      var px = -w / 2 + offsets[i % offsets.length];
      var grad = ctx.createLinearGradient(0, py, 0, py + ph);
      grad.addColorStop(0, '#7d5a39');
      grad.addColorStop(0.42, '#5f422a');
      grad.addColorStop(1, '#382619');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, w, ph);
      ctx.strokeStyle = 'rgba(16, 10, 6, 0.82)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, w, ph);
      ctx.fillStyle = 'rgba(218, 181, 120, 0.12)';
      ctx.fillRect(px + 2, py + 2, w - 4, 1.5);
      ctx.strokeStyle = 'rgba(35, 22, 13, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + w * 0.14, py + ph * 0.62);
      ctx.lineTo(px + w * 0.34, py + ph * 0.54);
      ctx.moveTo(px + w * 0.58, py + ph * 0.72);
      ctx.lineTo(px + w * 0.86, py + ph * 0.64);
      ctx.stroke();
      ctx.fillStyle = 'rgba(18, 12, 8, 0.85)';
      ctx.beginPath();
      ctx.arc(px + w * 0.10, py + ph * 0.5, 2.2, 0, Math.PI * 2);
      ctx.arc(px + w * 0.90, py + ph * 0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    // 两条竖向固定铁带
    ctx.fillStyle = 'rgba(21, 18, 15, 0.72)';
    ctx.fillRect(-w * 0.34, -h, 8, h);
    ctx.fillRect(w * 0.28, -h, 8, h);
    ctx.fillStyle = 'rgba(146, 119, 78, 0.34)';
    ctx.fillRect(-w * 0.34 + 2, -h + 3, 2, h - 6);
    ctx.fillRect(w * 0.28 + 2, -h + 3, 2, h - 6);
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawShadow = function (ctx, x, y, w) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y - 8, w * 0.38, Math.max(12, w * 0.10), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawPlayer = function (ctx) {
    var p = this.player;
    var img = p.moving && this.playerFrames.length
      ? this.playerFrames[Math.floor(p.animTime * 12) % this.playerFrames.length]
      : this.playerIdleImage;
    if (!img) return;
    this.drawShadow(ctx, p.x, p.y, 180);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.facing < 0) ctx.scale(-1, 1);
    var h = DETECTIVE_SPRITE_H;
    var w = h * FRAME_ASPECT;
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawNpc = function (ctx, npc) {
    var img = npc.idleImage;
    if (!img) return;
    this.drawShadow(ctx, npc.x, npc.y, 180);
    ctx.save();
    ctx.translate(npc.x, npc.y);
    var bob = Math.sin(this.time * 1.6 + npc.x * 0.01) * 1.4;
    ctx.translate(0, bob);
    if (npc.facing < 0) ctx.scale(-1, 1);
    var h = DETECTIVE_SPRITE_H;
    var w = h * FRAME_ASPECT;
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawKiller = function (ctx) {
    var killer = this.killer;
    if (!killer) return;
    var frames = killer.frames || [];
    var img = killer.moving && frames.length
      ? frames[Math.floor(killer.animTime * 13) % frames.length]
      : (frames[0] || killer.idle);
    if (!img) return;
    this.drawShadow(ctx, killer.x, killer.y, 230);
    ctx.save();
    ctx.translate(killer.x, killer.y);
    if (killer.facing < 0) ctx.scale(-1, 1);
    if (this.time < killer.stunnedUntil) {
      ctx.globalAlpha = 0.75;
      ctx.rotate(Math.sin(this.time * 30) * 0.025);
    }
    var h = WUSHEN_SPRITE_H;
    var w = h * FRAME_ASPECT;
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
    if (this.time < killer.stunnedUntil) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(231, 154, 88, 0.70)';
      ctx.beginPath();
      ctx.arc(killer.x, killer.y - 250, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  ChapterOneWorld.prototype.drawLights = function (ctx) {
    var t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var lights = this.map.lights || [];
    for (var i = 0; i < lights.length; i += 1) {
      var light = lights[i];
      var flicker = 1 + Math.sin(t * (3.8 + i * 0.31) + i * 1.7) * (light.flicker || 0.08);
      var alpha = Math.max(0, light.a * flicker);
      var g = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.r);
      g.addColorStop(0, hexToRgba(light.color, alpha));
      g.addColorStop(0.42, hexToRgba(light.color, alpha * 0.42));
      g.addColorStop(1, hexToRgba(light.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(light.x - light.r, light.y - light.r, light.r * 2, light.r * 2);
    }
    // The player always carries a small pool of readable light.
    var accent = '#' + ((this.playerChar && this.playerChar.accent) || '#e4c17c').replace('#', '');
    var px = this.player.x;
    var py = this.player.y - 120;
    var pg = ctx.createRadialGradient(px, py, 0, px, py, 310);
    pg.addColorStop(0, hexToRgba(accent, 0.13));
    pg.addColorStop(0.45, hexToRgba(accent, 0.05));
    pg.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = pg;
    ctx.fillRect(px - 310, py - 310, 620, 620);
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawTargets = function (ctx) {
    var t = this.time;
    for (var i = 0; i < this.targets.length; i += 1) {
      var target = this.targets[i];
      if (!target.marker) continue;
      var x = target.x;
      var y = target.markerY == null ? target.y - 170 : target.markerY;
      var pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.3);
      var size = 16 + pulse * 4;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var g = ctx.createRadialGradient(x, y, 0, x, y, 70);
      g.addColorStop(0, 'rgba(250, 208, 121, 0.30)');
      g.addColorStop(1, 'rgba(250, 208, 121, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 70, y - 70, 140, 140);
      ctx.globalCompositeOperation = 'source-over';
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(14, 17, 18, 0.82)';
      ctx.strokeStyle = 'rgba(244, 206, 128, 0.95)';
      ctx.lineWidth = 3;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.fillStyle = 'rgba(244, 206, 128, 0.90)';
      ctx.fillRect(-size * 0.18, -size * 0.18, size * 0.36, size * 0.36);
      ctx.restore();
    }
  };

  ChapterOneWorld.prototype.drawDust = function (ctx) {
    var w = this.view.w;
    var h = this.view.h;
    var t = this.time;
    ctx.save();
    for (var i = 0; i < 38; i += 1) {
      var seed = i * 97.13;
      var x = (seed * 17.71 + t * (6 + (i % 5) * 1.5)) % (w + 80) - 40;
      var baseY = (seed * 9.73) % h;
      var y = baseY + Math.sin(t * 0.32 + i) * 18;
      var size = 1 + (i % 4) * 0.45;
      ctx.globalAlpha = 0.10 + (i % 3) * 0.035;
      ctx.fillStyle = i % 5 === 0 ? '#d4b678' : '#b8c4c8';
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawObjectiveArrow = function (ctx) {
    var objective = null;
    for (var i = 0; i < this.targets.length; i += 1) {
      if (this.targets[i].marker) { objective = this.targets[i]; break; }
    }
    if (!objective) return;
    var sx = (objective.x - this.camera.x) * this.zoom;
    var sy = ((objective.markerY == null ? objective.y - 170 : objective.markerY) - this.camera.y) * this.zoom;
    var margin = 64;
    var w = this.view.w;
    var h = this.view.h;
    if (sx > margin && sx < w - margin && sy > margin && sy < h - margin) return;
    var cx = w / 2;
    var cy = h / 2;
    var dx = sx - cx;
    var dy = sy - cy;
    var angle = Math.atan2(dy, dx);
    var x = clamp(sx, margin, w - margin);
    var y = clamp(sy, margin + 24, h - margin - 90);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(246, 207, 127, 0.92)';
    ctx.strokeStyle = 'rgba(12, 16, 17, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  ChapterOneWorld.prototype.drawMinimap = function (canvas) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(100, Math.round(rect.width || 200));
    var h = Math.max(60, Math.round(rect.height || 120));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 8, 11, 0.88)';
    ctx.fillRect(0, 0, w, h);
    var scale = Math.min((w - 12) / this.map.width, (h - 12) / this.map.height);
    var ox = (w - this.map.width * scale) / 2;
    var oy = (h - this.map.height * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    this.map.zones.forEach(function (zone) {
      if (zone.kind === 'connector') {
        ctx.fillStyle = 'rgba(115, 115, 116, 0.20)';
      } else if (zone.kind === 'corridor') {
        ctx.fillStyle = 'rgba(170, 142, 98, 0.16)';
      } else {
        ctx.fillStyle = 'rgba(175, 151, 110, 0.14)';
      }
      ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    });
    var currentZone = this.getRoomAt(this.player.x, this.player.y);
    if (currentZone) {
      ctx.strokeStyle = 'rgba(238, 201, 124, 0.55)';
      ctx.lineWidth = 3 / scale;
      ctx.strokeRect(currentZone.x, currentZone.y, currentZone.w, currentZone.h);
    }
    // Objective marker.
    for (var i = 0; i < this.targets.length; i += 1) {
      if (!this.targets[i].marker) continue;
      ctx.fillStyle = 'rgba(249, 210, 128, 0.95)';
      ctx.beginPath();
      ctx.arc(this.targets[i].x, this.targets[i].y, 5.5 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.killer) {
      ctx.fillStyle = 'rgba(205, 64, 55, 0.95)';
      ctx.beginPath();
      ctx.arc(this.killer.x, this.killer.y, 5 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.npcs) {
      this.npcs.forEach(function (npc) {
        ctx.fillStyle = 'rgba(127, 214, 228, 0.72)';
        ctx.beginPath();
        ctx.arc(npc.x, npc.y, 3.2 / scale, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.fillStyle = '#f6db9f';
    ctx.strokeStyle = '#0a0d0f';
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, 5.5 / scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(192, 156, 96, 0.36)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  };

  ChapterOneWorld.prototype.getState = function () {
    return {
      player: { x: Math.round(this.player.x), y: Math.round(this.player.y), room: this.getRoomAt(this.player.x, this.player.y) ? this.getRoomAt(this.player.x, this.player.y).label : '' },
      selectedId: this.selectedId,
      killer: this.killer ? {
      x: Math.round(this.killer.x),
      y: Math.round(this.killer.y),
      stunned: this.isKillerStunned(),
      pathLength: this.killer.path ? this.killer.path.length : 0,
      pathTarget: this.killer.path && this.killer.path.length ? {
        x: Math.round(this.killer.path[0].x), y: Math.round(this.killer.path[0].y)
      } : null,
      pathTimer: Number((this.pathTimer || 0).toFixed(2))
    } : null,
      chaseActive: this.chaseActive,
      zoom: this.zoom
    };
  };

  ChapterOneWorld.prototype.isReachable = function (x, y) {
    var start = this.findNearestWalkable(this.player.x, this.player.y, 20);
    var goal = this.findNearestWalkable(x, y, 240);
    var path = this.findPath(start.x, start.y, goal.x, goal.y);
    return path.length > 0;
  };

  GL.ChapterOneWorld = ChapterOneWorld;
})(window.GreyLamp = window.GreyLamp || {});
