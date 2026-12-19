(function (GL) {
  'use strict';

  // Chapter 01 BGM + Wushen roar runtime.
  // Keeps chapter audio independent from the launcher BGM (which is suspended
  // on chapter enter) while still respecting the global audio settings.
  var initialized = false;
  var active = false;
  var mood = 'idle';                 // idle | calm | chase | silence
  var transitionSec = 1;
  var duckTarget = 1;
  var duckLevel = 1;
  var roarDuckLevel = 1;
  var tracks = null;                 // calm / chase
  var roar = null;
  var roarJitter = 1;
  var roarCount = 0;
  var lastRoarReason = '';
  var lastError = '';
  var ticker = 0;
  var lastTick = 0;
  var unlockArmed = false;
  var config = null;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function num(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  function readConfig() {
    var slots = (GL.chapterOne && GL.chapterOne.audioSlots) || {};
    var paths = slots.tracks || {};
    var mix = slots.mix || {};
    return {
      paths: {
        calm: paths.calm || 'assets/chapter01/audio/bgm/bgm_calm_deduction.m4a',
        chase: paths.chase || 'assets/chapter01/audio/bgm/bgm_chase_pressure.m4a',
        roar: paths.roar || 'assets/chapter01/audio/sfx/wushen_roar.wav'
      },
      calmVolume: num(mix.calmVolume, 0.55),
      chaseVolume: num(mix.chaseVolume, 0.80),
      duckVolume: num(mix.duckVolume, 0.5),
      roarVolume: num(mix.roarVolume, 0.9),
      roarPitchJitter: num(mix.roarPitchJitter, 0.04),
      roarVolumeJitter: num(mix.roarVolumeJitter, 0.04),
      roarDuckVolume: num(mix.roarDuckVolume, 0.65),
      fadeIn: num(mix.fadeIn, 1.5),
      fadeCalmToChase: num(mix.fadeCalmToChase, 1.5),
      fadeToSilence: num(mix.fadeToSilence, 1.0),
      fadeToCalm: num(mix.fadeToCalm, 2.5),
      fadeDuck: num(mix.fadeDuck, 0.35)
    };
  }

  function audioSettings() {
    var current = GL.Settings && GL.Settings.get ? GL.Settings.get() : null;
    var audio = (current && current.audio) || {};
    return {
      master: clamp(num(audio.master, 0.85), 0, 1),
      music: clamp(num(audio.music, 0.72), 0, 1),
      sfx: clamp(num(audio.sfx, 0.9), 0, 1),
      muted: !!audio.muted
    };
  }

  function makeAudio(src, loop) {
    var el = new window.Audio();
    el.preload = 'auto';
    el.loop = !!loop;
    el.volume = 0;
    el.addEventListener('error', function () {
      lastError = 'failed to load ' + src;
    });
    el.src = src;
    return el;
  }

  function ensureInit() {
    if (initialized) return;
    initialized = true;
    config = readConfig();
    tracks = {
      calm: {
        audio: makeAudio(config.paths.calm, true),
        level: 0,
        target: 0,
        base: config.calmVolume,
        pending: false,
        blocked: false
      },
      chase: {
        audio: makeAudio(config.paths.chase, true),
        level: 0,
        target: 0,
        base: config.chaseVolume,
        pending: false,
        blocked: false
      }
    };
    roar = makeAudio(config.paths.roar, false);
    roar.addEventListener('ended', function () {
      // The periodic mixer will bring BGM out of its short roar duck.
    });
  }

  function removeUnlockListeners() {
    if (!unlockArmed) return;
    document.removeEventListener('pointerdown', unlockNow, true);
    document.removeEventListener('keydown', unlockNow, true);
    unlockArmed = false;
  }

  function armUnlock() {
    if (unlockArmed || !active) return;
    unlockArmed = true;
    document.addEventListener('pointerdown', unlockNow, true);
    document.addEventListener('keydown', unlockNow, true);
  }

  function unlockNow() {
    removeUnlockListeners();
    if (!active) return;
    ['calm', 'chase'].forEach(function (key) {
      var track = tracks[key];
      track.blocked = false;
      if (track.target > 0) ensurePlaying(track);
    });
  }

  function ensurePlaying(track) {
    if (!active || !track || track.pending) return;
    var el = track.audio;
    if (!el.paused) return;
    track.pending = true;
    var promise;
    try {
      promise = el.play();
    } catch (error) {
      track.pending = false;
      track.blocked = true;
      lastError = error && error.name ? error.name + ': ' + error.message : 'play() failed';
      armUnlock();
      return;
    }
    if (promise && promise.then) {
      promise.then(function () {
        track.pending = false;
        track.blocked = false;
      }).catch(function (error) {
        track.pending = false;
        track.blocked = true;
        lastError = error && error.name ? error.name + ': ' + error.message : 'play() rejected';
        armUnlock();
      });
    } else {
      track.pending = false;
    }
  }

  function setMood(nextMood) {
    if (!initialized || !tracks || !active) return;
    if (nextMood !== 'calm' && nextMood !== 'chase' && nextMood !== 'silence') return;
    if (mood === nextMood) return;
    var previous = mood;
    mood = nextMood;
    if (previous === 'idle' && nextMood === 'calm') {
      transitionSec = config.fadeIn;
    } else if (nextMood === 'chase') {
      transitionSec = config.fadeCalmToChase;
    } else if (nextMood === 'silence') {
      transitionSec = config.fadeToSilence;
    } else if (nextMood === 'calm') {
      transitionSec = config.fadeToCalm;
    } else {
      transitionSec = 1;
    }
    transitionSec = Math.max(0.05, transitionSec);
    tracks.calm.target = nextMood === 'calm' ? 1 : 0;
    tracks.chase.target = nextMood === 'chase' ? 1 : 0;
    if (nextMood === 'calm') ensurePlaying(tracks.calm);
    if (nextMood === 'chase') ensurePlaying(tracks.chase);
  }

  function setDucked(ducked) {
    if (!initialized) return;
    duckTarget = ducked ? config.duckVolume : 1;
  }

  function applyVolumes() {
    if (!initialized) return;
    var settings = audioSettings();
    var musicBus = clamp(settings.master * settings.music, 0, 1);
    ['calm', 'chase'].forEach(function (key) {
      var track = tracks[key];
      if (!track) return;
      var el = track.audio;
      el.muted = !!settings.muted;
      el.volume = clamp(musicBus * track.base * track.level * duckLevel * roarDuckLevel, 0, 1);
    });
    if (roar) {
      roar.muted = !!settings.muted;
      if (!roar.paused && !roar.ended) {
        roar.volume = clamp(settings.master * settings.sfx * config.roarVolume * roarJitter, 0, 1);
      }
    }
  }

  function tick() {
    if (!active || !initialized) return;
    var now = Date.now();
    var dt = Math.min(0.25, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    var step = dt / Math.max(0.05, transitionSec);
    ['calm', 'chase'].forEach(function (key) {
      var track = tracks[key];
      if (track.target > track.level) track.level = Math.min(track.target, track.level + step);
      else if (track.target < track.level) track.level = Math.max(track.target, track.level - step);
      if (track.target > 0 && track.audio.paused && !track.pending && !track.blocked) ensurePlaying(track);
      if (track.target <= 0 && track.level <= 0.001 && !track.audio.paused) track.audio.pause();
    });
    var duckStep = dt / Math.max(0.05, config.fadeDuck);
    if (duckLevel < duckTarget) duckLevel = Math.min(duckTarget, duckLevel + duckStep);
    else if (duckLevel > duckTarget) duckLevel = Math.max(duckTarget, duckLevel - duckStep);
    var roarPlaying = roar && !roar.paused && !roar.ended;
    var roarDuckTarget = roarPlaying ? config.roarDuckVolume : 1;
    if (roarDuckLevel < roarDuckTarget) roarDuckLevel = Math.min(roarDuckTarget, roarDuckLevel + duckStep);
    else if (roarDuckLevel > roarDuckTarget) roarDuckLevel = Math.max(roarDuckTarget, roarDuckLevel - duckStep);
    applyVolumes();
  }

  function startTicker() {
    if (ticker) window.clearInterval(ticker);
    lastTick = Date.now();
    ticker = window.setInterval(tick, 50);
  }

  function stopTicker() {
    if (ticker) window.clearInterval(ticker);
    ticker = 0;
  }

  function resetElements() {
    ['calm', 'chase'].forEach(function (key) {
      var track = tracks[key];
      var el = track.audio;
      try {
        el.pause();
        el.currentTime = 0;
      } catch (error) { /* not ready yet */ }
      el.loop = true;
      el.volume = 0;
      el.muted = false;
      track.level = 0;
      track.target = 0;
      track.pending = false;
      track.blocked = false;
    });
    try {
      roar.pause();
      roar.currentTime = 0;
      roar.volume = 0;
      roar.muted = false;
      roar.playbackRate = 1;
    } catch (error) { /* not ready yet */ }
    roarJitter = 1;
    roarDuckLevel = 1;
  }

  function enter() {
    ensureInit();
    active = true;
    mood = 'idle';
    transitionSec = config.fadeIn;
    duckTarget = 1;
    duckLevel = 1;
    roarDuckLevel = 1;
    roarCount = 0;
    lastRoarReason = '';
    lastError = '';
    removeUnlockListeners();
    resetElements();
    startTicker();
    setMood('calm');
    applyVolumes();
  }

  function leave() {
    active = false;
    mood = 'idle';
    stopTicker();
    removeUnlockListeners();
    if (initialized) {
      resetElements();
      duckTarget = 1;
      duckLevel = 1;
      roarDuckLevel = 1;
    }
  }

  function playRoar(reason) {
    if (!initialized || !active || !roar) return false;
    var settings = audioSettings();
    if (settings.muted) return false;
    var pitch = 1 + (Math.random() * 2 - 1) * config.roarPitchJitter;
    roarJitter = 1 + (Math.random() * 2 - 1) * config.roarVolumeJitter;
    try {
      roar.pause();
      roar.currentTime = 0;
      roar.playbackRate = pitch;
      if ('preservesPitch' in roar) roar.preservesPitch = false;
      roar.volume = clamp(settings.master * settings.sfx * config.roarVolume * roarJitter, 0, 1);
      roar.muted = false;
    } catch (error) { /* not ready yet */ }
    var promise;
    try {
      promise = roar.play();
    } catch (error) {
      lastError = error && error.name ? error.name + ': ' + error.message : 'roar play() failed';
      armUnlock();
      return false;
    }
    if (promise && promise.catch) {
      promise.catch(function (error) {
        lastError = error && error.name ? error.name + ': ' + error.message : 'roar play() rejected';
        armUnlock();
      });
    }
    roarCount += 1;
    lastRoarReason = reason || '';
    return true;
  }

  function round(value, digits) {
    var scale = Math.pow(10, digits || 0);
    return Math.round(value * scale) / scale;
  }

  function trackState(track) {
    var el = track.audio;
    return {
      playing: !el.paused && !el.ended,
      paused: el.paused,
      ended: el.ended,
      readyState: el.readyState,
      networkState: el.networkState,
      currentTime: round(el.currentTime, 2),
      duration: isFinite(el.duration) ? round(el.duration, 2) : 0,
      level: round(track.level, 3),
      target: track.target,
      volume: round(el.volume, 3),
      blocked: track.blocked,
      pending: track.pending
    };
  }

  function getState() {
    if (!initialized) {
      return {
        active: false,
        initialized: false,
        mood: mood,
        roarCount: 0,
        lastRoarReason: '',
        lastError: '',
        tracks: null
      };
    }
    var settings = audioSettings();
    return {
      active: active,
      initialized: true,
      mood: mood,
      transitionSec: round(transitionSec, 2),
      ducked: duckTarget < 0.999,
      duckLevel: round(duckLevel, 3),
      roarDuckLevel: round(roarDuckLevel, 3),
      muted: settings.muted,
      master: settings.master,
      music: settings.music,
      sfx: settings.sfx,
      tracks: {
        calm: trackState(tracks.calm),
        chase: trackState(tracks.chase)
      },
      roar: {
        playing: !roar.paused && !roar.ended,
        currentTime: round(roar.currentTime, 2),
        duration: isFinite(roar.duration) ? round(roar.duration, 2) : 0,
        readyState: roar.readyState,
        playbackRate: round(roar.playbackRate, 3),
        volume: round(roar.volume, 3),
        count: roarCount,
        lastReason: lastRoarReason
      },
      lastError: lastError
    };
  }

  GL.ChapterAudio = {
    enter: enter,
    leave: leave,
    setMood: setMood,
    setDucked: setDucked,
    playRoar: playRoar,
    getState: getState
  };
})(window.GreyLamp = window.GreyLamp || {});
