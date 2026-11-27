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
  var FONT_STACK = '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';
  var SIZES = [34, 27, 20, 14.5, 11];
  var WEIGHTS = [800, 800, 700, 600, 500];
  var P_CLOUD = 1300, P_SPHERE = 1450, P_CLOCK = 1550;   // 三幕时长，合计约 4.3s

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var particles = [], clockTargets = [], accent = '#5fd08a';
  var raf = null, timer = null, startedAt = 0, phase = -1, finished = false, playing = false;
  var root = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }

  function colorOf(tier) {
    if (tier === 2) return accent;
    if (tier <= 1) return '#ffffff';
    if (tier === 3) return 'rgba(255,255,255,.74)';
    return 'rgba(255,255,255,.44)';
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

  /* 词云落位：黄金角螺旋铺满一个略扁的椭圆，大词在中心、小词在外围 */
  function buildCloud() {
    var n = particles.length;
    var R = Math.min(W, H) * 0.43;
    var sorted = particles.slice().sort((a, b) => a.tier - b.tier);
    for (var i = 0; i < n; i++) {
      var t = i / Math.max(1, n - 1);
      var ang = i * GOLDEN;
      var rad = R * Math.sqrt(t);
      var p = sorted[i];
      p.cloudX = cx + Math.cos(ang) * rad + rand(-24, 24);
      p.cloudY = cy + Math.sin(ang) * rad * 0.76 + rand(-18, 18);
      p.cloudRot = rand(-0.09, 0.09);
      var out = Math.max(W, H) * 0.78;
      var a2 = rand(0, Math.PI * 2);
      p.startX = cx + Math.cos(a2) * out;
      p.startY = cy + Math.sin(a2) * out;
      p.startRot = rand(-0.55, 0.55);
      p.delay = rand(0, 0.3);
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
    var theta = i * GOLDEN + t * 0.00048;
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

  function word(p, alpha) {
    if (alpha <= 0.005 || p.ghost || !p.text) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.font = WEIGHTS[p.tier] + ' ' + (SIZES[p.tier] * scale).toFixed(1) + 'px ' + FONT_STACK;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = colorOf(p.tier);
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }

  function renderCloud(t) {
    var k = t / P_CLOUD;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var u = ease((k - p.delay) / (1 - p.delay));
      p.x = p.startX + (p.cloudX - p.startX) * u;
      p.y = p.startY + (p.cloudY - p.startY) * u;
      p.rot = p.startRot + (p.cloudRot - p.startRot) * u;
      /* 陪衬粒子在飘入阶段只是很淡的星尘，不抢词的视觉 */
      if (p.ghost) dot(p.x, p.y, 1.1 * scale, accent, Math.min(0.2, u * 0.2));
      else word(p, Math.min(1, u * 1.6));
    }
  }

  function renderSphere(t) {
    var k = t / P_SPHERE;
    var wordA = Math.max(0, 1 - k * 2.8);
    var dotA = Math.min(1, k * 2.4);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i], s = sphereTarget(i, t);
      p.x += (s.x - p.x) * 0.17;
      p.y += (s.y - p.y) * 0.17;
      p.depth = s.depth;
      if (wordA > 0) word(p, wordA);
      var r = ((p.ghost ? 0.8 : 1.2) + s.depth * 1.8) * scale;
      var bright = s.depth > 0.62;
      dot(p.x, p.y, r, bright ? '#ffffff' : accent,
        dotA * (0.30 + s.depth * 0.70) * (p.ghost ? 0.6 : 1), bright);
    }
  }

  function enterClock() {
    for (var i = 0; i < particles.length; i++) {
      particles[i].fromX = particles[i].x;
      particles[i].fromY = particles[i].y;
    }
  }

  function renderClock(t) {
    var k = t / P_CLOCK;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i], c = clockTargets[i];
      var u = ease((k - p.delay * 0.6) / (1 - p.delay * 0.6));
      p.x = p.fromX + (c.x - p.fromX) * u;
      p.y = p.fromY + (c.y - p.fromY) * u;
      var a = c.big ? 0.95 : (c.dim ? 0.3 : 0.68);
      dot(p.x, p.y, c.big ? 2.7 * scale : (c.dim ? 1.1 : 1.6) * scale,
        c.big ? '#ffffff' : (i % 7 === 0 ? '#ffffff' : accent), a * (0.35 + u * 0.65), c.big);
    }
  }

  /* 定格：粒子组成的表盘 + 描边圆环 / 指针，让「时钟的模样」清晰可辨 */
  function drawClockStatic() {
    ctx.clearRect(0, 0, W, H);
    var R = Math.min(W, H) * 0.235;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    for (var i = 0; i < clockTargets.length; i++) {
      var c = clockTargets[i];
      dot(c.x, c.y, c.big ? 2.7 * scale : (c.dim ? 1.1 : 1.6) * scale,
        c.big ? '#ffffff' : (i % 7 === 0 ? '#ffffff' : accent),
        c.big ? 0.95 : (c.dim ? 0.3 : 0.68), c.big);
    }
    var d = new Date();
    var ha = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    var ma = (d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2 - Math.PI / 2;
    var sa = d.getSeconds() / 60 * Math.PI * 2 - Math.PI / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round';
    ctx.globalAlpha = .9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ha) * R * .5, Math.sin(ha) * R * .5); ctx.stroke();
    ctx.globalAlpha = .82; ctx.lineWidth = 2.2 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ma) * R * .72, Math.sin(ma) * R * .72); ctx.stroke();
    ctx.globalAlpha = .8; ctx.strokeStyle = accent; ctx.lineWidth = 1.3 * scale;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(sa) * R * .84, Math.sin(sa) * R * .84); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, 3 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    if (!playing) return;
    var t = now - startedAt;
    var ph = t < P_CLOUD ? 0 : (t < P_CLOUD + P_SPHERE ? 1 : (t < P_CLOUD + P_SPHERE + P_CLOCK ? 2 : 3));
    if (ph !== phase) { phase = ph; if (ph === 2) enterClock(); }
    ctx.clearRect(0, 0, W, H);
    if (ph === 0) renderCloud(t);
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
