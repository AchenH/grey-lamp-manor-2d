import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, '_smoke');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9346;
const profile = mkdtempSync(join(tmpdir(), 'grey-lamp-slice02-'));
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const pageUrl = pathToFileURL(join(ROOT, 'index.html')).href;

async function waitForCdp() {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return; } catch {}
    await sleep(200);
  }
  throw new Error('Edge CDP start timeout');
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) events.push(msg);
  });
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => {
      const send = (method, params = {}) => new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params }));
      });
      resolve({ send, close: () => ws.close(), events });
    });
    ws.addEventListener('error', reject);
  });
}

const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,900',
  '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required',
  'about:blank'
], { stdio: 'ignore' });

const errors = [];
try {
  await waitForCdp();
  const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
  const page = list.find(t => t.type === 'page');
  if (!page) throw new Error('No page target');
  const client = await cdp(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable');

  async function evaluate(expression) {
    const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result?.value;
  }
  async function screenshot(name) {
    const result = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(join(OUT, name), Buffer.from(result.data, 'base64'));
  }
  async function waitFor(check, timeout = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await evaluate(check)) return true;
      await sleep(80);
    }
    return false;
  }
  async function pressKey(code, key) {
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true }))`);
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true }))`);
  }

  async function navigateAndWait(url) {
    await client.send('Page.navigate', { url });
    return waitFor("document.readyState === 'complete' && !!window.GreyLamp", 15000);
  }

  await navigateAndWait(pageUrl);
  await sleep(300);
  await screenshot('01-start.png');

  const testResult = await evaluate('GreyLamp.runRuleTests()');
  const failed = testResult.results.filter(r => !r.passed);
  console.log('RULES', testResult.passed, 'total', testResult.results.length, 'failed', JSON.stringify(failed));

  await evaluate("document.getElementById('startBtn').click()");
  await sleep(350);
  // Fresh match for deterministic UI checks; clear the transient start toast.
  await evaluate(`(() => {
    GreyLamp.startMatch();
    document.getElementById('toastLayer').innerHTML = '';
    const g = GreyLamp.game, p = g.survivors[0];
    g.disks.A = makeDisk('A', 'on_machine', MAP.machines.A.x, MAP.machines.A.y - 36);
    g.archives.A.decoded = true;
    g.killer.stunUntil = 9999;
    p.x = 510; p.y = 239;
  })()`);
  await sleep(150);
  const prompt = await evaluate(`(() => ({ text: document.getElementById('promptText').textContent, hidden: document.getElementById('contextDock').classList.contains('hidden'), timer: document.getElementById('timer').textContent }))()`);
  console.log('CONTEXT_PROMPT', JSON.stringify(prompt));
  await screenshot('02-context.png');

  // Pick up A, stage a reverse rewrite, then verify at V1 with a real key interaction.
  await pressKey('KeyE', 'e');
  await sleep(150);
  await evaluate(`(() => {
    const g = GreyLamp.game, p = g.survivors[0];
    const spot = PathGrid.nearestWalkable(MAP.verifyTerminals[0].x, MAP.verifyTerminals[0].y + 60);
    p.x = spot.x; p.y = spot.y;
    g.archives.A.truthSide = 'JIA';
    g.pendingRewrite = { terminalId: 'V1', mode: 'reverse' };
  })()`);
  await sleep(250);
  const verifyPrompt = await evaluate(`document.getElementById('promptText').textContent`);
  await pressKey('KeyE', 'e');
  await sleep(3300);
  const verifyModal = await evaluate(`(() => ({ modal: GreyLamp.game.modal, badge: document.getElementById('verifyBadge').textContent, rec: document.getElementById('verifyRecommend').textContent, pending: GreyLamp.game.pendingRewrite, verifyCount: GreyLamp.game.stats.verifyCount }))()`);
  console.log('VERIFY_PROMPT', JSON.stringify(verifyPrompt), 'VERIFY_MODAL', JSON.stringify(verifyModal));
  await screenshot('03-verify.png');

  // Close verify, move to S1 and submit the wrong file through the actual modal.
  await evaluate("document.getElementById('verifyClose').click()");
  await sleep(100);
  await evaluate(`(() => { const p = GreyLamp.game.survivors[0]; const spot = PathGrid.nearestWalkable(MAP.submitTerminals[0].x, MAP.submitTerminals[0].y + 58); p.x = spot.x; p.y = spot.y; })()`);
  await sleep(250);
  await pressKey('KeyE', 'e');
  await sleep(250);
  const submitModal = await evaluate(`({ modal: GreyLamp.game.modal, submitTerminal: document.getElementById('submitTerminal').textContent, submitArchive: document.getElementById('submitArchive').textContent })`);
  await screenshot('04-submit.png');
  const beforeWrong = await evaluate('GreyLamp.game.timeLeft');
  await evaluate("document.querySelector('.file-btn[data-side=YI]').click()");
  await sleep(2400);
  const afterWrong = await evaluate(`(() => { const g = GreyLamp.game; return { timeLeft: g.timeLeft, needsReexport: g.archives.A.needsReexport, wrong: g.stats.wrongSubmits, modal: g.modal, phase: g.phase }; })()`);
  console.log('SUBMIT_MODAL', JSON.stringify(submitModal), 'BEFORE', beforeWrong, 'AFTER_WRONG', JSON.stringify(afterWrong));

  // Help pauses the match.
  await evaluate("document.getElementById('helpBtn').click()");
  const pauseBefore = await evaluate('GreyLamp.game.paused');
  const timePause = await evaluate('GreyLamp.game.timeLeft');
  await sleep(500);
  const timePauseAfter = await evaluate('GreyLamp.game.timeLeft');
  await screenshot('05-help.png');
  await evaluate("document.getElementById('helpClose').click()");
  const pauseAfter = await evaluate('GreyLamp.game.paused');
  console.log('HELP', JSON.stringify({ pauseBefore, pauseAfter, pausedTimeDelta: timePause - timePauseAfter }));

  // Repair UX regression: joining at shared 50% only needs the remaining 30s, and E cancels.
  await evaluate(`(() => {
    GreyLamp.startMatch();
    const g = GreyLamp.game, p = g.survivors[0];
    g.killer.stunUntil = 9999;
    g.archives.C.decodeProgress = 30;
    p.x = MAP.machines.C.x; p.y = MAP.machines.C.y + 60;
  })()`);
  await sleep(200);
  await pressKey('KeyE', 'e');
  await sleep(200);
  const repairStart = await evaluate(`(() => {
    const g = GreyLamp.game, p = g.survivors[0];
    return {
      action: p.action?.type, duration: p.action?.duration,
      progress: Math.round(g.archives.C.decodeProgress * 10) / 10,
      key: document.getElementById('promptKey').textContent,
      prompt: document.getElementById('promptText').textContent
    };
  })()`);
  await pressKey('KeyE', 'e');
  await sleep(150);
  const repairCancel = await evaluate(`(() => {
    const g = GreyLamp.game, p = g.survivors[0];
    return { action: p.action, progress: Math.round(g.archives.C.decodeProgress * 10) / 10 };
  })()`);
  console.log('REPAIR_UX', JSON.stringify(repairStart), 'CANCEL', JSON.stringify(repairCancel));

  // Run a fresh full AI match synchronously to exercise bots and the killer rewrite loop.
  const aiRun = await evaluate(`(() => {
    GreyLamp.startMatch();
    const g = GreyLamp.game;
    let steps = 0;
    const snapshots = [];
    for (let i = 0; i < 30 * 300 && g.phase === 'playing'; i++) {
      GreyLamp.actions.update(1 / 30);
      steps++;
      if (i % 900 === 899) {
        snapshots.push({
          t: Math.round(g.elapsed),
          correct: g.correctCount,
          decode: g.stats.decodeCompleted,
          verify: g.stats.verifyCount,
          rewrites: g.stats.rewrites,
          vaults: g.stats.vaults,
          bots: g.survivors.slice(1).map(s => ({
            x: Math.round(s.x), y: Math.round(s.y), hp: s.health, disk: s.diskId,
            state: s.ai?.state || null, target: s.ai?.targetKey || null,
            action: s.action?.type || null, path: s.path?.length || 0,
            vault: s.vault ? s.vault.windowId : null, hidden: s.hiddenIn || null
          })),
          killer: { x: Math.round(g.killer.x), y: Math.round(g.killer.y), action: g.killer.action?.type || null, target: g.killer.targetId || null }
        });
      }
    }
    return {
      phase: g.phase, winner: g.winner, elapsed: g.elapsed, correct: g.correctCount,
      stats: g.stats, pendingRewrite: g.pendingRewrite,
      rewrites: g.stats.rewrites, survivors: g.survivors.map(s => ({ health: s.health, disk: s.diskId })),
      modal: g.modal, snapshots
    };
  })()`);
  console.log('AI_RUN', JSON.stringify(aiRun));
  await sleep(200);
  await screenshot('06-ai-run.png');

  // Mobile landscape quick check.
  await client.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenWidth: 844, screenHeight: 390, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await client.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' });
  await navigateAndWait(pageUrl + '?mobile=1');
  await sleep(300);
  await screenshot('07-mobile-start.png');
  await evaluate("document.getElementById('startBtn').click()");
  await sleep(1000);
  const mobileState = await evaluate(`(() => {
    GreyLamp.startMatch();
    document.getElementById('toastLayer').innerHTML = '';
    const g = GreyLamp.game, p = g.survivors[0];
    g.disks.A = makeDisk('A', 'on_machine', MAP.machines.A.x, MAP.machines.A.y - 36);
    g.archives.A.decoded = true;
    g.killer.stunUntil = 9999;
    p.x = 510; p.y = 239;
    return { isMobile: document.body.classList.contains('is-mobile'), hiddenControls: document.getElementById('mobileControls').classList.contains('hidden'), primary: document.getElementById('btnInteract').textContent, contextDisplay: getComputedStyle(document.getElementById('contextDock')).display, canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height] };
  })()`);
  await sleep(350);
  const mobilePrompt = await evaluate(`({ primary: document.getElementById('btnInteract').textContent, contextDisplay: getComputedStyle(document.getElementById('contextDock')).display, hud: !document.getElementById('hud').classList.contains('hidden') })`);
  // Real touch path: pointerdown/up on the primary button should pick up the staged U disk.
  await evaluate(`(() => {
    const btn = document.getElementById('btnInteract');
    btn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true, cancelable: true }));
    btn.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, bubbles: true, cancelable: true }));
  })()`);
  const mobilePickup = await evaluate(`GreyLamp.game.survivors[0].diskId`);
  console.log('MOBILE', JSON.stringify(mobileState), JSON.stringify(mobilePrompt), 'PICKUP', mobilePickup);
  await screenshot('08-mobile-game.png');

  // Portrait should surface the rotate hint instead of squeezing the controls.
  await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
  await sleep(650);
  const portrait = await evaluate(`({ portrait: document.body.classList.contains('orientation-portrait'), hint: getComputedStyle(document.getElementById('rotateHint')).display })`);
  console.log('MOBILE_PORTRAIT', JSON.stringify(portrait));
  await screenshot('09-mobile-portrait.png');

  for (const e of client.events) {
    if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text);
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') errors.push(e.params.entry.text);
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errors.push(e.params.args.map(a => a.value || a.description || '').join(' '));
  }
  console.log('CONSOLE_ERRORS', JSON.stringify(errors));
  console.log('SCREENSHOTS', OUT);
} finally {
  edge.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
