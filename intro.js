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
  /* ac = 终态插画的「淡化色」：暖橙（立书封面）、土黄（笔杆/按键）、
     钢蓝（计算器机身）、米色（书签/纸页）。tint() 会把它们与纸底混成
     「不透明实色」再铺 —— 半透明一叠就是交叉线，实色才有遮挡关系；
     深色主题整体压到 62%，同一支色只是变暗，不会突然鲜艳。 */
  var PAL = {
    light: {
      ink: ['#15334f', '#24557d', '#3a7fae', '#5d9dc7', '#84aecb'],
      line: '#24557d', lineSoft: '#3a7fae', strong: '#15334f',
      glow: ['#3a7fae', '#24557d', '#15334f'],
      dot: ['#8ab6d4', '#4889b5', '#235f8c'],
      paper: '#f4f9fd',
      ac: { warm: '#c07d5e', gold: '#c9a15c', steel: '#7498b2', cream: '#e8dcbe' },
      fk: 1, shadow: 'rgba(18, 38, 60, .17)'
    },
    dark: {
      ink: ['#e9f3fb', '#c8e0f1', '#a2c8e0', '#7aa8c8', '#537f9f'],
      line: '#b9d6e9', lineSoft: '#8fbcd8', strong: '#eaf5fd',
      glow: ['#7fb4d8', '#b9d6e9', '#eaf5fd'],
      dot: ['#a9cbe2', '#7fb0d0', '#d6e9f6'],
      paper: '#0b131a',
      ac: { warm: '#b3836a', gold: '#b09358', steel: '#7d9cb5', cream: '#cbbd9d' },
      fk: 0.62, shadow: 'rgba(0, 0, 0, .55)'
    }
  };
  var P = PAL.light;

  /* 引导页跟着系统深浅色走：主界面固定深色，开场这几屏例外 ——
     浅色系统给浅色纸 + 深蓝线稿，深色系统翻成深纸 + 浅蓝线稿。
     读不到 media query（很老的浏览器）就按浅色处理。 */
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
  function hex2rgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  /* 静物的铺底色：深色主题再压掉一档透明度。
     同一种「淡化色」铺在浅纸上像水彩，铺在深底上却会闷成一块脏色，
     所以两套主题不能共用同一个透明度。
     v2.1.0：返回的是「与纸底混合后的实色」，不是半透明色 ——
     元素之间要能真的互相遮住（笔压住计算器、计算器压住本子），
     两个半透明色叠在一起只会变成一片交叉的线，就是「穿透」。 */
  function tint(hex, a) {
    var k = a * (P.fk === undefined ? 1 : P.fk);
    var c = hex2rgb(hex), b = hex2rgb(P.paper);
    return 'rgb(' + Math.round(b[0] + (c[0] - b[0]) * k) + ',' +
                    Math.round(b[1] + (c[1] - b[1]) * k) + ',' +
                    Math.round(b[2] + (c[2] - b[2]) * k) + ')';
  }
  /* 终态静物的场景参数（原先是隔离实验页里的滑块，这里固定成定稿的这一套）：
     scale 画面比例 / overlap 叠压程度 / pencilAngle 铅笔与竖直线的夹角 /
     perspective 桌面纵向压缩（100 = 正投影）/ shadow 接触阴影强度 /
     light 光源方向（0 右 / 90 下 / 180 左 / 270 上，225 = 左上）。 */
  var SCENE = {
    scale: 92,
    overlap: 62,
    pencilAngle: 30,
    perspective: 100,
    shadow: 90,
    light: 225
  };

  /* 投影：元素之间要有「压在上面」的层级感。方向跟着 SCENE.light 走 ——
     所有物件共用一套光源，阴影才不会东一块西一块。 */
  function shadowOn() {
    var s = clamp(SCENE.shadow / 100, 0, 1);
    var rad = (SCENE.light + 180) * Math.PI / 180;
    var dist = (1.4 + 3.4 * s) * scale;
    var ink = P === PAL.dark ? '0,0,0' : '18,38,60';
    ctx.shadowColor = 'rgba(' + ink + ',' + ((P === PAL.dark ? 0.46 : 0.15) * (0.30 + 0.70 * s)) + ')';
    ctx.shadowBlur = (4 + 9 * s) * scale;
    ctx.shadowOffsetX = Math.cos(rad) * dist;
    ctx.shadowOffsetY = Math.sin(rad) * dist;
  }
  function shadowOff() {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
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

  /* 每条带的基准字号节奏。
     原来是一串固定值循环，相邻几条常常都落在 0.06~0.24（一整片小字），
     又可能连着 0.60 / 0.92 / 0.62（一整片大字）—— 屏幕上就是一块一块的。
     改成「六档轮转 + 抖动」：相邻两条必定换档，整体仍覆盖 0.05~0.92，
     小字打底、大字当锚点，但不会连成片。 */
  var TIERS = [0.62, 0.18, 0.40, 0.10, 0.78, 0.30];
  /* 语言节奏：中文为骨，英 / 日 / 韩点缀（日韩更少）。
     **按词挑语言，不按带挑** —— 早先一条带一种语言，一眼就能看出「这行全英文、
     那行全日文」，像表格不像词云。现在同一条带里中 / 英 / 日 / 韩随机相邻。 */
  var LANG_SEQ = ['cn', 'cn', 'cn', 'en', 'cn', 'cn', 'jp', 'cn', 'en', 'cn', 'cn', 'cn',
                  'kr', 'cn', 'en', 'jp', 'cn', 'cn'];
  var LANG_W = [['cn', 0.58], ['en', 0.21], ['jp', 0.12], ['kr', 0.09]];
  function pickLang() {
    var r = Math.random(), acc = 0;
    for (var i = 0; i < LANG_W.length; i++) { acc += LANG_W[i][1]; if (r <= acc) return LANG_W[i][0]; }
    return 'cn';
  }

  var P_IN = 700;        // 词云淡入
  var P_FLOW = 3400;     // 成带滚动（画面固定）
  var P_SPHERE = 1600;   // 凝聚成光点球
  var P_COLLAPSE = 850;  // 球收成一粒光点
  var P_BRIDGE = 750;    // 光点浮起、熄灭 → 交接给功能介绍页
                         // （原来这里是「展开成静物」—— 和结尾欢迎页同一幅画，重复了）
  /* 欢迎页不再有「开始专注自习」按钮，定格后自动进主界面（用户要求，界面上不写倒计时）。
     v2.6.0：不再死等 3 秒 —— 这一屏其实是「正在进入自习世界」的加载过渡。
     最短停 1.5 秒（再快会显得闪一下），之后每 120ms 自检一次：字体加载完、
     页面资源到位就走；最晚 3 秒兜底。本地打开通常 1.5 秒进，网页首次打开
     常常要 2 秒出头（壁纸 / 字体还在下）。 */
  var HOLD_MIN = 1500, HOLD_MAX = 3000, HOLD_STEP = 120;

  /* 自检：字体还在加载、或页面还有资源没到位，就再等一拍 */
  function readyToEnter() {
    try {
      if (document.fonts && document.fonts.status === 'loading') return false;
      if (document.readyState !== 'complete') return false;
    } catch (e) { return true; }
    return true;
  }

  var cv = null, ctx = null, dpr = 1, W = 0, H = 0, cx = 0, cy = 0, scale = 1;
  var cloudDpr = 1, bands = [], dots = [];
  var probe = null;
  var raf = null, timer = null, holdTimer = null, startedAt = 0, phase = -1, finished = false, playing = false;
  var root = null, fontsReady = false, warmStarted = false, groupSeed = 0;
  var welcomeShown = false;   // 欢迎语只在 tour 结束后才出现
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
    /* 词云带子位图按设备像素比 1:1 渲染（原来封顶 1.5，iPad 2x 屏上会被放大 1.33 倍发糊） */
    cloudDpr = dpr;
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

  /* ---------- 单条带：先竖排，再按行密排横排词 ----------
     排一条带本身要 30~50ms（每个词都要量宽、还要在网格里避让），一口气排完
     就是一次肉眼可见的掉帧。所以拆成「开局 / 铺一小段 / 收尾」三步，
     由 cloudStep 分帧驱动，单帧最多只铺几个词。 */
  function bandBegin(top, base, lang, bw, pad, bi) {
    var CELL = 3, GH = 560, ORIGIN = 240;
    var gw = Math.ceil(bw / CELL) + 2;
    var grid = new Uint8Array(gw * GH);
    var st = {
      top: top, base: base, lang: lang, bw: bw, pad: pad, bi: bi,
      gw: gw, items: [], used: {}, minY: 0, maxY: 0, li: 0, x: 0, guard: 0
    };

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

    /* 一条带的「调子」：衬线 / 黑体的主次、主墨色跟着带子走；字体族与字重却按
       **每个词自己的语言**挑，所以中日英韩混在同一行里也不会串字体。 */
    var serif = Math.random() < 0.62;
    var inkMain = P.ink[1 + Math.floor(Math.random() * 3)];
    var inkAlt = Math.random() < 0.5 ? P.ink[0] : P.ink[4];

    function weightOf(lg) {
      var a2 = weightsFor(lg || 'cn');
      return Math.random() < 0.72 ? a2[Math.floor(a2.length * 0.3)] : a2[Math.floor(Math.random() * a2.length)];
    }
    function famOf(lg) { return famFor(lg || 'cn', Math.random() < 0.82 ? serif : !serif); }
    function inkOf() { return Math.random() < 0.7 ? inkMain : inkAlt; }

    function push(text, size, weight, f, vertical, px, py) {
      size = Math.round(size * 2) / 2;      // 0.5px 量化：绘制时 font 字符串可以复用
      var mv = fontMetric(size, weight, f);
      var lh = (mv.asc + mv.desc) * 1.04;
      var tw = vertical ? lh * 1.02 : measure(text, size, weight, f);
      var th = vertical ? lh * text.length : mv.asc + mv.desc;
      st.items.push({
        text: text, size: size, weight: weight, font: f, color: inkOf(),
        vertical: vertical, x: px, y: py, w: tw, h: th,
        asc: mv.asc, desc: mv.desc, lh: lh
      });
    }

    /* 1) 竖排词：每五条带出一条；只取 2~3 字，尺寸跟着带子走 */
    var vq = (bi % 5 === 1) ? 1 : 0;
    for (var i = 0; i < vq; i++) {
      var vw = takeWord(lang, st.used, true, 3);
      if (!vw || vw[0].length < 2) continue;
      var vsize = base * rand(0.78, 0.92);
      var vwt = weightOf('cn'), vfm = famOf('cn');
      var vm = fontMetric(vsize, vwt, vfm);
      var vlh = (vm.asc + vm.desc) * 1.04;
      var vw2 = vlh * 1.02 + 6, vh2 = vlh * vw[0].length + 6;
      for (var a = 0; a < 9; a++) {
        var vpx = rand(pad * 0.6, bw - pad * 0.6);
        if (!fits(vpx, 0, vw2, vh2)) continue;
        mark(vpx, 0, vw2, vh2);
        st.used[vw[0]] = 1;
        push(vw[0], vsize, vwt, vfm, true, vpx, rand(-1, 1));
        break;
      }
    }

    /* 2) 行数：竖排词撑到两行；另外每五条带强制来一条三行 ——
          「第一行第三行对齐、第二行整体偏出去一截」的错位要靠三行带才看得出 */
    var maxV = 0;
    for (i = 0; i < st.items.length; i++) maxV = Math.max(maxV, st.items[i].h / 2);
    var lineGap = base * 1.42;
    var rows = (maxV > lineGap * 0.55) ? 2 : 1;
    if (bi % 5 === 2) rows = 3;

    st.yLevels = [0];
    if (rows === 2) st.yLevels = [-lineGap * 0.5, lineGap * 0.5];
    if (rows === 3) st.yLevels = [-lineGap, 0, lineGap];

    for (i = 0; i < st.items.length; i++) {
      st.minY = Math.min(st.minY, st.items[i].y - st.items[i].h / 2);
      st.maxY = Math.max(st.maxY, st.items[i].y + st.items[i].h / 2);
    }

    /* 行首偏移收小：位图是循环拼接的，行尾留一截空白 + 下一份行首再缩进，
       两处空白叠在接缝上，看上去就是每隔一屏出现一条竖的空隙 */
    st.rowStart = rand(0, base * 0.42);
    st.rowShift = base * rand(2.4, 5.2) * (Math.random() < 0.5 ? -1 : 1);
    st.fits = fits; st.mark = mark; st.push = push;
    st.famOf = famOf; st.weightOf = weightOf;

    /* v2.6.0：收尾补洞。随机排版偶尔会留出「一大片空白」—— 某个词太长被
       一路缩到下限还是放不下、或者避让重试把行游标推得太远，那一段就空着；
       带子一滚动，空白也跟着横穿屏幕。这里在排版结束后扫一遍网格，
       把宽度够塞一个词的空白用**小字 / 中字**填上（用户的要求：空白就补小字），
       大字一个都不动，视觉节奏不会被拉平。 */
    st.fillGaps = function () {
      var end = bw - 2;
      for (var li = 0; li < st.yLevels.length; li++) {
        var ly = st.yLevels[li];
        var size = base * rand(0.44, 0.68);
        var wt = weightOf('cn'), fm = famOf('cn');
        var mv = fontMetric(size, wt, fm);
        var th = mv.asc + mv.desc;
        var y0 = Math.max(0, Math.floor((ly - th / 2 + ORIGIN) / CELL));
        var y1 = Math.min(GH - 1, Math.floor((ly + th / 2 + ORIGIN) / CELL));
        if (y1 < y0) continue;
        function freeCol(cx) {
          for (var yy = y0; yy <= y1; yy++) if (grid[yy * gw + cx]) return false;
          return true;
        }
        var run = 0, runX = 0;
        for (var cx = 0; cx <= gw; cx++) {
          if (cx < gw && freeCol(cx)) {
            if (!run) runX = cx;
            run++;
            continue;
          }
          /* 一段空白够宽才补（太窄塞进去反而更挤） */
          var gapW = run * CELL, px = runX * CELL + gapW / 2;
          run = 0;
          if (gapW < base * 1.7 || px - gapW / 2 < 2 || px + gapW / 2 > end) continue;
          var wd = takeWord('cn', st.used, false, 2) || takeWord('cn', {}, false, 2);
          if (!wd) continue;
          var txt = wd[0], s2 = size, tw = measure(txt, s2, wt, fm);
          var room = gapW - 6;
          if (tw > room) {
            s2 = Math.max(base * 0.32, s2 * room / tw);
            tw = measure(txt, s2, wt, fm);
            if (tw > room) continue;
          }
          if (!fits(px, ly, tw + 2, th)) continue;
          mark(px, ly, tw + 2, th);
          st.used[txt] = 1;
          push(txt, s2, wt, fm, false, px, ly);
          st.minY = Math.min(st.minY, ly - th / 2);
          st.maxY = Math.max(st.maxY, ly + th / 2);
        }
      }
    };

    /* 行游标：第 1、3 行从同一个起点铺（滚动时完全同步），第 2 行整体偏出一截 */
    st.beginRow = function () {
      if (st.li >= st.yLevels.length) return false;
      st.ly = st.yLevels[st.li];
      st.lineScale = (Math.random() < 0.10) ? rand(1.10, 1.24) : 1;
      st.x = (st.li % 2 === 1) ? Math.max(pad * 0.2, st.rowStart + st.rowShift) : st.rowStart;
      st.guard = 0;
      return true;
    };
    st.beginRow();
    return st;
  }

  /* 铺一小段：最多 steps 步（每步一个词或一次避让重试），返回 true 表示整条带排完 */
  function bandStep(st, steps) {
    var base = st.base, end = st.bw - 2;
    for (var n = 0; n < steps; n++) {
      if (st.li >= st.yLevels.length) return true;
      if (st.x >= end - base * 0.72 || st.guard++ > 400) {
        st.li++;
        st.beginRow();
        continue;
      }
      /* 每个词各自挑语言：一条带里中 / 英 / 日 / 韩相邻，才像真的词云 */
      var lg = pickLang();
      var w3 = takeWord(lg, st.used, false, Math.random() < 0.14 ? 1 : 3);
      if (!w3 && lg !== 'cn') { lg = 'cn'; w3 = takeWord('cn', st.used, false, 3); }
      if (!w3) { st.li = st.yLevels.length; return true; }
      var text = w3[0];
      var f3 = st.famOf(lg), wt3 = st.weightOf(lg);
      var baseSize = base * st.lineScale * (lg === 'en' ? rand(0.9, 1.24) : rand(0.88, 1.12));
      var tw0 = measure(text, baseSize, wt3, f3);
      /* 目标段宽：给了随机节奏，字数多的大词自然被排小、短词排大 */
      var target = base * st.lineScale * rand(1.9, 4.4) * (lg === 'en' ? 1.75 : 1);
      var size = baseSize * clamp(target / Math.max(1, tw0), 0.62, 1.72);
      var avail = end - st.x;
      var tw = measure(text, size, wt3, f3);
      if (tw > avail) {
        /* 行末空间不够就一路缩到下限再试，缩到底也放不下才收尾 ——
           原来直接放弃，于是每行都在同一个位置留一截空白，整屏到处是缝 */
        size = Math.max(base * 0.56, size * avail / tw);
        tw = measure(text, size, wt3, f3);
        if (tw > avail) { st.guard += 4; st.x += 4; continue; }
      }
      var mv3 = fontMetric(size, wt3, f3);
      var th = mv3.asc + mv3.desc;
      var jy = st.ly + rand(-1.2, 1.2);
      if (!st.fits(st.x + tw / 2, jy, tw + 2, th)) { st.x += 6; continue; }
      st.mark(st.x + tw / 2, jy, tw + 2, th);
      st.used[text] = 1;
      st.push(text, size, wt3, f3, false, st.x + tw / 2, jy);
      st.minY = Math.min(st.minY, jy - th / 2);
      st.maxY = Math.max(st.maxY, jy + th / 2);
      st.x += tw + size * rand(0.16, 0.30);
    }
    return st.li >= st.yLevels.length;
  }

  /* 收尾：算带高、建离屏位图、把词排成绘制队列（真正的 fillText 留给 paintBand） */
  function bandFinish(st) {
    var base = st.base, bw = st.bw;
    if (!st.items.length) return null;

    /* 带内上下留白与纵向漂移都跟着字高走，手机上才不会挤成一条线。
       原来 amp 能随机到 2.5px 以上，字小的带子上下就空出一截，整屏看着发稀。 */
    var GAP = 1.2 + base * 0.05;
    var amp = 0.6 + base * 0.03 + Math.random() * 0.9;
    var ch = st.maxY - st.minY;
    var h = ch + (GAP + amp) * 2;
    var mid = GAP + amp - st.minY;   // 内容中线在带内的位置

    var c = document.createElement('canvas');
    c.width = Math.round(bw * cloudDpr);
    c.height = Math.round(h * cloudDpr);
    var g = c.getContext('2d');
    g.setTransform(cloudDpr, 0, 0, cloudDpr, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';

    /* 按「字重 + 字体 + 字号」排序后再画：文字都是不透明的，先后顺序不影响结果，
       但同一串字体可以连着一气画完，省掉几百次 ctx.font 赋值（每次近 1ms）。 */
    var queue = st.items.slice().sort(function (p2, q2) {
      var ka = p2.weight + '|' + p2.font + '|' + p2.size;
      var kb = q2.weight + '|' + q2.font + '|' + q2.size;
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });

    /* 组内节奏：三条一带，第 1、3 条同速同相，第 2 条相位错开 37% */
    var grp = Math.floor(st.bi / 3);
    var gSpeed = (grp % 2 === 0 ? 1 : -1) * (16 + ((grp * 37) % 30));
    var gPhase = ((grp * 211) % 360) / 360 * bw;

    return {
      y: st.top, h: h, bw: bw, bh: h, mid: mid, cv: c, ctx: g,
      queue: queue, paintAt: 0, born: performance.now(),
      speed: gSpeed * (st.bi % 3 === 1 ? 1.04 : 1),
      phase: gPhase + (st.bi % 3 === 1 ? bw * 0.37 : 0),
      amp: amp, freq: 0.5 + Math.random() * 0.8, ph: rand(0, TAU),
      items: st.items
    };
  }

  /* 一条带分帧画完：每调用一次画 n 个词，返回是否已经画完 */
  function paintBand(b, n) {
    var g = b.ctx, q = b.queue, stop = Math.min(b.paintAt + n, q.length);
    for (var i = b.paintAt; i < stop; i++) {
      var it = q[i];
      setFont(g, it.weight + ' ' + it.size.toFixed(1) + 'px ' + it.font);
      g.fillStyle = it.color;
      var half = (it.asc - it.desc) / 2;
      if (it.vertical) {
        var y0 = b.mid + it.y - (it.text.length - 1) * it.lh / 2;
        for (var j = 0; j < it.text.length; j++) g.fillText(it.text.charAt(j), it.x, y0 + j * it.lh + half);
      } else {
        g.fillText(it.text, it.x, b.mid + it.y + half);
      }
    }
    b.paintAt = stop;
    return stop >= q.length;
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
    cloudJob = { pad: pad, bw: Math.round(W + pad * 2), y: 9, bi: 0,
      cur: null, build: null, pbase: 0, t0: performance.now() };
  }

  /* 返回 true 表示已全部建完。每帧只花 budgetMs：先把手上那条带画完（每次两个词），
     再排下一条带 —— 排版、栅格化都摊到几十帧里，帧率不会掉。 */
  function cloudStep(budgetMs) {
    var j = cloudJob;
    if (!j) return true;
    var t0 = performance.now();
    while (performance.now() - t0 < budgetMs) {
      if (j.cur) {
        if (paintBand(j.cur, 2)) j.cur = null;
        continue;
      }
      if (j.build) {
        if (bandStep(j.build, 6)) {
          if (j.build.fillGaps) j.build.fillGaps();
          var bb = bandFinish(j.build);
          j.build = null;
          if (bb) { bands.push(bb); j.cur = bb; j.y += bb.h; }
          /* 一个词都没排下的带子不占高度 —— 原来按 pbase*1.3 推进，等于凭空留一块白 */
          else j.y += 2;
        }
        continue;
      }
      if (j.y >= H + 2 || j.bi >= 90) { cloudFinish(j); cloudJob = null; return true; }
      /* 字号：六档轮转 + 小抖动，相邻带必换档（见 TIERS 注释） */
      var c = clamp(TIERS[j.bi % TIERS.length] + rand(-0.07, 0.07), 0.05, 0.92);
      var base = (15.5 + 13 * c) * scale;
      var lang = LANG_SEQ[j.bi % LANG_SEQ.length];
      j.pbase = base;
      j.build = bandBegin(j.y, base, lang, j.bw, j.pad, j.bi);
      j.bi++;
    }
    return false;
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
  function drawBand(b, tAbs, now) {
    /* 新带子 320ms 淡入：词是分帧画上去的，不淡入就会看到「半条带子突然冒出来」 */
    var fade = clamp((now - b.born) / 320, 0, 1);
    if (fade <= 0.01) return;
    var off = wrap(b.phase + b.speed * tAbs * 0.001, b.bw);
    var dy = Math.sin(tAbs * 0.001 * b.freq + b.ph) * b.amp;
    var x = -off, y = b.y + dy;
    var prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * fade;
    ctx.drawImage(b.cv, x, y, b.bw, b.bh);
    if (x + b.bw < W) ctx.drawImage(b.cv, x + b.bw, y, b.bw, b.bh);
    ctx.globalAlpha = prev;
  }

  function drawScene(tAbs, alpha, sc) {
    if (alpha <= 0.004) return;
    var now = performance.now();
    ctx.save();
    ctx.globalAlpha = alpha;
    if (sc && Math.abs(sc - 1) > 0.0005) {
      ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    }
    for (var i = 0; i < bands.length; i++) drawBand(bands[i], tAbs, now);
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

  /* ---------- 第 5 幕：光点熄灭，交接给功能介绍页 ----------
     原来这一幕是「光点展开成静物」，但那幅画和结尾欢迎页完全相同，
     用户看完四页功能介绍还要再看一遍 —— 改成一小段衔接：
     光点继续收拢、轻轻上浮、亮一下，然后熄灭；功能页从纸底淡入。 */
  function renderBridge(t) {
    var k = clamp(t / P_BRIDGE, 0, 1);
    var up = easeInOut(clamp(k / 0.45, 0, 1));      // 前半：收拢 + 浮起 + 变亮
    var alive = 1 - smoothstep(0.45, 0.95, k);      // 后半：熄灭（drawDots 自管透明度，用半径归零表达）
    if (alive <= 0.004) { ctx.clearRect(0, 0, W, H); return; }
    var fy = cy - H * 0.014 * up;
    for (var i = 0; i < dots.length; i++) {
      var p = dots[i];
      p.x = cx;
      p.y = fy;
      p.r = (1.35 + p.bd * 2.2) * scale * 0.55 * (1 - 0.4 * up) * alive;
      p.d = p.bd * 0.45;
    }
    drawDots();
    glow(cx, fy, 4.5 * scale * (1 + 0.6 * up), (0.55 + 0.45 * up) * alive);
  }

  /* ---------- 终态几何 ----------
     v2.1.0 定稿：终态是一张「书桌上的学习静物」，四件 flat-lay ——
     立书（左上，封面第一道横线上写 TRG）、秒表（右上，干净的圆，无表冠 / 提环 / 表盘 TRG）、
     计算器（右下，压住书角与秒表左下）、铅笔（压计算器右下，与竖直线夹 30°）。
     色块是 tint() 算出的不透明实色（不是半透明），叠加才有真遮挡；
     整组共用 225° 光源 + 接地阴影。左右两侧仍是竖排（左「欢迎来到」小一号、
     右「自习世界」大一号），整组下方两行小字：
     「正在进入自习世界……」+「稍后可在设置重新预览动画」。
     所有元素的位置都用「R 的倍数」描述（R = 秒表半径），换屏幕只缩放不重排。 */

  /* 元素名义尺寸（R 为单位）。四件：书 / 计算器 / 铅笔 / 秒表。
     书高 1.55R（比上一版放大 16%），计算器向右倾 7.5°，
     铅笔与竖直线夹 30°、只压计算器的右下角，秒表直径 1.16R 垫在最底层。 */
  function artSizes() {
    return {
      standBook: { w: 1.11, h: 1.55 },
      calc: { w: 0.80, h: 1.04, rot: 0.13 },
      pencil: { w: 0.16, h: 0.88, len: 0.88, rot: Math.PI / 6 },
      watch: { w: 1.16, h: 1.16 }
    };
  }

  function finalGeo() {
    var m = Math.min(W, H);
    var wide = W / H >= 1.2;
    var R, vSize, hSize, vgap, hgap, gcy;

    if (wide) {
      R = clamp(H * 0.20, 40, 210);
      gcy = cy - H * 0.02;
      vSize = R * 0.52;
      hSize = R * 0.32;
      vgap = vSize * 1.16;
      hgap = hSize * 1.16;
    } else {
      /* 竖屏宽度只够「两列字 + 静物 + 两条缝」，R 再大一档右列字就会压到秒表上 */
      R = clamp(m * 0.205, 32, 96);
      gcy = H * 0.47;
      vSize = R * 0.50;
      hSize = R * 0.31;
      vgap = vSize * 1.10;
      hgap = hSize * 1.10;
    }

    var S = artSizes();
    var gcx = cx;

    /* 构图（v2.1.0 定稿）：
       秒表垫在最底层（右上），左下压在书底下、下半被计算器盖住，只露出上半段弧；
       一本放大的书占住左上；计算器向右倾、压住书的右下角一侧；
       铅笔 30° 斜压在计算器的右下角 —— 笔尾从计算器中部偏右进入，
       笔尖从右下角外探出一点，不横穿计算器中部。
       四件互相咬合成一块近矩形，内部几乎没有空档。 */
    /* 宽屏按「高度 26% / 宽度 24% 取小的那个」定基准；竖屏宽度是唯一约束，
       用 W*0.255（两列竖排刚好留出 16px 边距）。 */
    var scaleK = clamp(SCENE.scale / 100, 0.75, 1.3);
    /* 整组（静物 + 左右竖排）比屏幕几何中心抬高 5% —— 视觉重心偏下了；
       底部两行小字也跟着抬一半（lift*0.5），它们原来也偏下。 */
    var lift = H * 0.05;
    R = wide
      ? clamp(Math.min(H * 0.26, W * 0.24), 42, 270) * scaleK
      : clamp(W * 0.255, 42, 270) * scaleK;
    gcy = wide ? cy + R * 0.02 - lift : H * 0.47 - lift;
    gcx = cx;
    var ov = clamp(SCENE.overlap / 100, 0.15, 0.95);
    var sy = clamp(SCENE.perspective / 100, 0.80, 1);
    var pencilRot = clamp(SCENE.pencilAngle, 5, 60) * Math.PI / 180;
    function X(u) { return gcx + u * R; }
    function Y(v) { return gcy + v * R; }

    var g = {
      R: R, wide: wide, gcx: gcx, gcy: gcy,
      vSize: vSize, hSize: hSize, vgap: vgap, hgap: hgap,
      /* 书：中心 (-0.46, 0.10)，封面 1.11 × 1.55R → 占 x -1.02..0.10、y -0.68..0.88 */
      standBook: { x: X(-0.46), y: Y(0.10), u: S.standBook.h * R / 64, rot: -0.055, sy: sy },
      /* 计算器：中心 (0.46, 0.50)。向右倾之后它的左边缘是一条斜线 ——
         只有下半截咬进书里（约 0.14R），上半截正好贴着书右缘，
         看上去才是「压住右下角」而不是「插进书里」。 */
      calc: { x: X(0.46), y: Y(0.50), w: S.calc.w * R, h: S.calc.h * R, rot: S.calc.rot, sy: sy },
      /* 铅笔：与竖直线 30°，只压计算器的右下角 ——
         笔尾从计算器垂直中部偏下进入，笔尖从右下角外探出一点（最低点） */
      pencil: { x: X(0.73), y: Y(0.74), len: S.pencil.len * R, rot: pencilRot },
      /* 秒表：直径 1.16R，垫在最底层 —— 左下被书盖住、下半被计算器盖住，
         只露出上半段弧；表心偏左下是为了让书和计算器都能咬住它 */
      watch: { x: X(0.42), y: Y(-0.38), r: S.watch.h * R / 2, rot: -0.02, sy: Math.min(1, sy + 0.03) }
    };

    /* 两侧竖排都以整组中心为垂直中心 */
    g.vTop = gcy - vgap * 1.5;
    g.hTop = gcy - hgap * 1.5;

    /* 半宽 = 书左缘 / 秒表右缘（两者基本对称，都是 1.02R） */
    var halfW = 1.03;
    var lg = clamp(R * 0.28, 12, 56);
    g.hx = Math.max(X(-halfW) - lg - hSize * 0.5, hSize * 0.62 + 12);
    g.vx = Math.min(X(halfW) + lg + vSize * 0.5, W - vSize * 0.56 - 16);

    g.textSize = clamp(m * 0.024, 15.5, 24);
    /* 第二行提示保持原来的小一号（第一行才是行动提示，单独放大一档） */
    g.hintSize = clamp(m * 0.022, 14.5, 22);
    /* 静物最低点是铅笔笔尖（≈1.13R），提示语从这里再往下让一档；
       小字跟着整组抬一半（lift*0.5）—— 一起往上，但幅度小一点 */
    g.textY = Y(1.13) + clamp(R * 0.30, 18, 46) + lift * 0.5;
    g.hintY = g.textY + g.textSize * 1.95;
    return g;
  }

  /* 圆角矩形路径（canvas 的 roundRect 还没全普及） */
  function rrect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  /* 圆角多边形：按顶点顺序连线，每个顶点按各自的半径倒圆。
     铅笔这类「一条轮廓 + 分片上色」的物件只能这么画 —— 逐段画矩形，
     肩部和笔尾永远是一刀切的直角。 */
  function roundedPoly(pts, radii) {
    var n = pts.length, i;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      var r = radii[i] || 0;
      if (r <= 0.01) {
        if (i === 0) ctx.moveTo(p1[0], p1[1]); else ctx.lineTo(p1[0], p1[1]);
        continue;
      }
      var d0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      var d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
      var t0 = Math.min(r, d0 / 2) / d0, t2 = Math.min(r, d2 / 2) / d2;
      var ax = p1[0] + (p0[0] - p1[0]) * t0, ay = p1[1] + (p0[1] - p1[1]) * t0;
      var bx = p1[0] + (p2[0] - p1[0]) * t2, by = p1[1] + (p2[1] - p1[1]) * t2;
      if (i === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
      ctx.quadraticCurveTo(p1[0], p1[1], bx, by);
    }
    ctx.closePath();
  }

  /* 立着的书（参考线稿）：封面圆角矩形 + 左侧书脊竖线 +
     右上角垂下来一枚燕尾书签 + 下半部两行字。 */
  /* Noto Serif 细体只有 TRG 一处用到（页面不会自然下载它）：
     提前触发一次加载，加载完成后定格重画时 canvas 自然换上细体。 */
  try { if (document.fonts && document.fonts.load) document.fonts.load('300 12px "Intro Serif CN"'); } catch (e) {}
  function drawStandBook(k, g) {
    var b = g.standBook, u = b.u;
    var a = smoothstep(0.30, 0.72, k);
    if (a <= 0.002) return;
    var lw = Math.max(1.3, 1.8 * scale) / u;

    ctx.save();
    ctx.translate(b.x, b.y + (1 - a) * 16);
    ctx.rotate(b.rot || 0);
    ctx.scale(1, b.sy || 1);
    ctx.scale(u, u);
    ctx.translate(-49, -50);
    ctx.globalAlpha = a;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = lw;

    /* 封面 */
    ctx.beginPath();
    rrect(26, 18, 46, 64, 5);
    /* 封面暖色、书签米色：右边是钢蓝机身的计算器，
       两件不能同色，否则叠在一起糊成一块 */
    shadowOn();
    ctx.fillStyle = tint(P.ac.warm, 0.44);
    ctx.fill();
    shadowOff();
    ctx.strokeStyle = P.line;
    ctx.stroke();

    /* 书脊：靠近左边缘的一条竖线 */
    ctx.strokeStyle = mix(P.line, 0.7);
    ctx.beginPath();
    ctx.moveTo(34, 18);
    ctx.lineTo(34, 82);
    ctx.stroke();

    /* 书签：从封面顶部垂下来，末端是燕尾 */
    ctx.beginPath();
    ctx.moveTo(52, 18);
    ctx.lineTo(52, 42);
    ctx.lineTo(59, 36);
    ctx.lineTo(66, 42);
    ctx.lineTo(66, 18);
    ctx.closePath();
    ctx.fillStyle = tint(P.ac.cream, 0.62);
    ctx.fill();
    ctx.strokeStyle = P.line;
    ctx.stroke();

    /* 下半部两行字 */
    ctx.strokeStyle = mix(P.line, 0.34);
    ctx.beginPath();
    ctx.moveTo(42, 60);
    ctx.lineTo(64, 60);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(42, 68);
    ctx.lineTo(56, 68);
    ctx.stroke();

    /* TRG：写在第二道短横线上，像随手写在封面上的小字。
       Noto Serif **细体**（自托管的 intro-serif-cn-300 子集，含 T/R/G 字形，
       装了系统 Noto Serif SC 则用原版），字号对齐并略小于底部提示语。 */
    var brand = 'TRG', bs = 3.2, track = bs * 0.12, bxp = 45.1, bi;
    setFont(ctx, '300 ' + bs.toFixed(1) + 'px "Intro Serif CN","Noto Serif SC","Noto Serif",Georgia,"Times New Roman",serif');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = P.line;
    ctx.globalAlpha = a * 0.62;
    for (bi = 0; bi < brand.length; bi++) {
      ctx.fillText(brand.charAt(bi), bxp, 67.1);
      bxp += ctx.measureText(brand.charAt(bi)).width + track;
    }
    ctx.globalAlpha = a;

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 秒表：淡暖色表圈 + 米色表盘 + 十二格刻度 + 三根针。
     v2.1.0：顶上的表冠 / 提环去掉（一个干净的圆），盘面上的 TRG 也撤了 ——
     品牌字挪到书本封面的横线上当「手写书名」。 */
  function drawWatch(k, g) {
    var w = g.watch, r = w.r, x = w.x, y = w.y;
    var a = smoothstep(0.02, 0.44, k);
    if (a <= 0.002) return;
    var fontBackup = ctx.__f;
    var lw = Math.max(1.2, 1.7 * scale);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(w.rot || 0);
    ctx.scale(1, w.sy || 1);
    ctx.translate(-x, -y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = a;

    /* 表盘底（带投影；秒表垫在最底层，下半被计算器盖住、左下被书盖住） */
    shadowOn();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.955, 0, TAU);
    ctx.fillStyle = tint(P.ac.cream, 0.46);
    ctx.fill();
    shadowOff();

    /* 外壳：先一圈粗的淡暖色表圈，再一圈细线收边 */
    ctx.beginPath();
    ctx.arc(x, y, r * 0.955, -Math.PI / 2, -Math.PI / 2 + TAU * a);
    ctx.strokeStyle = tint(P.ac.warm, 0.8);
    ctx.lineWidth = r * 0.085;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, r * 0.885, -Math.PI / 2, -Math.PI / 2 + TAU * a);
    ctx.strokeStyle = P.line;
    ctx.lineWidth = lw;
    ctx.stroke();

    /* 刻度 */
    var tickK = smoothstep(0.18, 0.60, k);
    if (tickK > 0.004) {
      ctx.strokeStyle = P.lineSoft;
      ctx.lineWidth = Math.max(1, 1.4 * scale);
      for (var i = 0; i < 12; i++) {
        var grow = clamp((tickK - i / 12 * 0.55) / 0.45, 0, 1);
        if (grow <= 0) continue;
        var ang = -Math.PI / 2 + i / 12 * TAU;
        var outer = r * 0.72, inner = outer - r * (i % 3 === 0 ? 0.17 : 0.095) * grow;
        ctx.globalAlpha = a * 0.85 * grow;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(ang) * outer, y + Math.sin(ang) * outer);
        ctx.lineTo(x + Math.cos(ang) * inner, y + Math.sin(ang) * inner);
        ctx.stroke();
      }
      ctx.globalAlpha = a;
    }

    /* 指针 */
    var handK = smoothstep(0.34, 0.74, k);
    if (handK > 0.002) {
      var now = new Date();
      var ha = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * TAU - Math.PI / 2;
      var ma = (now.getMinutes() + now.getSeconds() / 60) / 60 * TAU - Math.PI / 2;
      var sa = now.getSeconds() / 60 * TAU - Math.PI / 2;
      ctx.globalAlpha = a * 0.92 * handK;
      ctx.strokeStyle = P.strong;
      ctx.lineWidth = Math.max(2, 3.2 * scale);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ha) * r * 0.40 * handK, y + Math.sin(ha) * r * 0.40 * handK);
      ctx.stroke();

      ctx.lineWidth = Math.max(1.6, 2.3 * scale);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ma) * r * 0.58 * handK, y + Math.sin(ma) * r * 0.58 * handK);
      ctx.stroke();

      ctx.globalAlpha = a * 0.8 * handK;
      ctx.strokeStyle = P.lineSoft;
      ctx.lineWidth = Math.max(1, 1.3 * scale);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(sa) * r * 0.70 * handK, y + Math.sin(sa) * r * 0.70 * handK);
      ctx.stroke();

      ctx.globalAlpha = a * handK;
      ctx.fillStyle = tint(P.ac.warm, 0.95);
      ctx.beginPath(); ctx.arc(x, y, Math.max(2, r * 0.055), 0, TAU); ctx.fill();
    }

    ctx.restore();
    ctx.__f = fontBackup;
    ctx.globalAlpha = 1;
  }

  /* 计算器：钢蓝机身 + 米色显示屏 + 土黄按键（4 列 × 4 行满格，右列下两格合并成加高等号键） */
  function drawCalc(k, g) {
    var c = g.calc;
    var a = smoothstep(0.46, 0.86, k);
    if (a <= 0.002) return;
    var w = c.w, h = c.h;

    ctx.save();
    ctx.translate(c.x, c.y + (1 - a) * 18);
    ctx.rotate(c.rot || 0);
    ctx.scale(1, c.sy || 1);
    ctx.globalAlpha = a;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var body = Math.max(1.4, 1.9 * scale);
    shadowOn();
    ctx.fillStyle = tint(P.ac.steel, 0.50);
    rrect(-w / 2, -h / 2, w, h, w * 0.10);
    ctx.fill();
    shadowOff();
    ctx.strokeStyle = P.line;
    ctx.lineWidth = body;
    ctx.stroke();

    /* 显示屏 */
    ctx.fillStyle = tint(P.ac.cream, 0.62);
    ctx.lineWidth = Math.max(1.1, 1.5 * scale);
    rrect(-w * 0.36, -h * 0.40, w * 0.72, h * 0.20, w * 0.05);
    ctx.fill(); ctx.stroke();

    /* 按键：3 列 × 4 行 + 右侧加高一格。
       尺寸必须由「可用内区」反算，不能拍脑袋给 —— 早先 4 列 × 0.265w 排下来
       右边缘到了 0.625w（机身才 0.5w），竖向也顶到 0.605h，整排按键穿出机身。
       内区：横向 0.72w（4 列 + 3 缝）、纵向 0.60h（4 行 + 3 缝）。 */
    var kx0 = -w * 0.36, kw = w * 0.147, gapX = w * 0.044;
    var ky0 = -h * 0.16, kh = h * 0.123, gapY = h * 0.036;
    ctx.fillStyle = tint(P.ac.gold, 0.52);
    ctx.lineWidth = Math.max(0.9, 1.2 * scale);
    ctx.strokeStyle = mix(P.line, 0.7);
    var rr, cc;
    for (rr = 0; rr < 4; rr++) {
      for (cc = 0; cc < 3; cc++) {
        rrect(kx0 + cc * (kw + gapX), ky0 + rr * (kh + gapY), kw, kh, kw * 0.22);
        ctx.fill(); ctx.stroke();
      }
    }
    /* 第 4 列：第 1、2 行各一颗普通键，第 3-4 行合并成加高的等号键 */
    rrect(kx0 + 3 * (kw + gapX), ky0, kw, kh, kw * 0.22);
    ctx.fill(); ctx.stroke();
    rrect(kx0 + 3 * (kw + gapX), ky0 + (kh + gapY), kw, kh, kw * 0.22);
    ctx.fill(); ctx.stroke();
    rrect(kx0 + 3 * (kw + gapX), ky0 + 2 * (kh + gapY), kw, kh * 2 + gapY, kw * 0.22);
    ctx.fill(); ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 铅笔：土黄笔杆 + 削尖的木色笔头 + 深灰笔芯 + 金属箍与橡皮。
     整支笔用「一条圆角轮廓 + 裁剪分片上色」画 —— 笔尾、肩部都有圆角，
     不再是几段矩形拼出来的直角。 */
  function drawPencil(k, g) {
    var p = g.pencil;
    var a = smoothstep(0.52, 0.90, k);
    if (a <= 0.002) return;
    var L = p.len, w = L * 0.135, half = w / 2;

    ctx.save();
    ctx.translate(p.x, p.y + (1 - a) * 14);
    ctx.rotate(p.rot);
    ctx.globalAlpha = a;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    var lw = Math.max(1.1, 1.5 * scale);
    /* 笔尖朝下（参考图就是这个方向） */
    ctx.scale(1, -1);
    var tipY = -L / 2;                    // 笔尖
    var headY = tipY + L * 0.19;          // 削尖的肩部
    var topY = L / 2 - L * 0.012;         // 笔尾
    var rEnd = w * 0.42;                  // 笔尾圆角
    var rSh = w * 0.30;                   // 肩部圆角
    var rTip = w * 0.18;                  // 笔尖也磨圆一点

    /* 轮廓：笔尖 → 右肩 → 笔尾 → 左肩 */
    var pts = [[0, tipY], [half, headY], [half, topY], [-half, topY], [-half, headY]];
    var rad = [rTip, rSh, rEnd, rEnd, rSh];

    /* 底色 = 削尖的木色，一次铺满整支笔（带投影） */
    shadowOn();
    roundedPoly(pts, rad);
    ctx.fillStyle = tint(P.ac.cream, 0.55);
    ctx.fill();
    shadowOff();

    /* 分片上色：裁到轮廓里，再用几条横向色带切出杆 / 箍 / 橡皮 / 笔芯 */
    var ferruleH = L * 0.05, eraserH = L * 0.062;
    var ferRuleY = topY - eraserH - ferruleH;

    ctx.save();
    roundedPoly(pts, rad);
    ctx.clip();

    ctx.fillStyle = tint(P.ac.gold, 0.66);                    // 笔杆
    ctx.fillRect(-half, headY, w, ferRuleY - headY);
    ctx.fillStyle = tint(P.ac.steel, 0.55);                   // 金属箍
    ctx.fillRect(-half, ferRuleY, w, ferruleH);
    ctx.fillStyle = tint(P.ac.warm, 0.5);                     // 橡皮
    ctx.fillRect(-half, ferRuleY + ferruleH, w, eraserH + rEnd * 2);

    ctx.fillStyle = P.strong;                                 // 笔芯
    ctx.beginPath();
    ctx.moveTo(-w * 0.17, tipY + L * 0.068);
    ctx.lineTo(0, tipY + L * 0.008);
    ctx.lineTo(w * 0.17, tipY + L * 0.068);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    /* 轮廓一次描边，圆角才连贯 */
    roundedPoly(pts, rad);
    ctx.strokeStyle = P.line;
    ctx.lineWidth = lw;
    ctx.stroke();

    /* 杆 / 箍 / 橡皮 两道分界线 */
    ctx.strokeStyle = mix(P.line, 0.7);
    ctx.lineWidth = Math.max(1, 1.1 * scale);
    ctx.beginPath();
    ctx.moveTo(-half, ferRuleY);
    ctx.lineTo(half, ferRuleY);
    ctx.moveTo(-half, ferRuleY + ferruleH);
    ctx.lineTo(half, ferRuleY + ferruleH);
    ctx.stroke();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* 欢迎语：两组竖排分列时钟左右 —— 右「自习世界」是主句（大、最深的墨），
     左「欢迎来到」小一号（浅一档的墨），一远一近，不并成一片同样大的字。
     TRG 现在写在立书封面的第一道横线上，不单独占一行。 */
  function drawWelcomeText(k, g) {
    if (k <= 0.3) return;
    var vtext = '自习世界';
    var htext = '欢迎来到';
    var i;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    /* 右列：自习世界（竖排，自上而下） */
    setFont(ctx, '400 ' + g.vSize.toFixed(1) + 'px ' + FAM.serifCN);
    ctx.fillStyle = P.strong;
    for (i = 0; i < vtext.length; i++) {
      var a = smoothstep(0.40 + i * 0.07, 0.64 + i * 0.07, k);
      if (a <= 0.004) continue;
      ctx.globalAlpha = a;
      ctx.fillText(vtext.charAt(i), g.vx, g.vTop + i * g.vgap);
    }

    /* 左列：欢迎来到（竖排，小一号、浅一档） */
    setFont(ctx, '400 ' + g.hSize.toFixed(1) + 'px ' + FAM.serifCN);
    ctx.fillStyle = P.line;
    for (i = 0; i < htext.length; i++) {
      var b = smoothstep(0.46 + i * 0.06, 0.70 + i * 0.06, k);
      if (b <= 0.004) continue;
      ctx.globalAlpha = b * 0.94;
      ctx.fillText(htext.charAt(i), g.hx, g.hTop + i * g.hgap);
    }
    ctx.globalAlpha = 1;
  }

  /* 图形下方那行小字：「正在进入自习世界……」。
     没有按钮了，这行字就是这个界面唯一的行动提示；
     逐字排是为了做出字距（canvas letter-spacing 支持还不齐）。 */
  /* 一行拉开字距的居中文字（canvas 的 letter-spacing 支持还不齐，只能逐字画） */
  function spacedText(txt, cxp, y, size, fam, tint, alpha, track) {
    if (alpha <= 0.004) return;
    setFont(ctx, '400 ' + size.toFixed(1) + 'px ' + fam);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tint;
    ctx.globalAlpha = alpha;
    var total = 0, i;
    for (i = 0; i < txt.length; i++) total += ctx.measureText(txt.charAt(i)).width + track;
    total -= track;
    var x = cxp - total / 2;
    for (i = 0; i < txt.length; i++) {
      var ch = txt.charAt(i);
      ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + track;
    }
    ctx.globalAlpha = 1;
  }

  /* 图形下方两行小字：第一行是「正在进入自习世界……」（没有按钮了，
     这行就是这屏唯一的行动提示），第二行跟着提示重看入口。 */
  function drawProgress(k, g) {
    var a = smoothstep(0.74, 0.96, k);
    if (a > 0.004) {
      spacedText('正在进入自习世界……', cx, g.textY, g.textSize, FAM.sansCN, P.lineSoft, a * 0.82, g.textSize * 0.20);
    }
    var b = smoothstep(0.86, 1.06, k);
    if (b > 0.004) {
      spacedText('稍后可在设置重新预览动画', cx, g.hintY, g.hintSize * 0.80, FAM.sansCN,
        P.lineSoft, b * 0.52, g.hintSize * 0.15);
    }
  }

  /* withText 为假时只落四件静物，欢迎语留到功能介绍四页看完才出现。
     绘制顺序 = 层级，从下往上：秒表（垫底）→ 书（盖住秒表左下）→
     计算器（盖住秒表下半、压住书右下角）→ 铅笔（压在计算器右下角）。 */
  var ART_ORDER = ['watch', 'standBook', 'calc', 'pencil'];
  var ART_DRAW = {
    standBook: drawStandBook, watch: drawWatch,
    calc: drawCalc, pencil: drawPencil
  };

  /* 接地阴影：整组静物下方一片很淡的椭圆软影。没有它，物件像是贴在纸上；
     有了它才像「摆在桌面上」—— 这是 flat-lay 摄影最关键的一层。 */
  function drawDeskShadow(g, k) {
    var a = smoothstep(0.04, 0.46, k);
    if (a <= 0.004) return;
    var s = clamp(SCENE.shadow / 100, 0, 1);
    var rad = (SCENE.light + 180) * Math.PI / 180;
    ctx.save();
    ctx.translate(g.gcx + Math.cos(rad) * g.R * 0.05, g.gcy + g.R * 0.64 + Math.sin(rad) * g.R * 0.05);
    ctx.scale(g.R * 1.03, g.R * 0.52);
    var grd = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    var ink = P === PAL.dark ? '0,0,0' : '18,38,60';
    grd.addColorStop(0, 'rgba(' + ink + ',' + ((0.05 + 0.15 * s) * a) + ')');
    grd.addColorStop(0.50, 'rgba(' + ink + ',' + ((0.025 + 0.075 * s) * a) + ')');
    grd.addColorStop(1, 'rgba(' + ink + ',0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function renderForge(k, withText) {
    var g = finalGeo();
    var ga = 1 - smoothstep(0.0, 0.22, k);
    if (ga > 0.004) glow(cx, cy, 4.5 * scale, ga);
    drawDeskShadow(g, k);
    for (var i = 0; i < ART_ORDER.length; i++) ART_DRAW[ART_ORDER[i]](k, g);
    if (withText) {
      drawWelcomeText(k, g);
      drawProgress(k, g);
    }
  }

  /* 自测用（window.__AUDIT__ = true 才生效）：把每一件静物单独画一遍，
     按像素算出它真正的包围盒 —— 靠看截图判断「有没有压在一起」不可靠。
     返回 { book:{x0,y0,x1,y1}, ..., canvas:{w,h} }，单位是 CSS px。 */
  function artAudit() {
    if (!window.__AUDIT__ || !cv) return null;
    sizeOf();
    var g = finalGeo(), out = {}, i;
    for (i = 0; i < ART_ORDER.length; i++) {
      var name = ART_ORDER[i];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      ART_DRAW[name](1, g);
      var img = ctx.getImageData(0, 0, cv.width, cv.height).data;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, idx = 3;
      for (var y = 0; y < cv.height; y++) {
        for (var x = 0; x < cv.width; x++, idx += 4) {
          if (img[idx] > 6) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      out[name] = x1 < 0 ? null : {
        x0: Math.round(x0 / dpr), y0: Math.round(y0 / dpr),
        x1: Math.round((x1 + 1) / dpr), y1: Math.round((y1 + 1) / dpr)
      };
    }
    out.canvas = { w: W, h: H };
    drawStatic();
    return out;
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
      var k = clamp((t - t4) / P_BRIDGE, 0, 1);
      phase = 4;
      renderBridge(t - t4);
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
    /* 开场结尾不再定格静物（和欢迎页同一幅画，重复）：
       衔接幕已把光点熄灭、画面放空，功能介绍页自己从纸底淡入 */
    if (ctx && W) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
    }
    if (timer) { clearInterval(timer); timer = null; }
    /* 这里不收尾：先去过四页功能介绍，欢迎页放到最后（见 showWelcome） */
    document.dispatchEvent(new CustomEvent('study:intro-done'));
  }

  /* 功能介绍四页看完后回来：补上欢迎语，定格 3 秒自动进主界面。
     v2.1.0：这一屏不再有「开始专注自习」按钮 —— 停留 3 秒自己走，
     界面上不写倒计时，只在角落留一句「稍后可在设置重新预览动画」。 */
  function showWelcome() {
    if (!cv) return;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    playing = false; finished = true; welcomeShown = true;
    /* 先挂 obFinal 再摘 touring：两条规则都把「跳过动画」提示压成 0，
       无缝衔接不留空窗 —— 否则提示会闪一下再淡出；
       欢迎语 / 署名的淡入也跟着过渡提前开始，更顺。 */
    if (root) { root.classList.add('obFinal'); root.classList.remove('touring'); }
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
      if (holdTimer) clearTimeout(holdTimer);
      /* 先等够最短停留，再按自检结果走；超过上限无条件放行 */
      var holdT0 = performance.now();
      (function waitReady() {
        var el = performance.now() - holdT0;
        if (el >= HOLD_MAX || (el >= HOLD_MIN && readyToEnter())) {
          holdTimer = null;
          document.dispatchEvent(new CustomEvent('study:welcome-done'));
          return;
        }
        holdTimer = setTimeout(waitReady, HOLD_STEP);
      })();
    }
    raf = requestAnimationFrame(step);
  }

  function stop() {
    playing = false; finished = false; phase = -1; welcomeShown = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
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

  var pendingPlay = null;
  function play(opts) {
    var o = opts || {};
    /* 引导可能比 intro.js 的 init 更早被调用（app.js 在解析阶段就 init 了），
       这时画布还没取到，先把请求记下来，init 完成后立刻补上。 */
    if (!cv) { pendingPlay = o; return; }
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
    /* 用户在系统设置里切深浅色：引导页跟着换（主界面不受影响） */
    try {
      var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
      if (mq) {
        if (mq.addEventListener) mq.addEventListener('change', onTheme);
        else if (mq.addListener) mq.addListener(onTheme);
      }
    } catch (e) { /* 没有 media query 就固定浅色 */ }
    /* 首次访问才预热字体，老用户不白下这 300KB */
    setTimeout(function () {
      if (root && root.classList.contains('show') && !finished) warmFonts();
    }, 420);
    if (pendingPlay) { var o = pendingPlay; pendingPlay = null; play(o); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.StudyIntro = {
    play: play, finish: finish, stop: stop, showWelcome: showWelcome,
    artAudit: artAudit
  };
})();
