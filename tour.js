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
  var SERIF = '"Tour Serif","Noto Serif SC","Songti SC","STSong","Source Han Serif SC","SimSun","宋体",serif';
  var GEO = '"Outfit","Jost","Avenir Next","Segoe UI",sans-serif';

  /* 与开场动画同一套思路：浅色底用深蓝线稿，深色底整体系翻成浅蓝。
     ghost 是「远景」那一档，必须比主线稿更淡，景深才拉得开。 */
  var PAL = {
    light: {
      line: '#24557d', lineSoft: '#3a7fae', strong: '#15334f',
      ghost: '#a9c9de', ghost2: '#84aecb', paper: '#f4f9fd'
    },
    dark: {
      line: '#b9d6e9', lineSoft: '#8fbcd8', strong: '#eaf5fd',
      ghost: '#2b4658', ghost2: '#3c627c', paper: '#0b131a'
    }
  };
  var P = PAL.light;
  /* 功能介绍页与开场动画同一套规则：跟着系统深浅色走（主界面固定深色）。 */
  function prefDark() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
    catch (e) { return false; }
  }
  function usePalette() {
    var dark = prefDark();
    P = dark ? PAL.dark : PAL.light;
    var de = document.documentElement;
    if (de && de.setAttribute) de.setAttribute('data-intro', dark ? 'dark' : 'light');
  }
  function mix(hex, a) {
    var r = parseInt(hex.slice(1, 3), 16), g2 = parseInt(hex.slice(3, 5), 16), b2 = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g2 + ',' + b2 + ',' + a + ')';
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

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
    usePalette();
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

  /* ---------- 元素：番茄 + 计时环 ----------
     本体不是正圆：略扁、顶部有个小凹口，两侧有影、左上有一道高光；
     蒂是五片有厚度的叶 + 一段弯梗。环上的「25:00」直接把「番茄钟」说出来。 */
  function artTomato(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? P.ghost : P.line;
    ctx.lineWidth = (far ? 1.1 : 2.4) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var rx = R * 1.02, ry = R * 0.94;
    var cy0 = y - ry * 0.86;          // 蒂的位置

    /* 本体 */
    ctx.beginPath();
    ctx.moveTo(x - rx, y - ry * 0.10);
    ctx.bezierCurveTo(x - rx * 0.97, y - ry * 0.66, x - rx * 0.54, y - ry * 0.97, x - rx * 0.18, y - ry * 0.89);
    ctx.quadraticCurveTo(x, y - ry * 0.80, x + rx * 0.18, y - ry * 0.89);
    ctx.bezierCurveTo(x + rx * 0.54, y - ry * 0.97, x + rx * 0.97, y - ry * 0.66, x + rx, y - ry * 0.10);
    ctx.bezierCurveTo(x + rx * 1.02, y + ry * 0.56, x + rx * 0.55, y + ry * 0.98, x, y + ry * 0.98);
    ctx.bezierCurveTo(x - rx * 0.55, y + ry * 0.98, x - rx * 1.02, y + ry * 0.56, x - rx, y - ry * 0.10);
    ctx.closePath();
    ctx.stroke();

    if (far) { ctx.restore(); return; }

    /* 不再画分瓣线：试过从顶到底的长弧（像括号）和贴两肋的短弧（像引号），
       放大看都不像番茄。蒂 + 略扁的轮廓 + 25:00 已经够读出来了。 */
    /* 左上原本有一小段高光弧，放大看像一道划痕，去掉后更干净 */

    /* 蒂：五片叶，中间那片最长；叶片是闭合的，带一点填充 */
    ctx.globalAlpha = a;
    ctx.lineWidth = 1.9 * scale;
    for (var i = 0; i < 5; i++) {
      var ang = -Math.PI / 2 + (i - 2) * 0.44;
      var len = R * (i === 2 ? 0.40 : (Math.abs(i - 2) === 1 ? 0.46 : 0.36));
      var tipx = x + Math.cos(ang) * len;
      var tipy = cy0 + Math.sin(ang) * len * 0.52;
      ctx.beginPath();
      ctx.moveTo(x, cy0);
      ctx.quadraticCurveTo(x + Math.cos(ang - 0.40) * len * 0.60, cy0 + Math.sin(ang - 0.40) * len * 0.34, tipx, tipy);
      ctx.quadraticCurveTo(x + Math.cos(ang + 0.40) * len * 0.60, cy0 + Math.sin(ang + 0.40) * len * 0.34, x, cy0);
      ctx.fillStyle = mix(P.line, 0.14);
      ctx.fill();
      ctx.stroke();
    }

    /* 梗：从叶心向右上弯出去，末端留一个小结 */
    ctx.lineWidth = 3.2 * scale;
    ctx.strokeStyle = P.strong;
    ctx.beginPath();
    ctx.moveTo(x, cy0 + R * 0.03);
    ctx.quadraticCurveTo(x - R * 0.06, cy0 - R * 0.14, x + R * 0.09, cy0 - R * 0.24);
    ctx.stroke();
    ctx.fillStyle = P.strong;
    ctx.beginPath();
    ctx.arc(x + R * 0.10, cy0 - R * 0.25, R * 0.035, 0, TAU);
    ctx.fill();

    /* 计时环：一圈淡轨道 + 一段进行中的弧 + 两个端点 */
    ctx.strokeStyle = P.ghost2;
    ctx.globalAlpha = a * 0.26;
    ctx.lineWidth = 2.0 * scale;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.20, 0, TAU);
    ctx.stroke();

    var S = 0.62;
    ctx.strokeStyle = P.lineSoft;
    ctx.globalAlpha = a * 0.9;
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.20, -Math.PI / 2, -Math.PI / 2 + TAU * S);
    ctx.stroke();

    ctx.globalAlpha = a;
    ctx.fillStyle = P.lineSoft;
    ctx.beginPath();
    ctx.arc(x, y - R * 1.20, 3.4 * scale, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + Math.cos(-Math.PI / 2 + TAU * S) * R * 1.20,
      y + Math.sin(-Math.PI / 2 + TAU * S) * R * 1.20, 3.8 * scale, 0, TAU);
    ctx.fill();

    /* 环里写上剩余时间 */
    ctx.globalAlpha = a * 0.82;
    ctx.fillStyle = P.strong;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 ' + (R * 0.30).toFixed(1) + 'px ' + GEO;
    ctx.fillText('25:00', x, y + ry * 0.28);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';

    ctx.restore();
  }

  /* ---------- 元素：时钟 ---------- */
  function artDial(x, y, R, a, far) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? P.ghost : P.line;
    ctx.lineWidth = (far ? 1.1 : 2.6) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.stroke();

    if (far) { ctx.restore(); return; }

    /* 12 个刻度，从圆环向内 */
    ctx.globalAlpha = a * 0.8;
    ctx.strokeStyle = P.lineSoft;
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
    ctx.strokeStyle = P.strong;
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
    ctx.strokeStyle = P.lineSoft;
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(sa) * R * 0.82, y + Math.sin(sa) * R * 0.82);
    ctx.stroke();
    ctx.fillStyle = P.strong;
    ctx.beginPath(); ctx.arc(x, y, 4 * scale, 0, TAU); ctx.fill();

    /* 外圈日期点 */
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = P.ghost2;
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
    ctx.strokeStyle = far ? P.ghost : P.line;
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
    ctx.strokeStyle = P.lineSoft;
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
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 2.2 * scale;
    var sy = y0 + h + h * 0.045;
    ctx.beginPath();
    ctx.moveTo(x0 - w * 0.09, sy);
    ctx.lineTo(x0 + w * 1.09, sy);
    ctx.stroke();

    /* 窗台上的小盆栽：整株都在窗台线以下，不会压到窗框 */
    var px2 = x + w * 0.30, py2 = sy + h * 0.035;
    ctx.globalAlpha = a * 0.9;
    ctx.strokeStyle = P.lineSoft;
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

  /* ---------- 元素：待办清单 + 铅笔 ----------
     一叠纸（两层错位轮廓做出厚度）+ 顶部标题 + 四行任务：
     前两行打勾并划掉、第三行进行中、第四行待办；右下角压一支铅笔。 */
  function artList(x, y, R, a, far) {
    var w = R * 1.92, h = R * 2.30;
    var x0 = x - w / 2, y0 = y - h / 2;
    var rad = R * 0.13;

    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = far ? P.ghost : P.line;
    ctx.lineWidth = (far ? 1.0 : 2.0) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 底下那两张纸：错位轮廓就是「一叠」 */
    for (var s2 = 2; s2 >= 1; s2--) {
      ctx.save();
      ctx.translate(w * 0.035 * s2, h * 0.030 * s2);
      ctx.globalAlpha = (far ? a : a * (0.24 - 0.06 * s2));
      rr(x0, y0, w, h, rad);
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalAlpha = a;
    rr(x0, y0, w, h, rad);
    ctx.stroke();

    if (far) { ctx.restore(); return; }

    /* 顶部标题 + 分隔线 */
    ctx.lineWidth = 3.4 * scale;
    ctx.globalAlpha = a * 0.55;
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.10, y0 + h * 0.13);
    ctx.lineTo(x0 + w * 0.46, y0 + h * 0.13);
    ctx.stroke();
    ctx.globalAlpha = a * 0.28;
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.10, y0 + h * 0.19);
    ctx.lineTo(x0 + w * 0.90, y0 + h * 0.19);
    ctx.stroke();

    /* 四行任务 */
    var rows = 4, top = y0 + h * 0.30, gap = h * 0.155;
    var boxR = R * 0.088;
    for (var i = 0; i < rows; i++) {
      var ry2 = top + i * gap;
      var done = i < 2;
      /* 方形勾选框 */
      ctx.globalAlpha = a * (done ? 0.95 : 0.55);
      ctx.lineWidth = 1.8 * scale;
      rr(x0 + w * 0.10 - boxR, ry2 - boxR, boxR * 2, boxR * 2, boxR * 0.36);
      ctx.stroke();
      if (done) {
        ctx.strokeStyle = P.lineSoft;
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(x0 + w * 0.10 - boxR * 0.52, ry2 + boxR * 0.02);
        ctx.lineTo(x0 + w * 0.10 - boxR * 0.12, ry2 + boxR * 0.44);
        ctx.lineTo(x0 + w * 0.10 + boxR * 0.66, ry2 - boxR * 0.46);
        ctx.stroke();
        ctx.strokeStyle = P.line;
      }
      /* 任务线：宽度不同，已完成的更淡并划一道 */
      var lw = w * (done ? 0.50 - i * 0.06 : 0.58 - i * 0.05);
      ctx.globalAlpha = a * (done ? 0.32 : 0.78);
      ctx.lineWidth = (done ? 3.0 : 3.4) * scale;
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.22, ry2);
      ctx.lineTo(x0 + w * 0.22 + lw, ry2);
      ctx.stroke();
      if (done) {
        ctx.globalAlpha = a * 0.34;
        ctx.lineWidth = 1.4 * scale;
        ctx.beginPath();
        ctx.moveTo(x0 + w * 0.215, ry2 + 1);
        ctx.lineTo(x0 + w * 0.215 + lw * 1.04, ry2 + 1);
        ctx.stroke();
      }
    }

    /* 第四行右下角留一句「＋」提示 */
    ctx.globalAlpha = a * 0.4;
    ctx.lineWidth = 2.0 * scale;
    var px2 = x0 + w * 0.22, py2 = top + rows * gap + h * 0.03;
    ctx.beginPath();
    ctx.moveTo(px2 - R * 0.07, py2); ctx.lineTo(px2 + R * 0.07, py2);
    ctx.moveTo(px2, py2 - R * 0.07); ctx.lineTo(px2, py2 + R * 0.07);
    ctx.stroke();

    /* 铅笔：压在纸的右下角外侧 */
    drawPencil(x + w * 0.30, y + h * 0.50, R * 1.12, -0.62, a * 0.95);

    ctx.restore();
    ctx.globalAlpha = 1;
    /* 铅笔里改过 globalAlpha，外层恢复一次 */
    ctx.globalAlpha = a;
  }

  /* 一支铅笔：六棱笔杆 + 削尖段 + 石墨尖 + 金属箍 + 圆头橡皮 */
  function drawPencil(px, py, L, rot, alpha) {
    var w = L * 0.072;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 2.0 * scale;

    /* 笔杆上下两条边 + 一道棱线 */
    ctx.beginPath();
    ctx.moveTo(-L * 0.28, -w);
    ctx.lineTo(L * 0.24, -w);
    ctx.moveTo(-L * 0.28, w);
    ctx.lineTo(L * 0.24, w);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.3;
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-L * 0.28, 0);
    ctx.lineTo(L * 0.24, 0);
    ctx.stroke();

    /* 削尖段：两条边收到笔尖 */
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.0 * scale;
    ctx.beginPath();
    ctx.moveTo(-L * 0.28, -w);
    ctx.lineTo(-L * 0.50, 0);
    ctx.lineTo(-L * 0.28, w);
    ctx.stroke();

    /* 石墨尖 */
    ctx.fillStyle = P.strong;
    ctx.beginPath();
    ctx.moveTo(-L * 0.50, 0);
    ctx.lineTo(-L * 0.42, -w * 0.36);
    ctx.lineTo(-L * 0.42, w * 0.36);
    ctx.closePath();
    ctx.fill();

    /* 金属箍 */
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(L * 0.24, -w); ctx.lineTo(L * 0.24, w);
    ctx.moveTo(L * 0.30, -w); ctx.lineTo(L * 0.30, w);
    ctx.stroke();

    /* 橡皮：圆头 */
    ctx.beginPath();
    ctx.moveTo(L * 0.30, -w);
    ctx.lineTo(L * 0.40, -w);
    ctx.quadraticCurveTo(L * 0.47, 0, L * 0.40, w);
    ctx.lineTo(L * 0.30, w);
    ctx.stroke();

    ctx.restore();
  }

  var ART = { tomato: artTomato, dial: artDial, window: artWindow, list: artList };

  /* ---------- 画一页 ----------
     翻页时新旧两页同时存在：旧页淡出、新页淡入并轻微上浮，
     这样切换是连续的，不会「咔」一下直接换成另一张。 */
  var transIdx = -1;      // 正在淡出的上一页，-1 表示没有过渡
  var entryFlag = true;   // 首次进入（从开场动画切过来）从 45% 不透明度起步，避免闪白

  function paintSlide(idx, mul, progress) {
    if (mul <= 0.004) return;
    var s = SLIDES[idx];
    var R = Math.min(W, H) * 0.235;
    /* 窄屏（手机竖屏）把元素收小，免得压到另一角的文字 */
    if (W < 620) R = Math.min(R, W * 0.175);
    var p = artPos(s.pos, R);
    var fn = ART[s.art] || artDial;
    var grow = 0.96 + 0.04 * progress;

    /* 远景：向右上偏移 + 放大 + 极淡 —— 这一层才有真正的「景深」 */
    ctx.save();
    ctx.translate(p.x + R * 0.26, p.y - R * 0.24);
    ctx.scale(1.14, 1.14);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, 0.12 * mul, true);
    ctx.restore();

    /* 中景：再淡一层、几乎不偏，拉开前后关系 */
    ctx.save();
    ctx.translate(p.x + R * 0.11, p.y - R * 0.10);
    ctx.scale(1.05, 1.05);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, 0.07 * mul, true);
    ctx.restore();

    /* 近景：主体，带一点「浮上来」的位移 */
    ctx.save();
    ctx.translate(p.x, p.y + (1 - progress) * 16 * scale);
    ctx.scale(grow, grow);
    ctx.translate(-p.x, -p.y);
    fn(p.x, p.y, R, mul, false);
    ctx.restore();
  }

  function paintArt(progress) {
    var e = easeOut(progress);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (transIdx >= 0) paintSlide(transIdx, 1 - e, 1);
    paintSlide(slide, entryFlag ? (0.45 + 0.55 * e) : (0.10 + 0.90 * e), progress);
    ctx.globalAlpha = 1;
  }

  function runArt() {
    if (raf) cancelAnimationFrame(raf);
    animStart = performance.now();
    var dur = entryFlag ? 820 : 560;
    var step = function (now) {
      if (!active) return;
      var t = clamp((now - animStart) / dur, 0, 1);
      paintArt(t);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        raf = null;
        transIdx = -1;
        entryFlag = false;
      }
    };
    raf = requestAnimationFrame(step);
  }

  /* ---------- 文字 ---------- */
  function paintText() {
    var s = SLIDES[slide];
    titleEl.textContent = s.title;
    subEl.textContent = s.sub;
    textEl.className = 'tourText pos-' + s.pos;
    /* 末页之后是欢迎页（无按钮，定格 3 秒自动进主界面），所以这里只写「继续」 */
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
    textEl.style.transform = 'translateY(' + (-16 * dir) + 'px)';
    setTimeout(function () {
      transIdx = slide;          // 旧页继续画着，靠 runArt 淡出
      slide = next;
      paintText();
      runArt();
      /* 强制一次回流，让过渡重新触发 */
      void textEl.offsetWidth;
      textEl.style.opacity = '1';
      textEl.style.transform = 'none';
      busy = false;
    }, 190);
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
    transIdx = -1;
    entryFlag = true;
    sizeOf();
    buildDots();
    paintText();
    runArt();
    tourEl.classList.add('show');
    tourEl.setAttribute('aria-hidden', 'false');
  }

  function stop() {
    active = false; busy = false; transIdx = -1; entryFlag = true;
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
    transIdx = -1;
    paintArt(1);
  }

  /* 系统切换深浅色：线稿色跟着翻，重画当前页 */
  function onTheme() {
    if (!active) return;
    sizeOf();
    transIdx = -1;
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
    try {
      var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
      if (mq) {
        if (mq.addEventListener) mq.addEventListener('change', onTheme);
        else if (mq.addListener) mq.addListener(onTheme);
      }
    } catch (e) { /* 没有 media query 就固定浅色 */ }
    tourEl.addEventListener('touchstart', onTouchStart, { passive: true });
    tourEl.addEventListener('touchend', onTouchEnd, { passive: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyTour = { start: start, stop: stop, isActive: function () { return active; } };
})();
