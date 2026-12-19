(function (GL) {
  'use strict';

  var U = {
    qs: function (selector, root) {
      return (root || document).querySelector(selector);
    },
    qsa: function (selector, root) {
      return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    },
    clamp: function (value, min, max) {
      return Math.min(max, Math.max(min, value));
    },
    deepClone: function (value) {
      return JSON.parse(JSON.stringify(value));
    },
    pad2: function (value) {
      return String(value).padStart(2, '0');
    },
    escapeHtml: function (value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    },
    raf: function (fn) {
      return window.requestAnimationFrame ? window.requestAnimationFrame(fn) : window.setTimeout(fn, 16);
    },
    nextFrame: function (fn) {
      U.raf(function () { U.raf(fn); });
    },
    isFinePointer: function () {
      return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
    },
    prefersReducedMotion: function () {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    },
    // Small event helper used by pages that need one-off transitions.
    once: function (target, type, handler, options) {
      var wrapped = function (event) {
        target.removeEventListener(type, wrapped, options);
        handler.call(this, event);
      };
      target.addEventListener(type, wrapped, options);
    }
  };

  GL.util = U;
})(window.GreyLamp = window.GreyLamp || {});
