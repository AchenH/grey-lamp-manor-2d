(function (GL) {
  'use strict';

  var root = null;

  function removeToast(node) {
    if (!node || !node.parentNode) return;
    node.classList.remove('is-visible');
    window.setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 240);
  }

  function show(message, options) {
    options = options || {};
    if (!root) return null;
    var node = document.createElement('div');
    node.className = 'toast toast--' + (options.type || 'info');
    node.setAttribute('role', 'status');
    var mark = document.createElement('span');
    mark.className = 'toast-mark';
    mark.setAttribute('aria-hidden', 'true');
    var text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = String(message || '');
    node.appendChild(mark);
    node.appendChild(text);
    root.appendChild(node);

    var nodes = GL.util.qsa('.toast', root);
    while (nodes.length > 3) {
      var old = nodes.shift();
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }

    GL.util.raf(function () {
      node.classList.add('is-visible');
    });
    var duration = typeof options.duration === 'number' ? options.duration : 2400;
    window.setTimeout(function () { removeToast(node); }, duration);
    return node;
  }

  GL.Toast = {
    init: function () {
      root = document.getElementById('toastRoot');
    },
    show: show,
    info: function (message, options) {
      return show(message, Object.assign({ type: 'info' }, options || {}));
    },
    success: function (message, options) {
      return show(message, Object.assign({ type: 'success' }, options || {}));
    },
    warn: function (message, options) {
      return show(message, Object.assign({ type: 'warn' }, options || {}));
    }
  };
})(window.GreyLamp = window.GreyLamp || {});
