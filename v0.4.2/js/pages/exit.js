(function (GL) {
  'use strict';

  GL.Exit = {
    request: function () {
      GL.Settings.save();
      var closed = false;
      try {
        window.close();
        closed = window.closed;
      } catch (error) {
        closed = false;
      }
      // Browsers only allow script-opened tabs to close. If the tab stays open,
      // show an explicit farewell screen instead of pretending the app exited.
      window.setTimeout(function () {
        if (!closed && !window.closed) GL.Router.navigate('farewell');
      }, 180);
    }
  };

  GL.Router.define('farewell', {
    title: '手稿已封存 · 灰灯山庄',
    parent: 'main',
    enter: function () {
      var button = document.getElementById('farewellBack');
      if (button) button.focus({ preventScroll: true });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
