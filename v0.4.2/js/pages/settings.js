(function (GL) {
  'use strict';

  var screen = null;
  var tabs = [];
  var panels = [];
  var tablist = null;
  var scrollArea = null;
  var keyGroupsRoot = null;
  var keyboardHint = null;
  var savedLabel = null;
  var activeTab = 'video';
  var capture = null;
  var segmentedControls = [];
  var ranges = [];
  var switches = [];
  var displayGroup = null;
  var captureListenerAttached = false;

  var HINTS = {
    keyGroups: '点击任意键位后按下新按键即可改键。移动键始终保留方向键作为备用键；Esc 取消改键。',
    default: '点击任意键位后按下新按键即可改键。移动键始终保留方向键作为备用键；Esc 取消改键。',
    capturing: '正在等待新按键…… 按 Esc 取消本次绑定。'
  };

  function currentState() {
    return GL.Settings.get();
  }

  function formatOutput(path, value) {
    if (path === 'video.uiScale') return Math.round(Number(value) * 100) + '%';
    if (/^audio\./.test(path)) return String(Math.round(Number(value) * 100));
    return String(value);
  }

  function syncFullscreenUi() {
    if (!displayGroup) return;
    var actual = document.fullscreenElement ? 'fullscreen' : 'window';
    GL.util.qsa('[data-display-mode]', displayGroup).forEach(function (button) {
      var active = button.getAttribute('data-display-mode') === actual;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
  }

  function syncControls() {
    var state = currentState();
    if (!state) return;

    segmentedControls.forEach(function (group) {
      var path = group.getAttribute('data-setting');
      var value = GL.Settings.getValue(path);
      GL.util.qsa('[data-value]', group).forEach(function (button) {
        var active = String(button.getAttribute('data-value')) === String(value);
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-checked', String(active));
      });
    });

    ranges.forEach(function (range) {
      var path = range.getAttribute('data-setting');
      var value = GL.Settings.getValue(path);
      if (value == null) return;
      if (Number(range.value) !== Number(value)) range.value = value;
      var output = document.querySelector('[data-output-for="' + path + '"]');
      if (output) output.textContent = formatOutput(path, value);
    });

    switches.forEach(function (button) {
      var path = button.getAttribute('data-setting');
      var stateValue = !!GL.Settings.getValue(path);
      button.classList.toggle('is-on', stateValue);
      button.setAttribute('aria-checked', String(stateValue));
      var stateText = button.querySelector('.switch-state');
      if (stateText) stateText.textContent = stateValue ? '开启' : '关闭';
    });
  }

  function setSavedLabel(text) {
    if (savedLabel) savedLabel.textContent = text;
  }

  function markSaved() {
    if (!GL.Settings.isPersistent()) {
      setSavedLabel('已生效 · 本机存储不可用');
      return;
    }
    var now = new Date();
    var time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(function (part) {
      return String(part).padStart(2, '0');
    }).join(':');
    setSavedLabel('已保存到本机 · ' + time);
  }

  function selectTab(name, options) {
    options = options || {};
    if (!name) return;
    activeTab = name;
    tabs.forEach(function (tab) {
      var selected = tab.getAttribute('data-settings-tab') === name;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && options.focus) tab.focus({ preventScroll: true });
    });
    panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-settings-panel') !== name;
    });
    if (scrollArea) scrollArea.scrollTop = 0;
    if (options.sfx) GL.Audio.playSfx('confirm');
  }

  function onTabKeyDown(event) {
    var current = event.target.closest ? event.target.closest('[role="tab"]') : null;
    if (!current) return;
    var index = tabs.indexOf(current);
    if (index < 0) return;
    var next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    if (capture) cancelCapture();
    selectTab(tabs[next].getAttribute('data-settings-tab'), { focus: true, sfx: true });
  }

  function keyButtonHtml(spec) {
    var binding = currentState().keys[spec.action] || [];
    var code = binding[spec.slot] || '';
    return '<button type="button" class="keycap keycap--editable" data-key-action="' + GL.util.escapeHtml(spec.action) +
      '" data-key-slot="' + spec.slot + '" aria-label="修改' + GL.util.escapeHtml(spec.label) +
      '，当前为' + GL.util.escapeHtml(GL.Settings.formatKey(code)) + '">' +
      GL.util.escapeHtml(GL.Settings.formatKey(code)) + '</button>';
  }

  function renderKeybindings(focusSpec) {
    if (!keyGroupsRoot) return;
    var html = '';
    GL.content.keyGroups.forEach(function (group) {
      html += '<div class="key-row">' +
        '<span class="key-row-label">' + GL.util.escapeHtml(group.label) + '</span>' +
        '<span class="key-row-keys">';
      group.keys.forEach(function (spec) { html += keyButtonHtml(spec); });
      html += '</span></div>';
    });
    keyGroupsRoot.innerHTML = html;
    if (focusSpec) {
      var target = keyGroupsRoot.querySelector('.keycap[data-key-action="' + focusSpec.action + '"][data-key-slot="' + focusSpec.slot + '"]');
      if (target) target.focus({ preventScroll: true });
    }
  }

  function refreshKeyboardHint() {
    if (!keyboardHint) return;
    keyboardHint.textContent = capture ? HINTS.capturing : HINTS.default;
    keyboardHint.classList.toggle('is-capturing', !!capture);
  }

  function cancelCapture(options) {
    options = options || {};
    if (!capture) return;
    var old = capture;
    capture = null;
    if (old.button && old.button.isConnected) {
      old.button.classList.remove('is-capturing');
      old.button.textContent = old.previousText;
      old.button.setAttribute('aria-label', old.previousAria);
    }
    refreshKeyboardHint();
    if (options.focus && old.button && old.button.isConnected) {
      old.button.focus({ preventScroll: true });
    }
  }

  function focusKey(action, slot) {
    if (!keyGroupsRoot) return;
    var target = keyGroupsRoot.querySelector('.keycap[data-key-action="' + action + '"][data-key-slot="' + slot + '"]');
    if (target) target.focus({ preventScroll: true });
  }

  function completeCapture(spec, mutate, message) {
    capture = null;
    refreshKeyboardHint();
    mutate();
    renderKeybindings({ action: spec.action, slot: spec.slot });
    GL.Audio.playSfx('confirm');
    GL.Toast.success(message, { duration: 1800 });
    markSaved();
    focusKey(spec.action, spec.slot);
  }

  async function handleConflict(spec, conflict, code) {
    var keyLabel = GL.Settings.formatKey(code);
    var otherLabel = GL.content.actionLabels[conflict.action] || conflict.action;
    var specLabel = GL.content.actionLabels[spec.action] || spec.action;
    var pending = { action: spec.action, slot: spec.slot, conflict: Object.assign({}, conflict) };
    var choice = await GL.Modal.open({
      eyebrow: 'KEY CONFLICT',
      title: '这个按键已被占用',
      tone: 'danger',
      body: '<div class="conflict-line"><kbd>' + GL.util.escapeHtml(keyLabel) + '</kbd>' +
        '<span>已绑定给「' + GL.util.escapeHtml(otherLabel) + '」</span></div>' +
        '<p class="modal-lead">是否把「' + GL.util.escapeHtml(otherLabel) + '」与「' + GL.util.escapeHtml(specLabel) + '」的按键互换？</p>' +
        '<p class="modal-footnote">交换后立即生效并保存；选择取消会放弃这次改键。</p>',
      actions: [
        { label: '取消', value: 'cancel', variant: 'ghost', autofocus: true },
        { label: '交换键位', value: 'swap', variant: 'primary' }
      ]
    });
    if (!capture || capture.action !== pending.action || capture.slot !== pending.slot) return;
    if (choice === 'swap') {
      var previousCode = currentState().keys[pending.action][pending.slot];
      completeCapture(pending, function () {
        GL.Settings.swapKeys(pending.action, pending.slot, pending.conflict.action, pending.conflict.slot);
      }, '已交换「' + otherLabel + '」与「' + specLabel + '」的按键' + (previousCode ? '（' + GL.Settings.formatKey(previousCode) + '）' : ''));
    } else {
      cancelCapture({ focus: true });
      GL.Toast.info('已取消改键', { duration: 1500 });
    }
  }

  async function handleCaptureCode(code) {
    if (!capture) return;
    var active = { action: capture.action, slot: capture.slot };
    var conflict = GL.Settings.findConflict(active.action, active.slot, code);
    if (!conflict) {
      completeCapture(active, function () {
        GL.Settings.setKey(active.action, active.slot, code);
      }, '键位已更新为 ' + GL.Settings.formatKey(code));
      return;
    }
    if (conflict.sameAction) {
      GL.Toast.warn('这个按键已经绑定在当前动作上，请换一个', { duration: 2000 });
      return;
    }
    await handleConflict(active, conflict, code);
  }

  function onCaptureKeyDown(event) {
    if (!capture) return;
    if (GL.Modal.isOpen()) return;
    if (event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    var code = event.code || '';
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (event.key === 'Escape' || code === 'Escape') {
      cancelCapture({ focus: true });
      GL.Audio.playSfx('back');
      GL.Toast.info('已取消改键', { duration: 1500 });
      return;
    }
    if (!code || GL.Settings.isReservedForCapture(code) || GL.Settings.isModifierCode(code)) {
      GL.Toast.warn('该按键保留给系统或菜单，请换一个', { duration: 1800 });
      return;
    }
    handleCaptureCode(code);
  }

  function onPointerDown(event) {
    if (!capture || GL.Modal.isOpen()) return;
    if (event.target.closest && event.target.closest('.keycap.is-capturing')) return;
    cancelCapture();
  }

  function startCapture(action, slot, button) {
    if (GL.Modal.isOpen()) return;
    var same = capture && capture.action === action && capture.slot === slot;
    if (capture) cancelCapture();
    if (same) return;
    capture = {
      action: action,
      slot: slot,
      button: button,
      previousText: button.textContent,
      previousAria: button.getAttribute('aria-label') || ''
    };
    button.classList.add('is-capturing');
    button.textContent = '按下新按键…';
    button.setAttribute('aria-label', '等待新按键，按 Esc 取消');
    refreshKeyboardHint();
    GL.Audio.playSfx('hover');
  }

  function bindControls() {
    segmentedControls = GL.util.qsa('.segmented[data-setting]');
    ranges = GL.util.qsa('input[type="range"][data-setting]');
    switches = GL.util.qsa('[role="switch"][data-setting]');
    displayGroup = document.getElementById('displayModeGroup');

    segmentedControls.forEach(function (group) {
      group.addEventListener('click', function (event) {
        var button = event.target.closest ? event.target.closest('[data-value]') : null;
        if (!button || !group.contains(button)) return;
        var path = group.getAttribute('data-setting');
        if (!GL.Settings.setValue(path, button.getAttribute('data-value'))) return;
        GL.Audio.playSfx('confirm');
        markSaved();
      });
    });

    ranges.forEach(function (range) {
      range.addEventListener('input', function () {
        var path = range.getAttribute('data-setting');
        var value = Number(range.value);
        GL.Settings.setValue(path, value, { immediate: false });
        markSaved();
      });
      range.addEventListener('change', function () {
        markSaved();
      });
    });

    switches.forEach(function (button) {
      button.addEventListener('click', function () {
        var path = button.getAttribute('data-setting');
        if (!GL.Settings.setValue(path, !GL.Settings.getValue(path))) return;
        GL.Audio.playSfx('confirm');
        markSaved();
      });
    });

    if (displayGroup) {
      displayGroup.addEventListener('click', async function (event) {
        var button = event.target.closest ? event.target.closest('[data-display-mode]') : null;
        if (!button) return;
        var mode = button.getAttribute('data-display-mode');
        GL.Audio.playSfx('confirm');
        try {
          if (mode === 'fullscreen') {
            if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
              await document.documentElement.requestFullscreen();
            }
          } else if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen();
          }
        } catch (error) {
          GL.Toast.warn('当前浏览器没有允许进入全屏，可用 F11 切换');
        }
        syncFullscreenUi();
      });
    }

    if (keyGroupsRoot) {
      keyGroupsRoot.addEventListener('click', function (event) {
        var button = event.target.closest ? event.target.closest('.keycap--editable') : null;
        if (!button) return;
        startCapture(button.getAttribute('data-key-action'), Number(button.getAttribute('data-key-slot')), button);
      });
    }

    var previewButton = document.getElementById('audioPreviewBtn');
    if (previewButton) previewButton.addEventListener('click', function () {
      GL.Audio.unlock();
      GL.Audio.playSfx('confirm');
    });

    var resetKeysButton = document.getElementById('resetKeysBtn');
    if (resetKeysButton) resetKeysButton.addEventListener('click', async function () {
      if (capture) cancelCapture();
      var choice = await GL.Modal.open({
        eyebrow: 'RESET KEY BINDINGS',
        title: '恢复默认键位？',
        tone: 'gold',
        body: '<p class="modal-lead">所有动作会回到默认键位，包括 WASD 移动、E 交互、Q 丢盘、空格 / F 板窗。</p>',
        actions: [
          { label: '取消', value: 'cancel', variant: 'ghost', autofocus: true },
          { label: '恢复默认键位', value: 'confirm', variant: 'primary' }
        ]
      });
      if (choice === 'confirm') {
        GL.Settings.resetKeys();
        GL.Audio.playSfx('confirm');
        GL.Toast.success('已恢复默认键位');
        markSaved();
        var first = keyGroupsRoot ? keyGroupsRoot.querySelector('.keycap--editable') : null;
        if (first) first.focus({ preventScroll: true });
      } else if (resetKeysButton) {
        resetKeysButton.focus({ preventScroll: true });
      }
    });

    var resetAllButton = document.getElementById('resetAllBtn');
    if (resetAllButton) resetAllButton.addEventListener('click', async function () {
      if (capture) cancelCapture();
      var choice = await GL.Modal.open({
        eyebrow: 'RESET ALL SETTINGS',
        title: '恢复全部默认设置？',
        tone: 'danger',
        body: '<p class="modal-lead">画面、声音、键位与游戏设置都会恢复初始值，并写入本机。这个操作不会删除未来的剧情存档。</p>',
        actions: [
          { label: '取消', value: 'cancel', variant: 'ghost', autofocus: true },
          { label: '恢复全部默认', value: 'confirm', variant: 'danger' }
        ]
      });
      if (choice === 'confirm') {
        GL.Settings.resetAll();
        GL.Audio.playSfx('confirm');
        GL.Toast.success('全部设置已恢复默认');
        markSaved();
        syncControls();
      } else if (resetAllButton) {
        resetAllButton.focus({ preventScroll: true });
      }
    });
  }

  function onSettingsChanged(state, reason) {
    syncControls();
    if ((reason === 'key' || reason === 'reset' || reason === 'init') && !capture) renderKeybindings();
    if (reason && reason !== 'init') markSaved();
  }

  GL.Router.define('settings', {
    title: '设置 · 灰灯山庄',
    parent: 'main',
    init: function () {
      screen = document.querySelector('[data-screen="settings"]');
      tablist = document.getElementById('settingsTabs');
      scrollArea = document.getElementById('settingsScroll');
      keyGroupsRoot = document.getElementById('keyGroupsRoot');
      keyboardHint = document.getElementById('keyboardHint');
      savedLabel = document.getElementById('settingsSaveState');
      if (!screen || !tablist) return;
      tabs = GL.util.qsa('[role="tab"]', tablist);
      panels = GL.util.qsa('[data-settings-panel]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          if (capture) cancelCapture();
          selectTab(tab.getAttribute('data-settings-tab'), { sfx: true });
        });
      });
      tablist.addEventListener('keydown', onTabKeyDown);

      bindControls();
      renderKeybindings();
      refreshKeyboardHint();
      if (!captureListenerAttached) {
        captureListenerAttached = true;
        window.addEventListener('keydown', onCaptureKeyDown, true);
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('fullscreenchange', syncFullscreenUi);
      }
      GL.Settings.listen(onSettingsChanged);
      onSettingsChanged(currentState(), 'init');
      syncFullscreenUi();
      selectTab(activeTab);
    },
    enter: function (context) {
      syncControls();
      syncFullscreenUi();
      selectTab(activeTab, { focus: true });
      if (context && context.initial) {
        setSavedLabel('所有更改即时生效并保存到本机');
      }
    },
    leave: function () {
      if (capture) cancelCapture();
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
