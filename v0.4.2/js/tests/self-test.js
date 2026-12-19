(function (GL) {
  'use strict';

  function test(results, name, condition, detail) {
    results.push({ name: name, passed: !!condition, detail: detail || '' });
  }

  function run() {
    var results = [];
    var S = GL.Settings;
    var defaults = S.createDefaults();

    test(results, 'default settings carry all 12 gameplay actions', Object.keys(defaults.keys).length === 12,
      Object.keys(defaults.keys).join(', '));

    var allGroupsBound = GL.content.keyGroups.every(function (group) {
      return group.keys.every(function (spec) {
        return Array.isArray(defaults.keys[spec.action]) && defaults.keys[spec.action][spec.slot];
      });
    });
    test(results, 'every key-group button resolves to a default binding', allGroupsBound);

    test(results, 'key formatting is human readable',
      S.formatKey('KeyE') === 'E' &&
      S.formatKey('ArrowUp') === '↑' &&
      S.formatKey('Space') === '空格' &&
      S.formatKey('Escape') === 'Esc' &&
      S.formatKey('Digit1') === '1',
      [S.formatKey('KeyE'), S.formatKey('ArrowUp'), S.formatKey('Space'), S.formatKey('Escape'), S.formatKey('Digit1')].join(' | '));

    var bad = S.normalize({
      video: { quality: 'ultra', uiScale: 9, reducedMotion: 'yes' },
      audio: { master: -5, music: 3, ui: 'x' },
      keys: { interact: [], moveUp: ['KeyI', 'KeyI'] }
    });
    test(results, 'settings normalization clamps and rejects corrupt fields',
      bad.video.quality === 'high' &&
      bad.video.uiScale === 1.2 &&
      bad.video.reducedMotion === defaults.video.reducedMotion &&
      bad.audio.master === 0 &&
      bad.audio.music === 1 &&
      Array.isArray(bad.keys.interact) && bad.keys.interact[0] === 'KeyE' &&
      bad.keys.moveUp.length === 1 && bad.keys.moveUp[0] === 'KeyI',
      JSON.stringify({ video: bad.video, audio: bad.audio, moveUp: bad.keys.moveUp, interact: bad.keys.interact }));

    var good = S.normalize({ video: { quality: 'low', uiScale: 0.9 }, keys: { interact: ['KeyR'] }, audio: { master: 0.45 } });
    test(results, 'settings normalization keeps valid user changes',
      good.video.quality === 'low' && good.video.uiScale === 0.9 && good.keys.interact[0] === 'KeyR' && good.audio.master === 0.45);

    var conflict = S.findConflictIn(defaults.keys, 'drop', 0, 'KeyE');
    var loose = S.findConflictIn(defaults.keys, 'drop', 0, 'KeyZ');
    var same = S.findConflictIn(defaults.keys, 'boardOrAction', 0, 'KeyF');
    test(results, 'key conflict lookup detects other actions, none, and same-action duplicates',
      conflict && conflict.action === 'interact' && !conflict.sameAction &&
      loose === null && same && same.sameAction === true,
      JSON.stringify({ conflict: conflict, loose: loose, same: same }));

    var swapped = GL.util.deepClone(defaults.keys);
    var swapResult = S.swapKeysIn(swapped, 'drop', 0, 'interact', 0);
    test(results, 'key swap is reciprocal and lossless',
      swapResult && swapped.drop[0] === 'KeyE' && swapped.interact[0] === 'KeyQ');

    var charactersComplete = GL.content.characters.length === 5 && GL.content.characters.every(function (character) {
      return character.id && character.name && character.enName && character.role && character.summary &&
        character.skillTitle && character.skillDesc && character.bio && character.image && character.thumb;
    });
    test(results, 'five character dossiers contain complete copy and local art paths', charactersComplete);

    var request = GL.GameBridge.buildRequest({ durationSec: 480, detectives: 4 });
    test(results, 'game bridge builds the competitive launch contract',
      request.mode === 'competitive' && request.durationSec === 480 && request.requiredSubmissions === 3 &&
      request.archives === 5 && request.detectives === 4 && request.killer === 1 && request.launcherVersion === GL.version,
      JSON.stringify(request));

    test(results, 'mode cards describe both story and competitive modes',
      GL.content.modes.story.title === '剧情模式' && GL.content.modes.story.route === 'chapters' &&
      GL.content.modes.competitive.title === '自由模式 · 竞技' &&
      GL.content.modes.competitive.launch.durationSec === 420);

    var storyData = GL.content.story;
    var currentChapter = storyData.chapters.filter(function (chapter) { return chapter.status === 'current'; });
    var lockedChapters = storyData.chapters.filter(function (chapter) { return chapter.status === 'locked'; });
    test(results, 'story chapter map defines five nodes with chapter 01 as the current chapter',
      storyData.chapters.length === 5 && storyData.defaultChapterId === 'chapter-01' &&
      currentChapter.length === 1 && currentChapter[0].number === 1 &&
      currentChapter[0].statusLabel === '当前可进入' && lockedChapters.length === 4,
      JSON.stringify({ count: storyData.chapters.length, current: currentChapter.map(function (c) { return c.id; }), locked: lockedChapters.length }));

    var chapterGeometryOk = storyData.chapters.every(function (chapter) {
      return chapter.x > 0 && chapter.x < 100 && chapter.y > 0 && chapter.y < 100 && chapter.id && chapter.title;
    });
    var chapterIds = storyData.chapters.map(function (chapter) { return chapter.id; });
    test(results, 'chapter nodes have unique ids and normalized map positions',
      chapterGeometryOk && new Set(chapterIds).size === 5,
      chapterIds.join(', '));

    var storyRequest = GL.GameBridge.buildStoryRequest(currentChapter[0]);
    test(results, 'story bridge builds the chapter 01 launch contract',
      storyRequest && storyRequest.mode === 'story' && storyRequest.chapterId === 'chapter-01' &&
      storyRequest.chapterNumber === 1 && storyRequest.chapterTitle.indexOf('生成推演') >= 0 &&
      storyRequest.launcherVersion === GL.version,
      JSON.stringify(storyRequest));

    var prologue = GL.content.prologue;
    var prologueScenes = prologue ? prologue.scenes || [] : [];
    var prologueCueCount = prologueScenes.reduce(function (total, scene) {
      return total + (scene.lines ? scene.lines.length : 0);
    }, 0);
    var prologueOrdered = prologueScenes.length === 10 && prologueScenes.every(function (scene, index) {
      return scene.id === 'S' + String(index + 1).padStart(2, '0') &&
        scene.image.indexOf('assets/prologue/shots/') === 0 &&
        scene.lines.length > 0 &&
        scene.visualEnd > scene.visualStart;
    });
    test(results, 'prologue data carries ten ordered shots and all narration cues',
      !!prologue && prologueOrdered && prologueCueCount === 29 && prologue.cueCount === 29 &&
      prologue.scenes[0].visualStart === 0 && prologue.filmEndSec > prologue.titleCardAt,
      prologue ? JSON.stringify({ shots: prologueScenes.length, cues: prologueCueCount, end: prologue.filmEndSec, title: prologue.titleCardAt }) : 'missing');

    test(results, 'prologue assets use the local optimized runtime folder',
      !!prologue && prologue.audio.narration.indexOf('assets/prologue/audio/') === 0 &&
      prologue.audio.bgm.indexOf('assets/prologue/audio/') === 0 && prologue.audio.narrationSec > 130,
      prologue ? JSON.stringify(prologue.audio) : 'missing');

    var progressDefault = GL.Progress.createDefaults();
    var progressBad = GL.Progress.normalize({ seen: { prologue_v1: 'yes' }, flags: { prologue_completed: 1 } });
    var progressGood = GL.Progress.normalize({ seen: { prologue_v1: true }, flags: { prologue_completed: true, prologue_skipped: false }, updatedAt: 123 });
    test(results, 'progress store normalizes prologue flags and rejects corrupt values',
      progressDefault.seen.prologue_v1 === false && progressBad.seen.prologue_v1 === false &&
      progressBad.flags.prologue_completed === false && progressGood.seen.prologue_v1 === true &&
      progressGood.flags.prologue_completed === true && progressGood.updatedAt === 123);

    test(results, 'audio manager exposes cinematic suspend and resume hooks',
      typeof GL.Audio.suspend === 'function' && typeof GL.Audio.resume === 'function' &&
      typeof GL.Audio.getState === 'function');

    test(results, 'prologue DOM exposes its stage, skip, gate and title card',
      !!document.querySelector('.screen-prologue #prologueStage') &&
      !!document.getElementById('prologueSkip') && !!document.getElementById('prologueGateBtn') &&
      !!document.getElementById('prologueTitleCard') &&
      GL.util.qsa('#prologueStage .prologue-shot').length === 10);

    var routeNames = GL.Router.getPages();
    test(results, 'router has all launcher, prologue, chapter story and bridge screens registered',
      ['main', 'modes', 'prologue', 'chapters', 'chapter-one', 'intro', 'characters', 'settings', 'match', 'farewell'].every(function (name) {
        return routeNames.indexOf(name) >= 0;
      }), routeNames.join(', '));

    var chapterNodes = GL.util.qsa('#chapterNodes .chapter-node');
    var chapterOneNode = document.querySelector('#chapterNodes .chapter-node[data-chapter-id="chapter-01"]');
    var chapterOneMarked = chapterOneNode &&
      (chapterOneNode.classList.contains('is-current') || chapterOneNode.classList.contains('is-complete'));
    test(results, 'chapter map DOM exposes five nodes with chapter 01 current or completed',
      chapterNodes.length === 5 && !!chapterOneMarked &&
      document.querySelectorAll('#chapterNodes .chapter-node.is-locked').length === 4,
      'nodes=' + chapterNodes.length + ', chapter01=' + (chapterOneNode && chapterOneNode.className));

    test(results, 'chapter map exposes the prologue replay control',
      !!document.getElementById('chapterPrologueBtn') &&
      document.getElementById('chapterPrologueBtn').getAttribute('aria-label').indexOf('前置总章') >= 0);

    test(results, 'main menu exposes five entries',
      GL.util.qsa('#mainMenu .menu-item').length === 5,
      String(GL.util.qsa('#mainMenu .menu-item').length));

    test(results, 'settings exposes four tabs and four panels',
      GL.util.qsa('#settingsTabs [role="tab"]').length === 4 &&
      GL.util.qsa('[data-settings-panel]').length === 4);

    test(results, 'character roster contains five selectable dossiers',
      GL.util.qsa('#characterRoster .roster-item').length === 5);

    test(results, 'editable key grid exposes all 13 key buttons',
      GL.util.qsa('#keyGroupsRoot .keycap--editable').length === 13,
      String(GL.util.qsa('#keyGroupsRoot .keycap--editable').length));

    test(results, 'all runtime artwork paths are project-relative',
      GL.content.characters.every(function (character) {
        return character.image.indexOf('assets/launcher/') === 0 && character.thumb.indexOf('assets/launcher/') === 0;
      }));

    var chapterOne = GL.chapterOne;
    var zoneIds = chapterOne.map.zones.map(function (zone) { return zone.id; });
    var v2DecorAssets = [
      'statue_mourning', 'dining_table_long', 'crate_metal_riveted', 'crate_wood_rope',
      'desk_luxury_clue', 'bonsai_tall_cypress', 'bonsai_welcome_pine',
      'bonsai_corrupted_half_dead', 'painting_scratched_family', 'painting_manor_panorama',
      'tapestry_gothic_torn', 'bookshelf_double_archive', 'wardrobe_mirror_hiding'
    ];
    var decorAssets = chapterOne.map.props.map(function (prop) { return prop.asset; });
    test(results, 'chapter one data defines twelve trigger shots, four perspectives and the manor map',
      !!chapterOne && Object.keys(chapterOne.cutscenes).length === 12 &&
      chapterOne.selectedOrder.length === 4 && chapterOne.selectedOrder.every(function (id) { return !!chapterOne.characters[id]; }) &&
      chapterOne.map.zones.length === 13 && chapterOne.map.width === 4600 && chapterOne.map.height === 3000 &&
      chapterOne.map.zones.every(function (zone) { return zone.floor && zone.w && zone.h; }) &&
      ['hall', 'gallery', 'archive', 'study', 'verify', 'medicine', 'atrium'].every(function (id) { return zoneIds.indexOf(id) >= 0; }) &&
      Object.keys(chapterOne.map.interactiveObjects).length === 7 &&
      chapterOne.map.props.length === 45 &&
      v2DecorAssets.every(function (id) { return decorAssets.indexOf(id) >= 0; }) &&
      chapterOne.map.windows.some(function (win) { return win.boarded; }) &&
      chapterOne.map.pallets.length === 3 &&
      chapterOne.map.battleHooks && chapterOne.map.battleHooks.pallets.length === 3 &&
      chapterOne.audioSlots && chapterOne.audioSlots.tracks &&
      chapterOne.audioSlots.tracks.calm.indexOf('assets/chapter01/audio/bgm/') === 0 &&
      chapterOne.audioSlots.tracks.chase.indexOf('assets/chapter01/audio/bgm/') === 0 &&
      chapterOne.audioSlots.tracks.roar.indexOf('assets/chapter01/audio/sfx/') === 0 &&
      chapterOne.audioSlots.mix.calmVolume > 0 && chapterOne.audioSlots.mix.chaseVolume > 0 && chapterOne.audioSlots.mix.roarVolume > 0,
      JSON.stringify({ shots: Object.keys(chapterOne.cutscenes).length, zones: chapterOne.map.zones.length, objects: Object.keys(chapterOne.map.interactiveObjects).length, props: chapterOne.map.props.length, pallets: chapterOne.map.pallets.length }));

    var chapterOneArtOk = chapterOne.selectedOrder.every(function (id) {
      var character = chapterOne.characters[id];
      return character.model.indexOf('assets/chapter01/') === 0 &&
        character.avatar.indexOf('assets/chapter01/') === 0 &&
        character.idle.indexOf('assets/chapter01/') === 0 &&
        character.walkFrames.length === 8 &&
        character.walkFrames.every(function (path) { return path.indexOf('assets/chapter01/') === 0; });
    }) && chapterOne.characters.wushen.chaseFrames.length === 8 &&
      Object.keys(chapterOne.cutscenes).every(function (id) { return chapterOne.cutscenes[id].image.indexOf('assets/chapter01/') === 0; });
    test(results, 'chapter one uses local trigger keyframes, large portraits and eight-frame walk/chase cycles',
      chapterOneArtOk, chapterOne.selectedOrder.map(function (id) {
        return id + ':' + chapterOne.characters[id].walkFrames.length;
      }).join(' '));

    var chapterOneDom = [
      'ch1Canvas', 'ch1Hud', 'ch1Loading', 'ch1Select', 'ch1Cutscene', 'ch1Stage', 'ch1Bar',
      'ch1Archive', 'ch1Pause', 'ch1History', 'ch1Ending', 'ch1ChaseHud', 'ch1TouchAction',
      'ch1ObjectiveTitle', 'ch1Prompt'
    ].every(function (id) { return !!document.getElementById(id); });
    test(results, 'chapter one DOM exposes map, multiple dialogue layers, archive and ending',
      chapterOneDom && typeof GL.ChapterOneWorld === 'function' &&
      !!GL.Router.getPage('chapter-one') && !!GL.Router.getPage('chapter-one').debug &&
      !!document.querySelector('#ch1CutsceneImage') && !!document.querySelector('#ch1StagePortrait'));

    var chapterProgressGood = GL.Progress.normalize({
      chapters: {
        ch01: {
          started: true,
          completed: true,
          selectedCharacter: 'su',
          memoryClueSeen: true,
          worldClueSeen: true,
          rollbackSeen: true,
          archiveSeen: true,
          observerSeen: true,
          endingSeen: true,
          attemptCount: 3,
          lastMatchResult: 'killer_win',
          seenCharacterClues: ['su', 'fengyi', 'su', 'nope']
        }
      }
    });
    var chapterProgressBad = GL.Progress.normalize({
      chapters: {
        ch01: {
          completed: 'yes',
          selectedCharacter: 'wushen',
          attemptCount: -4,
          lastMatchResult: 'destroyed',
          seenCharacterClues: ['lu', 'lu', 'wushen', 3]
        }
      }
    });
    test(results, 'progress store normalizes chapter one flags, character, attempts and outcomes',
      chapterProgressGood.chapters.ch01.completed === true &&
      chapterProgressGood.chapters.ch01.selectedCharacter === 'su' &&
      chapterProgressGood.chapters.ch01.attemptCount === 3 &&
      chapterProgressGood.chapters.ch01.lastMatchResult === 'killer_win' &&
      chapterProgressGood.chapters.ch01.seenCharacterClues.join(',') === 'su,fengyi' &&
      chapterProgressBad.chapters.ch01.completed === false &&
      chapterProgressBad.chapters.ch01.selectedCharacter === null &&
      chapterProgressBad.chapters.ch01.attemptCount === 0 &&
      chapterProgressBad.chapters.ch01.lastMatchResult === null &&
      chapterProgressBad.chapters.ch01.seenCharacterClues.join(',') === 'lu',
      JSON.stringify({ good: chapterProgressGood.chapters.ch01, bad: chapterProgressBad.chapters.ch01 }));

    var chapterOneInputs = ['move-arrow', 'move-wasd', 'interact', 'stun'].every(function (kind) {
      if (kind === 'move-arrow' || kind === 'move-wasd') return true;
      return GL.content.keyGroups.some(function (group) {
        return group.keys.some(function (spec) { return spec.action === (kind === 'stun' ? 'boardOrAction' : 'interact'); });
      });
    });
    var chapterOneWorldHooks = GL.Router.getPage('chapter-one').debug &&
      ['state', 'skipOverlay', 'teleportTo', 'interact', 'forceChaseResult', 'isReachable'].every(function (name) {
        return typeof GL.Router.getPage('chapter-one').debug[name] === 'function';
      });
    test(results, 'chapter one supports keyboard and touch controls with deterministic test hooks',
      chapterOneInputs && chapterOneWorldHooks,
      JSON.stringify(Object.keys(GL.Router.getPage('chapter-one').debug || {})));

    var passed = results.filter(function (item) { return item.passed; }).length;
    var report = { passed: passed, total: results.length, results: results };
    if (window.console && console.info) {
      console.info('%c[GreyLamp self-tests] ' + passed + '/' + results.length,
        'color:#E2C47A;font-weight:bold');
      results.filter(function (item) { return !item.passed; }).forEach(function (item) {
        console.error('[GreyLamp self-test failed]', item.name, item.detail);
      });
    }
    return report;
  }

  GL.tests = { run: run };
  GL.runSelfTests = run;
})(window.GreyLamp = window.GreyLamp || {});
