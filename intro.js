/**
 * intro.js — 自习模拟器首次引导：开场动画
 *
 * 分镜：密集词云淡入 → **画面不动，文字成带滚动** → 文字凝聚成光点球
 *       → 全部收成一粒光点 → 光点展开成「时钟 + 书本 + 笔」+ 欢迎语
 *
 * 排版：整屏按水平「带」（band）切分，每条带是一张独立离屏位图：
 *   - 带内文字沿中线排布，字号 / 字重 / 字体族 / 墨色在统一底色上做小幅偏移
 *     （同中有异：一条带一个调子，个别字跳档；异中有同：整屏只有蓝色一系）
 *   - 每条带整条横向循环滚动（相邻带速度不同 → 视差），并叠一层缓慢纵向漂移
 *   - 带与带在垂直方向永不重叠；带内用网格碰撞检测避让，所以字永远不会压字
 *   - 三条带编成一组：第 1、3 条同速同相、第 2 条相位错开 37% →
 *     形成「第一行第三行对齐、第二行整体偏出去一截」的错位版式
 *
 * 性能：每帧只做 ~2 次 drawImage / 带（20 条带 ≈ 40 次），不做逐字 fillText，
 *      不做 shadowBlur；球体粒子按景深分三档批量 path。
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var GOLDEN = Math.PI * (3 - Math.sqrt(5));

  /* ===== 字体栈 =====
     商业字体（华文中宋 / 方正大标宋 / 汉仪玄宋 / 也字工厂港风宋 / 经典粗宋 /
     康熙字典体 / TT Commons / Times New Roman）只在栈里引用系统名：
     本机装了就用原版，别的设备顺序回退到内嵌的开源子集
     （Intro Serif CN ← Noto Serif SC、Intro Serif JP/KR、阿里妈妈方圆体），
     既不会 404，也不会把商业字体文件随网页分发出去。 */
  var FAM = {
    /* 中文衬线：本机装的商业字体按真实字体名排列（华文中宋 / 方正大标宋 / 汉仪玄宋 /
       也字工厂港风宋 / 经典粗宋 / 康熙字典体），没装的设备顺序回退到内嵌的
       Intro Serif CN（Noto Serif SC 子集），所以别的机器看到的也是宋体骨架。 */
    serifCN: '"STZhongsong","华文中宋","FZDaBiaoSong-B06S","方正大标宋简体","HYXuanSong 55S","汉仪玄宋 55S","YEFONTGangFengSong","也字工厂港风宋","经典粗宋简","TpldKangXiDictTrial","TypeLand.com KhangXi Dict Trial","Intro Serif CN","Noto Serif SC","Songti SC","SimSun",serif',
    sansCN: '"HarmonyOS Sans SC","Alimama FangYuanTi VF","Intro Sans CN","Alibaba PuHuiTi","PingFang SC","Microsoft YaHei",sans-serif',
    serifJP: '"ToronoGlitchSerif H1 Heavy","瀞ノグリッチ明朝 H1","Yu Mincho","游明朝","Intro Serif JP","Noto Serif JP","MS Mincho",serif',
    sansJP: '"Yu Gothic","游ゴシック","Intro Sans JP","Noto Sans JP","Meiryo",sans-serif',
    serifKR: '"Batang","AppleMyungjo","Intro Serif KR","Noto Serif KR",serif',
    sansKR: '"Malgun Gothic","AppleGothic","Intro Sans KR","Noto Sans KR",sans-serif',
    serifEN: '"Times New Roman",Times,"TT Commons","Intro Serif CN","Noto Serif SC",serif',
    sansEN: '"TT Commons","Intro Sans CN","Jost","Helvetica Neue","Segoe UI",sans-serif'
  };

  /* 墨色：单一蓝色系五档，靠明度分层。
     深色模式把五档整体翻过来（纸变墨、墨变纸），明度关系不变，
     这样同一套排版在深色底上仍然是「同中有异、异中有同」。 */
  var PAL = {
    light: {
      ink: ['#15334f', '#24557d', '#3a7fae', '#5d9dc7', '#84aecb'],
      line: '#24557d', lineSoft: '#3a7fae', strong: '#15334f',
      glow: ['#3a7fae', '#24557d', '#15334f'],
      dot: ['#8ab6d4', '#4889b5', '#235f8c'],
      paper: '#f4f9fd'
    },
    dark: {
      ink: ['#e9f3fb', '#c8e0f1', '#a2c8e0', '#7aa8c8', '#537f9f'],
      line: '#b9d6e9', lineSoft: '#8fbcd8', strong: '#eaf5fd',
      glow: ['#7fb4d8', '#b9d6e9', '#eaf5fd'],
      dot: ['#a9cbe2', '#7fb0d0', '#d6e9f6'],
      paper: '#0b131a'
    }
  };
  var P = PAL.light;

  /* 跟随系统深浅色：优先读 <html data-theme>（index.html 头部就写好了，不会闪），
     读不到再问 matchMedia。 */
  function prefDark() {
    var de = document.documentElement;
    var t = de && de.getAttribute ? de.getAttribute('data-theme') : null;
    if (t === 'dark') return true;
    if (t === 'light') return false;
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
    catch (e) { return false; }
  }
  function usePalette() { P = prefDark() ? PAL.dark : PAL.light; }
  function mix(hex, a) {
    var r = parseInt(hex.slice(1, 3), 16), g2 = parseInt(hex.slice(3, 5), 16), b2 = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g2 + ',' + b2 + ',' + a + ')';
  }

  /* ===== 词库 =====
     数字 = 权重（0 最大、3 最小），'v' = 竖排。
     中文为主，英文 / 日文 / 韩文占少数；每类都配衬线与黑体两种字体栈。 */
  var CN = [
    ['自习世界', 0, 'v'], ['即刻专注', 0], ['心流', 0], ['沉浸', 0], ['一个下午', 0],
    ['时间', 1], ['番茄钟', 1], ['正计时', 1], ['翻页时钟', 1], ['专注', 1, 'v'],
    ['目标', 1], ['待办', 1], ['深呼吸', 1], ['进入状态', 1], ['图书馆', 1],
    ['深夜', 1, 'v'], ['清晨', 1, 'v'], ['灯下', 1, 'v'], ['书页', 1, 'v'], ['笔尖', 1, 'v'],
    ['留白', 1], ['呼吸感', 1], ['日拱一卒', 1], ['知行合一', 1], ['慢慢来', 1],
    ['此刻', 2, 'v'], ['当下', 2], ['安静', 2], ['节奏', 2], ['光阴', 2],
    ['一盏灯', 2], ['一杯茶', 2], ['翻书', 2], ['自律', 2], ['长期主义', 2],
    ['名句', 2], ['壁纸', 2], ['时钟', 2], ['秒针', 2], ['分针', 2],
    ['极简', 2], ['护眼', 2], ['仪式感', 2], ['陪伴', 2], ['记录', 2],
    ['成长', 2], ['清单', 2], ['划掉', 2], ['随手记', 2], ['边缘待办', 2],
    ['靠边滑出', 2], ['白噪音', 2], ['雨声', 2], ['壁炉', 2], ['潮汐', 2],
    ['声景', 2], ['暗化', 2], ['模糊', 2], ['微尘', 2], ['萤火', 2],
    ['飘雪', 2], ['细雨', 2], ['纯黑', 2], ['居中', 2], ['全屏', 2],
    ['离线', 2], ['设置', 2], ['快捷键', 2], ['数字', 2], ['字重', 2],
    ['字间距', 2], ['秒数', 2], ['日期栏', 2], ['星期一', 2], ['倒计时', 2],
    ['完成', 2], ['复盘', 2], ['计划', 2], ['顺序', 2], ['自由', 2],
    ['专注力', 2], ['进度', 2], ['一小步', 2], ['再一步', 2], ['匀速', 2],
    ['一寸光阴', 3], ['山高水长', 3], ['窗明几净', 3], ['心静自然凉', 3], ['慢慢来比较快', 3],
    ['少即是多', 3], ['断网', 3], ['合上手机', 3], ['半页笔记', 3], ['把手机放远', 3],
    ['从十分钟开始', 3], ['不赶时间', 3], ['做减法', 3], ['留一点余地', 3], ['夜读', 3],
    ['晨读', 3], ['默写', 3], ['划重点', 3], ['抄一遍', 3], ['合上书', 3],
    ['再坐一会', 3], ['把光调暗', 3], ['一点一点', 3], ['一遍又一遍', 3], ['刻意练习', 3],
    ['打个勾', 3], ['清空桌面', 3], ['泡杯茶', 3], ['伸个懒腰', 3], ['开窗', 3],
    ['晨光', 3], ['桌前', 3], ['窗外', 3], ['星光', 3], ['赶路的人', 3],
    ['先坐下来', 3], ['打开书', 3], ['写两行', 3], ['算一道题', 3], ['背十个词', 3],
    ['再坚持一分钟', 3], ['今天也算数', 3], ['安静的野心', 3], ['不声张', 3], ['事上磨', 3],
    ['心不旁骛', 3], ['笃行', 3], ['踏实', 3], ['认真', 3], ['耐心', 3],
    ['沉着', 3], ['手感', 3], ['天赋', 3], ['积累', 3], ['习惯', 3],
    ['重复', 3], ['草稿', 3], ['墨水', 3], ['铅笔', 3], ['案头', 3],
    ['笔记', 3], ['把灯留着', 3], ['今天', 3], ['明天', 3], ['昨天', 3],
    ['此刻就好', 3], ['不急不躁', 3], ['慢一点', 3], ['守拙', 3, 'v'], ['墨色', 3, 'v'],
    ['逐字', 3, 'v'], ['慢读', 3, 'v'], ['静', 3, 'v'], ['呼吸', 3, 'v'], ['不急', 3, 'v'],
    ['一页纸', 3], ['十分钟', 3], ['二十五分钟', 3], ['五分钟', 3], ['加油', 3],
    ['别急', 3], ['别怕慢', 3], ['只问耕耘', 3], ['莫问前程', 3], ['纸短情长', 3],
    ['字里行间', 3], ['夜航船', 3], ['一个人的自习室', 3], ['纸灯', 3], ['半页纸', 3],
    ['做完这道', 3], ['再五分钟', 3], ['灯芯', 3], ['窗台', 3], ['桌面', 3],
    ['木纹', 3], ['纸页声', 3], ['翻页声', 3], ['写下', 3, 'v'], ['读完', 3, 'v']
  ];

  var EN = [
    ['Deep Work', 0], ['Focus', 0], ['Pomodoro', 1], ['Deep Focus', 1], ['Slow Down', 1],
    ['One More Page', 1], ['Flow', 2], ['Timer', 2], ['Study', 2], ['Silence', 2],
    ['Breathe', 2], ['Now', 2], ['Begin', 2], ['Keep Going', 2], ['Finish', 2],
    ['Read', 2], ['Write', 2], ['Think', 2], ['Rest', 2], ['Library', 2],
    ['Desk', 2], ['Lamp', 2], ['Notes', 2], ['Margin', 2], ['Rhythm', 2],
    ['Stillness', 2], ['Momentum', 2], ['Discipline', 2], ['Small Steps', 2], ['Day by Day', 2],
    ['Show Up', 2], ['Open Book', 2], ['Phone Away', 2], ['No Rush', 2], ['One Thing', 2],
    ['Attention', 2], ['Patience', 3], ['Practice', 3], ['Repeat', 3], ['Return', 3],
    ['Not Yet', 3], ['One Page', 3], ['Half Hour', 3], ['Sit Down', 3], ['Look Up', 3],
    ['TRG', 3], ['9:41', 3], ['25:00', 3], ['12:34', 3], ['PWA', 3],
    ['Offline', 3], ['Rain', 3], ['Embers', 3], ['Quiet Hours', 3], ['Paper Light', 3],
    ['Study Room', 3], ['Long Game', 3], ['On Purpose', 3], ['Stay Here', 3]
  ];

  var JP = [
    ['集中', 1], ['静けさ', 1], ['今ここ', 1], ['勉強', 1], ['深呼吸', 1],
    ['一頁ずつ', 2], ['ゆっくり', 2], ['夜の灯り', 2], ['朝の光', 2], ['続ける', 2],
    ['ひとり', 2], ['余白', 2], ['集中力', 2], ['図書館', 2], ['鉛筆', 2],
    ['積み重ね', 2], ['少しずつ', 2], ['まだ大丈夫', 2], ['始めよう', 2], ['静かに', 2],
    ['丁寧に', 3], ['毎日', 3], ['時間', 3], ['読む', 3], ['書く', 3],
    ['覚える', 3], ['休む', 3], ['窓の外', 3], ['本を開く', 3], ['一分一秒', 3],
    ['手を動かす', 3], ['心を整える', 3], ['ただ座る', 3], ['灯りを消して', 3], ['朝', 3, 'v']
  ];

  var KR = [
    ['집중', 1], ['지금', 1], ['여기', 1], ['공부', 1], ['한 페이지', 2],
    ['천천히', 2], ['조용히', 2], ['매일', 2], ['기록', 2], ['목표', 2],
    ['휴식', 3], ['시작', 3], ['계속', 3], ['혼자', 3], ['도서관', 3],
    ['연필', 3], ['책', 3], ['시간', 3], ['마음', 3], ['정리', 3],
    ['한 걸음', 3], ['오늘도', 3], ['책상', 3], ['조명', 3], ['반 페이지', 3]
  ];

  var POOL = { cn: CN, en: EN, jp: JP, kr: KR };

  /* 每条带的基准字号节奏：相邻带平滑过渡、偶发一条大字带当锚点，
     避免「一片小字」和「小字直接跳到巨字」两种都难看的极端 */
  var SEQ = [0.06, 0.13, 0.24, 0.40, 0.26, 0.15, 0.09, 0.20, 0.34,
             0.60, 0.92, 0.62, 0.30, 0.17, 0.10, 0.22, 0.46, 0.74];
  /* 语言节奏：中文为骨，英 / 日 / 韩点缀（日韩更少） */
  var LANG_SEQ = ['cn', 'cn', 'cn', 'en', 'cn', 'cn', 'jp', 'cn', 'en', 'cn', 'cn', 'cn',
                  'kr', 'cn', 'en', 'jp', 'cn', 'cn'];

  var P_IN = 700;        // 词云淡入
  var P_FLOW = 3400;     // 成带滚动（画面固定）
  var P_SPHERE = 1600;   // 凝聚成光点球
  var P_COLLAPSE = 850;  // 球收成一粒光点
  var P_FORGE = 1500;    // 展开成图形 + 欢迎语

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var cloudDpr = 1, bands = [], dots = [];
  var probe = null;
  var raf = null, timer = null, startedAt = 0, phase = -1, finished = false, playing = false;
  var root = null, fontsReady = false, warmStarted = false, groupSeed = 0;
  var welcomeShown = false;   // 欢迎语与「开始专注自习」按钮只在 tour 结束后才出现
  var lastBuildMs = 0;        // 词云排版耗时（自测与性能回归用）

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function wrap(v, m) { v = v % m; return v < 0 ? v + m : v; }

  /* 量字宽：按 100px 量一次再按比例折算。
     直接按目标字号量看起来更准，但每个字的字号都不一样，浏览器每次都要
     重新解析那一长串字体栈（十几款家族 + 各自的 unicode-range 子集），
     实测一次要 0.7ms —— 排一屏词云就卡掉半秒。100px 的 font 字符串只有几十个，
     命中缓存后一次几十微秒。字宽随字号线性变化，折算误差 < 0.1px。 */
  var W100 = {}, _probeFont = '';
  /* 给探针/位图设置字体前先比一次：给 canvas 的 font 赋值要把整串字体栈
     重新解析 + 匹配一遍（十几款家族），一次将近 1ms，重复赋值纯属浪费。 */
  function setFont(target, font) {
    if (target.__f === font) return;
    target.__f = font;
    target.font = font;
  }
  function measure(text, size, weight, fam) {
    var key = weight + '|' + text + '|' + fam;
    var w = W100[key];
    if (w === undefined) {
      if (!probe) probe = document.createElement('canvas').getContext('2d');
      setFont(probe, weight + ' 100px ' + fam);
      w = probe.measureText(text).width;
      W100[key] = w;
    }
    return w * size / 100;
  }

  /* 真实字形上下沿：中文字体的 em 框远大于字形框，用 size*1.16 估算会让大字顶出
     画布，也会让相邻两行看着压在一起。按字体量一次度量再按字号缩放（带缓存）。 */
  var M_CACHE = {};
  function fontMetric(size, weight, fam) {
    var key = weight + '|' + fam;
    var m = M_CACHE[key];
    if (!m) {
      if (!probe) probe = document.createElement('canvas').getContext('2d');
      probe.font = weight + ' 100px ' + fam;
      var mt = probe.measureText('国Ag');
      var asc = (mt.actualBoundingBoxAscent || 88) / 100;
      var desc = (mt.actualBoundingBoxDescent || 18) / 100;
      if (!(asc > 0.5 && asc < 1.5)) asc = 0.88;
      if (!(desc >= 0 && desc < 0.5)) desc = 0.16;
      m = { asc: asc, desc: desc };
      M_CACHE[key] = m;
    }
    return { asc: m.asc * size, desc: m.desc * size };
  }

  var FONT_PROBES = [
    '300 24px "Intro Serif CN"', '400 24px "Intro Serif CN"', '500 24px "Intro Serif CN"',
    '700 24px "Intro Serif CN"', '900 24px "Intro Serif CN"',
    '300 24px "Intro Sans CN"', '500 24px "Intro Sans CN"', '700 24px "Intro Sans CN"',
    '400 24px "Intro Serif JP"', '700 24px "Intro Serif JP"', '400 24px "Intro Sans JP"',
    '400 24px "Intro Serif KR"', '400 24px "Intro Sans KR"'
  ];

  /* ---------- 画布与尺寸 ---------- */
  function sizeOf() {
    usePalette();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(320, window.innerWidth || 1280);
    H = Math.max(400, window.innerHeight || 800);
    cx = W / 2; cy = H / 2;
    scale = clamp(Math.min(W, H) / 620, 0.70, 1.5);

    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cloudDpr = Math.min(1.5, dpr);
  }

  function famFor(lang, serif) {
    if (lang === 'en') return serif ? FAM.serifEN : FAM.sansEN;
    if (lang === 'jp') return serif ? FAM.serifJP : FAM.sansJP;
    if (lang === 'kr') return serif ? FAM.serifKR : FAM.sansKR;
    if (!serif) return Math.random() < 0.72 ? FAM.sansCN : FAM.sansCN;
    return FAM.serifCN;
  }

  function weightsFor(lang) {
    return (lang === 'jp' || lang === 'kr') ? [400, 700] : [300, 400, 500, 700, 900];
  }

  /* 从池里取词：带内不重复；竖排优先取带 'v' 标记的；
     再按全屏使用次数分档，只从「用得最少的前 9 个」里随机 ——
     否则同一个词会在十几条带里反复出现，整屏撞见同一句话。 */
  var usage = {};
  function takeWord(lang, used, wantVertical, tierMax) {
    var pool = POOL[lang] || CN;
    var list = [];
    for (var i = 0; i < pool.length; i++) {
      var w = pool[i];
      if (w[1] > tierMax) continue;
      var isV = w[2] === 'v';
      if (wantVertical !== null && isV !== wantVertical) continue;
      if (used[w[0]]) continue;
      list.push(w);
    }
    if (!list.length) {
      for (var j = 0; j < pool.length; j++) {
        var w2 = pool[j];
        if (wantVertical !== null && (w2[2] === 'v') !== wantVertical) continue;
        if (!used[w2[0]]) list.push(w2);
      }
    }
    if (!list.length) return null;
    if (list.length > 1) {
      list.sort(function (a, b) { return (usage[a[0]] || 0) - (usage[b[0]] || 0); });
      var pick = list[Math.floor(Math.random() * Math.min(list.length, 7))];
      usage[pick[0]] = (usage[pick[0]] || 0) + 1;
      return pick;
    }
    usage[list[0][0]] = (usage[list[0][0]] || 0) + 1;
    return list[0];
  }

  /* ---------- 单条带：先竖排，再按行密排横排词 ---------- */
  function makeBand(top, base, lang, bw, pad, bi) {
    var CELL = 3, GH = 560, ORIGIN = 240;
    var gw = Math.ceil(bw / CELL) + 2;
    var grid = new Uint8Array(gw * GH);
    var items = [];
    var used = {};
    var i;

    function gRow(py) { return Math.floor((py + ORIGIN) / CELL); }

    function fits(px, py, w, h) {
      if (px - w / 2 < 1 || px + w / 2 > bw - 1) return false;
      if (py - h / 2 < -ORIGIN + 2 || py + h / 2 > GH - ORIGIN - 2) return false;
      var x0 = Math.floor((px - w / 2) / CELL), x1 = Math.floor((px + w / 2) / CELL);
      var y0 = gRow(py - h / 2), y1 = gRow(py + h / 2);
      for (var yy = y0; yy <= y1; yy++) {
        if (yy < 0 || yy >= GH) return false;
        var row = yy * gw;
        for (var xx = x0; xx <= x1; xx++) if (grid[row + xx]) return false;
      }
      return true;
    }

    function mark(px, py, w, h) {
      var x0 = Math.max(0, Math.floor((px - w / 2) / CELL));
      var x1 = Math.min(gw - 1, Math.floor((px + w / 2) / CELL));
      var y0 = Math.max(0, gRow(py - h / 2)), y1 = Math.min(GH - 1, gRow(py + h / 2));
      for (var yy = y0; yy <= y1; yy++) {
        var row = yy * gw;
        for (var xx = x0; xx <= x1; xx++) grid[row + xx] = 1;
      }
    }

    /* 一条带的「调子」：主字体族 / 主字重 / 主墨色，带内多数词跟随，少数跳档 */
    var serif = lang === 'cn' ? Math.random() < 0.66 : Math.random() < 0.6;
    var fam = famFor(lang, serif);
    var famAlt = serif ? famFor(lang, false) : famFor(lang, true);
    var wts = weightsFor(lang);
    var wMain = wts[Math.floor(Math.random() * wts.length)];
    var wAlt = wts[Math.floor(Math.random() * wts.length)];
    var inkMain = P.ink[1 + Math.floor(Math.random() * 3)];
    var inkAlt = Math.random() < 0.5 ? P.ink[0] : P.ink[4];

    function weightOf() { return Math.random() < 0.72 ? wMain : wAlt; }
    function famOf() { return Math.random() < 0.82 ? fam : famAlt; }
    function inkOf() { return Math.random() < 0.7 ? inkMain : inkAlt; }

    function push(text, size, weight, f, vertical, px, py) {
      size = Math.round(size * 2) / 2;      // 0.5px 量化：绘制时 font 字符串可以复用
      var mv = fontMetric(size, weight, f);
      var lh = (mv.asc + mv.desc) * 1.04;
      var tw = vertical ? lh * 1.02 : measure(text, size, weight, f);
      var th = vertical ? lh * text.length : mv.asc + mv.desc;
      items.push({
        text: text, size: size, weight: weight, font: f, color: inkOf(),
        vertical: vertical, x: px, y: py, w: tw, h: th,
        asc: mv.asc, desc: mv.desc, lh: lh
      });
      return items[items.length - 1];
    }

    /* 1) 竖排词：每三条带出一条；只取 2~3 字，尺寸跟着带子走，
          四周留 3px 内边距，免得和旁边的横排词贴脸 */
    var vq = (bi % 5 === 1) ? 1 : 0;
    for (i = 0; i < vq; i++) {
      var vw = takeWord(lang, used, true, 3);
      if (!vw || vw[0].length < 2) continue;
      var vsize = base * rand(0.78, 0.92);
      var vm = fontMetric(vsize, wMain, fam);
      var vlh = (vm.asc + vm.desc) * 1.04;
      var vw2 = vlh * 1.02 + 6, vh2 = vlh * vw[0].length + 6;
      for (var a = 0; a < 9; a++) {
        var px = rand(pad * 0.6, bw - pad * 0.6);
        if (!fits(px, 0, vw2, vh2)) continue;
        mark(px, 0, vw2, vh2);
        used[vw[0]] = 1;
        push(vw[0], vsize, Math.random() < 0.6 ? wMain : wAlt, famOf(), true, px, rand(-1, 1));
        break;
      }
    }

    /* 2) 行数：竖排词撑到两行；另外每四条带强制来一条三行 ——
          「第一行第三行对齐、第二行整体偏出去一截」的错位要靠三行带才看得出 */
    var maxV = 0;
    for (i = 0; i < items.length; i++) maxV = Math.max(maxV, items[i].h / 2);
    var lineGap = base * 1.45;
    var rows = (maxV > lineGap * 0.55) ? 2 : 1;
    if (bi % 5 === 2) rows = 3;

    var yLevels = [0];
    if (rows === 2) yLevels = [-lineGap * 0.5, lineGap * 0.5];
    if (rows === 3) yLevels = [-lineGap, 0, lineGap];

    var minY = 0, maxY = 0;
    for (i = 0; i < items.length; i++) {
      minY = Math.min(minY, items[i].y - items[i].h / 2);
      maxY = Math.max(maxY, items[i].y + items[i].h / 2);
    }

    /* 3) 逐行铺满：先把行宽按「目标词宽」切段，再按实测宽度把字号缩放到贴合段宽，
          所以不管中文两字还是英文长词，行末都会被填到 —— 不靠固定字号硬塞。
          每行起点各自错位（第 1、3 行对齐、第 2 行整体偏出去一截）。 */
    /* 三行带：第 1、3 行从同一个起点铺（滚动时完全同步），第 2 行整体偏出一截 */
    var rowStart = rand(pad * 0.2, pad * 0.2 + base * 1.6);
    var rowShift = base * rand(2.4, 5.2) * (Math.random() < 0.5 ? -1 : 1);
    for (var li = 0; li < yLevels.length; li++) {
      var ly = yLevels[li];
      var lineScale = (Math.random() < 0.16) ? rand(1.16, 1.42) : 1;
      var x = (li % 2 === 1) ? Math.max(pad * 0.2, rowStart + rowShift) : rowStart;
      var end = bw - pad * 0.28;
      var guard = 0;
      while (x < end - base * 1.1 && guard++ < 300) {
        var w3 = takeWord(lang, used, false, Math.random() < 0.14 ? 1 : 3);
        if (!w3) break;
        var text = w3[0];
        var f3 = famOf(), wt3 = weightOf();
        var baseSize = base * lineScale * (lang === 'en' ? rand(0.9, 1.24) : rand(0.88, 1.12));
        var tw0 = measure(text, baseSize, wt3, f3);
        /* 目标段宽：给了随机节奏，字数多的大词自然被排小、短词排大 */
        var target = base * lineScale * rand(1.7, 3.9) * (lang === 'en' ? 1.75 : 1);
        var size = baseSize * clamp(target / Math.max(1, tw0), 0.72, 1.58);
        var avail = end - x;
        var tw = measure(text, size, wt3, f3);
        if (tw > avail) {
          size *= avail / tw;
          if (size < base * 0.68) break;
          tw = measure(text, size, wt3, f3);
        }
        var mv3 = fontMetric(size, wt3, f3);
        var th = mv3.asc + mv3.desc;
        var jy = ly + rand(-1.2, 1.2);
        if (!fits(x + tw / 2, jy, tw + 2, th)) { x += 6; continue; }
        mark(x + tw / 2, jy, tw + 2, th);
        used[text] = 1;
        push(text, size, wt3, f3, false, x + tw / 2, jy);
        minY = Math.min(minY, jy - th / 2);
        maxY = Math.max(maxY, jy + th / 2);
        x += tw + size * rand(0.14, 0.42);
      }
    }

    if (!items.length) return null;

    /* 带内上下留白与纵向漂移都跟着字高走，手机上才不会挤成一条线 */
    var GAP = 1.2 + base * 0.055;
    var amp = 0.8 + base * 0.04 + Math.random() * 1.7;
    var ch = maxY - minY;
    var h = ch + (GAP + amp) * 2;
    var mid = GAP + amp - minY;   // 内容中线在带内的位置

    /* 离屏位图 */
    var c = document.createElement('canvas');
    c.width = Math.round(bw * cloudDpr);
    c.height = Math.round(h * cloudDpr);
    var g = c.getContext('2d');
    g.setTransform(cloudDpr, 0, 0, cloudDpr, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    /* 按「字重 + 字体 + 字号」排序后再画：文字都是不透明的，先后顺序不影响结果，
       但同一串字体可以连着一气画完，省掉几百次 ctx.font 赋值（每次近 1ms）。 */
    var queue = items.slice().sort(function (p, q) {
      var ka = p.weight + '|' + p.font + '|' + p.size;
      var kb = q.weight + '|' + q.font + '|' + q.size;
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });
    for (i = 0; i < queue.length; i++) {
      var it = queue[i];
      setFont(g, it.weight + ' ' + it.size.toFixed(1) + 'px ' + it.font);
      g.fillStyle = it.color;
      var half = (it.asc - it.desc) / 2;
      if (it.vertical) {
        var lh = it.lh;
        var y0 = mid + it.y - (it.text.length - 1) * lh / 2;
        for (var j = 0; j < it.text.length; j++) {
          g.fillText(it.text.charAt(j), it.x, y0 + j * lh + half);
        }
      } else {
        g.fillText(it.text, it.x, mid + it.y + half);
      }
    }

    /* 组内节奏：三条一带，第 1、3 条同速同相，第 2 条相位错开 37% */
    var grp = Math.floor(bi / 3);
    var gSpeed = (grp % 2 === 0 ? 1 : -1) * (16 + ((grp * 37) % 30));
    var gPhase = ((grp * 211) % 360) / 360 * bw;

    return {
      y: top, h: h, bw: bw, bh: h, mid: mid, cv: c,
      speed: gSpeed * (bi % 3 === 1 ? 1.04 : 1),
      phase: gPhase + (bi % 3 === 1 ? bw * 0.37 : 0),
      amp: amp, freq: 0.5 + Math.random() * 0.8, ph: rand(0, TAU),
      items: items
    };
  }

  /* ---------- 词云：按帧分批构建 ----------
     一屏词云的排版 + 绘制要 500~700ms（每个字都要过一遍字体栈再栅格化），
     一口气做完会明显卡住一次。改成每帧只做 ~7ms、边淡入边往外铺：
     淡入本身有 0.7 秒，等不透明度上来时云已经铺满了，中间不会卡。 */
  var cloudJob = null;

  function cloudBegin() {
    bands = []; dots = []; usage = {};
    groupSeed++;
    var pad = clamp(W * 0.055, 26, 110);
    cloudJob = { pad: pad, bw: Math.round(W + pad * 2), y: 9, bi: 0, t0: performance.now() };
  }

  /* 返回 true 表示已全部建完 */
  function cloudStep(budgetMs) {
    var j = cloudJob;
    if (!j) return true;
    var t0 = performance.now();
    while (j.y < H + 2 && j.bi < 90) {
      var c = SEQ[j.bi % SEQ.length];
      var base = (15.5 + 13 * c) * scale;
      var lang = LANG_SEQ[j.bi % LANG_SEQ.length];
      var band = makeBand(j.y, base, lang, j.bw, j.pad, j.bi);
      if (!band) { j.y += base * 1.3; j.bi++; continue; }
      bands.push(band);
      j.y += band.h;
      j.bi++;
      if (performance.now() - t0 >= budgetMs) return false;
    }
    cloudFinish(j);
    cloudJob = null;
    return true;
  }

  function cloudFinish(j) {
    var bw = j.bw;
    /* 粒子源：每个词给 1~3 颗，从笔画里散出来的光 */
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      for (var jj = 0; jj < b.items.length; jj++) {
        var it = b.items[jj];
        var cnt = it.h > scale * 34 ? 2 : 1;
        for (var k = 0; k < cnt; k++) {
          dots.push({
            x: it.x + rand(-it.w * 0.34, it.w * 0.34),
            y: b.y + b.mid + it.y + rand(-it.h * 0.3, it.h * 0.3),
            d: 0.45, sh: 1, bi: i
          });
        }
      }
    }
    while (dots.length < 640) {
      dots.push({ x: rand(0, bw), y: rand(0, H), d: 0.45, sh: 1, bi: -1 });
    }
    for (var n = 0; n < dots.length; n++) {
      dots[n].sx = dots[n].x; dots[n].sy = dots[n].y;
      dots[n].sh = Math.random() < 0.22 ? rand(0.34, 0.86) : 1;
    }
    /* 进入聚球阶段时算一次「词在屏幕上的位置」，作为粒子起点 */
    for (var m = 0; m < dots.length; m++) {
      var d = dots[m];
      if (d.bi < 0 || !bands[d.bi]) { d.x = wrap(d.x, W); d.y = clamp(d.y, 0, H); continue; }
      var bb = bands[d.bi];
      d.x = wrap(d.x, bb.bw);
      if (d.x > W) d.x -= bb.bw;      // 屏幕外的点收进来
      d.y = clamp(d.y, 0, H);
    }
    lastBuildMs = Math.round(performance.now() - j.t0);
    if (window.__AUDIT__) {
      window.__introAudit = function () {
        var bad = 0, worst = 0, pairs = [], k, a, b2;
        for (k = 0; k < bands.length; k++) {
          var A = bands[k].items;
          for (a = 0; a < A.length; a++) {
            for (b2 = a + 1; b2 < A.length; b2++) {
              var ox = (A[a].w + A[b2].w) / 2 - Math.abs(A[a].x - A[b2].x);
              var oy = (A[a].h + A[b2].h) / 2 - Math.abs(A[a].y - A[b2].y);
              if (ox > 0.6 && oy > 0.6) {
                bad++;
                if (ox * oy > worst) worst = ox * oy;
                if (pairs.length < 8) pairs.push([A[a].text, A[b2].text, Math.round(ox), Math.round(oy)]);
              }
            }
          }
        }
        var cross = 0;
        for (k = 1; k < bands.length; k++) {
          var pp = bands[k - 1], qq = bands[k], pb = -1e9, qt = 1e9;
          for (a = 0; a < pp.items.length; a++) pb = Math.max(pb, pp.y + pp.mid + pp.items[a].y + pp.items[a].h / 2);
          for (a = 0; a < qq.items.length; a++) qt = Math.min(qt, qq.y + qq.mid + qq.items[a].y - qq.items[a].h / 2);
          if (qt - pb < 2) cross++;
        }
        var n2 = 0, minTop = 1e9, maxBot = -1e9, minBandTop = 1e9;
        for (k = 0; k < bands.length; k++) {
          n2 += bands[k].items.length;
          if (bands[k].y < minBandTop) minBandTop = bands[k].y;
          for (a = 0; a < bands[k].items.length; a++) {
            var it0 = bands[k].items[a];
            minTop = Math.min(minTop, bands[k].y + bands[k].mid + it0.y - it0.h / 2);
            maxBot = Math.max(maxBot, bands[k].y + bands[k].mid + it0.y + it0.h / 2);
          }
        }
        return { bands: bands.length, items: n2, overlap: bad, worstArea: Math.round(worst),
          buildMs: lastBuildMs, pairs: pairs, bandsTooClose: cross,
          firstBandY: Math.round(minBandTop * 10) / 10,
          minScreenTop: Math.round(minTop * 10) / 10, maxScreenBot: Math.round(maxBot),
          pending: !!cloudJob, screenH: H };
      };
    }
  }

  /* 同步版：resize / 跳过动画时需要立刻拿到完整词云 */
  function buildCloud() {
    cloudBegin();
    cloudStep(1e9);
  }

  /* ---------- 绘制：整条带横向循环 + 纵向漂移 ----------
     位图比视口宽出左右各一个 pad，所以最多两份就盖满屏幕：
     第二份只在左份右缘没盖到屏幕右边时才画（省掉一半填充像素）。 */
  function drawBand(b, tAbs) {
    var off = wrap(b.phase + b.speed * tAbs * 0.001, b.bw);
    var dy = Math.sin(tAbs * 0.001 * b.freq + b.ph) * b.amp;
    var x = -off, y = b.y + dy;
    ctx.drawImage(b.cv, x, y, b.bw, b.bh);
    if (x + b.bw < W) ctx.drawImage(b.cv, x + b.bw, y, b.bw, b.bh);
  }

  function drawScene(tAbs, alpha, sc) {
    if (alpha <= 0.004) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (sc && Math.abs(sc - 1) > 0.0005) {
      ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    }
    for (var i = 0; i < bands.length; i++) drawBand(bands[i], tAbs);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ---------- 第 1 幕：整屏词云淡入 ---------- */
  function renderCloudIn(t, tAbs) {
    var k = clamp(t / P_IN, 0, 1);
    drawScene(tAbs, smoothstep(0, 0.6, k), 1.05 - 0.05 * easeInOut(k));
  }

  /* ---------- 第 2 幕：画面固定，文字成带滚动 ----------
     tAbs 必须是**从动画开始累计的绝对时间**：早先这里传的是「本幕内的时间」，
     进入流动瞬间带偏移会跳回 0（约 0.7 秒的位移），看上去就是卡顿一下。 */
  function renderFlow(t, tAbs) {
    drawScene(tAbs, 1, 1);
  }

  /* ---------- 球面目标 ---------- */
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

  var DOT_ALPHA = [0.6, 0.78, 0.94];

  function drawDots() {
    var bucket = [[], [], []];
    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      if (!(p.r > 0.05)) continue;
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
      ctx.fillStyle = P.dot[b];
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function glow(x, y, r, a) {
    if (a <= 0.004) return;
    ctx.globalAlpha = a * 0.22;
    ctx.fillStyle = P.glow[0];
    ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, TAU); ctx.fill();
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = P.glow[1];
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.globalAlpha = a;
    ctx.fillStyle = P.glow[2];
    ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* ---------- 第 3 幕：词云淡出，光点从字上散开、聚成球 ---------- */
  function renderSphere(t, tAbs) {
    var k = clamp(t / P_SPHERE, 0, 1);

    var cloudA = 1 - smoothstep(0.0, 0.52, k);
    if (cloudA > 0.004) drawScene(tAbs, cloudA, 1 + 0.05 * smoothstep(0, 0.6, k));

    var dotA = smoothstep(0.04, 0.46, k);
    var follow = 0.035 + 0.085 * smoothstep(0, 0.9, k);

    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      var s = spherePos(i, tAbs);
      p.x += (s.x - p.x) * follow;
      p.y += (s.y - p.y) * follow;
      p.d = s.d;
      p.r = (1.35 + s.d * 2.2) * scale * dotA;
    }
    drawDots();
  }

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
     宽屏：时钟居中偏上，书本与笔在它下方一左一右「摊在桌面上」，
     文字分列左右（左「欢迎来到 + TRG」、右「自习世界」竖排）。
     窄屏：图形在上、两组文字并排在下。
     书本和笔的位置都写进 geo（bx/by、px/py），三个元素作为一个整体居中。 */
  function finalGeo() {
    var m = Math.min(W, H);
    var wide = W / H >= 1.2;
    var R, vSize, hSize, gy, vx, hx, hy, vgap, vTop, bx, by, px, py;

    if (wide) {
      R = clamp(m * 0.20, 52, 152);
      vSize = clamp(m * 0.106, 34, 94);
      hSize = clamp(m * 0.058, 20, 50);
      gy = cy - H * 0.075;
      bx = cx - R * 0.98;
      by = gy + R * 1.30;
      px = cx + R * 0.90;
      py = gy + R * 1.44;
      vgap = vSize * 1.18;
      vTop = gy - vgap * 1.48;                      // 四字整体以 gy 为中心
      vx = cx + R * 2.10;
      hx = cx - R * 1.00 - Math.max(120, hSize * 3.4);
      hy = gy + hSize * 0.12;
    } else {
      R = clamp(m * 0.20, 46, 122);
      vSize = clamp(m * 0.100, 28, 76);
      hSize = clamp(m * 0.056, 18, 44);
      gy = H * 0.245;
      bx = cx - R * 0.94;
      by = gy + R * 1.34;
      px = cx + R * 1.00;
      py = gy + R * 1.30;
      vgap = vSize * 1.18;
      vTop = Math.min(H * 0.52, H * 0.72 - vgap * 3);   // 竖排底部必须留在按钮上方
      vx = cx + W * 0.22;
      hx = cx - W * 0.22;
      hy = vTop + vgap;
    }
    /* 别让文字顶出左右边缘 */
    hx = Math.max(hx, hSize * 1.28 * 1.5 + 12);
    vx = Math.min(vx, W - vSize * 0.62 - 10);
    bx = Math.max(bx, R * 0.66);
    px = Math.min(px, W - R * 0.9);

    return {
      wide: wide,
      R: R,
      gy: gy,
      vSize: vSize,
      hSize: hSize,
      vgap: vgap,
      vTop: vTop,
      vx: vx,
      hx: hx,
      hy: hy,
      bx: bx,
      by: by,
      px: px,
      py: py
    };
  }

  function drawDial(k, g) {
    var ringK = smoothstep(0.02, 0.40, k);
    if (ringK <= 0.002) return;
    var R = g.R, dx = cx, dy = g.gy;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.arc(dx, dy, R, -Math.PI / 2, -Math.PI / 2 + TAU * ringK);
    ctx.stroke();

    var tickK = smoothstep(0.20, 0.62, k);
    if (tickK > 0.002) {
      ctx.strokeStyle = P.lineSoft;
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

    var handK = smoothstep(0.38, 0.78, k);
    if (handK > 0.002) {
      var now = new Date();
      var ha = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * TAU - Math.PI / 2;
      var ma = (now.getMinutes() + now.getSeconds() / 60) / 60 * TAU - Math.PI / 2;
      var sa = now.getSeconds() / 60 * TAU - Math.PI / 2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.92 * handK;
      ctx.strokeStyle = P.strong;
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
      ctx.strokeStyle = P.lineSoft;
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(sa) * R * 0.82 * handK, dy + Math.sin(sa) * R * 0.82 * handK);
      ctx.stroke();

      ctx.globalAlpha = handK;
      ctx.fillStyle = P.strong;
      ctx.beginPath(); ctx.arc(dx, dy, 3 * scale, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 书本：摊开的书，两页向中缝微微上扬；底部两层错位轮廓给出页堆厚度，
     行宽逐行回收、行末留白，中缝一道书脊线 + 一片垂下来的书签。 */
  function drawBook(k, g) {
    var bk = smoothstep(0.42, 0.82, k);
    if (bk <= 0.002) return;
    var R = g.R;
    var bw = R * (g.wide ? 0.62 : 0.54);     // 单页宽度（总宽 2×bw）
    var bh = R * (g.wide ? 0.58 : 0.50);
    var bx = g.bx, by = g.by + (1 - bk) * 12;

    ctx.save();
    ctx.translate(bx, by);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    function pagePath() {
      ctx.beginPath();
      ctx.moveTo(-bw, -bh * 0.26);
      ctx.bezierCurveTo(-bw * 0.64, -bh * 0.46, -bw * 0.24, -bh * 0.44, 0, -bh * 0.24);
      ctx.bezierCurveTo(bw * 0.24, -bh * 0.44, bw * 0.64, -bh * 0.46, bw, -bh * 0.26);
      ctx.lineTo(bw, bh * 0.28);
      ctx.bezierCurveTo(bw * 0.60, bh * 0.14, bw * 0.24, bh * 0.16, 0, bh * 0.34);
      ctx.bezierCurveTo(-bw * 0.24, bh * 0.16, -bw * 0.60, bh * 0.14, -bw, bh * 0.28);
      ctx.closePath();
    }

    /* 1) 页堆：下方两层错位轮廓 */
    ctx.strokeStyle = P.line;
    for (var s2 = 2; s2 >= 1; s2--) {
      ctx.save();
      ctx.translate(0, bh * 0.055 * s2);
      ctx.globalAlpha = (0.26 - 0.05 * s2) * bk;
      ctx.lineWidth = 1.3 * scale;
      pagePath();
      ctx.stroke();
      ctx.restore();
    }

    /* 2) 封面轮廓 */
    ctx.globalAlpha = 0.92 * bk;
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 1.9 * scale;
    pagePath();
    ctx.stroke();

    /* 3) 书脊：中线 + 两侧极淡的影 */
    ctx.globalAlpha = 0.58 * bk;
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(0, -bh * 0.24);
    ctx.lineTo(0, bh * 0.34);
    ctx.stroke();
    ctx.globalAlpha = 0.22 * bk;
    ctx.lineWidth = 1.1 * scale;
    for (var d = -1; d <= 1; d += 2) {
      ctx.beginPath();
      ctx.moveTo(d * bw * 0.045, -bh * 0.20);
      ctx.quadraticCurveTo(d * bw * 0.075, bh * 0.05, d * bw * 0.05, bh * 0.30);
      ctx.stroke();
    }

    /* 4) 两页各四行字：行宽逐行回收，行末不到页边 */
    ctx.globalAlpha = 0.32 * bk;
    ctx.lineWidth = 1.2 * scale;
    for (var i = 0; i < 4; i++) {
      var yy = -bh * 0.11 + i * bh * 0.125;
      var lw = bw * (0.58 - i * 0.05);
      for (var side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.moveTo(side * bw * 0.14, yy);
        ctx.lineTo(side * (bw * 0.14 + lw), yy);
        ctx.stroke();
      }
    }

    /* 5) 书签：从中缝垂下来一小截，打破左右对称 */
    ctx.globalAlpha = 0.5 * bk;
    ctx.lineWidth = 1.3 * scale;
    ctx.strokeStyle = P.lineSoft;
    ctx.beginPath();
    ctx.moveTo(bw * 0.015, -bh * 0.16);
    ctx.lineTo(bw * 0.10, -bh * 0.16);
    ctx.lineTo(bw * 0.10, bh * 0.46);
    ctx.lineTo(bw * 0.058, bh * 0.38);
    ctx.lineTo(bw * 0.015, bh * 0.46);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 钢笔：笔尖（带缝、气孔、铱头）+ 握位 + 笔身 + 笔夹。
     笔身用竖向渐变填充而不是一根粗线 —— 粗线放大后会被读成箭头。 */
  function drawPen(k, g) {
    var pk = smoothstep(0.52, 0.92, k);
    if (pk <= 0.002) return;
    var R = g.R;
    var px = g.px, py = g.py + (1 - pk) * 12;
    var L = R * 1.46;
    var w = L * 0.078;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.155);
    ctx.globalAlpha = pk;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var grad = ctx.createLinearGradient(0, -w * 0.62, 0, w * 0.62);
    grad.addColorStop(0, mix(P.line, 0.34));
    grad.addColorStop(0.42, mix(P.line, 0.82));
    grad.addColorStop(1, mix(P.line, 0.48));

    /* 笔身：握位到笔尾，尾端收圆 */
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-L * 0.12, -w * 0.34);
    ctx.lineTo(L * 0.40, -w * 0.50);
    ctx.quadraticCurveTo(L * 0.50, -w * 0.46, L * 0.50, 0);
    ctx.quadraticCurveTo(L * 0.50, w * 0.46, L * 0.40, w * 0.50);
    ctx.lineTo(-L * 0.12, w * 0.34);
    ctx.closePath();
    ctx.fill();

    /* 握位：比笔身略细，末端两道环 */
    ctx.beginPath();
    ctx.moveTo(-L * 0.30, -w * 0.30);
    ctx.lineTo(-L * 0.12, -w * 0.34);
    ctx.lineTo(-L * 0.12, w * 0.34);
    ctx.lineTo(-L * 0.30, w * 0.30);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = P.line;
    ctx.globalAlpha = pk * 0.7;
    ctx.lineWidth = 1.1 * scale;
    for (var ri = 0; ri < 2; ri++) {
      var rx = -L * (0.255 - ri * 0.035);
      ctx.beginPath();
      ctx.moveTo(rx, -w * 0.33);
      ctx.lineTo(rx, w * 0.33);
      ctx.stroke();
    }

    /* 笔尖：两侧内凹的锥形 + 中缝 + 气孔 + 铱头 */
    ctx.globalAlpha = pk;
    ctx.fillStyle = mix(P.strong, 0.92);
    ctx.beginPath();
    ctx.moveTo(-L * 0.50, 0);
    ctx.quadraticCurveTo(-L * 0.44, -w * 0.14, -L * 0.30, -w * 0.40);
    ctx.lineTo(-L * 0.30, w * 0.40);
    ctx.quadraticCurveTo(-L * 0.44, w * 0.14, -L * 0.50, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = P.paper;
    ctx.lineWidth = Math.max(0.9, 1.1 * scale);
    ctx.beginPath();
    ctx.moveTo(-L * 0.485, 0);
    ctx.lineTo(-L * 0.345, 0);
    ctx.stroke();
    ctx.fillStyle = P.paper;
    ctx.beginPath();
    ctx.arc(-L * 0.325, 0, w * 0.115, 0, TAU);
    ctx.fill();

    /* 笔夹：细长条 + 圆头，压在笔身上方 */
    ctx.globalAlpha = pk * 0.85;
    ctx.strokeStyle = P.strong;
    ctx.lineWidth = Math.max(1.1, 1.5 * scale);
    ctx.beginPath();
    ctx.moveTo(L * 0.06, -w * 0.46);
    ctx.quadraticCurveTo(L * 0.30, -w * 0.66, L * 0.42, -w * 0.56);
    ctx.stroke();
    ctx.fillStyle = P.strong;
    ctx.beginPath();
    ctx.arc(L * 0.42, -w * 0.56, Math.max(1.4, 1.7 * scale), 0, TAU);
    ctx.fill();

    /* 笔身一道高光，避免整体显得又平又黑 */
    ctx.globalAlpha = pk * 0.35;
    ctx.strokeStyle = P.paper;
    ctx.lineWidth = Math.max(1.2, 1.9 * scale);
    ctx.beginPath();
    ctx.moveTo(-L * 0.08, -w * 0.20);
    ctx.lineTo(L * 0.36, -w * 0.28);
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawWelcomeText(k, g) {
    if (k <= 0.3) return;
    var vtext = '自习世界';
    var htext = '欢迎来到';
    var vgap = g.vgap;
    var vtop = g.vTop;
    var i;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '400 ' + g.vSize.toFixed(1) + 'px ' + FAM.serifCN;
    ctx.fillStyle = P.strong;
    for (i = 0; i < vtext.length; i++) {
      var a = smoothstep(0.40 + i * 0.07, 0.64 + i * 0.07, k);
      if (a <= 0.004) continue;
      ctx.globalAlpha = a;
      ctx.fillText(vtext.charAt(i), g.vx, vtop + i * vgap);
    }

    ctx.font = '400 ' + g.hSize.toFixed(1) + 'px ' + FAM.serifCN;
    ctx.fillStyle = P.line;
    var hgap = g.hSize * 1.28;
    var hx0 = g.hx - hgap * (htext.length - 1) / 2;
    for (i = 0; i < htext.length; i++) {
      var b = smoothstep(0.48 + i * 0.06, 0.72 + i * 0.06, k);
      if (b <= 0.004) continue;
      ctx.globalAlpha = b * 0.94;
      ctx.fillText(htext.charAt(i), hx0 + i * hgap, g.hy);
    }

    var c = smoothstep(0.64, 0.92, k);
    if (c > 0.004) {
      ctx.globalAlpha = c * 0.85;
      ctx.font = '500 ' + (g.hSize * 0.62).toFixed(1) + 'px ' + FAM.serifEN;
      ctx.fillStyle = P.lineSoft;
      var tgap = g.hSize * 0.82;
      for (i = 0; i < 3; i++) {
        ctx.fillText('TRG'.charAt(i), g.hx - tgap + i * tgap, g.hy + g.hSize * 1.55);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* withText 为假时只落图形 —— 开场动画收在「时钟 + 书本 + 笔」，
     欢迎语留到最后（功能介绍四页看完）才出现 */
  function renderForge(k, withText) {
    var g = finalGeo();
    var ga = 1 - smoothstep(0.0, 0.22, k);
    if (ga > 0.004) glow(cx, cy, 4.5 * scale, ga);
    drawDial(k, g);
    drawBook(k, g);
    drawPen(k, g);
    if (withText) drawWelcomeText(k, g);
  }

  function drawStatic() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    renderForge(1, welcomeShown);
  }

  function frame(now) {
    if (!playing) return;
    if (cloudJob) cloudStep(7);      // 每帧最多 7ms，剩下的下一帧继续
    var t = now - startedAt;
    var t1 = P_IN, t2 = t1 + P_FLOW, t3 = t2 + P_SPHERE, t4 = t3 + P_COLLAPSE;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (t < t1) {
      renderCloudIn(t, t);
    } else if (t < t2) {
      renderFlow(t - t1, t);
    } else if (t < t3) {
      renderSphere(t - t2, t);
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
    /* 已经进入功能介绍页时，点画布 / 按键都不该把开场定格图又画回来 */
    if (root && root.classList.contains('touring')) return;
    finished = true; playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    welcomeShown = false;
    drawStatic();
    if (timer) { clearInterval(timer); timer = null; }
    /* 这里不收尾：先去过四页功能介绍，欢迎页放到最后（见 showWelcome） */
    document.dispatchEvent(new CustomEvent('study:intro-done'));
  }

  /* 功能介绍四页看完后回来：把欢迎语 + 「开始专注自习」按钮补上 */
  function showWelcome() {
    if (!cv) return;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    playing = false; finished = true; welcomeShown = true;
    if (root) root.classList.remove('touring');
    sizeOf();
    var t0 = performance.now(), DUR = 780;
    function step(now) {
      var k = clamp((now - t0) / DUR, 0, 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      renderForge(0.52 + 0.48 * k, true);
      if (k < 1) { raf = requestAnimationFrame(step); return; }
      raf = null;
      drawStatic();
      if (root) root.classList.add('obFinal');
      if (timer) clearInterval(timer);
      timer = setInterval(drawStatic, 1000);
    }
    raf = requestAnimationFrame(step);
  }

  function stop() {
    playing = false; finished = false; phase = -1; welcomeShown = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (root) root.classList.remove('obFinal');
    if (ctx && W) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
    }
  }

  /* 字体没就位时 measureText 会用回退字体，字宽算小了会被邻居压到 ——
     所以先把子集字体都 load 一遍再排版；最多等 1.5 秒，等不到就用现有字体。 */
  function warmFonts() {
    if (warmStarted) return Promise.resolve(fontsReady);
    warmStarted = true;
    if (!document.fonts || !document.fonts.load) { fontsReady = true; return Promise.resolve(true); }
    var txt = '自习世界安静专注集中勉強집중ABCDEFG0123';
    var jobs = FONT_PROBES.map(function (f) {
      return document.fonts.load(f, txt).catch(function () {});
    });
    return Promise.race([
      Promise.all(jobs),
      new Promise(function (r) { setTimeout(r, 1500); })
    ]).then(function () { fontsReady = true; return true; });
  }

  function start() {
    sizeOf();
    cloudBegin();          // 只建空壳，词的排版交给 frame 一帧补一点
    playing = true; finished = false; phase = 0;
    startedAt = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function play(opts) {
    var o = opts || {};
    if (!cv) return;
    stop();
    if (root) root.classList.remove('obFinal');
    if (o.reduced) { sizeOf(); buildCloud(); finish(); return; }

    /* 等字体到位再排版：字体没加载时 measureText 拿到的是回退字宽，
       真字体一落下来字就变宽，排好的位置会被邻居压到。
       首次访问最多等 1.5s，这段时间露出来的就是引导页本身的浅色渐变。 */
    if (fontsReady) { start(); return; }
    warmFonts().then(function () {
      if (!root || !root.classList.contains('show') || playing) return;
      start();
    });
  }

  function onKey(e) {
    if (!root || !root.classList.contains('show') || finished) return;
    if (e.key === 'Tab') return;
    finish();
  }
  function onResize() {
    if (!root || !root.classList.contains('show')) return;
    if (root.classList.contains('touring')) return;   // 功能页自己在管这块画布
    if (finished) { sizeOf(); buildCloud(); drawStatic(); }
    else finish();
  }
  /* 系统在深浅色之间切换：线稿与墨色要跟着翻。
     动画进行中不重建（只有几秒，重建反而会闪），定格后直接重画。 */
  function onTheme() {
    usePalette();
    if (!root || !root.classList.contains('show')) return;
    if (root.classList.contains('touring')) return;
    if (finished) { sizeOf(); drawStatic(); }
  }

  function init() {
    cv = document.getElementById('obCanvas');
    root = document.getElementById('onboard');
    if (!cv || !root || !cv.getContext) return;
    ctx = cv.getContext('2d');
    cv.addEventListener('click', finish);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    document.addEventListener('study:theme', onTheme);
    /* 首次访问才预热字体，老用户不白下这 300KB */
    setTimeout(function () {
      if (root && root.classList.contains('show') && !finished) warmFonts();
    }, 420);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyIntro = { play: play, finish: finish, stop: stop, showWelcome: showWelcome };
})();
