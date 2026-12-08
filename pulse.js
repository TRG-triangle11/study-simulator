/**
 * pulse.js — 点击微光脉冲（v2.3.0）
 *
 * 一次点击 / 一次「操作成功」，就在手指落点扩散一圈微光：
 * 内层是一粒很快亮起来又收回去的核，外层是一圈放大淡出的光环。
 * 取代了旧版引导里那三颗到处飘的萤火——反馈要跟着手走，而不是自己在屏幕上逛。
 *
 * 两条硬约束：
 *   1) **不溢出视口**。贴边点击（左下角音量键、顶部模式栏）时圆心先往屏内挪一点，
 *      挪不够就把半径压到「到最近边的距离」，任何情况下光环都是完整的一个圆。
 *   2) **不抢交互**。整层 pointer-events:none，只画不吃事件；同时最多 4 颗，
 *      快速连点也不会堆出一屏幕光斑。
 *
 * 用法：
 *   TapPulse.fire(x, y)          指定坐标（一般就是 pointer 的 clientX/Y）
 *   TapPulse.fireAt(el)          以元素中心为圆心（键盘回车 / 程序触发的成功反馈）
 *   TapPulse.clear()             清掉还没散完的光斑（进出全屏、视口整体换掉时）
 *   TapPulse.setEnabled(bool) / setSize(px)  由 app.js 按设置同步
 */
(function () {
  'use strict';

  var LAYER_ID = 'pulseLayer';
  var MAX_LIVE = 4;
  var enabled = true;
  var size = 46;          /* 光晕直径（px），设置里可调 */
  var layer = null;
  var live = 0;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function ensureLayer() {
    if (layer && layer.parentNode) return layer;
    layer = document.getElementById(LAYER_ID);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      (document.body || document.documentElement).appendChild(layer);
    }
    return layer;
  }

  /* 圆心的落点：先尽量挪进屏内（最多挪半径的 55%，不至于看起来「没点在那儿」），
     挪完还贴边就把半径压到「到最近边的距离」——保证光环永远是一个完整的圆 */
  function place(x, y, r) {
    var W = window.innerWidth, H = window.innerHeight;
    var shift = r * 0.55;
    var cx = clamp(x, 0, W);
    var cy = clamp(y, 0, H);
    if (cx < r) cx = Math.min(r, cx + shift);
    else if (cx > W - r) cx = Math.max(W - r, cx - shift);
    if (cy < r) cy = Math.min(r, cy + shift);
    else if (cy > H - r) cy = Math.max(H - r, cy - shift);
    /* 兜底：极窄的视口（或 r 很大）时半径直接收到最近边 */
    var rad = Math.max(10, Math.min(r, cx, W - cx, cy, H - cy));
    return { cx: cx, cy: cy, rad: rad };
  }

  function fire(x, y, opts) {
    if (!enabled) return null;
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return null;
    if (live >= MAX_LIVE) return null;
    var r = (opts && opts.size) || size;
    var p = place(x, y, r / 2);
    var host = ensureLayer();
    var el = document.createElement('span');
    el.className = 'tapPulse';
    /* 减少动态效果：不放大，只做一次很短的亮一下 */
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.className += ' calm';
    }
    var d = Math.round(p.rad * 2);
    el.style.width = d + 'px';
    el.style.height = d + 'px';
    el.style.left = Math.round(p.cx - p.rad) + 'px';
    el.style.top = Math.round(p.cy - p.rad) + 'px';
    live++;
    var done = function () {
      live = Math.max(0, live - 1);
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener('animationend', done);
    /* 动画被系统关掉时 animationend 不会来，兜一个定时器 */
    setTimeout(done, 900);
    host.appendChild(el);
    return { x: p.cx, y: p.cy, r: p.rad };
  }

  function fireAt(el, opts) {
    if (!enabled || !el || !el.getBoundingClientRect) return null;
    var b = el.getBoundingClientRect();
    if (!b || b.width < 1 || b.height < 1) return null;
    return fire(b.left + b.width / 2, b.top + b.height / 2, opts);
  }

  /* 全局即时反馈：按下就有一圈微光，不必等业务成功。
     只认「可点的东西」，正文空白处不闪，滚动 / 选文字也不闪。 */
  var HIT = 'button, a, label, .switch, .sideOpt, .sTabBtn, .ck, .ambVar, ' +
            '.ambPresetBtn, .particleOpt, .todoItem, .stTodoItem, input[type=range], [role="button"]';
  function onDown(e) {
    if (!enabled) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var hit = t.closest(HIT);
    if (!hit) return;
    /* 全屏按钮例外：进出全屏是整窗在变，视口一换这圈光就落不到原处，
       过渡里会变成按钮旁边一颗孤零零的小点。全屏本身就是最足的反馈。 */
    if (hit.id === 'fsBtn' || hit.id === 'fsRoundBtn') return;
    fire(e.clientX, e.clientY);
  }

  function setEnabled(v) { enabled = !!v; }
  function setSize(v) { size = clamp(Number(v) || 46, 24, 90); }

  /* 视口整个换掉（进出全屏）时清场：光斑按旧视口的坐标摆着，
     换过去就成了一颗落在按钮旁边的小点。 */
  function clear() {
    if (!layer) return;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    live = 0;
  }

  function init() {
    ensureLayer();
    document.addEventListener('pointerdown', onDown, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.TapPulse = {
    fire: fire,
    fireAt: fireAt,
    setEnabled: setEnabled,
    setSize: setSize,
    clear: clear,
    isEnabled: function () { return enabled; },
    getSize: function () { return size; }
  };
})();
