(function (GL) {
  'use strict';

  var pages = {};
  var current = null;
  var initialized = false;
  var lastRoute = null;

  function validRoute(name) {
    return typeof name === 'string' && Object.prototype.hasOwnProperty.call(pages, name);
  }

  function routeFromHash() {
    var raw = String(window.location.hash || '').replace(/^#\/?/, '');
    return validRoute(raw) ? raw : null;
  }

  function routeFromQuery() {
    try {
      var params = new URLSearchParams(window.location.search);
      var screen = params.get('screen');
      return validRoute(screen) ? screen : null;
    } catch (error) {
      return null;
    }
  }

  function replaceHash(name) {
    try {
      var base = window.location.pathname + window.location.search;
      window.history.replaceState(null, '', base + '#' + name);
    } catch (error) {
      // file:// privacy modes may reject history writes; hash routing still works after first navigation.
    }
  }

  function setActiveSection(name) {
    GL.util.qsa('[data-screen]').forEach(function (section) {
      var active = section.getAttribute('data-screen') === name;
      section.hidden = !active;
      if (active) {
        section.classList.remove('is-entering');
        // Restart the page entrance only when a page becomes active.
        void section.offsetWidth;
        section.classList.add('is-entering');
      } else {
        section.classList.remove('is-entering');
      }
    });
  }

  function show(name, options) {
    options = options || {};
    if (!validRoute(name)) name = 'main';
    if (!validRoute(name)) return;
    if (current === name && !options.force) return;

    var previous = current;
    if (current && pages[current] && typeof pages[current].leave === 'function') {
      try {
        pages[current].leave();
      } catch (error) {
        console.error('[GreyLamp route leave]', error);
      }
    }

    current = name;
    lastRoute = name;
    document.body.dataset.route = name;
    setActiveSection(name);

    var page = pages[name];
    try {
      if (page.title) document.title = page.title;
      if (typeof page.enter === 'function') {
        page.enter({ initial: !!options.initial, fromHash: !!options.fromHash, previous: previous });
      }
    } catch (error) {
      console.error('[GreyLamp route enter]', error);
    }

    if (!options.fromHash && validRoute(name) && routeFromHash() !== name) {
      window.location.hash = name;
    }

    document.dispatchEvent(new CustomEvent('grey-lamp:route', {
      detail: { name: name, previous: previous }
    }));
  }

  var Router = {
    define: function (name, page) {
      if (!name || !page) throw new Error('Router.define requires a name and page object');
      pages[name] = page;
      return Router;
    },

    init: function () {
      if (initialized) return;
      initialized = true;
      window.addEventListener('hashchange', function () {
        var hashRoute = routeFromHash();
        if (hashRoute) {
          show(hashRoute, { fromHash: true });
        } else {
          show('main', { fromHash: true });
        }
      });

      var initial = routeFromQuery() || routeFromHash() || 'main';
      if (routeFromQuery()) replaceHash(initial);
      show(initial, { initial: true, fromHash: true });
    },

    navigate: function (name, options) {
      options = options || {};
      if (!validRoute(name)) return false;
      if (current === name) return true;
      if (options.replace) {
        replaceHash(name);
        var hashRoute = routeFromHash();
        // If history.replaceState is unavailable, fall back to a normal hash assignment.
        if (hashRoute === name) {
          show(name, { fromHash: true });
        } else {
          window.location.hash = name;
        }
        return true;
      }
      if (window.location.hash === '#' + name) {
        show(name, { fromHash: true });
      } else {
        window.location.hash = name;
      }
      return true;
    },

    getCurrent: function () {
      return current;
    },

    getPage: function (name) {
      return pages[name || current] || null;
    },

    getParent: function (name) {
      var page = pages[name || current];
      return page && page.parent ? page.parent : null;
    },

    getPages: function () {
      return Object.keys(pages);
    }
  };

  GL.pages = pages;
  GL.Router = Router;
})(window.GreyLamp = window.GreyLamp || {});
