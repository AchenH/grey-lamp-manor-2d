import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, '_ch1_review');
mkdirSync(OUT, { recursive: true });
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = mkdtempSync(join(tmpdir(), 'grey-lamp-ch1-'));
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.ttf':'font/ttf', '.m4a':'audio/mp4', '.mp3':'audio/mpeg', '.wav':'audio/wav' };
const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = normalize(join(ROOT, rel));
    if (!file.startsWith(ROOT) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    const data = readFileSync(file);
    const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        let start = match[1] === '' ? data.length - Number(match[2]) : Number(match[1]);
        let end = match[2] === '' || match[1] === '' ? data.length - 1 : Math.min(Number(match[2]), data.length - 1);
        if (start < 0 || start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }); res.end(); return; }
        const chunk = data.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': type,
          'Content-Length': chunk.length,
          'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        });
        res.end(chunk);
        return;
      }
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const CHARACTER = process.env.CH1_CHAR || 'fengyi';
const CHASE_RESULT = process.env.CH1_RESULT === 'caught' ? 'caught' : 'survived';
const CLUE_TARGETS = { fengyi: 'clue_fengyi', lu: 'clue_lu', su: 'archive_terminal', laoji: 'clue_laoji' };
const CLUE_SHOTS = { fengyi: 'c05', lu: 'c06', su: 'c07', laoji: 'c08' };
const PORT = 9440 + Math.floor(Math.random() * 100);
const VIEW_W = Number(process.env.CH1_W || 1920);
const VIEW_H = Number(process.env.CH1_H || 1080);
const VIEW_MOBILE = process.env.CH1_MOBILE === '1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const httpErrors = [];
const edge = spawn(EDGE, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--no-default-browser-check',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'--window-size=1920,1080','--autoplay-policy=no-user-gesture-required','about:blank'], { stdio:'ignore' });
async function waitCdp() { for (let i=0;i<100;i++){ try { const r=await fetch(`http://127.0.0.1:${PORT}/json/version`); if(r.ok) return; } catch {} await sleep(200); } throw new Error('CDP timeout'); }
function connect(url) { const ws = new WebSocket(url); let id=1; const pending=new Map(); ws.addEventListener('message', e=>{ const m=JSON.parse(e.data); if(m.id&&pending.has(m.id)){ const p=pending.get(m.id); pending.delete(m.id); m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result); } else if(m.method==='Runtime.exceptionThrown'){ errors.push('EXCEPTION '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)); } else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error'){ const text=m.params.args.map(a=>a.value||a.description||'').join(' '); errors.push('ERROR '+text); } else if(m.method==='Network.responseReceived'&&m.params.response.status>=400){ httpErrors.push(m.params.response.status+' '+m.params.response.url); } }); return new Promise((resolve,reject)=>{ ws.addEventListener('open',()=>resolve({ send:(method,params={})=>new Promise((res,rej)=>{ const n=id++; pending.set(n,{resolve:res,reject:rej}); ws.send(JSON.stringify({id:n,method,params})); }), close:()=>ws.close() })); ws.addEventListener('error',reject); }); }
let client;
let exitCode = 0;
function check(condition, label) {
  console.log((condition ? 'OK   ' : 'FAIL ') + label);
  if (!condition) exitCode = 1;
}
try {
  await waitCdp();
  const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r=>r.json());
  const page = list.find(t=>t.type==='page');
  client = await connect(page.webSocketDebuggerUrl);
  await client.send('Page.enable'); await client.send('Runtime.enable'); await client.send('Network.enable'); await client.send('Log.enable');
  await client.send('Emulation.setDeviceMetricsOverride', { width:VIEW_W,height:VIEW_H,deviceScaleFactor:1,mobile:VIEW_MOBILE,screenWidth:VIEW_W,screenHeight:VIEW_H, screenOrientation: VIEW_W >= VIEW_H ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: VIEW_MOBILE, maxTouchPoints: VIEW_MOBILE ? 5 : 1 });
  const evaluate = async expr => { const r = await client.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text); return r.result?.value; };
  const screenshot = async name => { const r=await client.send('Page.captureScreenshot',{format:'png',fromSurface:true}); writeFileSync(join(OUT,name),Buffer.from(r.data,'base64')); };
  const waitFor = async (expr, timeout=15000) => { const start=Date.now(); while(Date.now()-start<timeout){ try{ if(await evaluate(expr)) return true; }catch{} await sleep(100); } return false; };
  const state = () => evaluate("GreyLamp.Router.getPage('chapter-one').debug.state()");
  const skipOverlay = () => evaluate("GreyLamp.Router.getPage('chapter-one').debug.skipOverlay()");
  const pressKey = async (code, key, vk) => {
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  const until = async (expr, timeout=15000) => waitFor("(() => { const s = GreyLamp.Router.getPage('chapter-one').debug.state(); return " + expr + "; })()", timeout);
  const skipAllOverlaysUntil = async (expr, timeout=30000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const s = await state();
      if (new Function('s', 'return (' + expr + ')')(s)) return true;
      if (s.overlay) {
        await skipOverlay();
        await sleep(140);
        continue;
      }
      await sleep(100);
    }
    return false;
  };

  await client.send('Page.navigate',{url:BASE+'?skipBoot=1#chapter-one'});
  check(await waitFor("document.readyState==='complete' && window.GreyLamp && GreyLamp.ready===true", 20000), 'app booted to chapter-one');
  const selfTests = await evaluate("GreyLamp.runSelfTests()");
  console.log('self-tests ' + selfTests.passed + '/' + selfTests.total);
  check(selfTests.passed === selfTests.total, 'in-page self-tests pass');
  check(await until("s.overlay === 'cutscene'", 15000), 'C01 cutscene opens');
  if (process.env.CH1_AUDIO === '1') {
    check(await until("s.audio && s.audio.ducked === true", 3000), 'BGM ducks under cutscene dialogue');
  }
  await screenshot('dev-01-c01.png');
  if (process.env.CH1_KEYS === '1') {
    for (let i = 0; i < 8; i++) {
      const current = await state();
      if (!current.overlay) break;
      await pressKey('Enter', 'Enter', 13);
      await sleep(190);
    }
    check(await until("s.phase === 'select'", 5000), 'Enter advances and closes the C01 cutscene');
  } else {
    await skipOverlay();
    await until("s.phase === 'select'", 8000);
  }
  await sleep(500);
  await screenshot('dev-02-select.png');
  check(await evaluate("!!document.querySelector('#ch1SelectGrid .ch1-select-card')"), 'character select renders');
  await evaluate(`GreyLamp.Router.getPage('chapter-one').debug.selectCharacter(${JSON.stringify(CHARACTER)})`);
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.confirmCharacter()");
  check(await until("s.overlay === 'cutscene'", 8000), 'C02 opens after character confirm');
  await skipOverlay();
  check(await until("s.overlay === 'stage'", 8000), 'large-portrait stage dialogue opens');
  await sleep(650);
  await screenshot('dev-03-stage.png');
  for (let i = 0; i < 10; i++) {
    const progress = await evaluate("document.getElementById('ch1StageProgress')?.textContent || ''");
    if (progress.indexOf('2 / ') === 0) break;
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.advanceOverlay()");
    await sleep(120);
  }
  await sleep(500);
  await screenshot('dev-03b-stage-portrait.png');
  check(await skipAllOverlaysUntil("s.phase === 'exploring' && !s.busy && !s.overlay", 30000), 'opening C02 / stage / C03 complete and map starts');
  check(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.state().missingAssets.length === 0"), 'no missing chapter assets');
  console.log('map state', JSON.stringify(await state()));
  if (process.env.CH1_AUDIO === '1') {
    check(await until("s.audio && s.audio.mood === 'calm' && s.audio.tracks.calm.playing", 6000), 'calm chapter BGM is playing during exploration');
    console.log('audio map', JSON.stringify((await state()).audio));
  }
  const reach = await evaluate("['clue_fengyi','clue_lu','archive_terminal','clue_laoji','verify_terminal','hidden_terminal','main_door'].map(id => ({ id, reachable: GreyLamp.Router.getPage('chapter-one').debug.isReachable(id) }))");
  console.log('reachability', JSON.stringify(reach));
  check(reach.every(item => item.reachable), 'all interaction anchors are path-reachable');
  await sleep(500);
  await screenshot('dev-02-map.png');
  const mapSnapshot = await evaluate("GreyLamp.Router.getPage('chapter-one').debug.mapSnapshot()");
  if (mapSnapshot && mapSnapshot.indexOf('data:image/') === 0) {
    writeFileSync(join(OUT, 'chapter-one-map-overview.webp'), Buffer.from(mapSnapshot.split(',')[1], 'base64'));
  }
  if (process.env.CH1_TOUR === '1') {
    const spots = [
      ['gallery', 2150, 1300], ['archive', 700, 600], ['study', 800, 2300],
      ['verify', 3960, 800], ['medicine', 3850, 2380], ['atrium', 2350, 850]
    ];
    for (const [name, x, y] of spots) {
      await evaluate(`GreyLamp.Router.getPage('chapter-one').debug.teleport(${x}, ${y})`);
      await sleep(420);
      await screenshot(`dev-map-${name}.png`);
    }
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleport(2300, 2450)");
    await sleep(250);
  }
  if (process.env.CH1_UI !== '0') {
    const beforeMove = await state();
    await pressKey('Escape', 'Escape', 27);
    check(await until("s.paused === true", 3000), 'Escape opens the pause menu');
    await sleep(250);
    await screenshot('dev-02b-pause.png');
    await pressKey('Escape', 'Escape', 27);
    check(await until("s.paused === false", 3000), 'Escape closes the pause menu');
    await evaluate("document.getElementById('ch1HistoryBtn').click()");
    check(await until("s.historyOpen === true", 3000), 'HUD history button opens dialogue history');
    await sleep(250);
    await screenshot('dev-02c-history.png');
    await evaluate("document.getElementById('ch1HistoryClose').click()");
    check(await until("s.historyOpen === false", 3000), 'history can close and return to exploration');
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68 });
    await sleep(650);
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyD', key: 'd', windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68 });
    await sleep(120);
    const afterMove = await state();
    console.log('movement', JSON.stringify({ before: beforeMove.world.player, after: afterMove.world.player }));
    check(afterMove.world.player.x > beforeMove.world.player.x + 40, 'player moves with keyboard input on the large map');
  }

  // Selected character's clue interaction.
  const clueTarget = CLUE_TARGETS[CHARACTER];
  check(await until("s.phase === 'exploring' && !s.busy", 5000), 'exploration is active');
  await evaluate(`GreyLamp.Router.getPage('chapter-one').debug.teleportTo(${JSON.stringify(clueTarget)})`);
  await sleep(200);
  console.log('nearest clue', JSON.stringify(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.getNearestTarget()")));
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  check(await until("s.overlay === 'cutscene'", 5000), CLUE_SHOTS[CHARACTER].toUpperCase() + ' opens from route clue');
  const clueShot = await evaluate("document.getElementById('ch1Cutscene').getAttribute('data-shot')");
  check(clueShot === CLUE_SHOTS[CHARACTER], 'selected perspective uses the correct clue keyframe');
  await screenshot(`dev-03-${CHARACTER}-clue.png`);
  await skipOverlay();
  check(await until("s.overlay === 'bar'", 5000), 'bottom avatar dialogue opens after clue cutscene');
  await sleep(500);
  await screenshot('dev-03c-bar.png');
  check(await skipAllOverlaysUntil("s.flags.clueFound === true && s.phase === 'exploring' && !s.busy && !s.overlay", 15000), 'clue cutscene + follow-up completes, clue flag set');
  console.log('after clue', JSON.stringify(await state()));
  if (CHARACTER === 'su') {
    check(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.state().flags.diskHeld === true"), 'Su archive clue also grants the initial USB');
    check(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.state().objective === 'verify'"), 'Su flow skips to verify objective');
  } else {
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('archive_terminal')");
    await sleep(200);
    console.log('nearest archive', JSON.stringify(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.getNearestTarget()")));
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
    check(await skipAllOverlaysUntil("s.flags.diskHeld === true && s.phase === 'exploring' && !s.busy && !s.overlay", 15000), 'initial USB pickup completes');
    console.log('after pickup', JSON.stringify(await state()));
  }

  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('verify_terminal')");
  await sleep(200);
  console.log('nearest verify', JSON.stringify(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.getNearestTarget()")));
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  check(await skipAllOverlaysUntil("s.phase === 'chase' && !s.busy && !s.overlay", 15000), 'C04 and chase start');
  await sleep(500);
  await screenshot('dev-04-chase.png');
  console.log('chase state', JSON.stringify(await state()));
  if (process.env.CH1_AUDIO === '1') {
    check(await until("s.audio && s.audio.mood === 'chase' && s.audio.tracks.chase.playing", 6000), 'chase BGM is playing during pursuit');
    console.log('audio chase', JSON.stringify((await state()).audio));
    check(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.state().audio.roar.count >= 1"), 'Wushen roar triggers at chase start');
  }
  if (process.env.CH1_CHASE_ROAM === '1') {
    const k0 = await evaluate("GreyLamp.Router.getPage('chapter-one').debug.state().world.killer");
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleport(800, 2300)");
    await sleep(5200);
    const roamState = await state();
    const k1 = roamState.world.killer;
    const moved = k1 && k0 ? Math.hypot(k1.x - k0.x, k1.y - k0.y) : 0;
    console.log('chase roam', JSON.stringify({ from: k0, to: k1, moved: Math.round(moved) }));
    check(moved > 250 && k1 && k1.pathLength > 0, 'Wushen follows the relocated player across rooms without freezing');
    await screenshot('dev-04a-chase-roam.png');
    await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleport(3820, 860)");
    await sleep(350);
  }
  if (process.env.CH1_NATURAL_CHASE === '1') {
    check(await until("s.overlay === 'cutscene'", 10000), 'natural Wushen pursuit reaches the caught cutscene');
  } else {
    await evaluate(`GreyLamp.Router.getPage('chapter-one').debug.forceChaseResult(${JSON.stringify(CHASE_RESULT)})`);
    check(await until("s.overlay === 'cutscene'", 8000), CHASE_RESULT + ' result opens a cutscene');
  }
  if (CHASE_RESULT === 'caught') {
    const firstShot = await evaluate("document.getElementById('ch1Cutscene').getAttribute('data-shot')");
    check(firstShot === 'c09', 'caught result triggers C09 before C10');
    if (process.env.CH1_AUDIO === '1') {
      check(await until("s.audio && s.audio.roar.count >= 2", 2000), 'caught failure triggers a second Wushen roar');
    }
    await sleep(300);
    await screenshot('dev-04b-c09.png');
    await skipOverlay();
    check(await until("s.overlay === 'cutscene'", 5000), 'C09 is followed by C10');
  }
  if (process.env.CH1_AUDIO === '1') {
    check(await until("s.audio && s.audio.mood === 'silence'", 3000), 'C10 rollback holds BGM in silence');
  }
  check(await until("document.getElementById('ch1Cutscene').getAttribute('data-shot') === 'c10'", 8000), 'C10 rollback/anomaly keyframe opens');
  check(await skipAllOverlaysUntil("s.flags.chaseDone === true && s.phase === 'exploring' && !s.busy && !s.overlay", 15000), 'checkpoint/anomaly sequence completes and archive objective appears');
  check(await evaluate(`GreyLamp.Router.getPage('chapter-one').debug.state().flags.chaseResult === ${JSON.stringify(CHASE_RESULT)}`), 'chase result recorded for the selected branch');
  if (CHASE_RESULT === 'caught') {
    check(await evaluate("GreyLamp.Progress.getChapterOne().rollbackSeen === true"), 'caught branch persists rollback evidence');
  }
  await sleep(300);
  await screenshot('dev-05-after-chase.png');
  console.log('after chase', JSON.stringify(await state()));
  if (process.env.CH1_AUDIO === '1') {
    check(await until("s.audio && s.audio.mood === 'calm' && s.audio.tracks.calm.playing", 6000), 'calm BGM returns after C10 rollback');
    console.log('audio after chase', JSON.stringify((await state()).audio));
  }

  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('hidden_terminal')");
  await sleep(200);
  console.log('nearest hidden', JSON.stringify(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.getNearestTarget()")));
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  check(await skipAllOverlaysUntil("s.overlay === 'archive'", 10000), 'C11 opens archive panel');
  await sleep(300);
  await screenshot('dev-06-archive.png');
  await skipOverlay();
  check(await skipAllOverlaysUntil("s.flags.observerSeen === true && s.phase === 'exploring' && !s.busy && !s.overlay", 20000), 'reactions + observer dialogue complete');
  await sleep(200);
  console.log('after observer', JSON.stringify(await state()));

  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.teleportTo('main_door')");
  await sleep(200);
  console.log('nearest door', JSON.stringify(await evaluate("GreyLamp.Router.getPage('chapter-one').debug.getNearestTarget()")));
  await evaluate("GreyLamp.Router.getPage('chapter-one').debug.interact()");
  check(await skipAllOverlaysUntil("s.phase === 'ending'", 20000), 'C12 + ending overlay reached');
  await sleep(400);
  await screenshot('dev-07-ending.png');
  console.log('ending state', JSON.stringify(await state()));
  check(await evaluate("GreyLamp.Progress.hasCompletedChapterOne() === true"), 'chapter one completion persisted');
  await evaluate("document.getElementById('ch1EndingReturn').click()");
  check(await waitFor("GreyLamp.Router.getCurrent() === 'chapters'", 5000), 'ending returns to chapter map');
  if (process.env.CH1_AUDIO === '1') {
    check(await waitFor("GreyLamp.ChapterAudio.getState().active === false && GreyLamp.Audio.getState().suspended === false", 3000), 'chapter audio stops and launcher BGM resumes on leave');
  }
  await sleep(350);
  console.log('chapter card', JSON.stringify(await evaluate("({ title: document.getElementById('chapterTitle').textContent, state: document.getElementById('chapterCard').dataset.state, cta: document.getElementById('chapterEnterLabel').textContent, complete: document.querySelector('.chapter-node[data-chapter-id=\"chapter-01\"]').classList.contains('is-complete'), locked: document.querySelectorAll('.chapter-node.is-locked').length })")));
  await screenshot('dev-08-map-completed.png');
  console.log('errors', JSON.stringify(errors));
  console.log('httpErrors', JSON.stringify(httpErrors));
  check(errors.length === 0, 'no console errors');
  check(httpErrors.length === 0, 'no HTTP errors');
} catch (error) {
  exitCode = 1;
  console.error(error);
  try {
    if (client) {
      const r = await client.send('Runtime.evaluate', { expression: "GreyLamp.Router.getPage('chapter-one').debug.state()", returnByValue: true });
      console.error('final state', r.result?.value);
      const shot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      writeFileSync(join(OUT, 'dev-failure.png'), Buffer.from(shot.data, 'base64'));
    }
  } catch (e) { console.error('failure capture error', e); }
} finally {
  console.log('errors', JSON.stringify(errors));
  console.log('httpErrors', JSON.stringify(httpErrors));
  try { client && client.close(); } catch {}
  edge.kill();
  server.close();
  process.exit(exitCode);
}
