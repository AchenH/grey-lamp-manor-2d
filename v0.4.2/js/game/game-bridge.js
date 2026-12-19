(function (GL) {
  'use strict';

  /**
   * GameBridge is the single, intentionally small seam between the launcher
   * and the future 2D match / story runtime. A future game module can subscribe
   * to `grey-lamp:game-start` or `grey-lamp:story-start`, or replace
   * `GL.GameBridge.mount` without touching menu, settings or routing code.
   */
  var lastRequest = null;
  var lastStoryRequest = null;

  function buildRequest(overrides) {
    var base = GL.util.deepClone(GL.content.modes.competitive.launch);
    base = Object.assign(base, {
      requestedAt: Date.now(),
      launcherVersion: GL.content.meta.version
    }, overrides || {});
    return base;
  }

  function buildStoryRequest(chapter, overrides) {
    if (!chapter || !chapter.id) return null;
    return Object.assign({
      mode: 'story',
      chapterId: chapter.id,
      chapterNumber: chapter.number,
      chapterLabel: chapter.label,
      chapterTitle: chapter.title,
      requestedAt: Date.now(),
      launcherVersion: GL.content.meta.version
    }, overrides || {});
  }

  var GameBridge = {
    buildRequest: buildRequest,
    buildStoryRequest: buildStoryRequest,

    start: function (overrides) {
      var request = buildRequest(overrides);
      lastRequest = request;
      GL.session = GL.session || {};
      GL.session.lastLaunch = request;

      window.dispatchEvent(new CustomEvent('grey-lamp:game-start', {
        detail: GL.util.deepClone(request)
      }));

      GL.Router.navigate('match');
      return request;
    },

    /**
     * Dispatches a story chapter launch request. The actual trial runtime will
     * subscribe to `grey-lamp:story-start` in a later phase; the chapter-select
     * UI stays on screen and shows an explicit bridge note.
     */
    startStory: function (chapter, overrides) {
      if (!chapter || !chapter.accessible) return null;
      var request = buildStoryRequest(chapter, overrides);
      lastStoryRequest = request;
      GL.session = GL.session || {};
      GL.session.lastStoryLaunch = request;

      window.dispatchEvent(new CustomEvent('grey-lamp:story-start', {
        detail: GL.util.deepClone(request)
      }));

      return request;
    },

    /**
     * Future integration point:
     * mount(gameRuntime) { this.runtime = gameRuntime; }
     */
    mount: function (runtime) {
      this.runtime = runtime || null;
      return this;
    },

    getLastRequest: function () {
      return lastRequest ? GL.util.deepClone(lastRequest) : null;
    },

    getLastStoryRequest: function () {
      return lastStoryRequest ? GL.util.deepClone(lastStoryRequest) : null;
    },

    getRuntime: function () {
      return this.runtime || null;
    }
  };

  GL.GameBridge = GameBridge;
})(window.GreyLamp = window.GreyLamp || {});
