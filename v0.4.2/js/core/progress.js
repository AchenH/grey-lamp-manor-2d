(function (GL) {
  'use strict';

  var STORAGE_KEY = 'grey-lamp:save:v1';
  var clone = GL.util.deepClone;
  var state = load();

  var DETECTIVE_IDS = ['fengyi', 'lu', 'su', 'laoji'];
  var MATCH_RESULTS = ['detective_win', 'killer_win', 'aborted'];

  function createChapterOneDefaults() {
    return {
      started: false,
      completed: false,
      selectedCharacter: null,
      memoryClueSeen: false,
      worldClueSeen: false,
      rollbackSeen: false,
      archiveSeen: false,
      observerSeen: false,
      endingSeen: false,
      attemptCount: 0,
      lastMatchResult: null,
      seenCharacterClues: []
    };
  }

  function createDefaults() {
    return {
      version: 1,
      seen: {
        prologue_v1: false
      },
      flags: {
        prologue_completed: false,
        prologue_skipped: false
      },
      chapters: {
        ch01: createChapterOneDefaults()
      },
      updatedAt: null
    };
  }

  function validCharacter(id) {
    return typeof id === 'string' && DETECTIVE_IDS.indexOf(id) >= 0 ? id : null;
  }

  function validResult(result) {
    return typeof result === 'string' && MATCH_RESULTS.indexOf(result) >= 0 ? result : null;
  }

  function normalizeChapterOne(raw) {
    var base = createChapterOneDefaults();
    if (!raw || typeof raw !== 'object') return base;
    base.started = raw.started === true;
    base.completed = raw.completed === true;
    base.selectedCharacter = validCharacter(raw.selectedCharacter);
    base.memoryClueSeen = raw.memoryClueSeen === true;
    base.worldClueSeen = raw.worldClueSeen === true;
    base.rollbackSeen = raw.rollbackSeen === true;
    base.archiveSeen = raw.archiveSeen === true;
    base.observerSeen = raw.observerSeen === true;
    base.endingSeen = raw.endingSeen === true;
    base.attemptCount = typeof raw.attemptCount === 'number' && isFinite(raw.attemptCount) && raw.attemptCount > 0
      ? Math.floor(raw.attemptCount) : 0;
    base.lastMatchResult = validResult(raw.lastMatchResult);
    if (Array.isArray(raw.seenCharacterClues)) {
      raw.seenCharacterClues.forEach(function (id) {
        if (validCharacter(id) && base.seenCharacterClues.indexOf(id) < 0) base.seenCharacterClues.push(id);
      });
    }
    return base;
  }

  function normalize(raw) {
    var base = createDefaults();
    if (!raw || typeof raw !== 'object') return base;
    var seen = raw.seen && typeof raw.seen === 'object' ? raw.seen : {};
    var flags = raw.flags && typeof raw.flags === 'object' ? raw.flags : {};
    base.seen.prologue_v1 = seen.prologue_v1 === true;
    base.flags.prologue_completed = flags.prologue_completed === true;
    base.flags.prologue_skipped = flags.prologue_skipped === true;
    var chapters = raw.chapters && typeof raw.chapters === 'object' ? raw.chapters : {};
    base.chapters.ch01 = normalizeChapterOne(chapters.ch01);
    if (typeof raw.updatedAt === 'number' && isFinite(raw.updatedAt)) base.updatedAt = raw.updatedAt;
    return base;
  }

  function load() {
    try {
      var text = window.localStorage.getItem(STORAGE_KEY);
      if (!text) return createDefaults();
      return normalize(JSON.parse(text));
    } catch (error) {
      return createDefaults();
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  function get() {
    return clone(state);
  }

  function emit() {
    document.dispatchEvent(new CustomEvent('grey-lamp:progress', { detail: get() }));
  }

  function touch(persistNow) {
    state.updatedAt = Date.now();
    if (persistNow !== false) persist();
    emit();
    return getChapterOne();
  }

  function getChapterOne() {
    return clone(state.chapters.ch01);
  }

  function writeChapterOne(mutator) {
    mutator(state.chapters.ch01);
    return touch();
  }

  function markPrologueSeen(options) {
    options = options || {};
    var skipped = !!options.skipped;
    state.seen.prologue_v1 = true;
    state.flags.prologue_skipped = skipped;
    if (!skipped) state.flags.prologue_completed = true;
    state.updatedAt = Date.now();
    persist();
    emit();
    return get();
  }

  function beginChapterOne() {
    return writeChapterOne(function (chapter) {
      chapter.started = true;
      chapter.attemptCount = Math.max(0, chapter.attemptCount || 0) + 1;
    });
  }

  function selectChapterOneCharacter(characterId) {
    var id = validCharacter(characterId);
    if (!id) return getChapterOne();
    return writeChapterOne(function (chapter) {
      chapter.started = true;
      chapter.selectedCharacter = id;
    });
  }

  function markChapterOneClue(characterId) {
    var id = validCharacter(characterId);
    return writeChapterOne(function (chapter) {
      chapter.memoryClueSeen = true;
      if (id && chapter.seenCharacterClues.indexOf(id) < 0) chapter.seenCharacterClues.push(id);
    });
  }

  function markChapterOneFlag(flag, value) {
    var allowed = {
      worldClueSeen: true,
      rollbackSeen: true,
      archiveSeen: true,
      observerSeen: true,
      endingSeen: true
    };
    if (!allowed[flag]) return getChapterOne();
    return writeChapterOne(function (chapter) {
      chapter[flag] = value === undefined ? true : value === true;
    });
  }

  function setChapterOneResult(result) {
    var value = validResult(result);
    return writeChapterOne(function (chapter) {
      chapter.lastMatchResult = value;
      if (value === 'killer_win') chapter.rollbackSeen = true;
      if (value === 'detective_win') chapter.worldClueSeen = true;
    });
  }

  function completeChapterOne() {
    return writeChapterOne(function (chapter) {
      chapter.started = true;
      chapter.completed = true;
      chapter.endingSeen = true;
      chapter.observerSeen = true;
      chapter.archiveSeen = true;
    });
  }

  function resetChapterOne() {
    state.chapters.ch01 = createChapterOneDefaults();
    state.updatedAt = Date.now();
    persist();
    emit();
    return getChapterOne();
  }

  function resetPrologue() {
    var fresh = createDefaults();
    state.seen = fresh.seen;
    state.flags = fresh.flags;
    state.updatedAt = Date.now();
    persist();
    emit();
    return get();
  }

  function resetAll() {
    state = createDefaults();
    state.updatedAt = Date.now();
    persist();
    emit();
    return get();
  }

  window.addEventListener('storage', function (event) {
    if (event.key === STORAGE_KEY) {
      state = load();
      emit();
    }
  });

  GL.Progress = {
    STORAGE_KEY: STORAGE_KEY,
    createDefaults: createDefaults,
    normalize: normalize,
    get: get,
    hasSeenPrologue: function () {
      return state.seen.prologue_v1 === true;
    },
    hasCompletedPrologue: function () {
      return state.flags.prologue_completed === true;
    },
    markPrologueSeen: markPrologueSeen,
    resetPrologue: resetPrologue,
    resetAll: resetAll,

    getChapterOne: getChapterOne,
    hasStartedChapterOne: function () {
      return state.chapters.ch01.started === true;
    },
    hasCompletedChapterOne: function () {
      return state.chapters.ch01.completed === true;
    },
    beginChapterOne: beginChapterOne,
    selectChapterOneCharacter: selectChapterOneCharacter,
    markChapterOneClue: markChapterOneClue,
    markChapterOneFlag: markChapterOneFlag,
    setChapterOneResult: setChapterOneResult,
    completeChapterOne: completeChapterOne,
    resetChapterOne: resetChapterOne
  };
})(window.GreyLamp = window.GreyLamp || {});
