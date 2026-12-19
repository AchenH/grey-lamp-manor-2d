(function (GL) {
  'use strict';

  var ASSETS = {
    bgm: 'assets/launcher/audio/bgm_main_menu.m4a',
    hover: 'assets/launcher/audio/sfx_hover.wav',
    confirm: 'assets/launcher/audio/sfx_confirm.wav',
    back: 'assets/launcher/audio/sfx_back.wav'
  };
  var bgm = null;
  var initialized = false;
  var unlocked = false;
  var suspended = false;
  var lastHoverAt = 0;
  var lastErrorAt = 0;
  var lastPlayError = '';

  function state() {
    return GL.Settings.get();
  }

  function emit() {
    document.dispatchEvent(new CustomEvent('grey-lamp:audio', {
      detail: {
        muted: !!(state() && state().audio.muted),
        unlocked: unlocked,
        playing: !!(bgm && !bgm.paused && !bgm.ended)
      }
    }));
  }

  function handleAudioError(event) {
    // Art package files are local; keep a quiet throttle so a missing codec cannot flood the console.
    var now = Date.now();
    if (now - lastErrorAt > 3000) {
      lastErrorAt = now;
      if (window.console && console.warn) console.warn('[GreyLamp audio]', event && event.target && event.target.src);
    }
    emit();
  }

  function applyVolumes() {
    var current = state();
    if (!current) return;
    if (bgm) {
      bgm.muted = !!current.audio.muted;
      bgm.volume = GL.util.clamp(current.audio.master * current.audio.music, 0, 1);
    }
    emit();
  }

  function startBgm() {
    if (!initialized || suspended || !bgm || !bgm.paused) return;
    var promise = bgm.play();
    if (promise && promise.then) {
      promise.then(function () {
        lastPlayError = '';
        emit();
      }).catch(function (error) {
        // Autoplay policy: the next user gesture will retry through unlock().
        lastPlayError = error && error.name ? error.name + ': ' + error.message : 'play() rejected';
        emit();
      });
    }
    emit();
  }

  function unlock() {
    if (!initialized) return;
    unlocked = true;
    startBgm();
    emit();
  }

  function suspend() {
    suspended = true;
    if (bgm && !bgm.paused) bgm.pause();
    emit();
  }

  function resume() {
    suspended = false;
    unlocked = true;
    startBgm();
    emit();
  }

  function playSfx(kind) {
    var current = state();
    if (!current || current.audio.muted) return;
    if (kind === 'hover') {
      var now = Date.now();
      if (now - lastHoverAt < 55) return;
      lastHoverAt = now;
    }
    var src = ASSETS[kind] || ASSETS.confirm;
    var volume = kind === 'hover' || kind === 'confirm' || kind === 'back'
      ? current.audio.ui
      : current.audio.sfx;
    var audio = new window.Audio(src);
    audio.volume = GL.util.clamp(current.audio.master * volume, 0, 1);
    if (audio.volume <= 0) return;
    var promise = audio.play();
    if (promise && promise.catch) {
      promise.catch(function () {});
    }
  }

  function toggleMute() {
    var current = state();
    var next = !current.audio.muted;
    GL.Settings.setValue('audio.muted', next);
    if (!next) unlock();
    return next;
  }

  GL.Audio = {
    init: function () {
      if (initialized) return;
      initialized = true;
      bgm = new window.Audio(ASSETS.bgm);
      bgm.loop = true;
      bgm.preload = 'auto';
      bgm.addEventListener('error', handleAudioError);
      bgm.addEventListener('play', emit);
      bgm.addEventListener('pause', emit);
      bgm.addEventListener('ended', emit);
      GL.Settings.listen(applyVolumes);
      applyVolumes();
    },
    unlock: unlock,
    suspend: suspend,
    resume: resume,
    playSfx: playSfx,
    toggleMute: toggleMute,
    isMuted: function () {
      var current = state();
      return !!(current && current.audio.muted);
    },
    getState: function () {
      var current = state();
      return {
        muted: !!(current && current.audio.muted),
        unlocked: unlocked,
        suspended: suspended,
        playing: !!(bgm && !bgm.paused && !bgm.ended),
        paused: !!(bgm && bgm.paused),
        readyState: bgm ? bgm.readyState : -1,
        networkState: bgm ? bgm.networkState : -1,
        currentTime: bgm ? Math.round(bgm.currentTime * 100) / 100 : 0,
        lastPlayError: lastPlayError
      };
    },
    pause: function () {
      if (bgm) bgm.pause();
    }
  };
})(window.GreyLamp = window.GreyLamp || {});
