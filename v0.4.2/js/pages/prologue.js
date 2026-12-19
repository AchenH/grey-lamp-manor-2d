(function (GL) {
  'use strict';

  var data = null;
  var section = null;
  var stage = null;
  var skipButton = null;
  var gate = null;
  var gateButton = null;
  var caption = null;
  var captionTitle = null;
  var captionLines = null;
  var counter = null;
  var titleCard = null;
  var brandTitle = null;
  var live = null;

  var layers = [];
  var scenes = [];
  var narration = null;
  var bgmA = null;
  var bgmB = null;

  var active = false;
  var started = false;
  var finished = false;
  var fallbackClock = false;
  var narrationError = false;
  var startedAt = 0;
  var rafId = 0;
  var runToken = 0;
  var sceneIndex = -1;
  var activeLineIndex = -1;
  var bgmStarted = false;
  var bgmBStarted = false;
  var settingsListener = null;
  var skipBound = false;

  var BGM_CROSSFADE_AT = 88;
  var BGM_CROSSFADE_END = 94;
  var BGM_BASE_GAIN = 0.42;
  var NARRATION_GAIN = 0.96;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function currentScene(t) {
    var index = 0;
    for (var i = 0; i < scenes.length; i += 1) {
      if (t >= scenes[i].visualStart) index = i;
      else break;
    }
    return index;
  }

  function filmTime() {
    if (!started) return 0;
    return Math.max(0, (performance.now() - startedAt) / 1000);
  }

  function createAudio(src) {
    var audio = new window.Audio();
    audio.preload = 'auto';
    audio.src = src;
    return audio;
  }

  function buildLayers() {
    if (!stage) return;
    stage.innerHTML = '';
    layers = [];
    scenes.forEach(function (scene) {
      var layer = document.createElement('div');
      layer.className = 'prologue-shot';
      layer.setAttribute('data-scene', scene.id);
      layer.setAttribute('data-motion', scene.motion);
      layer.style.setProperty('--shot-dur', Math.max(1, scene.visualEnd - scene.visualStart).toFixed(3) + 's');
      var image = new Image();
      image.src = scene.image;
      image.alt = '';
      image.draggable = false;
      image.decoding = 'async';
      layer.appendChild(image);
      stage.appendChild(layer);
      layers.push(layer);
    });
  }

  function onNarrationError() {
    narrationError = true;
  }

  function playMedia(audio) {
    if (!audio) return false;
    try {
      var promise = audio.play();
      if (promise && promise.catch) promise.catch(function () {});
      return true;
    } catch (error) {
      return false;
    }
  }

  function applyNarrationVolume() {
    if (!narration) return;
    var settings = GL.Settings.get();
    if (!settings) return;
    var muted = !!settings.audio.muted;
    narration.muted = muted;
    narration.volume = muted ? 0 : clamp(settings.audio.master * NARRATION_GAIN, 0, 1);
  }

  function updateBgmVolumes(t) {
    var settings = GL.Settings.get();
    if (!settings) return;
    var muted = !!settings.audio.muted;
    var base = clamp(settings.audio.master, 0, 1) * clamp(settings.audio.music, 0, 1) * BGM_BASE_GAIN;
    var fadeIn = clamp(t / 1.6, 0, 1);
    var fadeOut = clamp((data.filmEndSec - t) / 1.4, 0, 1);
    var masterFade = fadeIn * fadeOut;
    var envA = t < BGM_CROSSFADE_AT ? 1 : (t < BGM_CROSSFADE_END ? 1 - (t - BGM_CROSSFADE_AT) / (BGM_CROSSFADE_END - BGM_CROSSFADE_AT) : 0);
    var envB = t < BGM_CROSSFADE_AT ? 0 : (t < BGM_CROSSFADE_END ? (t - BGM_CROSSFADE_AT) / (BGM_CROSSFADE_END - BGM_CROSSFADE_AT) : 1);
    if (bgmA) {
      bgmA.muted = muted;
      bgmA.volume = muted ? 0 : clamp(base * masterFade * envA, 0, 1);
    }
    if (bgmB) {
      bgmB.muted = muted;
      bgmB.volume = muted ? 0 : clamp(base * masterFade * envB, 0, 1);
    }
  }

  function startBgm() {
    if (!bgmA || bgmStarted) return;
    bgmStarted = true;
    bgmBStarted = false;
    try {
      bgmA.pause();
      bgmB.pause();
      bgmA.currentTime = 0;
      bgmB.currentTime = 0;
    } catch (error) {}
    updateBgmVolumes(0);
    playMedia(bgmA);
  }

  function updateBgmTransport(t) {
    if (!bgmA) return;
    if (t >= BGM_CROSSFADE_AT && !bgmBStarted) {
      bgmBStarted = true;
      try { bgmB.currentTime = 0; } catch (error) {}
      playMedia(bgmB);
    }
    if (t >= BGM_CROSSFADE_END && bgmA && !bgmA.paused) {
      try { bgmA.pause(); } catch (error) {}
    }
  }

  function pauseAllAudio() {
    [narration, bgmA, bgmB].forEach(function (audio) {
      if (!audio) return;
      try {
        audio.pause();
      } catch (error) {}
    });
  }

  function resetAudio() {
    bgmStarted = false;
    bgmBStarted = false;
    [narration, bgmA, bgmB].forEach(function (audio) {
      if (!audio) return;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch (error) {}
    });
    narrationError = false;
  }

  function renderScene(t) {
    var index = currentScene(t);
    if (index === sceneIndex) return;
    sceneIndex = index;
    var scene = scenes[index];
    layers.forEach(function (layer, i) {
      layer.classList.toggle('is-active', i === index);
    });
    section.classList.toggle('is-reset', scene.id === 'S09');
    if (captionTitle) captionTitle.textContent = scene.id + ' · ' + scene.title;
    if (counter) {
      counter.textContent = GL.util.pad2(index + 1) + ' / ' + GL.util.pad2(scenes.length);
    }
    if (captionLines) {
      captionLines.innerHTML = '';
      scene.lines.forEach(function (line) {
        var span = document.createElement('span');
        span.className = 'prologue-line';
        span.textContent = line.text;
        captionLines.appendChild(span);
      });
      if (caption) {
        caption.classList.remove('is-swapping');
        void caption.offsetWidth;
        caption.classList.add('is-swapping');
      }
    }
    activeLineIndex = -1;
    updateActiveLine(t);
  }

  function updateActiveLine(t) {
    if (!captionLines || !scenes[sceneIndex]) return;
    var lines = scenes[sceneIndex].lines;
    var active = 0;
    for (var i = 0; i < lines.length; i += 1) {
      if (t >= lines[i].start) active = i;
    }
    if (active === activeLineIndex) return;
    activeLineIndex = active;
    var nodes = captionLines.children;
    for (var n = 0; n < nodes.length; n += 1) {
      nodes[n].classList.toggle('is-active', n === active);
      nodes[n].classList.toggle('is-past', n < active);
    }
    if (live && lines[active]) live.textContent = lines[active].text;
  }

  function applyTime(t) {
    if (!data) return;
    renderScene(t);
    updateActiveLine(t);
    var titleOn = t >= data.titleCardAt;
    section.classList.toggle('is-titlecard', titleOn);
    section.classList.toggle('is-ending', t >= data.filmEndSec - 1.0);
    updateBgmTransport(t);
    updateBgmVolumes(t);
    if (t >= data.filmEndSec) finish(false);
  }

  function frame() {
    if (!active || finished) return;
    var t = filmTime();
    applyTime(t);
    if (active && !finished) rafId = window.requestAnimationFrame(frame);
  }

  function beginPlayback() {
    if (!active || started || finished) return;
    started = true;
    fallbackClock = false;
    startedAt = performance.now();
    if (gate) gate.hidden = true;
    if (section) section.classList.add('is-ready');
    applyNarrationVolume();
    startBgm();
    applyTime(0);
    window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(frame);
    if (skipButton) {
      window.setTimeout(function () {
        if (active && !finished) skipButton.focus({ preventScroll: true });
      }, 30);
    }
  }

  function beginSilent() {
    if (!active || started || finished) return;
    started = true;
    fallbackClock = true;
    startedAt = performance.now();
    if (gate) gate.hidden = true;
    if (section) section.classList.add('is-ready');
    startBgm();
    applyTime(0);
    window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(frame);
    if (skipButton) {
      window.setTimeout(function () {
        if (active && !finished) skipButton.focus({ preventScroll: true });
      }, 30);
    }
  }

  function showGate() {
    if (!active || started || finished || !gate) return;
    gate.hidden = false;
    if (gateButton) gateButton.focus({ preventScroll: true });
  }

  function handleStartError(error, token) {
    if (!active || finished || token !== runToken) return;
    var name = error && error.name ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      showGate();
      return;
    }
    if (window.console && console.warn) console.warn('[GreyLamp prologue audio]', error && error.message ? error.message : error);
    narrationError = true;
    beginSilent();
  }

  function attemptStart() {
    if (!active || started || finished) return;
    if (!narration || narrationError) {
      beginSilent();
      return;
    }
    var token = runToken;
    if (gate) gate.hidden = true;
    var promise;
    try {
      promise = narration.play();
    } catch (error) {
      handleStartError(error, token);
      return;
    }
    if (promise && promise.then) {
      promise.then(function () {
        if (token === runToken) beginPlayback();
      }).catch(function (error) {
        handleStartError(error, token);
      });
    } else {
      beginPlayback();
    }
  }

  function resetPresentation() {
    if (!section) return;
    section.classList.remove('is-ready', 'is-titlecard', 'is-ending', 'is-reset');
    layers.forEach(function (layer) {
      layer.classList.remove('is-active');
    });
    if (caption) caption.classList.remove('is-swapping');
    if (captionLines) captionLines.innerHTML = '';
    if (captionTitle && scenes[0]) captionTitle.textContent = scenes[0].id + ' · ' + scenes[0].title;
    if (counter) counter.textContent = GL.util.pad2(1) + ' / ' + GL.util.pad2(scenes.length);
    if (live) live.textContent = '';
    if (gate) gate.hidden = true;
    sceneIndex = -1;
    activeLineIndex = -1;
    // Force a style flush so replaying starts the CSS camera animation again.
    void section.offsetWidth;
  }

  function skip() {
    if (!active || finished) return;
    finish(true);
  }

  function finish(skipped) {
    if (finished) return;
    finished = true;
    window.cancelAnimationFrame(rafId);
    rafId = 0;
    pauseAllAudio();
    if (GL.Progress) {
      GL.Progress.markPrologueSeen({ skipped: !!skipped });
    }
    GL.Router.navigate(GL.content.modes.story.route || 'chapters');
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.defaultPrevented || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Escape' || event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      skip();
    }
  }

  function bindSkip() {
    if (skipBound || !skipButton) return;
    skipBound = true;
    skipButton.addEventListener('click', function () {
      if (!active || finished) return;
      skip();
    });
    if (gateButton) {
      gateButton.addEventListener('click', function () {
        if (!active || finished) return;
        attemptStart();
      });
    }
    window.addEventListener('keydown', onKeyDown, true);
  }

  function init() {
    data = GL.content && GL.content.prologue;
    if (!data) {
      if (window.console && console.error) console.error('[GreyLamp prologue] prologue data is missing');
      return;
    }
    section = document.querySelector('.screen-prologue');
    stage = document.getElementById('prologueStage');
    skipButton = document.getElementById('prologueSkip');
    gate = document.getElementById('prologueGate');
    gateButton = document.getElementById('prologueGateBtn');
    caption = document.getElementById('prologueCaption');
    captionTitle = document.getElementById('prologueCaptionTitle');
    captionLines = document.getElementById('prologueCaptionLines');
    counter = document.getElementById('prologueCounter');
    titleCard = document.getElementById('prologueTitleCard');
    brandTitle = document.getElementById('prologueBrandTitle');
    live = document.getElementById('prologueLive');
    if (!section || !stage || !skipButton) return;

    scenes = data.scenes || [];
    if (brandTitle) brandTitle.textContent = data.title;
    if (titleCard) {
      var titleMain = titleCard.querySelector('h2');
      var titleSub = titleCard.querySelector('.prologue-title-card-sub');
      if (titleMain) titleMain.textContent = data.titleCard.main;
      if (titleSub) titleSub.textContent = data.titleCard.sub;
    }
    buildLayers();
    narration = createAudio(data.audio.narration);
    bgmA = createAudio(data.audio.bgm);
    bgmB = createAudio(data.audio.bgm);
    narration.addEventListener('error', onNarrationError);
    bindSkip();
    settingsListener = GL.Settings.listen(function () {
      applyNarrationVolume();
      updateBgmVolumes(started ? filmTime() : 0);
    });
  }

  function enter() {
    if (!data || !section) return;
    active = true;
    finished = false;
    started = false;
    fallbackClock = false;
    runToken += 1;
    resetPresentation();
    resetAudio();
    if (GL.Audio && GL.Audio.suspend) GL.Audio.suspend();
    attemptStart();
  }

  function leave() {
    active = false;
    runToken += 1;
    window.cancelAnimationFrame(rafId);
    rafId = 0;
    started = false;
    pauseAllAudio();
    if (gate) gate.hidden = true;
    if (section) section.classList.remove('is-ready', 'is-titlecard', 'is-ending', 'is-reset');
    if (GL.Audio && GL.Audio.resume) GL.Audio.resume();
  }

  function debugSeek(seconds) {
    if (!active || !data) return false;
    var t = clamp(Number(seconds) || 0, 0, data.filmEndSec);
    if (!started) beginSilent();
    startedAt = performance.now() - t * 1000;
    if (narration && !narrationError) {
      try {
        narration.currentTime = Math.min(t, data.audio.narrationSec);
      } catch (error) {}
    }
    if (bgmA) {
      try {
        bgmA.currentTime = Math.min(t, data.audio.bgmSec);
      } catch (error) {}
    }
    applyTime(t);
    return true;
  }

  function debugState() {
    var t = filmTime();
    return {
      active: active,
      started: started,
      finished: finished,
      time: Math.round(t * 1000) / 1000,
      scene: scenes[sceneIndex] ? scenes[sceneIndex].id : null,
      titlecard: !!(section && section.classList.contains('is-titlecard')),
      ending: !!(section && section.classList.contains('is-ending')),
      gate: !!(gate && !gate.hidden),
      fallbackClock: fallbackClock,
      narrationError: narrationError,
      narrationPaused: !!(narration && narration.paused),
      narrationCurrentTime: narration ? Math.round(narration.currentTime * 100) / 100 : null,
      narrationReadyState: narration ? narration.readyState : -1,
      bgmPaused: !!(bgmA && bgmA.paused),
      bgmBStarted: bgmBStarted
    };
  }

  GL.Router.define('prologue', {
    title: '前置总章 · 未完成之夜',
    parent: 'modes',
    init: init,
    enter: enter,
    leave: leave,
    debugSeek: debugSeek,
    debugState: debugState
  });
})(window.GreyLamp = window.GreyLamp || {});
