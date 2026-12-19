(function (GL) {
  'use strict';

  var menu = null;
  var buttons = [];
  var activeIndex = 0;
  var soundButton = null;
  var soundLabel = null;
  var soundDot = null;

  var ACTIONS = {
    start: 'modes',
    intro: 'intro',
    characters: 'characters',
    settings: 'settings'
  };

  function setActive(index, options) {
    options = options || {};
    if (!buttons.length) return;
    var count = buttons.length;
    index = ((index % count) + count) % count;
    var changed = index !== activeIndex || !buttons[index].classList.contains('is-active');
    activeIndex = index;
    buttons.forEach(function (button, i) {
      button.classList.toggle('is-active', i === index);
      button.tabIndex = i === index ? 0 : -1;
    });
    if (options.focus) {
      buttons[index].focus({ preventScroll: true });
    }
    if (changed && options.sfx) GL.Audio.playSfx('hover');
  }

  async function openExitDialog() {
    GL.Audio.playSfx('confirm');
    var choice = await GL.Modal.open({
      eyebrow: 'SAVE & EXIT',
      title: '离开灰灯山庄？',
      tone: 'gold',
      body: '<p class="modal-lead">设置已经保存到本机。确定要合上这份手稿，离开山庄吗？</p>' +
        '<div class="modal-note-line"><span></span>当前进度不会丢失<span></span></div>',
      actions: [
        { label: '继续留在山庄', value: 'stay', variant: 'ghost', autofocus: true },
        { label: '保存并退出', value: 'exit', variant: 'primary' }
      ]
    });
    if (choice === 'exit') GL.Exit.request();
  }

  function onMenuClick(event) {
    var button = event.currentTarget;
    var action = button.getAttribute('data-menu-action');
    GL.Audio.playSfx('confirm');
    if (action === 'exit') {
      openExitDialog();
      return;
    }
    if (ACTIONS[action]) GL.Router.navigate(ACTIONS[action]);
  }

  function onKeyDown(event) {
    if (document.body.classList.contains('is-booting')) return;
    if (GL.Router.getCurrent() !== 'main' || GL.Modal.isOpen()) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

    // Do not steal keys while another control (for example the sound toggle) owns focus.
    var focusedControl = event.target && event.target.closest
      ? event.target.closest('button, [href], input, select, textarea, [role="switch"], [role="radio"]')
      : null;
    if (focusedControl && !menu.contains(focusedControl)) return;

    var code = event.code;
    var inMenu = document.activeElement && menu.contains(document.activeElement);
    if (code === 'ArrowDown' || code === 'KeyS') {
      event.preventDefault();
      setActive(activeIndex + 1, { focus: true, sfx: true });
    } else if (code === 'ArrowUp' || code === 'KeyW') {
      event.preventDefault();
      setActive(activeIndex - 1, { focus: true, sfx: true });
    } else if (code === 'Home') {
      event.preventDefault();
      setActive(0, { focus: true, sfx: true });
    } else if (code === 'End') {
      event.preventDefault();
      setActive(buttons.length - 1, { focus: true, sfx: true });
    } else if ((code === 'Enter' || code === 'NumpadEnter') && inMenu) {
      event.preventDefault();
      buttons[activeIndex].click();
    }
  }

  function syncSound() {
    if (!soundButton || !soundLabel) return;
    var muted = GL.Audio.isMuted();
    soundButton.classList.toggle('is-muted', muted);
    soundButton.setAttribute('aria-pressed', String(muted));
    soundButton.setAttribute('aria-label', muted ? '取消静音' : '静音主菜单音乐');
    soundLabel.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    if (soundDot) soundDot.classList.toggle('is-live', !muted);
  }

  function onSoundClick() {
    var muted = GL.Audio.toggleMute();
    syncSound();
    GL.Audio.playSfx('confirm');
    GL.Toast.info(muted ? '声音已关闭' : '声音已开启', { duration: 1300 });
  }

  GL.Router.define('main', {
    title: '灰灯山庄 · GREY LAMP MANOR',
    parent: null,
    init: function () {
      menu = document.getElementById('mainMenu');
      if (!menu) return;
      buttons = GL.util.qsa('.menu-item', menu);
      soundButton = document.getElementById('soundToggle');
      soundLabel = document.getElementById('soundLabel');
      soundDot = soundButton ? GL.util.qs('.sound-dot', soundButton) : null;

      buttons.forEach(function (button, index) {
        button.tabIndex = index === 0 ? 0 : -1;
        button.addEventListener('click', onMenuClick);
        button.addEventListener('pointerenter', function (event) {
          if (event.pointerType && event.pointerType === 'touch') return;
          setActive(index, { sfx: true });
        });
        button.addEventListener('focus', function () {
          if (index !== activeIndex) setActive(index, { focus: false, sfx: false });
        });
        // Pointer-down feedback is also mirrored on the custom cursor.
        button.addEventListener('pointerdown', function () {
          button.classList.add('is-pressed');
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
          button.addEventListener(type, function () { button.classList.remove('is-pressed'); });
        });
      });

      if (soundButton) soundButton.addEventListener('click', onSoundClick);
      window.addEventListener('keydown', onKeyDown);
      document.addEventListener('grey-lamp:audio', syncSound);
      document.addEventListener('grey-lamp:settings-applied', syncSound);
      syncSound();
    },
    enter: function (context) {
      if (!buttons.length) return;
      if (context && context.initial) activeIndex = 0;
      setActive(activeIndex, { focus: true, sfx: false });
      syncSound();
    },
    leave: function () {
      buttons.forEach(function (button) { button.classList.remove('is-pressed'); });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
