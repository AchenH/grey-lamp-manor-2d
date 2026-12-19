(function (GL) {
  'use strict';

  var LOCK_ICON = '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' +
    '<rect x="5" y="10" width="14" height="10" rx="2"></rect>' +
    '<path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg>';

  var nodesRoot = null;
  var card = null;
  var eyebrow = null;
  var title = null;
  var desc = null;
  var enterButton = null;
  var enterLabel = null;
  var prologueButton = null;
  var nodes = [];
  var selectedId = null;

  function chapters() {
    var list = GL.content.story.chapters;
    var ch01Done = GL.Progress && typeof GL.Progress.hasCompletedChapterOne === 'function'
      ? GL.Progress.hasCompletedChapterOne() : false;
    if (!ch01Done) return list;
    return list.map(function (chapter) {
      if (chapter.id !== 'chapter-01') return chapter;
      var completed = GL.util.deepClone(chapter);
      completed.status = 'completed';
      completed.statusLabel = '已完成';
      completed.eyebrow = 'CHAPTER 01 · 已完成';
      completed.description = '第一组实验档案已经归档；可以重温这段推演。';
      completed.cta = '重温章节';
      completed.accessible = true;
      return completed;
    });
  }

  function chapterById(id) {
    return chapters().find(function (chapter) { return chapter.id === id; }) || null;
  }

  function buildNodes() {
    if (!nodesRoot) return;
    nodesRoot.innerHTML = '';
    nodes = [];

    chapters().forEach(function (chapter) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'chapter-node';
      button.setAttribute('data-chapter-id', chapter.id);
      button.setAttribute('data-status', chapter.status);
      button.setAttribute('aria-label', chapter.title + '，' + chapter.statusLabel);
      button.title = chapter.title + ' · ' + chapter.statusLabel;
      button.style.setProperty('--node-x', chapter.x + '%');
      button.style.setProperty('--node-y', chapter.y + '%');
      button.classList.toggle('is-complete', chapter.status === 'completed');
      button.classList.toggle('is-current', chapter.status === 'current');
      button.classList.toggle('is-locked', chapter.status === 'locked');

      var number = document.createElement('span');
      number.className = 'chapter-node-num';
      number.textContent = String(chapter.number).padStart(2, '0');
      button.appendChild(number);

      if (chapter.status === 'locked') {
        var badge = document.createElement('span');
        badge.className = 'chapter-node-badge chapter-node-badge--lock';
        badge.setAttribute('aria-hidden', 'true');
        badge.innerHTML = LOCK_ICON;
        button.appendChild(badge);
      } else if (chapter.status === 'completed') {
        var check = document.createElement('span');
        check.className = 'chapter-node-badge chapter-node-badge--check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        button.appendChild(check);
      }

      button.addEventListener('click', function () {
        selectChapter(chapter.id, { sfx: true });
      });
      nodesRoot.appendChild(button);
      nodes.push(button);
    });
  }

  function selectChapter(id, options) {
    options = options || {};
    var chapter = chapterById(id);
    if (!chapter) return;
    var changed = selectedId !== id;
    selectedId = id;

    nodes.forEach(function (node) {
      var nodeId = node.getAttribute('data-chapter-id');
      var selected = nodeId === id;
      var nodeChapter = chapterById(nodeId);
      node.classList.toggle('is-selected', selected);
      node.tabIndex = selected ? 0 : -1;
      node.setAttribute('aria-pressed', String(selected));
      if (nodeChapter && nodeChapter.status === 'current') node.setAttribute('aria-current', 'true');
      else node.removeAttribute('aria-current');
      if (selected && options.focus) node.focus({ preventScroll: true });
    });

    if (!card) return;
    card.dataset.state = chapter.status;
    if (eyebrow) eyebrow.textContent = chapter.eyebrow;
    if (title) title.textContent = chapter.title;
    if (desc) desc.textContent = chapter.description;
    if (enterLabel) enterLabel.textContent = chapter.cta;
    if (enterButton) {
      enterButton.disabled = !chapter.accessible;
      enterButton.classList.toggle('is-locked', !chapter.accessible);
      enterButton.title = chapter.accessible ? '' : '完成当前章节后解锁';
    }
    if (changed) {
      card.classList.remove('is-swapping');
      void card.offsetWidth;
      card.classList.add('is-swapping');
    }
    if (changed && options.sfx) GL.Audio.playSfx('hover');
  }

  function replayPrologue() {
    if (!GL.content.prologue) return;
    GL.Audio.playSfx('confirm');
    GL.Router.navigate(GL.content.prologue.id || 'prologue');
  }

  function enterChapter() {
    var chapter = chapterById(selectedId);
    if (!chapter || !chapter.accessible) return;
    GL.Audio.playSfx('confirm');
    var request = GL.GameBridge.startStory(chapter);
    if (!request) return;
    GL.Router.navigate('chapter-one');
  }

  function onKeyDown(event) {
    if (document.body.classList.contains('is-booting')) return;
    if (GL.Router.getCurrent() !== 'chapters' || GL.Modal.isOpen()) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var current = document.activeElement;
    if (!current || !current.closest || !current.closest('.chapter-node')) return;
    var nodeId = current.getAttribute('data-chapter-id');
    var index = chapters().findIndex(function (chapter) { return chapter.id === nodeId; });
    if (index < 0) return;
    var next = index;
    if (event.code === 'ArrowRight' || event.code === 'ArrowDown' || event.code === 'KeyD' || event.code === 'KeyS') {
      next = (index + 1) % chapters().length;
    } else if (event.code === 'ArrowLeft' || event.code === 'ArrowUp' || event.code === 'KeyA' || event.code === 'KeyW') {
      next = (index - 1 + chapters().length) % chapters().length;
    } else if (event.code === 'Home') {
      next = 0;
    } else if (event.code === 'End') {
      next = chapters().length - 1;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    selectChapter(chapters()[next].id, { focus: true, sfx: true });
  }

  GL.Router.define('chapters', {
    title: '剧情章节 · 灰灯山庄',
    parent: 'main',
    init: function () {
      nodesRoot = document.getElementById('chapterNodes');
      card = document.getElementById('chapterCard');
      eyebrow = document.getElementById('chapterEyebrow');
      title = document.getElementById('chapterTitle');
      desc = document.getElementById('chapterDesc');
      enterButton = document.getElementById('chapterEnterBtn');
      enterLabel = document.getElementById('chapterEnterLabel');
      prologueButton = document.getElementById('chapterPrologueBtn');
      if (!nodesRoot || !card || !enterButton) return;
      buildNodes();
      enterButton.addEventListener('click', enterChapter);
      if (prologueButton) {
        if (GL.content.prologue) prologueButton.addEventListener('click', replayPrologue);
        else prologueButton.hidden = true;
      }
      window.addEventListener('keydown', onKeyDown);
    },
    enter: function () {
      buildNodes();
      var wantedId = GL.session && GL.session.nextChapterId
        ? GL.session.nextChapterId
        : GL.content.story.defaultChapterId;
      if (GL.session) delete GL.session.nextChapterId;
      if (!chapterById(wantedId)) wantedId = GL.content.story.defaultChapterId;
      selectedId = null;
      selectChapter(wantedId, { focus: true });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
