(function (GL) {
  'use strict';

  var STORAGE_KEY = 'grey-lamp:settings:v1';
  var clone = GL.util.deepClone;
  var clamp = GL.util.clamp;
  var listeners = [];
  var state = null;
  var saveTimer = 0;
  var storageAvailable = true;

  var QUALITY = ['high', 'medium', 'low'];
  var INTENSITY = ['low', 'normal', 'strong'];

  var KEY_LABELS = {
    Space: '空格',
    Escape: 'Esc',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    ShiftLeft: '左 Shift',
    ShiftRight: '右 Shift',
    ControlLeft: '左 Ctrl',
    ControlRight: '右 Ctrl',
    AltLeft: '左 Alt',
    AltRight: '右 Alt',
    MetaLeft: '左 Win',
    MetaRight: '右 Win',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Tab: 'Tab',
    CapsLock: 'CapsLock',
    Enter: 'Enter',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PgUp',
    PageDown: 'PgDn'
  };

  function createDefaults() {
    var defaults = {
      version: 1,
      video: {
        quality: 'high',
        uiScale: 1,
        reducedMotion: false
      },
      audio: {
        master: 0.85,
        music: 0.72,
        sfx: 0.9,
        ui: 0.85,
        muted: false
      },
      keys: clone(GL.content.defaultKeys),
      game: {
        screenShake: true,
        effectIntensity: 'normal'
      }
    };
    if (GL.util.prefersReducedMotion()) {
      defaults.video.reducedMotion = true;
    }
    return defaults;
  }

  function num(value, fallback, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    return clamp(Math.round(n * 1000) / 1000, min, max);
  }

  function normalize(raw) {
    var base = createDefaults();
    if (!raw || typeof raw !== 'object') return base;

    var video = raw.video && typeof raw.video === 'object' ? raw.video : {};
    base.video.quality = QUALITY.indexOf(video.quality) >= 0 ? video.quality : base.video.quality;
    base.video.uiScale = num(video.uiScale, base.video.uiScale, 0.85, 1.2);
    if (typeof video.reducedMotion === 'boolean') base.video.reducedMotion = video.reducedMotion;

    var audio = raw.audio && typeof raw.audio === 'object' ? raw.audio : {};
    ['master', 'music', 'sfx', 'ui'].forEach(function (field) {
      base.audio[field] = num(audio[field], base.audio[field], 0, 1);
    });
    if (typeof audio.muted === 'boolean') base.audio.muted = audio.muted;

    var game = raw.game && typeof raw.game === 'object' ? raw.game : {};
    if (typeof game.screenShake === 'boolean') base.game.screenShake = game.screenShake;
    base.game.effectIntensity = INTENSITY.indexOf(game.effectIntensity) >= 0
      ? game.effectIntensity
      : base.game.effectIntensity;

    if (raw.keys && typeof raw.keys === 'object') {
      Object.keys(base.keys).forEach(function (action) {
        var candidate = raw.keys[action];
        if (!Array.isArray(candidate) || candidate.length < 1 || candidate.length > 2) return;
        var seen = {};
        var clean = [];
        candidate.forEach(function (code) {
          if (typeof code === 'string' && code.length > 0 && !seen[code]) {
            seen[code] = true;
            clean.push(code);
          }
        });
        if (clean.length) base.keys[action] = clean;
      });
    }

    return base;
  }

  function readSaved() {
    try {
      var text = window.localStorage.getItem(STORAGE_KEY);
      if (!text) return null;
      return JSON.parse(text);
    } catch (error) {
      storageAvailable = false;
      return null;
    }
  }

  function persist() {
    if (!state) return false;
    clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageAvailable = true;
      return true;
    } catch (error) {
      storageAvailable = false;
      return false;
    }
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persist, 140);
  }

  function notify(reason) {
    listeners.slice().forEach(function (listener) {
      try {
        listener(state, reason);
      } catch (error) {
        if (window.console && console.error) console.error('[GreyLamp settings listener]', error);
      }
    });
  }

  function apply(reason) {
    var root = document.documentElement;
    if (!state) return;
    root.style.setProperty('--ui-scale', String(state.video.uiScale));
    root.dataset.quality = state.video.quality;
    root.dataset.reducedMotion = state.video.reducedMotion ? 'true' : 'false';
    root.dataset.effectIntensity = state.game.effectIntensity;
    document.dispatchEvent(new CustomEvent('grey-lamp:settings-applied', {
      detail: { reason: reason || 'apply' }
    }));
    notify(reason || 'apply');
  }

  function setByPath(target, path, value) {
    var parts = String(path).split('.');
    var cursor = target;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cursor[parts[i]] || typeof cursor[parts[i]] !== 'object') return false;
      cursor = cursor[parts[i]];
    }
    if (!Object.prototype.hasOwnProperty.call(cursor, parts[parts.length - 1])) return false;
    cursor[parts[parts.length - 1]] = value;
    return true;
  }

  function getByPath(target, path) {
    var parts = String(path).split('.');
    var cursor = target;
    for (var i = 0; i < parts.length; i++) {
      if (cursor == null || typeof cursor !== 'object') return undefined;
      cursor = cursor[parts[i]];
    }
    return cursor;
  }

  function validateField(path, value) {
    if (path === 'video.quality') return QUALITY.indexOf(value) >= 0 ? value : null;
    if (path === 'video.uiScale') return isFinite(Number(value)) ? clamp(Number(value), 0.85, 1.2) : null;
    if (path === 'video.reducedMotion') return typeof value === 'boolean' ? value : null;
    if (path === 'game.screenShake') return typeof value === 'boolean' ? value : null;
    if (path === 'game.effectIntensity') return INTENSITY.indexOf(value) >= 0 ? value : null;
    if (/^audio\.(master|music|sfx|ui)$/.test(path)) return isFinite(Number(value)) ? clamp(Number(value), 0, 1) : null;
    if (path === 'audio.muted') return typeof value === 'boolean' ? value : null;
    return value;
  }

  function formatKey(code) {
    if (!code) return '—';
    if (Object.prototype.hasOwnProperty.call(KEY_LABELS, code)) return KEY_LABELS[code];
    if (code.indexOf('Key') === 0) return code.slice(3);
    if (code.indexOf('Digit') === 0) return code.slice(5);
    if (code.indexOf('Numpad') === 0) return '小键盘' + code.slice(6);
    return code;
  }

  function formatBinding(action, separator) {
    var binding = state && state.keys[action] ? state.keys[action] : [];
    return binding.length ? binding.map(formatKey).join(separator || ' / ') : '—';
  }

  function isModifierCode(code) {
    return /^(Shift|Control|Alt|Meta|OS|Super)/.test(code);
  }

  function isReservedForCapture(code) {
    return code === 'Escape' || code === 'Tab' || code === 'F5' || code === 'F11';
  }

  function findConflictIn(keys, action, slot, code) {
    var actions = Object.keys(keys);
    for (var i = 0; i < actions.length; i++) {
      var currentAction = actions[i];
      var binding = keys[currentAction] || [];
      for (var s = 0; s < binding.length; s++) {
        if (currentAction === action && s === slot) continue;
        if (binding[s] === code) {
          return { action: currentAction, slot: s, sameAction: currentAction === action };
        }
      }
    }
    return null;
  }

  function findConflict(action, slot, code) {
    return findConflictIn(state.keys, action, slot, code);
  }

  function swapKeysIn(keys, action, slot, otherAction, otherSlot) {
    if (!keys[action] || !keys[otherAction]) return false;
    var otherOld = keys[otherAction][otherSlot];
    if (!otherOld) return false;
    var targetOld = keys[action][slot];
    keys[action][slot] = otherOld;
    keys[otherAction][otherSlot] = targetOld;
    return true;
  }

  function saveNow() {
    var ok = persist();
    return ok;
  }

  var Settings = {
    STORAGE_KEY: STORAGE_KEY,
    createDefaults: createDefaults,
    normalize: normalize,
    formatKey: formatKey,
    formatBinding: formatBinding,
    isModifierCode: isModifierCode,
    isReservedForCapture: isReservedForCapture,
    findConflict: findConflict,
    findConflictIn: findConflictIn,
    swapKeysIn: swapKeysIn,

    init: function () {
      state = normalize(readSaved());
      apply('init');
      return state;
    },

    get: function () {
      return state;
    },

    getClone: function () {
      return clone(state);
    },

    getValue: function (path) {
      return getByPath(state, path);
    },

    setValue: function (path, value, options) {
      options = options || {};
      var valid = validateField(path, value);
      if (valid === null) return false;
      if (!setByPath(state, path, valid)) return false;
      apply('update');
      if (options.save !== false) {
        if (options.immediate) persist(); else saveSoon();
      }
      return true;
    },

    setKey: function (action, slot, code) {
      if (!state.keys[action]) return false;
      if (!Array.isArray(state.keys[action])) state.keys[action] = [];
      while (state.keys[action].length <= slot) state.keys[action].push('');
      state.keys[action][slot] = code;
      apply('key');
      persist();
      return true;
    },

    swapKeys: function (action, slot, otherAction, otherSlot) {
      if (!swapKeysIn(state.keys, action, slot, otherAction, otherSlot)) return false;
      apply('key');
      persist();
      return true;
    },

    resetKeys: function () {
      state.keys = clone(GL.content.defaultKeys);
      apply('key');
      persist();
    },

    resetAll: function () {
      state = createDefaults();
      apply('reset');
      persist();
    },

    save: saveNow,

    listen: function (listener) {
      if (typeof listener !== 'function') return function () {};
      listeners.push(listener);
      return function () {
        var index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      };
    },

    isPersistent: function () {
      return storageAvailable;
    }
  };

  GL.Settings = Settings;
})(window.GreyLamp = window.GreyLamp || {});
