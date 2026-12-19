import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, extname, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, '_smoke');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = mkdtempSync(join(tmpdir(), 'grey-lamp-launcher-'));
mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8'
};

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = normalize(join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    if (!statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    const data = readFileSync(file);
    const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      let start = match && match[1] ? Number(match[1]) : 0;
      let end = match && match[2] ? Number(match[2]) : data.length - 1;
      if (!match) { start = 0; end = data.length - 1; }
      start = Math.max(0, Math.min(start, data.length - 1));
      end = Math.max(start, Math.min(end, data.length - 1));
      res.writeHead(206, {
        'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
        'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1
      });
      res.end(data.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, {
      'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': data.length
    });
    res.end(data);
  } catch (error) {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const APP_PORT = server.address().port;
const BASE_URL = `http://127.0.0.1:${APP_PORT}/`;
const CDP_PORT = 9340 + Math.floor(Math.random() * 200);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const failures = [];
const notes = [];
const consoleErrors = [];
const httpErrors = [];

function assert(condition, message) {
  if (!condition) {
    failures.push(message);
    console.error('  FAIL ' + message);
  } else {
    console.log('  ok   ' + message);
  }
}

function note(message) { notes.push(message); console.log('  note ' + message); }

async function waitForCdp() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) return; } catch {}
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
    } else if (msg.method) {
      events.push(msg);
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push('CONSOLE: ' + msg.params.args.map(a => a.value || a.description || '').join(' '));
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        consoleErrors.push('LOG: ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
      } else if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        httpErrors.push(msg.params.response.status + ' ' + msg.params.response.url);
      }
    }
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
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--window-size=1920,1080',
  '--autoplay-policy=no-user-gesture-required', '--disable-features=Translate', 'about:blank'
], { stdio: 'ignore' });

let client;
try {
  await waitForCdp();
  const list = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then(r => r.json());
  const page = list.find(t => t.type === 'page');
  if (!page) throw new Error('No page target');
  client = await cdp(page.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable');
  await client.send('Network.enable');
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, screenWidth: 1920, screenHeight: 1080 });

  const evaluate = async expression => {
    const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  };
  const screenshot = async name => {
    const result = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(join(OUT, name), Buffer.from(result.data, 'base64'));
  };
  const waitFor = async (expression, timeout = 12000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try { if (await evaluate(expression)) return true; } catch {}
      await sleep(80);
    }
    return false;
  };
  const navigate = async url => {
    await client.send('Page.navigate', { url });
    return waitFor("document.readyState === 'complete' && !!window.GreyLamp && GreyLamp.ready === true && !!GreyLamp.tests", 15000);
  };
  const key = async (code, keyName, vk) => {
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  const click = async selector => {
    const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error('Selector not found: ' + selector);
    await sleep(120);
  };
  const setViewport = async (width, height, mobile = false, scale = 1) => {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: scale, mobile, screenWidth: width, screenHeight: height,
      screenOrientation: width >= height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 }
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
    await sleep(180);
  };
  const ch1State = () => evaluate("GreyLamp.Router.getPage('chapter-one').debug.state()");
  const ch1SkipUntil = async (expr, timeout = 30000) => {
    const start = Date.now();
    const predicate = new Function('s', 'return (' + expr + ');');
    while (Date.now() - start < timeout) {
      const state = await ch1State();
      if (predicate(state)) return true;
      if (state.overlay) {
        await evaluate("GreyLamp.Router.getPage('chapter-one').debug.skipOverlay()");
        await sleep(140);
      } else {
        await sleep(100);
      }
    }
    return false;
  };

  console.log('== 1. Bootstrapping / desktop main (1920x1080) ==');
  assert(await navigate(BASE_URL + '?skipBoot=1'), 'app boots with ?skipBoot=1');
  await evaluate('document.fonts.ready.then(() => true)');
  await sleep(650);
  const fontState = await evaluate(`({ check: document.fonts.check('900 1em "GreyLamp Serif"'), loaded: [...document.fonts].map(f => ({family:f.family,status:f.status,weight:f.weight})) })`);
  note('fonts ' + JSON.stringify(fontState));
  assert(fontState.check, 'GreyLamp Serif subset font loaded');
  const tests = await evaluate('GreyLamp.runSelfTests()');
  note(`self-tests ${tests.passed}/${tests.total}`);
  for (const item of tests.results.filter(i => !i.passed)) console.error('    SELF-TEST FAILED: ' + item.name + ' :: ' + item.detail);
  assert(tests.passed === tests.total, 'all in-page self-tests pass');
  assert(await evaluate("GreyLamp.Router.getCurrent() === 'main'"), 'initial route is main');
  assert(await evaluate("document.querySelectorAll('#mainMenu .menu-item').length === 5"), 'five main menu entries');
  const mainMetrics = await evaluate(`(() => {
    const items = [...document.querySelectorAll('#mainMenu .menu-item')];
    const last = items[items.length - 1].getBoundingClientRect();
    const footer = document.querySelector('.main-footer').getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight, lastBottom: last.bottom, footerTop: footer.top, hit: items[0].matches(':hover') };
  })()`);
  note('main metrics ' + JSON.stringify(mainMetrics));
  assert(mainMetrics.sw <= mainMetrics.iw + 1, 'main screen has no horizontal overflow');
  assert(mainMetrics.lastBottom <= mainMetrics.footerTop + 1, 'main menu clears the footer');
  await screenshot('01-main-1920.png');
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1000, y: 880, button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1000, y: 880, button: 'left', clickCount: 1 });
  await sleep(900);
  const audioState = await evaluate('GreyLamp.Audio.getState()');
  note('audio after first gesture ' + JSON.stringify(audioState));
  assert(audioState.playing, 'main menu BGM starts after the first pointer gesture');
  await evaluate("window.__launchEvents = []; window.addEventListener('grey-lamp:game-start', e => window.__launchEvents.push(e.detail)); true");

  console.log('== 2. Mode select / modals / match bridge ==');
  await click('.menu-item[data-menu-action="start"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'modes'"), 'start menu enters mode select');
  await sleep(550);
  await screenshot('02-modes-1920.png');
  assert(await evaluate("document.querySelectorAll('.mode-card').length === 2"), 'two mode cards rendered');
  await evaluate("window.__storyEvents = []; window.addEventListener('grey-lamp:story-start', e => window.__storyEvents.push(e.detail)); true");
  assert(await evaluate("GreyLamp.Progress.hasSeenPrologue() === false"), 'fresh profile has not seen the prologue');
  await click('.mode-card[data-mode="story"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'prologue'"), 'first story card click enters the prologue directly');
  assert(await waitFor("GreyLamp.Router.getPage('prologue').debugState().started", 12000), 'prologue playback starts automatically');
  await sleep(700);
  const prologueInitial = await evaluate(`(() => {
    const p = GreyLamp.Router.getPage('prologue');
    const s = p.debugState();
    const skip = document.getElementById('prologueSkip').getBoundingClientRect();
    const speedFree = [...document.querySelectorAll('.screen-prologue button, .screen-prologue [role="button"]')]
      .every(el => !/倍速|速度|speed|1\\.5x|2x/i.test(el.textContent));
    return {
      state: s,
      scene: document.querySelector('.screen-prologue .prologue-shot.is-active')?.getAttribute('data-scene'),
      lines: document.querySelectorAll('#prologueCaptionLines .prologue-line').length,
      activeLine: document.querySelector('#prologueCaptionLines .prologue-line.is-active')?.textContent,
      caption: document.getElementById('prologueCaptionTitle').textContent,
      skip: [Math.round(skip.left), Math.round(skip.top), Math.round(skip.right), Math.round(skip.bottom)],
      speedFree,
      menuBgm: GreyLamp.Audio.getState().playing
    };
  })()`);
  note('prologue initial ' + JSON.stringify(prologueInitial));
  assert(prologueInitial.scene === 'S01' && prologueInitial.state.scene === 'S01', 'prologue opens on S01');
  assert(prologueInitial.state.narrationPaused === false && prologueInitial.state.bgmPaused === false &&
    prologueInitial.state.narrationCurrentTime > 0.1, 'narration and BGM are playing after the story click');
  assert(prologueInitial.lines === 2 && prologueInitial.activeLine.includes('最初') &&
    prologueInitial.caption.includes('第一滴墨'), 'prologue groups the scene lines and highlights the active narration');
  assert(prologueInitial.skip[2] <= 1920 && prologueInitial.skip[1] >= 0 && prologueInitial.speedFree,
    'prologue skip sits at the top-right and no speed control exists');
  assert(prologueInitial.menuBgm === false, 'main menu BGM is suspended during the cinematic');
  await screenshot('02b-prologue-s01.png');

  await evaluate("GreyLamp.Router.getPage('prologue').debugSeek(52.25)");
  await sleep(420);
  const prologueS05 = await evaluate(`({
    scene: document.querySelector('.screen-prologue .prologue-shot.is-active')?.getAttribute('data-scene'),
    caption: document.getElementById('prologueCaptionTitle').textContent,
    activeLine: document.querySelector('#prologueCaptionLines .prologue-line.is-active')?.textContent,
    lines: document.querySelectorAll('#prologueCaptionLines .prologue-line').length
  })`);
  assert(prologueS05.scene === 'S05' && prologueS05.caption.includes('INK') && prologueS05.lines === 3 &&
    prologueS05.activeLine.includes('一封邀请函'), 'prologue shot and subtitle cue advance on the narration timeline');
  await screenshot('02c-prologue-s05.png');

  await click('#prologueSkip');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'skip stops the prologue and enters the chapter map');
  const progressAfterSkip = await evaluate("GreyLamp.Progress.get()");
  assert(progressAfterSkip.seen.prologue_v1 && progressAfterSkip.flags.prologue_skipped &&
    !progressAfterSkip.flags.prologue_completed, 'skip marks the prologue as seen but not completed');
  await sleep(450);
  assert(await evaluate("GreyLamp.Audio.getState().playing === true"), 'main menu BGM resumes after skipping the prologue');
  const chapterInitial = await evaluate(`(() => ({
    nodes: document.querySelectorAll('#chapterNodes .chapter-node').length,
    locked: document.querySelectorAll('#chapterNodes .chapter-node.is-locked').length,
    selected: document.querySelector('#chapterNodes .chapter-node.is-selected')?.getAttribute('data-chapter-id'),
    current: document.querySelector('#chapterNodes .chapter-node.is-current')?.getAttribute('data-chapter-id'),
    title: document.getElementById('chapterTitle').textContent,
    state: document.getElementById('chapterCard').dataset.state,
    modal: GreyLamp.Modal.isOpen()
  }))()`);
  note('chapter initial ' + JSON.stringify(chapterInitial));
  assert(chapterInitial.nodes === 5, 'chapter map renders five chapter nodes');
  assert(chapterInitial.selected === 'chapter-01' && chapterInitial.current === 'chapter-01', 'chapter 01 is the active default node');
  assert(chapterInitial.title.includes('第一章') && chapterInitial.title.includes('生成推演') && chapterInitial.state === 'current', 'chapter 01 info card is populated');
  assert(chapterInitial.locked === 4 && chapterInitial.modal === false, 'chapters 02-05 are locked and story no longer opens a placeholder modal');
  await screenshot('03-chapter-select.png');

  await key('ArrowRight', 'ArrowRight', 39);
  await sleep(260);
  const chapterKeyboard = await evaluate(`({
    selected: document.querySelector('#chapterNodes .chapter-node.is-selected')?.getAttribute('data-chapter-id'),
    title: document.getElementById('chapterTitle').textContent,
    disabled: document.getElementById('chapterEnterBtn').disabled
  })`);
  assert(chapterKeyboard.selected === 'chapter-02' && chapterKeyboard.title.includes('第二章') && chapterKeyboard.disabled, 'ArrowRight selects the locked chapter 02 and disables entry');
  await key('ArrowLeft', 'ArrowLeft', 37);
  await sleep(240);
  await click('.chapter-node[data-chapter-id="chapter-02"]');
  await sleep(280);
  const lockedState = await evaluate("({ state: document.getElementById('chapterCard').dataset.state, disabled: document.getElementById('chapterEnterBtn').disabled, label: document.getElementById('chapterEnterLabel').textContent, eyebrow: document.getElementById('chapterEyebrow').textContent })");
  assert(lockedState.state === 'locked' && lockedState.disabled && lockedState.label === '尚未解锁' && lockedState.eyebrow.includes('尚未解锁'), 'clicking a locked node shows its locked state');
  await click('.chapter-node[data-chapter-id="chapter-01"]');
  await sleep(280);
  const currentState = await evaluate("({ state: document.getElementById('chapterCard').dataset.state, disabled: document.getElementById('chapterEnterBtn').disabled, label: document.getElementById('chapterEnterLabel').textContent })");
  assert(currentState.state === 'current' && !currentState.disabled && currentState.label === '进入推演', 'chapter 01 is available as the current chapter');
  await click('#chapterEnterBtn');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapter-one'"), 'entering chapter 01 opens the playable story page');
  const chapterBridge = await evaluate("({ title: document.getElementById('modalTitle').textContent, storyEvents: window.__storyEvents, last: GreyLamp.GameBridge.getLastStoryRequest(), modal: GreyLamp.Modal.isOpen() })");
  assert(chapterBridge.storyEvents.length === 1 && chapterBridge.storyEvents[0].chapterNumber === 1 && chapterBridge.modal === false, 'chapter 01 emits grey-lamp:story-start once without the old placeholder modal');
  assert(chapterBridge.last && chapterBridge.last.mode === 'story' && chapterBridge.last.chapterId === 'chapter-01' && chapterBridge.last.chapterTitle.includes('生成推演'), 'story bridge stores the chapter launch request');
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().overlay === 'cutscene'", 12000), 'C01 opens at chapter entry');
  assert(await evaluate("document.getElementById('ch1Cutscene').getAttribute('data-shot') === 'c01'"), 'C01 rain-arrival keyframe is used');
  await sleep(250);
  await screenshot('03b-chapter-one-c01.png');
  await click('#ch1CutsceneSkip');
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().phase === 'select'", 6000), 'C01 ends in the four-perspective selection');
  await sleep(450);
  await screenshot('03c-chapter-one-select.png');
  assert(await evaluate("document.querySelectorAll('#ch1SelectGrid .ch1-select-card').length === 4"), 'four perspective cards are available');
  await click('#ch1SelectGrid [data-character-id="su"]');
  await click('#ch1SelectConfirm');
  assert(await ch1SkipUntil("s.phase === 'exploring' && !s.busy && !s.overlay", 30000), 'C02, hall dialogue, C03 and map build reach exploration');
  await sleep(450);
  await screenshot('03d-chapter-one-map.png');
  const ch1MapState = await ch1State();
  assert(ch1MapState.world && ch1MapState.world.selectedId === 'su' && ch1MapState.world.player && ch1MapState.missingAssets.length === 0, 'chapter map is active with Su selected and no missing runtime assets');
  assert(await waitFor("(() => { const a = GreyLamp.ChapterAudio.getState(); return a && a.mood === 'calm' && a.tracks.calm.playing && !a.lastError; })()", 6000), 'chapter calm BGM is playing with loaded audio files');
  const chapterReach = await evaluate("['clue_fengyi','clue_lu','archive_terminal','clue_laoji','verify_terminal','hidden_terminal','main_door'].map(id => ({ id, reachable: GreyLamp.Router.getPage('chapter-one').debug.isReachable(id) }))");
  assert(chapterReach.every(item => item.reachable), 'the large map keeps all seven story interaction anchors reachable');
  const beforeMove = await ch1State();
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68 });
  await sleep(520);
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68 });
  await sleep(100);
  const afterMove = await ch1State();
  assert(afterMove.world.player.x > beforeMove.world.player.x + 30, 'keyboard movement drives the enlarged character sprite on the map');
  await key('Escape', 'Escape', 27);
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().paused === true", 3000), 'Escape opens the chapter pause menu');
  await screenshot('03e-chapter-one-pause.png');
  await key('Escape', 'Escape', 27);
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().paused === false", 3000), 'Escape closes the pause menu');
  await click('#ch1HistoryBtn');
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().historyOpen === true", 3000), 'HUD opens the dialogue history panel');
  await screenshot('03f-chapter-one-history.png');
  await click('#ch1HistoryClose');
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().historyOpen === false", 3000), 'dialogue history closes back to exploration');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('archive_terminal')");
  await sleep(160);
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  assert(await waitFor("GreyLamp.Router.getPage('chapter-one').debug.state().overlay === 'cutscene'", 4000), 'Su clue interaction opens a triggered keyframe');
  assert(await evaluate("document.getElementById('ch1Cutscene').getAttribute('data-shot') === 'c07'"), 'Su perspective selects C07');
  assert(await ch1SkipUntil("s.flags.clueFound === true && s.flags.diskHeld === true && s.phase === 'exploring' && !s.busy && !s.overlay", 16000), 'Su clue and initial USB pickup complete together');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('verify_terminal')");
  await sleep(160);
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  assert(await ch1SkipUntil("s.phase === 'chase' && !s.busy && !s.overlay", 12000), 'C04 opens the Wushen chase after validation');
  await sleep(420);
  await screenshot('03g-chapter-one-chase.png');
  const ch1Chase = await ch1State();
  assert(ch1Chase.chase && ch1Chase.chase.timer > 0 && ch1Chase.chase.stability === 100 && ch1Chase.world.killer, 'chase starts with a countdown, stability and a Wushen entity');
  assert(await waitFor("(() => { const a = GreyLamp.ChapterAudio.getState(); return a && a.mood === 'chase' && a.tracks.chase.playing; })()", 6000), 'chase BGM starts when the pursuit begins');
  assert(await evaluate("GreyLamp.ChapterAudio.getState().roar.count >= 1"), 'Wushen roar triggers when the killer appears');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.forceChaseResult('caught')");
  assert(await ch1SkipUntil("s.flags.chaseDone === true && s.phase === 'exploring' && !s.busy && !s.overlay", 16000), 'the caught branch plays C09 and C10 and returns to exploration');
  assert(await waitFor("(() => { const a = GreyLamp.ChapterAudio.getState(); return a && a.mood === 'calm' && a.tracks.calm.playing; })()", 6000), 'calm BGM returns after the C10 rollback');
  assert(await evaluate("GreyLamp.Progress.getChapterOne().rollbackSeen === true && GreyLamp.Progress.getChapterOne().lastMatchResult === 'killer_win'"), 'caught branch records rollback evidence and result');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('hidden_terminal')");
  await sleep(160);
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  assert(await ch1SkipUntil("s.overlay === 'archive'", 12000), 'C11 opens the GROUP_01 archive panel');
  await sleep(300);
  await screenshot('03h-chapter-one-archive.png');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.skipOverlay()");
  assert(await ch1SkipUntil("s.flags.observerSeen === true && s.phase === 'exploring' && !s.busy && !s.overlay", 20000), 'archive reactions and observer dialogue complete');
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('main_door')");
  await sleep(160);
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  assert(await ch1SkipUntil("s.phase === 'ending'", 20000), 'C12 completes the chapter ending');
  await sleep(350);
  await screenshot('03i-chapter-one-ending.png');
  assert(await evaluate("GreyLamp.Progress.getChapterOne().completed === true && GreyLamp.Progress.getChapterOne().observerSeen === true && GreyLamp.Progress.getChapterOne().selectedCharacter === 'su'"), 'chapter one completion and observer flags are persisted');
  await click('#ch1EndingReturn');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'", 5000), 'ending returns to the chapter map');
  assert(await waitFor("GreyLamp.ChapterAudio.getState().active === false && GreyLamp.Audio.getState().suspended === false", 4000), 'chapter audio stops and launcher BGM resumes on leave');
  await sleep(320);
  const ch1CompletedCard = await evaluate(`({
    state: document.getElementById('chapterCard').dataset.state,
    cta: document.getElementById('chapterEnterLabel').textContent,
    complete: document.querySelector('.chapter-node[data-chapter-id="chapter-01"]').classList.contains('is-complete'),
    locked: document.querySelectorAll('#chapterNodes .chapter-node.is-locked').length
  })`);
  assert(ch1CompletedCard.state === 'completed' && ch1CompletedCard.cta === '重温章节' && ch1CompletedCard.complete && ch1CompletedCard.locked === 4, 'completed chapter 01 is replayable while chapters 02-05 stay locked');
  await screenshot('03j-chapter-one-map-completed.png');
  await evaluate("GreyLamp.Progress.resetChapterOne(); GreyLamp.Router.navigate('main'); true");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'main'"), 'chapter test resets progress and returns to the main menu');
  await evaluate("GreyLamp.Router.navigate('chapters')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'chapter map is re-entered after resetting the chapter test');
  await sleep(320);
  assert(await evaluate("!!document.getElementById('chapterPrologueBtn')"), 'chapter map exposes a replay prologue control');
  const replayHit = await evaluate(`(() => {
    const b = document.getElementById('chapterPrologueBtn').getBoundingClientRect();
    const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !!(el && el.closest('#chapterPrologueBtn'));
  })()`);
  assert(replayHit, 'prologue replay button is actually clickable above the title block');

  await click('#chapterPrologueBtn');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'prologue'"), 'chapter map replay returns to the prologue');
  assert(await waitFor("GreyLamp.Router.getPage('prologue').debugState().started", 12000), 'replay starts automatically');
  await evaluate("GreyLamp.Router.getPage('prologue').debugSeek(130.35)");
  await sleep(1400);
  const titleCardState = await evaluate(`(() => {
    const p = GreyLamp.Router.getPage('prologue');
    return {
      state: p.debugState(),
      titleOpacity: getComputedStyle(document.getElementById('prologueTitleCard')).opacity,
      captionOpacity: getComputedStyle(document.getElementById('prologueCaption')).opacity,
      title: document.querySelector('#prologueTitleCard h2').textContent,
      sub: document.querySelector('#prologueTitleCard .prologue-title-card-sub').textContent
    };
  })()`);
  note('prologue title card ' + JSON.stringify(titleCardState));
  assert(titleCardState.state.scene === 'S10' && titleCardState.state.titlecard === true &&
    titleCardState.title === '灰灯山庄' && titleCardState.sub.includes('前置总章') &&
    parseFloat(titleCardState.titleOpacity) > 0.5, 'S10 fades into the title card after narration');
  await screenshot('02d-prologue-title.png');
  await evaluate("(() => { const p = GreyLamp.Router.getPage('prologue'); return p.debugSeek(GreyLamp.content.prologue.filmEndSec - 0.2); })()");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'", 8000), 'prologue completes and returns to the chapter map');
  const progressAfterComplete = await evaluate("GreyLamp.Progress.get()");
  assert(progressAfterComplete.seen.prologue_v1 && progressAfterComplete.flags.prologue_completed &&
    !progressAfterComplete.flags.prologue_skipped, 'natural completion records completed prologue');
  await sleep(450);
  assert(await evaluate("GreyLamp.Audio.getState().playing === true"), 'main menu BGM resumes after the prologue completes');

  await key('Escape', 'Escape', 27);
  await sleep(350);
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'main'"), 'Escape from chapter select returns to the main menu');

  await click('.menu-item[data-menu-action="start"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'modes'"), 'mode select can be re-entered after chapter select');
  await click('.mode-card[data-mode="story"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'seen prologue is skipped on the next story-card click');
  await key('Escape', 'Escape', 27);
  await sleep(350);
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'main'"), 'chapter select Escape returns to main before the competitive flow');
  await click('.menu-item[data-menu-action="start"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'modes'"), 'mode select can be re-entered for the competitive flow');
  await click('.mode-card[data-mode="competitive"]');
  assert(await waitFor("GreyLamp.Modal.isOpen()"), 'competitive card opens the briefing');
  const briefText = await evaluate("document.getElementById('modalBody').innerText");
  assert(briefText.includes('7:00') && briefText.includes('三份'), 'briefing carries 7:00 and three-manuscript objective');
  await screenshot('04-competitive-briefing.png');
  await click('[data-modal-value="enter"]');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'match'"), 'confirming briefing reaches match bridge screen');
  await sleep(350);
  const launch = await evaluate("GreyLamp.GameBridge.getLastRequest()");
  assert(launch && launch.mode === 'competitive' && launch.durationSec === 420 && launch.requiredSubmissions === 3, 'GameBridge emits a 7:00 / 3-manuscript launch request');
  const launchEvents = await evaluate("window.__launchEvents");
  assert(Array.isArray(launchEvents) && launchEvents.length === 1 && launchEvents[0].requiredSubmissions === 3, 'grey-lamp:game-start event carries the launch contract');
  await screenshot('05-match-bridge.png');

  console.log('== 3. Game intro tabs ==');
  await evaluate("GreyLamp.Router.navigate('intro')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'intro'"), 'intro route reachable');
  await sleep(500);
  await screenshot('06-intro-world.png');
  assert(await evaluate("document.querySelectorAll('#introTabs [role=tab]').length === 3"), 'intro has three tabs');
  await click('#intro-tab-rules');
  await sleep(250);
  assert(await evaluate("!document.querySelector('[data-intro-panel=rules]').hidden"), 'rules tab shows rules panel');
  await screenshot('07-intro-rules.png');
  await click('#intro-tab-controls');
  await sleep(250);
  const controlText = await evaluate("document.getElementById('introControls').innerText");
  assert(controlText.includes('空格') && controlText.includes('E') && controlText.includes('F1'), 'controls tab shows live key bindings');
  await screenshot('08-intro-controls.png');

  console.log('== 4. Character dossier ==');
  await evaluate("GreyLamp.Router.navigate('characters')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'characters'"), 'characters route reachable');
  await sleep(650);
  assert(await evaluate("document.getElementById('characterName').textContent === '风衣侦探'"), 'first dossier is 风衣侦探');
  await screenshot('09-character-fengyi.png');
  await click('.roster-item[data-character="wushen"]');
  await sleep(450);
  assert(await evaluate("document.getElementById('characterName').textContent === '污身'"), 'roster switches to 污身');
  assert(await evaluate("document.querySelector('[data-screen=characters]').dataset.character === 'wushen'"), 'antagonist accent state applied');
  await screenshot('10-character-wushen.png');
  await key('ArrowLeft', 'ArrowLeft', 37);
  await sleep(350);
  assert(await evaluate("document.getElementById('characterName').textContent === '老季'"), 'ArrowLeft moves to previous dossier');
  await key('ArrowRight', 'ArrowRight', 39);
  await sleep(350);
  assert(await evaluate("document.getElementById('characterName').textContent === '污身'"), 'ArrowRight moves to next dossier');

  console.log('== 5. Settings: video / audio / persistence ==');
  await evaluate("GreyLamp.Router.navigate('settings')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'settings'"), 'settings route reachable');
  await sleep(450);
  await screenshot('11-settings-video.png');
  assert(await evaluate("document.querySelectorAll('#settingsTabs [role=tab]').length === 4"), 'four settings tabs');
  await click('#settings-tab-audio');
  await sleep(300);
  await evaluate(`(() => { const r = document.querySelector('[data-setting="audio.master"]'); r.value = '0.5'; r.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(250);
  assert(Math.abs((await evaluate('GreyLamp.Settings.get().audio.master')) - 0.5) < 0.001, 'audio master slider updates the settings store');
  assert((await evaluate(`document.querySelector('[data-output-for="audio.master"]').textContent`)) === '50', 'audio master output shows 50');
  await screenshot('12-settings-audio.png');
  await click('#settings-tab-video');
  await sleep(250);
  await click('.segmented[data-setting="video.quality"] [data-value="low"]');
  await sleep(250);
  assert(await evaluate("GreyLamp.Settings.get().video.quality === 'low' && document.documentElement.dataset.quality === 'low'"), 'quality segment updates state and data-quality');
  const saved = await evaluate("JSON.parse(localStorage.getItem('grey-lamp:settings:v1'))");
  assert(saved && saved.video.quality === 'low' && Math.abs(saved.audio.master - 0.5) < 0.001, 'settings are persisted to localStorage');
  assert(await navigate(BASE_URL + '?skipBoot=1&screen=settings'), 'reload settings route directly');
  await sleep(350);
  const persisted = await evaluate("({ q: GreyLamp.Settings.get().video.quality, m: GreyLamp.Settings.get().audio.master, screen: GreyLamp.Router.getCurrent(), dq: document.documentElement.dataset.quality })");
  assert(persisted.q === 'low' && Math.abs(persisted.m - 0.5) < 0.001 && persisted.screen === 'settings' && persisted.dq === 'low', 'settings and direct screen survive reload');
  const persistedProgress = await evaluate("GreyLamp.Progress.get()");
  assert(persistedProgress.seen.prologue_v1 && persistedProgress.flags.prologue_completed, 'prologue progress survives a page reload');
  // restore defaults through the UI to test reset flow.
  await click('#settings-tab-game');
  await sleep(250);
  await click('#resetAllBtn');
  assert(await waitFor("GreyLamp.Modal.isOpen()"), 'reset-all opens confirmation');
  await click('[data-modal-value="confirm"]');
  await sleep(350);
  assert(await evaluate("GreyLamp.Settings.get().video.quality === 'high' && GreyLamp.Settings.get().audio.master === 0.85"), 'reset-all restores defaults');

  console.log('== 6. Settings: key rebinding / conflict / escape ==');
  await click('#settings-tab-keys');
  await sleep(300);
  await screenshot('13-settings-keys.png');
  assert(await evaluate("document.querySelectorAll('#keyGroupsRoot .key-row').length === 8"), 'eight key-binding rows rendered');
  assert(await evaluate("document.querySelectorAll('#keyGroupsRoot .keycap--editable').length === 13"), 'thirteen editable keycaps rendered');
  await click('.keycap[data-key-action="interact"][data-key-slot="0"]');
  assert(await evaluate("!!document.querySelector('.keycap.is-capturing')"), 'clicking a keycap enters capture mode');
  await key('KeyR', 'r', 82);
  await sleep(320);
  assert(await evaluate("GreyLamp.Settings.get().keys.interact[0] === 'KeyR'"), 'pressing R rebinds interact');
  assert(await evaluate(`document.querySelector('.keycap[data-key-action="interact"]').textContent === 'R'`), 'rebound keycap shows R');
  assert(await evaluate("JSON.parse(localStorage.getItem('grey-lamp:settings:v1')).keys.interact[0] === 'KeyR'"), 'rebinding persists immediately');
  await click('.keycap[data-key-action="drop"][data-key-slot="0"]');
  await key('KeyR', 'r', 82);
  assert(await waitFor("GreyLamp.Modal.isOpen()"), 'conflicting key opens conflict modal');
  assert((await evaluate("document.getElementById('modalTitle').textContent")).includes('占用'), 'conflict modal explains the collision');
  await screenshot('14-key-conflict.png');
  await click('[data-modal-value="swap"]');
  await sleep(350);
  const swapped = await evaluate("({ interact: GreyLamp.Settings.get().keys.interact[0], drop: GreyLamp.Settings.get().keys.drop[0] })");
  assert(swapped.interact === 'KeyQ' && swapped.drop === 'KeyR', 'conflict swap exchanges both bindings');
  await click('#resetKeysBtn');
  assert(await waitFor("GreyLamp.Modal.isOpen()"), 'reset keys opens confirmation');
  await click('[data-modal-value="confirm"]');
  await sleep(350);
  const resetKeys = await evaluate("({ interact: GreyLamp.Settings.get().keys.interact[0], drop: GreyLamp.Settings.get().keys.drop[0] })");
  assert(resetKeys.interact === 'KeyE' && resetKeys.drop === 'KeyQ', 'reset keys restores defaults');
  await click('.keycap[data-key-action="help"][data-key-slot="0"]');
  await key('Escape', 'Escape', 27);
  await sleep(250);
  assert(await evaluate("!document.querySelector('.keycap.is-capturing') && GreyLamp.Settings.get().keys.help[0] === 'F1'"), 'Escape cancels capture without changing the binding');

  console.log('== 7. Keyboard navigation / exit flow / farewell ==');
  await evaluate("GreyLamp.Router.navigate('main')");
  await waitFor("GreyLamp.Router.getCurrent() === 'main'");
  await sleep(350);
  await key('ArrowDown', 'ArrowDown', 40);
  await key('ArrowDown', 'ArrowDown', 40);
  await sleep(180);
  assert((await evaluate("document.activeElement.getAttribute('data-menu-action')")) === 'characters', 'ArrowDown twice focuses 角色介绍');
  await key('Enter', 'Enter', 13);
  await sleep(350);
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'characters'"), 'Enter activates the focused menu item');
  await key('Escape', 'Escape', 27);
  await sleep(350);
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'main'"), 'Escape returns from characters to main');
  await click('.menu-item[data-menu-action="exit"]');
  assert(await waitFor("GreyLamp.Modal.isOpen()"), 'save & exit opens confirmation');
  await screenshot('15-exit-modal.png');
  await click('[data-modal-value="stay"]');
  await sleep(250);
  await evaluate("GreyLamp.Router.navigate('farewell')");
  await waitFor("GreyLamp.Router.getCurrent() === 'farewell'");
  await sleep(450);
  await screenshot('16-farewell.png');
  await click('#farewellBack');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'main'"), 'farewell screen returns to main');

  console.log('== 8. Viewport checks: 1366x768 / 1024x768 ==');
  await setViewport(1366, 768, false, 1);
  await navigate(BASE_URL + '?skipBoot=1');
  await sleep(500);
  const m1366 = await evaluate(`(() => {
    const items = [...document.querySelectorAll('#mainMenu .menu-item')]; const last = items[items.length - 1].getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, iw: innerWidth, lastBottom: last.bottom, footerTop: document.querySelector('.main-footer').getBoundingClientRect().top };
  })()`);
  note('1366 main ' + JSON.stringify(m1366));
  assert(m1366.sw <= m1366.iw + 1 && m1366.lastBottom <= 768, '1366x768 main fits horizontally and vertically');
  await screenshot('17-main-1366.png');
  await evaluate("GreyLamp.Router.navigate('chapters')");
  await waitFor("GreyLamp.Router.getCurrent() === 'chapters'");
  await sleep(450);
  const ch1366 = await evaluate(`(() => { const card = document.getElementById('chapterCard').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: innerWidth, cardTop: card.top, cardBottom: card.bottom, nodes: document.querySelectorAll('#chapterNodes .chapter-node').length, selected: document.querySelector('#chapterNodes .chapter-node.is-selected')?.getAttribute('data-chapter-id') }; })()`);
  note('1366 chapter select ' + JSON.stringify(ch1366));
  assert(ch1366.sw <= ch1366.iw + 1 && ch1366.nodes === 5 && ch1366.selected === 'chapter-01' && ch1366.cardTop >= 0 && ch1366.cardBottom <= 768, '1366 chapter select fits and keeps chapter 01');
  await screenshot('17b-chapter-1366.png');
  await evaluate("GreyLamp.Router.navigate('settings')");
  await waitFor("GreyLamp.Router.getCurrent() === 'settings'");
  await sleep(350);
  await click('#settings-tab-keys');
  await sleep(300);
  const s1366 = await evaluate(`(() => { const sc = document.getElementById('settingsScroll'); const rows = [...document.querySelectorAll('#keyGroupsRoot .key-row')]; const last = rows[rows.length-1].getBoundingClientRect(); const box = sc.getBoundingClientRect(); return { scrollH: sc.scrollHeight, clientH: sc.clientHeight, lastBottom: last.bottom, boxBottom: box.bottom, docW: document.documentElement.scrollWidth, iw: innerWidth }; })()`);
  note('1366 settings keys ' + JSON.stringify(s1366));
  assert(s1366.docW <= s1366.iw + 1, '1366 settings has no horizontal overflow');
  assert(s1366.lastBottom <= s1366.boxBottom + 2 || s1366.scrollH > s1366.clientH, '1366 settings key rows are reachable');
  await screenshot('18-settings-keys-1366.png');

  await setViewport(1024, 768, false, 1);
  await navigate(BASE_URL + '?skipBoot=1');
  await sleep(500);
  const m1024 = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, lastBottom: document.querySelectorAll('#mainMenu .menu-item')[4].getBoundingClientRect().bottom })");
  assert(m1024.sw <= m1024.iw + 1 && m1024.lastBottom <= 768, '1024x768 main fits');
  await screenshot('19-main-1024.png');
  await evaluate("GreyLamp.Router.navigate('chapters')");
  await waitFor("GreyLamp.Router.getCurrent() === 'chapters'");
  await sleep(450);
  const ch1024 = await evaluate(`(() => { const card = document.getElementById('chapterCard').getBoundingClientRect(); const visible = [...document.querySelectorAll('#chapterNodes .chapter-node')].filter(n => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }).length; return { sw: document.documentElement.scrollWidth, iw: innerWidth, cardTop: card.top, cardBottom: card.bottom, visibleNodes: visible }; })()`);
  note('1024 chapter select ' + JSON.stringify(ch1024));
  assert(ch1024.sw <= ch1024.iw + 1 && ch1024.visibleNodes === 5 && ch1024.cardTop >= 0 && ch1024.cardBottom <= 768, '1024 chapter select keeps all five nodes and the info card visible');
  await screenshot('19b-chapter-1024.png');
  await evaluate("GreyLamp.Router.navigate('characters')");
  await sleep(500);
  const c1024 = await evaluate(`(() => { const p = document.getElementById('characterPoster').getBoundingClientRect(); const copy = document.getElementById('characterCopy').getBoundingClientRect(); const footer = document.querySelector('.character-footer').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: innerWidth, p: [Math.round(p.left),Math.round(p.right),Math.round(p.top),Math.round(p.bottom)], c: [Math.round(copy.left),Math.round(copy.right),Math.round(copy.top),Math.round(copy.bottom)], footerTop: Math.round(footer.top) }; })()`);
  note('1024 characters ' + JSON.stringify(c1024));
  assert(c1024.sw <= c1024.iw + 1, '1024 characters has no horizontal overflow');
  assert(c1024.c[3] <= c1024.footerTop + 2 || await evaluate("document.querySelector('[data-screen=characters]').scrollHeight > innerHeight"), '1024 character copy clears or scrolls above footer');
  await screenshot('20-characters-1024.png');

  console.log('== 9. Mobile portrait 390x844 ==');
  await setViewport(390, 844, true, 2);
  await evaluate("window.scrollTo(0,0)");
  await navigate(BASE_URL + '?skipBoot=1');
  await sleep(500);
  const mobMain = await evaluate(`(() => { const r = document.querySelectorAll('#mainMenu .menu-item')[4].getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: innerWidth, lastBottom: r.bottom, sw2: document.querySelector('[data-screen=main]').scrollWidth }; })()`);
  note('mobile main ' + JSON.stringify(mobMain));
  assert(mobMain.sw <= mobMain.iw + 1, 'mobile portrait main has no horizontal overflow');
  await screenshot('21-mobile-main.png');
  await evaluate("GreyLamp.Router.navigate('modes')");
  await waitFor("GreyLamp.Router.getCurrent() === 'modes'");
  await sleep(400);
  const mobModes = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, cards: document.querySelectorAll('.mode-card').length })");
  assert(mobModes.sw <= mobModes.iw + 1 && mobModes.cards === 2, 'mobile modes stack without horizontal overflow');
  await screenshot('22-mobile-modes.png');
  await evaluate("GreyLamp.Router.navigate('chapters')");
  await waitFor("GreyLamp.Router.getCurrent() === 'chapters'");
  await sleep(500);
  const mobChapters = await evaluate(`({
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    nodes: document.querySelectorAll('#chapterNodes .chapter-node').length,
    selected: document.querySelector('#chapterNodes .chapter-node.is-selected')?.getAttribute('data-chapter-id'),
    card: document.getElementById('chapterTitle').textContent
  })`);
  assert(mobChapters.sw <= mobChapters.iw + 1 && mobChapters.nodes === 5 && mobChapters.selected === 'chapter-01', 'mobile chapter map has no horizontal overflow and keeps chapter 01');
  await screenshot('22a-mobile-chapters.png');
  await evaluate("GreyLamp.Router.navigate('prologue')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'prologue' && GreyLamp.Router.getPage('prologue').debugState().started", 12000), 'mobile portrait prologue starts');
  await evaluate("GreyLamp.Router.getPage('prologue').debugSeek(52.2)");
  await sleep(450);
  const mobPrologue = await evaluate(`(() => {
    const p = GreyLamp.Router.getPage('prologue');
    const skip = document.getElementById('prologueSkip').getBoundingClientRect();
    const cap = document.getElementById('prologueCaption').getBoundingClientRect();
    const active = document.querySelector('#prologueCaptionLines .prologue-line.is-active');
    return {
      sw: document.documentElement.scrollWidth, iw: innerWidth,
      state: p.debugState(),
      skip: [Math.round(skip.left), Math.round(skip.top), Math.round(skip.right), Math.round(skip.bottom)],
      cap: [Math.round(cap.left), Math.round(cap.top), Math.round(cap.right), Math.round(cap.bottom)],
      active: active ? active.textContent : '', activeVisible: active ? getComputedStyle(active).display !== 'none' : false
    };
  })()`);
  note('mobile portrait prologue ' + JSON.stringify(mobPrologue));
  assert(mobPrologue.sw <= mobPrologue.iw + 1 && mobPrologue.state.scene === 'S05' &&
    mobPrologue.skip[2] <= mobPrologue.iw && mobPrologue.skip[1] >= 0 &&
    mobPrologue.cap[2] <= mobPrologue.iw && mobPrologue.active.includes('一封邀请函') && mobPrologue.activeVisible,
    'mobile portrait prologue fits and keeps the active subtitle visible');
  await screenshot('22d-mobile-prologue.png');
  await click('#prologueSkip');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'mobile prologue skip returns to the chapter map');
  await evaluate("GreyLamp.Router.navigate('intro')");
  await waitFor("GreyLamp.Router.getCurrent() === 'intro'");
  await sleep(350);
  await click('#intro-tab-rules');
  await sleep(250);
  const mobIntro = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, rulesVisible: !document.querySelector('[data-intro-panel=rules]').hidden })");
  assert(mobIntro.sw <= mobIntro.iw + 1 && mobIntro.rulesVisible, 'mobile intro has no horizontal overflow');
  await screenshot('22b-mobile-intro.png');
  await evaluate("GreyLamp.Router.navigate('characters')");
  await waitFor("GreyLamp.Router.getCurrent() === 'characters'");
  await sleep(500);
  const mobChar = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, name: document.getElementById('characterName').textContent, roster: document.querySelectorAll('#characterRoster .roster-item').length })");
  assert(mobChar.sw <= mobChar.iw + 1 && mobChar.roster === 5, 'mobile character dossier has no horizontal overflow');
  await screenshot('22c-mobile-character.png');
  await evaluate("GreyLamp.Router.navigate('settings')");
  await waitFor("GreyLamp.Router.getCurrent() === 'settings'");
  await sleep(350);
  await click('#settings-tab-keys');
  await sleep(300);
  const mobSettings = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, rows: document.querySelectorAll('#keyGroupsRoot .key-row').length })");
  assert(mobSettings.sw <= mobSettings.iw + 1 && mobSettings.rows === 8, 'mobile settings has no horizontal overflow');
  await screenshot('23-mobile-settings.png');

  console.log('== 10. Mobile landscape 844x390 ==');
  await setViewport(844, 390, true, 2);
  await evaluate("window.scrollTo(0,0)");
  await navigate(BASE_URL + '?skipBoot=1');
  await sleep(500);
  const landMain = await evaluate(`(() => { const items=[...document.querySelectorAll('#mainMenu .menu-item')]; const a=items[0].getBoundingClientRect(), b=items[4].getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight, first: [Math.round(a.left),Math.round(a.top),Math.round(a.right),Math.round(a.bottom)], last: [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)] }; })()`);
  note('mobile landscape main ' + JSON.stringify(landMain));
  assert(landMain.sw <= landMain.iw + 1, 'mobile landscape main has no horizontal overflow');
  assert(landMain.last[3] <= 390 + 1, 'mobile landscape last menu item fits vertically');
  await screenshot('24-mobile-landscape-main.png');
  for (const [route, selector] of [['modes', '.mode-card'], ['chapters', '#chapterNodes .chapter-node'], ['intro', '#introTabs'], ['characters', '#characterRoster']]) {
    await evaluate(`GreyLamp.Router.navigate('${route}')`);
    await waitFor(`GreyLamp.Router.getCurrent() === '${route}'`);
    await sleep(400);
    if (route === 'intro') { await click('#intro-tab-world'); await sleep(180); }
    const widthState = await evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, exists: !!document.querySelector(${JSON.stringify(selector)}) })`);
    assert(widthState.sw <= widthState.iw + 1 && widthState.exists, `mobile landscape ${route} has no horizontal overflow`);
    if (route === 'chapters') await screenshot('24a-mobile-landscape-chapters.png');
    if (route === 'characters') await screenshot('24b-mobile-landscape-character.png');
  }
  await evaluate("GreyLamp.Router.navigate('prologue')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'prologue' && GreyLamp.Router.getPage('prologue').debugState().started", 12000), 'mobile landscape prologue starts');
  await evaluate("GreyLamp.Router.getPage('prologue').debugSeek(52.2)");
  await sleep(450);
  const landPrologue = await evaluate(`(() => {
    const p = GreyLamp.Router.getPage('prologue');
    const skip = document.getElementById('prologueSkip').getBoundingClientRect();
    const cap = document.getElementById('prologueCaption').getBoundingClientRect();
    return {
      sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
      state: p.debugState(),
      skip: [Math.round(skip.left), Math.round(skip.top), Math.round(skip.right), Math.round(skip.bottom)],
      cap: [Math.round(cap.left), Math.round(cap.top), Math.round(cap.right), Math.round(cap.bottom)]
    };
  })()`);
  note('mobile landscape prologue ' + JSON.stringify(landPrologue));
  assert(landPrologue.sw <= landPrologue.iw + 1 && landPrologue.state.scene === 'S05' &&
    landPrologue.skip[2] <= landPrologue.iw && landPrologue.skip[1] >= 0 &&
    landPrologue.cap[1] >= 0 && landPrologue.cap[3] <= landPrologue.ih,
    'mobile landscape prologue fits with skip and captions inside the viewport');
  await screenshot('24c-mobile-landscape-prologue.png');
  await click('#prologueSkip');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'mobile landscape prologue skip returns to chapters');
  await evaluate("GreyLamp.Router.navigate('settings')");
  await waitFor("GreyLamp.Router.getCurrent() === 'settings'");
  await sleep(400);
  await click('#settings-tab-keys');
  await sleep(300);
  const landSettings = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, rows: document.querySelectorAll('#keyGroupsRoot .key-row').length })");
  assert(landSettings.sw <= landSettings.iw + 1, 'mobile landscape settings has no horizontal overflow');
  await screenshot('25-mobile-landscape-settings.png');

  console.log('== 11. Boot overlay + file:// direct-open check ==');
  await setViewport(1920, 1080, false, 1);
  // Full boot is tested on a fresh navigation without the skip flag.
  await client.send('Page.navigate', { url: BASE_URL });
  await sleep(350);
  const bootVisible = await evaluate("!!document.getElementById('bootScreen') && !document.getElementById('bootScreen').hidden && document.body.classList.contains('is-booting')");
  assert(bootVisible, 'default load shows the boot overlay');
  await screenshot('26-boot-overlay.png');
  assert(await waitFor("document.body.classList.contains('is-booting') === false && GreyLamp.ready === true && GreyLamp.Router.getCurrent() === 'main'"), 'boot overlay hands off to the main menu');
  await sleep(650);
  const bootMetrics = await evaluate("({ hidden: document.getElementById('bootScreen').hidden, ready: GreyLamp.ready })");
  assert(bootMetrics.hidden && bootMetrics.ready, 'boot overlay is removed and app is ready after boot');
  await screenshot('27-after-boot.png');

  const fileUrl = pathToFileURL(join(ROOT, 'index.html')).href + '?skipBoot=1';
  const beforeFileErrors = consoleErrors.length;
  const fileOk = await navigate(fileUrl);
  await sleep(600);
  assert(fileOk, 'file:// index.html can boot directly');
  const fileFont = await evaluate(`document.fonts.check('900 1em "GreyLamp Serif"')`);
  note('file:// font check: ' + fileFont);
  assert(fileFont, 'subset font also loads from file://');
  const filePrologue = await evaluate(`(() => {
    const imgs = [...document.querySelectorAll('#prologueStage img')];
    return { count: imgs.length, loaded: imgs.filter(img => img.complete && img.naturalWidth === 1920).length, data: !!GreyLamp.content.prologue };
  })()`);
  note('file:// prologue images ' + JSON.stringify(filePrologue));
  assert(filePrologue.count === 10 && filePrologue.loaded === 10 && filePrologue.data, 'all prologue shots and data load from file://');
  await evaluate("GreyLamp.Router.navigate('prologue')");
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'prologue' && GreyLamp.Router.getPage('prologue').debugState().started", 12000), 'file:// prologue can start');
  const fileAudio = await evaluate("GreyLamp.Router.getPage('prologue').debugState()");
  note('file:// prologue audio ' + JSON.stringify(fileAudio));
  assert(fileAudio.narrationReadyState === 4 && fileAudio.narrationPaused === false, 'file:// prologue narration audio loads and plays');
  await click('#prologueSkip');
  assert(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'"), 'file:// prologue skip returns to chapters');
  if (consoleErrors.length > beforeFileErrors) note('file:// console errors: ' + JSON.stringify(consoleErrors.slice(beforeFileErrors)));

  console.log('\n== SUMMARY ==');
  const uniqueErrors = [...new Set(consoleErrors)];
  const uniqueHttp = [...new Set(httpErrors)];
  console.log('consoleErrors:', uniqueErrors.length ? uniqueErrors : 'none');
  console.log('httpErrors:', uniqueHttp.length ? uniqueHttp : 'none');
  assert(uniqueErrors.length === 0, 'no browser console / runtime errors');
  assert(uniqueHttp.length === 0, 'no HTTP 4xx/5xx responses');
  console.log('screenshots:', join(OUT));
  if (failures.length) {
    console.error(`SMOKE FAILED: ${failures.length} failure(s)`);
    process.exitCode = 1;
  } else {
    console.log('SMOKE PASSED');
  }
} catch (error) {
  console.error('SMOKE CRASHED:', error);
  process.exitCode = 1;
} finally {
  if (client) client.close();
  edge.kill();
  server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
