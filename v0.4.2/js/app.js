(function (GL) {
  'use strict';

  var bootScreen = null;
  var bootTimer = 0;
  var bootLineTimer = 0;
  var bootStarted = false;
  var listenersAttached = false;
  var reduced = false;

  var PRELOAD = [
    'assets/launcher/panels/panel_ornate.webp',
    'assets/launcher/cards/card_story.webp',
    'assets/launcher/cards/card_free_match.webp',
    'assets/launcher/bg/kv_manuscript_board.webp'
  ];

  function isEditableTarget(target) {
    if (!target) return false;
    var tag = target.tagName ? target.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  function preloadSecondary() {
    PRELOAD.forEach(function (src) {
      var image = new Image();
      image.src = src;
    });
    GL.content.characters.forEach(function (character) {
      var art = new Image();
      art.src = character.image;
      var thumb = new Image();
      thumb.src = character.thumb;
    });
  }

  function onFirstGesture() {
    GL.Audio.unlock();
  }

  function onSpinPointerDown(event) {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
      document.documentElement.classList.add('is-pressing');
    }
  }

  function onSpinPointerUp() {
    document.documentElement.classList.remove('is-pressing');
  }

  function onGlobalClick(event) {
    var target = event.target.closest ? event.target.closest('[data-nav]') : null;
    if (!target || target.disabled) return;
    if (target.closest('.modal-layer')) return;
    var destination = target.getAttribute('data-nav');
    if (!destination) return;
    event.preventDefault();
    GL.Audio.playSfx('back');
    GL.Router.navigate(destination);
  }

  function onGlobalKeyDown(event) {
    if (!GL.ready || document.body.classList.contains('is-booting')) return;
    if (GL.Modal.isOpen()) return;
    if (event.defaultPrevented || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === 'Escape' || event.code === 'Escape') {
      var current = GL.Router.getCurrent();
      if (current === 'main') return;
      var parent = GL.Router.getParent(current);
      if (!parent) return;
      event.preventDefault();
      GL.Audio.playSfx('back');
      GL.Router.navigate(parent);
      return;
    }

    var keys = GL.Settings.get().keys;
    var muteCodes = (keys.mute || []);
    if (muteCodes.indexOf(event.code) >= 0 && !isEditableTarget(event.target)) {
      event.preventDefault();
      var muted = GL.Audio.toggleMute();
      GL.Toast.info(muted ? '声音已关闭' : '声音已开启', { duration: 1400 });
    }
  }

  function onBootClick() {
    finishBoot();
  }

  function onBootKey(event) {
    if (bootStarted) return;
    event.preventDefault();
    event.stopPropagation();
    finishBoot();
  }

  function startBoot() {
    var params = new URLSearchParams(window.location.search);
    var skip = params.get('skipBoot') === '1' || params.get('boot') === '0';
    bootScreen = document.getElementById('bootScreen');
    GL.util.qsa('[data-version]').forEach(function (node) {
      node.textContent = 'v' + GL.content.meta.version;
    });

    if (skip) {
      if (bootScreen) bootScreen.hidden = true;
      document.body.classList.remove('is-booting');
      finishBoot(true);
      return;
    }

    reduced = !!GL.Settings.get().video.reducedMotion;
    var delay = reduced ? 380 : 1550;
    if (bootScreen) {
      bootScreen.addEventListener('click', onBootClick);
      window.addEventListener('keydown', onBootKey, true);
    }
    bootTimer = window.setTimeout(finishBoot, delay);

    if (!reduced && bootScreen) {
      var line = document.getElementById('bootLine');
      var messages = ['正在校验手稿', '正在装订章节', '正在点亮灰灯'];
      var step = 0;
      bootLineTimer = window.setInterval(function () {
        step += 1;
        if (!line || step >= messages.length) return;
        line.textContent = messages[step];
      }, 480);
    }
  }

  function finishBoot(skipped) {
    if (bootStarted) return;
    bootStarted = true;
    window.clearTimeout(bootTimer);
    window.clearInterval(bootLineTimer);
    if (bootScreen) {
      bootScreen.removeEventListener('click', onBootClick);
    }
    window.removeEventListener('keydown', onBootKey, true);
    if (bootScreen) bootScreen.classList.add('is-leaving');
    document.body.classList.remove('is-booting');

    // Make sure the first active page can receive focus.
    GL.Router.init();
    GL.ready = true;

    window.setTimeout(function () {
      if (bootScreen) bootScreen.hidden = true;
    }, skipped ? 0 : 460);

    window.setTimeout(preloadSecondary, skipped ? 120 : 900);
    document.dispatchEvent(new CustomEvent('grey-lamp:ready'));
  }

  function init() {
    GL.version = GL.content.meta.version;
    GL.ready = false;
    GL.session = GL.session || {};

    GL.Settings.init();
    GL.Toast.init();
    GL.Modal.init();
    GL.Audio.init();

    GL.Router.getPages().forEach(function (name) {
      var page = GL.Router.getPage(name);
      if (page && typeof page.init === 'function') {
        try {
          page.init();
        } catch (error) {
          console.error('[GreyLamp page init: ' + name + ']', error);
        }
      }
    });

    if (!listenersAttached) {
      listenersAttached = true;
      window.addEventListener('pointerdown', onFirstGesture, true);
      window.addEventListener('keydown', onFirstGesture, true);
      window.addEventListener('pointerdown', onSpinPointerDown, true);
      window.addEventListener('pointerup', onSpinPointerUp, true);
      window.addEventListener('pointercancel', onSpinPointerUp, true);
      window.addEventListener('blur', onSpinPointerUp);
      document.addEventListener('click', onGlobalClick);
      window.addEventListener('keydown', onGlobalKeyDown);
    }

    startBoot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.GreyLamp = window.GreyLamp || {});
