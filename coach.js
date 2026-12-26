/**
 * coach.js — 进入主界面后的功能提示（v2.4.0 重做「先演一遍，再交给你」）
 *
 * 开场动画 → 功能介绍 → 欢迎页之后，主界面第一次露面时逐条指出几个入口。
 *
 * v2.4.0 的改动（都是上一版被吐槽的地方）：
 *   1) 指针**从屏幕角落滑进来**再落到目标上，落下去之前停一下（给眼睛反应时间）；
 *      每一步演完指针就淡出，不再「停在那里」；下一步再从角落滑进来。
 *   2) 点击带一次明显的缩放（指尖为圆心，按下 → 回弹），并打一圈点击微光。
 *   3) 待办拆成两个子步（编号仍算第 3 步）：指针先滑到**屏幕边缘**、真的触发
 *      悬停，面板自己滑出来（跟用户操作完全一致，不是摆样子），再点「添加待办」
 *      把弹窗点出来当示例，然后全部收回、指针消失，交给用户自己试。
 *   4) 白噪音：先只框住圆形音量键，点开后框才放大到整个浮窗；指针点一下总开关
 *      （再点回去，不留半开状态）、关掉浮窗、指针消失。浮窗里五个预设各给一个
 *      高亮小框，一眼看清有哪几种场景。
 *   5) 用户自己操作时（打开设置 / 打开添加待办弹窗）高亮框让开，提示卡保留。
 *   6) 全屏：进 / 出全屏后按钮会变宽、位置会挪，指针与高亮框按新位置重新落一次，
 *      不会停在旧坐标上。
 *
 * 交互：下一步 / 跳过；Esc 跳过，→ 下一步。看过一次就不再自动出现
 * （localStorage: studySimCoachSeen）。
 */
(function () {
  'use strict';

  var SEEN_KEY = 'studySimCoachSeen';
  /* 显示的步数（待办拆成两个子步，但都算第 3 步） */
  var TOTAL = 5;
  /* 等 app.js 的 500ms 悬停延迟 + 面板 320ms 滑出 */
  var HOVER_WAIT = 640;

  var root = null, spot = null, tip = null, stepEl = null, titleEl = null, textEl = null, tryEl = null;
  var nextBtn = null, skipBtn = null, cursorEl = null, chipsEl = null;
  var idx = 0, active = false, timers = [], playToken = 0;
  /* 高亮框临时改圈另一个目标（待办从边缘挪到面板、白噪音从按钮挪到浮窗） */
  var focusSel = null;
  /* 待办那两个子步期间按住两栏：否则用户鼠标一动，刚滑出来的面板就收回去 */
  var todoLock = false;
  /* 白噪音：功能启用（demoOn）与浮窗打开（panelOpen）是两件事 */
  var demoOn = false, panelOpen = false;
  /* 用户自己操作时（弹窗打开）把高亮框让开，提示卡保留 */
  var spotOff = false;
  /* 用户自己把设置点开时，聚光暂停、提示卡改成介绍四类 */
  var paused = false, savedTitle = '', savedText = '', savedNext = '';
  var autoOpen = false;
  /* 演示演完 → 交给你自己试：提示卡补一句「试试吧！」并挪到右下角，
     点「继续」才回到原位、进下一步 */
  var handoff = false;
  /* 模式栏那一步要演完再切回用户原来的模式 */
  var modeOrig = 'clock';
  /* 白噪音浮窗里被高亮的那几个预设 */
  var chipSel = null;
  var cursorHideTimer = null;

  /* 每一步：no 显示编号；sel 目标；place 提示卡相对目标的位置；radius 高亮圈圆角；
     hold 表示这个控件平时会跟着鼠标隐显，引导期间要强制常显、并「滑进来」；
     lockTodos 表示这一步要按住两栏待办；enter 指针从哪个角落入场；
     demo 进 / 离开这一步时切换的演示态；
     play 是鼠标动作序列：
       { enter:'br' }                       指针在角落就位（瞬移 + 淡入）
       { at, dx, dy, move, pre, click, delay }
                                           滑过去 → 停 pre → 按一下 →（可选）真点 → 等 delay
       { arrive }                          指针到位那一刻执行（悬停边缘要的就是这个时机）
       { run } / { focus } / { chips } / { panelOpen } / { spotOff } / { spotOn }
       { hide }                            指针淡出
     注意：`at` 可以是函数，运行时才算选择器（模式栏要切回原来那一档）。 */
  var STEPS = [
    {
      no: 1, sel: '#clock', place: 'bottom', radius: 22, gap: 78, enter: 'br',
      title: '点中间打开设置',
      text: '字体、壁纸、番茄钟、目标与待办，都在这块时钟上点开。',
      play: [
        { enter: 'br', delay: 360 },
        /* 滑得慢一点、落下去再停半秒才按 —— 上一版直接「啪」一下就点开了，看不清。
           点开之后**不再自动关**：设置就开着，让用户点分类看；他点「继续」时
           设置直接消失（不做「指针滑到叉上再点」那套动画）。 */
        { at: '#clock', move: 1150, pre: 560, click: true, opensSettings: true, delay: 900 }
      ]
    },
    {
      no: 2, sel: '#modeBar', place: 'bottom', radius: 20, gap: 46, hold: true, enter: 'br',
      title: '切换模式',
      text: '时钟 / 番茄钟 / 正计时，点一下换一种。',
      play: [
        { enter: 'br', delay: 320 },
        { at: '#modeBar .modeBtn[data-mode="pomodoro"]', move: 860, pre: 460, click: true, delay: 1200 },
        { at: '#modeBar .modeBtn[data-mode="stopwatch"]', move: 440, pre: 340, click: true, delay: 1200 },
        { at: function () { return '#modeBar .modeBtn[data-mode="' + modeOrig + '"]'; }, move: 440, pre: 340, click: true, delay: 600 }
      ]
    },
    {
      no: 3, sel: '#todoZoneLeft', place: 'bottom', radius: 16, lockTodos: true, enter: 'tl',
      title: '两栏待办',
      text: '把鼠标移到屏幕左右边缘，两栏各自滑出来。',
      play: [
        /* 一整段连着演：左上角出现 → 左栏滑出来（只看，不点）→ 滑到右上角
           → 右栏也滑出来 → 才在右边点一次「添加待办」。早先拆成左右两段各试一次，
           像把同一件事演了两遍。 */
        { enter: 'tl', delay: 320 },
        /* 悬停是真的：面板由 app.js 自己的 500ms 悬停逻辑弹出来，不是直接加类 */
        { at: '#todoZoneLeft', dx: 14, dy: 52, move: 980, pre: 140, tap: false, arrive: function () { zoneEnter('L'); }, delay: HOVER_WAIT },
        { focus: '#todoZoneLeft .todoPanel', delay: 620 },
        /* 滑到右上角：两栏并排看一遍 */
        { at: '#todoZoneRight', dx: 50, dy: 52, move: 900, pre: 140, tap: false, arrive: function () { zoneEnter('R'); }, delay: HOVER_WAIT },
        { focus: '#todoZoneRight .todoPanel', delay: 420 },
        /* 只在右栏点一次「添加待办」——弹窗打开时框让开，只留提示卡；看完直接收掉 */
        { at: '#todoZoneRight .addBtn', move: 480, pre: 340, click: true, delay: 2400, spotOff: true },
        { run: function () { leaveTodos(); }, delay: 420 }
      ]
    },
    {
      no: 4, sel: '#ambientBtn', place: 'right', radius: '50%', gap: 18, enter: 'tr',
      /* 浮窗打开后，圈才放大到整个浮窗 —— 那才是「打开后的完整界面」 */
      demoSel: '#ambientPanel', demoPlace: 'right', demoRadius: 18,
      /* 不再写死兜底坐标：音量键在演示开始时会被 setDemo(true) 放出来，
         框直接量它的真实矩形（含安全区 / 触控端放大后的尺寸） */
      demo: function (on) { setDemo(on); },
      title: '白噪音',
      text: '点这个音量键，挑一个场景陪着你。',
      play: [
        { enter: 'tr', delay: 320 },
        /* 真的点一下音量键：浮窗是「点出来的」，框也从圆按钮放大到整个浮窗 */
        { at: '#ambientBtn', move: 1020, pre: 520, click: true, delay: 820, panelOpen: true },
        { chips: true, delay: 760 },
        /* 总开关点开 → 再点回去：演示「开着是什么样」，但不在用户头上留个半开的状态。
           注意真正的 checkbox 是 0×0 的（滑块是画在 ::before 上的），所以指针指
           滑块本体、点的是 input —— click 给选择器就表示「点它而不是点 at」。 */
        { at: '#ambientPanel .ambHeader .switch', click: '#ambMasterToggle', move: 580, pre: 340, delay: 1500 },
        { at: '#ambientPanel .ambHeader .switch', click: '#ambMasterToggle', move: 0, pre: 140, delay: 900 },
        /* 关浮窗不做「指针滑回音量键再点」：直接收掉 */
        { run: function () { closeAmbientPanel(); }, chips: false, delay: 380 }
      ]
    },
    {
      no: 5, sel: '#fsBtn', place: 'top', radius: '50%', gap: 16, hold: true, enter: 'br',
      title: '全屏',
      text: '按 F 或点这里。',
      play: [
        { enter: 'br', delay: 320 },
        /* 全屏必须由真人手势触发，自动点击无效，所以这里只把指针落上去 */
        { at: '#fsBtn', move: 920, pre: 620, tap: false, delay: 700 }
      ]
    }
  ];

  function $(s) { return document.querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function seen() {
    try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
  }
  function markSeen() {
    try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
  }

  function ambientEnabled() {
    try {
      return !!(window.StudyAmbient && window.StudyAmbient.getState().uiEnabled);
    } catch (e) { return false; }
  }

  /* ===== 引导期间强制常显的控件 =====
     模式栏 / 全屏按钮平时靠 mousemove 加减 .show，引导时鼠标一动就没了。
     这里只打一个根标记，显隐交给 CSS 的 !important 覆盖。 */
  function holdUI(on) {
    var html = document.documentElement;
    if (on) html.setAttribute('data-coach', '1');
    else html.removeAttribute('data-coach');
  }

  /* ===== 白噪音演示态 =====
     早先这里只「假装」：摘掉 .is-off 让按钮显出来、直接给浮窗加 .show，
     可 StudyAmbient 那边的功能开关还是关的 —— 用户去点总开关、点预设，
     全被 `if (!uiEnabled) return` 挡回来，一点反应都没有（用户原话「为什么点不了」）。
     现在给引擎开一个 demoBypass，浮窗由指针真的点出来。 */
  function setDemo(on) {
    if (!!on === demoOn) return;
    demoOn = !!on;
    var A = window.StudyAmbient;
    var btn = $('#ambientBtn'), panel = $('#ambientPanel');
    if (on) {
      /* 功能没开时音量键是 display:none，先放出来，等指针去点它 */
      if (btn) btn.classList.remove('is-off');
      if (A && A.setDemoBypass) A.setDemoBypass(true);
    } else {
      panelOpen = false;
      if (A && A.setDemoBypass) A.setDemoBypass(false);
      /* 用户真把声音打开了 → 把功能开关一起打开，别留下「在响但入口没了」的矛盾状态；
         没开就回落到原样（按钮收起、浮窗关掉） */
      var playing = false;
      try { playing = !!(A && A.getState().enabled); } catch (e) { playing = false; }
      if (playing && A && A.setFeatureEnabled) {
        A.setFeatureEnabled(true);
        if (btn) btn.classList.remove('is-off');
      } else if (btn) {
        btn.classList.toggle('is-off', !ambientEnabled());
      }
      if (panel) panel.classList.remove('show');
    }
  }

  /* ===== 两栏待办 =====
     不用「摆样子」的加类：直接派发 mouseenter / mouseleave，走 app.js 自己的
     悬停逻辑（500ms 后 showPanel），所以看到的就是用户真把鼠标挪过去的样子。 */
  function zoneOf(side) { return $(side === 'L' ? '#todoZoneLeft' : '#todoZoneRight'); }
  function setZone(side, on) {
    var z = zoneOf(side);
    if (!z) return;
    z.classList.toggle('hovered', on);
    var p = z.querySelector('.todoPanel');
    if (p) p.classList.toggle('show', on);
  }
  function zoneEnter(side) {
    var z = zoneOf(side);
    if (!z) return;
    try { z.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); } catch (e) {}
  }
  function zoneLeave(side) {
    var z = zoneOf(side);
    if (!z) return;
    try { z.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false })); } catch (e) {}
  }
  function closeTodoBox() {
    var box = $('#todoAddBox');
    if (!box || !box.classList.contains('show')) return;
    var c = $('#todoAddClose');
    if (c) { try { c.click(); return; } catch (e) {} }
    box.classList.remove('show');
    box.setAttribute('aria-hidden', 'true');
  }
  /* 演示收尾统一「直接消失」：不做指针滑过去再点那套动画。
     设置面板关掉时连带把二级浮窗一起收干净。 */
  function closeSettingsDirect() {
    var st = $('#settings');
    if (!st || !st.classList.contains('show')) return;
    st.style.transition = 'none';
    st.classList.remove('show');
    void st.offsetWidth;
    st.style.transition = '';
    ['#fontDetail', '#bgDetail', '#cropModal', '#datePickerPopover'].forEach(function (s) {
      var el = $(s);
      if (el) el.classList.remove('show');
    });
  }
  function closeAmbientPanel() {
    var p = $('#ambientPanel');
    if (p) p.classList.remove('show');
    panelOpen = false;
  }
  /* 演示结束：解锁 → 关弹窗 → 两栏一起收回（之后完全跟着用户自己的鼠标） */
  function leaveTodos() {
    todoLock = false;
    closeTodoBox();
    zoneLeave('L'); zoneLeave('R');
    setZone('L', false); setZone('R', false);
  }

  /* ===== 鼠标指针 ===== */
  function cursorTransform(x, y) {
    return 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  /* 瞬移（不动画）——入场就位、以及视口变化后重新对位 */
  function placeCursor(x, y) {
    if (!cursorEl) return;
    clearTimeout(cursorHideTimer);
    cursorEl.style.transitionDuration = '0ms';
    cursorEl.style.transform = cursorTransform(x, y);
    void cursorEl.offsetWidth;   // 强制回流：下一次移动才会真的走过渡
    cursorEl.classList.add('show');
  }
  function moveCursor(x, y, ms) {
    if (!cursorEl) return;
    clearTimeout(cursorHideTimer);
    cursorEl.style.transitionDuration = (ms == null ? 620 : ms) + 'ms';
    cursorEl.style.transform = cursorTransform(x, y);
    cursorEl.classList.add('show');
  }
  function hideCursor() {
    if (cursorEl) cursorEl.classList.remove('show');
  }
  function tapCursor() {
    if (!cursorEl) return;
    cursorEl.classList.remove('tap');
    void cursorEl.offsetWidth;   // 强制回流，让动画能重播
    cursorEl.classList.add('tap');
    /* 落点打一圈微光，和真实点击同一套反馈（CSS 的负外边距已经把指尖对到 translate 落点） */
    var m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(cursorEl.style.transform || '');
    if (m && window.TapPulse && TapPulse.fireAt) {
      TapPulse.fireAt(+m[1], +m[2]);
    }
  }

  function cornerPos(name) {
    var W = window.innerWidth, H = window.innerHeight, m = 48;
    if (name === 'bl') return { x: m, y: H - m };
    if (name === 'tr') return { x: W - m, y: m + 16 };
    if (name === 'tl') return { x: m, y: m + 16 };
    return { x: W - m, y: H - m };
  }

  /* ===== 浮窗里的小高亮框（介绍几种场景） ===== */
  var CHIP_SEL = [
    '#ambientPanel .ambPresetBtn:nth-child(1)',
    '#ambientPanel .ambPresetBtn:nth-child(2)',
    '#ambientPanel .ambPresetBtn:nth-child(3)',
    '#ambientPanel .ambPresetBtn:nth-child(4)',
    '#ambientPanel .ambPresetBtn:nth-child(5)'
  ];
  function setChips(list) {
    chipSel = list || null;
    if (!chipsEl) return;
    chipsEl.innerHTML = '';
    if (!chipSel) { chipsEl.classList.remove('show'); return; }
    var n = 0;
    for (var i = 0; i < chipSel.length; i++) {
      var el = $(chipSel[i]);
      if (!el) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      var d = document.createElement('div');
      d.className = 'coachChip';
      d.style.left = Math.round(r.left - 4) + 'px';
      d.style.top = Math.round(r.top - 4) + 'px';
      d.style.width = Math.round(r.width + 8) + 'px';
      d.style.height = Math.round(r.height + 8) + 'px';
      chipsEl.appendChild(d);
      n++;
    }
    chipsEl.classList.toggle('show', n > 0);
  }

  /* ===== 动作序列 ===== */
  function playSeq(seq) {
    if (!seq || !seq.length) return;
    var token = ++playToken;
    var i = 0;
    function step() {
      if (!active || token !== playToken) return;
      if (i >= seq.length) { enterHandoff(); return; }
      var a = seq[i++];

      if (a.chips !== undefined) setChips(a.chips ? CHIP_SEL : null);
      if (a.spotOff) setSpot(false);
      if (a.spotOn) setSpot(true);
      if (a.focus) { focusSel = a.focus; paint(); }
      if (a.run) { try { a.run(); } catch (e) { /* 忽略 */ } }

      if (a.enter) {
        var c = cornerPos(a.enter);
        placeCursor(c.x, c.y);
        timers.push(setTimeout(step, a.delay || 280));
        return;
      }
      if (a.hide) {
        hideCursor();
        if (a.delay) timers.push(setTimeout(step, a.delay));
        else step();
        return;
      }
      if (!a.at) {
        if (a.delay) { timers.push(setTimeout(step, a.delay)); return; }
        step(); return;
      }

      var sel = typeof a.at === 'function' ? a.at() : a.at;
      var el = sel ? $(sel) : null;
      if (!el) { timers.push(setTimeout(step, a.delay || 300)); return; }
      var r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) { timers.push(setTimeout(step, a.delay || 300)); return; }

      var tx = r.left + (a.dx != null ? a.dx : r.width / 2);
      var ty = r.top + (a.dy != null ? a.dy : r.height / 2);
      var moveMs = a.move == null ? 620 : a.move;
      var preMs = a.pre == null ? 140 : a.pre;
      moveCursor(tx, ty, moveMs);

      timers.push(setTimeout(function () {
        if (!active || token !== playToken) return;
        if (a.arrive) { try { a.arrive(); } catch (e) { /* 忽略 */ } }
        if (a.tap !== false) tapCursor();
        if (a.click) {
          /* 自动点开设置的那一下要记个标记：接下来弹出的「设置介绍」不能
             把序列掐断，否则没人去点关闭 */
          if (a.opensSettings) {
            autoOpen = true;
            timers.push(setTimeout(function () { autoOpen = false; }, 3000));
          }
          /* click 可以是 true，也可以是一个选择器：指针指在视觉控件上（比如滑块），
             真正要点的却是藏在下面的 input */
          var hit = (typeof a.click === 'string') ? ($(a.click) || el) : el;
          try { hit.click(); } catch (e) { /* 忽略 */ }
          /* 点开 / 关掉浮窗之后框才换目标 —— 在动作开始时就换，会在还没点之前
             就把框放大到浮窗上（用户看到的是「框先动、按钮后点」） */
          if (a.panelOpen !== undefined) {
            panelOpen = a.panelOpen;
            timers.push(setTimeout(function () {
              if (!active || token !== playToken || paused) return;
              paint();
            }, 120));
          }
          /* 点出来的东西（浮窗 / 弹窗）会改变目标，框跟着走 */
          timers.push(setTimeout(function () {
            if (!active || token !== playToken || paused) return;
            paint();
            if (a.spotOff) placeTipClearOfDialog();
          }, 340));
        }
        timers.push(setTimeout(step, a.delay || 760));
      }, moveMs + preMs));
    }
    step();
  }

  /* 目标元素的可见矩形；隐藏（display:none / 宽度为 0）时返回 null */
  function rectOf(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (!r || r.width < 1 || r.height < 1) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  function targetRect(step) {
    /* 序列中途改圈的目标（边缘 → 面板、按钮 → 浮窗） */
    if (focusSel) {
      var rf = rectOf($(focusSel));
      if (rf) return rf;
    }
    /* 浮窗打开之后才放大到浮窗；没打开时圈还是那个圆按钮 */
    if (demoOn && panelOpen && step.demoSel) {
      var rd = rectOf($(step.demoSel));
      if (rd) return rd;
    }
    var r = rectOf($(step.sel));
    if (!r && step.alt) r = rectOf($(step.alt));
    if (!r && step.fallback) r = step.fallback();
    return r;
  }

  function placeTip(rect, place, gap) {
    var W = window.innerWidth, H = window.innerHeight;
    gap = gap || 18;
    /* 先量高度：内容换行数不同，卡片高度会变 */
    tip.style.left = '0px'; tip.style.top = '0px';
    var tw = tip.offsetWidth || 300, th = tip.offsetHeight || 150;
    var x, y;
    if (place === 'right') {
      x = rect.x + rect.w + gap; y = rect.y + rect.h / 2 - th / 2;
      if (x + tw > W - 14) { place = 'bottom'; }
    }
    if (place === 'left') {
      x = rect.x - gap - tw; y = rect.y + rect.h / 2 - th / 2;
      if (x < 14) { place = 'bottom'; }
    }
    if (place === 'bottom') {
      x = rect.x + rect.w / 2 - tw / 2; y = rect.y + rect.h + gap;
      if (y + th > H - 14) { y = rect.y - gap - th; }
    } else if (place === 'top') {
      x = rect.x + rect.w / 2 - tw / 2; y = rect.y - gap - th;
      if (y < 14) { y = rect.y + rect.h + gap; }
    }
    x = clamp(x, 14, Math.max(14, W - tw - 14));
    y = clamp(y, 14, Math.max(14, H - th - 14));
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
    tip.dataset.place = place;
  }

  /* 「轮到你试试吧！」单独一枚发光胶囊：演完交给用户时才出现，不混进正文 */
  function setTry(on) {
    if (!tryEl) return;
    if (on) tryEl.removeAttribute('hidden');
    else tryEl.setAttribute('hidden', '');
  }

  /* 演完了：提示卡挪到右下角，把画面让给用户自己试 */
  function placeTipCorner() {
    if (!tip) return;
    tip.style.left = '0px'; tip.style.top = '0px';
    var tw = tip.offsetWidth || 300, th = tip.offsetHeight || 150;
    var x = Math.max(14, window.innerWidth - tw - 24);
    var y = Math.max(14, window.innerHeight - th - 24);
    /* 目标自己就在右下角（全屏按钮）：卡片默认位置正好压在它身上，
       改成贴到目标左边，按钮和它那圈高亮框都留得出来 */
    var step = STEPS[idx];
    var r = step ? targetRect(step) : null;
    if (r && x < r.x + r.w + 8 && x + tw > r.x - 8 && y < r.y + r.h + 8 && y + th > r.y - 8) {
      x = Math.max(14, r.x - tw - 24);
    }
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
    tip.dataset.place = 'corner';
  }

  /* ===== 演完 → 交给用户 =====
     文案补一句「试试吧！」，卡片挪到右下角；演示期间打开的东西（设置 / 弹窗 /
     待办面板 / 白噪音浮窗）在这一刻收干净，用户点「继续」才进下一步。 */
  function enterHandoff() {
    if (!active || handoff) return;
    handoff = true;
    hideCursor();
    /* 设置介绍态：卡片本来就贴在面板旁边，只补一句、不挪走 */
    if (paused) {
      setTry(true);
      if (nextBtn) nextBtn.textContent = '继续';
      return;
    }
    var step = STEPS[idx];
    /* 待办那两步：面板已经收起来了，再框住一条热区反而像凭空多了个空框 —— 只留卡片 */
    var hideSpot = !!(step && step.lockTodos);
    if (step && step.lockTodos) leaveTodos();
    focusSel = null;
    spotOff = hideSpot;
    if (spot) spot.style.opacity = hideSpot ? '0' : '';
    paint();
  }

  function setSpot(on) {
    spotOff = !on;
    if (spot) spot.style.opacity = on ? '' : '0';
  }

  /* 高亮框几何：按目标实际矩形 + 8px 留白动态算，不写死尺寸。
     靠屏幕边时不再为了给描边留 6px 而把框夹进目标里（那会「框不全」）——
     宁可描边贴边，也要整圈包住目标。 */
  var lastSpot = { x: -1, y: -1, w: -1, h: -1 };
  function spotGeom(r, step) {
    var W = window.innerWidth, H = window.innerHeight;
    var pad = 8;
    var x = Math.max(0, r.x - pad);
    var y = Math.max(0, r.y - pad);
    var right = Math.min(W, r.x + r.w + pad);
    var bottom = Math.min(H, r.y + r.h + pad);
    if (x > r.x) x = r.x;
    if (y > r.y) y = r.y;
    if (right < r.x + r.w) right = r.x + r.w;
    if (bottom < r.y + r.h) bottom = r.y + r.h;
    var w = Math.max(2, right - x);
    var h = Math.max(2, bottom - y);
    var radius = (demoOn && panelOpen && step.demoRadius) ? step.demoRadius : (step.radius || 16);
    if (typeof radius === 'number') radius = Math.min(radius, h / 2);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), radius: radius };
  }
  function applySpotGeom(g) {
    if (!spot) return;
    spot.style.left = g.x + 'px';
    spot.style.top = g.y + 'px';
    spot.style.width = g.w + 'px';
    spot.style.height = g.h + 'px';
    spot.style.borderRadius = (g.radius === '50%') ? '50%' : g.radius + 'px';
    lastSpot = g;
  }

  /* 目标在动画里会移动 / 变大小（模式栏滑入、浮窗展开、切换模式时宽度变化），
     高亮框每 90ms 对一次实际矩形，始终整圈包住目标，而不是只在切步时量一次 */
  function syncSpot() {
    if (!active || paused || handoff || !spot || spotOff) return;
    var step = STEPS[idx];
    if (!step) return;
    var r = targetRect(step);
    if (!r) return;
    var g = spotGeom(r, step);
    if (Math.abs(g.x - lastSpot.x) < 0.5 && Math.abs(g.y - lastSpot.y) < 0.5 &&
        Math.abs(g.w - lastSpot.w) < 0.5 && Math.abs(g.h - lastSpot.h) < 0.5) return;
    applySpotGeom(g);
    var place = (demoOn && panelOpen && step.demoPlace) ? step.demoPlace : step.place;
    placeTip({ x: g.x, y: g.y, w: g.w, h: g.h }, place, step.gap);
    if (chipSel) setChips(chipSel);
  }

  function paint() {
    var step = STEPS[idx];
    if (!step) return false;
    var r = targetRect(step);
    if (!r) {
      /* 交接态下目标可能已经被收起来（待办面板、白噪音浮窗）：只留卡片，不跳步 */
      if (handoff) { setSpot(false); placeTipCorner(); return true; }
      next(); return false;
    }
    var g = spotGeom(r, step);
    applySpotGeom(g);
    stepEl.textContent = step.no + ' / ' + TOTAL;
    titleEl.textContent = step.title;
    var baseText = typeof step.text === 'function' ? step.text() : step.text;
    textEl.textContent = baseText;
    setTry(handoff);
    nextBtn.textContent = (idx === STEPS.length - 1) ? '知道了' : (handoff ? '继续' : '下一步');
    var place = (demoOn && panelOpen && step.demoPlace) ? step.demoPlace : step.place;
    placeTip({ x: g.x, y: g.y, w: g.w, h: g.h }, place, step.gap);
    if (handoff) placeTipCorner();
    /* 浮窗里那几个小框也跟着重排 */
    if (chipSel) setChips(chipSel);
    return true;
  }

  /* 弹窗打开时，提示卡别被压在弹窗底下（窄屏特别容易撞上） */
  function placeTipClearOfDialog() {
    var box = $('#todoAddBox');
    if (!box || !box.classList.contains('show') || !tip) return;
    var d = box.querySelector('.taPanel');
    if (!d) return;
    var r = d.getBoundingClientRect();
    var t = tip.getBoundingClientRect();
    var overlap = !(t.right < r.left || t.left > r.right || t.bottom < r.top || t.top > r.bottom);
    if (!overlap) return;
    tip.style.left = Math.round(Math.max(14, (window.innerWidth - t.width) / 2)) + 'px';
    tip.style.top = '16px';
  }

  /* ===== 用户自己点开设置：介绍四个分类 ===== */
  function placeTipBySettings() {
    var box = $('#settingsBox');
    if (!box || !tip) return;
    var r = box.getBoundingClientRect();
    var W = window.innerWidth, H = window.innerHeight;
    tip.style.left = '0px'; tip.style.top = '0px';
    var tw = tip.offsetWidth || 300, th = tip.offsetHeight || 150;
    var x, y;
    if (r.right + 16 + tw <= W - 12) { x = r.right + 16; y = r.top + 34; }
    else if (r.left - 16 - tw >= 12) { x = r.left - 16 - tw; y = r.top + 34; }
    else { x = (W - tw) / 2; y = clamp(r.bottom + 12, 12, Math.max(12, H - th - 12)); }
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
  }

  /* 设置里每个分类点开后显示一句简介 —— 用户自己翻的时候能知道这页管什么 */
  var TAB_INTRO = [
    ['appearance', '八款时钟字体、粗细、字间距、秒数大小。'],
    ['backdrop', '深浅模式、壁纸、暗化与模糊、屏幕动态效果。'],
    ['focus', '番茄钟时长、提示音、白噪音混音。'],
    ['date-todo', '目标倒计时、左右两栏待办与字号。'],
    ['about', '版本信息、作者与数据备份。']
  ];

  function enterSettingsIntro() {
    paused = true;
    /* 自动演示点开的（第一步）→ 序列继续，稍后自己关；
       用户手动点开的 → 停掉当前序列，让用户自己探索。 */
    if (!autoOpen) playToken++;
    if (spot) spot.style.opacity = '0';
    hideCursor();
    if (!titleEl) return;
    savedTitle = titleEl.textContent;
    savedText = textEl.textContent;
    savedNext = nextBtn ? nextBtn.textContent : '下一步';
    titleEl.textContent = '设置分五类';
    textEl.textContent = '字体 / 外观 / 专注 / 待办 / 关于。点一个看看，看完点「继续」。';
    if (nextBtn) nextBtn.textContent = '继续';
    placeTipBySettings();
  }

  /* 在设置里切换分类时，把提示卡换成这一类的简介 */
  function watchTabs() {
    var btns = document.querySelectorAll('.sTabBtn');
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          if (!active || !paused || !textEl) return;
          var tab = btn.getAttribute('data-tab');
          for (var k = 0; k < TAB_INTRO.length; k++) {
            if (TAB_INTRO[k][0] === tab) {
              textEl.textContent = TAB_INTRO[k][1];
              placeTipBySettings();
              return;
            }
          }
        });
      })(btns[i]);
    }
  }

  function exitSettingsIntro() {
    paused = false;
    if (spot) spot.style.opacity = spotOff ? '0' : '';
    if (titleEl) {
      titleEl.textContent = savedTitle;
      textEl.textContent = savedText;
      if (nextBtn) nextBtn.textContent = savedNext || '下一步';
    }
    /* 只重画，不重播序列 —— 第一步的序列本来就在跑，重播会把设置再点开一次 */
    paint();
    /* 用户自己先把设置关了：卡片回到右下角的交接位 */
    if (handoff) placeTipCorner();
  }

  var settingsObs = null;
  function watchSettings() {
    var st = $('#settings');
    if (!st || typeof MutationObserver !== 'function') return;
    settingsObs = new MutationObserver(function () {
      if (!active) return;
      var open = st.classList.contains('show');
      if (open && !paused) enterSettingsIntro();
      else if (!open && paused) exitSettingsIntro();
    });
    settingsObs.observe(st, { attributes: true, attributeFilter: ['class'] });
  }

  function clearDemo() {
    STEPS.forEach(function (st) {
      if (st.demo) st.demo(false);
    });
    demoOn = false;
    panelOpen = false;
  }

  function showStep(i) {
    if (i < 0 || i >= STEPS.length) return;
    clearTimers();
    /* 上一步要是还按着两栏待办，先松开并收回（用户可能在看弹窗时直接点了下一步） */
    if (todoLock) leaveTodos();
    clearDemo();
    setChips(null);
    paused = false;
    handoff = false;
    setTry(false);
    focusSel = null;
    spotOff = false;
    if (spot) spot.style.opacity = '';
    hideCursor();
    idx = i;
    var step = STEPS[idx];
    todoLock = !!step.lockTodos;
    if (step.no === 2) {
      var cur = document.querySelector('#modeBar .modeBtn.active');
      modeOrig = (cur && cur.getAttribute('data-mode')) || 'clock';
    }
    if (step.demo) step.demo(true);
    if (!paint()) return;   // 目标不存在时 paint 会自己 next()，这里别再往下走
    /* 平时跟着鼠标隐显的两块（模式栏 / 全屏按钮）在这一步「滑进来」——
       指针刚到、它才出现，观感上就是被指针带出来的（全程仍然常显，不会消失）。
       滑入动画期间 getBoundingClientRect 拿到的是动画中的位置，所以序列要等它停稳
       再开始量（否则指针会飞到屏幕外）。 */
    var dropMs = 0;
    if (step.hold) {
      var he = $(step.sel) || (step.alt ? $(step.alt) : null);
      if (he) {
        dropMs = 470;
        he.classList.remove('coachDrop');
        void he.offsetWidth;
        he.classList.add('coachDrop');
        (function (el) {
          timers.push(setTimeout(function () { el.classList.remove('coachDrop'); }, 720));
        })(he);
      }
    }
    if (dropMs) timers.push(setTimeout(function () { playSeq(step.play); }, dropMs));
    else playSeq(step.play);
  }

  function next() {
    if (!active) return;
    /* 离开这一步：演示期间打开的东西**直接消失**，不做「指针滑过去点掉」的动画 */
    handoff = false;
    setTry(false);
    paused = false;
    closeSettingsDirect();
    closeAmbientPanel();
    closeTodoBox();
    if (todoLock) leaveTodos();
    if (idx >= STEPS.length - 1) { stop(true); return; }
    showStep(idx + 1);
  }

  function stop(mark) {
    if (!active) return;
    active = false;
    playToken++;
    todoLock = false;
    handoff = false;
    setTry(false);
    focusSel = null;
    panelOpen = false;
    clearTimers();
    clearDemo();
    setChips(null);
    leaveTodos();
    holdUI(false);
    hideCursor();
    paused = false;
    if (settingsObs) settingsObs.disconnect();
    if (root) {
      root.classList.remove('show');
      root.setAttribute('aria-hidden', 'true');
    }
    if (mark) markSeen();
  }

  function start(opts) {
    if (active) return;
    if (!root) return;
    if (!(opts && opts.force) && seen()) return;
    /* 设置 / 引导还开着的时候不弹 */
    var st = $('#settings'), ob = $('#onboard');
    if (st && st.classList.contains('show')) return;
    if (ob && ob.classList.contains('show')) return;
    active = true;
    idx = 0;
    root.classList.add('show');
    root.setAttribute('aria-hidden', 'false');
    holdUI(true);
    showStep(0);
  }

  function onKey(e) {
    if (!active) return;
    var k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(true); return; }
    if (k === 'ArrowRight' || k === 'Enter') { e.preventDefault(); e.stopPropagation(); next(); return; }
    if (k === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); showStep(idx - 1); return; }
    /* 空格 / F 等主界面快捷键不要穿透，免得引导时误触发 */
    if (k === ' ' || k === 'f' || k === 'F') { e.preventDefault(); e.stopPropagation(); }
  }

  /* 视口变化（含进出全屏）：框和指针都按新位置重新落一次。
     全屏那一步按钮的图标会从「展开」换成「收起」，
     指针要是还停在旧坐标上就会飘在别处。

     注意：进出全屏的那一瞬，视口尺寸与按钮文案都还没落定，量到的还是旧矩形 ——
     只量一次的话框就停在旧位置（用户看到的「全屏之后框移位了」）。
     所以按新布局连补三拍：立刻、120ms、360ms 各量一次，谁最后量到算谁的。 */
  var vpTimers = [];
  function onViewportChange() {
    if (!active) return;
    vpTimers.forEach(clearTimeout);
    vpTimers = [];
    [0, 120, 360].forEach(function (ms) {
      vpTimers.push(setTimeout(function () {
        requestAnimationFrame(onViewportSettle);
      }, ms));
    });
  }
  function onViewportSettle() {
    if (!active) return;
    if (paused) { placeTipBySettings(); return; }
    if (handoff) { placeTipCorner(); return; }
    var step = STEPS[idx];
    if (!step) return;
    /* 先探一下目标还在不在：全屏切换的瞬间某些元素会短暂量不到，
       直接 paint() 会当成「这一步没有目标」把步骤跳过去 */
    if (!targetRect(step)) return;
    if (!paint()) return;
    var r = targetRect(step);
    if (!r) return;
    var isFs = step.sel === '#fsBtn';
    if (isFs) {
      moveCursor(r.x + r.w / 2, r.y + r.h / 2, 240);
      clearTimeout(cursorHideTimer);
      cursorHideTimer = setTimeout(hideCursor, 2400);
    } else if (cursorEl && cursorEl.classList.contains('show')) {
      placeCursor(r.x + r.w / 2, r.y + r.h / 2);
    }
  }

  function init() {
    root = document.getElementById('coach');
    if (!root) return;
    spot = document.getElementById('coachSpot');
    tip = document.getElementById('coachTip');
    stepEl = document.getElementById('coachStep');
    titleEl = document.getElementById('coachTitle');
    textEl = document.getElementById('coachText');
    tryEl = document.getElementById('coachGo');
    nextBtn = document.getElementById('coachNext');
    skipBtn = document.getElementById('coachSkip');
    cursorEl = document.getElementById('coachCursor');
    chipsEl = document.getElementById('coachChips');
    if (!spot || !tip || !nextBtn || !skipBtn) return;
    /* 指针用那只指引手（util.js 里的 hand 图标），指尖朝上 */
    if (cursorEl && window.StudyUtil && StudyUtil.icon) cursorEl.innerHTML = StudyUtil.icon('hand');

    nextBtn.addEventListener('click', next);
    skipBtn.addEventListener('click', function () { stop(true); });
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onViewportChange);
    document.addEventListener('fullscreenchange', onViewportChange);
    document.addEventListener('webkitfullscreenchange', onViewportChange);
    watchSettings();
    watchTabs();
    setInterval(syncSpot, 90);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyCoach = {
    start: start,
    stop: stop,
    isActive: function () { return active; },
    isDemo: function () { return demoOn; },
    /* 待办那两步只在自动演示期间按住两栏；暂停 / 交接给用户后，鼠标移开即正常收回 */
    isTodoLocked: function () { return active && todoLock && !handoff && !paused; },
    reset: function () { try { localStorage.removeItem(SEEN_KEY); } catch (e) {} }
  };
})();
