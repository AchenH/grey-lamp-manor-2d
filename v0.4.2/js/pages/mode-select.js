(function (GL) {
  'use strict';

  var cards = [];
  var activeIndex = 0;

  function setActive(index, options) {
    options = options || {};
    if (!cards.length) return;
    var count = cards.length;
    index = ((index % count) + count) % count;
    var changed = index !== activeIndex || !cards[index].classList.contains('is-active');
    activeIndex = index;
    cards.forEach(function (card, i) {
      card.classList.toggle('is-active', i === index);
      card.tabIndex = i === index ? 0 : -1;
    });
    if (options.focus) cards[index].focus({ preventScroll: true });
    if (changed && options.sfx) GL.Audio.playSfx('hover');
  }

  async function openCompetitiveDialog() {
    GL.Audio.playSfx('confirm');
    var choice = await GL.Modal.open({
      eyebrow: 'FREE MATCH · BRIEFING',
      title: '自由模式 · 竞技',
      tone: 'gold',
      size: 'wide',
      body: '<p class="modal-lead">一名恶灵对阵四名侦探。在截稿之前，把三份不同档案的真稿交上去。</p>' +
        '<div class="brief-grid">' +
        '<div><span>截稿倒计时</span><strong>7:00</strong><small>倒计时归零，恶灵获胜</small></div>' +
        '<div><span>胜利目标</span><strong>3</strong><small>份不同档案的真稿</small></div>' +
        '<div><span>档案总量</span><strong>5</strong><small>A–B 可直接取盘 · C–E 待破译</small></div>' +
        '</div>' +
        '<ul class="brief-list">' +
        '<li><span>01</span><p>侦探在截稿前完成第 3 份不同档案的正确提交，立即获胜。</p></li>' +
        '<li><span>02</span><p>恶灵不能提交真稿；它通过追击、毁盘与改写校验结果争夺时间。</p></li>' +
        '<li><span>03</span><p>校验结果只显示“正常 / 异常”。相信推荐、反选或复核，由你决定。</p></li>' +
        '</ul>' +
        '<p class="modal-footnote">本版本启动器负责进入对局前的流程；2D 对局场景将在下一阶段由此接入。</p>',
      actions: [
        { label: '返回', value: 'back', variant: 'ghost', autofocus: true },
        { label: '进入山庄', value: 'enter', variant: 'primary' }
      ]
    });
    if (choice === 'enter') {
      GL.Audio.playSfx('confirm');
      GL.GameBridge.start();
    }
  }

  function onCardClick(event) {
    var card = event.currentTarget;
    var mode = card.getAttribute('data-mode');
    if (mode === 'story') {
      GL.Audio.playSfx('confirm');
      var firstRun = GL.Progress && !GL.Progress.hasSeenPrologue();
      var prologueRoute = (GL.content.prologue && GL.content.prologue.id) || 'prologue';
      GL.Router.navigate(firstRun ? prologueRoute : (GL.content.modes.story.route || 'chapters'));
    } else if (mode === 'competitive') {
      openCompetitiveDialog();
    }
  }

  function onKeyDown(event) {
    if (document.body.classList.contains('is-booting')) return;
    if (GL.Router.getCurrent() !== 'modes' || GL.Modal.isOpen()) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var code = event.code;
    if (code === 'ArrowRight' || code === 'ArrowDown' || code === 'KeyD' || code === 'KeyS') {
      event.preventDefault();
      setActive(activeIndex + 1, { focus: true, sfx: true });
    } else if (code === 'ArrowLeft' || code === 'ArrowUp' || code === 'KeyA' || code === 'KeyW') {
      event.preventDefault();
      setActive(activeIndex - 1, { focus: true, sfx: true });
    }
  }

  GL.Router.define('modes', {
    title: '选择模式 · 灰灯山庄',
    parent: 'main',
    init: function () {
      cards = GL.util.qsa('.mode-card');
      if (!cards.length) return;
      cards.forEach(function (card, index) {
        card.tabIndex = index === 0 ? 0 : -1;
        card.addEventListener('click', onCardClick);
        card.addEventListener('pointerenter', function (event) {
          if (event.pointerType && event.pointerType === 'touch') return;
          setActive(index, { sfx: true });
        });
        card.addEventListener('focus', function () {
          if (index !== activeIndex) setActive(index, { sfx: false });
        });
      });
      window.addEventListener('keydown', onKeyDown);
    },
    enter: function (context) {
      if (!cards.length) return;
      if (context && context.initial) activeIndex = 0;
      setActive(activeIndex, { focus: true, sfx: false });
    }
  });
})(window.GreyLamp = window.GreyLamp || {});
