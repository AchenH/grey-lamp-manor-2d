(function (GL) {
  'use strict';

  var TAB_META = {
    world: { stamp: 'WORLDVIEW', code: '01' },
    rules: { stamp: 'COMPETITIVE RULES', code: '02' },
    controls: { stamp: 'CONTROLS', code: '03' }
  };

  var tabs = [];
  var panels = [];
  var tablist = null;
  var controlsRoot = null;
  var stamp = null;
  var stampNo = null;
  var activeTab = 'world';

  function renderControls() {
    if (!controlsRoot) return;
    controlsRoot.innerHTML = '';
    GL.content.keyGroups.forEach(function (group) {
      var row = document.createElement('div');
      row.className = 'intro-key-row';
      var label = document.createElement('span');
      label.className = 'intro-key-label';
      label.textContent = group.label;
      var keys = document.createElement('span');
      keys.className = 'intro-key-keys';
      group.keys.forEach(function (spec) {
        var binding = GL.Settings.get().keys[spec.action] || [];
        var code = binding[spec.slot] || '';
        var kbd = document.createElement('kbd');
        kbd.textContent = GL.Settings.formatKey(code);
        kbd.title = spec.label + '：' + (binding.length ? binding.map(GL.Settings.formatKey).join(' / ') : '未绑定');
        keys.appendChild(kbd);
      });
      row.appendChild(label);
      row.appendChild(keys);
      controlsRoot.appendChild(row);
    });
  }

  function selectTab(name, options) {
    options = options || {};
    if (!TAB_META[name]) return;
    activeTab = name;
    tabs.forEach(function (tab) {
      var selected = tab.getAttribute('data-intro-tab') === name;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && options.focus) tab.focus({ preventScroll: true });
    });
    panels.forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-intro-panel') !== name;
    });
    var meta = TAB_META[name];
    if (stamp) stamp.textContent = meta.stamp;
    if (stampNo) stampNo.textContent = meta.code;
    if (options.sfx) GL.Audio.playSfx('confirm');
    if (name === 'controls') renderControls();
  }

  function onTabKeyDown(event) {
    var current = event.target.closest ? event.target.closest('[role="tab"]') : null;
    if (!current) return;
    var index = tabs.indexOf(current);
    if (index < 0) return;
    var next = index;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(tabs[next].getAttribute('data-intro-tab'), { focus: true, sfx: true });
  }

  GL.Router.define('intro', {
    title: '游戏介绍 · 灰灯山庄',
    parent: 'main',
    init: function () {
      tablist = document.getElementById('introTabs');
      stamp = document.getElementById('introStamp');
      stampNo = document.getElementById('introStampNo');
      controlsRoot = document.getElementById('introControls');
      if (!tablist) return;
      tabs = GL.util.qsa('[role="tab"]', tablist);
      panels = GL.util.qsa('[data-intro-panel]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          selectTab(tab.getAttribute('data-intro-tab'), { sfx: true });
        });
      });
      tablist.addEventListener('keydown', onTabKeyDown);
      GL.Settings.listen(function () {
        if (activeTab === 'controls') renderControls();
      });
      renderControls();
      selectTab(activeTab);
    },
    enter: function () {
      if (GL.session && TAB_META[GL.session.nextIntroTab]) {
        activeTab = GL.session.nextIntroTab;
        delete GL.session.nextIntroTab;
      }
      selectTab(activeTab, { focus: true });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
