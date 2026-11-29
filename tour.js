/**
 * tour.js — 首次引导第二段：功能介绍页
 *
 * 点「开始专注自习」后进入，4 页各介绍一个核心功能：
 *   文字在一角（很大），元素在另一角（也很大，带景深），逐页换位自由搭配。
 * 全屏 Canvas 画元素，DOM 只放文字与翻页控件；颜色沿用开场动画的蓝色系。
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var SERIF = '"Songti SC","STSong","Noto Serif SC","Source Han Serif SC","SimSun","宋体",serif';
  var GEO = '"Outfit","Jost","Avenir Next","Segoe UI",sans-serif';

  var SLIDES = [
    { title: '番茄钟', sub: '即刻专注。', art: 'tomato', pos: 'tl' },
    { title: '正计时', sub: '忘了时间更好。', art: 'dial', pos: 'bl' },
    { title: '雨声壁纸', sub: '换一种心情。', art: 'window', pos: 'tr' },
    { title: '目标待办', sub: '一步一步来。', art: 'list', pos: 'tl' }
  ];

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var tourEl = null, textEl = null, titleEl = null, subEl = null;
  var dotsEl = null, nextBtn = null, skipBtn = null;
  var slide = 0, raf = null, animStart = 0, active = false, busy = false;
  var root = null;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }

  /* ---------- 尺寸 ---------- */
  function sizeOf() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(320, window.innerWidth || 1280);
    H = Math.max(400, window.innerHeight || 800);
    cx = W / 2; cy = H / 2;
    scale = clamp(Math.min(W, H) / 820, 0.58, 1.5);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---------- 元素位置：永远待在文字的对侧 ---------- */
  function artPos(pos, R) {
    var p = { x: cx, y: cy };
    if (pos === 'tl') { p.x = W * 0.70; p.y = H * 0.56; }
    else if (pos === 'bl') { p.x = W * 0.71; p.y = H * 0.34; }
    else if (pos === 'tr') { p.x = W * 0.29; p.y = H * 0.62; }
    else { p.x = W * 0.68; p.y = H * 0.50; }
    p.x = clamp(p.x, R * 1.05 + 16, W - R * 1.05 - 16);
    p.y = clamp(p.y, R * 1.08 + 16, H - R * 1.16 - 16);
    return p;
  }

  /* ---------- 元素：番茄 + 计时环 ---------- */
  function artTomato(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? '#a9c9de' : '#24557d';
    ctx.lineWidth = (far ? 1.1 : 2.6) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 番茄本体：略扁的圆，比正圆更像番茄 */
    ctx.beginPath();
    ctx.ellipse(x, y, R * 1.03, R * 0.96, 0, 0, TAU);
    ctx.stroke();

    var ly = y - R * 0.94;

    /* 蒂与叶：五片叶从中心向外翻，闭合的叶片形状 */
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var ang = -Math.PI / 2 + (i - 2) * 0.64;
      var ex = x + Math.cos(ang) * R * 0.44;
      var ey = ly + Math.sin(ang) * R * 0.22;
      ctx.moveTo(x, ly + R * 0.05);
      ctx.quadraticCurveTo((x + ex) / 2, ey - R * 0.15, ex, ey);
      ctx.quadraticCurveTo((x + ex) / 2, ey + R * 0.07, x, ly + R * 0.05);
    }
    ctx.stroke();

    /* 小梗 */
    ctx.beginPath();
    ctx.moveTo(x, ly + R * 0.03);
    ctx.quadraticCurveTo(x - R * 0.05, ly - R * 0.14, x + R * 0.07, ly - R * 0.26);
    ctx.stroke();

    if (far) { ctx.restore(); return; }

    /* 分瓣：两三条从蒂向下的弧，番茄才有立体感，不至于像苹果 */
    ctx.globalAlpha = a * 0.4;
    ctx.lineWidth = 1.9 * scale;
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(x + s * R * 0.08, y - R * 0.82);
      ctx.quadraticCurveTo(x + s * R * 0.56, y - R * 0.08, x + s * R * 0.30, y + R * 0.74);
      ctx.stroke();
    }

    /* 计时环：外圈一段进行中的弧 + 端点 */
    ctx.globalAlpha = a * 0.85;
    ctx.strokeStyle = '#3a7fae';
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.20, -Math.PI / 2, -Math.PI / 2 + TAU * 0.62);
    ctx.stroke();

    ctx.globalAlpha = a;
    ctx.fillStyle = '#3a7fae';
    ctx.beginPath();
    ctx.arc(x + Math.cos(-Math.PI / 2 + TAU * 0.62) * R * 1.20,
      y + Math.sin(-Math.PI / 2 + TAU * 0.62) * R * 1.20, 4 * scale, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ---------- 元素：时钟 ---------- */
  function artDial(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? '#a9c9de' : '#24557d';
    ctx.lineWidth = (far ? 1.1 : 2.6) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.stroke();

    if (far) { ctx.restore(); return; }

    /* 12 个刻度，从圆环向内 */
    ctx.globalAlpha = a * 0.8;
    ctx.strokeStyle = '#3a7fae';
    ctx.lineWidth = 2 * scale;
    for (var i = 0; i < 12; i++) {
      var ang = -Math.PI / 2 + i / 12 * TAU;
      var long = i % 3 === 0;
      var r1 = R * 0.97, r2 = R * (long ? 0.79 : 0.87);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
      ctx.lineTo(x + Math.cos(ang) * r2, y + Math.sin(ang) * r2);
      ctx.stroke();
    }

    /* 指针（真实时间） */
    var d = new Date();
    var ha = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * TAU - Math.PI / 2;
    var ma = (d.getMinutes() + d.getSeconds() / 60) / 60 * TAU - Math.PI / 2;
    var sa = d.getSeconds() / 60 * TAU - Math.PI / 2;
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#15334f';
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ha) * R * 0.46, y + Math.sin(ha) * R * 0.46);
    ctx.stroke();
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ma) * R * 0.68, y + Math.sin(ma) * R * 0.68);
    ctx.stroke();
    ctx.strokeStyle = '#3a7fae';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(sa) * R * 0.82, y + Math.sin(sa) * R * 0.82);
    ctx.stroke();
    ctx.fillStyle = '#15334f';
    ctx.beginPath(); ctx.arc(x, y, 4 * scale, 0, TAU); ctx.fill();

    /* 外圈日期点 */
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = '#84aecb';
    for (var j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.arc(x + Math.cos(-0.9 + j * 1.5) * R * 1.22, y + Math.sin(-0.9 + j * 1.5) * R * 1.22, 2.6 * scale, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- 元素：窗、雨、窗台上的一盏灯 ---------- */
  function artWindow(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? '#a9c9de' : '#24557d';
    ctx.lineWidth = (far ? 1.1 : 2.4) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var w = R * 1.24, h = R * 1.60;
    var x0 = x - w / 2, y0 = y - h / 2;

    /* 窗框 */
    ctx.strokeRect(x0, y0, w, h);
    if (far) { ctx.restore(); return; }

    /* 中梃：一竖一横 */
    ctx.globalAlpha = a * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y0); ctx.lineTo(x, y0 + h);
    ctx.moveTo(x0, y0 + h * 0.42); ctx.lineTo(x0 + w, y0 + h * 0.42);
    ctx.stroke();

    /* 玻璃上的雨丝：按格子铺满整扇窗，再用确定性偏移抖一下，
       既不会留空档，动画逐帧重绘也不会跳 */
    ctx.globalAlpha = a * 0.48;
    ctx.strokeStyle = '#5d9dc7';
    ctx.lineWidth = 1.5 * scale;
    for (var rc = 0; rc < 4; rc++) {
      for (var rr = 0; rr < 5; rr++) {
        var jx = (((rc * 7 + rr * 13) % 7) - 3) * w * 0.014;
        var jy = (((rc * 5 + rr * 11) % 6) - 3) * h * 0.009;
        var rx = x0 + w * (0.15 + rc * 0.235) + jx;
        var ry = y0 + h * (0.09 + rr * 0.155) + jy;
        var ln = h * (0.055 + ((rc + rr * 3) % 4) * 0.012);
        if (!rr2(rx, ry, x0, y0, w, h)) continue;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - ln * 0.6, ry + ln);
        ctx.stroke();
      }
    }

    /* 窗台 */
    ctx.globalAlpha = a * 0.95;
    ctx.strokeStyle = '#24557d';
    ctx.lineWidth = 2.2 * scale;
    var sy = y0 + h + h * 0.045;
    ctx.beginPath();
    ctx.moveTo(x0 - w * 0.09, sy);
    ctx.lineTo(x0 + w * 1.09, sy);
    ctx.stroke();

    /* 窗台上的小盆栽：整株都在窗台线以下，不会压到窗框 */
    var px2 = x + w * 0.30, py2 = sy + h * 0.035;
    ctx.globalAlpha = a * 0.9;
    ctx.strokeStyle = '#3a7fae';
    ctx.lineWidth = 1.9 * scale;
    ctx.beginPath();
    ctx.moveTo(px2 - w * 0.085, py2);
    ctx.lineTo(px2 + w * 0.085, py2);
    ctx.lineTo(px2 + w * 0.055, py2 + h * 0.095);
    ctx.lineTo(px2 - w * 0.055, py2 + h * 0.095);
    ctx.closePath();
    ctx.stroke();
    /* 五片小椭圆叶从盆口散开 */
    ctx.lineWidth = 1.5 * scale;
    for (var lf = 0; lf < 5; lf++) {
      var la = -Math.PI / 2 + (lf - 2) * 0.44;
      var ex = px2 + Math.cos(la) * w * 0.105;
      var ey = py2 + Math.sin(la) * w * 0.105 - h * 0.012;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(la + Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.030, w * 0.058, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  /* 雨丝别画到边框外 */
  function rr2(px, py, x0, y0, w, h) {
    return px > x0 + w * 0.1 && px < x0 + w * 0.86 && py > y0 + h * 0.08 && py < y0 + h * 0.86;
  }

  /* ---------- 元素：待办清单与笔 ---------- */
  function artList(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? '#a9c9de' : '#24557d';
    ctx.lineWidth = (far ? 1.1 : 2.2) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var rows = 3;
    var gap = R * 0.46;
    var top = y - gap;
    var left = x - R * 0.92;

    for (var i = 0; i < rows; i++) {
      var yy = top + i * gap;
      /* 勾选圆圈 */
      ctx.beginPath();
      ctx.arc(left, yy, R * 0.11, 0, TAU);
      ctx.stroke();
      /* 已勾选的两行横线变淡（像被划掉），未勾的保持实线 */
      ctx.globalAlpha = far ? a : a * (i < 2 ? 0.3 : 1);
      ctx.beginPath();
      ctx.moveTo(left + R * 0.26, yy);
      ctx.lineTo(left + R * 1.5, yy);
      ctx.stroke();
      ctx.globalAlpha = a;
    }

    if (far) { ctx.restore(); return; }

    /* 前两项打勾、并划掉 */
    ctx.strokeStyle = '#3a7fae';
    ctx.lineWidth = 2.4 * scale;
    for (var k = 0; k < 2; k++) {
      var cy2 = top + k * gap;
      ctx.beginPath();
      ctx.moveTo(left - R * 0.055, cy2);
      ctx.lineTo(left + R * 0.005, cy2 + R * 0.065);
      ctx.lineTo(left + R * 0.075, cy2 - R * 0.075);
      ctx.stroke();
    }
    /* 右下角一支笔 */
    ctx.globalAlpha = a * 0.85;
    ctx.strokeStyle = '#24557d';
    ctx.save();
    ctx.translate(x + R * 0.62, y + R * 0.62);
    ctx.rotate(-Math.PI * 0.3);
    var len = R * 1.1;
    ctx.fillStyle = '#24557d';
    ctx.lineWidth = 1.1 * scale;
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.lineTo(-len * 0.35, -len * 0.05);
    ctx.lineTo(-len * 0.35, len * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-len * 0.35, 0);
    ctx.lineTo(len * 0.45, 0);
    ctx.stroke();
    /* 笔夹 + 笔冠：少了这两笔，放大后会被读成箭头 */
    ctx.lineWidth = 1.6 * scale;
    ctx.globalAlpha = a * 0.6;
    ctx.beginPath();
    ctx.moveTo(len * 0.08, -len * 0.062);
    ctx.lineTo(len * 0.38, -len * 0.062);
    ctx.lineTo(len * 0.38, -len * 0.010);
    ctx.stroke();
    ctx.globalAlpha = a * 0.8;
    ctx.beginPath();
    ctx.moveTo(len * 0.45, -len * 0.05);
    ctx.lineTo(len * 0.45, len * 0.05);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  var ART = { tomato: artTomato, dial: artDial, window: artWindow, list: artList };

  /* ---------- 画一页 ---------- */
  function paintArt(progress) {
    var s = SLIDES[slide];
    var R = Math.min(W, H) * 0.235;
    /* 窄屏（手机竖屏）把元素收小，免得压到另一角的文字 */
    if (W < 620) R = Math.min(R, W * 0.175);
    var p = artPos(s.pos, R);
    var fn = ART[s.art] || artDial;
    /* 从开场动画切过来时画布刚被清空，首帧给 45% 不透明度，
       否则会闪一下空白再浮上来 */
    var e = 0.45 + 0.55 * easeOut(progress);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* 远景：向右上偏移 + 放大 + 极淡 —— 这一层才有真正的「景深」 */
    ctx.save();
    ctx.translate(p.x + R * 0.26, p.y - R * 0.24);
    var fs = 1.14 + 0.05 * (1 - e);
    ctx.scale(fs, fs);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, 0.12 * e, true);
    ctx.restore();

    /* 中景：再淡一层、几乎不偏，拉开前后关系 */
    ctx.save();
    ctx.translate(p.x + R * 0.11, p.y - R * 0.10);
    ctx.scale(1.05, 1.05);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, 0.07 * e, true);
    ctx.restore();

    /* 近景：主体，带一点「浮上来」的位移 */
    ctx.save();
    ctx.translate(p.x, p.y + (1 - e) * 16 * scale);
    ctx.scale(0.94 + 0.06 * e, 0.94 + 0.06 * e);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, e, false);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function runArt() {
    if (raf) cancelAnimationFrame(raf);
    animStart = performance.now();
    var dur = 820;
    var step = function (now) {
      if (!active) return;
      var t = clamp((now - animStart) / dur, 0, 1);
      paintArt(t);
      if (t < 1) raf = requestAnimationFrame(step);
      else raf = null;
    };
    raf = requestAnimationFrame(step);
  }

  /* ---------- 文字 ---------- */
  function paintText() {
    var s = SLIDES[slide];
    titleEl.textContent = s.title;
    subEl.textContent = s.sub;
    textEl.className = 'tourText pos-' + s.pos;
    /* 末页之后还有「欢迎来到 · 开始专注自习」那一屏，所以这里只写「继续」 */
    nextBtn.textContent = slide === SLIDES.length - 1 ? '继续' : '下一步';
    var i;
    for (i = 0; i < dotsEl.children.length; i++) {
      dotsEl.children[i].classList.toggle('on', i === slide);
    }
  }

  function buildDots() {
    dotsEl.innerHTML = '';
    for (var i = 0; i < SLIDES.length; i++) {
      var d = document.createElement('span');
      d.className = 'tourDot' + (i === 0 ? ' on' : '');
      dotsEl.appendChild(d);
    }
  }

  function go(next) {
    if (busy || next === slide || next < 0 || next >= SLIDES.length) return;
    busy = true;
    var dir = next > slide ? 1 : -1;
    textEl.style.opacity = '0';
    textEl.style.transform = 'translateY(' + (-14 * dir) + 'px)';
    setTimeout(function () {
      slide = next;
      paintText();
      runArt();
      /* 强制一次回流，让过渡重新触发 */
      void textEl.offsetWidth;
      textEl.style.opacity = '1';
      textEl.style.transform = 'none';
      busy = false;
    }, 210);
  }

  function done() {
    document.dispatchEvent(new CustomEvent('study:tour-done'));
  }

  function onNext() {
    if (slide === SLIDES.length - 1) { done(); return; }
    go(slide + 1);
  }

  function onKey(e) {
    if (!active) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(slide - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      done();
    }
  }

  var touchX = 0, touchY = 0;
  function onTouchStart(e) {
    if (!active || !e.touches.length) return;
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
  }
  function onTouchEnd(e) {
    if (!active || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchX;
    var dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) onNext();
      else go(slide - 1);
    }
  }

  /* ---------- 开关 ---------- */
  function start() {
    if (!tourEl || active) return;
    active = true;
    slide = 0;
    sizeOf();
    buildDots();
    paintText();
    runArt();
    tourEl.classList.add('show');
    tourEl.setAttribute('aria-hidden', 'false');
  }

  function stop() {
    active = false; busy = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (tourEl) {
      tourEl.classList.remove('show');
      tourEl.setAttribute('aria-hidden', 'true');
    }
    if (textEl) { textEl.style.opacity = ''; textEl.style.transform = ''; }
    if (ctx && W) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
    }
  }

  function onResize() {
    if (!active) return;
    sizeOf();
    paintArt(1);
  }

  function init() {
    cv = document.getElementById('obCanvas');
    root = document.getElementById('onboard');
    tourEl = document.getElementById('obTour');
    if (!cv || !tourEl) return;
    ctx = cv.getContext('2d');
    textEl = document.getElementById('tourText');
    titleEl = document.getElementById('tourTitle');
    subEl = document.getElementById('tourSub');
    dotsEl = document.getElementById('tourDots');
    nextBtn = document.getElementById('tourNext');
    skipBtn = document.getElementById('tourSkip');

    nextBtn.addEventListener('click', onNext);
    skipBtn.addEventListener('click', done);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    tourEl.addEventListener('touchstart', onTouchStart, { passive: true });
    tourEl.addEventListener('touchend', onTouchEnd, { passive: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyTour = { start: start, stop: stop, isActive: function () { return active; } };
})();
