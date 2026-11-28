/**
 * intro.js — 自习模拟器首次引导动画（v2.0.2）
 *
 * 全屏 Canvas 2D，零依赖，file:// 双击可用。编排参考：
 *   - 微广 12 周年「词语重组」：先散开 / 外→内聚拢，带轻微旋转与错落延迟
 *   - Particle Text：Fibonacci 黄金角球面分布 + 透视景深，文字形变旋转球
 *   - 粒子时钟：粒子按点阵目标聚合成表盘、刻度与指针
 *
 * 四幕：词云从四周飘入 → 凝聚成旋转的球 → 收拢变成时钟 → 定格，下方浮现欢迎语。
 * 全程可点击 / 按键跳过；prefers-reduced-motion 直接进定格态。
 */
(function () {
  'use strict';

  /* 密集词云：词全部取自产品里真实存在的元素。tier 0 最大、4 最小；2 用强调色。 */
  var WORDS = [
    ['即刻计时', 0], ['番茄钟', 0], ['正计时', 0], ['专注', 0], ['心流', 0], ['自习世界', 0],
    ['沉浸', 1], ['此刻', 1], ['当下', 1], ['时钟', 1], ['目标', 1], ['待办', 1], ['名句', 1], ['壁纸', 1],
    ['TRG', 2], ['开始', 2], ['深呼吸', 2], ['进入状态', 2], ['屏蔽打扰', 2], ['每五分钟', 2],
    ['换一句', 2], ['自定义', 2], ['屏幕效果', 2], ['搜索', 2], ['引导', 2], ['主屏', 2],
    ['专注时长', 3], ['休息时间', 3], ['倒计时', 3], ['秒针', 3], ['分针', 3], ['翻页时钟', 3],
    ['数码管', 3], ['极简', 3], ['深色', 3], ['护眼', 3], ['仪式感', 3], ['陪伴', 3],
    ['记录', 3], ['成长', 3], ['成为自己', 3], ['日拱一卒', 3], ['长期主义', 3], ['自律', 3],
    ['安静', 3], ['慢一点', 3], ['一点点', 3], ['坚持下去', 3], ['循环', 3], ['冲刺', 3],
    ['距离还有', 3], ['边缘待办', 3], ['随手记', 3], ['靠边滑出', 3], ['清单', 3], ['划掉', 3],
    ['星光', 3], ['赶路的人', 3], ['宫崎骏', 3], ['摄影作品', 3], ['Vibe 氛围', 3], ['纯黑', 3],
    ['暗化', 3], ['模糊', 3], ['雨滴', 3], ['玻璃雨', 3], ['细雨', 3], ['飘雪', 3],
    ['微尘', 3], ['萤火', 3], ['雨声', 3], ['白噪音', 3], ['壁炉', 3], ['潮汐', 3],
    ['声景', 3], ['Harmony', 3], ['Outfit', 3], ['Futura', 3], ['Barlow', 3], ['Avenir Next', 3],
    ['字重', 3], ['字间距', 3], ['秒数样式', 3], ['时钟框', 3], ['日期', 3], ['星期', 3],
    ['字体', 3], ['全屏', 3], ['离线', 3], ['PWA', 3], ['一盏灯', 3], ['一杯茶', 3],
    ['桌前', 3], ['窗外', 3], ['深夜', 3], ['清晨', 3], ['图书馆', 3], ['笔尖', 3],
    ['纸页', 3], ['翻书', 3], ['计划', 3], ['复盘', 3], ['留白', 3], ['呼吸感', 3],
    ['节奏', 3], ['光阴', 3], ['此刻正好', 3], ['时间', 3], ['极细', 3], ['极粗', 3],
    ['年份', 4], ['月日', 4], ['缩小', 4], ['等大', 4], ['快捷键', 4], ['空格', 4],
    ['Esc', 4], ['设置', 4], ['主音量', 4], ['粒子', 4], ['微动', 4], ['纯净', 4],
    ['无打扰', 4], ['顺序', 4], ['完成', 4], ['专注提示音', 4], ['翻页', 4], ['自由', 4],
    ['别急', 4], ['再五分钟', 4], ['居中', 4], ['9:41', 4], ['12:34', 4], ['25 分钟', 4],
    ['5 分钟', 4], ['一页显示完', 4], ['加油', 4], ['慢慢来', 4]
  ];

  var GOLDEN = Math.PI * (3 - Math.sqrt(5));
  /* 中文衬线：苹果走宋体 / 思源宋体，Windows 走宋体。衬线笔画细，
     小字号比无衬线吃亏，所以档位整体略放大，字重只用衬线真实存在的 400 / 600 / 700。 */
  var FONT_STACK = '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "SimSun", "宋体", serif';
  var SIZES = [33, 26, 19.5, 15.5, 12.5];
  var WEIGHTS = [700, 600, 400, 400, 400];
  var P_CLOUD = 1800, P_SPHERE = 1700, P_CLOCK = 1800;   // 三幕时长，合计约 5.3s，节奏更从容

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var particles = [], clockTargets = [], accent = '#5fd08a';
  var raf = null, timer = null, startedAt = 0, phase = -1, finished = false, playing = false;
  var root = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  /* 飞入用减速曲线（落位自然）；幕与幕之间用平滑的 S 曲线，起手收尾都不突兀 */
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function smoothstep(a, b, x) { var t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* 衬线笔画细，小字比无衬线更吃亮度，所以低档位透明度不再压得太狠 */
  function colorOf(tier) {
    if (tier === 2) return accent;
    if (tier <= 1) return '#ffffff';
    if (tier === 3) return 'rgba(255,255,255,.84)';
    return 'rgba(255,255,255,.64)';
  }

  function sizeOf() {
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cx = W / 2; cy = H * 0.43;
    scale = clamp(Math.min(W, H) / 820, 0.62, 1.4);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* 词云落位：真正的碰撞布局 —— 大词沿黄金角螺旋先占中心，小词往里填缝隙，
     星尘补空白。比单纯按序号铺螺旋密得多，也不会把几个大词叠成一团。 */
  function buildCloud() {
    var n = particles.length;
    var R = Math.min(W, H) * 0.48;
    var sorted = particles.slice().sort(function (a, b) { return a.tier - b.tier; });
    var placed = [];
    var out = Math.max(W, H) * 0.78;

    /* 大词几乎不允许重叠（它们最显眼，一叠就读不出来），
       小词放宽一些，负责把缝隙填满 —— 这样既密实又不糊成一坨 */
    function overlaps(x, y, w, h, tier) {
      var kx = tier <= 1 ? 0.94 : (tier === 2 ? 0.82 : 0.68);
      var ky = tier <= 1 ? 0.98 : (tier === 2 ? 0.88 : 0.80);
      for (var j = 0; j < placed.length; j++) {
        var q = placed[j];
        if (Math.abs(x - q.x) * 2 < (w + q.w) * kx &&
            Math.abs(y - q.y) * 2 < (h + q.h) * ky) return true;
      }
      return false;
    }

    for (var i = 0; i < n; i++) {
      var p = sorted[i];
      var size = SIZES[p.tier] * scale;
      ctx.font = WEIGHTS[p.tier] + ' ' + size.toFixed(1) + 'px ' + FONT_STACK;
      var tw = p.text ? ctx.measureText(p.text).width : 0;
      var th = size * 1.18;
      var pos = null, k, ang, rad, x, y;

      if (p.text) {
        for (k = 0; k < 260; k++) {
          ang = k * GOLDEN;
          rad = R * Math.sqrt(0.04 + 0.96 * (k / 260));
          x = cx + Math.cos(ang) * rad;
          y = cy + Math.sin(ang) * rad * 0.80;
          if (!overlaps(x, y, tw, th, p.tier)) { pos = { x: x, y: y }; break; }
        }
      } else {
        /* 星尘：找文字之间的空隙，找不到就随机散在椭圆里 */
        for (k = 0; k < 80; k++) {
          ang = k * GOLDEN * 1.7;
          rad = R * Math.sqrt(0.02 + 0.98 * (k / 80)) * 1.04;
          x = cx + Math.cos(ang) * rad;
          y = cy + Math.sin(ang) * rad * 0.82;
          if (!overlaps(x, y, 10, 10, 4)) { pos = { x: x, y: y }; break; }
        }
      }
      if (!pos) {
        var a2 = rand(0, Math.PI * 2), r2 = R * Math.sqrt(Math.random()) * 1.03;
        pos = { x: cx + Math.cos(a2) * r2, y: cy + Math.sin(a2) * r2 * 0.80 };
      }
      p.cloudX = pos.x; p.cloudY = pos.y;
      p.cloudRot = rand(-0.05, 0.05);
      if (p.text) placed.push({ x: pos.x, y: pos.y, w: tw, h: th });

      var a3 = rand(0, Math.PI * 2);
      p.startX = cx + Math.cos(a3) * out;
      p.startY = cy + Math.sin(a3) * out;
      p.startRot = rand(-0.5, 0.5);
      /* 起点与落点之间给一个垂直偏移的控制点：飘入走轻微弧线，不是直线冲进来 */
      var mx = (p.startX + p.cloudX) / 2, my = (p.startY + p.cloudY) / 2;
      var dx = p.cloudX - p.startX, dy = p.cloudY - p.startY;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var bend = rand(-0.16, 0.16) * len;
      p.ctrlX = mx - dy / len * bend;
      p.ctrlY = my + dx / len * bend;
      p.delay = rand(0, 0.34);
      p.phase = rand(0, Math.PI * 2);
      p.x = p.startX; p.y = p.startY; p.rot = p.startRot;
    }
  }

  /* 时钟目标：密实外圈 + 12 刻度 + 时/分/秒针 + 内环与星尘，指针按当下真实时间 */
  function buildClock() {
    var n = particles.length, R = Math.min(W, H) * 0.235, out = [], i, a;
    var ring = Math.round(n * 0.60);
    for (i = 0; i < ring; i++) {
      a = -Math.PI / 2 + i / ring * Math.PI * 2;
      out.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, big: false });
    }
    for (i = 0; i < 12; i++) {
      a = -Math.PI / 2 + i / 12 * Math.PI * 2;
      out.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, big: true });
    }
    var d = new Date();
    var ha = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    var ma = (d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2 - Math.PI / 2;
    var sa = d.getSeconds() / 60 * Math.PI * 2 - Math.PI / 2;
    var hands = [[ha, R * 0.50, 10], [ma, R * 0.72, 13], [sa, R * 0.84, 15]];
    for (var h = 0; h < hands.length; h++) {
      for (i = 0; i < hands[h][2]; i++) {
        var t = (i + 1) / hands[h][2];
        out.push({ x: cx + Math.cos(hands[h][0]) * hands[h][1] * t,
                   y: cy + Math.sin(hands[h][0]) * hands[h][1] * t, big: false, hand: true });
      }
    }
    /* 剩下的粒子铺成内环 + 低亮度星尘，表盘才不会只有一条细线圈 */
    var rest = n - out.length;
    var innerRing = Math.round(rest * 0.62);
    for (i = 0; i < innerRing; i++) {
      a = -Math.PI / 2 + i / Math.max(1, innerRing) * Math.PI * 2;
      out.push({ x: cx + Math.cos(a) * R * 0.56, y: cy + Math.sin(a) * R * 0.56, big: false, dim: true });
    }
    while (out.length < n) {
      a = rand(0, Math.PI * 2); var rr = R * 0.9 * Math.sqrt(Math.random());
      out.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, big: false, dim: true });
    }
    clockTargets = out.slice(0, n);
  }

  /* 第 2 幕：Fibonacci 球面 + 绕 Y 轴旋转 + 透视景深 */
  function sphereTarget(i, t) {
    var n = particles.length;
    var y = 1 - (i / Math.max(1, n - 1)) * 2;
    var r = Math.sqrt(Math.max(0, 1 - y * y));
    var theta = i * GOLDEN + t * 0.00038;
    var px = Math.cos(theta) * r, pz = Math.sin(theta) * r;
    var R = Math.min(W, H) * 0.33;
    var persp = 3.2 / (3.2 - pz);
    return { x: cx + px * R * persp, y: cy + y * R * persp, depth: (pz + 1) / 2 };
  }

  /* 用「外圈淡光晕 + 实心点」两层圆模拟辉光，比 shadowBlur 便宜得多 */
  function dot(x, y, r, color, alpha, glow) {
    if (alpha <= 0.005) return;
    if (glow) {
      ctx.globalAlpha = alpha * 0.16;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, r * 3.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  /* sc：整体缩放（凝聚成球时字会边淡出边缩小，像化成一捧光点）
     atX / atY：单独指定绘制位置（球幕里字不再跟着球面跑，只轻微向内收） */
  function word(p, alpha, sc, dy, atX, atY) {
    if (alpha <= 0.005 || p.ghost || !p.text) return;
    var k = sc == null ? 1 : sc;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(atX == null ? p.x : atX, (atY == null ? p.y : atY) + (dy || 0));
    ctx.rotate(p.rot);
    ctx.font = WEIGHTS[p.tier] + ' ' + (SIZES[p.tier] * scale * k).toFixed(1) + 'px ' + FONT_STACK;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = colorOf(p.tier);
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }

  function renderCloud(t, now) {
    var k = t / P_CLOUD;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var u = ease((k - p.delay) / (1 - p.delay));
      /* 二次贝塞尔：起手带一点横向分量，落位时切线趋于水平，比直线更柔 */
      var iu = 1 - u;
      p.x = iu * iu * p.startX + 2 * iu * u * p.ctrlX + u * u * p.cloudX;
      p.y = iu * iu * p.startY + 2 * iu * u * p.ctrlY + u * u * p.cloudY;
      p.rot = p.startRot + (p.cloudRot - p.startRot) * u;
      /* 落位后极轻微地浮动，词云不会「死」在某一帧 */
      var bob = Math.sin(now * 0.0011 + p.phase) * 1.8 * u;
      /* 陪衬粒子在飘入阶段只是极淡的星尘，几乎不抢词的视觉 */
      if (p.ghost) dot(p.x, p.y + bob, 0.9 * scale, accent, Math.min(0.11, u * 0.11));
      else word(p, Math.min(1, u * 1.5), 1, bob);
    }
  }

  function renderSphere(t) {
    var k = t / P_SPHERE;
    /* 交叉窗口整体后移：球成形的前半段字还带着，后半段才缩小化掉，
       光点从很淡开始亮 —— 是「字凝成光点」，不是字忽然消失 */
    var wordA = 1 - smoothstep(0.12, 0.74, k);
    var wordSc = 1 - smoothstep(0.06, 0.78, k) * 0.5;
    var dotA = smoothstep(0.22, 0.86, k);
    /* 跟随系数由柔到紧：起手轻，后半段才贴住球面，避免开场猛冲 */
    var follow = 0.045 + 0.075 * smoothstep(0, 0.8, k);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i], s = sphereTarget(i, t);
      p.x += (s.x - p.x) * follow;
      p.y += (s.y - p.y) * follow;
      p.depth = s.depth;
      /* 字只向中心轻收 22% 然后化掉；光点自己飞向球面 —— 避免字全挤在球上糊成一坨 */
      if (wordA > 0.004) {
        var wx = p.cloudX + (cx - p.cloudX) * 0.22 * k;
        var wy = p.cloudY + (cy - p.cloudY) * 0.22 * k;
        word(p, wordA, wordSc, 0, wx, wy);
      }
      var r = ((p.ghost ? 0.8 : 1.2) + s.depth * 1.8) * scale;
      var bright = s.depth > 0.62;
      dot(p.x, p.y, r, bright ? '#ffffff' : accent,
        dotA * (0.30 + s.depth * 0.70) * (p.ghost ? 0.6 : 1), bright);
    }
  }

  function enterClock() {
    var R = Math.min(W, H) * 0.235;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i], c = clockTargets[i];
      p.fromX = p.x;
      p.fromY = p.y;
      var dx = c.x - cx, dy = c.y - cy;
      var rr = clamp(Math.sqrt(dx * dx + dy * dy) / R, 0, 1);
      /* 外圈先落、内圈稍晚：先勾出轮廓，再往里填满，收拢感更顺 */
      p.cdelay = (1 - rr) * 0.24;
    }
  }

  function renderClock(t) {
    var k = t / P_CLOCK;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i], c = clockTargets[i];
      var u = easeInOut((k - p.cdelay) / (1 - p.cdelay));
      p.x = p.fromX + (c.x - p.fromX) * u;
      p.y = p.fromY + (c.y - p.fromY) * u;
      var a = c.big ? 0.95 : (c.dim ? 0.3 : 0.68);
      dot(p.x, p.y, c.big ? 2.7 * scale : (c.dim ? 1.1 : 1.6) * scale,
        c.big ? '#ffffff' : (i % 7 === 0 ? '#ffffff' : accent), a * (0.35 + u * 0.65), c.big);
    }
    /* 描边在最后一段淡入，定格时不会「啪」地多出一整圈线 */
    var ringA = smoothstep(0.60, 0.96, k);
    if (ringA > 0.004) drawClockRing(ringA);
  }

  /* 表盘描边：圆环 + 三根指针 + 中心点。a 为整体不透明度，0 时不画 */
  function drawClockRing(a) {
    if (a <= 0.004) return;
    var R = Math.min(W, H) * 0.235;
    ctx.save();
    ctx.globalAlpha = a * 0.16; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    var d = new Date();
    var ha = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    var ma = (d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2 - Math.PI / 2;
    var sa = d.getSeconds() / 60 * Math.PI * 2 - Math.PI / 2;
    ctx.translate(cx, cy); ctx.lineCap = 'round';
    ctx.globalAlpha = a * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ha) * R * .5, Math.sin(ha) * R * .5); ctx.stroke();
    ctx.globalAlpha = a * 0.82; ctx.lineWidth = 2.2 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ma) * R * .72, Math.sin(ma) * R * .72); ctx.stroke();
    ctx.globalAlpha = a * 0.8; ctx.strokeStyle = accent; ctx.lineWidth = 1.3 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(sa) * R * .84, Math.sin(sa) * R * .84); ctx.stroke();
    ctx.globalAlpha = a; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, 3 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 定格：粒子组成的表盘 + 描边圆环 / 指针，让「时钟的模样」清晰可辨 */
  function drawClockStatic() {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < clockTargets.length; i++) {
      var c = clockTargets[i];
      dot(c.x, c.y, c.big ? 2.7 * scale : (c.dim ? 1.1 : 1.6) * scale,
        c.big ? '#ffffff' : (i % 7 === 0 ? '#ffffff' : accent),
        c.big ? 0.95 : (c.dim ? 0.3 : 0.68), c.big);
    }
    drawClockRing(1);
  }

  function frame(now) {
    if (!playing) return;
    var t = now - startedAt;
    var ph = t < P_CLOUD ? 0 : (t < P_CLOUD + P_SPHERE ? 1 : (t < P_CLOUD + P_SPHERE + P_CLOCK ? 2 : 3));
    if (ph !== phase) { phase = ph; if (ph === 2) enterClock(); }
    ctx.clearRect(0, 0, W, H);
    if (ph === 0) renderCloud(t, now);
    else if (ph === 1) renderSphere(t - P_CLOUD);
    else if (ph === 2) renderClock(t - P_CLOUD - P_SPHERE);
    else { drawClockStatic(); finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return;
    finished = true; playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    drawClockStatic();
    if (root) root.classList.add('obFinal');
    /* 秒针每秒走一格，让定格的时钟真的在走 */
    if (timer) clearInterval(timer);
    timer = setInterval(drawClockStatic, 1000);
  }

  function stop() {
    playing = false; finished = false; phase = -1;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (root) root.classList.remove('obFinal');
    if (ctx && W) ctx.clearRect(0, 0, W, H);
  }

  function play(opts) {
    var o = opts || {};
    if (!cv) return;
    stop();
    sizeOf();
    var cs = getComputedStyle(document.documentElement);
    accent = (cs.getPropertyValue('--color-accent') || '').trim() || '#5fd08a';
    /* 每个词配 2 颗纯光点陪衬：飘入时只是淡星尘，聚成球 / 时钟时才有足够密度 */
    particles = [];
    WORDS.forEach(function (w) {
      particles.push({ text: w[0], tier: w[1], ghost: false, x: 0, y: 0, rot: 0, delay: 0, depth: 0.5 });
      for (var g = 0; g < 2; g++) {
        particles.push({ text: '', tier: 4, ghost: true, x: 0, y: 0, rot: 0, delay: 0, depth: 0.5 });
      }
    });
    buildCloud(); buildClock();
    if (root) root.classList.remove('obFinal');
    if (o.reduced) { finish(); return; }
    playing = true; finished = false; phase = -1;
    startedAt = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function onKey(e) {
    if (!root || !root.classList.contains('show') || finished) return;
    if (e.key === 'Tab') return;
    finish();
  }
  function onResize() {
    if (!root || !root.classList.contains('show')) return;
    if (finished) { sizeOf(); buildClock(); drawClockStatic(); }
    else finish();   // 动画途中改尺寸，直接给定格画面，避免坐标错乱
  }

  function init() {
    cv = document.getElementById('obCanvas');
    root = document.getElementById('onboard');
    if (!cv || !root || !cv.getContext) return;
    ctx = cv.getContext('2d');
    cv.addEventListener('click', finish);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyIntro = { play: play, finish: finish, stop: stop };
})();
