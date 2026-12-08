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
 *
 * 显示时机：指针要在一个元素上「停住」一会儿才弹，快速划过去不弹。
 * 早先是 mouseover 立刻显示、mouseout 立刻收，从屏幕下方滑向时钟去点设置时
 * 半路扫过寄语，气泡就闪一下 —— 既没看懂也打断动作。现在按停留时长判断：
 * 中途路过（哪怕只停留一两百毫秒）都不会弹；停稳了才弹，离开后稍等一拍再收，
 * 在元素边界来回抖也不会闪。
 */
(function () {
  'use strict';

  var canHover = true;
  try { canHover = window.matchMedia('(hover: hover)').matches; } catch (e) { /* 老浏览器按可悬浮处理 */ }
  if (!canHover) return;

  /* 停多久才弹：足够区分「路过」和「想看」。第一次稍长，
     刚看过提示后换到旁边的元素就短一些（否则连着看几个要等太久）。 */
  var DWELL = 600, DWELL_WARM = 200, HIDE_DELAY = 90, WARM_MS = 1200;

  var bubble = null, curEl = null;
  var hideTimer = null, showTimer = null, pendingEl = null, lastShownAt = 0;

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
    lastShownAt = Date.now();
    place(el);
  }

  /* 取消「待显示」：指针还没停稳就走了 */
  function cancelShow() {
    if (showTimer) { clearTimeout(showTimer); showTimer = null; }
    pendingEl = null;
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
    /* 移到没有提示的地方：正在等的那次也别弹了 */
    if (!el) { cancelShow(); return; }
    if (el === curEl || el === pendingEl) return;
    cancelShow();
    clearTimeout(hideTimer);
    pendingEl = el;
    /* 刚看过一条提示，紧接着看旁边的元素不必再等一整轮 */
    var warm = Date.now() - lastShownAt < WARM_MS;
    showTimer = setTimeout(function () {
      showTimer = null;
      if (pendingEl !== el) return;
      pendingEl = null;
      if (curEl === el) return;
      enter(el);
    }, warm ? DWELL_WARM : DWELL);
  }, true);

  document.addEventListener('mouseout', function (e) {
    var to = e.relatedTarget;
    /* 还没等到显示就离开了：直接作废（这就是「路过不弹」） */
    if (pendingEl && !(to && pendingEl.contains(to))) cancelShow();
    if (!curEl) return;
    /* 在同一元素内部挪动（进出子节点）不算离开 */
    if (to && curEl.contains(to)) return;
    var el = curEl;
    clearTimeout(hideTimer);
    /* 边界上来回抖一下不跟着闪 */
    hideTimer = setTimeout(function () { leave(el); }, HIDE_DELAY);
  }, true);

  /* 键盘 Tab 到带提示的控件时立即给气泡（键盘没有「停留」这回事） */
  document.addEventListener('focusin', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[title]') : null;
    if (!el) return;
    cancelShow();
    enter(el);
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
    /* 已经按下去了，就不必再弹「这是干什么的」 */
    cancelShow();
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
    hide: function () { cancelShow(); if (curEl) leave(curEl); }
  };
})();
