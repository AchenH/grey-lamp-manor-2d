// Geometry audit: for every machine, sample legal repair positions and check
// whether the killer's path grid can bring it within attack range. This catches
// narrow pockets around props where a survivor can repair but the killer AI
// cannot reach an attack position.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const context = { console, Math, setTimeout, clearTimeout };
context.window = context;
vm.createContext(context);

for (const file of ['config-map.js', 'pathfinding.js', 'state.js', 'actions.js']) {
  vm.runInContext(readFileSync(join(ROOT, 'js', file), 'utf8'), context, { filename: file });
}

const report = vm.runInContext(`(() => {
  const survivor = { r: 14, role: 'detective', vault: false };
  const killer = { r: 17, role: 'killer', vault: false };
  const start = { x: 1450, y: 360 };
  const machines = {};
  let total = 0, safeTotal = 0;
  for (const id of CONFIG.archiveIds) {
    const m = MAP.machines[id];
    let checked = 0;
    const safe = [];
    for (let y = m.y - 84; y <= m.y + 84; y += 5) {
      for (let x = m.x - 84; x <= m.x + 84; x += 5) {
        if (Math.hypot(x - m.x, y - m.y) > CONFIG.interactRadius + 14) continue;
        if (isInGuest(x, y, -2)) continue;
        if (!canOccupy(x, y, survivor)) continue;
        checked++;
        const path = PathGrid.findPath(start.x, start.y, x, y);
        let reachable = false;
        if (path) {
          for (const point of path) {
            if (Math.hypot(point.x - x, point.y - y) <= CONFIG.attackRange - 0.5 &&
                canOccupy(point.x, point.y, killer)) {
              reachable = true;
              break;
            }
          }
        }
        if (!reachable) safe.push({ x, y });
      }
    }
    machines[id] = { checked, safeCount: safe.length, examples: safe.slice(0, 5) };
    total += checked;
    safeTotal += safe.length;
  }
  return { machines, total, safeTotal };
})()`, context);

console.log(JSON.stringify(report, null, 2));
if (report.safeTotal > 0) {
  console.error(`geometry audit failed: ${report.safeTotal} repair positions outside killer attack reach`);
  process.exit(1);
}
