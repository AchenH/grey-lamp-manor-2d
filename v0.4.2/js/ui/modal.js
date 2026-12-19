(function (GL) {
  'use strict';

  var root = null;
  var dialog = null;
  var eyebrow = null;
  var title = null;
  var body = null;
  var actions = null;
  var closeButton = null;
  var app = null;
  var opened = false;
  var previousFocus = null;
  var currentResolve = null;
  var currentOptions = {};
  var hideTimer = 0;
  var focusTimer = 0;

  var FOCUSABLE = [
    'button:not([disabled]):not([hidden])',
    '[href]',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  function focusable() {
    if (!dialog) return [];
    return GL.util.qsa(FOCUSABLE, dialog).filter(function (node) {
      return node.offsetParent !== null && !node.hasAttribute('hidden');
    });
  }

  function hideRoot() {
    if (!root) return;
    if (!opened) root.hidden = true;
  }

  function resolveModal(value, restoreFocus) {
    if (!opened) return;
    opened = false;
    var resolve = currentResolve;
    currentResolve = null;
    root.classList.remove('is-open');
    if (app) app.inert = false;
    document.body.classList.remove('has-modal');
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hideRoot, 190);
    if (restoreFocus !== false && previousFocus && typeof previousFocus.focus === 'function') {
      try {
        previousFocus.focus({ preventScroll: true });
      } catch (error) {
        try { previousFocus.focus(); } catch (ignored) {}
      }
    }
    if (resolve) resolve(value == null ? null : value);
  }

  function buildActions(items) {
    actions.innerHTML = '';
    (items || []).forEach(function (item) {
      if (!item || !item.label) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'modal-btn modal-btn--' + (item.variant || 'ghost');
      button.dataset.modalValue = item.value == null ? item.label : String(item.value);
      button.textContent = item.label;
      if (item.autofocus) button.setAttribute('data-autofocus', 'true');
      actions.appendChild(button);
    });
  }

  function setContentNode(content) {
    body.innerHTML = '';
    if (content == null) return;
    if (typeof content === 'string') {
      body.innerHTML = content;
    } else if (content instanceof Node) {
      body.appendChild(content);
    }
  }

  function open(options) {
    options = options || {};
    if (!root) throw new Error('Modal not initialized');
    if (opened) resolveModal(null, false);
    window.clearTimeout(hideTimer);
    window.clearTimeout(focusTimer);

    currentOptions = options;
    previousFocus = document.activeElement;
    eyebrow.textContent = options.eyebrow || '';
    eyebrow.hidden = !options.eyebrow;
    title.textContent = options.title || '';
    title.hidden = !options.title;
    dialog.dataset.tone = options.tone || 'default';
    dialog.dataset.size = options.size || 'default';
    dialog.style.setProperty('--modal-accent', options.accent || 'var(--brass-hi)');
    setContentNode(options.body);
    buildActions(options.actions || []);
    closeButton.hidden = options.dismissible === false;
    dialog.setAttribute('aria-label', options.title || options.eyebrow || '对话框');

    if (app) app.inert = true;
    document.body.classList.add('has-modal');
    root.hidden = false;
    opened = true;

    GL.util.raf(function () {
      if (opened) root.classList.add('is-open');
    });

    var promise = new Promise(function (resolve) {
      currentResolve = resolve;
    });

    focusTimer = window.setTimeout(function () {
      if (!opened) return;
      var nodes = focusable();
      var target = dialog.querySelector('[data-autofocus="true"]');
      if (!target && options.initialFocus) {
        try { target = dialog.querySelector(options.initialFocus); } catch (error) { target = null; }
      }
      if (!target && nodes.length) target = nodes[0];
      if (target) target.focus({ preventScroll: true });
      else dialog.focus({ preventScroll: true });
    }, 40);

    return promise;
  }

  function onKeyDown(event) {
    if (!opened) return;
    if (event.key === 'Escape') {
      if (currentOptions.dismissible !== false) {
        event.preventDefault();
        event.stopPropagation();
        resolveModal(null, true);
      }
      return;
    }
    if (event.key !== 'Tab') return;
    var nodes = focusable();
    if (!nodes.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    var active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
    event.stopPropagation();
  }

  function onRootClick(event) {
    if (!opened) return;
    var action = event.target.closest ? event.target.closest('[data-modal-value]') : null;
    if (action && actions.contains(action)) {
      resolveModal(action.dataset.modalValue, true);
      return;
    }
    var dismiss = event.target.closest ? event.target.closest('[data-modal-dismiss]') : null;
    if (dismiss && currentOptions.dismissible !== false) {
      resolveModal(null, true);
    }
  }

  GL.Modal = {
    init: function () {
      root = document.getElementById('modalRoot');
      dialog = document.getElementById('modalDialog');
      eyebrow = document.getElementById('modalEyebrow');
      title = document.getElementById('modalTitle');
      body = document.getElementById('modalBody');
      actions = document.getElementById('modalActions');
      closeButton = document.getElementById('modalClose');
      app = document.getElementById('app');
      root.addEventListener('click', onRootClick);
      window.addEventListener('keydown', onKeyDown, true);
    },
    open: open,
    close: function (value) { resolveModal(value, true); },
    isOpen: function () { return opened; },
    getOptions: function () { return currentOptions; }
  };
})(window.GreyLamp = window.GreyLamp || {});
