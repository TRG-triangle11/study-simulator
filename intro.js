/**
 * intro.js — 自习模拟器首次引导动画
 *
 * 分镜：密集平面词云淡入 → 横向流动 → 化散成光点聚成球 → 收成一粒光点
 *       → 光点展开成「时钟 + 书本 + 笔」，欢迎语横竖混排浮现
 *
 * 性能取向：
 *   1) 词云是「一次性预渲染的离屏位图」，流动阶段每帧只做一次 drawImage，
 *      不再逐字 fillText / save / restore —— 这是之前卡顿的主因；
 *   2) 球与光点用批量 path（一次 beginPath + 多次 arc + 一次 fill）分三档色绘制；
 *   3) 全程不做 shadowBlur。
 *
 * 视觉：浅色纸底 + 单一蓝色系五档墨色（靠明度分层，不靠色相对比）。
 * 字体三种混排：大字宋体（书卷气）、小字黑体（清晰）、英文几何无衬线。
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var GOLDEN = Math.PI * (3 - Math.sqrt(5));

  /* ---------- 字体：三种字族混排 ---------- */
  var SERIF = '"Songti SC","STSong","Noto Serif SC","Source Han Serif SC","SimSun","宋体",serif';
  var SANS = '"HarmonyOS Sans SC","PingFang SC","Microsoft YaHei","Segoe UI",sans-serif';
  var GEO = '"Outfit","Jost","Avenir Next","Segoe UI",sans-serif';

  /* ---------- 蓝色系五档墨色：深 → 浅 ---------- */
  var TIERS = [
    { size: 37, weight: 700, font: SERIF, color: '#15334f' },
    { size: 26, weight: 400, font: SERIF, color: '#24557d' },
    { size: 18, weight: 600, font: SANS, color: '#3a7fae' },
    { size: 14, weight: 400, font: SANS, color: '#5d9dc7' },
    { size: 11, weight: 400, font: SANS, color: '#84aecb' }
  ];

  /* ---------- 各幕时长 ---------- */
  var P_IN = 700;        // 词云淡入
  var P_FLOW = 2000;     // 横向流动
  var P_SPHERE = 1600;   // 词散成光点、聚成球
  var P_COLLAPSE = 850;  // 球收成一粒光点
  var P_FORGE = 1500;    // 光点展开成图形 + 欢迎语

  /* ---------- 词表：最后一栏 'v' = 竖排，'geo' = 几何无衬线 ---------- */
  var WORDS = [
    /* 产品核心（最大） */
    ['即刻计时', 0], ['番茄钟', 0], ['正计时', 0], ['自习世界', 0], ['心流', 0], ['专注', 0],
    /* 主意象（次大） */
    ['沉浸', 1], ['此刻', 1], ['当下', 1], ['时钟', 1], ['目标', 1], ['待办', 1],
    ['名句', 1], ['壁纸', 1], ['深呼吸', 1], ['进入状态', 1], ['屏蔽打扰', 1], ['自律', 1],
    ['长期主义', 1], ['翻书', 1], ['一盏灯', 1], ['一杯茶', 1], ['图书馆', 1], ['纸上', 1],
    /* 中等 */
    ['TRG', 2, 'geo'], ['开始', 2], ['每五分钟', 2], ['换一句', 2], ['自定义', 2], ['屏幕效果', 2],
    ['搜索', 2], ['专注时长', 2], ['休息时间', 2], ['倒计时', 2], ['秒针', 2], ['分针', 2],
    ['翻页时钟', 2], ['数码管', 2], ['极简', 2], ['护眼', 2], ['仪式感', 2], ['陪伴', 2],
    ['记录', 2], ['成长', 2], ['成为自己', 2], ['日拱一卒', 2], ['安静', 2], ['慢一点', 2],
    ['坚持下去', 2], ['边缘待办', 2], ['随手记', 2], ['靠边滑出', 2], ['清单', 2], ['划掉', 2],
    ['笔尖', 2], ['纸页', 2], ['留白', 2], ['呼吸感', 2], ['节奏', 2], ['光阴', 2],
    ['山高水长', 2], ['一盏台灯', 2],
    /* 竖排：长短错落，横竖相间才有排版感 */
    ['专注', 2, 'v'], ['沉浸', 2, 'v'], ['自习', 2, 'v'], ['心流', 2, 'v'], ['此刻', 2, 'v'],
    ['笔尖', 2, 'v'], ['静', 3, 'v'], ['呼吸', 3, 'v'], ['深夜', 3, 'v'], ['清晨', 3, 'v'],
    ['逐字', 3, 'v'], ['慢读', 3, 'v'], ['墨色', 3, 'v'], ['灯下', 3, 'v'], ['书页', 3, 'v'],
    ['一寸光阴', 3, 'v'], ['不急', 3, 'v'], ['守拙', 3, 'v'],
    /* 小字：产品细项 */
    ['极细', 3], ['极粗', 3], ['字重', 3], ['字间距', 3], ['秒数样式', 3], ['时钟框', 3],
    ['日期', 3], ['星期', 3], ['字体', 3], ['全屏', 3], ['离线', 3], ['PWA', 3, 'geo'],
    ['Harmony', 3, 'geo'], ['Outfit', 3, 'geo'], ['Futura', 3, 'geo'], ['Barlow', 3, 'geo'],
    ['Avenir Next', 3, 'geo'], ['雨滴', 3], ['玻璃雨', 3], ['细雨', 3], ['飘雪', 3],
    ['微尘', 3], ['萤火', 3], ['雨声', 3], ['白噪音', 3], ['壁炉', 3], ['潮汐', 3],
    ['声景', 3], ['暗化', 3], ['模糊', 3], ['宫崎骏', 3], ['摄影作品', 3], ['Vibe 氛围', 3, 'geo'],
    ['纯黑', 3], ['桌前', 3], ['窗外', 3], ['星光', 3], ['赶路的人', 3], ['计划', 3],
    ['复盘', 3], ['时间', 3], ['自由', 3], ['完成', 3], ['顺序', 3], ['粒子', 3],
    ['微动', 3], ['纯净', 3], ['无打扰', 3], ['主音量', 3], ['专注提示音', 3], ['翻页', 3],
    ['一寸', 3], ['案头', 3], ['笔记', 3], ['草稿', 3], ['铅笔', 3], ['墨水', 3],
    /* 最小字：氛围与理念 */
    ['年份', 4], ['月日', 4], ['缩小', 4], ['等大', 4], ['快捷键', 4], ['空格', 4],
    ['Esc', 4], ['设置', 4], ['别急', 4], ['再五分钟', 4], ['居中', 4], ['9:41', 4],
    ['12:34', 4], ['25 分钟', 4], ['5 分钟', 4], ['一页显示完', 4], ['加油', 4], ['慢慢来', 4],
    ['一以贯之', 4], ['笨功夫', 4], ['日积月累', 4], ['把手弄脏', 4], ['先做再说', 4],
    ['情绪稳定', 4], ['莫问前程', 4], ['只问耕耘', 4], ['把灯留着', 4], ['纸短情长', 4],
    ['字里行间', 4], ['一个人的自习室', 4], ['夜航船', 4], ['别怕慢', 4], ['先坐下来', 4],
    ['打开书', 4], ['写两行', 4], ['算一道题', 4], ['背十个词', 4], ['再坚持一分钟', 4],
    ['今天也算数', 4], ['安静的野心', 4], ['不声张', 4], ['事上磨', 4], ['知行合一', 4],
    ['心不旁骛', 4], ['笃行', 4], ['少即是多', 4], ['断网', 4], ['合上手机', 4],
    ['半页笔记', 4], ['把手机放远', 4], ['从十分钟开始', 4], ['不赶时间', 4], ['慢慢来比较快', 4],
    ['做减法', 4], ['留一点余地', 4], ['窗明几净', 4], ['心静自然凉', 4], ['一寸春', 4],
    ['纸灯', 4], ['夜读', 4], ['晨读', 4], ['默写', 4], ['划重点', 4],
    ['半页纸', 4], ['抄一遍', 4], ['做完这道', 4], ['合上书', 4], ['再坐一会', 4],
    ['把光调暗', 4], ['今天', 4], ['明天', 4], ['昨天', 4], ['此刻就好', 4],
    ['不急不躁', 4], ['沉着', 4], ['认真', 4], ['踏实', 4], ['耐心', 4],
    ['一点一点', 4], ['一遍又一遍', 4], ['手感', 4], ['天赋', 4], ['积累', 4],
    ['习惯', 4], ['重复', 4], ['刻意练习', 4], ['复盘一下', 4], ['打个勾', 4],
    ['清空桌面', 4], ['泡杯茶', 4], ['伸个懒腰', 4], ['开窗', 4], ['关灯前', 4]
  ];

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var cloudCv = null, cloudCtx = null, cloudDpr = 1, cloudW = 0, SWAY = 0;
  var items = [], dots = [];
  var raf = null, timer = null, startedAt = 0, phase = -1, finished = false, playing = false;
  var root = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* ---------- 画布与尺寸 ---------- */
  function sizeOf() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(320, window.innerWidth || 1280);
    H = Math.max(400, window.innerHeight || 800);
    cx = W / 2; cy = H / 2;
    scale = clamp(Math.min(W, H) / 820, 0.58, 1.5);

    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    /* 词云离屏位图比视口宽出左右各一个摆动量，平移时永远不会露白 */
    SWAY = clamp(W * 0.045, 24, 78);
    cloudW = W + SWAY * 2;
    cloudDpr = Math.min(2, dpr);
    cloudCv = document.createElement('canvas');
    cloudCv.width = Math.round(cloudW * cloudDpr);
    cloudCv.height = Math.round(H * cloudDpr);
    cloudCtx = cloudCv.getContext('2d');
    cloudCtx.setTransform(cloudDpr, 0, 0, cloudDpr, 0, 0);
  }

  /* ---------- 词云布局：网格占位 + 随机采样，铺满且不叠字 ---------- */
  function buildCloud() {
    items = [];
    dots = [];

    var CELL = 6;
    var gw = Math.ceil(cloudW / CELL) + 2;
    var gh = Math.ceil(H / CELL) + 2;
    var grid = new Uint8Array(gw * gh);
    var list = [];
    var i;

    for (i = 0; i < WORDS.length; i++) {
      var w = WORDS[i];
      var tier = w[1];
      var flag = w[2];
      var tr = TIERS[tier];
      var vertical = flag === 'v';
      var font = flag === 'geo' ? GEO : tr.font;
      var size = tr.size * scale;
      var text = w[0];
      var tw, th;

      if (vertical) {
        tw = size * 1.06;
        th = size * 1.18 * text.length;
      } else {
        cloudCtx.font = tr.weight + ' ' + size.toFixed(1) + 'px ' + font;
        tw = cloudCtx.measureText(text).width;
        th = size * 1.08;
      }
      list.push({
        text: text, tier: tier, vertical: vertical, font: font,
        size: size, weight: tr.weight, color: tr.color, w: tw, h: th
      });
    }

    /* 大字先占位（它们最显眼），同档内先放面积大的 */
    list.sort(function (a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      return b.w * b.h - a.w * a.h;
    });

    function fits(x, y, w2, h2) {
      if (w2 > cloudW - 6 || h2 > H - 6) return false;
      if (x - w2 / 2 < 1 || x + w2 / 2 > cloudW - 1) return false;
      if (y - h2 / 2 < 1 || y + h2 / 2 > H - 1) return false;
      var x0 = Math.floor((x - w2 / 2) / CELL);
      var x1 = Math.floor((x + w2 / 2) / CELL);
      var y0 = Math.floor((y - h2 / 2) / CELL);
      var y1 = Math.floor((y + h2 / 2) / CELL);
      for (var yy = y0; yy <= y1; yy++) {
        var row = yy * gw;
        for (var xx = x0; xx <= x1; xx++) if (grid[row + xx]) return false;
      }
      return true;
    }

    function mark(x, y, w2, h2) {
      var x0 = Math.max(0, Math.floor((x - w2 / 2) / CELL));
      var x1 = Math.min(gw - 1, Math.floor((x + w2 / 2) / CELL));
      var y0 = Math.max(0, Math.floor((y - h2 / 2) / CELL));
      var y1 = Math.min(gh - 1, Math.floor((y + h2 / 2) / CELL));
      for (var yy = y0; yy <= y1; yy++) {
        var row = yy * gw;
        for (var xx = x0; xx <= x1; xx++) grid[row + xx] = 1;
      }
    }

    for (i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.w > cloudW - 8) continue;
      var pos = null;
      /* 三档尝试：原尺寸 → 缩 18% → 缩 34%，密度优先，不轻易丢词 */
      var mul = [1, 0.82, 0.66];
      for (var si = 0; si < mul.length && !pos; si++) {
        var m = mul[si], w2, h2;
        if (m === 1) {
          w2 = it.w; h2 = it.h;
        } else if (it.vertical) {
          w2 = it.size * m * 1.06;
          h2 = it.size * m * 1.18 * it.text.length;
        } else {
          cloudCtx.font = it.weight + ' ' + (it.size * m).toFixed(1) + 'px ' + it.font;
          w2 = cloudCtx.measureText(it.text).width;
          h2 = it.size * m * 1.08;
        }
        if (w2 > cloudW - 8 || h2 > H - 8) continue;
        for (var kk = 0; kk < 700; kk++) {
          var sx2 = rand(w2 / 2 + 2, cloudW - w2 / 2 - 2);
          var sy2 = rand(h2 / 2 + 2, H - h2 / 2 - 2);
          if (fits(sx2, sy2, w2, h2)) {
            pos = { x: sx2, y: sy2 };
            if (m !== 1) { it.size *= m; it.w = w2; it.h = h2; }
            break;
          }
        }
      }
      if (!pos) continue;

      it.x = pos.x; it.y = pos.y;
      mark(pos.x, pos.y, it.w, it.h);
      items.push(it);
    }

    /* 粒子由词生成：大字多给几颗，像从笔画里散出来的光 */
    for (i = 0; i < items.length; i++) {
      var it2 = items[i];
      var cnt = it2.tier <= 1 ? 3 : (it2.tier === 2 ? 2 : 1);
      for (var c = 0; c < cnt; c++) {
        dots.push({
          x: it2.x - SWAY + rand(-it2.w * 0.36, it2.w * 0.36),
          y: it2.y + rand(-it2.h * 0.36, it2.h * 0.36),
          d: 0.45, sh: 1
        });
      }
    }
    /* 再补一层散点，球与光点才够密 */
    while (dots.length < 720) {
      dots.push({ x: rand(0, W), y: rand(0, H), d: 0.45, sh: 1 });
    }
    for (i = 0; i < dots.length; i++) {
      dots[i].sx = dots[i].x; dots[i].sy = dots[i].y;
      /* 两成点压进球体内部：只有壳会显得空，有内层才有体积 */
      dots[i].sh = Math.random() < 0.22 ? rand(0.34, 0.86) : 1;
    }
  }

  /* 词云一次性画进离屏位图 */
  function paintCloud() {
    var g = cloudCtx;
    g.setTransform(cloudDpr, 0, 0, cloudDpr, 0, 0);
    g.clearRect(0, 0, cloudW, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      g.font = it.weight + ' ' + it.size.toFixed(1) + 'px ' + it.font;
      g.fillStyle = it.color;
      if (it.vertical) {
        var lh = it.size * 1.18;
        var y0 = it.y - (it.text.length - 1) * lh / 2;
        for (var j = 0; j < it.text.length; j++) g.fillText(it.text.charAt(j), it.x, y0 + j * lh);
      } else {
        g.fillText(it.text, it.x, it.y);
      }
    }
  }

  /* ---------- 球面目标：sh 把一部分点压进内层，球才有体积 ---------- */
  function spherePos(i, t) {
    var n = dots.length;
    var y = 1 - (i / Math.max(1, n - 1)) * 2;
    var r = Math.sqrt(Math.max(0, 1 - y * y));
    var theta = i * GOLDEN + t * 0.00055;
    var px = Math.cos(theta) * r, pz = Math.sin(theta) * r;
    var R = Math.min(W, H) * 0.30;
    var sh = dots[i].sh || 1;
    var persp = 3.4 / (3.4 - pz);
    return { x: cx + px * R * persp * sh, y: cy + y * R * persp * sh, d: (pz + 1) / 2 };
  }

  var DOT_COLORS = ['#8ab6d4', '#4889b5', '#235f8c'];
  var DOT_ALPHA = [0.6, 0.78, 0.94];

  /* 批量画点：按景深分三档，每档一次 beginPath + 一次 fill */
  function drawDots() {
    var bucket = [[], [], []];
    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      var bi = p.d > 0.7 ? 2 : (p.d > 0.38 ? 1 : 0);
      bucket[bi].push(p.x, p.y, p.r);
    }
    for (var b = 0; b < 3; b++) {
      var arr = bucket[b];
      if (!arr.length) continue;
      ctx.beginPath();
      for (var q = 0; q < arr.length; q += 3) {
        ctx.moveTo(arr[q] + arr[q + 2], arr[q + 1]);
        ctx.arc(arr[q], arr[q + 1], arr[q + 2], 0, TAU);
      }
      ctx.globalAlpha = DOT_ALPHA[b];
      ctx.fillStyle = DOT_COLORS[b];
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* 中心光点：两层圆模拟辉光，比 shadowBlur 便宜 */
  function glow(x, y, r, a) {
    if (a <= 0.004) return;
    ctx.globalAlpha = a * 0.22;
    ctx.fillStyle = '#3a7fae';
    ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, TAU); ctx.fill();
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = '#24557d';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#15334f';
    ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* 流动偏移：FLOW 与 SPHERE 共用，衔接处不会跳 */
  function swayAt(k) {
    return Math.sin(k * 2.3 - 0.5) * SWAY * 0.5 + SWAY * 0.24 * easeInOut(k);
  }

  function drawCloudBitmap(alpha, sc, offsetX, offsetY) {
    if (alpha <= 0.004) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    ctx.drawImage(cloudCv, -SWAY + offsetX, offsetY, cloudW, H);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ---------- 第 1 幕：整屏词云淡入（整体缩放，不做逐字，零卡顿） ---------- */
  function renderCloudIn(t) {
    var k = clamp(t / P_IN, 0, 1);
    var a = smoothstep(0, 0.62, k);
    var sc = 1.075 - 0.075 * easeInOut(k);
    drawCloudBitmap(a, sc, 0, 0);
  }

  /* ---------- 第 2 幕：横向流动 ---------- */
  function renderFlow(t) {
    var k = clamp(t / P_FLOW, 0, 1);
    var sc = 1 + 0.022 * easeInOut(k);
    var dy = Math.sin(k * 2.1) * 5;
    drawCloudBitmap(1, sc, swayAt(k), dy);
  }

  /* ---------- 第 3 幕：词淡出，光点从字上散开、聚成球 ---------- */
  function renderSphere(t) {
    var k = clamp(t / P_SPHERE, 0, 1);

    var cloudA = 1 - smoothstep(0.02, 0.56, k);
    if (cloudA > 0.004) {
      var sc = 1.022 + 0.05 * smoothstep(0, 0.6, k);
      drawCloudBitmap(cloudA, sc, swayAt(1), Math.sin(2.1) * 5);
    }

    var dotA = smoothstep(0.06, 0.5, k);
    var follow = 0.035 + 0.085 * smoothstep(0, 0.9, k);

    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      var s = spherePos(i, t);
      p.x += (s.x - p.x) * follow;
      p.y += (s.y - p.y) * follow;
      p.d = s.d;
      p.r = (1.35 + s.d * 2.2) * scale * dotA;
    }
    drawDots();
  }

  /* 进入收束前，记下每颗点的当前位置 */
  function enterCollapse() {
    for (var i = 0; i < dots.length; i++) {
      dots[i].bx = dots[i].x;
      dots[i].by = dots[i].y;
      dots[i].bd = dots[i].d;
    }
  }

  /* ---------- 第 4 幕：球收成一粒光点 ---------- */
  function renderCollapse(t) {
    var k = easeInOut(clamp(t / P_COLLAPSE, 0, 1));
    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      p.x = p.bx + (cx - p.bx) * k;
      p.y = p.by + (cy - p.by) * k;
      p.d = p.bd * (1 - k * 0.55);
      p.r = (1.35 + p.bd * 2.2) * scale * (1 - k * 0.45);
    }
    drawDots();
    glow(cx, cy, 4.5 * scale, smoothstep(0.45, 1, k));
  }

  /* ---------- 终态几何 ----------
     基准按 800px 视口高设计（tight 缩放），小屏整体等比收紧。
     构图：上排「时钟居中 + 书本左下 + 笔右下」，
           下排「欢迎来到（横排，左）+ 自习世界（竖排，右）」，中间留白。 */
  function finalGeo() {
    var tight = clamp(H / 800, 0.62, 1.35);
    var R = 82 * tight;
    var vSize = 66 * tight;
    var hSize = 35 * tight;
    var vgap = vSize * 1.16;
    /* 竖排四字 + 按钮要挤在同一屏里：先算出文字块能到的最低位置，
       再把整组图形往上顶，矮屏（16:9 带浏览器栏）才不会压住按钮 */
    var vTopMax = H * 0.87 - 46 - (vgap * 3 + vSize * 0.62);
    var gy = Math.min(cy - H * 0.21, vTopMax - R * 1.32 - vSize * 0.86);
    var vTop = gy + R * 1.32 + vSize * 0.86;
    return {
      tight: tight,
      R: R,
      gy: gy,
      vSize: vSize,
      hSize: hSize,
      vgap: vgap,
      vTop: vTop,
      vx: Math.min(cx + W * 0.19, W - vSize * 0.8),
      hx: Math.max(cx - W * 0.21, hSize * 2.6),
      hy: vTop + vSize * 0.30
    };
  }

  /* 时钟：圆环按角度生长，刻度与指针分批浮现 */
  function drawDial(k, g) {
    var ringK = smoothstep(0.02, 0.40, k);
    if (ringK <= 0.002) return;
    var R = g.R, dx = cx, dy = g.gy;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 圆环 */
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#24557d';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.arc(dx, dy, R, -Math.PI / 2, -Math.PI / 2 + TAU * ringK);
    ctx.stroke();

    /* 12 个刻度 */
    var tickK = smoothstep(0.20, 0.62, k);
    if (tickK > 0.002) {
      ctx.strokeStyle = '#3a7fae';
      ctx.lineWidth = 1.7 * scale;
      for (var i = 0; i < 12; i++) {
        var grow = clamp((tickK - i / 12 * 0.55) / 0.45, 0, 1);
        if (grow <= 0) continue;
        var a = -Math.PI / 2 + i / 12 * TAU;
        var outer = R * 0.93, inner = R * (0.93 - (i % 3 === 0 ? 0.15 : 0.085) * grow);
        ctx.globalAlpha = 0.8 * grow;
        ctx.beginPath();
        ctx.moveTo(dx + Math.cos(a) * outer, dy + Math.sin(a) * outer);
        ctx.lineTo(dx + Math.cos(a) * inner, dy + Math.sin(a) * inner);
        ctx.stroke();
      }
    }

    /* 三根指针按当下真实时间 */
    var handK = smoothstep(0.38, 0.78, k);
    if (handK > 0.002) {
      var now = new Date();
      var ha = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * TAU - Math.PI / 2;
      var ma = (now.getMinutes() + now.getSeconds() / 60) / 60 * TAU - Math.PI / 2;
      var sa = now.getSeconds() / 60 * TAU - Math.PI / 2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.92 * handK;
      ctx.strokeStyle = '#15334f';
      ctx.lineWidth = 3.4 * scale;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(ha) * R * 0.46 * handK, dy + Math.sin(ha) * R * 0.46 * handK);
      ctx.stroke();

      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(ma) * R * 0.68 * handK, dy + Math.sin(ma) * R * 0.68 * handK);
      ctx.stroke();

      ctx.globalAlpha = 0.85 * handK;
      ctx.strokeStyle = '#3a7fae';
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(sa) * R * 0.82 * handK, dy + Math.sin(sa) * R * 0.82 * handK);
      ctx.stroke();

      ctx.globalAlpha = handK;
      ctx.fillStyle = '#15334f';
      ctx.beginPath(); ctx.arc(dx, dy, 3 * scale, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 摊开的书本：时钟左下方 */
  function drawBook(k, g) {
    var bk = smoothstep(0.44, 0.82, k);
    if (bk <= 0.002) return;
    var R = g.R;
    var by = g.gy + R * 0.80 + (1 - bk) * 10;
    var bw = R * 0.66, bh = R * 0.55;
    /* 窄屏（手机竖屏）不能让书被左边缘切掉 */
    var bx = Math.max(cx - R * 1.70, bw + 6);

    ctx.save();
    ctx.translate(bx, by);
    ctx.globalAlpha = 0.86 * bk;
    ctx.strokeStyle = '#24557d';
    ctx.lineWidth = 1.9 * scale;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(0, -bh * 0.34);
    ctx.quadraticCurveTo(-bw * 0.5, -bh * 0.62, -bw, -bh * 0.36);
    ctx.lineTo(-bw, bh * 0.34);
    ctx.quadraticCurveTo(-bw * 0.5, bh * 0.10, 0, bh * 0.44);
    ctx.quadraticCurveTo(bw * 0.5, bh * 0.10, bw, bh * 0.34);
    ctx.lineTo(bw, -bh * 0.36);
    ctx.quadraticCurveTo(bw * 0.5, -bh * 0.62, 0, -bh * 0.34);
    ctx.stroke();

    /* 书脊 */
    ctx.globalAlpha = 0.7 * bk;
    ctx.lineWidth = 1.3 * scale;
    ctx.beginPath();
    ctx.moveTo(0, -bh * 0.34);
    ctx.lineTo(0, bh * 0.44);
    ctx.stroke();

    /* 两页上的字迹 */
    ctx.globalAlpha = 0.42 * bk;
    ctx.lineWidth = 1.1 * scale;
    for (var side = -1; side <= 1; side += 2) {
      for (var i = 0; i < 3; i++) {
        var w = bw * (0.62 - i * 0.09);
        var yy = -bh * 0.12 + i * bh * 0.17;
        ctx.beginPath();
        ctx.moveTo(side * bw * 0.16, yy);
        ctx.lineTo(side * (bw * 0.16 + w), yy);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 斜放的笔：时钟右下方 */
  function drawPen(k, g) {
    var pk = smoothstep(0.54, 0.9, k);
    if (pk <= 0.002) return;
    var R = g.R;
    var px = cx + R * 1.62, py = g.gy + R * 0.78 + (1 - pk) * 10;
    var len = R * 1.10;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-Math.PI * 0.31);
    ctx.globalAlpha = 0.88 * pk;
    ctx.strokeStyle = '#24557d';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 笔尖：实心锥形（空心三角会读成箭头） */
    ctx.lineWidth = 1.2 * scale;
    ctx.fillStyle = '#24557d';
    ctx.beginPath();
    ctx.moveTo(-len * 0.52, 0);
    ctx.lineTo(-len * 0.36, -len * 0.052);
    ctx.lineTo(-len * 0.36, len * 0.052);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* 笔杆：一根实心粗线，是「笔」的主要识别特征 */
    ctx.lineWidth = 5 * scale;
    ctx.beginPath();
    ctx.moveTo(-len * 0.36, 0);
    ctx.lineTo(len * 0.46, 0);
    ctx.stroke();

    /* 笔夹：与笔杆平行的一小段 + 右端回钩 */
    ctx.lineWidth = 1.8 * scale;
    ctx.globalAlpha = 0.72 * pk;
    ctx.beginPath();
    ctx.moveTo(len * 0.08, -len * 0.072);
    ctx.lineTo(len * 0.40, -len * 0.072);
    ctx.lineTo(len * 0.40, -len * 0.012);
    ctx.stroke();

    /* 笔冠：笔杆末端一道横线 */
    ctx.globalAlpha = 0.8 * pk;
    ctx.beginPath();
    ctx.moveTo(len * 0.46, -len * 0.055);
    ctx.lineTo(len * 0.46, len * 0.055);
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 欢迎语：横排「欢迎来到」在左，竖排「自习世界」在右，合成 L 形版面 */
  function drawWelcomeText(k, g) {
    if (k <= 0.3) return;
    var vtext = '自习世界';
    var htext = '欢迎来到';
    var vgap = g.vgap;
    var vtop = g.vTop;
    var i;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    /* 竖排四字，自上而下逐字浮现 */
    ctx.font = '400 ' + g.vSize.toFixed(1) + 'px ' + SERIF;
    ctx.fillStyle = '#15334f';
    for (i = 0; i < vtext.length; i++) {
      var a = smoothstep(0.40 + i * 0.07, 0.64 + i * 0.07, k);
      if (a <= 0.004) continue;
      ctx.globalAlpha = a;
      ctx.fillText(vtext.charAt(i), g.vx, vtop + i * vgap);
    }

    /* 横排四字，自左向右晕开 */
    ctx.font = '400 ' + g.hSize.toFixed(1) + 'px ' + SERIF;
    ctx.fillStyle = '#24557d';
    var hgap = g.hSize * 1.26;
    var hx0 = g.hx - hgap * (htext.length - 1) / 2;
    for (i = 0; i < htext.length; i++) {
      var b = smoothstep(0.48 + i * 0.06, 0.72 + i * 0.06, k);
      if (b <= 0.004) continue;
      ctx.globalAlpha = b * 0.94;
      ctx.fillText(htext.charAt(i), hx0 + i * hgap, g.hy);
    }

    /* TRG：几何无衬线小字，落在横排下方 */
    var c = smoothstep(0.64, 0.92, k);
    if (c > 0.004) {
      ctx.globalAlpha = c * 0.85;
      ctx.font = '500 ' + (g.hSize * 0.62).toFixed(1) + 'px ' + GEO;
      ctx.fillStyle = '#3a7fae';
      var tgap = g.hSize * 0.82;
      for (i = 0; i < 3; i++) {
        ctx.fillText('TRG'.charAt(i), g.hx - tgap + i * tgap, g.hy + g.hSize * 1.62);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 第 5 幕：光点展开成终态 ---------- */
  function renderForge(k) {
    var g = finalGeo();

    /* 光点先收掉，让位给线条 */
    var ga = 1 - smoothstep(0.0, 0.22, k);
    if (ga > 0.004) glow(cx, cy, 4.5 * scale, ga);

    drawDial(k, g);
    drawBook(k, g);
    drawPen(k, g);
    drawWelcomeText(k, g);
  }

  function drawStatic() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    renderForge(1);
  }

  /* ---------- 主循环 ---------- */
  function frame(now) {
    if (!playing) return;
    var t = now - startedAt;
    var t1 = P_IN;
    var t2 = t1 + P_FLOW;
    var t3 = t2 + P_SPHERE;
    var t4 = t3 + P_COLLAPSE;
    var t5 = t4 + P_FORGE;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (t < t1) {
      renderCloudIn(t);
    } else if (t < t2) {
      renderFlow(t - t1);
    } else if (t < t3) {
      renderSphere(t - t2);
    } else if (t < t4) {
      if (phase !== 3) { phase = 3; enterCollapse(); }
      renderCollapse(t - t3);
    } else {
      var k = clamp((t - t4) / P_FORGE, 0, 1);
      renderForge(k);
      if (k >= 1) { finish(); return; }
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return;
    finished = true; playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    drawStatic();
    if (root) root.classList.add('obFinal');
    if (timer) clearInterval(timer);
    /* 定格的时钟真的在走：只重画表盘，代价极小 */
    timer = setInterval(drawStatic, 1000);
  }

  function stop() {
    playing = false; finished = false; phase = -1;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (root) root.classList.remove('obFinal');
    if (ctx && W) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
    }
  }

  function play(opts) {
    var o = opts || {};
    if (!cv) return;
    stop();
    sizeOf();
    buildCloud();
    paintCloud();

    if (root) root.classList.remove('obFinal');
    if (o.reduced) { finish(); return; }
    playing = true; finished = false; phase = 0;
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
    if (finished) { sizeOf(); buildCloud(); paintCloud(); drawStatic(); }
    else finish();     // 动画途中改尺寸，直接给定格画面，避免坐标错乱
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
