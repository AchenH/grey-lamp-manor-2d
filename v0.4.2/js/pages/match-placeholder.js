(function (GL) {
  'use strict';

  function readRequest() {
    return GL.GameBridge.getLastRequest() || GL.GameBridge.buildRequest();
  }

  function render() {
    var request = readRequest();
    var duration = Number(request.durationSec || 420);
    var minutes = String(Math.floor(duration / 60)).padStart(2, '0');
    var seconds = String(duration % 60).padStart(2, '0');

    var summary = document.getElementById('matchSummary');
    var facts = document.getElementById('matchFacts');
    var status = document.getElementById('matchStatus');
    if (summary) {
      summary.textContent = request.killer + ' 名恶灵 对阵 ' + request.detectives + ' 名侦探 · ' +
        request.archives + ' 份档案 · 目标 ' + request.requiredSubmissions + ' 份真稿 · 截稿 ' + minutes + ':' + seconds;
    }
    if (facts) {
      GL.util.qsa('[data-match-fact]', facts).forEach(function (node) {
        var field = node.getAttribute('data-match-fact');
        if (field === 'duration') node.textContent = minutes + ':' + seconds;
        else if (field === 'required') node.textContent = request.requiredSubmissions + ' 份';
        else if (field === 'archives') node.textContent = request.archives + ' 份';
        else if (field === 'sides') node.textContent = request.killer + ' vs ' + request.detectives;
      });
    }
    if (status) {
      status.textContent = GL.GameBridge.getLastRequest()
        ? '对局启动参数已提交，等待 2D 对局模块接入。'
        : '尚未从模式选择进入对局；当前展示的是默认启动参数。';
    }
  }

  GL.Router.define('match', {
    title: '对局入口 · 灰灯山庄',
    parent: 'modes',
    init: function () {
      var back = document.getElementById('matchBackBtn');
      var rules = document.getElementById('matchRulesBtn');
      if (back) back.addEventListener('click', function () {
        GL.Audio.playSfx('back');
        GL.Router.navigate('modes');
      });
      if (rules) rules.addEventListener('click', function () {
        GL.Audio.playSfx('confirm');
        GL.session = GL.session || {};
        GL.session.nextIntroTab = 'rules';
        GL.Router.navigate('intro');
      });
    },
    enter: function () {
      render();
      var back = document.getElementById('matchBackBtn');
      if (back) back.focus({ preventScroll: true });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
