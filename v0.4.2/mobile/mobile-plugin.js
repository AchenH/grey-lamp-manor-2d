/*!
 * 灰灯山庄 · 临时手玩适配插件 (Grey Lamp Mobile Adapter) v1.0.0
 * ------------------------------------------------------------------
 * 仅作临时使用，不改动正式版任何文件。
 *
 * 作用：
 *  1) 用真实可见视口高度约束页面（visualViewport），避免移动端浏览器
 *     底部工具栏把摇杆 / 按钮 / “确认视角”挡住。
 *  2) 注入独立的屏幕方向键 + 交互 / 牵制按钮，直接派发键盘事件
 *     （KeyW/A/S/D、KeyE、Space，按设置页当前键位读取，可跟随改键），
 *     不依赖原版 PointerEvent 摇杆，老 WebView / 微信内置浏览器也能用。
 *  3) 只在第一章探索 / 追逐阶段显示，其余界面保持原生触控。
 *
 * 两种用法：
 *  A. 由外层 adapt.html 同源注入（手玩链接默认方式）
 *  B. 作为 userscript / 书签脚本直接注入游戏页面
 */
(function () {
  'use strict';
  if (window.__greyLampMobileAdapter) return;

  var VERSION = '1.0.0';
  var FALLBACK_KEYS = {
    moveUp: ['KeyW', 'ArrowUp'],
    moveDown: ['KeyS', 'ArrowDown'],
    moveLeft: ['KeyA', 'ArrowLeft'],
    moveRight: ['KeyD', 'ArrowRight'],
    interact: ['KeyE'],
    boardOrAction: ['Space', 'KeyF'],
    drop: ['KeyQ'],
    cancel: ['Escape']
  };

  /* ---------------- helpers ---------------- */

  function getGL() {
    return window.GreyLamp || {};
  }

  function actionCode(action) {
    var GL = getGL();
    try {
      if (GL.Settings && typeof GL.Settings.get === 'function') {
        var keys = GL.Settings.get().keys;
        if (keys && keys[action] && keys[action].length && keys[action][0]) {
          return keys[action][0];
        }
      }
    } catch (e) {}
    var fb = FALLBACK_KEYS[action] || [];
    return fb[0] || '';
  }

  function keyOf(code) {
    if (!code) return '';
    if (code.indexOf('Key') === 0) return code.slice(3).toLowerCase();
    if (code.indexOf('Digit') === 0) return code.slice(5);
    if (code === 'Space') return ' ';
    return code;
  }

  function fireKeyboard(type, code) {
    if (!code) return;
    var ev;
    try {
      ev = new KeyboardEvent(type, {
        code: code,
        key: keyOf(code),
        bubbles: true,
        cancelable: true
      });
    } catch (e) {
      try {
        ev = document.createEvent('Event');
        ev.initEvent(type, true, true);
        try {
          Object.defineProperty(ev, 'code', { value: code });
          Object.defineProperty(ev, 'key', { value: keyOf(code) });
        } catch (e2) {}
      } catch (e3) {
        return;
      }
    }
    var target = document.body || document.documentElement || window;
    target.dispatchEvent(ev);
  }

  /* ---------------- viewport guard ---------------- */

  var viewportBound = false;

  function syncViewport() {
    var vv = window.visualViewport;
    var h = Math.round((vv && vv.height) ? vv.height : window.innerHeight);
    var w = Math.round((vv && vv.width) ? vv.width : window.innerWidth);
    if (!h || h < 50) return;
    var root = document.documentElement;
    root.style.setProperty('--glm-vh', h + 'px');
    root.style.height = h + 'px';
    root.style.overflow = 'hidden';
    if (document.body) {
      document.body.style.height = h + 'px';
      document.body.style.overflow = 'hidden';
    }
    if (w && w >= 100) root.style.setProperty('--glm-vw', w + 'px');
    var canvas = document.getElementById('ch1Canvas');
    if (canvas && window.GreyLamp && GreyLamp.chapterOnePage && GreyLamp.chapterOnePage.__refreshCanvas) {
      try { GreyLamp.chapterOnePage.__refreshCanvas(); } catch (e) {}
    }
  }

  function bindViewport() {
    if (viewportBound) return;
    viewportBound = true;
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', function () {
      window.setTimeout(syncViewport, 120);
      window.setTimeout(syncViewport, 420);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }
    syncViewport();
    window.setTimeout(syncViewport, 300);
    window.setTimeout(syncViewport, 1200);
  }

  /* ---------------- styles ---------------- */

  function injectStyle() {
    var css = [
      /* 页面约束 */
      'html, body { height: var(--glm-vh, 100dvh) !important; overflow: hidden !important; overscroll-behavior: none !important; }',
      'body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }',
      /* 原版触控层：由插件接管，避免与外层虚拟键盘重叠 */
      '#ch1Touch { display: none !important; }',
      /* 给底部按键让位：小地图与交互提示上移 */
      '.ch1-minimap-wrap { bottom: calc(env(safe-area-inset-bottom, 0px) + 10.8rem) !important; }',
      '.ch1-prompt { bottom: calc(env(safe-area-inset-bottom, 0px) + 11rem) !important; }',
      /* 虚拟键盘 */
      '#glm-pad { position: fixed; inset: 0; z-index: 99999; pointer-events: none; display: none;',
      '  font-family: system-ui, -apple-system, "Segoe UI", "Noto Sans SC", sans-serif; }',
      '#glm-pad.is-on { display: block; }',
      '#glm-dpad { position: absolute; left: calc(env(safe-area-inset-left, 0px) + 10px);',
      '  bottom: calc(env(safe-area-inset-bottom, 0px) + 12px); width: 168px; height: 168px;',
      '  display: grid; grid-template-columns: repeat(3, 56px); grid-template-rows: repeat(3, 56px);',
      '  grid-template-areas: ". up ." "left . right" ". down ."; pointer-events: none; }',
      '#glm-acts { position: absolute; right: calc(env(safe-area-inset-right, 0px) + 10px);',
      '  bottom: calc(env(safe-area-inset-bottom, 0px) + 10px); display: flex; flex-direction: column;',
      '  align-items: center; gap: 10px; pointer-events: none; }',
      '.glm-btn { pointer-events: auto; touch-action: none; -webkit-tap-highlight-color: transparent;',
      '  -webkit-user-select: none; user-select: none; display: flex; align-items: center; justify-content: center;',
      '  padding: 0; margin: 0; color: #e8d7ab; background: rgba(10, 15, 19, .62);',
      '  border: 1px solid rgba(226, 196, 122, .52); border-radius: 14px;',
      '  font-size: 19px; line-height: 1; box-shadow: 0 2px 12px rgba(0,0,0,.45);',
      '  transition: background .08s ease, transform .08s ease; }',
      '.glm-btn.is-down { background: rgba(128, 96, 48, .82); border-color: rgba(240, 214, 150, .95); transform: scale(.94); }',
      '.glm-up { grid-area: up; } .glm-down { grid-area: down; } .glm-left { grid-area: left; } .glm-right { grid-area: right; }',
      '.glm-act { width: 62px; height: 62px; border-radius: 50%; font-size: 13px; letter-spacing: .04em; }',
      '.glm-act-primary { width: 70px; height: 70px; font-size: 14px; background: rgba(40, 31, 18, .78); }',
      '@media (max-height: 430px) {',
      '  #glm-dpad { width: 132px; height: 132px; grid-template-columns: repeat(3, 44px); grid-template-rows: repeat(3, 44px); }',
      '  .glm-btn { font-size: 15px; border-radius: 12px; }',
      '  .glm-act { width: 50px; height: 50px; font-size: 11px; }',
      '  .glm-act-primary { width: 56px; height: 56px; font-size: 12px; }',
      '  #glm-dpad { left: calc(env(safe-area-inset-left, 0px) + 26px); }',
      '  #glm-acts { right: calc(env(safe-area-inset-right, 0px) + 26px); }',
      '  .ch1-minimap-wrap { display: none !important; }',
      '  .ch1-prompt { bottom: calc(env(safe-area-inset-bottom, 0px) + 9rem) !important; }',
      '}',
      '@media (max-width: 760px) and (orientation: portrait) {',
      '  /* 竖屏底栏安全区：按钮再抬一点 */',
      '  #glm-dpad { bottom: calc(env(safe-area-inset-bottom, 0px) + 16px); }',
      '  #glm-acts { bottom: calc(env(safe-area-inset-bottom, 0px) + 16px); }',
      '}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'glm-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------------- pad DOM ---------------- */

  var pad = null;
  var held = {}; /* action -> code 当前按下 */
  var heldButtons = {};

  function buildPad() {
    pad = document.createElement('div');
    pad.id = 'glm-pad';
    pad.setAttribute('aria-hidden', 'true');
    pad.innerHTML =
      '<div id="glm-dpad">' +
        '<button type="button" class="glm-btn glm-up" data-glm="moveUp" aria-label="上">▲</button>' +
        '<button type="button" class="glm-btn glm-left" data-glm="moveLeft" aria-label="左">◀</button>' +
        '<button type="button" class="glm-btn glm-right" data-glm="moveRight" aria-label="右">▶</button>' +
        '<button type="button" class="glm-btn glm-down" data-glm="moveDown" aria-label="下">▼</button>' +
      '</div>' +
      '<div id="glm-acts">' +
        '<button type="button" class="glm-btn glm-act" data-glm="boardOrAction" aria-label="牵制">牵制</button>' +
        '<button type="button" class="glm-btn glm-act glm-act-primary" data-glm="interact" aria-label="交互">交互</button>' +
      '</div>';
    (document.body || document.documentElement).appendChild(pad);
  }

  function press(btn) {
    var action = btn.getAttribute('data-glm');
    if (!action || held[action]) return;
    var code = actionCode(action);
    if (!code) return;
    held[action] = code;
    heldButtons[action] = btn;
    btn.classList.add('is-down');
    fireKeyboard('keydown', code);
  }

  function release(action) {
    if (!action) return;
    var code = held[action];
    if (!code) return;
    delete held[action];
    var btn = heldButtons[action];
    delete heldButtons[action];
    if (btn) btn.classList.remove('is-down');
    fireKeyboard('keyup', code);
  }

  function releaseAll() {
    Object.keys(held).forEach(release);
  }

  function bindButtons() {
    if (!pad) return;
    var buttons = Array.prototype.slice.call(pad.querySelectorAll('.glm-btn'));
    buttons.forEach(function (btn) {
      var action = btn.getAttribute('data-glm');
      var usePointer = !!window.PointerEvent;

      function onDown(ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (ev && ev.pointerId != null && btn.setPointerCapture) {
          try { btn.setPointerCapture(ev.pointerId); } catch (e) {}
        }
        press(btn);
      }
      function onUp(ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        release(action);
      }
      if (usePointer) {
        btn.addEventListener('pointerdown', onDown);
        btn.addEventListener('pointerup', onUp);
        btn.addEventListener('pointercancel', onUp);
        btn.addEventListener('lostpointercapture', function () { release(action); });
        btn.addEventListener('pointerleave', onUp);
      } else {
        btn.addEventListener('touchstart', onDown, { passive: false });
        btn.addEventListener('touchend', onUp, { passive: false });
        btn.addEventListener('touchcancel', onUp, { passive: false });
        btn.addEventListener('mousedown', onDown);
        btn.addEventListener('mouseup', onUp);
        btn.addEventListener('mouseleave', onUp);
      }
      btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    });

    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) releaseAll();
    });
  }

  /* ---------------- visibility ---------------- */

  function chapterState() {
    try {
      var page = window.GreyLamp && GreyLamp.chapterOnePage;
      if (page && page.debug && typeof page.debug.state === 'function') {
        return page.debug.state();
      }
    } catch (e) {}
    return null;
  }

  function shouldShow() {
    if (document.body && document.body.dataset && document.body.dataset.route !== 'chapter-one') return false;
    var st = chapterState();
    if (st) {
      if (!st.active) return false;
      if (st.paused || st.historyOpen || st.busy) return false;
      if (st.overlay) return false;
      return st.phase === 'exploring' || st.phase === 'chase';
    }
    var hud = document.getElementById('ch1Hud');
    return !!(hud && !hud.hidden);
  }

  function syncVisibility() {
    if (!pad) return;
    var show = shouldShow();
    if (show === pad.classList.contains('is-on')) return;
    pad.classList.toggle('is-on', show);
    if (!show) releaseAll();
  }

  /* ---------------- boot ---------------- */

  function boot() {
    if (!document.body) {
      window.setTimeout(boot, 60);
      return;
    }
    window.__greyLampMobileAdapter = { version: VERSION, releaseAll: releaseAll };
    injectStyle();
    bindViewport();
    buildPad();
    bindButtons();
    syncVisibility();
    window.setInterval(syncVisibility, 180);
    document.addEventListener('grey-lamp:route', syncVisibility);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
