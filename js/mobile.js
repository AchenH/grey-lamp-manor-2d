'use strict';

const MobileControls = {
  active: false,
  forcedLandscape: false,
  rotateDirection: 90,
  resizeTimers: [],
  pointerId: null,
  centerX: 0,
  centerY: 0,

  init() {
    const forced = new URLSearchParams(window.location.search).get('mobile') === '1';
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const coarseTouch = window.matchMedia?.('(pointer: coarse)').matches &&
      (navigator.maxTouchPoints > 1 || Math.min(window.screen.width, window.screen.height) < 820);
    this.isMobile = forced || uaMobile || coarseTouch;
    document.body.classList.toggle('is-mobile', this.isMobile);
    if (!this.isMobile) return;

    this.root = document.getElementById('mobileControls');
    this.base = document.getElementById('joystick');
    this.knob = document.getElementById('joystickKnob');
    this.interactBtn = document.getElementById('btnInteract');

    this.bindJoystick();
    this.bindButtons();
    this.bindOrientationFallback();
    this.updateViewportVars();
    this.updateOrientation();

    window.addEventListener('resize', () => this.handleViewportChange());
    window.addEventListener('orientationchange', () => {
      this.updateViewportVars();
      this.updateOrientation();
      this.scheduleResize();
    });
    window.visualViewport?.addEventListener('resize', () => this.handleViewportChange());
    screen.orientation?.addEventListener?.('change', () => this.handleViewportChange());
    document.addEventListener('fullscreenchange', () => this.scheduleResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
      else this.scheduleResize();
    });
    document.addEventListener('gesturestart', e => e.preventDefault());
  },

  bindOrientationFallback() {
    const saved = Number(localStorage.getItem('greyLamp.forceRotate'));
    this.rotateDirection = saved === -90 ? -90 : 90;
    document.getElementById('btnForceLandscapeLeft')?.addEventListener('click', async () => {
      await this.lockNativeLandscape();
      this.enableForceLandscape(90);
    });
    document.getElementById('btnForceLandscapeRight')?.addEventListener('click', async () => {
      await this.lockNativeLandscape();
      this.enableForceLandscape(-90);
    });
    document.getElementById('btnRetryOrientation')?.addEventListener('click', async () => {
      await this.lockNativeLandscape();
      this.handleViewportChange();
      this.scheduleResize();
    });
  },

  updateViewportVars() {
    const w = window.visualViewport?.width || window.innerWidth;
    const h = window.visualViewport?.height || window.innerHeight;
    document.documentElement.style.setProperty('--app-w', `${Math.round(w)}px`);
    document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
  },

  updateOrientation() {
    const portrait = this.isMobile && window.innerHeight >= window.innerWidth;
    document.body.classList.toggle('orientation-portrait', portrait);
    document.body.classList.toggle('orientation-landscape', !portrait);
    if (!portrait && this.forcedLandscape) this.disableForceLandscape(false);
  },

  handleViewportChange() {
    this.updateViewportVars();
    this.updateOrientation();
    this.scheduleResize();
  },

  scheduleResize() {
    if (typeof resizeCanvas !== 'function') return;
    resizeCanvas();
    this.resizeTimers.forEach(clearTimeout);
    this.resizeTimers = [90, 220, 480].map(ms => setTimeout(resizeCanvas, ms));
  },

  enableForceLandscape(direction = this.rotateDirection) {
    this.rotateDirection = direction === -90 ? -90 : 90;
    try { localStorage.setItem('greyLamp.forceRotate', String(this.rotateDirection)); } catch (_) {}
    this.forcedLandscape = true;
    this.updateViewportVars();
    document.documentElement.style.setProperty('--force-rotate', `${this.rotateDirection}deg`);
    document.body.classList.add('force-landscape');
    this.scheduleResize();
  },

  disableForceLandscape(resize = true) {
    this.forcedLandscape = false;
    document.body.classList.remove('force-landscape');
    if (resize) this.scheduleResize();
  },

  async lockNativeLandscape() {
    try {
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) {
        await el.requestFullscreen();
      }
    } catch (_) { /* iOS Safari 或 WebView 可能不支持全屏 */ }
    try {
      if (screen.orientation?.lock) await screen.orientation.lock('landscape');
    } catch (_) { /* 系统方向锁/非全屏状态会拒绝，使用 CSS 兜底 */ }
  },

  bindJoystick() {
    const start = e => {
      if (this.pointerId !== null) return;
      e.preventDefault();
      this.pointerId = e.pointerId;
      const rect = this.base.getBoundingClientRect();
      this.centerX = rect.left + rect.width / 2;
      this.centerY = rect.top + rect.height / 2;
      try { this.base.setPointerCapture?.(e.pointerId); } catch (_) {}
      this.updateStick(e.clientX, e.clientY);
    };
    const move = e => {
      if (e.pointerId !== this.pointerId) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY);
    };
    const end = e => {
      if (e.pointerId !== this.pointerId) return;
      this.resetMove();
    };

    this.base.addEventListener('pointerdown', start, { passive: false });
    this.base.addEventListener('pointermove', move, { passive: false });
    this.base.addEventListener('pointerup', end);
    this.base.addEventListener('pointercancel', end);
    this.base.addEventListener('lostpointercapture', () => this.resetMove());
  },

  updateStick(clientX, clientY) {
    const radius = 46;
    let dx = clientX - this.centerX;
    let dy = clientY - this.centerY;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = dx / len * radius;
      dy = dy / len * radius;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const dead = 0.16;
    let nx = dx / radius;
    let ny = dy / radius;
    const mag = Math.hypot(nx, ny);
    if (mag < dead) { nx = 0; ny = 0; }
    else if (mag > 1) { nx /= mag; ny /= mag; }
    Input.moveX = nx;
    Input.moveY = ny;
  },

  resetMove() {
    this.pointerId = null;
    Input.moveX = 0;
    Input.moveY = 0;
    if (this.knob) this.knob.style.transform = 'translate(0,0)';
  },

  bindHoldButton(btn, onDown, onUp) {
    if (!btn) return;
    const down = e => {
      e.preventDefault();
      try { btn.setPointerCapture?.(e.pointerId); } catch (_) {}
      btn.classList.add('pressed');
      onDown?.();
    };
    const up = e => {
      e.preventDefault();
      btn.classList.remove('pressed');
      onUp?.();
    };
    btn.addEventListener('pointerdown', down, { passive: false });
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', () => {
      btn.classList.remove('pressed');
      onUp?.();
    });
    btn.addEventListener('contextmenu', e => e.preventDefault());
  },

  bindTapButton(id, fn) {
    const btn = document.getElementById(id);
    this.bindHoldButton(btn, fn, null);
  },

  bindButtons() {
    this.bindHoldButton(this.interactBtn,
      () => {
        Input.eHeld = true;
        pressPlayerInteract();
      },
      () => { Input.eHeld = false; }
    );
    this.bindTapButton('btnBoard', () => pressBoardAction());
    this.bindTapButton('btnDrop', () => pressDrop());
    this.bindTapButton('btnCancel', () => pressEscape());
    this.bindTapButton('btnRotate', () => {
      this.enableForceLandscape(this.rotateDirection === 90 ? -90 : 90);
    });
  },

  async enterImmersive() {
    if (!this.isMobile) return;
    this.setActive(true);
    window.scrollTo(0, 0);
    this.updateViewportVars();
    await this.lockNativeLandscape();
    this.handleViewportChange();

    // 原生锁横屏被系统方向锁/iOS WebView 拒绝时，直接旋转游戏容器，
    // 避免用户停留在竖屏提示或看到未重排的小画面。
    setTimeout(() => {
      if (window.innerHeight >= window.innerWidth && !this.forcedLandscape) {
        this.enableForceLandscape(this.rotateDirection);
      }
      this.scheduleResize();
    }, 420);
  },

  setActive(active) {
    this.active = !!active && this.isMobile;
    if (!this.root) return;
    this.root.classList.toggle('hidden', !this.active);
    if (!this.active) this.reset();
  },

  reset() {
    this.resetMove();
    Input.eHeld = false;
    this.root?.querySelectorAll('.touch-btn.pressed').forEach(b => b.classList.remove('pressed'));
  }
};

window.MobileControls = MobileControls;
document.addEventListener('DOMContentLoaded', () => MobileControls.init());
