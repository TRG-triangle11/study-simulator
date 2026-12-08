/**
 * tips.js — 自定义圆角提示气泡（替换浏览器原生 title 的直角黑框）
 *
 * 为什么不用原生 title：它的样式完全由浏览器决定（直角矩形、系统字体、
 * 约 1 秒延迟），和整套液态玻璃界面格格不入。这里接管所有 [title]：
 * 鼠标进入时把文字暂存到 data-tip 并移除 title（阻止原生提示同时弹出），
 * 用自绘的圆角气泡显示；离开时还原。动态赋值的 title 也能被委托事件捕获。
 *
 * 触控设备（hover: none）直接不接管 —— 没有 hover，原生 title 在那里本来
 * 也不会弹出，保留属性反而对读屏软件友好。
 */
(function () {
  'use strict';

  var canHover = true;
  try { canHover = window.matchMedia('(hover: hover)').matches; } catch (e) { /* 老浏览器按可悬浮处理 */ }
  if (!canHover) return;

  var bubble = null, curEl = null, hideTimer = null;

  function ensure() {
    if (bubble) return bubble;
    bubble = document.createElement('div');
    bubble.id = 'tipBubble';
    bubble.setAttribute('role', 'tooltip');
    bubble.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bubble);
    return bubble;
  }

  /* 优先放在元素上方居中；上方放不下就翻到下方；左右夹进视口 */
  function place(el) {
    if (!bubble || !el) return;
    var r = el.getBoundingClientRect();
    var W = window.innerWidth, H = window.innerHeight;
    var bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    var cx = r.left + r.width / 2;
    var x = cx - bw / 2;
    var y = r.top - bh - 9;
    var below = false;
    if (y < 8) { y = r.bottom + 9; below = true; }
    x = Math.max(8, Math.min(x, Math.max(8, W - bw - 8)));
    y = Math.max(8, Math.min(y, Math.max(8, H - bh - 8)));
    bubble.style.left = Math.round(x) + 'px';
    bubble.style.top = Math.round(y) + 'px';
    bubble.dataset.below = below ? '1' : '0';
    /* 小箭头对准元素中心，但别顶到气泡的圆角上 */
    var ax = Math.max(14, Math.min(bw - 14, cx - x));
    bubble.style.setProperty('--tip-arrow', Math.round(ax) + 'px');
  }

  function show(el, text) {
    ensure();
    bubble.textContent = text;
    bubble.classList.add('show');
    bubble.setAttribute('aria-hidden', 'false');
    place(el);
  }

  function hide() {
    if (!bubble) return;
    bubble.classList.remove('show');
    bubble.setAttribute('aria-hidden', 'true');
  }

  function restore(el) {
    if (!el) return;
    var t = el.getAttribute('data-tip');
    if (t !== null) {
      el.setAttribute('title', t);
      el.removeAttribute('data-tip');
    }
  }

  function enter(el) {
    if (curEl === el) return;
    if (curEl) restore(curEl);
    var t = el.getAttribute('title');
    if (!t) { curEl = null; hide(); return; }
    el.setAttribute('data-tip', t);
    el.removeAttribute('title');
    curEl = el;
    show(el, t);
  }

  function leave(el) {
    if (curEl !== el) return;
    restore(el);
    curEl = null;
    hide();
  }

  document.addEventListener('mouseover', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[title]') : null;
    if (!el) return;
    clearTimeout(hideTimer);
    enter(el);
  }, true);

  document.addEventListener('mouseout', function (e) {
    if (!curEl) return;
    var to = e.relatedTarget;
    /* 在同一元素内部挪动（进出子节点）不算离开 */
    if (to && curEl.contains(to)) return;
    var el = curEl;
    hideTimer = setTimeout(function () { leave(el); }, 0);
  }, true);

  /* 键盘 Tab 到带提示的控件时也给气泡 */
  document.addEventListener('focusin', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[title]') : null;
    if (el) enter(el);
  }, true);
  document.addEventListener('focusout', function () {
    if (curEl) leave(curEl);
  }, true);

  /* 滚动 / 改窗口大小时跟着目标走，别飘在原地 */
  window.addEventListener('scroll', function () { if (curEl) place(curEl); }, true);
  window.addEventListener('resize', function () { if (curEl) place(curEl); });

  /* 点一下之后：气泡别急着收，也别把 title 还回去。
     早先这里直接 leave()，按下瞬间 title 就被还原 —— 指针还停在原地，
     浏览器过一拍又弹出一个原生直角黑框（点寄语换一句时最明显）。
     现在等这一拍交互走完再校验：元素被点掉了才收，文案换了就跟着换，
     位置动了就重新摆。 */
  function revalidate(el) {
    if (!el || curEl !== el) return;
    if (!el.isConnected) { curEl = null; hide(); return; }
    var live = el.getAttribute('title');       /* 点击过程中被程序重新赋的 title */
    var stored = el.getAttribute('data-tip');
    if (live !== null) {
      el.removeAttribute('title');
      el.setAttribute('data-tip', live);
      if (live !== stored) { show(el, live); return; }
    } else if (stored === null) {
      curEl = null; hide(); return;
    }
    place(el);
  }

  document.addEventListener('pointerdown', function () {
    if (!curEl) return;
    var el = curEl;
    setTimeout(function () { revalidate(el); }, 0);
  }, true);

  /* 点击往往改文案 / 改布局（换一句寄语、进出全屏），等这一帧画完再对一次；
     有些换字有淡入淡出，等它落定后再摆一次，别让气泡停在旧位置上 */
  document.addEventListener('click', function () {
    if (!curEl) return;
    var el = curEl;
    requestAnimationFrame(function () { revalidate(el); });
    setTimeout(function () { if (curEl === el) place(el); }, 320);
  }, true);

  window.StudyTip = {
    hide: function () { if (curEl) leave(curEl); }
  };
})();
