(function (GL) {
  'use strict';

  var screen = null;
  var image = null;
  var poster = null;
  var copy = null;
  var roster = null;
  var refs = {};
  var index = 0;

  function total() {
    return GL.content.characters.length;
  }

  function buildRoster() {
    if (!roster) return;
    roster.innerHTML = '';
    GL.content.characters.forEach(function (character, i) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'roster-item';
      button.setAttribute('data-character', character.id);
      button.setAttribute('aria-label', '查看角色：' + character.name);

      var thumbWrap = document.createElement('span');
      thumbWrap.className = 'roster-thumb';
      var imageNode = document.createElement('img');
      imageNode.src = character.thumb;
      imageNode.alt = '';
      imageNode.width = 50;
      imageNode.height = 68;
      thumbWrap.appendChild(imageNode);

      var copyWrap = document.createElement('span');
      copyWrap.className = 'roster-copy';
      var name = document.createElement('span');
      name.className = 'roster-name';
      name.textContent = character.name;
      var no = document.createElement('span');
      no.className = 'roster-no';
      no.textContent = GL.util.pad2(i + 1);
      copyWrap.appendChild(name);
      copyWrap.appendChild(no);

      button.appendChild(thumbWrap);
      button.appendChild(copyWrap);
      button.addEventListener('click', function () {
        select(i, { sfx: true, focusRoster: true });
      });
      roster.appendChild(button);
    });
  }

  function select(nextIndex, options) {
    options = options || {};
    var count = total();
    nextIndex = ((nextIndex % count) + count) % count;
    var changed = nextIndex !== index;
    index = nextIndex;
    var character = GL.content.characters[index];

    screen.style.setProperty('--character-accent', character.accent);
    screen.setAttribute('data-character', character.id);
    image.src = character.image;
    image.alt = character.name + ' 角色海报';
    refs.posterFile.textContent = 'DETECTIVE FILE · ' + GL.util.pad2(index + 1);
    refs.ghostNo.textContent = GL.util.pad2(index + 1);
    refs.index.textContent = '卷宗 ' + GL.util.pad2(index + 1) + ' / ' + GL.util.pad2(count);
    refs.name.textContent = character.name;
    refs.en.textContent = character.enName;
    refs.role.textContent = character.role;
    refs.summary.textContent = character.summary;
    refs.skillTitle.textContent = character.skillTitle;
    refs.skillDesc.textContent = character.skillDesc;
    refs.bio.textContent = character.bio;
    refs.note.textContent = character.note || '技能构想只用于角色展示，尚未写入竞技规则。当前基础流程以《灰灯山庄_竞技玩法规则》为准。';
    refs.count.textContent = GL.util.pad2(index + 1);
    refs.total.textContent = '/ ' + GL.util.pad2(count);

    GL.util.qsa('.roster-item', roster).forEach(function (button, i) {
      var active = i === index;
      button.classList.toggle('is-active', active);
      button.tabIndex = active ? 0 : -1;
      if (active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });

    if (changed) {
      [poster, copy].forEach(function (node) {
        if (!node) return;
        node.classList.remove('is-swapping');
        void node.offsetWidth;
        node.classList.add('is-swapping');
      });
    }
    if (options.focusRoster) {
      var currentButton = GL.util.qs('.roster-item.is-active', roster);
      if (currentButton) currentButton.focus({ preventScroll: true });
    }
    document.title = character.name + ' · 角色介绍 · 灰灯山庄';
    if (options.sfx && changed) GL.Audio.playSfx('hover');
  }

  function preload() {
    GL.content.characters.forEach(function (character) {
      var preloadImage = new Image();
      preloadImage.src = character.image;
    });
  }

  function onKeyDown(event) {
    if (document.body.classList.contains('is-booting')) return;
    if (GL.Router.getCurrent() !== 'characters' || GL.Modal.isOpen()) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      event.preventDefault();
      select(index - 1, { sfx: true, focusRoster: true });
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      event.preventDefault();
      select(index + 1, { sfx: true, focusRoster: true });
    }
  }

  GL.Router.define('characters', {
    title: '角色介绍 · 灰灯山庄',
    parent: 'main',
    init: function () {
      screen = document.querySelector('[data-screen="characters"]');
      image = document.getElementById('characterImage');
      poster = document.getElementById('characterPoster');
      copy = document.getElementById('characterCopy');
      roster = document.getElementById('characterRoster');
      refs = {
        posterFile: document.getElementById('posterFile'),
        ghostNo: document.getElementById('posterGhostNo'),
        index: document.getElementById('characterIndex'),
        name: document.getElementById('characterName'),
        en: document.getElementById('characterEn'),
        role: document.getElementById('characterRole'),
        summary: document.getElementById('characterSummary'),
        skillTitle: document.getElementById('characterSkillTitle'),
        skillDesc: document.getElementById('characterSkillDesc'),
        bio: document.getElementById('characterBio'),
        note: document.getElementById('characterNote'),
        count: document.getElementById('characterCount'),
        total: document.getElementById('characterTotal')
      };
      if (!screen || !image || !roster) return;

      buildRoster();
      preload();
      var prev = document.getElementById('characterPrev');
      var next = document.getElementById('characterNext');
      if (prev) prev.addEventListener('click', function () {
        select(index - 1, { sfx: true, focusRoster: true });
      });
      if (next) next.addEventListener('click', function () {
        select(index + 1, { sfx: true, focusRoster: true });
      });
      window.addEventListener('keydown', onKeyDown);
      select(index);
    },
    enter: function () {
      if (GL.session && GL.session.nextCharacterId) {
        var wanted = GL.content.characters.findIndex(function (item) { return item.id === GL.session.nextCharacterId; });
        delete GL.session.nextCharacterId;
        if (wanted >= 0) index = wanted;
      }
      select(index);
      var currentButton = GL.util.qs('.roster-item.is-active', roster);
      if (currentButton) currentButton.focus({ preventScroll: true });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
