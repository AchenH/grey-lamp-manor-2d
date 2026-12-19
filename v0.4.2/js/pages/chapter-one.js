(function (GL) {
  'use strict';

  var D = GL.chapterOne;
  var refs = {};
  var world = null;
  var images = {};
  var active = false;
  var runToken = 0;
  var phase = 'idle';
  var busy = false;
  var paused = false;
  var historyOpen = false;
  var activeOverlay = null;
  var reveal = null;
  var selection = null;
  var run = null;
  var currentObjectiveKind = 'clue';
  var runChaseState = null;
  var loopId = 0;
  var lastFrameTs = 0;
  var minimapClock = 0;
  var lastPromptText = '';
  var lastRoomText = '';
  var keysDown = {};
  var keysFor = {};
  var touchInput = { x: 0, y: 0 };
  var joystick = { pointerId: null, rect: null };
  var historyEntries = [];
  var missingAssets = [];
  var audioSuspended = false;
  var loadGeneration = 0;

  function $(id) {
    return document.getElementById(id);
  }

  function setHidden(node, hidden) {
    if (!node) return;
    node.hidden = !!hidden;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function prefersReducedMotion() {
    if (GL.Settings && typeof GL.Settings.getValue === 'function') {
      if (GL.Settings.getValue('video.reducedMotion') === true) return true;
    }
    return document.documentElement.getAttribute('data-reduced-motion') === 'true';
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function blurActiveElement() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      var el = document.activeElement;
      if (el.closest && el.closest('.ch1-cutscene, .ch1-stage-dialogue, .ch1-bar, .ch1-select, .ch1-archive, .ch1-pause, .ch1-history, .ch1-ending')) {
        el.blur();
      }
    }
  }

  function isAlive(token) {
    return active && token === runToken;
  }

  function setChapterAudioMood(nextMood) {
    if (GL.ChapterAudio && GL.ChapterAudio.setMood) GL.ChapterAudio.setMood(nextMood);
  }

  function setChapterAudioDuck(ducked) {
    if (GL.ChapterAudio && GL.ChapterAudio.setDucked) GL.ChapterAudio.setDucked(!!ducked);
  }

  function playChapterRoar(reason) {
    if (GL.ChapterAudio && GL.ChapterAudio.playRoar) GL.ChapterAudio.playRoar(reason);
  }

  function createRunState(characterId) {
    var milestones = {};
    var waiters = {};
    ['clue', 'disk', 'verify', 'archive', 'exit'].forEach(function (name) {
      milestones[name] = false;
      waiters[name] = [];
    });
    return {
      characterId: characterId || null,
      clueFound: false,
      diskHeld: false,
      chaseDone: false,
      chaseResult: null,
      archiveSeen: false,
      observerSeen: false,
      endingSeen: false,
      milestones: milestones,
      waiters: waiters
    };
  }

  function resolveMilestone(name) {
    if (!run || run.milestones[name]) return;
    run.milestones[name] = true;
    var waiters = run.waiters[name] || [];
    run.waiters[name] = [];
    waiters.forEach(function (resolve) { resolve(); });
  }

  function waitMilestone(name) {
    if (!run) return Promise.resolve();
    if (run.milestones[name]) return Promise.resolve();
    return new Promise(function (resolve) {
      if (!run.waiters[name]) run.waiters[name] = [];
      run.waiters[name].push(resolve);
    });
  }

  function abortMilestones() {
    if (!run) return;
    Object.keys(run.waiters || {}).forEach(function (name) {
      var waiters = run.waiters[name] || [];
      run.waiters[name] = [];
      waiters.forEach(function (resolve) { resolve(); });
    });
  }

  function signalMilestone(name) {
    if (!run || run.milestones[name]) return;
    busy = true;
    paused = false;
    historyOpen = false;
    stopInputs();
    hidePrompt();
    if (world) world.setInput(0, 0);
    resolveMilestone(name);
  }

  function stopInputs() {
    keysDown = {};
    touchInput.x = 0;
    touchInput.y = 0;
    if (refs.joy && refs.joyKnob) {
      refs.joyKnob.style.transform = 'translate(-50%, -50%)';
    }
    joystick.pointerId = null;
  }

  function gameplayActive() {
    return active && world && (phase === 'exploring' || phase === 'chase') && !busy && !paused && !historyOpen && !activeOverlay;
  }

  function refreshKeysFor() {
    var source = GL.Settings && GL.Settings.get ? GL.Settings.get().keys : GL.content.defaultKeys;
    keysFor = {};
    Object.keys(source || {}).forEach(function (action) {
      keysFor[action] = (source[action] || []).slice();
    });
  }

  function keyIsAction(action, code) {
    var list = keysFor[action] || [];
    return list.indexOf(code) >= 0;
  }

  function firstBindingLabel(action) {
    var list = keysFor[action] || [];
    if (!list.length) return '—';
    return GL.Settings && GL.Settings.formatKey ? GL.Settings.formatKey(list[0]) : list[0];
  }

  function updateControlsHint() {
    if (!refs.controls) return;
    refs.controls.textContent = '移动 ' + firstBindingLabel('moveUp') + ' / ' + firstBindingLabel('moveLeft') + ' / ' +
      firstBindingLabel('moveDown') + ' / ' + firstBindingLabel('moveRight') +
      ' · ' + (GL.Settings.formatBinding ? GL.Settings.formatBinding('interact') : 'E') + ' 调查' +
      ' · ' + (GL.Settings.formatBinding ? GL.Settings.formatBinding('cancel') : 'Esc') + ' 暂停';
    if (refs.stunKey) refs.stunKey.textContent = GL.Settings.formatBinding ? GL.Settings.formatBinding('boardOrAction') : 'Space / F';
  }

  /* ---------- Asset preloading ---------- */
  function collectAssetPaths() {
    var paths = [];
    var seen = {};
    function add(path) {
      if (!path || seen[path]) return;
      seen[path] = true;
      paths.push(path);
    }
    add(D.keyart);
    add(D.ui && D.ui.inkAvatar);
    add(D.ui && D.ui.observerAvatar);
    Object.keys(D.cutscenes).forEach(function (id) { add(D.cutscenes[id].image); });
    D.map.zones.forEach(function (zone) { add(D.map.floorBase + zone.floor + '.webp'); });
    (D.map.rugs || []).forEach(function (rug) { add(D.map.floorBase + rug.asset + '.webp'); });
    (D.map.props || []).forEach(function (prop) { add(D.map.propBase + prop.asset + '.webp'); });
    ['fengyi', 'lu', 'su', 'laoji', 'wushen'].forEach(function (id) {
      var character = D.characters[id];
      if (!character) return;
      add(character.model);
      add(character.avatar);
      add(character.idle);
      (character.walkFrames || []).forEach(add);
      (character.chaseFrames || []).forEach(add);
    });
    return paths;
  }

  function updateLoadingProgress(done, total) {
    if (refs.loadingBar) refs.loadingBar.style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    if (refs.loadingText) refs.loadingText.textContent = '正在校验山庄手稿… ' + done + ' / ' + total;
  }

  function preloadAssets(token) {
    var paths = collectAssetPaths();
    var done = 0;
    var total = paths.length;
    updateLoadingProgress(0, total);
    return new Promise(function (resolve) {
      if (!total) { resolve(); return; }
      paths.forEach(function (path) {
        if (images[path]) {
          done += 1;
          updateLoadingProgress(done, total);
          if (done === total) resolve();
          return;
        }
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () {
          images[path] = img;
          done += 1;
          updateLoadingProgress(done, total);
          if (done === total) resolve();
        };
        img.onerror = function () {
          missingAssets.push(path);
          done += 1;
          updateLoadingProgress(done, total);
          if (done === total) resolve();
        };
        img.src = path;
      });
    }).then(function () {
      return isAlive(token);
    });
  }

  function showLoading(text) {
    if (refs.loading) refs.loading.hidden = false;
    if (refs.loadingText && text) refs.loadingText.textContent = text;
    if (refs.loadingBar) refs.loadingBar.style.width = '0%';
    if (refs.hud) refs.hud.hidden = true;
  }

  function hideLoading() {
    if (refs.loading) refs.loading.hidden = true;
  }

  /* ---------- Reveal engine ---------- */
  function clearReveal() {
    if (reveal && reveal.timer) window.clearInterval(reveal.timer);
    reveal = null;
  }

  function finishReveal() {
    if (!reveal) return;
    if (reveal.timer) {
      window.clearInterval(reveal.timer);
      reveal.timer = null;
    }
    reveal.el.textContent = reveal.text;
    reveal.index = reveal.text.length;
    reveal.done = true;
    if (activeOverlay && activeOverlay.element) activeOverlay.element.classList.add('is-ready');
  }

  function startReveal(el, text) {
    clearReveal();
    if (activeOverlay && activeOverlay.element) activeOverlay.element.classList.remove('is-ready');
    el.textContent = '';
    reveal = { el: el, text: text, index: 0, done: false, timer: null };
    if (!text || prefersReducedMotion()) {
      finishReveal();
      return;
    }
    reveal.timer = window.setInterval(function () {
      if (!reveal) return;
      reveal.index += 1;
      reveal.el.textContent = reveal.text.slice(0, reveal.index);
      if (reveal.index >= reveal.text.length) finishReveal();
    }, 18);
  }

  function advanceRevealOr(callback) {
    if (reveal && !reveal.done) {
      finishReveal();
      return;
    }
    callback();
  }

  function recordLine(speakerId, text, channel) {
    var info = D.speakerInfo(speakerId, run && run.characterId);
    historyEntries.push({
      speaker: info.name || (info.id === 'narrator' ? '叙述' : '推演系统'),
      text: text,
      channel: channel || '',
      id: historyEntries.length
    });
  }

  /* ---------- Modal overlays ---------- */
  function setActiveOverlay(overlay) {
    activeOverlay = overlay && overlay.advance ? overlay : null;
    if (activeOverlay) {
      stopInputs();
      hidePrompt();
      if (world) world.setInput(0, 0);
      setChapterAudioDuck(true);
    }
  }

  function closeActiveOverlay() {
    clearReveal();
    if (activeOverlay && activeOverlay.element) activeOverlay.element.hidden = true;
    activeOverlay = null;
    setChapterAudioDuck(false);
    blurActiveElement();
  }

  function showCutscene(id, options) {
    options = options || {};
    var shot = D.cutscenes[id];
    if (!shot) return Promise.resolve();
    var lines = options.lines || shot.lines || [];
    var root = refs.cutscene;
    if (!root) return Promise.resolve();
    if (refs.cutsceneImage) refs.cutsceneImage.src = shot.image;
    if (refs.cutsceneImage) refs.cutsceneImage.alt = shot.title || '';
    if (refs.cutsceneKicker) refs.cutsceneKicker.textContent = shot.kicker || ('C · ' + shot.title);
    if (refs.cutsceneTitle) refs.cutsceneTitle.textContent = shot.title;
    root.setAttribute('data-shot', id);
    root.classList.remove('is-ready');
    root.classList.remove('is-entering');
    void root.offsetWidth;
    root.classList.add('is-entering');
    root.hidden = false;
    return new Promise(function (resolve) {
      var index = 0;
      var closed = false;
      function finish() {
        if (closed) return;
        closed = true;
        closeActiveOverlay();
        resolve(true);
      }
      function showLine() {
        var line = lines[index] || '';
        if (refs.cutsceneLine) {
          recordLine('narrator', line, 'cutscene');
          startReveal(refs.cutsceneLine, line);
        }
        if (refs.cutsceneProgress) refs.cutsceneProgress.textContent = (index + 1) + ' / ' + lines.length;
      }
      function advance() {
        if (closed) return;
        if (reveal && !reveal.done) {
          finishReveal();
          return;
        }
        if (index + 1 < lines.length) {
          index += 1;
          showLine();
        } else {
          finish();
        }
      }
      setActiveOverlay({
        kind: 'cutscene',
        element: root,
        advance: advance,
        skip: finish
      });
      showLine();
      if (refs.cutsceneNext) refs.cutsceneNext.focus({ preventScroll: true });
    });
  }

  function stageBackground(scene) {
    if (scene.bgImage) return scene.bgImage;
    if (scene.bg && D.cutscenes[scene.bg]) return D.cutscenes[scene.bg].image;
    if (scene.bg) return scene.bg;
    return D.cutscenes.c02.image;
  }

  function showStageDialogue(scene) {
    scene = scene || {};
    var lines = scene.lines || [];
    var root = refs.stage;
    if (!root || !refs.stageText) return Promise.resolve();
    if (refs.stageBg) refs.stageBg.src = stageBackground(scene);
    if (refs.stageContext) refs.stageContext.textContent = scene.context || '第一章 · 生成推演';
    if (refs.stageText) refs.stageText.textContent = '';
    if (refs.stageName) refs.stageName.textContent = '';
    root.classList.remove('is-system', 'is-narration', 'is-ink', 'is-observer', 'is-ready');
    root.hidden = false;
    return new Promise(function (resolve) {
      var index = 0;
      var closed = false;
      function finish() {
        if (closed) return;
        closed = true;
        closeActiveOverlay();
        resolve(true);
      }
      function applySpeaker(speakerId) {
        var info = D.speakerInfo(speakerId, run && run.characterId);
        if (refs.stageName) refs.stageName.textContent = info.name || '';
        root.classList.toggle('is-system', info.id === 'narrator' || info.id === 'ink' || info.id === 'observer' || info.id === 'system');
        root.classList.toggle('is-narration', info.id === 'narrator');
        root.classList.toggle('is-ink', info.id === 'ink');
        root.classList.toggle('is-observer', info.id === 'observer' || info.id === 'system');
        var character = D.characters[info.id];
        if (character && refs.stagePortrait) {
          refs.stagePortrait.hidden = false;
          refs.stagePortrait.src = character.model;
          refs.stagePortrait.alt = character.name + ' 立绘';
          root.dataset.speaker = info.id;
        } else if (refs.stagePortrait) {
          refs.stagePortrait.hidden = true;
          refs.stagePortrait.removeAttribute('src');
          root.dataset.speaker = info.id;
        }
      }
      function showLine() {
        var line = lines[index] || { speaker: 'narrator', text: '' };
        applySpeaker(line.speaker);
        if (refs.stageText) {
          recordLine(line.speaker, line.text, 'stage');
          startReveal(refs.stageText, line.text);
        }
        if (refs.stageProgress) refs.stageProgress.textContent = (index + 1) + ' / ' + lines.length;
      }
      function advance() {
        if (closed) return;
        if (reveal && !reveal.done) {
          finishReveal();
          return;
        }
        if (index + 1 < lines.length) {
          index += 1;
          showLine();
        } else {
          finish();
        }
      }
      setActiveOverlay({
        kind: 'stage',
        element: root,
        advance: advance,
        skip: finish
      });
      showLine();
      if (refs.stageNext) refs.stageNext.focus({ preventScroll: true });
    });
  }

  function showBottomDialogue(lines, options) {
    options = options || {};
    lines = lines || [];
    var root = refs.bar;
    if (!root || !refs.barText) return Promise.resolve();
    if (refs.barText) refs.barText.textContent = '';
    root.hidden = false;
    return new Promise(function (resolve) {
      var index = 0;
      var closed = false;
      function finish() {
        if (closed) return;
        closed = true;
        closeActiveOverlay();
        resolve(true);
      }
      function applySpeaker(speakerId) {
        var info = D.speakerInfo(speakerId, run && run.characterId);
        if (refs.barName) refs.barName.textContent = info.name || '';
        if (refs.barTag) refs.barTag.textContent = info.id === 'ink' ? 'SYSTEM · 账房' :
          (info.id === 'observer' || info.id === 'system') ? 'SYSTEM' :
            (info.id === 'narrator' ? 'NARRATION' : 'PERSPECTIVE');
        var avatarBox = refs.barAvatar ? refs.barAvatar.parentElement : null;
        if (info.avatar && refs.barAvatar) {
          refs.barAvatar.src = info.avatar;
          refs.barAvatar.alt = info.name || '';
          if (avatarBox) avatarBox.hidden = false;
        } else if (refs.barAvatar) {
          refs.barAvatar.removeAttribute('src');
          refs.barAvatar.alt = '';
          if (avatarBox) avatarBox.hidden = true;
        }
        root.classList.toggle('is-system', !!info.system);
      }
      function showLine() {
        var line = lines[index] || { speaker: 'system', text: '' };
        applySpeaker(line.speaker);
        if (refs.barText) {
          recordLine(line.speaker, line.text, 'bar');
          startReveal(refs.barText, line.text);
        }
        if (refs.barProgress) refs.barProgress.textContent = (index + 1) + ' / ' + lines.length;
      }
      function advance() {
        if (closed) return;
        if (reveal && !reveal.done) {
          finishReveal();
          return;
        }
        if (index + 1 < lines.length) {
          index += 1;
          showLine();
        } else {
          finish();
        }
      }
      setActiveOverlay({
        kind: 'bar',
        element: root,
        advance: advance,
        skip: finish
      });
      showLine();
    });
  }

  function showArchivePanel() {
    var root = refs.archive;
    if (!root) return Promise.resolve();
    var archive = D.archive;
    var samples = archive.samples.map(function (sample) {
      var charData = D.characters[sample.id];
      return '<div class="ch1-archive-sample">' +
        '<div class="ch1-archive-sample-portrait"><img src="' + escapeHtml(charData.model) + '" alt=""></div>' +
        '<p class="ch1-archive-sample-code">' + escapeHtml(sample.label) + '</p>' +
        '<p class="ch1-archive-sample-name">' + escapeHtml(sample.name) + '</p>' +
        '<p class="ch1-archive-sample-meta">' + escapeHtml(sample.meta) + '</p>' +
        '</div>';
    }).join('');
    var enemy = archive.enemy;
    var enemyData = D.characters[enemy.id];
    var fields = archive.fields.map(function (field) {
      return '<div class="ch1-archive-field"><span>' + escapeHtml(field.label) + '</span><b>' + escapeHtml(field.value) + '</b></div>';
    }).join('');
    root.innerHTML = '<div class="ch1-archive-frame">' +
      '<header class="ch1-archive-head"><p class="ch1-kicker">' + escapeHtml(archive.kicker) + '</p>' +
      '<h2>' + escapeHtml(archive.title) + '</h2>' +
      '<p class="ch1-archive-sub">' + escapeHtml(archive.titleEn) + '</p>' +
      '<p class="ch1-archive-intro">' + escapeHtml(archive.intro) + '</p></header>' +
      '<div class="ch1-archive-samples">' + samples +
      '<div class="ch1-archive-sample ch1-archive-sample--enemy"><div class="ch1-archive-sample-portrait"><img src="' + escapeHtml(enemyData.model) + '" alt=""></div>' +
      '<p class="ch1-archive-sample-code">' + escapeHtml(enemy.label) + '</p><p class="ch1-archive-sample-name">' + escapeHtml(enemy.name) + '</p>' +
      '<p class="ch1-archive-sample-meta">' + escapeHtml(enemy.meta) + '</p></div></div>' +
      '<div class="ch1-archive-fields">' + fields + '</div>' +
      '<div class="ch1-archive-foot"><p>档案屏保持开启。所有字段来自本次已记录的推演数据。</p>' +
      '<button id="ch1ArchiveContinue" class="ch1-btn ch1-btn--primary" type="button">阅读完毕 · 继续</button></div>' +
      '</div>';
    root.hidden = false;
    return new Promise(function (resolve) {
      var closed = false;
      function finish() {
        if (closed) return;
        closed = true;
        closeActiveOverlay();
        resolve(true);
      }
      var button = $('ch1ArchiveContinue');
      if (button) button.addEventListener('click', finish);
      setActiveOverlay({
        kind: 'archive',
        element: root,
        advance: finish,
        skip: null
      });
      if (button) button.focus({ preventScroll: true });
    });
  }

  function showEndingOverlay() {
    if (!refs.ending) return;
    var character = run && D.characters[run.characterId];
    var copy = refs.endingCopy;
    if (copy) {
      copy.innerHTML = '';
      var p1 = document.createElement('p');
      p1.textContent = '你以「' + (character ? character.name : '侦探') + '」的视角完成了第一组推演。';
      var p2 = document.createElement('p');
      p2.textContent = '四名侦探与污身，均属于同一组被生成、观察和反复模拟的样本。';
      var p3 = document.createElement('p');
      p3.textContent = '背景档案：未写入 · 记忆模块：最小化 · 自我怀疑已超出初始提纲。';
      var p4 = document.createElement('p');
      p4.textContent = '本章结局尚未完成：门后仍是没有写完的稿纸。';
      copy.appendChild(p1); copy.appendChild(p2); copy.appendChild(p3); copy.appendChild(p4);
    }
    refs.ending.hidden = false;
    if (refs.endingReturn) refs.endingReturn.focus({ preventScroll: true });
  }

  /* ---------- Character selection ---------- */
  function selectionFinish(characterId, shouldNavigate) {
    if (!selection) return;
    var resolver = selection.resolve;
    selection = null;
    setHidden(refs.select, true);
    blurActiveElement();
    if (resolver) resolver(characterId);
    if (shouldNavigate) GL.Router.navigate('chapters');
  }

  function chooseCharacter() {
    return new Promise(function (resolve) {
      selection = { selectedId: null, resolve: resolve };
      var prior = GL.Progress && GL.Progress.getChapterOne ? GL.Progress.getChapterOne().selectedCharacter : null;
      if (prior && D.characters[prior]) selection.selectedId = prior;
      buildCharacterCards();
      updateSelectSummary();
      refs.select.hidden = false;
      refs.selectConfirm.disabled = !selection.selectedId;
      if (refs.selectHint) {
        refs.selectHint.textContent = selection.selectedId
          ? '已选择「' + D.characters[selection.selectedId].name + '」的视角。'
          : '选择一名侦探，确认后进入门厅。';
      }
      var target = selection.selectedId
        ? refs.selectConfirm
        : refs.selectGrid.querySelector('.ch1-select-card');
      if (target) target.focus({ preventScroll: true });
    });
  }

  function buildCharacterCards() {
    if (!refs.selectGrid) return;
    refs.selectGrid.innerHTML = '';
    D.selectedOrder.forEach(function (id, index) {
      var character = D.characters[id];
      if (!character) return;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'ch1-select-card';
      card.setAttribute('data-character-id', id);
      card.setAttribute('aria-pressed', String(selection && selection.selectedId === id));
      if (selection && selection.selectedId === id) card.classList.add('is-selected');
      card.innerHTML =
        '<span class="ch1-select-card-bg" aria-hidden="true"></span>' +
        '<span class="ch1-select-card-index">0' + (index + 1) + ' / ' + escapeHtml(character.programId) + '</span>' +
        '<span class="ch1-select-card-portrait"><img src="' + escapeHtml(character.model) + '" alt="' + escapeHtml(character.name) + ' 立绘"></span>' +
        '<span class="ch1-select-card-copy">' +
          '<span class="ch1-select-card-role">' + escapeHtml(character.roleFull) + '</span>' +
          '<strong>' + escapeHtml(character.name) + '</strong>' +
          '<span class="ch1-select-card-line">' + escapeHtml(character.cardLine) + '</span>' +
          '<span class="ch1-select-card-perspective">' + escapeHtml(character.perspective) + '</span>' +
        '</span>';
      card.addEventListener('click', function () {
        if (!selection) return;
        selection.selectedId = id;
        Array.prototype.forEach.call(refs.selectGrid.querySelectorAll('.ch1-select-card'), function (node) {
          var selected = node.getAttribute('data-character-id') === id;
          node.classList.toggle('is-selected', selected);
          node.setAttribute('aria-pressed', String(selected));
        });
        updateSelectSummary();
        refs.selectConfirm.disabled = false;
        if (refs.selectHint) refs.selectHint.textContent = '已选择「' + character.name + '」的视角。';
      });
      card.addEventListener('dblclick', function () {
        selectionFinish(id, false);
      });
      refs.selectGrid.appendChild(card);
    });
  }

  function updateSelectSummary() {
    if (!refs.selectHint) return;
    if (!selection || !selection.selectedId) {
      refs.selectHint.textContent = '选择一名侦探，确认后进入门厅。';
      return;
    }
    var character = D.characters[selection.selectedId];
    refs.selectHint.textContent = '已选择「' + character.name + '」：' + character.perspective + '。其余三人将作为人机队友留在山庄内。';
  }

  function selectionBack() {
    if (!selection) return;
    busy = true;
    selectionFinish(null, true);
  }

  /* ---------- Loading and chapter flow ---------- */
  function resetUiForEntry() {
    phase = 'idle';
    busy = false;
    paused = false;
    historyOpen = false;
    activeOverlay = null;
    selection = null;
    clearReveal();
    stopInputs();
    hideAllOverlaysAndHud();
    historyEntries = [];
    run = null;
    runChaseState = null;
    world = null;
    missingAssets = [];
    currentObjectiveKind = 'clue';
    lastPromptText = '';
    lastRoomText = '';
  }

  function hideAllOverlaysAndHud() {
    if (refs.hud) refs.hud.hidden = true;
    if (refs.loading) refs.loading.hidden = true;
    if (refs.select) refs.select.hidden = true;
    if (refs.cutscene) refs.cutscene.hidden = true;
    if (refs.stage) refs.stage.hidden = true;
    if (refs.bar) refs.bar.hidden = true;
    if (refs.archive) refs.archive.hidden = true;
    if (refs.pause) refs.pause.hidden = true;
    if (refs.history) refs.history.hidden = true;
    if (refs.ending) refs.ending.hidden = true;
    if (refs.chaseHud) refs.chaseHud.hidden = true;
    if (refs.prompt) refs.prompt.hidden = true;
  }

  function startChapterFlow() {
    var token = ++runToken;
    return (async function () {
      try {
        refreshKeysFor();
        showLoading('正在校验山庄手稿…');
        await preloadAssets(token);
        if (!isAlive(token)) return;
        if (missingAssets.length) console.warn('[GreyLamp chapter-one] missing assets:', missingAssets);
        GL.Progress.beginChapterOne();
        phase = 'intro';
        busy = true;
        hideLoading();
        await showCutscene('c01');
        if (!isAlive(token)) return;
        phase = 'select';
        var characterId = await chooseCharacter();
        if (!isAlive(token) || !characterId) return;
        run = createRunState(characterId);
        GL.Progress.selectChapterOneCharacter(characterId);
        phase = 'intro';
        busy = true;
        await showCutscene('c02');
        if (!isAlive(token)) return;
        await showStageDialogue({
          bg: 'c02',
          context: '门厅 · 没有来处的集合',
          lines: buildOpeningLines(characterId)
        });
        if (!isAlive(token)) return;
        await showCutscene('c03');
        if (!isAlive(token)) return;
        await setupMap(characterId, token);
        if (!isAlive(token)) return;
        await runExplorationScript(token);
      } catch (error) {
        console.error('[GreyLamp chapter-one] flow error', error);
        phase = 'idle';
        busy = false;
        if (refs.loadingText) refs.loadingText.textContent = '章节载入遇到错误，请返回章节地图后重试。';
      }
    })();
  }

  function buildOpeningLines(characterId) {
    var character = D.characters[characterId];
    return [
      { speaker: 'narrator', text: '门厅里，四名侦探交换着各自的异常。' },
      { speaker: characterId, text: character.openingLine },
      { speaker: 'ink', text: '欢迎来到灰灯山庄。' },
      { speaker: 'ink', text: '赏金、期限、档案、定稿规则，均已写入本章。' },
      { speaker: 'fengyi', text: '谁邀请我们来的？' },
      { speaker: 'ink', text: '神秘人 INK。' },
      { speaker: 'su', text: 'INK 不是你吗？' },
      { speaker: 'ink', text: '稿纸上写着，我是山庄账房。' },
      { speaker: 'ink', text: '稿纸上没有这一条。请不要询问未列出的背景。' }
    ];
  }

  function buildObserverLines() {
    var character = D.characters[run.characterId];
    var lines = [
      { speaker: 'observer', text: '我不是作者。我是负责运行这组草稿的推演系统。' }
    ];
    (D.dialogues.observerCommon || []).forEach(function (line) { lines.push(line); });
    lines.push({ speaker: run.characterId, text: character.observerQuestion });
    lines.push({ speaker: 'observer', text: character.observerReply });
    lines.push({ speaker: 'observer', text: '你们此刻的怀疑，不在最初的提纲里。' });
    lines.push({ speaker: 'observer', text: '这是本次推演中首次稳定出现的越界变量。' });
    return lines;
  }

  async function setupMap(characterId, token) {
    if (!isAlive(token)) return;
    phase = 'loading';
    busy = true;
    showLoading('正在展开山庄手稿…');
    await new Promise(function (resolve) { window.setTimeout(resolve, 24); });
    if (!isAlive(token)) return;
    world = new GL.ChapterOneWorld({
      canvas: refs.canvas,
      data: D.map,
      chapter: D,
      images: images,
      selectedId: characterId
    });
    world.setCustomVisibility({ clue_fengyi: true, clue_laoji: true });
    var npcs = (D.map.npcOrder || []).filter(function (id) { return id !== characterId; }).map(function (id) {
      var character = D.characters[id];
      return { id: id, x: character.npcPosition.x, y: character.npcPosition.y, facing: 1 };
    });
    world.setNpcs(npcs);
    world.buildBackground();
    world.teleport(D.map.playerSpawn.x, D.map.playerSpawn.y, true);
    refs.hud.hidden = false;
    refs.prompt.hidden = true;
    updateControlsHint();
    hideLoading();
    phase = 'exploring';
    busy = false;
    paused = false;
    historyOpen = false;
    updateObjective();
    startLoop();
  }

  /* ---------- Objective / targets ---------- */
  function objectiveInfo(kind) {
    var character = run ? D.characters[run.characterId] : null;
    if (kind === 'clue') {
      return {
        title: '调查你视角里的异常',
        text: character ? '在「' + character.clueLabel + '」附近寻找不属于“现在”的痕迹。' : '寻找不属于现在的痕迹。',
        targetId: character ? character.clueTargetId : null
      };
    }
    if (kind === 'disk') {
      return { title: '取得初始 U 盘', text: '前往旧档案室，调查档案机。', targetId: 'archive_terminal' };
    }
    if (kind === 'verify') {
      return { title: '前往校验室', text: '把初始 U 盘送入校验终端。', targetId: 'verify_terminal' };
    }
    if (kind === 'chase') {
      return { title: '推演对抗', text: '在污身追击下坚持 18 秒，等待校验回传。', targetId: null };
    }
    if (kind === 'archive') {
      return { title: '调查隐藏档案终端', text: '校验完成后，中央档案厅出现了新的权限设备。', targetId: 'hidden_terminal' };
    }
    return { title: '尝试离开山庄', text: '返回门厅，尝试打开山庄正门。', targetId: 'main_door' };
  }

  function nextObjectiveKind() {
    if (!run) return 'clue';
    if (phase === 'chase') return 'chase';
    if (!run.clueFound) return 'clue';
    if (!run.diskHeld) return 'disk';
    if (!run.chaseDone) return 'verify';
    if (!run.observerSeen) return 'archive';
    return 'exit';
  }

  function updateObjective(forcedKind) {
    if (!run) return;
    var kind = forcedKind || nextObjectiveKind();
    currentObjectiveKind = kind;
    var info = objectiveInfo(kind);
    if (refs.objectiveTitle) refs.objectiveTitle.textContent = info.title;
    if (refs.objectiveText) refs.objectiveText.textContent = info.text;
    refreshTargets(info.targetId, kind);
  }

  function refreshTargets(targetId, kind) {
    if (!world) return;
    if (kind === 'chase') {
      world.setTargets([]);
      return;
    }
    var targets = [];
    var character = run ? D.characters[run.characterId] : null;
    Object.keys(D.map.interactiveObjects || {}).forEach(function (id) {
      var obj = D.map.interactiveObjects[id];
      if (!obj) return;
      if ((id === 'clue_fengyi' || id === 'clue_lu' || id === 'clue_laoji') && (!character || character.clueTargetId !== id)) {
        return;
      }
      var label = obj.label;
      if (id === 'archive_terminal' && character && character.id === 'su' && !run.clueFound) label = '调查 档案机';
      targets.push({
        id: id,
        x: obj.x,
        y: obj.y,
        radius: obj.radius,
        label: label,
        available: true,
        marker: id === targetId,
        markerY: obj.y - 170
      });
    });
    world.npcs.forEach(function (npc) {
      var charData = D.characters[npc.id];
      if (!charData) return;
      targets.push({
        id: 'npc:' + npc.id,
        npc: true,
        npcId: npc.id,
        x: npc.x,
        y: npc.y,
        radius: 165,
        label: '交谈 · ' + charData.name,
        available: true,
        marker: false,
        markerY: npc.y - 390
      });
    });
    world.setTargets(targets);
  }

  async function showHint(text) {
    busy = true;
    stopInputs();
    hidePrompt();
    if (world) world.setInput(0, 0);
    await showBottomDialogue([{ speaker: 'system', text: text }]);
    busy = false;
  }

  async function handleInteract() {
    if (!active || !world || phase !== 'exploring' || busy || paused || historyOpen || activeOverlay) return;
    var target = world.getNearestTarget(world.player.x, world.player.y);
    if (!target) return;
    if (target.npc && target.npcId) {
      var npcChar = D.characters[target.npcId];
      if (!npcChar) return;
      busy = true;
      stopInputs();
      hidePrompt();
      world.setInput(0, 0);
      await showBottomDialogue(npcChar.npcLines || []);
      if (!active) return;
      busy = false;
      return;
    }
    var id = target.id;
    var character = run.characterId ? D.characters[run.characterId] : null;
    if (!character) return;

    if (id === character.clueTargetId && !run.clueFound) {
      signalMilestone('clue');
      return;
    }
    if (id === 'archive_terminal') {
      if (!run.clueFound) { await showHint(D.hints.clueFirst); return; }
      if (!run.diskHeld) { signalMilestone('disk'); return; }
      await showHint('初始 U 盘已取得。下一站是校验室。');
      return;
    }
    if (id === 'verify_terminal') {
      if (!run.clueFound || !run.diskHeld) {
        await showHint(!run.clueFound ? D.hints.clueFirst : D.hints.verifyLocked);
        return;
      }
      signalMilestone('verify');
      return;
    }
    if (id === 'hidden_terminal') {
      if (run.chaseDone && !run.observerSeen) { signalMilestone('archive'); return; }
      await showHint(run.observerSeen ? '档案已经读完了。回门厅尝试打开正门。' : D.hints.hiddenLocked);
      return;
    }
    if (id === 'main_door') {
      if (run.observerSeen) { signalMilestone('exit'); return; }
      await showHint(!run.chaseDone ? D.hints.doorLocked : D.hints.doorNeedArchive);
      return;
    }
    if (id === character.clueTargetId) {
      await showHint('这条线索已经记录在案。完成本章后可以更换视角再看。');
      return;
    }
    await showHint(D.hints.noTarget);
  }

  /* ---------- Chase ---------- */
  function setupChaseHud() {
    if (refs.chaseHud) refs.chaseHud.hidden = false;
    if (refs.stunKey) refs.stunKey.textContent = GL.Settings.formatBinding ? GL.Settings.formatBinding('boardOrAction') : 'Space / F';
    updateChaseHud();
  }

  function updateChaseHud() {
    if (!runChaseState) return;
    if (refs.chaseTimer) refs.chaseTimer.textContent = Math.max(0, runChaseState.timer).toFixed(1) + 's';
    var percent = clamp(runChaseState.stability / D.chase.maxStability, 0, 1) * 100;
    if (refs.stabilityFill) refs.stabilityFill.style.width = percent + '%';
    if (refs.stabilityText) refs.stabilityText.textContent = String(Math.round(runChaseState.stability));
    if (refs.stunState) {
      if (world && world.time < (runChaseState.stunCooldownUntil || 0)) {
        refs.stunState.textContent = '冷却 ' + Math.max(0, runChaseState.stunCooldownUntil - world.time).toFixed(1) + 's';
      } else if (world && world.isKillerStunned()) {
        refs.stunState.textContent = '牵制中';
      } else {
        refs.stunState.textContent = '就绪';
      }
    }
  }

  function flashDamage() {
    if (!refs.damageFlash) return;
    refs.damageFlash.classList.remove('is-hit');
    void refs.damageFlash.offsetWidth;
    refs.damageFlash.classList.add('is-hit');
    window.setTimeout(function () {
      if (refs.damageFlash) refs.damageFlash.classList.remove('is-hit');
    }, 380);
  }

  function tryStun() {
    if (!active || !world || phase !== 'chase' || busy || paused || historyOpen || !runChaseState || runChaseState.ended) return;
    if (!world.killer) return;
    if (world.time < (runChaseState.stunCooldownUntil || 0)) return;
    var dx = world.killer.x - world.player.x;
    var dy = world.killer.y - world.player.y;
    if (Math.sqrt(dx * dx + dy * dy) > D.chase.stunRange) {
      if (refs.stunState) refs.stunState.textContent = '距离太远';
      return;
    }
    world.stunKiller(D.chase.stunSeconds);
    runChaseState.stunCooldownUntil = world.time + D.chase.stunCooldown;
    updateChaseHud();
  }

  function endChase(result) {
    if (!runChaseState || runChaseState.ended) return;
    runChaseState.ended = true;
    runChaseState.result = result;
    busy = true;
    stopInputs();
    hidePrompt();
    if (world) world.setInput(0, 0);
    if (refs.chaseHud) refs.chaseHud.hidden = true;
    var resolver = runChaseState.resolve;
    runChaseState.resolve = null;
    if (resolver) resolver(result);
  }

  function updateChase(dt) {
    if (!runChaseState || runChaseState.ended || !world) return;
    runChaseState.timer -= dt;
    if (world.time >= runChaseState.invulnUntil) {
      var dx = world.killer ? world.killer.x - world.player.x : Infinity;
      var dy = world.killer ? world.killer.y - world.player.y : Infinity;
      if (dx * dx + dy * dy <= D.chase.contactDistance * D.chase.contactDistance) {
        runChaseState.stability = Math.max(0, runChaseState.stability - D.chase.hitDamage);
        runChaseState.invulnUntil = world.time + D.chase.hitInvulnerability;
        flashDamage();
        if (runChaseState.stability <= 0) {
          updateChaseHud();
          endChase('caught');
          return;
        }
        playChapterRoar('hit');
      }
    }
    if (runChaseState.timer <= 0) {
      runChaseState.timer = 0;
      updateChaseHud();
      endChase('survived');
      return;
    }
    updateChaseHud();
  }

  async function playChaseSequence(token) {
    busy = true;
    stopInputs();
    setChapterAudioMood('chase');
    await showCutscene('c04');
    if (!isAlive(token)) return 'aborted';
    busy = true;
    world.startChase(D.map.chaseStart.killer, D.map.chaseStart.player);
    playChapterRoar('spawn');
    world.setInput(0, 0);
    runChaseState = {
      timer: D.chase.duration,
      stability: D.chase.maxStability,
      invulnUntil: world.time + D.chase.startGrace,
      stunCooldownUntil: 0,
      ended: false,
      resolve: null,
      result: null
    };
    phase = 'chase';
    busy = false;
    paused = false;
    historyOpen = false;
    currentObjectiveKind = 'chase';
    updateObjective('chase');
    setupChaseHud();
    var result = await new Promise(function (resolve) { runChaseState.resolve = resolve; });
    if (!isAlive(token)) return 'aborted';
    busy = true;
    if (result === 'caught') {
      playChapterRoar('caught');
      await showCutscene('c09');
      if (!isAlive(token)) return 'aborted';
    }
    // 说明建议：C09→C10 不硬切胜利音乐。先让追击曲淡出，C10 保持短暂静音，
    // 回滚完成后再把探索曲从 2.5 秒淡入。
    setChapterAudioMood('silence');
    await showCutscene('c10', { lines: result === 'caught' ? D.cutscenes.c10.lines : D.cutscenes.c10.surviveLines });
    if (!isAlive(token)) return 'aborted';
    setChapterAudioMood('calm');
    world.stopChase();
    world.teleport(D.map.afterChaseSpawn.x, D.map.afterChaseSpawn.y, true);
    world.setInput(0, 0);
    run.chaseDone = true;
    run.chaseResult = result;
    GL.Progress.setChapterOneResult(result === 'caught' ? 'killer_win' : 'detective_win');
    if (refs.chaseHud) refs.chaseHud.hidden = true;
    runChaseState = null;
    phase = 'exploring';
    busy = false;
    paused = false;
    updateObjective('archive');
    return result;
  }

  /* ---------- Exploration script ---------- */
  async function runExplorationScript(token) {
    await waitMilestone('clue');
    if (!isAlive(token)) return;
    var character = D.characters[run.characterId];
    await showCutscene(character.clueCutscene);
    if (!isAlive(token)) return;
    var clueLines = [{ speaker: run.characterId, text: character.clueFollowUp }];
    if (run.characterId === 'su') clueLines.push({ speaker: 'system', text: '初始 U 盘已复制。校验端口位于校验室。' });
    await showBottomDialogue(clueLines);
    if (!isAlive(token)) return;
    run.clueFound = true;
    GL.Progress.markChapterOneClue(run.characterId);
    if (run.characterId === 'su') run.diskHeld = true;
    busy = false;
    updateObjective();
    if (!run.diskHeld) {
      await waitMilestone('disk');
      if (!isAlive(token)) return;
      await showBottomDialogue([{ speaker: 'system', text: '初始 U 盘已取得。校验端口位于校验室。' }]);
      if (!isAlive(token)) return;
      run.diskHeld = true;
      busy = false;
      updateObjective();
    }
    await waitMilestone('verify');
    if (!isAlive(token)) return;
    GL.Progress.markChapterOneFlag('worldClueSeen', true);
    var chaseResult = await playChaseSequence(token);
    if (!isAlive(token) || chaseResult === 'aborted') return;
    await waitMilestone('archive');
    if (!isAlive(token)) return;
    await showCutscene('c11');
    if (!isAlive(token)) return;
    run.archiveSeen = true;
    GL.Progress.markChapterOneFlag('archiveSeen', true);
    await showArchivePanel();
    if (!isAlive(token)) return;
    await showStageDialogue({
      bg: 'c11',
      context: '第一组对抗样本 · 队友反应',
      lines: D.dialogues.archiveReactions
    });
    if (!isAlive(token)) return;
    await showStageDialogue({
      bg: 'c11',
      context: '观测系统',
      lines: buildObserverLines()
    });
    if (!isAlive(token)) return;
    run.observerSeen = true;
    GL.Progress.markChapterOneFlag('observerSeen', true);
    busy = false;
    phase = 'exploring';
    updateObjective('exit');
    await waitMilestone('exit');
    if (!isAlive(token)) return;
    await showCutscene('c12');
    if (!isAlive(token)) return;
    await showStageDialogue({
      bg: 'c12',
      context: '门厅 · 未完成的出口',
      lines: [{ speaker: run.characterId, text: character.endingLine }]
    });
    if (!isAlive(token)) return;
    run.endingSeen = true;
    GL.Progress.markChapterOneFlag('endingSeen', true);
    GL.Progress.completeChapterOne();
    phase = 'ending';
    busy = true;
    paused = false;
    historyOpen = false;
    stopInputs();
    if (refs.hud) refs.hud.hidden = true;
    if (refs.prompt) refs.prompt.hidden = true;
    if (refs.chaseHud) refs.chaseHud.hidden = true;
    showEndingOverlay();
  }

  /* ---------- HUD helpers ---------- */
  function hidePrompt() {
    if (refs.prompt) refs.prompt.hidden = true;
    lastPromptText = '';
  }

  function updatePrompt(force) {
    if (!refs.prompt) return;
    if (!gameplayActive() || phase === 'chase') {
      if (!refs.prompt.hidden) refs.prompt.hidden = true;
      return;
    }
    var target = world.getNearestTarget(world.player.x, world.player.y);
    if (!target) {
      if (!refs.prompt.hidden) refs.prompt.hidden = true;
      return;
    }
    var keyLabel = GL.Settings.formatBinding ? GL.Settings.formatBinding('interact') : 'E';
    var text = keyLabel + '\u0000' + target.label;
    if (force || text !== lastPromptText) {
      lastPromptText = text;
      if (refs.promptKey) refs.promptKey.textContent = keyLabel;
      if (refs.promptText) refs.promptText.textContent = target.label;
      refs.prompt.hidden = false;
    }
  }

  function updateRoomLabel(force) {
    if (!world || !refs.roomLabel) return;
    var zone = world.getRoomAt(world.player.x, world.player.y);
    var label = zone ? zone.label : '未知区域';
    if (force || label !== lastRoomText) {
      lastRoomText = label;
      refs.roomLabel.textContent = label;
    }
  }

  /* ---------- Pause / history ---------- */
  function openPause() {
    if (!active || !world || busy || paused || historyOpen || activeOverlay) return;
    if (phase !== 'exploring' && phase !== 'chase') return;
    paused = true;
    stopInputs();
    if (world) world.setInput(0, 0);
    hidePrompt();
    setChapterAudioDuck(true);
    refs.pause.hidden = false;
    if (refs.pauseResume) refs.pauseResume.focus({ preventScroll: true });
  }

  function closePause() {
    if (!paused) return;
    paused = false;
    refs.pause.hidden = true;
    setChapterAudioDuck(false);
    blurActiveElement();
  }

  function openHistory() {
    if (!active || busy || historyOpen || activeOverlay) return;
    if (paused) closePause();
    historyOpen = true;
    stopInputs();
    if (world) world.setInput(0, 0);
    hidePrompt();
    setChapterAudioDuck(true);
    if (!refs.historyList) return;
    refs.historyList.innerHTML = '';
    if (!historyEntries.length) {
      var empty = document.createElement('p');
      empty.className = 'ch1-history-empty';
      empty.textContent = '尚未记录任何对白。';
      refs.historyList.appendChild(empty);
    } else {
      historyEntries.forEach(function (entry) {
        var row = document.createElement('div');
        row.className = 'ch1-history-row';
        var speaker = document.createElement('span');
        speaker.className = 'ch1-history-speaker';
        speaker.textContent = entry.speaker;
        var text = document.createElement('p');
        text.className = 'ch1-history-text';
        text.textContent = entry.text;
        row.appendChild(speaker);
        row.appendChild(text);
        refs.historyList.appendChild(row);
      });
    }
    refs.history.hidden = false;
    refs.historyList.scrollTop = refs.historyList.scrollHeight;
    if (refs.historyClose) refs.historyClose.focus({ preventScroll: true });
  }

  function closeHistory() {
    if (!historyOpen) return;
    historyOpen = false;
    refs.history.hidden = true;
    setChapterAudioDuck(false);
    blurActiveElement();
  }

  function openPauseOrHistoryForLeave() {
    // Kept for clarity: pause/history are closed by leaveUi.
  }

  /* ---------- Input ---------- */
  function onKeyDown(event) {
    if (!active) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var code = event.code || event.key;
    var target = event.target;
    if (target && target.tagName && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
    var isEscape = code === 'Escape' || event.key === 'Escape' || keyIsAction('cancel', code);

    if (activeOverlay && activeOverlay.advance) {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
        if (typeof activeOverlay.skip === 'function') activeOverlay.skip();
        return;
      }
      var focused = document.activeElement;
      var nativeButton = focused && focused.tagName === 'BUTTON' && activeOverlay.element &&
        activeOverlay.element.contains(focused);
      var confirmKey = code === 'Enter' || code === 'Space' || event.key === 'Enter' || event.key === ' ';
      var confirm = confirmKey || code === 'KeyE' || keyIsAction('interact', code);
      if (confirm) {
        event.preventDefault();
        event.stopPropagation();
        if (nativeButton && confirmKey && activeOverlay.skip && (focused.id === 'ch1CutsceneSkip' || focused.id === 'ch1StageSkip')) {
          activeOverlay.skip();
        } else {
          activeOverlay.advance();
        }
      }
      return;
    }

    if (phase === 'select' && selection) {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
        selectionBack();
      }
      return;
    }
    if (phase === 'ending') {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
        GL.Router.navigate('chapters');
      }
      return;
    }
    if (historyOpen) {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
        closeHistory();
      }
      return;
    }
    if (paused) {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
        closePause();
      }
      return;
    }
    if (phase === 'loading' || phase === 'intro' || busy) {
      if (isEscape) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (phase !== 'exploring' && phase !== 'chase') return;

    if (isEscape) {
      event.preventDefault();
      event.stopPropagation();
      openPause();
      return;
    }
    var movement = keyIsAction('moveUp', code) || keyIsAction('moveDown', code) ||
      keyIsAction('moveLeft', code) || keyIsAction('moveRight', code);
    if (movement) {
      event.preventDefault();
      event.stopPropagation();
      keysDown[code] = true;
      return;
    }
    if (code === 'KeyH' && !event.repeat) {
      // H is a convenience shortcut for the log while exploring.
      event.preventDefault();
      event.stopPropagation();
      openHistory();
      return;
    }
    if (!event.repeat && (keyIsAction('interact', code) || code === 'KeyE')) {
      if (phase === 'exploring') {
        event.preventDefault();
        event.stopPropagation();
        handleInteract();
      } else if (phase === 'chase') {
        event.preventDefault();
        event.stopPropagation();
        tryStun();
      }
      return;
    }
    if (phase === 'chase' && !event.repeat && keyIsAction('boardOrAction', code)) {
      event.preventDefault();
      event.stopPropagation();
      tryStun();
    }
  }

  function onKeyUp(event) {
    var code = event.code || event.key;
    if (keysDown[code]) delete keysDown[code];
  }

  function onBlur() {
    stopInputs();
  }

  function movementVector() {
    var x = 0;
    var y = 0;
    if (keyIsDown('moveLeft')) x -= 1;
    if (keyIsDown('moveRight')) x += 1;
    if (keyIsDown('moveUp')) y -= 1;
    if (keyIsDown('moveDown')) y += 1;
    x += touchInput.x;
    y += touchInput.y;
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  function keyIsDown(action) {
    var list = keysFor[action] || [];
    for (var i = 0; i < list.length; i += 1) {
      if (keysDown[list[i]]) return true;
    }
    return false;
  }

  /* ---------- Touch joystick ---------- */
  function updateJoystick(event) {
    if (!refs.joy || joystick.pointerId !== event.pointerId) return;
    var rect = refs.joy.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var dx = event.clientX - cx;
    var dy = event.clientY - cy;
    var max = Math.max(24, rect.width * 0.32);
    var length = Math.sqrt(dx * dx + dy * dy);
    if (length > max) { dx *= max / length; dy *= max / length; }
    touchInput.x = clamp(dx / max, -1, 1);
    touchInput.y = clamp(dy / max, -1, 1);
    if (refs.joyKnob) {
      refs.joyKnob.style.transform = 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + dy.toFixed(1) + 'px))';
    }
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', function () {
      if (active && world) {
        world.resize();
        world.snapCamera();
      }
    });

    if (refs.cutscene) {
      refs.cutscene.addEventListener('click', function (event) {
        if (!activeOverlay || activeOverlay.kind !== 'cutscene') return;
        if (event.target && event.target.closest('#ch1CutsceneSkip')) {
          activeOverlay.skip();
          return;
        }
        activeOverlay.advance();
      });
    }
    if (refs.stage) {
      refs.stage.addEventListener('click', function (event) {
        if (!activeOverlay || activeOverlay.kind !== 'stage') return;
        if (event.target && event.target.closest('#ch1StageSkip')) {
          activeOverlay.skip();
          return;
        }
        activeOverlay.advance();
      });
    }
    if (refs.bar) {
      refs.bar.addEventListener('click', function (event) {
        if (!activeOverlay || activeOverlay.kind !== 'bar') return;
        activeOverlay.advance();
      });
    }
    if (refs.selectGrid) {
      refs.selectGrid.addEventListener('keydown', function (event) {
        if (!selection) return;
        if (event.code === 'Enter' || event.code === 'Space') {
          // Let the button activate itself; double click is handled separately.
        }
      });
    }
    if (refs.selectConfirm) {
      refs.selectConfirm.addEventListener('click', function () {
        if (!selection || !selection.selectedId) return;
        selectionFinish(selection.selectedId, false);
      });
    }
    if (refs.selectBack) {
      refs.selectBack.addEventListener('click', selectionBack);
    }
    if (refs.pauseBtn) refs.pauseBtn.addEventListener('click', openPause);
    if (refs.historyBtn) refs.historyBtn.addEventListener('click', function () {
      if (!busy && !paused && !historyOpen) openHistory();
    });
    if (refs.pauseResume) refs.pauseResume.addEventListener('click', closePause);
    if (refs.pauseHistory) refs.pauseHistory.addEventListener('click', function () {
      closePause();
      openHistory();
    });
    if (refs.pauseReturn) refs.pauseReturn.addEventListener('click', function () {
      GL.Router.navigate('chapters');
    });
    if (refs.historyClose) refs.historyClose.addEventListener('click', closeHistory);
    if (refs.endingReturn) refs.endingReturn.addEventListener('click', function () {
      GL.Router.navigate('chapters');
    });

    if (refs.touchAction) {
      refs.touchAction.addEventListener('click', function () {
        if (phase === 'chase') tryStun();
        else if (phase === 'exploring') handleInteract();
      });
    }
    if (refs.joy) {
      refs.joy.addEventListener('pointerdown', function (event) {
        if (joystick.pointerId != null) return;
        joystick.pointerId = event.pointerId;
        if (refs.joy.setPointerCapture) refs.joy.setPointerCapture(event.pointerId);
        updateJoystick(event);
        event.preventDefault();
      });
      refs.joy.addEventListener('pointermove', function (event) {
        if (joystick.pointerId !== event.pointerId) return;
        updateJoystick(event);
        event.preventDefault();
      });
      function endJoy(event) {
        if (joystick.pointerId !== event.pointerId) return;
        joystick.pointerId = null;
        touchInput.x = 0;
        touchInput.y = 0;
        if (refs.joyKnob) refs.joyKnob.style.transform = 'translate(-50%, -50%)';
      }
      refs.joy.addEventListener('pointerup', endJoy);
      refs.joy.addEventListener('pointercancel', endJoy);
    }
  }

  /* ---------- Main loop ---------- */
  function startLoop() {
    if (loopId) return;
    lastFrameTs = 0;
    minimapClock = 0;
    loopId = window.requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (loopId) window.cancelAnimationFrame(loopId);
    loopId = 0;
    lastFrameTs = 0;
  }

  function frame(timestamp) {
    if (!active || !world) { loopId = 0; return; }
    if (!lastFrameTs) lastFrameTs = timestamp;
    var dt = Math.min(0.05, Math.max(0, (timestamp - lastFrameTs) / 1000));
    lastFrameTs = timestamp;
    var canUpdate = gameplayActive();
    if (canUpdate) {
      var input = movementVector();
      world.setInput(input.x, input.y);
      world.update(dt);
      if (phase === 'chase') updateChase(dt);
      updatePrompt(false);
      updateRoomLabel(false);
      minimapClock += dt;
      if (minimapClock >= 0.1) {
        minimapClock = 0;
        world.drawMinimap(refs.minimap);
      }
    } else if (world) {
      world.setInput(0, 0);
    }
    world.draw();
    loopId = window.requestAnimationFrame(frame);
  }

  /* ---------- Lifecycle ---------- */
  function init() {
    refs = {
      canvas: $('ch1Canvas'),
      hud: $('ch1Hud'),
      loading: $('ch1Loading'),
      loadingBar: $('ch1LoadingBar'),
      loadingText: $('ch1LoadingText'),
      objectiveTitle: $('ch1ObjectiveTitle'),
      objectiveText: $('ch1ObjectiveText'),
      roomLabel: $('ch1RoomLabel'),
      controls: $('ch1Controls'),
      minimap: $('ch1Minimap'),
      prompt: $('ch1Prompt'),
      promptKey: $('ch1PromptKey'),
      promptText: $('ch1PromptText'),
      chaseHud: $('ch1ChaseHud'),
      chaseTimer: $('ch1ChaseTimer'),
      stabilityFill: $('ch1StabilityFill'),
      stabilityText: $('ch1StabilityText'),
      stunKey: $('ch1StunKey'),
      stunState: $('ch1StunState'),
      damageFlash: $('ch1DamageFlash'),
      select: $('ch1Select'),
      selectGrid: $('ch1SelectGrid'),
      selectConfirm: $('ch1SelectConfirm'),
      selectBack: $('ch1SelectBack'),
      selectHint: $('ch1SelectHint'),
      cutscene: $('ch1Cutscene'),
      cutsceneImage: $('ch1CutsceneImage'),
      cutsceneKicker: $('ch1CutsceneKicker'),
      cutsceneTitle: $('ch1CutsceneTitle'),
      cutsceneLine: $('ch1CutsceneLine'),
      cutsceneProgress: $('ch1CutsceneProgress'),
      cutsceneNext: $('ch1CutsceneNext'),
      cutsceneSkip: $('ch1CutsceneSkip'),
      stage: $('ch1Stage'),
      stageBg: $('ch1StageBg'),
      stagePortrait: $('ch1StagePortrait'),
      stageContext: $('ch1StageContext'),
      stageName: $('ch1StageName'),
      stageText: $('ch1StageText'),
      stageProgress: $('ch1StageProgress'),
      stageNext: $('ch1StageNext'),
      stageSkip: $('ch1StageSkip'),
      bar: $('ch1Bar'),
      barAvatar: $('ch1BarAvatar'),
      barName: $('ch1BarName'),
      barTag: $('ch1BarTag'),
      barText: $('ch1BarText'),
      barProgress: $('ch1BarProgress'),
      barNext: $('ch1BarNext'),
      archive: $('ch1Archive'),
      pause: $('ch1Pause'),
      pauseResume: $('ch1PauseResume'),
      pauseHistory: $('ch1PauseHistory'),
      pauseReturn: $('ch1PauseReturn'),
      pauseBtn: $('ch1PauseBtn'),
      history: $('ch1History'),
      historyList: $('ch1HistoryList'),
      historyClose: $('ch1HistoryClose'),
      historyBtn: $('ch1HistoryBtn'),
      ending: $('ch1Ending'),
      endingCopy: $('ch1EndingCopy'),
      endingReturn: $('ch1EndingReturn'),
      touch: $('ch1Touch'),
      joy: $('ch1Joy'),
      joyKnob: $('ch1JoyKnob'),
      touchAction: $('ch1TouchAction')
    };
    bindEvents();
    refreshKeysFor();
  }

  function resetForAbort() {
    clearReveal();
    if (selection) {
      var resolver = selection.resolve;
      selection = null;
      if (resolver) resolver(null);
    }
    if (activeOverlay) {
      var overlay = activeOverlay;
      activeOverlay = null;
      if (typeof overlay.skip === 'function') overlay.skip();
      else if (typeof overlay.advance === 'function') overlay.advance();
    }
    abortMilestones();
    if (refs.pause) refs.pause.hidden = true;
    if (refs.history) refs.history.hidden = true;
    if (refs.select) refs.select.hidden = true;
    if (refs.loading) refs.loading.hidden = true;
    if (refs.hud) refs.hud.hidden = true;
    if (refs.cutscene) refs.cutscene.hidden = true;
    if (refs.stage) refs.stage.hidden = true;
    if (refs.bar) refs.bar.hidden = true;
    if (refs.archive) refs.archive.hidden = true;
    if (refs.ending) refs.ending.hidden = true;
    if (refs.chaseHud) refs.chaseHud.hidden = true;
    if (refs.prompt) refs.prompt.hidden = true;
  }

  var page = {
    title: '第一章 · 生成推演',
    parent: 'chapters',
    init: init,
    enter: function () {
      if (active) return;
      active = true;
      resetUiForEntry();
      if (GL.Audio && GL.Audio.suspend) {
        GL.Audio.suspend();
        audioSuspended = true;
      }
      if (GL.ChapterAudio && GL.ChapterAudio.enter) GL.ChapterAudio.enter();
      startChapterFlow();
    },
    leave: function () {
      if (!active) return;
      active = false;
      runToken += 1;
      stopLoop();
      resetForAbort();
      if (GL.ChapterAudio && GL.ChapterAudio.leave) GL.ChapterAudio.leave();
      if (audioSuspended && GL.Audio && GL.Audio.resume) {
        GL.Audio.resume();
      }
      audioSuspended = false;
      phase = 'idle';
      busy = false;
      paused = false;
      historyOpen = false;
      world = null;
      if (refs.hud) refs.hud.hidden = true;
    }
  };

  GL.Router.define('chapter-one', page);
  GL.chapterOnePage = page;

  /* Test/debug hooks. Keep them side-effect free unless explicitly called. */
  page.debug = {
    state: function () {
      return {
        active: active,
        phase: phase,
        busy: busy,
        paused: paused,
        historyOpen: historyOpen,
        overlay: activeOverlay ? activeOverlay.kind : null,
        selection: selection ? selection.selectedId : null,
        selectedCharacter: run ? run.characterId : null,
        objective: currentObjectiveKind,
        flags: run ? {
          clueFound: run.clueFound,
          diskHeld: run.diskHeld,
          chaseDone: run.chaseDone,
          chaseResult: run.chaseResult,
          archiveSeen: run.archiveSeen,
          observerSeen: run.observerSeen,
          endingSeen: run.endingSeen
        } : null,
        historyLines: historyEntries.length,
        audio: GL.ChapterAudio && GL.ChapterAudio.getState ? GL.ChapterAudio.getState() : null,
        chase: runChaseState ? {
          timer: runChaseState.timer,
          stability: runChaseState.stability,
          ended: runChaseState.ended
        } : null,
        world: world ? world.getState() : null,
        missingAssets: missingAssets.slice()
      };
    },
    skipOverlay: function () {
      if (!activeOverlay) return false;
      if (typeof activeOverlay.skip === 'function') activeOverlay.skip();
      else if (typeof activeOverlay.advance === 'function') activeOverlay.advance();
      return true;
    },
    advanceOverlay: function () {
      if (!activeOverlay || typeof activeOverlay.advance !== 'function') return false;
      activeOverlay.advance();
      return true;
    },
    selectCharacter: function (id) {
      if (phase !== 'select' || !selection || !D.characters[id]) return false;
      var card = refs.selectGrid && refs.selectGrid.querySelector('[data-character-id="' + id + '"]');
      if (card) card.click();
      else { selection.selectedId = id; updateSelectSummary(); }
      if (refs.selectConfirm) refs.selectConfirm.disabled = false;
      return true;
    },
    confirmCharacter: function () {
      if (phase !== 'select' || !selection || !selection.selectedId) return false;
      refs.selectConfirm.click();
      return true;
    },
    teleport: function (x, y) {
      if (!world) return false;
      world.teleport(x, y, true);
      return true;
    },
    teleportTo: function (id) {
      if (!world) return false;
      var target = D.map.interactiveObjects && D.map.interactiveObjects[id];
      if (target) return this.teleport(target.x, target.y + 34);
      var npcPos = D.characters[id] && D.characters[id].npcPosition;
      if (npcPos) return this.teleport(npcPos.x, npcPos.y + 40);
      return false;
    },
    interact: function () { return handleInteract(); },
    forceChaseResult: function (result) {
      if (phase !== 'chase' || !runChaseState) return false;
      endChase(result === 'caught' ? 'caught' : 'survived');
      return true;
    },
    getNearestTarget: function () {
      if (!world) return null;
      return world.getNearestTarget(world.player.x, world.player.y);
    },
    mapSnapshot: function () {
      if (!world || !world.bgCanvas) return null;
      try {
        return world.bgCanvas.toDataURL('image/webp', 0.86);
      } catch (error) {
        return null;
      }
    },
    isReachable: function (id) {
      if (!world) return false;
      var target = D.map.interactiveObjects && D.map.interactiveObjects[id];
      if (!target) return false;
      return world.isReachable(target.x, target.y + 34);
    }
  };
})(window.GreyLamp = window.GreyLamp || {});
