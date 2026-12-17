'use strict';

const MobileControls = {
  active: false,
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
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 180));
    window.visualViewport?.addEventListener('resize', () => resizeCanvas());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
    });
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
  },

  enterImmersive() {
    if (!this.isMobile) return;
    this.setActive(true);
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    }
    if (screen.orientation?.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
    window.scrollTo(0, 0);
    setTimeout(() => resizeCanvas(), 250);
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
