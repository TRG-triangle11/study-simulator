/**
 * app.js — 自习模拟器（Study Simulator）核心交互逻辑 (v1.3)
 *
 * v1.3 主要变更：
 *   - 计时器改为 Date.now() 绝对时间戳 + 单一心跳，消除后台漂移与跨模式渲染竞争
 *   - 计时状态持久化，刷新/关闭页面可恢复；专注记录经待写队列保证不丢失
 *   - 统一显隐控制 updateVisibility()；倒数日正确显示 天/时/分
 *   - 日期全部采用本地时区（StudyUtil），统计按秒记录并兼容 1.2 数据
 *   - 自定义壁纸压缩为 Blob、错误回退、删除确认；IndexedDB 初始化不再阻塞渲染
 *   - 触摸设备常显入口、Esc 优先处理、可访问性增强
 */
(function () {
  "use strict";

  const U = window.StudyUtil;
  /* 触控界面开关：真触控设备命中 (hover: none)；设计台「平板模式」与本地调试用 ?touch=1 强制。
     与 index.html 头部脚本写上的 html.touch-ui 是同一个开关（设计台会把 CSS 的
     @media (hover: none) 改写成 html.touch-ui 注入，所以这里也要让 JS 分支跟着走触控）。 */
  const FORCE_TOUCH = /[?&]touch=1(?:&|$)/.test((window.location && window.location.search) || '');
  const TOUCH = FORCE_TOUCH || !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
  const HOVER = !FORCE_TOUCH && !!(window.matchMedia && window.matchMedia('(hover: hover)').matches);
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ===== 预设默认背景 ===== */
  /* v1.12.2：壁纸选择按分组展示（每组一条横向滚动栏）。
     组 1「默认」纯黑；组 2「Vibe 氛围」现有都市夜景；组 3「作者摄影作品」待补图。
     此前两张定稿（书桌·黄昏 / 窗前·碧绿田野）已从列表移除。 */
  /* thumb：浮窗卡片与设置入口缩略图用的 360px 小图（约 0.36 MB / 26 张）。
     原图只在选中作为主背景时才下载，避免打开浮窗就拉 6.4 MB 大图。 */
  const DEFAULT_BGS = [
    { id: 'black',             name: '默认·纯黑',      url: 'black',             group: 'default' },
    { id: 'aurora',            name: '默认·彩色',      url: 'aurora',            group: 'default' },
    { id: 'desk_city_night2',  name: '高楼夜景',       url: 'assets/desk_city_night_real.jpg', thumb: 'assets/walls/thumbs/v_desk_city_night2.jpg', group: 'vibe' },
    { id: 'desk_city_night1',  name: '沿江高楼',       url: 'assets/city_moon_night_real.jpg', thumb: 'assets/walls/thumbs/v_desk_city_night1.jpg', group: 'vibe' },
    { id: 'desk_window_dusk',  name: '高楼黄昏',       url: 'assets/desk_city_dusk_real.jpg',  thumb: 'assets/walls/thumbs/v_desk_window_dusk.jpg', group: 'vibe' },
    { id: 'city_sunny',        name: '高楼俯瞰',       url: 'assets/city_sunny_real.jpg',      thumb: 'assets/walls/thumbs/v_city_sunny.jpg',       group: 'vibe' },
    { id: 'city_night',        name: '高楼俯瞰·夜空',  url: 'assets/city_night_real.jpg',      thumb: 'assets/walls/thumbs/v_city_night.jpg',       group: 'vibe' }
  ];
  /* v2.0.2：宫崎骏动漫（卡片不显示名字，入口行显示组名）+ 作者摄影作品（名字即原文件名） */
  const GHIBLI_COUNT = 13;
  for (let gi = 1; gi <= GHIBLI_COUNT; gi++) {
    const k = String(gi).padStart(2, '0');
    DEFAULT_BGS.push({ id: `ghibli_${k}`, name: '', noTag: true, group: 'ghibli',
      url: `assets/walls/ghibli/g${k}.jpg`, thumb: `assets/walls/thumbs/g${k}.jpg` });
  }
  [
    ['01', '暮叶桥海'], ['02', '桥下花海'], ['03', '桥夜摇曳'], ['04', '于草地呼吸'],
    ['05', '花之呼吸'], ['06', '绿园寻踪'], ['07', '行远将至'], ['08', '求是一路']
  ].forEach(([k, nm]) => {
    DEFAULT_BGS.push({ id: `photo_${k}`, name: nm, group: 'photo',
      url: `assets/walls/photo/p${k}.jpg`, thumb: `assets/walls/thumbs/p${k}.jpg` });
  });
  const BG_GROUPS = [
    { id: 'default', name: '默认' },
    { id: 'vibe', name: 'Vibe 氛围' },
    { id: 'photo', name: '作者摄影作品' },
    { id: 'ghibli', name: '宫崎骏动漫' }
  ];

  /* ===== 字体方案（Harmony / Outfit 前两位，Futura / Barlow 三四位；stops 为固定档位 / 状态词表） ===== */
  const FONTS = [
    { id: 'modern',     name: 'Harmony',               css: '"HarmonyOS Sans SC", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif', sample: '12:34:56',
      stops: [{ w: 100, label: '极细' }, { w: 300, label: '细' }, { w: 400, label: '常规' }, { w: 500, label: '中等' }, { w: 700, label: '粗' }, { w: 900, label: '极粗' }] },
    { id: 'outfit',     name: 'Outfit',                css: '"Outfit", "Segoe UI", sans-serif', sample: '12:34:56', variable: true,
      stops: [{ w: 100, label: '极细' }, { w: 200, label: '特细' }, { w: 300, label: '细' }, { w: 400, label: '常规' }, { w: 500, label: '中等' }, { w: 600, label: '半粗' }, { w: 700, label: '粗' }, { w: 800, label: '特粗' }, { w: 900, label: '极粗' }] },
    /* Futura / Barlow 两款几何无衬线。Futura 是 Monotype 商业字体，macOS / iOS 系统自带
       但授权不允许随网站分发字体文件，故只引用系统名、Windows 端回退到 OFL 的 Jost；
       Barlow 为 SIL OFL，可完整自托管 9 档字重。末尾 Avenir Next 同理（回退 Nunito Sans）。 */
    { id: 'futura',     name: 'Futura',                css: '"Futura-Bold", "Futura", "Jost", "Segoe UI", sans-serif', sample: '12:34:56',
      stops: [{ w: 100, label: '极细' }, { w: 200, label: '特细' }, { w: 300, label: '细' }, { w: 400, label: '常规' }, { w: 500, label: '中等' }, { w: 600, label: '半粗' }, { w: 700, label: '粗' }, { w: 800, label: '特粗' }, { w: 900, label: '极粗' }] },
    { id: 'barlow',     name: 'Barlow',                css: '"Barlow", "Segoe UI", sans-serif', sample: '12:34:56',
      stops: [{ w: 100, label: '极细' }, { w: 200, label: '特细' }, { w: 300, label: '细' }, { w: 400, label: '常规' }, { w: 500, label: '中等' }, { w: 600, label: '半粗' }, { w: 700, label: '粗' }, { w: 800, label: '特粗' }, { w: 900, label: '极粗' }] },
    { id: 'dseg7',      name: '数码管',                css: '"DSEG7 Classic", "Consolas", monospace', sample: '12:34:56', segment: true,
      stops: [{ w: 400, label: '常规' }, { w: 700, label: '粗' }] },
    { id: 'spacemono',  name: '几何等宽',              css: '"Space Mono", "Consolas", monospace', sample: '12:34:56', fixed: 700 },
    { id: 'plexmono',   name: '工业等宽',              css: '"IBM Plex Mono", "Consolas", monospace', sample: '12:34:56', fixed: 700 },
    { id: 'avenir',     name: 'Avenir Next',           css: '"AvenirNext-Bold", "Avenir Next", "Nunito Sans", "Segoe UI", sans-serif', sample: '12:34:56',
      stops: [{ w: 100, label: '极细' }, { w: 200, label: '特细' }, { w: 300, label: '细' }, { w: 400, label: '常规' }, { w: 500, label: '中等' }, { w: 600, label: '半粗' }, { w: 700, label: '粗' }, { w: 800, label: '特粗' }, { w: 900, label: '极粗' }] }
  ];

  /* ===== 励志/专注寄语 ===== */
  const MOTTO_LIST = [
    "追光的人，终会万丈光芒。",
    "星光不问赶路人，时光不负有心人。",
    "行远自迩，笃行不怠。",
    "不积跬步，无以至千里。",
    "千里之行，始于足下。",
    "宁静致远，淡泊明志。",
    "博观而约取，厚积而薄发。",
    "读书百遍，其义自见。",
    "业精于勤荒于嬉。",
    "行百里者半九十。",
    "锲而不舍，金石可镂。",
    "精诚所至，金石为开。",
    "工欲善其事，必先利其器。",
    "天行健，君子以自强不息。",
    "地势坤，君子以厚德载物。",
    "苟日新，日日新，又日新。",
    "士不可以不弘毅，任重而道远。",
    "君子藏器于身，待时而动。",
    "路漫漫其修远兮，吾将上下而求索。",
    "知之者不如好之者，好之者不如乐之者。",
    "莫道桑榆晚，为霞尚满天。",
    "悟已往之不谏，知来者之可追。",
    "少壮不努力，老大徒伤悲。",
    "及时当勉励，岁月不待人。",
    "盛年不重来，一日难再晨。",
    "一寸光阴一寸金。",
    "莫等闲，白了少年头，空悲切。",
    "三更灯火五更鸡，正是男儿读书时。",
    "黑发不知勤学早，白首方悔读书迟。",
    "学如逆水行舟，不进则退。",
    "宝剑锋从磨砺出，梅花香自苦寒来。",
    "长风破浪会有时，直挂云帆济沧海。",
    "会当凌绝顶，一览众山小。",
    "天生我材必有用。",
    "山重水复疑无路，柳暗花明又一村。",
    "沉舟侧畔千帆过，病树前头万木春。",
    "千磨万击还坚劲，任尔东西南北风。",
    "文章千古事，得失寸心知。",
    "腹有诗书气自华。",
    "问渠那得清如许，为有源头活水来。",
    "纸上得来终觉浅，绝知此事要躬行。",
    "高山仰止，景行行止。",
    "心之所向，素履以往。",
    "念念不忘，必有回响。",
    "书山有路勤为径，学海无涯苦作舟。",
    "少年何妨梦摘星，敢挽桑弓射玉衡。",
    "追风赶月莫停留，平芜尽处是春山。",
    "乾坤未定，你我皆是黑马。",
    "凡是过往，皆为序章。",
    "愿你历尽千帆，归来仍是少年。",
    "每一个专注的当下，都在构筑未来的你。",
    "保持热爱，奔赴山海。",
    "心有所向，日复一日，必有精进。",
    "沉下心来，把一件事做到极致。",
    "慢慢来，谁不是翻山越岭去相见。",
    "种一棵树最好的时间是十年前，其次是现在。",
    "坚持很难，但放弃会更遗憾。",
    "既然选择了远方，便只顾风雨兼程。",
    "答案在路上，自由在风里。",
    "自律是通往自由的唯一途径。",
    "日拱一卒无懈怠，功不唐捐终成器。",
    "今日事今日毕，莫把光阴空蹉跎。",
    "远方有灯，脚下有路，眼前有光。",
    "专注当下，不负韶华。",
    "每一个不曾起舞的日子，都是对生命的辜负。",
    "耐得住寂寞，才守得住繁华。",
    "与其临渊羡鱼，不如退而结网。",
    "你只管努力，剩下的交给时间。",
    "把今天过好，明天自然不会差。",
    "你走过的每一步，都算数。",
    "别怕走得慢，只怕站着不动。",
    "认真的人，运气不会太差。",
    "所有的自律，都是在给未来铺路。",
    "安静地变强，是给自己最好的礼物。",
    "把喜欢的事做到极致，就是天赋。",
    "心若有所向往，何惧道阻且长。",
    "今天多学一点，明天就多一份底气。",
    "所有伟大，都源于一个勇敢的开始。",
    "与其抱怨黑暗，不如点亮蜡烛。",
    "光会照进来，只要你把窗打开。",
    "我思故我在。—— 笛卡尔",
    "人是一根会思想的芦苇。—— 帕斯卡",
    "知识就是力量。—— 培根",
    "凡不能杀死我的，必使我更强大。—— 尼采",
    "知道自己为什么而活，就能忍受任何一种生活。—— 尼采",
    "想到达高处，就用自己的双腿。—— 尼采",
    "最重要的不是位置，而是方向。—— 霍姆斯",
    "你的时间有限，不要为别人而活。—— 乔布斯",
    "求知若饥，虚心若愚。—— 乔布斯",
    "天才是一分灵感加九十九分汗水。—— 爱迪生",
    "世上只有一种英雄主义，是看清生活后仍热爱它。—— 罗曼·罗兰",
    "冬天来了，春天还会远吗？—— 雪莱",
    "我们都在阴沟里，但仍有人仰望星空。—— 王尔德",
    "生命不止，奋斗不息。—— 卡莱尔",
    "梦想还是要有的，万一实现了呢。",
    "慢一点没关系，方向对就好。",
    "今天比昨天好，就是希望。",
    "热爱可抵岁月漫长。",
    "你若盛开，清风自来。",
    "越努力，越幸运。",
    "没有一朵花，从一开始就是花。",
    "山高自有客行路，水深自有渡船人。",
    "只要路是对的，就不怕路远。",
    "熬过无人问津的时光，才有诗和远方。",
    "欲穷千里目，更上一层楼。",
    "向光而行，一路繁花相送。",
    "读书是最低门槛的高贵。",
    "你所坚持的，终将美好呈现。",
    "静水流深，厚积薄发。",
    "聚沙成塔，集腋成裘。",
    "把普通的每一天过得热气腾腾。",
    "流年不负，岁月可期。",
    "星光会照亮赶路的人。",
    "静下心来，听见自己成长的声音。",
  ];

  /* ===== 持久化 ===== */
  const SKEY = 'studySimSettings', TKEY = 'studySimTodos',
        TIMER_KEY = 'studySimTimers', PENDING_KEY = 'studySimPendingRecords',
        OBKEY = 'studySimOnboardSeen';

  function readJSON(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); }
    catch (e) { console.warn('本地保存失败:', key, e); }
  }
  function loadSettings() {
    const s = readJSON(SKEY, {});
    return (s && typeof s === 'object' && !Array.isArray(s)) ? s : {};
  }
  function loadTodos() {
    const t = readJSON(TKEY, null);
    if (t && typeof t === 'object' && !Array.isArray(t)) {
      return { L: Array.isArray(t.L) ? t.L : [], R: Array.isArray(t.R) ? t.R : [] };
    }
    return { L: [], R: [] };
  }
  function saveSettings() { writeJSON(SKEY, state.settings); }
  function saveTodos() { writeJSON(TKEY, state.todos); }

  function getDefaultTargetDate() {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    d.setHours(0, 0, 0, 0);
    return U.localDateKey(d); // v1.3：本地日期，避免 UTC 少一天
  }

  const initialSettings = Object.assign({
    mode: 'clock', font: 'modern', size: 120, flip: true, segGhost: true, clockGlass: false,
    bg: 'black', dim: 0.62, bgBlur: 0,
    showSec: true, secStyle: 'equal',
    showDate: true, dateSize: 22, dateSpacing: 0.22,
    showYear: true, showMonthDay: true, showWeekday: true,
    todoSize: 14, todoOpacity: 0.6, showMotto: true, showCountdown: false,
    /* v2.3.0：倒计时位置 —— above = 日期上方（方案 A）；below = 时间与名言之间（方案 B）。
       默认 A：目标信息优先级更高，且不占流内高度、不会把时钟顶下去。 */
    countdownPos: 'above',
    /* v2.3.0：触控反馈（点击微光脉冲）—— 总开关 + 光晕大小 */
    tapFx: true, tapSize: 46,
    /* v2.3.0：待办新增弹窗记住上次放的位置，下次预选同一侧 */
    todoDefaultSide: 'L',
    /* 倒计时字号：固定 22，之后由滑块接管（不再按窄屏分档） */
    countdownSize: 22,
    soundEnabled: true, pomoAutoBreak: false, pomoWorkMin: 25, pomoBreakMin: 5, pomoWorkSec: 0, pomoBreakSec: 0,
    targetTitle: '目标', targetDate: getDefaultTargetDate(),
    particleEffect: 'rain', rainSpeed: 2, rainDensity: 2, screenFx: false,
    pomoTimeStyle: 'adaptive', swTimeStyle: 'adaptive', clockWeight: 700,
    /* 参数化裁剪：只记归一化矩形，不改动原图文件，随时可恢复 */
    bgCrops: {}
  }, loadSettings());

  // 兼容迁移历史版本废弃的壁纸 id
  const obsoleteBgMap = {
    nature_valley: 'desk_sunny_real', city_night_anime: 'desk_city_night2',
    classroom_anime: 'desk_sunny_anime', classroom_real: 'desk_sunny_real',
    library_anime: 'desk_rainy_anime', library_real: 'desk_rainy_real',
    desk_anime: 'desk_rainy_anime', desk_real: 'desk_sunny_real',
    window_anime: 'desk_sunny_anime', window_real: 'desk_rainy_real',
    window_sunny_anime: 'desk_sunny_anime', window_sunny_real: 'desk_sunny_real',
    window_rainy_anime: 'desk_rainy_anime', window_rainy_real: 'desk_rainy_real'
  };
  if (obsoleteBgMap[initialSettings.bg]) initialSettings.bg = obsoleteBgMap[initialSettings.bg];

  // v1.3.2 字体方案变更：让旧设置平滑迁移，不出现「选中项为空」
  // v1.4.0 再次精简字体：屏显等宽、简洁等宽已移除，旧设置迁移到相近的等宽方案
  const obsoleteFontMap = {
    orbitron: 'spacemono', cinzel: 'modern', dsd7: 'dseg7',
    sharetech: 'spacemono', robotomono: 'plexmono', dsegmodern: 'dseg7'
  };
  if (obsoleteFontMap[initialSettings.font]) initialSettings.font = obsoleteFontMap[initialSettings.font];

  // v1.3.4：倒数日模式已移除，旧设置回落到时钟；正计时重新作为独立模式
  if (!['clock', 'pomodoro', 'stopwatch'].includes(initialSettings.mode)) initialSettings.mode = 'clock';

  // v1.6.0：特效改为「屏幕效果开关 + 同级选项」，旧的独立「玻璃雨滴」开关迁移为「窗户雨滴」选项
  const FX_LIST = ['rain', 'snow', 'dust', 'fireflies', 'windowRain'];
  if (initialSettings.glassRain) {
    initialSettings.screenFx = true;
    initialSettings.particleEffect = 'windowRain';
  }
  if (FX_LIST.indexOf(initialSettings.particleEffect) < 0) initialSettings.particleEffect = 'rain';

  /* v2.0.1：目标名称只存中间的词，界面固定「距离 xxx 还有 N 天」；
     旧数据里存的是整句「距离 目标 还有」，这里把前后缀剥掉，避免出现「距离 距离 目标 还有 还有N天」 */
  if (typeof initialSettings.targetTitle === 'string') {
    const t = initialSettings.targetTitle.trim()
      .replace(/^距离\s*/, '').replace(/\s*还有$/, '').trim();
    initialSettings.targetTitle = t || '目标';
  }
  delete initialSettings.glassRain;

  /* ===== 计时器持久化状态 ===== */
  function defaultTimers(workSec) {
    return {
      pomodoro: { status: 'work', remaining: workSec, endAt: 0, isRunning: false, rounds: 0, phaseTotal: workSec },
      stopwatch: { baseElapsed: 0, startedAt: 0, isRunning: false, archivedSeconds: 0, autoPaused: false }
    };
  }
  function loadTimers() {
    const t = readJSON(TIMER_KEY, null);
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    // 兼容 v1.3.1~v1.3.3 的 { pomodoro } 结构、v1.3.0 的 { pomodoro, stopwatch } 与更早期扁平结构
    const p = t.pomodoro || t, s = t.stopwatch || {};
    const workSec = (initialSettings.pomoWorkMin || 25) * 60 + (initialSettings.pomoWorkSec || 0);
    return {
      pomodoro: {
        status: p.status === 'break' ? 'break' : 'work',
        remaining: U.clamp(p.remaining, 0, 7200, workSec),
        endAt: Number.isFinite(Number(p.endAt)) ? Number(p.endAt) : 0,
        isRunning: !!p.isRunning,
        rounds: U.clamp(p.rounds, 0, 9999, 0),
        phaseTotal: U.clamp(p.phaseTotal, 1, 7200, workSec)
      },
      stopwatch: {
        baseElapsed: U.clamp(s.baseElapsed, 0, 864000, 0),
        startedAt: Number.isFinite(Number(s.startedAt)) ? Number(s.startedAt) : 0,
        isRunning: !!s.isRunning,
        archivedSeconds: U.clamp(s.archivedSeconds, 0, 864000, 0),
        autoPaused: !!s.autoPaused
      }
    };
  }
  function saveTimers() {
    writeJSON(TIMER_KEY, { pomodoro: state.pomodoro, stopwatch: state.stopwatch });
  }

  /* ===== 专注记录待写队列（保证刷新 / 关闭不丢数据） ===== */
  function queuePendingRecord(type, seconds, timestamp) {
    const list = readJSON(PENDING_KEY, []);
    const arr = Array.isArray(list) ? list : [];
    arr.push({ type: type, durationSeconds: Math.round(seconds), timestamp: timestamp || Date.now() });
    writeJSON(PENDING_KEY, arr.slice(-30));
  }
  async function flushPendingRecords() {
    if (!window.StudyDB) return;
    const list = readJSON(PENDING_KEY, []);
    if (!Array.isArray(list) || !list.length) return;
    for (const r of list) {
      const ok = await window.StudyDB.addFocusRecord(r);
      if (!ok) return; // 数据库不可用：保留队列，下次重试
    }
    try { localStorage.removeItem(PENDING_KEY); } catch (e) {}
  }
  function recordFocus(type, seconds) {
    if (seconds < 60) return;
    queuePendingRecord(type, seconds, Date.now());
    flushPendingRecords();
  }

  const persisted = loadTimers() || defaultTimers((initialSettings.pomoWorkMin || 25) * 60 + (initialSettings.pomoWorkSec || 0));
  const state = {
    settings: initialSettings,
    todos: loadTodos(),
    customBgs: [],
    dbAvailable: true,
    pomodoro: persisted.pomodoro,
    stopwatch: persisted.stopwatch,
    mottoIndex: 0
  };

  /* ===== DOM 元素 ===== */
  const $ = (s) => document.querySelector(s);

  /* v2.2.0：按钮文案 = 圆角图标 + 文字。以前直接写 '▶ 暂停' 这类字符，
     ▶ ⏸ 的笔画是实心三角与直角块，跟圆角界面不搭。 */
  function btnLabel(el, ic, text) {
    if (!el) return;
    el.innerHTML = U.icon(ic) + '<span>' + text + '</span>';
  }
  const elBg = $('#bg'), elVignette = $('#vignette'),
        elClock = $('#clock'), elDate = $('#date'),
        elTH = $('#tH'), elTM = $('#tM'), elTS = $('#tS'),
        elSecWrap = $('#time > .sec-wrap'), elTime = $('#time'),
        zoneL = $('#todoZoneLeft'), zoneR = $('#todoZoneRight'),
        remindL = $('#todoRemindL'), remindR = $('#todoRemindR'),
        settingsEl = $('#settings'), settingsBox = $('#settingsBox'),
        fontDetail = $('#fontDetail'), fdGrid = $('#fdGrid'),
        fontEntry = $('#fontEntry'), feCurName = $('#feCurName'), fePreview = $('#fePreview'),
        fsBtn = $('#fsBtn'), fileInput = $('#fileInput');

  const modeBar = $('#modeBar'),
        timerBadge = $('#timerBadge'), countdownLine = $('#countdownLine'),
        timerControls = $('#timerControls'), timerToggleBtn = $('#timerToggleBtn'),
        timerResetBtn = $('#timerResetBtn'), timerSkipBtn = $('#timerSkipBtn'),
        mottoWrap = $('#mottoWrap'), mottoText = $('#mottoText');

  /* ===== 背景：异步加载，绝不阻塞主渲染 ===== */
  let _appliedBg = null;
  /* 壁纸切换的「世代号」：每次换图自增。慢的加载回调回来时如果世代号已经变了，
     就直接丢弃 —— 这是 iPad 上「切完又自己跳回上一张」的根因。 */
  let _bgGen = 0;
  let _splashTimer = null;
  let lazyObserver = null;
  let bgArrowResize = null;

  /* v1.7.4：App 模式启动页在壁纸就绪后淡出（网页模式 splash 从不显示，调用无副作用） */
  let _splashGone = false;
  function dismissSplash() {
    if (_splashGone) return;
    _splashGone = true;
    const sp = document.getElementById('splash');
    if (!sp) return;
    sp.classList.add('gone');
    setTimeout(() => { try { sp.remove(); } catch (e) { /* 忽略 */ } }, 600);
  }

    /* v1.8.0：壁纸改版——只保留真正在用的壁纸，未做的图不再放进列表占位 */
  /* 程序画的壁纸（纯黑 / 彩色渐变）：不走图片加载，直接写 background-image。
     彩色那款是四角彩色光晕 + 一条深底渐变，纯渐变、没有图案。 */
  const AURORA_BG = [
    'radial-gradient(120% 100% at 12% 6%, #7c5cff 0%, rgba(124, 92, 255, 0) 55%)',
    'radial-gradient(110% 100% at 88% 4%, #33a7ff 0%, rgba(51, 167, 255, 0) 58%)',
    'radial-gradient(120% 110% at 84% 96%, #ff6f9c 0%, rgba(255, 111, 156, 0) 58%)',
    'radial-gradient(110% 110% at 8% 92%, #2fd6b4 0%, rgba(47, 214, 180, 0) 56%)',
    'linear-gradient(160deg, #241a4d 0%, #1d2a55 40%, #2a1f45 100%)'
  ].join(', ');

  function isSolidBg(url) { return url === 'black' || url === 'aurora'; }
  /* 纯色壁纸的底色与背景图（渐变壁纸的图是一串 linear/radial-gradient） */
  function solidBgStyle(url) {
    if (url === 'aurora') return { image: AURORA_BG, color: '#1d2a55' };
    return { image: 'none', color: '#0a0c10' };
  }

  function resolveBg(bgId) {
    const c = state.customBgs || [];
    for (let i = 0; i < c.length; i++) if (c[i].id === bgId) return c[i].url;
    for (let j = 0; j < DEFAULT_BGS.length; j++) {
      if (DEFAULT_BGS[j].id === bgId) return DEFAULT_BGS[j].url;
    }
    return 'black';
  }

  /* 缩略图解析：浮窗卡片 / 设置入口只用 360px 小图，主背景仍走 resolveBg 的原图 */
  function resolveThumb(bgId) {
    const c = state.customBgs || [];
    for (let i = 0; i < c.length; i++) if (c[i].id === bgId) return c[i].thumb || c[i].url;
    for (let j = 0; j < DEFAULT_BGS.length; j++) {
      if (DEFAULT_BGS[j].id === bgId) return DEFAULT_BGS[j].thumb || DEFAULT_BGS[j].url;
    }
    return 'black';
  }

  /* ===== 参数化裁剪 =====
     裁剪框只存成归一化矩形 {x,y,w,h}（相对完整原图），用 background-size / position
     显示。预设壁纸的文件、IndexedDB 里的完整自定义原图都绝不被改动，
     「恢复原图」只要删掉这个矩形就能回到未裁剪状态。 */
  function bgCropOf(bgId) {
    const m = state.settings.bgCrops;
    const r = m && m[bgId];
    if (!r) return null;
    const num = (v) => typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1.001;
    if (!num(r.x) || !num(r.y) || !num(r.w) || !num(r.h) || r.w < 0.05 || r.h < 0.05) return null;
    return r;
  }

  function applyCropStyle(el, url, rect) {
    if (!el) return;
    if (!rect || !url || isSolidBg(url)) {
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      const natW = probe.naturalWidth, natH = probe.naturalHeight;
      if (!natW || !natH) return;
      const CW = el.clientWidth || window.innerWidth;
      const CH = el.clientHeight || window.innerHeight;
      const rw = U.clamp(rect.w, 0.05, 1) * natW;
      const rh = U.clamp(rect.h, 0.05, 1) * natH;
      const s = Math.max(CW / rw, CH / rh);
      const sw = natW * s, sh = natH * s;
      const px = CW / 2 - (rect.x + rect.w / 2) * sw;
      const py = CH / 2 - (rect.y + rect.h / 2) * sh;
      el.style.backgroundSize = sw.toFixed(1) + 'px ' + sh.toFixed(1) + 'px';
      el.style.backgroundPosition = px.toFixed(1) + 'px ' + py.toFixed(1) + 'px';
    };
    probe.src = url;
  }

  function refreshBgCrop() {
    const id = state.settings.bg;
    const rect = bgCropOf(id);
    applyCropStyle(elBg, resolveBg(id), rect);
    const t = $('#bgThumb');
    if (t) applyCropStyle(t, resolveThumb(id), rect);
  }

  /* 背景模糊度：滤镜与等比放大一起写入，放大是为了不让虚边露出底色。
     设置值仍是原来的 0–20px（效果不变），只是界面用 0–100% 表示：
     20px = 100%，滑块百分比 ÷ 5 即得 px。 */
  function applyBgBlur() {
    const b = U.clamp(state.settings.bgBlur, 0, 20, 0);
    elBg.style.filter = b > 0 ? 'blur(' + b + 'px)' : 'none';
    elBg.style.transform = 'scale(' + (1 + b * 0.004) + ')';
  }
  const blurPctToPx = (pct) => U.clamp(parseFloat(pct) || 0, 0, 100, 0) / 5;
  const blurPxToPct = (px) => Math.round(U.clamp(px, 0, 20, 0) * 5);
  /* 暗化吸附档（PPT 移动元素那种靠近即吸）：0/25/50/75/100。
     阈值 ±2%（端点 0/100 放宽到 ±3 方便触达）——只吃「快到档位」的那一下，
     其余区间仍是无级任意值。 */
  const DIM_SNAPS = [0, 25, 50, 75, 100];
  function snapDim(pct) {
    for (const s of DIM_SNAPS) {
      const near = (s === 0 || s === 100) ? 3 : 2;
      if (Math.abs(pct - s) <= near) return s;
    }
    return pct;
  }

  /* ===== 顶部标题胶囊自适应（2026-12-18 晚）=====
     用户：深色壁纸下标题胶囊太亮，要自适应。按壁纸在「标题胶囊背后那一带」的平均亮度，
     写一组 CSS 变量（--pill-hi/mid/lo 高光三段 alpha、--pill-bg 底色、--pill-border 描边、
     --pill-edge 内高光、--pill-shadow 外影、hover 两项）：
       · 深色底（纯黑 / 夜景）→ 深色玻璃，和底栏三件套同一套暗底，融进面板不发亮；
       · 明亮底（浅色 / 彩色壁纸）→ 通透浅玻璃（原来的样子）。
     壁纸、暗化、裁剪变化都会重算（都走 applyBg），采样结果按 url+裁剪缓存。 */
  const _bgLumaCache = new Map();
  function bgTitleLuma(url) {
    if (url === 'black') return Promise.resolve(0);
    /* 彩色渐变壁纸：按顶部中间实际渲染色估算（紫 + 蓝高光叠在深底上） */
    if (url === 'aurora') return Promise.resolve(0.38);
    const crop = bgCropOf(state.settings.bg);
    const key = url + '|' + (crop ? [crop.x, crop.y, crop.w, crop.h].join(',') : '');
    if (_bgLumaCache.has(key)) return Promise.resolve(_bgLumaCache.get(key));
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const N = 24, cv = document.createElement('canvas');
          cv.width = N; cv.height = N;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          /* 和 CSS 的 background-size: cover / position: center 同一套裁切（裁剪框也算进去） */
          const sx = crop ? crop.x * img.naturalWidth : 0;
          const sy = crop ? crop.y * img.naturalHeight : 0;
          const sw = crop ? crop.w * img.naturalWidth : img.naturalWidth;
          const sh = crop ? crop.h * img.naturalHeight : img.naturalHeight;
          const k = Math.max(N / sw, N / sh);
          const dw = sw * k, dh = sh * k;
          ctx.drawImage(img, sx, sy, sw, sh, (N - dw) / 2, (N - dh) / 2, dw, dh);
          const d = ctx.getImageData(0, 0, N, N).data;
          /* 只量屏幕上方中间那一条：x 30%–70%、y 0–25%（面板与标题胶囊就在这一带） */
          let sum = 0, cnt = 0;
          for (let y = 0; y < N; y++) {
            if ((y + 0.5) / N > 0.25) break;
            for (let x = 0; x < N; x++) {
              const wx = (x + 0.5) / N;
              if (wx < 0.30 || wx > 0.70) continue;
              const i = (y * N + x) * 4;
              sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
              cnt++;
            }
          }
          const L = cnt ? sum / cnt : 0;
          _bgLumaCache.set(key, L);
          resolve(L);
        } catch (e) { resolve(0); }
      };
      img.onerror = () => resolve(0);
      img.crossOrigin = 'anonymous';
      img.src = url;
    });
  }
  let _titleToneGen = 0;
  function applyTitleTone() {
    if (!settingsBox) return;
    const gen = ++_titleToneGen;
    const raw = resolveBg(state.settings.bg);
    const solid = isSolidBg(raw);
    const dimV = U.clamp(state.settings.dim, 0, 1, 0.62);
    bgTitleLuma(raw).then((L) => {
      if (gen !== _titleToneGen) return;
      /* 胶囊背后实际看到的亮度：暗化遮罩（约 40% 深色）→ 面板 62% 深色 tint → 顶部高光 */
      const aV = solid ? 0 : dimV * 0.40;
      const lv = L * (1 - aV) + 0.03 * aV;
      const lp = lv * 0.38 + 0.0465;
      const ls = lp * 0.87 + 0.13;
      const t = U.clamp((ls - 0.20) / 0.18, 0, 1); /* 0 = 深色底，1 = 明亮底 */
      const lerp = (a, b) => a + (b - a) * t;
      const rgb = [Math.round(lerp(14, 255)), Math.round(lerp(18, 255)), Math.round(lerp(25, 255))].join(', ');
      settingsBox.style.setProperty('--pill-hi', lerp(0.055, 0.12).toFixed(3));
      settingsBox.style.setProperty('--pill-mid', lerp(0.012, 0.02).toFixed(3));
      settingsBox.style.setProperty('--pill-lo', lerp(0.03, 0.05).toFixed(3));
      settingsBox.style.setProperty('--pill-bg', 'rgba(' + rgb + ', ' + lerp(0.34, 0.02).toFixed(3) + ')');
      settingsBox.style.setProperty('--pill-border', 'rgba(255, 255, 255, ' + lerp(0.13, 0.20).toFixed(3) + ')');
      settingsBox.style.setProperty('--pill-edge', 'rgba(255, 255, 255, ' + lerp(0.11, 0.20).toFixed(3) + ')');
      settingsBox.style.setProperty('--pill-shadow', '0 2px 14px rgba(0, 0, 0, ' + lerp(0.26, 0.16).toFixed(3) + ')');
      settingsBox.style.setProperty('--pill-bg-hover', 'rgba(' + rgb + ', ' + lerp(0.48, 0.10).toFixed(3) + ')');
      settingsBox.style.setProperty('--pill-border-hover', 'rgba(255, 255, 255, ' + lerp(0.20, 0.30).toFixed(3) + ')');
    });
  }

  /* v1.11.7：设置页「选择壁纸」框的底层缩略图（不打开浮窗也能看清用的是哪张）。
     直接按壁纸 id 解析出 url（内置相对路径 / 自定义 blob 都能用），
     不等主背景加载完成，打开设置的那一下就是对的；纯黑壁纸只留深色底。 */
  function renderBgThumb() {
    const t = $('#bgThumb');
    if (!t) return;
    const url = resolveThumb(state.settings.bg);
    if (!url || isSolidBg(url)) {
      if (t.dataset.url !== url) {
        t.dataset.url = url;
        const sg = solidBgStyle(url);
        t.style.backgroundImage = sg.image;
        t.style.backgroundColor = sg.color;
      }
      applyCropStyle(t, url, null);
      return;
    }
    t.style.backgroundColor = '';
    if (t.dataset.url !== url) {
      t.dataset.url = url;
      t.style.backgroundImage = 'url("' + url + '")';
    }
    /* 入口缩略图也跟着裁剪参数走，所见即所得 */
    applyCropStyle(t, url, bgCropOf(state.settings.bg));
  }

  /* 把当前这一层壁纸复制到过渡层，再淡出 —— 新图在下面同时出现，
     看上去是「淡入淡出」而不是「咔」一下换掉。 */
  function bgCrossfade() {
    const prev = $('#bgPrev');
    if (!prev || !elBg.style.backgroundImage || elBg.style.backgroundImage === 'none') return;
    const cs = getComputedStyle(elBg);
    prev.style.backgroundImage = elBg.style.backgroundImage;
    prev.style.backgroundSize = cs.backgroundSize;
    prev.style.backgroundPosition = cs.backgroundPosition;
    prev.style.filter = elBg.style.filter;
    prev.style.transform = elBg.style.transform;
    prev.style.transition = 'none';
    prev.style.opacity = '1';
    void prev.offsetWidth;                     // 强制回流，让过渡重新开始
    prev.style.transition = 'opacity .44s ease';
    prev.style.opacity = '0';
  }

  function commitBg(url, src) {
    if (src === _appliedBg) return;
    bgCrossfade();
    elBg.style.backgroundImage = `url("${src}")`;
    _appliedBg = url;
    dismissSplash();
  }

  /* 预加载成功才算数：onerror 先重试两次，仍失败就**保留当前壁纸**，
     不清空、不回退纯黑（网络抖动时突然变黑比慢一点更难受）。 */
  function loadBgImage(url, gen, attempt) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (gen !== _bgGen) return;
      commitBg(url, url);
      /* 顺手存一份本地副本，下次打开秒显 */
      if (window.StudyDB && window.StudyDB.kvPut && !/^(blob:|data:)/.test(url)) {
        fetch(url).then((r) => (r.ok ? r.blob() : null))
          .then((b) => { if (b) return window.StudyDB.kvPut('bg:' + url, b); })
          .catch(() => {});
      }
    };
    img.onerror = () => {
      if (gen !== _bgGen) return;
      if ((attempt || 0) < 2) {
        setTimeout(() => { if (gen === _bgGen) loadBgImage(url, gen, (attempt || 0) + 1); }, 600);
        return;
      }
      console.warn('壁纸加载失败，保留当前壁纸:', url);
      dismissSplash();
    };
    img.src = url;
  }

  function applyBg() {
    /* 慢网络下别让启动页一直挂着：最多等 2.4 秒就先把界面露出来 */
    if (!_splashGone) {
      clearTimeout(_splashTimer);
      _splashTimer = setTimeout(dismissSplash, 2400);
    }
    const url = resolveBg(state.settings.bg);
    applyBgBlur();
    var dimV = U.clamp(state.settings.dim, 0, 1, 0.62);
    /* 程序画的壁纸（纯黑 / 彩色）本身没有细节要压，压暗只会把彩色压成灰 */
    elVignette.style.opacity = isSolidBg(resolveBg(state.settings.bg)) ? 0 : dimV;
    applyTitleTone();
    syncWindowRainBackdrop();
    renderBgThumb();
    /* 参数化裁剪：即使壁纸没换（url === _appliedBg）也要重算，改完裁剪框立即生效 */
    applyCropStyle(elBg, url, bgCropOf(state.settings.bg));
    if (url === _appliedBg) return;

    const gen = ++_bgGen;

    if (isSolidBg(url)) {
      bgCrossfade();
      const sg = solidBgStyle(url);
      elBg.style.backgroundImage = sg.image;
      elBg.style.backgroundColor = sg.color;
      _appliedBg = url;
      dismissSplash();
      return;
    }
    elBg.style.backgroundColor = '';
    /* 先用 IndexedDB 里的本地副本秒显，不等网络 —— 版本更新后网络慢时不再黑屏干等 */
    if (window.StudyDB && window.StudyDB.kvGet) {
      window.StudyDB.kvGet('bg:' + url).then((blob) => {
        if (!blob || gen !== _bgGen) return;
        commitBg(url, URL.createObjectURL(blob));
      }).catch(() => {});
    }
    loadBgImage(url, gen, 0);
  }

  function updateDbHint() {
    const hint = $('#dbHint');
    if (!hint) return;
    hint.style.display = state.dbAvailable ? 'none' : 'block';
    hint.textContent = state.dbAvailable
      ? ''
      : '⚠️ 当前环境无法使用本地数据库（IndexedDB）。自定义壁纸与专注统计仅在本次会话内有效，建议通过本地静态服务器打开。';
  }

  async function initBackgroundStorage() {
    let stored = [];
    if (window.StudyDB) {
      state.dbAvailable = await window.StudyDB.probe();
      if (state.dbAvailable) {
        const oldBgs = state.settings.customBgs;
        if (Array.isArray(oldBgs) && oldBgs.length) {
          for (const bg of oldBgs) await window.StudyDB.saveBg(bg);
          delete state.settings.customBgs;
          saveSettings();
        }
        stored = await window.StudyDB.getAllBgs();
      }
    }
    state.customBgs = (stored || []).map((b) => {
      const item = Object.assign({}, b);
      if (item.blob && typeof Blob !== 'undefined' && item.blob instanceof Blob) {
        item.url = URL.createObjectURL(item.blob);
        item.objectUrl = item.url;
      }
      return item;
    });
    buildBgGrid();
    applyBg();
    updateDbHint();
  }

  /* 长按任意壁纸卡片 → 用完整原图打开裁剪编辑。
     预设壁纸是项目自带文件、自定义壁纸是 IndexedDB 里的完整 blob，
     两者都只被读取、永不被覆盖，所以随时能「恢复原图」。 */
  function openBgEditor(b) {
    const src = b.custom ? (b.url || b.objectUrl) : b.url;
    if (!src || isSolidBg(src)) return;
    openCropper(src, { mode: 'edit', bgId: b.id, ownUrl: false });
  }

  function buildBgGrid() {
    const grid = $('#bgGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (lazyObserver) { lazyObserver.disconnect(); lazyObserver = null; }
    if ('IntersectionObserver' in window) {
      lazyObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const url = entry.target.dataset.bgUrl;
          if (url) entry.target.style.backgroundImage = `url("${url}")`;
          lazyObserver.unobserve(entry.target);
        });
      }, { root: document.querySelector('#bgGrid') || null });
    }

    const customCards = (state.customBgs || []).map((b) => ({
      /* v2.0.1：自定义壁纸不再单开一组，直接排在「默认」组里（纯黑之后、上传入口之前） */
      id: b.id, name: '自定义', url: b.url, custom: true, objectUrl: b.objectUrl, group: 'default'
    }));
    /* 预设壁纸在前，用户自己上传的排在「默认」组末尾 */
    const all = DEFAULT_BGS.concat(customCards);
    const groups = BG_GROUPS.slice();

    // 入口行显示当前壁纸名称
    const curBg = all.find((b) => b.id === state.settings.bg);
    const curNameEl = $('#bgCurName');
    if (curNameEl) {
      /* 宫崎骏动漫组不显示单张名字（name 为空），入口行退回显示组名 */
      const grp = curBg ? BG_GROUPS.find((g) => g.id === curBg.group) : null;
      curNameEl.textContent = curBg
        ? (curBg.custom ? '自定义壁纸' : (curBg.name || (grp && grp.name) || '默认壁纸'))
        : '默认壁纸';
    }

    const makeCard = (b) => {
      const div = document.createElement('div');
      div.className = 'bgCard' + (b.id === state.settings.bg ? ' active' : '');
      /* 卡片只显示 360px 缩略图，选为壁纸后主背景才去下载原图 */
      const cardUrl = b.thumb || b.url;
      if (isSolidBg(b.url)) {
        const sg = solidBgStyle(b.url);
        div.style.backgroundColor = sg.color;
        div.style.backgroundImage = sg.image;
      } else if (cardUrl) {
        if (lazyObserver) { div.dataset.bgUrl = cardUrl; lazyObserver.observe(div); }
        else div.style.backgroundImage = `url("${cardUrl}")`;
      }

      /* 长按 520ms 进入裁剪编辑；移动超过 10px（横向滚动）或松手即取消，
         不与「点击选中」「删除」冲突 */
      let pressTimer = null, pressPos = null, longFired = false;
      if (!isSolidBg(b.url)) {
        const cancelPress = () => {
          if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
          pressPos = null;
        };
        div.addEventListener('pointerdown', (ev) => {
          if (ev.target.closest && ev.target.closest('.rm')) return;
          if (ev.pointerType === 'mouse' && ev.button !== 0) return;
          longFired = false;
          pressPos = { x: ev.clientX, y: ev.clientY };
          pressTimer = setTimeout(() => {
            pressTimer = null;
            longFired = true;
            openBgEditor(b);
            /* 浮窗可能吞掉随后的 click，兜个底自动复位，免得影响下一次点击 */
            setTimeout(() => { longFired = false; }, 700);
          }, 520);
        });
        div.addEventListener('pointermove', (ev) => {
          if (!pressPos) return;
          if (Math.abs(ev.clientX - pressPos.x) > 10 || Math.abs(ev.clientY - pressPos.y) > 10) cancelPress();
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => div.addEventListener(t, cancelPress));
        div.addEventListener('contextmenu', (ev) => ev.preventDefault());
      }

      if (b.custom) {
        div.innerHTML = '<span class="tag">自定义</span><button class="rm" title="删除此背景" aria-label="删除此自定义壁纸">' + U.icon('close') + '</button>';
        div.onclick = (e) => {
          if (e.target.classList.contains('rm')) return;
          if (longFired) { longFired = false; return; }
          state.settings.bg = b.id; saveSettings(); buildBgGrid(); applyBg();
        };
        div.querySelector('.rm').onclick = async (e) => {
          e.stopPropagation();
          if (!window.confirm('确定删除这张自定义壁纸吗？此操作不可撤销。')) return;
          if (window.StudyDB) await window.StudyDB.deleteBg(b.id);
          if (b.objectUrl) URL.revokeObjectURL(b.objectUrl);
          state.customBgs = state.customBgs.filter((x) => x.id !== b.id);
          if (state.settings.bgCrops) delete state.settings.bgCrops[b.id];
          if (state.settings.bg === b.id) { state.settings.bg = 'black'; _appliedBg = null; }
          saveSettings(); buildBgGrid(); applyBg();
        };
      } else {
        /* noTag：宫崎骏动漫这类不希望卡片上出现名字的分组 */
        if (b.name && !b.noTag) {
          const tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = b.name;
          div.appendChild(tag);
        }
        div.onclick = () => {
          if (longFired) { longFired = false; return; }
          state.settings.bg = b.id; saveSettings(); buildBgGrid(); applyBg();
        };
      }
      return div;
    };

    const arrowUpdaters = [];
    groups.forEach((g) => {
      const sec = document.createElement('section');
      sec.className = 'bgGroup';
      sec.dataset.group = g.id;
      const title = document.createElement('div');
      title.className = 'bgGroupTitle';
      title.textContent = g.name;
      const row = document.createElement('div');
      row.className = 'bgRow';
      const items = all.filter((b) => (b.group || 'default') === g.id);
      items.forEach((b) => row.appendChild(makeCard(b)));
      /* 上传卡片放在「默认」组：一张纯黑旁边就是「自定义壁纸」入口，最容易找到 */
      if (g.id === 'default') {
        const upCard = document.createElement('div');
        upCard.className = 'bgCard upload';
        upCard.id = 'bgUpload';
        upCard.title = '上传自定义壁纸（压缩后保存在本地数据库）';
        upCard.innerHTML = '<span class="upPlus">' + U.icon('plus') + '</span><span class="upLabel">自定义壁纸</span>';
        upCard.onclick = () => { if (fileInput) fileInput.click(); };
        row.appendChild(upCard);
      }
      /* 空组也给一条占位提示，方便后续往里填充图片 */
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'bgEmpty';
        empty.textContent = '图片整理中，敬请期待';
        row.appendChild(empty);
      }

      /* 横向滚动栏两侧的小箭头：点到头自动淡出，避免露出无效按钮 */
      const wrap = document.createElement('div');
      wrap.className = 'bgRowWrap';
      wrap.appendChild(row);
      const mkArrow = (dir) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bgScrollArrow bgScroll' + (dir < 0 ? 'Prev' : 'Next');
        b.setAttribute('aria-label', dir < 0 ? '向左滚动' : '向右滚动');
        b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' +
          (dir < 0 ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5') +
          '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        b.addEventListener('click', () => {
          row.scrollBy({ left: dir * Math.max(row.clientWidth * 0.8, 140), behavior: REDUCED ? 'auto' : 'smooth' });
        });
        return b;
      };
      const prev = mkArrow(-1), next = mkArrow(1);
      const upd = () => {
        /* .bgRow 有 2px 内边距，起始 scrollLeft 可能是 2，留 4px 容差避免误显示左箭头 */
        prev.classList.toggle('is-hidden', row.scrollLeft <= 4);
        next.classList.toggle('is-hidden', row.scrollLeft + row.clientWidth >= row.scrollWidth - 4);
      };
      row.addEventListener('scroll', upd, { passive: true });
      arrowUpdaters.push(upd);
      wrap.appendChild(prev); wrap.appendChild(next);
      sec.appendChild(title); sec.appendChild(wrap);
      grid.appendChild(sec);
    });
    requestAnimationFrame(() => arrowUpdaters.forEach((f) => f()));
    if (bgArrowResize) window.removeEventListener('resize', bgArrowResize);
    bgArrowResize = () => arrowUpdaters.forEach((f) => f());
    window.addEventListener('resize', bgArrowResize);
  }

  /* 上传：校验 → 压缩为 Blob → 存入 IndexedDB */
  const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
  const SUPPORTS_WEBP = (() => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      return c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (e) { return false; }
  })();

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const srcUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const maxSide = 1920;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(srcUrl);
        c.toBlob((blob) => {
          if (!blob) return reject(new Error('图片压缩失败'));
          resolve({ blob: blob, url: URL.createObjectURL(blob) });
        }, SUPPORTS_WEBP ? 'image/webp' : 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(srcUrl); reject(new Error('图片解码失败')); };
      img.src = srcUrl;
    });
  }

  /* ===== 自定义壁纸裁剪：按屏幕比例锁定 16:9 / 4:3 ===== */
  const CROP_RATIOS = { '16:9': 16 / 9, '4:3': 4 / 3 };
  let cropState = null;
  let cropElsCache = null;

  function cropEls() {
    if (!cropElsCache) {
      cropElsCache = {
        modal: $('#cropModal'), box: $('#cropBox'),
        stage: $('#cropStage'), img: $('#cropImg'), frame: $('#cropFrame'),
        zoom: $('#cropZoom'), zoomVal: $('#cropZoomVal'),
        ratioBtns: Array.prototype.slice.call(document.querySelectorAll('.cropRatioBtn')),
        title: $('#cropTitle'), note: $('#cropNote'),
        cancel: $('#cropCancel'), confirm: $('#cropConfirm'), restore: $('#cropRestore')
      };
    }
    return cropElsCache;
  }

  /* 屏幕比例更接近哪个就默认选哪个：iPad 4:3、桌面 16:9 */
  function detectCropRatio() {
    const r = window.innerWidth / Math.max(1, window.innerHeight);
    return Math.abs(r - CROP_RATIOS['16:9']) <= Math.abs(r - CROP_RATIOS['4:3']) ? '16:9' : '4:3';
  }

  function cropLayoutStage(natW, natH) {
    const e = cropEls();
    /* 浮窗必须先显示再量尺寸：display:none 时 clientWidth 恒为 0 */
    const maxW = Math.max(240, Math.min(e.box.clientWidth, 720));
    const maxH = Math.max(160, Math.min(window.innerHeight * 0.42, 380));
    const s = Math.min(maxW / natW, maxH / natH);
    e.stage.style.width = Math.max(80, Math.round(natW * s)) + 'px';
    e.stage.style.height = Math.max(60, Math.round(natH * s)) + 'px';
  }

  function cropClamp(st) {
    st.x = U.clamp(st.x, 0, Math.max(0, st.stageW - st.w), 0);
    st.y = U.clamp(st.y, 0, Math.max(0, st.stageH - st.h), 0);
  }

  function cropFit(ratioKey, zoom, keepCenter) {
    const st = cropState;
    if (!st) return;
    const r = CROP_RATIOS[ratioKey];
    let w = Math.min(st.stageW, st.stageH * r);
    let h = w / r;
    if (h > st.stageH) { h = st.stageH; w = h * r; }
    w *= zoom; h *= zoom;
    const cx = keepCenter ? st.x + st.w / 2 : st.stageW / 2;
    const cy = keepCenter ? st.y + st.h / 2 : st.stageH / 2;
    st.w = w; st.h = h; st.x = cx - w / 2; st.y = cy - h / 2;
    st.ratio = ratioKey;
    cropClamp(st);
  }

  function cropRender() {
    const st = cropState;
    if (!st) return;
    const e = cropEls();
    e.frame.style.left = st.x + 'px';
    e.frame.style.top = st.y + 'px';
    e.frame.style.width = st.w + 'px';
    e.frame.style.height = st.h + 'px';
    e.zoomVal.textContent = Math.round(st.zoom * 100) + '%';
    e.ratioBtns.forEach((b) => b.classList.toggle('active', b.dataset.ratio === st.ratio));
  }

  function closeCropper() {
    const e = cropEls();
    e.modal.classList.remove('show');
    const bgEl = $('#bgDetail');
    if (bgEl) bgEl.classList.remove('secondary');
    /* 只有上传态临时创建的 blob: URL 归我们回收；编辑态的预设路径 /
       自定义壁纸长期持有的 objectUrl 绝不能 revoke */
    if (cropState && cropState.ownUrl && cropState.srcUrl) URL.revokeObjectURL(cropState.srcUrl);
    e.img.removeAttribute('src');
    cropState = null;
    e.confirm.disabled = false;
  }

  /* srcUrl 可以是上传时的临时 blob: URL，也可以是已有壁纸的原图路径 / objectUrl。
     opts: { mode:'upload'|'edit', bgId, existingCrop, ownUrl, file } */
  function openCropper(srcUrl, opts) {
    const e = cropEls();
    if (cropState) closeCropper();
    const o = opts || {};
    const isEdit = o.mode === 'edit';
    if (e.title) e.title.textContent = isEdit ? '编辑壁纸 · 裁剪范围' : '裁剪新壁纸';
    if (e.note) e.note.classList.toggle('show', isEdit);
    if (e.restore) e.restore.style.display = (isEdit && bgCropOf(o.bgId)) ? '' : 'none';
    e.confirm.textContent = isEdit ? '应用裁剪' : '使用这张';
    e.img.onload = () => {
      const natW = e.img.naturalWidth, natH = e.img.naturalHeight;
      if (!natW || !natH) {
        if (o.ownUrl) URL.revokeObjectURL(srcUrl);
        alert('图片解码失败，请换一张重试');
        return;
      }
      /* 先显示浮窗再量尺寸，否则 display:none 下 stage 宽高都是 0 */
      e.modal.classList.add('show');
      const bgEl2 = $('#bgDetail');
      if (bgEl2 && bgEl2.classList.contains('show')) bgEl2.classList.add('secondary');
      cropLayoutStage(natW, natH);
      cropState = {
        srcUrl: srcUrl, ownUrl: !!o.ownUrl, file: o.file || null,
        mode: isEdit ? 'edit' : 'upload', bgId: o.bgId || null,
        natW: natW, natH: natH,
        stageW: e.stage.clientWidth, stageH: e.stage.clientHeight,
        x: 0, y: 0, w: 0, h: 0, zoom: 1, ratio: detectCropRatio()
      };
      const prev = isEdit ? bgCropOf(o.bgId) : null;
      if (prev) {
        /* 已裁剪过的壁纸：框回到上次的位置与大小，可直接继续改或恢复 */
        cropState.x = prev.x * cropState.stageW;
        cropState.y = prev.y * cropState.stageH;
        cropState.w = prev.w * cropState.stageW;
        cropState.h = prev.h * cropState.stageH;
        cropState.zoom = U.clamp(Math.max(prev.w, prev.h), 0.3, 1);
        cropClamp(cropState);
        e.zoom.value = String(Math.round(cropState.zoom * 100));
      } else {
        cropFit(cropState.ratio, 1, false);
        e.zoom.value = '100';
      }
      cropRender();
    };
    e.img.onerror = () => {
      if (o.ownUrl) URL.revokeObjectURL(srcUrl);
      cropState = null;
      alert('图片解码失败，请换一张重试');
    };
    e.img.src = srcUrl;
  }

  /* 只输出归一化矩形，不再把裁剪结果烘焙成新图片 —— 原图文件永远不动，
     预设壁纸因此也能裁（不读像素，file:// 下不会污染 canvas）。 */
  function cropRect() {
    const st = cropState;
    const f = (v) => +U.clamp(v, 0, 1).toFixed(4);
    return {
      x: f(st.x / st.stageW), y: f(st.y / st.stageH),
      w: f(st.w / st.stageW), h: f(st.h / st.stageH)
    };
  }

  (function setupCropper() {
    const e = cropEls();
    if (!e.modal) return;
    e.ratioBtns.forEach((b) => b.addEventListener('click', () => {
      if (!cropState) return;
      cropFit(b.dataset.ratio, cropState.zoom, true);
      cropRender();
    }));
    e.zoom.addEventListener('input', () => {
      if (!cropState) return;
      cropState.zoom = parseInt(e.zoom.value, 10) / 100;
      cropFit(cropState.ratio, cropState.zoom, true);
      cropRender();
    });
    /* Pointer Events：鼠标与触摸共用一套拖动逻辑 */
    let drag = null;
    e.frame.addEventListener('pointerdown', (ev) => {
      if (!cropState) return;
      ev.preventDefault();
      try { e.frame.setPointerCapture(ev.pointerId); } catch (_) { /* 忽略 */ }
      drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, ox: cropState.x, oy: cropState.y };
    });
    e.frame.addEventListener('pointermove', (ev) => {
      if (!drag || drag.id !== ev.pointerId || !cropState) return;
      cropState.x = drag.ox + ev.clientX - drag.sx;
      cropState.y = drag.oy + ev.clientY - drag.sy;
      cropClamp(cropState);
      cropRender();
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => {
      e.frame.addEventListener(t, () => { drag = null; });
    });
    /* 点击框外，把裁剪框中心移到手指 / 鼠标位置 */
    e.stage.addEventListener('pointerdown', (ev) => {
      if (!cropState || ev.target === e.frame || e.frame.contains(ev.target)) return;
      const r = e.stage.getBoundingClientRect();
      cropState.x = ev.clientX - r.left - cropState.w / 2;
      cropState.y = ev.clientY - r.top - cropState.h / 2;
      cropClamp(cropState);
      cropRender();
    });
    e.cancel.addEventListener('click', closeCropper);
    e.modal.addEventListener('click', (ev) => { if (ev.target === e.modal) closeCropper(); });
    /* 恢复原图：删掉裁剪参数即可，原图文件从未被改动 */
    if (e.restore) e.restore.addEventListener('click', () => {
      if (!cropState) return;
      const id = cropState.bgId;
      if (id && state.settings.bgCrops) delete state.settings.bgCrops[id];
      if (id) state.settings.bg = id;
      saveSettings(); applyBg(); buildBgGrid();
      closeCropper();
    });
    e.confirm.addEventListener('click', () => {
      if (!cropState) return;
      const st = cropState;
      const rect = cropRect();
      if (!state.settings.bgCrops || typeof state.settings.bgCrops !== 'object') state.settings.bgCrops = {};
      e.confirm.disabled = true;

      if (st.mode === 'edit') {
        /* 编辑已有壁纸：只写裁剪参数，原图不动；顺手选中它好立刻看到效果 */
        state.settings.bgCrops[st.bgId] = rect;
        state.settings.bg = st.bgId;
        saveSettings(); applyBg(); buildBgGrid();
        closeCropper();
        e.confirm.disabled = false;
        return;
      }

      /* 上传：存的是完整原图（压缩但绝不裁剪），裁剪同样只作为参数保存 */
      compressImage(st.file).then((full) => {
        const id = 'custom_' + Date.now();
        const item = { id: id, name: '自定义', blob: full.blob, created_at: Date.now() };
        const saving = window.StudyDB ? window.StudyDB.saveBg(item) : Promise.resolve(null);
        return Promise.resolve(saving).then((ok) => {
          if (!ok) state.dbAvailable = false;
          state.customBgs.push(Object.assign({}, item, { url: full.url, objectUrl: full.url }));
          state.settings.bgCrops[id] = rect;
          state.settings.bg = id;
          saveSettings(); buildBgGrid(); applyBg(); updateDbHint();
          closeCropper();
        });
      }).catch((err) => {
        console.warn('自定义壁纸处理失败:', err);
        alert('图片处理失败，请换一张重试');
      }).then(() => { e.confirm.disabled = false; });
    });
  })();

  if (fileInput) {
    fileInput.addEventListener('change', function (ev) {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      if (!/^image\//.test(f.type)) { alert('请选择有效的图片文件'); return; }
      if (f.size > MAX_UPLOAD_BYTES) { alert('图片过大（上限 20 MB），请压缩后再上传'); return; }

      /* 先进入裁剪界面；确认后保存的是完整原图，裁剪只记参数 */
      openCropper(URL.createObjectURL(f), { mode: 'upload', file: f, ownUrl: true });
    });
  }

  /* ===== 字体 ===== */
  function isSegmentFont() {
    const fn = FONTS.find((x) => x.id === state.settings.font);
    return !!(fn && fn.segment);
  }
  function syncGhostSeconds() {
    const ghost = $('#timeGhost');
    if (!ghost) return;
    const ghostSec = ghost.querySelector('.sec-wrap');
    if (ghostSec) ghostSec.style.display = elSecWrap.style.display;
  }

  /* ===== v1.11.6：数码管「暗段阴影」开关 =====
   * 开：88:88 的未点亮暗段铺底（原有效果，字符位置最稳）；
   * 关：只留亮段，得到纯净数码管字形。此时 DSEG7 的等宽字符格会让只占右半的
   *     「1」前后空出一大截，所以把每位拆成 span，单独左移「1」把空隙吃掉。 */
  function segPlainOn() {
    return isSegmentFont() && state.settings.segGhost === false;
  }
  function setDigits(el, text, force) {
    if (!el) return;
    const str = String(text);
    const plain = segPlainOn() || (force === true && isSegmentFont());
    if (!plain) {
      /* 从拆分状态恢复成纯文本（换字体 / 重新打开暗段时） */
      if (el.dataset.dg) {
        delete el.dataset.dg; delete el.dataset.dgv;
        el.textContent = str;
        return;
      }
      if (el.textContent !== str) el.textContent = str;
      return;
    }
    if (el.dataset.dg === 'chr' && el.dataset.dgv === str) return;
    el.textContent = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str.charAt(i);
      const s = document.createElement('span');
      s.className = ch === '1' ? 'dg dg1' : 'dg';
      s.textContent = ch;
      el.appendChild(s);
    }
    el.dataset.dg = 'chr';
    el.dataset.dgv = str;
  }
  function applySegGhost() {
    if (elTime && elTime.classList && typeof elTime.classList.toggle === 'function') {
      elTime.classList.toggle('seg-plain', segPlainOn());
    }
    const sw = $('#swSegGhost');
    if (sw) sw.checked = state.settings.segGhost !== false;
    /* 拆分 / 还原后要立刻重画一次，否则得等下一秒才更新 */
    if (elTH) {
      const m = state.settings.mode;
      if (m === 'clock') renderClockTime();
      else if (m === 'pomodoro') renderPomodoroTime();
      else if (m === 'stopwatch') renderStopwatchTime();
    }
  }
  /* ===== v1.9.2：时间字体粗细 =====
   * - Outfit 是真可变字体：滑块连续无级（100–900 任意值都是真实字形），
   *   界面只显示就近的状态词（极细 / 细 / …），不显示数字；
   * - HarmonyOS / DSEG7 只有固定档位：滑块按档位跳，同样只显示状态词；
   * - Space Mono / IBM Plex Mono 只有单档，整组隐藏（调了没有效果）；
   * - 写进 CSS 变量的永远是该字体真实能渲染的字重，绝不伪造加粗。 */
  function currentFont() {
    return FONTS.find((x) => x.id === state.settings.font) || FONTS[0];
  }
  function weightStops(fn) {
    return fn && fn.stops && fn.stops.length ? fn.stops : null;
  }
  function clockWeightValue() {
    return U.clamp(parseInt(state.settings.clockWeight, 10) || 700, 100, 900, 700);
  }
  function weightIndex(fn, w) {
    const stops = weightStops(fn);
    if (!stops) return 0;
    let idx = 0, best = Infinity;
    stops.forEach((s, i) => {
      const d = Math.abs(s.w - w);
      if (d < best) { best = d; idx = i; }
    });
    return idx;
  }
  function weightLabel(fn, w) {
    const stops = weightStops(fn);
    return stops ? stops[weightIndex(fn, w)].label : '';
  }
  function clockWeightEffective(fn) {
    if (fn && fn.variable) return clockWeightValue();   // 可变字体：真连续无级
    const stops = weightStops(fn);
    return stops ? stops[weightIndex(fn, clockWeightValue())].w : ((fn && fn.fixed) || 700);
  }
  function syncClockWeightUI() {
    const fn = currentFont();
    const stops = weightStops(fn);
    const block = $('#clockWeightGroup'), range = $('#clockWeightRange'), val = $('#clockWeightVal');
    const usable = !!(stops && stops.length >= 2);
    /* v1.11.1：不支持多档粗细的字体不再整块隐藏，而是把滑块置灰并禁用，
       与左半的字号滑块保持同一行的对齐关系。 */
    if (block) block.classList.toggle('is-disabled', !usable);
    if (range) range.disabled = !usable;
    if (!usable) {
      if (val) val.textContent = '固定';
      paintRange(range);
      return;
    }
    const w = clockWeightValue();
    let label;
    if (fn.variable) {
      /* 真无级：滑块连续，任何数值都写进可变字体的 wght 轴；文字用最近的状态词 */
      if (range) {
        range.min = 100; range.max = 900; range.step = 1; range.value = w;
      }
      label = weightLabel(fn, w);
    } else {
      const idx = weightIndex(fn, w);
      if (range) {
        range.min = 0; range.max = stops.length - 1; range.step = 1;
        range.value = idx;
      }
      label = stops[idx].label;
    }
    if (val) val.textContent = label;
    paintRange(range);
  }
  function applyFont() {
    const fn = currentFont();
    elTime.style.fontFamily = fn.css;
    /* 统一挂在根元素：#time、翻页暗段、秒数预览一并继承，天然同步不错位 */
    const w = clockWeightEffective(fn);
    const rootEl = document.documentElement;
    /* v1.9.3：仅真可变字体（Outfit）启用 font-variation-settings。
       静态字体带上该属性会被 iPad Safari 判定为不匹配，整体回退系统字体。 */
    if (rootEl.classList && typeof rootEl.classList.toggle === 'function') {
      rootEl.classList.toggle('font-variable', !!fn.variable);
      /* v1.11.6：数码管专属的「暗段阴影」一行只在选中数码管时出现 */
      rootEl.classList.toggle('seg-font', !!fn.segment);
    }
    if (rootEl.style && typeof rootEl.style.setProperty === 'function') {
      rootEl.style.setProperty('--clock-weight', String(w));
    } else {
      rootEl.setAttribute('style', '--clock-weight: ' + w); // 极简 DOM 兜底
    }
    if (feCurName) feCurName.textContent = fn.name;
    renderFePreview(fn);
    syncClockWeightUI();
    applySegGhost();   // 换字体后要还原 / 重建逐位数字
    applySecStyle();
    applyClockSize(); // 字重改变会改变数字宽度，重新按可用宽度回缩
  }
  /* 字体入口里的实时预览（9:41，与字体选择浮窗的卡片同款）：
     字体变长后中间那块空白用当前字体的预览填上，点开前就能看出字体长相。
     数码管字体的「1」同样按字形留白左移补偿，和字体卡片保持一致。 */
  function renderFePreview(fn) {
    if (!fePreview) return;
    if (fePreview.style) fePreview.style.fontFamily = fn.css;
    const seg = !!fn.segment;
    if (fePreview.classList) fePreview.classList.toggle('segment', seg);
    if (seg) {
      fePreview.innerHTML = '';
      String('9:41').split('').forEach((ch) => {
        const s = document.createElement('span');
        s.className = ch === '1' ? 'dg dg1' : 'dg';
        s.textContent = ch;
        fePreview.appendChild(s);
      });
    } else {
      fePreview.textContent = '9:41';
    }
  }
  function buildFonts() {
    const fn = currentFont();
    if (feCurName) feCurName.textContent = fn.name;
    renderFePreview(fn);
  }
  function buildFdGrid() {
    if (!fdGrid) return;
    fdGrid.innerHTML = '';
    FONTS.forEach((fn) => {
      const c = document.createElement('div');
      c.className = 'fdCard' + (fn.id === state.settings.font ? ' active' : '');
      const pre = document.createElement('div');
      pre.className = 'fdPre' + (fn.segment ? ' segment' : '');
      /* v1.11.1：预览改为手机状态栏时间 9:41，卡片按壁纸选择界面做成小矩形块 */
      if (fn.segment) {
        /* v1.11.6：数码管的「1」只占字符格右半，整串排会有个大缺口，
           逐位拆开并对 1 左移补偿，卡面才和其他字体一样紧凑。 */
        String('9:41').split('').forEach((ch) => {
          const s = document.createElement('span');
          s.className = ch === '1' ? 'dg dg1' : 'dg';
          s.textContent = ch;
          pre.appendChild(s);
        });
      } else {
        pre.textContent = '9:41';
      }
      pre.style.fontFamily = fn.css;
      const name = document.createElement('div');
      name.className = 'fdName';
      /* v1.11.5：字体名已去掉括号英文（Outfit 除外），卡片直接显示 */
      name.textContent = fn.name;
      c.appendChild(pre); c.appendChild(name);
      c.onclick = () => {
        state.settings.font = fn.id; saveSettings(); applyFont();
        buildFdGrid(); buildFonts(); closeFontDetail();
      };
      fdGrid.appendChild(c);
    });
  }
  /* 打开二级浮窗时把一级设置退到后面（缩小 + 变淡 + 模糊），
     关闭时还原 —— 层级关系一眼能看出来，也不会有两层同样清晰的面板互压。 */
  function setSecondary(on) {
    if (settingsEl) settingsEl.classList.toggle('secondary', !!on);
  }
  function openFontDetail() {
    buildFdGrid();
    if (fontDetail) fontDetail.classList.add('show');
    setSecondary(true);
  }
  function closeFontDetail() {
    if (fontDetail) fontDetail.classList.remove('show');
    const bgEl = $('#bgDetail');
    if (!bgEl || !bgEl.classList.contains('show')) setSecondary(false);
  }
  function openBgDetail() {
    buildBgGrid();
    const el = $('#bgDetail');
    if (el) el.classList.add('show');
    setSecondary(true);
  }
  function closeBgDetail() {
    const el = $('#bgDetail');
    if (el) el.classList.remove('show');
    closeCropper();
    setSecondary(false);
  }
  /* v1.11.2：番茄钟与正计时始终显示翻页时钟框（用户要求这两个模式不关闭）；
     时钟模式仍按设置里的开关。 */
  function applyFlip() {
    const m = state.settings.mode;
    const on = !!state.settings.flip || m === 'pomodoro' || m === 'stopwatch';
    elTime.classList.toggle('flip', on);
    /* v2.4.2：玻璃只有「框」在的时候才有意义，翻页框一变就得跟着重算 */
    applyClockGlass();
    renderClockPreview();
  }

  /* v2.4.2：时钟的玻璃效果（设置 → 字体 → 时钟框，默认关，保持原来那层实心暗底）。
     玻璃只作用在「翻页时钟框」的三个数字框（#time.flip .tCell）上，
     这里只管挂 class —— 位置、内边距、翻页分隔线全部交给 CSS，切换时数字不跳。
     开关跟着用户的「翻页时钟框」走：时钟框关掉时这一行变灰、玻璃一律不生效
     （番茄钟 / 正计时的翻页框是强制开的，不能因此又亮出玻璃来）。 */
  function applyClockGlass() {
    const box = $('#swClockGlass');
    const locked = !state.settings.flip;
    if (box) {
      box.disabled = locked;
      const row = box.closest('.toggleRow');
      if (row) row.classList.toggle('is-locked', locked);
    }
    const on = !!state.settings.clockGlass && !locked;
    const clock = $('#clock');
    if (clock) clock.classList.toggle('glass', on);
    /* 设置里的常驻预览也要跟着变，否则打开开关却看不见任何区别 */
    const prev = $('#clockPreview');
    if (prev) prev.classList.toggle('glass', on);
  }

  /* ===== 字号（监听器只绑定一次） ===== */
  let sizeBound = false;

  /* 窄屏自适应：先按基准字号渲染，实测超宽再等比回缩，
     避免手机上「大时钟 / 日期」超出屏幕被裁掉。 */
  function fitToWidth(el, basePx, minPx) {
    if (!el) return;
    el.style.fontSize = basePx + 'px';
    const avail = Math.max(80, window.innerWidth - 40);
    const w = el.scrollWidth || 0;
    if (w > avail) {
      el.style.fontSize = Math.max(minPx, Math.floor(basePx * avail / w)) + 'px';
    }
    /* v1.11.3：把实际字号暴露成 --fs，时钟框里的三角箭头按它折算尺寸
       （秒数列字号有 0.42em / 1em 两种，用 em 会三列大小不一） */
    const px = parseFloat(el.style.fontSize) || basePx;
    if (el.style && typeof el.style.setProperty === 'function') {
      el.style.setProperty('--fs', px + 'px');
    }
  }

  /* v1.11.1：常驻时钟预览——实时反映当前字体、字号、粗细、秒数样式与翻页框。
     从此调整字号/粗细不必再把设置面板变透明，在这一块就能直接看到效果。
     v1.11.1：预览块改为铺满整张卡片（无标题无说明），字号按用户设定等比换算，
     再按卡片实际宽度兜底收缩，保证 200px 也不会溢出。 */
  function renderClockPreview() {
    const box = $('#clockPreview');
    if (!box) return;
    const now = new Date();
    const h = $('#cpH'), m = $('#cpM'), s = $('#cpS');
    /* v1.11.6：预览块没有暗段铺底，数码管下「1」的空格最扎眼，这里始终逐位补偿 */
    setDigits(h, pad(now.getHours()), true);
    setDigits(m, pad(now.getMinutes()), true);
    setDigits(s, pad(now.getSeconds()), true);
    const showSec = state.settings.showSec !== false;
    box.classList.toggle('no-sec', !showSec);
    box.classList.toggle('eq', state.settings.secStyle === 'equal');
    box.classList.toggle('flip', !!state.settings.flip);
    const fn = currentFont();
    if (fn) box.style.fontFamily = fn.css;
    /* 预览块宽度足够，预览字号与主时钟按 55% 比例换算，跟主时钟一样可到 200（最大 110px）。
       预览框本身是固定高度（CSS 写死 184px，能装下 110px 翻页框），不再跟着字号变高变矮，
       只有里面的时钟缩放。 */
    const px = U.clamp(state.settings.size, 48, 200, 120);
    box.classList.toggle('tier-sm', px <= 96);
    box.classList.toggle('tier-lg', px > 160);
    let fs = Math.round(U.clamp(px * 0.55, 22, 110));
    box.style.fontSize = fs + 'px';
    /* 卡片宽度不够时按实测文字宽度等比收回（面板隐藏时 clientWidth 为 0，跳过） */
    const cw = box.clientWidth;
    if (cw > 0) {
      const avail = Math.max(120, cw - 36);
      /* 逐个子元素求实际占宽，避免依赖包裹层（flex 会把 inline 元素块级化） */
      let w = 0;
      for (let i = 0; i < box.children.length; i++) {
        w += box.children[i].getBoundingClientRect().width;
      }
      w += box.children.length * 6;  /* gap 约 .06em，按当前字号折算 */
      if (w > avail && w > 0) {
        fs = Math.max(14, Math.floor(fs * avail / w));
        box.style.fontSize = fs + 'px';
      }
    }
  }

  function applyClockSize() {
    fitToWidth(elTime, U.clamp(state.settings.size, 48, 200, 120), 30);
    renderClockPreview();
  }

  /* 竖屏窄屏下统一重排一次字号（旋转屏幕、拖动窗口也会触发） */
  let relayoutTimer = null;
  function relayoutForViewport() {
    applyClockSize();
    applyDate();
    renderCountdownLine();
  }
  /* v1.11.1：iOS 风格滑块——轨道 4px，已滑过部分填充主题色，白色圆点。
     填充比例写进 --fill；不支持 setProperty 的极简环境退回内联渐变。 */
  function paintRange(el) {
    if (!el) return;
    const min = parseFloat(el.min), max = parseFloat(el.max), v = parseFloat(el.value);
    const pct = (isFinite(min) && isFinite(max) && max > min)
      ? Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100)) : 0;
    if (el.style && typeof el.style.setProperty === 'function') {
      el.style.setProperty('--fill', pct + '%');
    } else if (el.style) {
      el.style.background = 'linear-gradient(to right, var(--color-accent) ' + pct +
        '%, rgba(255,255,255,.16) ' + pct + '%)';
    }
    if ((el.id === 'dimRange' || el.id === 'blurRange') && el.parentElement && typeof document.createElement === 'function') {
      let badge = el.parentElement.querySelector ? el.parentElement.querySelector('.vThumbVal') : null;
      if (!badge && el.parentElement.appendChild) {
        badge = document.createElement('span');
        badge.className = 'vThumbVal';
        badge.setAttribute('aria-hidden', 'true');
        el.parentElement.appendChild(badge);
      }
      if (badge) {
        badge.textContent = Math.round(pct) + '%';
        badge.style.top = (102 - 82 * (pct / 100)).toFixed(2) + 'px';
      }
    }
  }
  function paintAllRanges() {
    document.querySelectorAll('input[type=range]').forEach(paintRange);
  }

  function syncSize() {
    const px = U.clamp(state.settings.size, 48, 200, 120);
    const range = $('#sizeRange');
    if (range) range.value = px;
    if ($('#sizeVal')) $('#sizeVal').textContent = px;
    applyClockSize();
    paintRange(range);
  }
  function bindSizeControl() {
    const range = $('#sizeRange');
    if (!range || sizeBound) return;
    sizeBound = true;
    range.addEventListener('input', () => {
      elTime.style.fontSize = range.value + 'px';
      if (elTime.style.setProperty) elTime.style.setProperty('--fs', range.value + 'px');
      if ($('#sizeVal')) $('#sizeVal').textContent = range.value;
      paintRange(range);
      /* 拖动过程中只更新内存值（不落盘），预览块立即跟着缩放 */
      state.settings.size = parseInt(range.value, 10);
      renderClockPreview();
    });
    range.addEventListener('change', () => {
      state.settings.size = parseInt(range.value, 10);
      saveSettings(); applyClockSize();
    });

    /* v1.9.2：可变字体连续无级；固定档位字体按档位索引跳 */
    const wr = $('#clockWeightRange');
    if (wr) wr.addEventListener('input', () => {
      const fn = currentFont();
      if (fn.variable) {
        state.settings.clockWeight = U.clamp(parseInt(wr.value, 10) || 700, 100, 900, 700);
      } else {
        const stops = weightStops(fn);
        if (!stops) return;
        const i = U.clamp(parseInt(wr.value, 10) || 0, 0, stops.length - 1, 0);
        state.settings.clockWeight = stops[i].w;
      }
      saveSettings();
      applyFont();
    });
  }

  /* ===== 辅助 ===== */
  const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const pad = (n) => (n < 10 ? '0' : '') + n;

  /* ===== 统一显隐 / 模式 ===== */
  function updateVisibility() {
    const m = state.settings.mode;
    elClock.dataset.mode = m;
    elTime.dataset.mode = m;
    // v1.7.8：日期只在时钟模式显示（用户要求正计时/番茄钟隐藏日期）；
    // 倒计时行仍由各自开关控制
    elDate.style.display = (state.settings.showDate && m === 'clock') ? '' : 'none';
    countdownLine.style.display = state.settings.showCountdown !== false ? '' : 'none';
    // 正计时以秒为主要信息，忽略「显示秒数」开关；番茄钟未开始时要显示秒列（三角箭头在秒列上），
    // 其余情况尊重开关
    const idlePomo = isPomoIdle();
    elSecWrap.style.display = (state.settings.showSec || m === 'stopwatch' || idlePomo) ? '' : 'none';
    timerBadge.style.display = (m === 'pomodoro' || m === 'stopwatch') ? 'inline-flex' : 'none';
    timerControls.style.display = (m === 'pomodoro' || m === 'stopwatch') ? 'flex' : 'none';
    timerSkipBtn.style.display = m === 'pomodoro' ? 'inline-flex' : 'none';
    renderCountdownLine();
    // 秒区显隐与「缩小 / 等大」必须一起应用：只同步暗段而不更新 class，
    // 会让切换按钮看起来无效（要等下次打开设置刷新时才生效）
    applySecStyle();
    applyFlip();   // v1.11.2：计时模式切换后同步翻页框（番茄钟 / 正计时恒开）
    if (m === 'pomodoro') updatePomoBadge();
    else if (m === 'stopwatch') { timerBadge.className = ''; timerBadge.textContent = '正向专注计时'; }
    updateTimerControls();
    applyClockSize();
    /* 倒计时在方案 B 里是绝对定位挂在时钟下方的，名句要给它让位 ——
       每次文字 / 字号 / 显隐变了都重新量一遍高度，写进 --cd-gap */
    syncCdGap();
  }

  function setMode(mode, silent) {
    if (!['clock', 'pomodoro', 'stopwatch'].includes(mode)) mode = 'clock';
    state.settings.mode = mode;
    saveSettings();
    document.querySelectorAll('.modeBtn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    // v1.7.8：设置面板里的显示模式按钮同步高亮
    document.querySelectorAll('#modeSwitchGroup .sideOpt').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    updateVisibility();
    renderCurrentMode();
    if (!silent) showModeBarTemporarily(1800);
  }

  function renderCurrentMode() {
    // 时钟模式显示实时时间，番茄钟显示剩余时间，正计时显示累计时长；三种情况大时钟都在
    const m = state.settings.mode;
    if (m === 'pomodoro') renderPomodoroTime();
    else if (m === 'stopwatch') renderStopwatchTime();
    else renderClockTime();
  }

  // 日期文字独立于时钟渲染：番茄钟模式下也要能跨零点 / 跨天更新
  function renderDateText() {
    if (!state.settings.showDate) return;
    const now = new Date();
    const parts = [];
    if (state.settings.showYear) parts.push(now.getFullYear() + ' 年');
    if (state.settings.showMonthDay) parts.push((now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日');
    if (state.settings.showWeekday) parts.push('\u3000' + WEEK[now.getDay()]);
    const text = parts.join(' ');
    if (elDate.textContent !== text) elDate.textContent = text;
  }

  function renderClockTime() {
    const now = new Date();
    /* v1.7.10：时钟永远显示小时段——番茄钟/正计时的「两段」标记会残留在容器上，
       不清除的话切回时钟只剩分钟和秒（如 1:09 只显示 09） */
    elTime.classList.remove('no-hour');
    setDigits(elTH, pad(now.getHours()));
    setDigits(elTM, pad(now.getMinutes()));
    setDigits(elTS, pad(now.getSeconds()));
    renderDateText();
  }

  /* ===== 番茄钟（绝对时间戳） ===== */
  function updatePomoBadge() {
    if (!timerBadge) return;
    const isWork = state.pomodoro.status === 'work';
    timerBadge.className = isWork ? '' : 'break';
    timerBadge.textContent = isWork
      ? `专注中 · 第 ${state.pomodoro.rounds + 1} 轮`
      : '小憩休息中 · 舒展一下';
  }
  function renderPomodoroTime() {
    const rem = U.pomodoroRemaining(state.pomodoro, Date.now());
    applyDurationParts(rem, 'pomoTimeStyle');
  }
  function togglePomodoro() {
    if (state.pomodoro.isRunning) pausePomodoro(); else startPomodoro();
    updateTimerControls();
  }
  function startPomodoro(silent) {
    const p = state.pomodoro;
    if (p.isRunning) return;
    p.isRunning = true;
    p.endAt = Date.now() + p.remaining * 1000;
    saveTimers();
    if (!silent && window.StudySound && state.settings.soundEnabled) window.StudySound.playSoftTick();
    updateTimerControls();
  }
  function pausePomodoro() {
    const p = state.pomodoro;
    if (p.isRunning) p.remaining = U.pomodoroRemaining(p, Date.now());
    p.isRunning = false; p.endAt = 0;
    saveTimers(); updateTimerControls();
  }
  /* v1.11.2：当前阶段总时长（秒）——分 × 60 + 秒，快速条可精确到秒 */
  function pomoDurationSec(isWork) {
    const min = (isWork ? state.settings.pomoWorkMin : state.settings.pomoBreakMin) || (isWork ? 25 : 5);
    const sec = (isWork ? state.settings.pomoWorkSec : state.settings.pomoBreakSec) || 0;
    return min * 60 + sec;
  }
  /* 专注时长存总分钟（pomoWorkMin），界面拆成「时 + 分」两个步进器显示 */
  function paintPomoInputs() {
    const w = state.settings.pomoWorkMin || 25;
    const hEl = $('#pomoWorkHourInput'), mEl = $('#pomoWorkInput');
    if (hEl) hEl.value = Math.floor(w / 60);
    if (mEl) mEl.value = w % 60;
    if ($('#pomoBreakInput')) $('#pomoBreakInput').value = state.settings.pomoBreakMin || 5;
  }
  function resetPomodoro() {
    const p = state.pomodoro;
    p.isRunning = false; p.endAt = 0; p.status = 'work';
    p.remaining = pomoDurationSec(true);
    p.phaseTotal = p.remaining;
    saveTimers(); updatePomoBadge(); renderCurrentMode(); updateTimerControls();
  }
  function switchPomodoroStage(isSkip) {
    const p = state.pomodoro;
    if (p.status === 'work') {
      if (!isSkip) {
        recordFocus('pomodoro', p.phaseTotal); // 按本阶段实际总秒数归档
        p.rounds++;
      }
      p.status = 'break';
      p.remaining = pomoDurationSec(false);
    } else {
      p.status = 'work';
      p.remaining = pomoDurationSec(true);
    }
    p.phaseTotal = p.remaining;
    p.isRunning = false; p.endAt = 0;
    saveTimers(); updatePomoBadge(); renderCurrentMode(); updateTimerControls();
  }
  function handlePomodoroStageEnd(isSkip) {
    const wasWork = state.pomodoro.status === 'work';
    pausePomodoro();
    if (!isSkip) {
      if (window.StudySound && state.settings.soundEnabled) {
        if (wasWork) window.StudySound.playFocusChime();
        else if (window.StudySound.playBreakChime) window.StudySound.playBreakChime();
        else window.StudySound.playFocusChime();
      }
      if (window.TapPulse && state.settings.tapFx !== false && timerBadge) {
        window.TapPulse.fireAt(timerBadge, { size: 72 });
      }
    }
    switchPomodoroStage(!!isSkip);
    if (!isSkip && wasWork && state.settings.pomoAutoBreak) {
      startPomodoro(true);
    }
  }
  function skipPomodoroStage() {
    pausePomodoro();
    switchPomodoroStage(true); // 跳过不归档、不计轮数
  }

  /* ===== 正计时（绝对时间戳，不逐秒累加） ===== */
  function currentStopwatchSeconds() { return U.stopwatchElapsed(state.stopwatch, Date.now()); }
  function renderStopwatchTime() {
    applyDurationParts(currentStopwatchSeconds(), 'swTimeStyle');
  }

  /* ===== v1.7.8：时长两段/三段自适应渲染 =====
   * adaptive（默认）：< 1 小时显示 MM:SS；达到 1 小时自动变 H:MM:SS
   * totalMinutes：始终 MM:SS，MM 为总分钟（可超过 59，如 75:00 表示 75 分钟）
   * 隐藏小时段时同步隐藏翻页框暗段，避免数码管模式下错位 */
  function applyDurationParts(totalSeconds, styleKey) {
    const style = state.settings[styleKey] || 'adaptive';
    const total = Math.max(0, Math.floor(totalSeconds));
    const showH = style === 'totalMinutes' ? false : total >= 3600;
    const h = Math.floor(total / 3600);
    const m = showH ? Math.floor((total % 3600) / 60) : Math.floor(total / 60);
    const s = total % 60;
    elTime.classList.toggle('no-hour', !showH);
    setDigits(elTH, pad(showH ? h : 0));
    setDigits(elTM, pad(m));
    setDigits(elTS, pad(s));
  }
  function toggleStopwatch() {
    if (state.stopwatch.isRunning) pauseStopwatch(); else startStopwatch();
    updateTimerControls();
  }
  function startStopwatch() {
    const s = state.stopwatch;
    if (s.isRunning) return;
    s.startedAt = Date.now(); s.isRunning = true; s.autoPaused = false;
    saveTimers();
    if (window.StudySound && state.settings.soundEnabled) window.StudySound.playSoftTick();
    updateTimerControls();
  }
  function pauseStopwatch() {
    const s = state.stopwatch;
    if (s.isRunning) s.baseElapsed = currentStopwatchSeconds();
    s.isRunning = false; s.startedAt = 0;
    saveTimers(); updateTimerControls();
  }
  function resetStopwatch() {
    const s = state.stopwatch;
    const total = currentStopwatchSeconds();
    const delta = Math.max(0, total - (s.archivedSeconds || 0));
    if (delta >= 60) recordFocus('stopwatch', delta);
    s.isRunning = false; s.startedAt = 0; s.baseElapsed = 0;
    s.archivedSeconds = 0; s.autoPaused = false;
    saveTimers(); renderCurrentMode(); updateTimerControls();
  }

  /* ===== 目标倒数日：固定「距离 xxx 还有 N 天」，设置里只改中间的 xxx ===== */
  function renderCountdownLine() {
    const days = U.daysUntil(state.settings.targetDate);
    const name = (state.settings.targetTitle || '目标').trim() || '目标';
    countdownLine.textContent = `距离 ${name} 还有${days}天`;
  }

  function updateTimerControls() {
    const m = state.settings.mode;
    if (m === 'pomodoro') {
      btnLabel(timerToggleBtn, state.pomodoro.isRunning ? 'pause' : 'play',
        state.pomodoro.isRunning ? '暂停' : '开始专注');
      timerToggleBtn.classList.toggle('primary', !state.pomodoro.isRunning);
      /* 跳过按钮按当前阶段改名：专注中＝立刻休息，休息中＝继续专注 */
      btnLabel(timerSkipBtn, state.pomodoro.status === 'break' ? 'play' : 'skip',
        state.pomodoro.status === 'break' ? '继续专注' : '立刻休息');
    } else if (m === 'stopwatch') {
      btnLabel(timerToggleBtn, state.stopwatch.isRunning ? 'pause' : 'play',
        state.stopwatch.isRunning ? '暂停' : (state.stopwatch.autoPaused ? '继续计时' : '开始计时'));
      timerToggleBtn.classList.toggle('primary', !state.stopwatch.isRunning);
    }
    updatePomoQuick();
  }

  /* v1.11.3：时钟框里的三角箭头——只在「番茄钟模式 + 未开始」时出现。
     开始 / 切到别的模式自动隐藏；时长改动写入 settings 长久保存。 */
  function isPomoIdle() {
    const p = state.pomodoro;
    return state.settings.mode === 'pomodoro' && !p.isRunning
      && p.remaining >= (p.phaseTotal || 0);
  }
  function updatePomoQuick() {
    const idle = isPomoIdle();
    document.documentElement.classList.toggle('pomo-idle', idle);
    /* 秒列：未开始时必须显示（三角箭头在秒列上），开始后回到「显示秒数」开关的结果 */
    if (elSecWrap) {
      elSecWrap.style.display = (state.settings.showSec || state.settings.mode === 'stopwatch' || idle) ? '' : 'none';
      syncGhostSeconds();
    }
  }

  /* ===== 单一心跳（对齐整秒，渲染只在这里发生） ===== */
  let heartbeatId = null;
  function scheduleTick() {
    clearTimeout(heartbeatId);
    const delay = 1000 - (Date.now() % 1000) + 20;
    heartbeatId = setTimeout(tick, delay);
  }
  function tick() {
    const now = Date.now();
    if (state.pomodoro.isRunning && state.pomodoro.endAt && now >= state.pomodoro.endAt) {
      handlePomodoroStageEnd(false);
    }
    renderCurrentMode();
    renderClockPreview();   // v1.11.1：预览块每秒同步一次
    renderDateText();      // 番茄钟模式下日期同样跨零点更新
    renderCountdownLine(); // 跨零点时自动更新天数
    scheduleTick();
  }

  /* ===== 刷新恢复与离开结算 ===== */
  function hydrateTimers() {
    const p = state.pomodoro;
    if (p.isRunning && p.endAt && Date.now() >= p.endAt) {
      // 页面关闭期间本阶段已结束：补结算一次（不重复响铃）
      pausePomodoro();
      switchPomodoroStage(false);
    }
    flushPendingRecords();
  }
  function onPageHide() {
    const now = Date.now();
    const s = state.stopwatch;
    const total = U.stopwatchElapsed(s, now);
    if (s.isRunning) {
      s.baseElapsed = total; s.isRunning = false; s.startedAt = 0; s.autoPaused = true;
    }
    const delta = Math.max(0, total - (s.archivedSeconds || 0));
    if (delta >= 60) {
      // 自动归档未结算的专注时长，进入待写队列，下次启动补写
      queuePendingRecord('stopwatch', delta, now);
      s.archivedSeconds = total;
    }
    saveTimers();
  }

  /* ===== 每日寄语 ===== */
  function showNextMotto() {
    state.mottoIndex = (state.mottoIndex + 1) % MOTTO_LIST.length;
    if (mottoText) {
      mottoText.style.opacity = '0';
      setTimeout(() => {
        mottoText.textContent = `“${MOTTO_LIST[state.mottoIndex]}”`;
        mottoText.style.opacity = '1';
      }, 200);
    }
  }
  /* 每 5 分钟自动换下一句；名句被关掉时不推进索引，
     免得重新打开时莫名跳到别的句子 */
  const MOTTO_ROTATE_MS = 5 * 60 * 1000;
  function startMottoRotation() {
    setInterval(() => {
      if (!state.settings.showMotto) return;
      showNextMotto();
    }, MOTTO_ROTATE_MS);
  }
  function applyMottoSetting() {
    if (!mottoWrap) return;
    const on = !!state.settings.showMotto;
    mottoWrap.style.display = on ? 'flex' : 'none';
    // v1.9.5：名句关闭时，悬停提示回到时钟正下方（1.6/1.7 的位置）
    const clockEl = $('#clock');
    if (clockEl) clockEl.classList.toggle('motto-off', !on);
    if (mottoText && !mottoText.textContent) mottoText.textContent = `“${MOTTO_LIST[0]}”`;
  }

  /* ===== 日期与格式配置 ===== */
  /* 日期字距（v2.3.0）：拖动时的即时预览与存盘后的重绘必须用同一个函数。
     原来 input 里直接写原始值、applyDate 里又夹一道「窄屏最多 0.1em」，
     手机上拖着拖着就横向溢出，松手才跳回来。窄屏适配已整体移除，这里不再夹值。 */
  function dateSpacingEff(v) {
    if (v !== undefined) return v;
    return state.settings.dateSpacing === undefined ? 0.22 : state.settings.dateSpacing;
  }
  function paintDateSpacing(sp) {
    const eff = dateSpacingEff(sp);
    const spVal = $('#dateSpacingVal');
    if (spVal) spVal.textContent = Math.round(eff * 100);
    if (!elDate || !elDate.style) return;
    elDate.style.letterSpacing = eff + 'em';
    /* 星期几前面那道额外间距（.dateWd 的 margin-left）跟着字距一起缩放，
       否则调大字距后「年 月 日」之间的空隙变大、星期几反而贴得更紧 */
    if (typeof elDate.style.setProperty === 'function') {
      elDate.style.setProperty('--date-sp', eff + 'em');
    }
  }

  function applyDate() {
    const dateBase = state.settings.dateSize || 22;
    fitToWidth(elDate, dateBase, 11);
    $('#dateSizeVal').textContent = state.settings.dateSize || 22;
    paintDateSpacing();
    $('#dateSpacingRange').value = Math.round((state.settings.dateSpacing === undefined ? 0.22 : state.settings.dateSpacing) * 100);
    /* v2.2.0：日期栏关闭时整块（三个子开关 + 两条滑块）一起收起，
       卡片只剩「显示日期栏」一行 —— 原来逐个 display:none 会留下网格间距与空白 */
    const dateBody = $('#dateBody');
    if (dateBody) dateBody.classList.toggle('collapsed', !state.settings.showDate);
    applyCountdownSize();
    if (!state.settings.showDate) elDate.textContent = '';
    updateVisibility();
    renderCurrentMode();
  }

  /* 目标倒计时字号（v2.2.0）：用户可调，超出屏宽时按比例回落，不横向溢出 */
  function applyCountdownSize() {
    const base = U.clamp(state.settings.countdownSize, 12, 40, 22);
    fitToWidth(countdownLine, base, 11);
    if ($('#countdownSizeVal')) $('#countdownSizeVal').textContent = Math.round(base);
    if ($('#countdownSizeRange')) $('#countdownSizeRange').value = base;
  }

  /* 倒计时位置（v2.3.0）：两套方案共用同一个 #countdownLine，只是挂到不同的容器里。
     A（above）= 日期上方，仍在 #clockHead 的「零高度、向上溢出」组里，不顶动数字；
     B（below）= 时间与名言之间，绝对定位在时钟下沿，名句按 --cd-gap 往下让位 ——
     同样不占流内高度，所以切方案、开关倒计时都不会把时钟数字顶走。 */
  function syncCdGap() {
    if (!countdownLine) return;
    const below = state.settings.countdownPos === 'below';
    const on = state.settings.showCountdown !== false;
    document.body.classList.toggle('cd-below', below && on);
    let gap = 0;
    if (below && on) {
      const h = countdownLine.offsetHeight || 0;
      gap = h ? h + 16 : 0;
    }
    const bodyStyle = document.body && document.body.style;
    if (bodyStyle && typeof bodyStyle.setProperty === 'function') {
      bodyStyle.setProperty('--cd-gap', gap + 'px');
    }
  }

  function applyCountdownPos() {
    const pos = state.settings.countdownPos === 'below' ? 'below' : 'above';
    const head = $('#clockHead'), slot = $('#cdSlot');
    if (!head || !slot || !countdownLine) return;
    if (pos === 'below') {
      if (countdownLine.parentNode !== slot) slot.appendChild(countdownLine);
    } else if (elDate && elDate.parentNode === head) {
      /* 日期上方：插到日期前面（徽标仍在最上面）。
         注意不能只在「换过容器」时才插 —— 初始 DOM 里它本来就在 #clockHead 内、
         但在日期后面，判断 parentNode 会漏掉这次排序 */
      head.insertBefore(countdownLine, elDate);
    } else if (countdownLine.parentNode !== head) {
      head.appendChild(countdownLine);
    }
    document.querySelectorAll('#countdownPosOpts .sideOpt').forEach((b) => {
      b.classList.toggle('active', b.dataset.cdPos === pos);
    });
    applyCountdownSize();
    syncCdGap();
  }

  /* 触控反馈（v2.3.0）：把设置同步给 pulse.js（它自己带一层兜底默认值，
     即使这里没跑到，点击也照常出光）；关掉时整块参数收起，只剩一行开关。 */
  function applyTapFx() {
    const on = state.settings.tapFx !== false;
    const size = U.clamp(state.settings.tapSize, 24, 90, 46);
    if (window.TapPulse) { window.TapPulse.setEnabled(on); window.TapPulse.setSize(size); }
    const sw = $('#swTapFx'); if (sw) sw.checked = on;
    const body = $('#tapBody'); if (body) body.classList.toggle('collapsed', !on);
    const range = $('#tapSizeRange');
    if (range) { range.value = size; paintRange(range); }
    if ($('#tapSizeVal')) $('#tapSizeVal').textContent = Math.round(size);
  }

  function applySecStyle() {
    const segment = isSegmentFont();
    const showSec = state.settings.showSec !== false;
    elTime.classList.toggle('segment', segment);
    // v1.11.0：数码管专属阴影/间距由 #clock.segFont 驱动（数字无下伸部，视觉重心与其它字体不同）
    const clockEl = $('#clock');
    if (clockEl) clockEl.classList.toggle('segFont', segment);
    // 数码管补足的 8px 日期间距会把时钟视觉中心推低 4px，用 body 标记在容器上补偿
    if (document.body && document.body.classList) document.body.classList.toggle('segFont', segment);
    // 缩小 / 等大完全由用户选择决定（数码管也遵循，暗段同比缩放仍对齐）
    elTime.classList.toggle('sec-eq', state.settings.secStyle === 'equal');

    // 开关与选项联动：关闭时把「缩小/等大 + 预览」整块收起
    const sw = $('#swSec');
    if (sw && sw.checked !== showSec) sw.checked = showSec;
    const body = $('#secBody');
    if (body) body.classList.toggle('collapsed', !showSec);

    // v1.11.1：缩略预览已由常驻的「时钟预览」块承担，这里不再同步旧预览元素
    syncGhostSeconds();
    renderClockPreview(); // v1.11.1：秒数样式变化同步到预览块
  }

  /* 秒数样式开关 + 两档：缩小 / 等大 */
  function syncSecStyleButtons() {
    // 关闭秒针时保留上次选择，重新打开还是原来那档
    const opt = state.settings.secStyle === 'equal' ? 'equal' : 'compact';
    document.querySelectorAll('#secStyleOpts .posOpt').forEach((b) => {
      b.classList.toggle('active', b.dataset.sec === opt);
    });
  }

  /* 字体预加载：避免切换字体时先回退再替换造成的闪烁 */
  function preloadFonts() {
    if (!document.fonts || typeof document.fonts.load !== 'function') return;
    FONTS.forEach((fn) => {
      try {
        const p = document.fonts.load('700 120px ' + fn.css, '0123456789:');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) {}
    });
  }

  /* ===== 设置弹窗 ===== */
  /* 设置分组一律固定展开，标题左侧不再有小三角，也没有折叠交互 */

  /* 清空搜索状态（关闭设置时也会调用）；同时把搜索长条收回到圆钮 */
  function resetSettingsSearch() {
    const input = $('#settingsSearch');
    const results = $('#sSearchResults');
    const clearBtn = $('#settingsSearchClear');
    const wrap = $('#sSearchWrap');
    const toggle = $('#sSearchToggle');
    if (input) { input.value = ''; input.setAttribute('aria-expanded', 'false'); }
    if (results) results.innerHTML = '';
    if (clearBtn) clearBtn.style.display = 'none';
    if (wrap) wrap.classList.remove('expanded');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    if (settingsBox) settingsBox.classList.remove('searching');
    if (settingsBox) settingsBox.classList.remove('search-open');
  }

  /* 设置搜索：跨分类查找设置项，点击结果直接跳到对应位置 */
  /* 底栏圆钮（搜索 / 引导）的悬停停滞：移出后延迟一小会儿才收回，避免鼠标刚挪出一点
     就闪回去；触控端没有 hover 直接跳过 */
  function bindStickyHover(el, cls, delay) {
    if (!el || !HOVER) return;
    let t = 0;
    const clear = () => { if (t) { clearTimeout(t); t = 0; } };
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      clear(); el.classList.add(cls);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      clear();
      t = setTimeout(() => { t = 0; el.classList.remove(cls); }, delay);
    });
    el.addEventListener('click', () => { clear(); el.classList.remove(cls); }, true);
  }

  function initSettingsSearch() {
    const input = $('#settingsSearch');
    const clearBtn = $('#settingsSearchClear');
    const results = $('#sSearchResults');
    if (!input || !results) return;

    const tabName = (pane) => {
      const id = pane.id.replace(/^tab-/, '');
      const btn = document.querySelector('.sTabBtn[data-tab="' + id + '"]');
      return btn ? btn.textContent.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').trim() : '';
    };

    /* 去掉折叠小三角与多余空白，结果行只显示干净的设置项名 */
    const clean = (t) => String(t || '')
      .replace(/[\u25BE\u25B8\u25B6\u25BC\u25B2\u25C0\uFE0E\uFE0F]/g, '')
      .replace(/\s+/g, ' ').trim();

    function collect() {
      const items = [];
      document.querySelectorAll('.sTabPane').forEach((pane) => {
        const tab = pane.id.replace(/^tab-/, '');
        const tabTitle = tabName(pane);
        pane.querySelectorAll('.toggleRow').forEach((row) => {
          const nameEl = row.querySelector('.tName');
          if (!nameEl) return;
          /* v1.11.6：「暗段阴影」只在数码管字体下存在，其它字体时不进搜索结果，
             免得点结果跳到一个看不见的隐藏行 */
          if (row.classList.contains('segOnly')
              && !document.documentElement.classList.contains('seg-font')) return;
          const descEl = row.querySelector('.tDesc');
          const group = row.closest('.sGroup');
          const gLabel = group ? group.querySelector(':scope > .sLabel') : null;
          const gText = gLabel ? clean(gLabel.textContent) : '';
          items.push({
            name: clean(nameEl.textContent),
            text: [nameEl.textContent, descEl ? descEl.textContent : '', gText, tabTitle].join(' '),
            path: tabTitle + (gText ? ' · ' + gText : ''),
            tab: tab, el: row
          });
        });
        pane.querySelectorAll('.sGroup').forEach((g) => {
          if (g.style.display === 'none') return;  // 对当前字体不适用的设置项不进搜索结果
          const label = g.querySelector(':scope > .sLabel');
          if (!label) return;
          // 滑块行（字号 / 间距 / 透明度 / 字重）与「入口行」（字体 / 壁纸）都要能被搜到
          const hasSize = !!g.querySelector('.sizeRow');
          const entry = g.querySelector(':scope > .fontEntry');
          if (!hasSize && !entry) return;
          const curEl = entry ? entry.querySelector('.feCur') : null;
          const curText = curEl ? curEl.textContent.replace(/\s+/g, ' ').trim() : '';
          const parent = g.parentElement ? g.parentElement.closest('.sGroup') : null;
          const pLabel = parent && parent !== g ? parent.querySelector(':scope > .sLabel') : null;
          const pText = pLabel ? clean(pLabel.textContent) : '';
          items.push({
            name: clean(label.textContent),
            text: [label.textContent, pText, curText, tabTitle].join(' '),
            path: tabTitle + (pText ? ' · ' + pText : ''),
            tab: tab, el: g
          });
        });
        // v1.11.1：字号 / 粗细这类双栏滑块单独进搜索（它们不是 .sGroup / .sizeRow 结构）
        pane.querySelectorAll('.dSlider').forEach((d) => {
          const head = d.querySelector('.dHead');
          const labelEl = head ? head.querySelector('span') : null;
          if (!labelEl) return;
          const group = d.closest('.sGroup');
          const gLabel = group ? group.querySelector(':scope > .sLabel') : null;
          const gText = gLabel ? clean(gLabel.textContent) : '';
          const name = clean(labelEl.textContent);
          if (!name) return;
          items.push({
            name: name,
            text: [name, gText, tabTitle].join(' '),
            path: tabTitle + (gText ? ' · ' + gText : ''),
            tab: tab, el: d
          });
        });
        // 细雨 / 飘雪 / 窗户雨滴等效果选项按钮也要能被搜到
        pane.querySelectorAll('.particleOpt').forEach((btn) => {
          const group = btn.closest('.sGroup');
          const gLabel = group ? group.querySelector(':scope > .sLabel') : null;
          const gText = gLabel ? clean(gLabel.textContent) : '';
          const raw = (btn.textContent || '').replace(/\s+/g, ' ').trim();
          items.push({
            name: raw.replace(/^[^\u4e00-\u9fa5A-Za-z]+/, ''),
            text: [raw, gText, tabTitle].join(' '),
            path: tabTitle + (gText ? ' · ' + gText : ''),
            tab: tab, el: btn
          });
        });
      });
      // 预处理：小写文本 + 拼音全拼 + 拼音首字母，供中文 / 拼音 / 首字母 / 模糊匹配
      // 名称单独再算一份：模糊（跳字）只对名称生效，否则长描述里的个别字母会凑出误命中
      items.forEach((it) => {
        it.nameLower = (it.name || '').toLowerCase();
        it.textLower = (it.text || '').toLowerCase();
        it.py = U.toPinyin(it.text || '');
        it.pyi = U.toPinyinInitials(it.text || '');
        it.pyName = U.toPinyin(it.name || '');
        it.pyiName = U.toPinyinInitials(it.name || '');
      });
      return items;
    }

    function clearSearch() { resetSettingsSearch(); }

    /* 关键词归一：小写、去空白与输入法拼音分隔符。
       中文输入法在拼音未上屏时常插入分隔符（如「时间」→ shi'jian、shi-jian、shi jian），
       这些都要跟无分隔符的全拼 shijian 一样命中；英文单引号等也一并去掉。 */
    function norm(s) {
      return String(s == null ? '' : s).toLowerCase().replace(/[\s\u3000'’＇`´\-－_·]+/g, '');
    }

    /* 顺序包含（允许跳字）：「sjzt」可命中 shijianziti */
    function isSubseq(q, t) {
      if (!t) return false;
      let i = 0;
      for (let k = 0; k < t.length && i < q.length; k++) {
        if (t.charAt(k) === q.charAt(i)) i++;
      }
      return i === q.length;
    }

    /* 打分：数字越小越靠前，-1 表示不匹配
     * 名称优先于说明，整词包含优先于跳字模糊；跳字只在名称的拼音内做，避免长描述凑字母。 */
    function scoreOf(it, q) {
      if (!q) return -1;
      if (it.nameLower.startsWith(q)) return 0;
      if (it.nameLower.includes(q)) return 1;
      if (it.pyName.startsWith(q) || it.pyiName.startsWith(q)) return 2;
      if (it.pyiName.includes(q)) return 3;
      if (it.pyName.includes(q)) return 4;
      if (it.textLower.includes(q)) return 5;
      if (it.py.includes(q) || it.pyi.includes(q)) return 6;
      if (q.length >= 3 && isSubseq(q, it.pyiName)) return 7;
      if (q.length >= 3 && isSubseq(q, it.pyName)) return 8;
      return -1;
    }

    /* 点击结果后「就是这里」的闪光。
       框要比元素本身外扩几像素才框得住 —— 贴着内容边画太紧，没有内边距的行
       （开关行、双栏滑块）尤其明显。而 .sBody 是 overflow:hidden 的滚动容器，
       外扩的描边会被它裁掉，所以这层画在面板外面的固定定位元素上，
       再逐帧跟着目标对位（结果行是平滑滚进视野的，位置一直在变）。 */
    let hitRing = null, hitRaf = 0, hitTimer = 0;
    function flashHit(el) {
      if (!el) return;
      if (!hitRing) {
        hitRing = document.createElement('div');
        hitRing.id = 'searchHitRing';
        document.body.appendChild(hitRing);
      }
      const ring = hitRing;
      const PAD = 4;
      /* retry：刚切完分类时目标所在的那一页可能还没落定，量到 0 尺寸；
         等几帧再量，别一上来就放弃（放弃了就是「点了没反应」） */
      const follow = (retry) => {
        const panel = document.getElementById('settings');
        if (!el.isConnected || !panel || !panel.classList.contains('show')) {
          ring.classList.remove('on');
          return;
        }
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) {
          if (retry < 12) { hitRaf = requestAnimationFrame(() => follow(retry + 1)); return; }
          ring.classList.remove('on');
          return;
        }
        ring.style.left = Math.round(r.left - PAD) + 'px';
        ring.style.top = Math.round(r.top - PAD) + 'px';
        ring.style.width = Math.round(r.width + PAD * 2) + 'px';
        ring.style.height = Math.round(r.height + PAD * 2) + 'px';
        hitRaf = requestAnimationFrame(() => follow(0));
      };
      cancelAnimationFrame(hitRaf);
      clearTimeout(hitTimer);
      // 先摘再强制回流，连续搜同一个词也能重新闪
      ring.classList.remove('on');
      void ring.offsetWidth;
      follow(0);
      ring.classList.add('on');
      hitTimer = setTimeout(() => {
        cancelAnimationFrame(hitRaf);
        ring.classList.remove('on');
      }, 1700);
    }

    function go(item) {
      clearSearch();
      const btn = document.querySelector('.sTabBtn[data-tab="' + item.tab + '"]');
      if (btn) btn.click();
      setTimeout(() => {
        if (!item.el) return;
        if (typeof item.el.scrollIntoView === 'function') {
          item.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        flashHit(item.el);
      }, 90);
    }

    /* 结果行左侧分类图标：单色线性 SVG，与面板整体风格一致（emoji 在小于 16px 时会糊） */
    const ICON_ATTR = 'viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
    const TAB_ICONS = {
      appearance: '<svg ' + ICON_ATTR + '><circle cx="12" cy="12" r="7.6"/><path d="M12 7.6V12l3 1.9"/></svg>',
      backdrop: '<svg ' + ICON_ATTR + '><rect x="3.4" y="5" width="17.2" height="14" rx="2.4"/><path d="M3.4 15.6l5.2-4.8 4.2 3.8 3.2-2.8 4.6 4"/><circle cx="8.6" cy="9.4" r="1.3"/></svg>',
      focus: '<svg ' + ICON_ATTR + '><circle cx="12" cy="13.4" r="7"/><path d="M12 10v3.4l2.3 1.4M9.6 3h4.8M12 3v2.4"/></svg>',
      'date-todo': '<svg ' + ICON_ATTR + '><rect x="3.6" y="5.2" width="16.8" height="15" rx="2.6"/><path d="M3.6 9.6h16.8M8.2 3.2v3.4M15.8 3.2v3.4"/></svg>',
      stats: '<svg ' + ICON_ATTR + '><path d="M5.4 19.2V11M12 19.2V5M18.6 19.2v-5.4"/></svg>'
    };
    let hitItems = [];
    let activeIdx = -1;

    function setActive(idx) {
      const rows = results.querySelectorAll('.srItem');
      if (!rows.length) { activeIdx = -1; return; }
      activeIdx = (idx + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('active', i === activeIdx));
      const cur = rows[activeIdx];
      if (cur && typeof cur.scrollIntoView === 'function') {
        cur.scrollIntoView({ block: 'nearest' });
      }
    }

    function render(raw) {
      const q = norm(raw);
      /* 输入被删空时只清结果、不清状态：圆钮要保持展开、焦点留在输入框里，
         否则会出现「框已收回圆形、键盘却还能往隐藏输入框里打字」的错乱。
         收起交给 blur / Esc / 点圆钮 / 切分类 / 关闭设置统一处理。 */
      if (!q) {
        results.innerHTML = '';
        hitItems = [];
        activeIdx = -1;
        if (clearBtn) clearBtn.style.display = 'none';
        if (settingsBox) settingsBox.classList.remove('searching');
        input.setAttribute('aria-expanded', 'false');
        return;
      }
      results.innerHTML = '';
      hitItems = [];
      activeIdx = -1;
      const hits = [];
      collect().forEach((it) => {
        const s = scoreOf(it, q);
        if (s >= 0) hits.push({ it: it, s: s });
      });
      hits.sort((a, b) => a.s - b.s);
      // 结果浮在内容区之上，底下的设置保持原样不动
      settingsBox.classList.add('searching');
      input.setAttribute('aria-expanded', 'true');
      if (clearBtn) clearBtn.style.display = 'flex';
      if (!hits.length) {
        const empty = document.createElement('div');
        empty.className = 'srEmpty';
        empty.textContent = '没有找到相关设置，换个关键词试试';
        results.appendChild(empty);
        return;
      }
      hits.slice(0, 40).forEach(({ it }) => {
        hitItems.push(it);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'srItem';
        row.setAttribute('role', 'option');

        const ic = document.createElement('span');
        ic.className = 'srIcon';
        ic.innerHTML = TAB_ICONS[it.tab] || TAB_ICONS.appearance;
        ic.setAttribute('aria-hidden', 'true');

        const n = document.createElement('span');
        n.className = 'srName';
        n.textContent = it.name;

        const p = document.createElement('span');
        p.className = 'srPath';
        p.textContent = it.path;

        row.appendChild(ic); row.appendChild(n); row.appendChild(p);
        row.addEventListener('click', () => go(it));
        row.addEventListener('mouseenter', () => setActive(hitItems.indexOf(it)));
        results.appendChild(row);
      });
      setActive(0);
    }

    /* v2.4.3：圆钮点一下展开成占满底栏宽度的长条；再点一下（无内容时）或空输入失焦后收回。
       展开时给 #settingsBox 加 search-open：右侧引导钮与选类胶囊淡出让位（见 style.css）。 */
    const wrap = $('#sSearchWrap');
    const toggle = $('#sSearchToggle');
    const expandSearch = () => {
      wrap.classList.add('expanded');
      if (settingsBox) settingsBox.classList.add('search-open');
      toggle.setAttribute('aria-expanded', 'true');
      input.focus();
    };
    if (toggle && wrap) {
      toggle.addEventListener('click', () => {
        if (wrap.classList.contains('expanded')) {
          if (input.value) input.focus();
          else { clearSearch(); input.blur(); }
        } else {
          expandSearch();
        }
      });
      /* 悬停展开时点在「搜索」文字上也要能展开 */
      wrap.addEventListener('click', (e) => {
        if (wrap.classList.contains('expanded')) return;
        const t = e.target;
        if (t && t.closest && t.closest('#sSearchToggle')) return;
        expandSearch();
      });
      /* 悬停停滞：指针移出圆钮（含 9px 隐形热区）后延迟 240ms 才收回，擦边不闪回 */
      bindStickyHover(wrap, 'is-peek', 240);
    }
    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (input.value) return;
        const ae = document.activeElement;
        if (ae && ae.closest && (ae.closest('.sSearch') || ae.closest('#sSearchResults'))) return;
        clearSearch();
      }, 140);
    });

    input.addEventListener('input', () => render(input.value));
    input.addEventListener('search', () => render(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        clearSearch(); input.blur();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (hitItems.length) setActive(activeIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (hitItems.length) setActive(activeIdx - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const target = hitItems[activeIdx >= 0 ? activeIdx : 0];
        if (target) go(target);
      }
    });
    // 点空白处（搜索框与结果之外）关闭结果层
    results.addEventListener('click', (e) => {
      if (e.target === results) clearSearch();
    });
    document.addEventListener('mousedown', (e) => {
      if (!settingsBox.classList.contains('searching')) return;
      const t = e.target;
      if (!t || typeof t.closest !== 'function') return;
      if (t.closest('.sSearch') || t.closest('#sSearchResults')) return;
      clearSearch();
    }, true);
    /* ✕ 只清空文字、保持长条展开并回到输入框，与手动删空一致；
       想彻底收起用 Esc 或再点一次圆钮。 */
    if (clearBtn) clearBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      input.value = '';
      render('');
      input.focus();
    });
    document.querySelectorAll('.sTabBtn').forEach((b) => b.addEventListener('click', clearSearch));
  }

  /* 触控端（iPad 等）设置面板整体缩放：按视口面积开方折算 --ui-s，
     iPad mini ~1.08、10.9" ~1.2、12.9" ~1.3；桌面端保持 1 不缩放。
     顶栏胶囊 / 底栏 / 关闭钮全部吃这一个变量，随分辨率自动放大。 */
  function applyUiScale() {
    const touch = TOUCH;
    if (!touch) { document.documentElement.style.removeProperty('--ui-s'); return; }
    const W = window.innerWidth || 1024, H = window.innerHeight || 768;
    /* 2026-12-20：用户嫌之前 1.06~1.3 的放大太大（面板 816px 占屏 69%），要回到老版本
       580px 稍大一点的比例。缩放系数压到 1.05 左右：分母 820→960、上限 1.3→1.12。
       实测 1180×820 / 1080×810 / 1024×768 均为 1.05、1366×1024 为 1.12，
       面板宽 596~650px（占屏 ~55%），底栏两侧留白 27px 仍够，不会挤。 */
    const s = Math.max(1.05, Math.min(1.12, Math.sqrt(W * H) / 960));
    document.documentElement.style.setProperty('--ui-s', s.toFixed(3));
  }

  function initSettingsTabs() {
    applyUiScale();
    window.addEventListener('resize', applyUiScale);
    window.addEventListener('orientationchange', applyUiScale);
    const tabBtns = document.querySelectorAll('.sTabBtn');
    const titleEl = document.querySelector('.sTitle h2');
    /* 顶部标题跟随当前分类，只留两个字的主名称：字体 / 外观 / 专注 / 待办 / 关于 */
    const TAB_TITLES = {
      appearance: '字体', backdrop: '外观', focus: '专注',
      'date-todo': '待办', about: '关于'
    };
    const titlePill = titleEl ? titleEl.closest('.sTitle') : null;
    const setTabTitle = (tab) => {
      if (!titleEl) return;
      const next = TAB_TITLES[tab] || '设置';
      const changed = titleEl.textContent !== next;
      titleEl.textContent = next;
      /* 切分类时标题胶囊做一次弹性回弹（面板打开着才播，初始化那次不弹）；
         用 CSS 关键帧 .is-pop（和悬停的 transform 过渡同一套曲线），减少动效偏好跳过 */
      const panel = document.getElementById('settings');
      if (changed && titlePill && panel && panel.classList.contains('show') &&
          !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        titlePill.classList.remove('is-pop');
        void titlePill.offsetWidth; /* 强制回流：连续切换分类也能重新起播 */
        titlePill.classList.add('is-pop');
      }
    };
    const activeTab = document.querySelector('.sTabBtn.active');
    if (activeTab) setTabTitle(activeTab.dataset.tab);

    /* 关于页 2026-12-19：去掉缺角 L 形卡，拆回三张独立卡片竖排（头部 / 作者 / 四句短语），
       全部由 CSS flex 排版，不再需要 JS 实时算路径 */

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabBtns.forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.sTabPane').forEach((p) => p.classList.remove('active'));
        const dpPopover = $('#datePickerPopover');
        if (dpPopover) dpPopover.classList.remove('show');
        btn.classList.add('active');
        setTabTitle(btn.dataset.tab);
        const targetPane = $(`#tab-${btn.dataset.tab}`);
        if (targetPane) targetPane.classList.add('active');
        /* v1.11.1：预览块在其它页时是隐藏的（宽度为 0），回到本页要按实际宽度重算字号 */
        if (btn.dataset.tab === 'appearance') renderClockPreview();
      });
    });
    /* 选类栏弹性引擎（2026-12-17 晚定稿：更稳、不滑手）：
       仍是仿 macOS Dock 的「指针邻近放大」——每颗按钮两根弹簧（open 展开度 / hot 邻近度）
       逐帧积分、逐帧写样式，但整体放慢加重阻尼：
       - 物理：刚度降下来、阻尼比提到 ≈0.82，只留一点点回弹，不再像泥鳅一样一碰就窜；
       - 鼓包 / 上浮 / 图标放大 / 胶囊缩放都收小，按钮不再在指针下乱晃；
       - 停滞性：指针要移出胶囊外扩 26px 的响应区才计时，240ms 后才收起；擦边时
         当前高亮按钮也有 ±10px 保持区，不来回跳（解决「挪出一点点就收回去」）；
       - 触控端不启用（保持 @media (hover:none) 的常显布局）；减少动效偏好直接到位。 */
    /* 底栏总宽（--dock-w）需要在选类胶囊「静止宽度」变化时重算：
       字体加载完、分辨率缩放变化、弹簧回弹到静止都可能让文字宽一点 / 窄一点，
       只在初始化量一次的话胶囊会长出底栏、压到引导钮上。由 syncDockSize 定义后回填。
       setDockExtraFn：弹簧逐帧把「胶囊当前比静止多出来的宽度」交给底栏，
       底栏宽度跟着变（居中舞台 → 两侧按钮对称外移），三块始终是一体弹性 */
    let syncDockFn = null, setDockExtraFn = null, dockBaseW = 0;
    const initTabsSpring = (el, btns) => {
      if (!window.matchMedia) return;
      /* 触控端也走这套弹簧：常态所有按钮带文字展开，按住左右滑动时像鼠标悬停一样
         逐颗高亮 / 鼓包 / 图标放大（iOS 26 Dock 的放大手感）；桌面端逻辑保持不变 */
      const touchMode = !HOVER;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const sideL = document.querySelector('.sDock > .sSearch');
      const items = [...btns].map((btn) => ({
        btn,
        ic: btn.querySelector('.sTabIc'),
        label: btn.querySelector('.sTabLabel'),
        open: { x: touchMode ? 1 : 0, v: 0 },
        hot: { x: 0, v: 0 },
        lw: 0, cx: 0, l: 0, r: 0, t: 0, b: 0
      }));
      /* 滑动液态玻璃指示胶囊（PC 与触控共用 .sTabPill，插入 .sTabs 底层） */
      const pill = document.createElement('span');
      if (pill) {
        pill.className = 'sTabPill';
        pill.setAttribute('aria-hidden', 'true');
        el.insertBefore(pill, el.firstChild);
      }

      /* ===== 触控端「01 伸缩标签」控制器 =====
         宽度总和恒定，选中项展开显示「图标 + 文字」、其余 4 颗收起为纯图标。
         沿用参考动效曲线：ease(t)、flow=sin(π·a) 中段拉伸、wave(h, 13, 5.6) 落地余振。 */
      if (touchMode) {
        const sat = (t) => Math.min(1, Math.max(0, t));
        const mix = (a, b, t) => a + (b - a) * t;
        const sm = (a, b, t) => { const u = sat((t - a) / (b - a)); return u * u * (3 - 2 * u); };
        const ease = (t) => sm(0, 1, t);
        const wave = (t, w = 13, d = 5.6) => (t < 0 ? 0 : Math.sin(w * t) * Math.exp(-d * t));
        const pulseT = 60 / 128;
        const one = (idx) => items.map((_, j) => (j === idx ? 1 : 0));
        const padL = 4, btnGap = 4;

        let uiS = 1.05, maxLw = 28 * uiS, baseW = Math.round(46 * uiS), extraW = Math.round(48 * uiS);
        let committed = Math.max(0, items.findIndex((x) => x.btn.classList.contains('active')));
        let preview = committed, rafId = 0, lastMs = null, motion = null;
        let dragging = false, scrubbing = false, blockClick = false, hotBtn = null;
        let dragX0 = 0, downIdx = committed, targetV = committed, targetEdge = 0, holdTimer = 0;
        const dragV = { x: committed, v: 0 };
        const vSpring = { x: committed, v: 0 };
        const wSpring = { x: 1, v: 0 };
        const bounceS = { x: 0, v: 0 };
        const edgeS = { x: 0, v: 0 };
        let stateNow = {
          v: committed, dir: 0, flow: 0, ring: 0, edge: 0, tap: committed,
          weights: one(committed)
        };

        const stepSpring = (s, target, k, zeta, dt) => {
          const c = 2 * zeta * Math.sqrt(k);
          let left = dt;
          while (left > 0.0001) {
            const h = Math.min(0.004, left);
            s.v += ((target - s.x) * k - c * s.v) * h;
            s.x += s.v * h;
            left -= h;
          }
        };

        const rawVFromClientX = (clientX) => {
          const parent = el.parentElement;
          const left = (parent && typeof parent.getBoundingClientRect === 'function')
            ? (parent.getBoundingClientRect().left + (el.offsetLeft || 0))
            : (el.getBoundingClientRect ? el.getBoundingClientRect().left : 0);
          const maxIdx = Math.max(1, items.length - 1);
          const minCx = (baseW + extraW) / 2;
          const span = baseW + btnGap;
          const x = clientX - left - padL;
          return (x - minCx) / (span * maxIdx) * maxIdx;
        };

        const vFromClientX = (clientX) => {
          const maxIdx = Math.max(1, items.length - 1);
          return sat(rawVFromClientX(clientX) / maxIdx) * maxIdx;
        };

        const edgeFromClientX = (clientX) => {
          const maxIdx = Math.max(1, items.length - 1);
          const raw = rawVFromClientX(clientX);
          if (raw < 0) return -(1 - 1 / (1 + (-raw) * 0.9));
          if (raw > maxIdx) return 1 - 1 / (1 + (raw - maxIdx) * 0.9);
          return 0;
        };

        const weightsFromV = (v) => {
          const arr = items.map(() => 0);
          const clamped = sat(v / Math.max(1, items.length - 1)) * (items.length - 1);
          const lo = Math.floor(clamped);
          const hi = Math.min(items.length - 1, lo + 1);
          const frac = clamped - lo;
          arr[lo] = 1 - frac;
          if (hi === lo) arr[lo] = 1;
          else arr[hi] = frac;
          return arr;
        };

        const readTouchUiS = () => {
          const gcs = window.getComputedStyle;
          if (typeof gcs !== 'function') return;
          const v = parseFloat(gcs(document.documentElement).getPropertyValue('--ui-s'));
          uiS = (v > 0.5 && v < 2) ? v : 1.05;
        };

        const measureTouch = () => {
          readTouchUiS();
          let m = 0;
          items.forEach((it) => {
            if (!it.label) return;
            const bw0 = it.btn.style.width;
            const w0 = it.label.style.width, m0 = it.label.style.marginLeft;
            it.btn.style.width = 'auto';
            it.label.style.width = 'auto';
            it.label.style.marginLeft = '0px';
            const sw = it.label.scrollWidth || 0;
            const rw = (it.label.getBoundingClientRect && it.label.getBoundingClientRect().width) || 0;
            const raw = Math.max(sw, rw);
            it.lw = Math.ceil((raw || (28 * uiS)) + 4);
            if (it.lw > m) m = it.lw;
            it.btn.style.width = bw0;
            it.label.style.width = w0;
            it.label.style.marginLeft = m0;
          });
          maxLw = m || (28 * uiS);
          baseW = Math.round(46 * uiS);
          extraW = Math.round(Math.max(maxLw, 28 * uiS) + 22 * uiS);
          const rw = padL * 2 + items.length * baseW + extraW + (items.length - 1) * btnGap;
          if (Math.abs(rw - (el._restW || 0)) > 0.4) {
            el._restW = rw;
            if (syncDockFn) syncDockFn();
          }
          if (setDockExtraFn) setDockExtraFn(0);
        };

        const renderPose = (pose) => {
          const weights = pose.weights;
          const edge = pose.edge || 0;
          const absEdge = Math.abs(edge);
          if (absEdge > 0.0005) {
            const dockSx = 1 + absEdge * 0.065;
            const dockSy = 1 - absEdge * 0.055;
            el.style.transformOrigin = edge >= 0 ? '0% 50%' : '100% 50%';
            el.style.translate = `${(edge * 10 * uiS).toFixed(2)}px 0`;
            el.style.scale = `${dockSx.toFixed(4)} ${dockSy.toFixed(4)}`;
          } else {
            el.style.transformOrigin = '';
            el.style.translate = '';
            el.style.scale = '';
          }
          items.forEach((it, j) => {
            const u = sat(weights[j] || 0);
            const w = baseW + extraW * u;
            const wobble = j === pose.tap ? pose.ring : 0;
            const atEdge = (edge < 0 && j === 0) || (edge > 0 && j === items.length - 1);
            it.btn.style.width = w.toFixed(2) + 'px';
            it.btn.style.padding = '0';
            if (atEdge && absEdge > 0.0005) {
              it.btn.style.translate = `${(edge * 3.5 * uiS).toFixed(2)}px 0`;
              it.btn.style.scale = `${(1 - absEdge * 0.05).toFixed(4)} ${(1 + absEdge * 0.04).toFixed(4)}`;
            } else {
              it.btn.style.translate = '0 0';
              it.btn.style.scale = '1';
            }
            if (it.label) {
              it.label.style.width = (it.lw * u).toFixed(2) + 'px';
              it.label.style.marginLeft = (6 * uiS * u).toFixed(2) + 'px';
              it.label.style.opacity = sm(0.32, 0.88, u).toFixed(3);
              it.label.style.transform = `translateX(${((1 - u) * -6).toFixed(2)}px)`;
            }
            if (it.ic) {
              it.ic.style.transform = `translate3d(0, ${(-2.4 * uiS * wobble).toFixed(2)}px, 0) scale(${(1 + 0.04 * u + 0.07 * wobble).toFixed(3)})`;
            }
          });
          if (pill) {
            const pillBaseW = baseW + extraW - 4;
            const pillW = Math.max(0, pillBaseW + 12 * uiS * pose.flow + 7 * uiS * pose.ring - 12 * uiS * absEdge);
            const pillCx = padL + (baseW + extraW) / 2 + pose.v * (baseW + btnGap) + edge * 5 * uiS;
            const pillSy = 1 + absEdge * 0.09;
            pill.style.width = pillW.toFixed(2) + 'px';
            pill.style.transform = `translate3d(${(pillCx - pillW / 2).toFixed(2)}px, 0, 0) scaleY(${pillSy.toFixed(4)})`;
          }
          if (setDockExtraFn) setDockExtraFn(0);
        };

        const rest = (idx) => {
          motion = null;
          preview = idx;
          targetEdge = 0;
          dragV.x = idx; dragV.v = 0;
          vSpring.x = idx; vSpring.v = 0;
          wSpring.x = 1; wSpring.v = 0;
          bounceS.x = 0; bounceS.v = 0;
          edgeS.x = 0; edgeS.v = 0;
          stateNow = { v: idx, dir: 0, flow: 0, ring: 0, edge: 0, tap: idx, weights: one(idx) };
          renderPose(stateNow);
        };

        const stopRaf = () => {
          if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
          rafId = 0; lastMs = null;
        };

        const wakeTouch = () => {
          if (!rafId && typeof requestAnimationFrame === 'function') {
            lastMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            rafId = requestAnimationFrame(step);
          }
        };

        const setHot = (idx) => {
          const next = (idx >= 0 && idx < items.length) ? items[idx].btn : null;
          if (next === hotBtn) return;
          if (hotBtn) hotBtn.classList.remove('is-hot');
          hotBtn = next;
          if (hotBtn) hotBtn.classList.add('is-hot');
        };

        const step = (ms) => {
          rafId = 0;
          const dt = lastMs === null ? 0 : Math.min(0.064, Math.max(0, (ms - lastMs) / 1000));
          lastMs = ms;
          if (scrubbing) {
            if (reduce) {
              dragV.x = targetV; dragV.v = 0;
              edgeS.x = targetEdge; edgeS.v = 0;
            } else {
              stepSpring(dragV, targetV, 380, 0.84, dt);
              stepSpring(edgeS, targetEdge, 320, 0.76, dt);
            }
            const maxIdx = Math.max(1, items.length - 1);
            const v = sat(dragV.x / maxIdx) * maxIdx;
            const nearest = Math.round(v);
            preview = nearest;
            setHot(nearest);
            stateNow = {
              v,
              dir: Math.sign(dragV.v),
              flow: Math.min(1.2, Math.abs(dragV.v) * 0.22),
              ring: 0,
              edge: edgeS.x,
              tap: nearest,
              weights: weightsFromV(v)
            };
            renderPose(stateNow);
            if (!reduce && (
              Math.abs(dragV.x - targetV) + Math.abs(dragV.v) > 0.002 ||
              Math.abs(edgeS.x - targetEdge) + Math.abs(edgeS.v) > 0.002
            )) {
              if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(step);
            }
            return;
          }
          if (!motion) return;
          const m = motion;
          const maxIdx = Math.max(1, items.length - 1);
          stepSpring(vSpring, m.goal, 155, 0.68, dt);
          if (vSpring.x < -0.22) { vSpring.x = -0.22; vSpring.v = 0; }
          if (vSpring.x > maxIdx + 0.22) { vSpring.x = maxIdx + 0.22; vSpring.v = 0; }
          stepSpring(wSpring, 1, 145, 0.76, dt);
          if (!m.bounced && Math.abs(vSpring.x - m.goal) < 0.35) {
            m.bounced = true;
            bounceS.v += 9.5;
          }
          stepSpring(bounceS, 0, 170, 0.54, dt);
          stepSpring(edgeS, 0, 180, 0.50, dt);
          const u = sat(wSpring.x);
          const weights = m.startWeights.map((wv, j) => mix(wv, j === m.index ? 1 : 0, u));
          stateNow = {
            v: vSpring.x,
            dir: Math.sign(vSpring.v),
            flow: Math.min(1.6, Math.abs(vSpring.v) * 0.19),
            ring: bounceS.x,
            edge: edgeS.x,
            tap: m.index,
            weights
          };
          renderPose(stateNow);
          const settled =
            Math.abs(vSpring.x - m.goal) + Math.abs(vSpring.v) < 0.002 &&
            Math.abs(wSpring.x - 1) + Math.abs(wSpring.v) < 0.002 &&
            Math.abs(bounceS.x) + Math.abs(bounceS.v) < 0.002 &&
            Math.abs(edgeS.x) + Math.abs(edgeS.v) < 0.002;
          if (settled) {
            rest(m.index);
            lastMs = null;
            return;
          }
          if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(step);
        };

        const travel = (idx, repeat = false, fast = false, initVel = 0) => {
          if (idx < 0 || idx >= items.length) return;
          preview = idx;
          if (reduce || typeof requestAnimationFrame !== 'function') {
            stopRaf();
            rest(idx);
            return;
          }
          const same = repeat && Math.abs(idx - stateNow.v) < 0.001;
          const fromScrub = Boolean(fast);
          const dist = idx - stateNow.v;
          targetEdge = 0;
          motion = {
            index: idx,
            goal: idx,
            startWeights: stateNow.weights.slice(),
            bounced: false
          };
          vSpring.x = stateNow.v;
          if (same) {
            vSpring.v = 1.4;
            bounceS.v = 11;
            wSpring.x = 1; wSpring.v = 0;
          } else if (fromScrub) {
            vSpring.v = initVel - edgeS.x * 2.2;
            if (Math.abs(edgeS.x) > 0.02) bounceS.v += Math.abs(edgeS.x) * 8;
            wSpring.x = 0; wSpring.v = 0;
          } else {
            vSpring.v = Math.sign(dist) * Math.min(2.6, 1.1 + 0.45 * Math.abs(dist));
            wSpring.x = 0; wSpring.v = 1.5;
            bounceS.x = 0; bounceS.v = 0;
          }
          wakeTouch();
        };

        const hitIndex = (clientX) => {
          const er = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
          const x = er ? (clientX - er.left - padL) : 0;
          let right = 0;
          for (let j = 0; j < items.length; j++) {
            right += baseW + extraW * (stateNow.weights[j] || 0);
            if (x < right) return j;
            right += btnGap;
          }
          return items.length - 1;
        };

        const clearHoldTimer = () => {
          if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
        };

        const enterScrub = () => {
          clearHoldTimer();
          if (scrubbing) return;
          scrubbing = true;
          motion = null;
          dragV.x = stateNow.v;
          dragV.v = 0;
          wakeTouch();
        };

        const touchDown = (e) => {
          blockClick = false;
          if (e.pointerType === 'mouse') return;
          dragging = true;
          scrubbing = false;
          dragX0 = e.clientX;
          downIdx = hitIndex(e.clientX);
          targetV = vFromClientX(e.clientX);
          targetEdge = 0;
          el.classList.add('is-dragging');
          try { if (el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
          setHot(downIdx);
          clearHoldTimer();
          holdTimer = setTimeout(enterScrub, 110);
        };
        const touchMove = (e) => {
          if (!dragging || e.pointerType === 'mouse') return;
          targetV = vFromClientX(e.clientX);
          targetEdge = edgeFromClientX(e.clientX);
          if (!scrubbing && Math.abs(e.clientX - dragX0) > 5) enterScrub();
          if (scrubbing) wakeTouch();
        };
        const touchUp = (e) => {
          if (!dragging) return;
          clearHoldTimer();
          const wasScrub = scrubbing;
          if (e && typeof e.clientX === 'number') {
            targetV = vFromClientX(e.clientX);
          }
          targetEdge = 0;
          const v = wasScrub ? Math.round(targetV) : downIdx;
          dragging = false;
          scrubbing = false;
          el.classList.remove('is-dragging');
          setHot(-1);
          const target = items[v] && items[v].btn;
          if (target) {
            committed = v;
            blockClick = false;
            target.click();
            blockClick = true;
            travel(v, !wasScrub && Math.abs(v - stateNow.v) < 0.001, wasScrub, wasScrub ? dragV.v * 0.45 : 0);
          }
        };
        const touchCancel = () => {
          if (!dragging) return;
          clearHoldTimer();
          targetEdge = 0;
          dragging = false;
          scrubbing = false;
          el.classList.remove('is-dragging');
          setHot(-1);
          travel(committed, true, true);
        };

        measureTouch();
        rest(committed);

        el.addEventListener('pointerdown', touchDown);
        el.addEventListener('pointermove', touchMove);
        el.addEventListener('pointerup', touchUp);
        el.addEventListener('pointercancel', touchCancel);
        el.addEventListener('click', () => {
          const activeIdx = items.findIndex((x) => x.btn.classList.contains('active'));
          if (activeIdx >= 0) {
            const repeat = activeIdx === committed;
            committed = activeIdx;
            travel(activeIdx, repeat, false);
          }
        });
        el.addEventListener('click', (e) => {
          if (!blockClick) return;
          blockClick = false;
          e.preventDefault(); e.stopPropagation();
        }, true);

        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => { measureTouch(); renderPose(stateNow); });
        }
        window.addEventListener('resize', () => { measureTouch(); renderPose(stateNow); });
        const settingsEl = document.getElementById('settings');
        if (settingsEl && window.MutationObserver) {
          new MutationObserver(() => {
            if (settingsEl.classList.contains('show')) {
              measureTouch();
              renderPose(stateNow);
            } else if (dragging) {
              touchCancel();
            }
          }).observe(settingsEl, { attributes: true, attributeFilter: ['class'] });
        }
        return;
      }
      const SIGMA = 58;          // 邻近感应半径：高斯 σ（px），收小一点，减少隔壁乱晃
      const BULGE = touchMode ? 4 : 6;   // 指针压着的按钮每侧额外鼓出（px）
      const LIFT = touchMode ? 2 : 1;    // 上浮（px）
      const PAD0 = touchMode ? 10.5 : 8.5, PAD1 = PAD0, GAP = touchMode ? 5 : 4;
      const HOLD_MS = 240;        // 离开响应区后胶囊保持展开的停滞时间（ms）
      const EXIT_PAD = 26;        // 响应区：胶囊外扩 26px 内仍算「还在底栏上」
      const HOT_PAD_X = 10, HOT_PAD_Y = 12; // 当前高亮按钮的保持边距（擦边不换）
      let inside = false, px = 0, py = 0, kbFocus = false, focusBtn = null, raf = 0, lastT = 0;
      let leaveTimer = 0, hotEl = null, shownScale = '', restW = 0;
      /* 触控端按住拖动状态：dragging=手指按在选类胶囊上（预览态），松手才提交切换 */
      let dragging = false, dragMoved = false, dragX0 = 0, dragY0 = 0, downBtn = null, blockClick = false;
      let tabsL = 0; /* .sTabs 内容区左缘（视口坐标），把手指位置换算成胶囊内局部坐标 */
      const pillX = { x: 0, v: 0 }, pillW = { x: 0, v: 0 };
      /* 触控端按分辨率放大（--ui-s）：内边距 / 字距跟着 CSS 一起缩放 */
      let uiS = 1;
      const readUiS = () => {
        if (!touchMode) { uiS = 1; return; }
        const gcs = window.getComputedStyle;
        if (typeof gcs !== 'function') return;
        const v = parseFloat(gcs(document.documentElement).getPropertyValue('--ui-s'));
        uiS = (v > 0.5 && v < 2) ? v : 1;
      };

      /* 量每颗文字的自然宽度（JS 驱动后不再用 width:auto 过渡，必须拿到像素值） */
      const measure = () => {
        readUiS();
        items.forEach((it) => {
          if (!it.label) return;
          const w0 = it.label.style.width, m0 = it.label.style.marginLeft;
          it.label.style.width = 'auto';
          it.label.style.marginLeft = '0px';
          const sw = it.label.scrollWidth || 0;
          const rw = (it.label.getBoundingClientRect && it.label.getBoundingClientRect().width) || 0;
          const raw = Math.max(sw, rw);
          it.lw = raw ? Math.ceil(raw + 2) : 0;
          it.label.style.width = w0;
          it.label.style.marginLeft = m0;
        });
      };
      const snap = (s, target) => { s.x = target; s.v = 0; };
      const step = (s, target, k, zeta, dt) => {
        const c = 2 * zeta * Math.sqrt(k);
        s.v += ((target - s.x) * k - c * s.v) * dt;
        s.x += s.v * dt;
      };
      /* 静止展开度：触控端 5 颗按钮常态带文字（open.x=1），PC 端常态收起（open.x=0）。
         2026-12-20 卡顿修复：用弹簧状态直接算「相对静止态的宽度增量」，别再读 el.offsetWidth。 */
      const restOpen = touchMode ? 1 : 0;
      const apply = () => {
        let sum = 0, extraPx = 0;
        const k = touchMode ? uiS : 1;
        items.forEach((it) => {
          const oo = Math.max(0, Math.min(1.1, it.open.x));
          const h = Math.max(0, Math.min(1.08, it.hot.x));
          sum += oo;
          const pad = (PAD0 + (PAD1 - PAD0) * oo + BULGE * h) * k;
          const lw = it.lw * oo;
          /* 原来 apply() 写完 button/pill 内联样式后再读 el.offsetWidth，会强制浏览器
             同步重排（layout thrash）；iPad 上拖动选类胶囊时每帧触发一次，非常卡。
             胶囊宽度 = 各按钮 padding×2 + 图标固有宽 + label 宽 + label margin + gap；
             图标宽 / gap / 静止 padding 都在基线里抵消，只累加相对静止态的增量：
             padding 增量、label 宽增量、margin 增量（BULGE*h 静止为 0，无需减）。 */
          const dOpen = oo - restOpen;
          extraPx += 2 * ((PAD1 - PAD0) * dOpen + BULGE * h) * k + it.lw * dOpen + GAP * dOpen * k;
          const op = Math.max(0, Math.min(1, (oo - 0.22) / 0.5));
          it.btn.style.padding = `0 ${pad.toFixed(2)}px`;
          it.btn.style.translate = `0 ${(-LIFT * h * k).toFixed(2)}px`;
          if (it.label) {
            it.label.style.width = `${lw.toFixed(2)}px`;
            it.label.style.marginLeft = `${(GAP * oo * k).toFixed(2)}px`;
            it.label.style.opacity = op.toFixed(3);
            it.label.style.transform = `translateX(${((1 - Math.min(1, oo)) * -6).toFixed(2)}px)`;
          }
          /* PC 端悬停轻弹微缩放 + 图标缩放（与滑动胶囊配合） */
          it.btn.style.scale = (1 + 0.045 * h).toFixed(4);
          if (it.ic) it.ic.style.transform = `scale(${(1 + 0.14 * h).toFixed(3)})`;
        });
        /* 指示胶囊：位置 / 宽度两根弹簧（见 tick），移动快时横向轻微拉长（液态拉伸感） */
        if (pill) {
          const pw = Math.max(0, pillW.x);
          const stretch = reduce ? 1 : 1 + Math.min(0.12, Math.abs(pillX.v) * 0.00010);
          pill.style.width = pw.toFixed(2) + 'px';
          pill.style.transform = `translate3d(${(pillX.x - pw / 2).toFixed(2)}px, 0, 0) scaleX(${stretch.toFixed(3)})`;
        }
        /* 胶囊整体弹性：平均展开度过冲（>1）时极轻微放大；收起过程不缩，静止时恒为 1 */
        const avg = sum / items.length;
        const sc = (1 + Math.max(0, avg - 1) * 0.14).toFixed(4);
        if (sc !== shownScale) { shownScale = sc; el.style.scale = sc; }
        /* 胶囊展开变宽时，整个底栏（舞台）跟着弹性撑开同样的宽度：
           舞台居中，所以搜索钮向左、引导钮向右各让出 extra/2，胶囊中心不动；
           视觉上仍是「独立圆钮 + 胶囊 + 独立圆钮」三块，但组件层面是一体的，
           两侧按钮永远跟着胶囊走、不会被胶囊盖住（见 setDockExtraFn） */
        const extra = Math.max(0, extraPx);
        if (setDockExtraFn) setDockExtraFn(extra);
      };
      const readRects = () => {
        const er = el.getBoundingClientRect();
        tabsL = er.left + el.clientLeft;
        items.forEach((it) => {
          const r = it.btn.getBoundingClientRect();
          it.l = r.left; it.r = r.right; it.t = r.top; it.b = r.bottom;
          it.cx = r.left + r.width / 2;
        });
      };
      /* PC 端滑动胶囊目标：始终锚定当前选中项（.active），仅在点击切换时平滑滑移过去 */
      const pillTarget = () => {
        const it = items.find((x) => x.btn.classList.contains('active')) || items[0];
        if (!it) return null;
        const w = Math.max(0, it.btn.offsetWidth - 6);
        const cx = it.btn.offsetLeft + it.btn.offsetWidth / 2;
        return { cx, w };
      };
      const updateHot = () => {
        let found = null;
        if (inside) {
          if (touchMode && dragging) {
            /* 触控拖动预览：只看横向位置选最近的按钮（手指上下漂一点也照样跟着走），
               不设「保持区」——滑到哪颗就预览哪颗 */
            let best = Infinity;
            items.forEach((it) => {
              const d = px < it.l ? it.l - px : (px > it.r ? px - it.r : 0);
              const score = d === 0 ? Math.abs(px - it.cx) : 1000 + d;
              if (score < best) { best = score; found = it.btn; }
            });
          } else {
            /* 先看当前高亮是否还在扩大后的保持区里（±10px / ±12px）——在就不换，擦边不跳 */
            const cur = hotEl ? items.find((it) => it.btn === hotEl) : null;
            if (cur && px >= cur.l - HOT_PAD_X && px <= cur.r + HOT_PAD_X &&
                py >= cur.t - HOT_PAD_Y && py <= cur.b + HOT_PAD_Y) {
              found = cur.btn;
            } else {
              let best = Infinity;
              items.forEach((it) => {
                if (px >= it.l - 8 && px <= it.r + 8 && py >= it.t - HOT_PAD_Y && py <= it.b + HOT_PAD_Y) {
                  const d = Math.abs(px - it.cx);
                  if (d < best) { best = d; found = it.btn; }
                }
              });
              if (!found) {
                items.forEach((it) => {
                  const d = Math.abs(px - it.cx);
                  if (d < (it.r - it.l) / 2 + 12 && d < best) { best = d; found = it.btn; }
                });
              }
              /* 停滞：指针暂时滑到按钮外（仍在响应区里）也保持当前这颗展开，
                 直到离开响应区计时结束才一起收起 */
              if (!found && cur) found = cur.btn;
            }
          }
        }
        if (found !== hotEl) {
          if (hotEl) hotEl.classList.remove('is-hot');
          hotEl = found;
          if (hotEl) hotEl.classList.add('is-hot');
        }
      };
      /* 每颗按钮的展开目标：只展开指针压着的那一颗（键盘聚焦同理）。
         只展开一颗时，被展开那颗的中心天然不动（胶囊居中、宽度向两侧各长一半，
         按钮向右长出的那半正好抵消），指针不会从目标按钮上滑走；其余按钮只留小鼓包 */
      const openFor = (it) => (((inside && hotEl === it.btn) || (kbFocus && focusBtn === it.btn)) ? 1 : 0);
      const targetOf = (it) => (inside ? Math.exp(-((px - it.cx) ** 2) / (SIGMA * SIGMA)) : 0);
      const tick = (now) => {
        raf = 0;
        const dt = Math.min(0.032, Math.max(0.001, (now - lastT) / 1000));
        lastT = now;
        updateHot();
        let moving = false;
        items.forEach((it) => {
          const q = targetOf(it);
          const openTarget = openFor(it);
          if (reduce) {
            snap(it.open, openTarget); snap(it.hot, q);
          } else {
            /* 阻尼加重、刚度放低：展开稳而慢一点，只留一点点回弹，不再一碰就窜 */
            step(it.open, openTarget, 130 + 70 * q, 0.82, dt);
            step(it.hot, q, 170, 0.85, dt);
            if (Math.abs(it.open.x - openTarget) + Math.abs(it.open.v) > 0.0016 ||
                Math.abs(it.hot.x - q) + Math.abs(it.hot.v) > 0.0016) moving = true;
          }
        });
        /* 指示胶囊双弹簧：始终停留在选中项，仅在切换分类时平滑滑移过去（带轻微速度拉伸） */
        const pt = pillTarget();
        if (pt) {
          if (reduce) {
            snap(pillX, pt.cx); snap(pillW, pt.w);
          } else {
            step(pillX, pt.cx, 230, 0.78, dt);
            step(pillW, pt.w, 250, 0.82, dt);
            if (Math.abs(pillX.x - pt.cx) + Math.abs(pillX.v) +
                Math.abs(pillW.x - pt.w) + Math.abs(pillW.v) > 0.02) moving = true;
          }
        }
        apply();
        readRects();
        if (moving && !reduce) {
          raf = requestAnimationFrame(tick);
        } else {
          /* 收尾：按到目标值再写一遍并停表，之后只在指针移动 / 进出 / 聚焦 / 缩放时唤醒 */
          items.forEach((it) => { snap(it.open, openFor(it)); snap(it.hot, targetOf(it)); });
          const ptEnd = pillTarget();
          if (ptEnd) { snap(pillX, ptEnd.cx); snap(pillW, ptEnd.w); }
          apply();
          readRects();
          /* 真正收起（指针不在胶囊上、也没键盘聚焦）时才记住静止宽度并通知底栏重算总宽；
             指针压着时静止态是「展开态」，绝不能把展开宽度当成静止宽度，否则底栏会缩回去 */
          if (!inside && !kbFocus) {
            const rw = el.offsetWidth;
            if (rw && Math.abs(rw - restW) > 0.4) { restW = rw; el._restW = rw; if (syncDockFn) syncDockFn(); }
          }
        }
      };
      const wake = () => {
        if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
      };
      measure();
      apply();
      readRects();
      restW = el.offsetWidth || 222;
      el._restW = restW;
      if (pill) { const pt = pillTarget(); if (pt) { snap(pillX, pt.cx); snap(pillW, pt.w); } apply(); }
      /* 底栏里搜索钮展开 / 收起会让选类胶囊整体平移，位置变了要立刻重读矩形，
         否则指针高亮和鼓包还按旧位置算 */
      const searchWrap = document.getElementById('sSearchWrap');
      if (window.ResizeObserver && searchWrap) {
        new ResizeObserver(() => { readRects(); wake(); }).observe(searchWrap);
      }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); apply(); readRects(); wake(); });
      window.addEventListener('resize', () => { measure(); apply(); readRects(); wake(); });
      /* 响应区：胶囊外扩 EXIT_PAD，指针在区内保持展开；出区后停 HOLD_MS 才收起 */
      const nearTabs = () => {
        const r = el.getBoundingClientRect();
        return px >= r.left - EXIT_PAD && px <= r.right + EXIT_PAD &&
               py >= r.top - EXIT_PAD && py <= r.bottom + EXIT_PAD;
      };
      const clearLeave = () => { if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; } };
      const scheduleLeave = () => {
        if (leaveTimer) return;
        leaveTimer = setTimeout(() => {
          leaveTimer = 0;
          if (inside) { inside = false; wake(); }
        }, HOLD_MS);
      };
      const track = (e) => {
        if (e.pointerType === 'touch') return;
        px = e.clientX; py = e.clientY;
        if (e.type === 'pointerenter') {
          /* 指针从搜索钮挪到选类栏上：立刻收起搜索的悬停弹出，别和胶囊展开叠在一起 */
          if (sideL && sideL.classList.contains('is-peek')) sideL.classList.remove('is-peek');
          inside = true; clearLeave(); wake(); return;
        }
        if (!inside) return;
        if (nearTabs()) clearLeave(); else scheduleLeave();
        wake();
      };
      el.addEventListener('pointerenter', track);
      el.addEventListener('pointerleave', track);
      document.addEventListener('pointermove', track);
      el.addEventListener('click', () => { wake(); });
      document.documentElement.addEventListener('mouseleave', () => {
        clearLeave();
        if (inside) { inside = false; wake(); }
      });
      el.addEventListener('focusin', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('.sTabBtn') : null;
        if (b && b.matches(':focus-visible')) { kbFocus = true; focusBtn = b; wake(); }
      });
      el.addEventListener('focusout', () => { if (kbFocus) { kbFocus = false; focusBtn = null; wake(); } });
      /* 面板关掉时指针不一定触发 pointerleave（面板变 opacity:0 + pointer-events:none） */
      const settingsEl = document.getElementById('settings');
      if (settingsEl && window.MutationObserver) {
        new MutationObserver(() => {
          if (settingsEl.classList.contains('show')) {
            measure();
            const pt = pillTarget();
            if (pt) { snap(pillX, pt.cx); snap(pillW, pt.w); }
            apply();
            readRects();
          } else if (inside || kbFocus) {
            clearLeave(); inside = false; kbFocus = false; focusBtn = null;
            wake();
          }
        }).observe(settingsEl, { attributes: true, attributeFilter: ['class'] });
      }
    };
    const tabsEl = document.querySelector('.sTabs');
    if (tabsEl) initTabsSpring(tabsEl, tabBtns);

    /* 底栏舞台尺寸：三块都绝对定位，--dock-w / --dock-h 由这里按实际内容算好写入
       （搜索点击展开时宽度直接取 --dock-w，正好占满整条底栏长度）。
       桌面端胶囊宽度用 min-width 公式算常态值，指针悬停展开中也保持稳定；
       触控端文字常显、没有悬停展开，直接量实际宽度。 */
    const dockEl = document.querySelector('.sDock');
    const syncDockSize = () => {
      if (!dockEl || !tabsEl || !tabBtns.length || typeof getComputedStyle !== 'function') return;
      const cs = getComputedStyle(dockEl);
      const side = parseFloat(cs.getPropertyValue('--side')) || 42;
      const gap = parseFloat(cs.getPropertyValue('--gap')) || 10;
      const touch = TOUCH;
      let tabsW, dockW;
      if (touch) {
        /* 触控端 --side 是 calc(48px * var(--ui-s))，parseFloat 读不出像素值；
           选类胶囊高 = --side，直接量它的高度（不能用搜索框宽度：搜索收起时
           ResizeObserver 会在过渡中途触发，量到的是正在变小的长条宽度，
           --dock-w 会被算成两倍大、整条底栏向左跳一下）；
           选类胶囊宽度取「静止宽度」_restW（见 initTabsSpring），避免按住鼓包时把底栏一起撑大 */
        const guideEl = dockEl.querySelector('.sGuide');
        const sidePx = tabsEl.offsetHeight || 42; /* 布局高，不受搜索展开时 .sTabs scale(.9) 影响 */
        const gapPx = parseFloat(cs.columnGap) || 10;
        tabsW = tabsEl._restW || tabsEl.offsetWidth;
        const guideW = (guideEl && guideEl.offsetWidth) || sidePx;
        dockW = sidePx + gapPx + tabsW + gapPx + guideW;
      } else {
        const tcs = getComputedStyle(tabsEl);
        const pad = (parseFloat(tcs.paddingLeft) || 0) + (parseFloat(tcs.paddingRight) || 0)
          + (parseFloat(tcs.borderLeftWidth) || 0) + (parseFloat(tcs.borderRightWidth) || 0);
        const bgap = parseFloat(tcs.columnGap) || 0;
        const minw = parseFloat(getComputedStyle(tabBtns[0]).minWidth) || side;
        tabsW = pad + tabBtns.length * minw + (tabBtns.length - 1) * bgap;
        dockW = side * 2 + gap * 2 + tabsW;
      }
      dockBaseW = dockW;
      /* 底栏实际宽度 = 静止宽度 + 胶囊当前鼓包/展开多出来的宽度（与弹簧逐帧同步） */
      const ex = (tabsEl._restW && tabsEl.offsetWidth > tabsEl._restW) ? tabsEl.offsetWidth - tabsEl._restW : 0;
      dockEl.style.setProperty('--dock-w', (dockBaseW + ex).toFixed(1) + 'px');
      if (tabsEl.offsetHeight) dockEl.style.setProperty('--dock-h', tabsEl.offsetHeight + 'px');
    };
    setDockExtraFn = (extra) => {
      if (!dockEl || !dockBaseW) return;
      dockEl.style.setProperty('--dock-w', (dockBaseW + Math.max(0, extra || 0)).toFixed(1) + 'px');
    };
    syncDockFn = syncDockSize;
    syncDockSize();
    /* 三块内容任何一块尺寸变了（字体加载完、缩放变化、文字宽度变化）都重算底栏总宽 */
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => syncDockSize());
      [tabsEl, dockEl.querySelector('.sSearch'), dockEl.querySelector('.sGuide')].forEach((n) => { if (n) ro.observe(n); });
    }
    window.addEventListener('resize', syncDockSize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncDockSize);

    /* ===== 搜索弹簧（桌面 + 触控同一套物理，2026-12-19）=====
       底栏五颗选类按钮的展开 / 高亮是弹簧（k 130~200 / 阻尼 0.82~0.85），搜索原来却靠
       CSS 的 width / left .3s cubic-bezier(.34,1.4,.5,1) 固定曲线——桌面端看着比别的
       按钮「窜得快」，触控端圆钮也没有按下弹性。这里两端都改成弹簧逐帧驱动：
       - 桌面端：悬停圆钮向左弹出短框（42 → 96，右缘钉住）、点击展开长条（→ --dock-w）、
         再点 / Esc / 失焦收回；悬停时图标放大 1.12 + 整体上浮 1px（同选类按钮的 hot 态）；
       - 触控端：按住圆钮向右拉 1:1 跟手、松手提交展开；展开后按住放大镜向左拖收窄；
         点按时圆钮 / 图标弹性放大，展开 / 收起瞬间有回弹脉冲。
       两端都保留 prefers-reduced-motion 降级。 */
    const searchEl = dockEl ? dockEl.querySelector('.sSearch') : null;
    if (searchEl && HOVER) {
      /* ===== 桌面端搜索弹簧 ===== */
      const searchToggle = searchEl.querySelector('.sSearchToggle');
      const searchIcon = searchEl.querySelector('.sSearchIcon');
      const searchReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const spW = { x: 0, v: 0 };      /* 搜索框当前宽度（px） */
      const spL = { x: 0, v: 0 };      /* 左缘（悬停短框向左弹出时为负；长条为 0） */
      const spHot = { x: 0, v: 0 };    /* 悬停高亮弹性 0~1 */
      let spRaf = 0, spLast = 0;
      /* 定步长子步积分：低帧率 / 掉帧时手感和 60/120Hz 一致（同触控端） */
      const spStep = (s, target, k, zeta, dt) => {
        const c = 2 * zeta * Math.sqrt(k);
        let left = dt;
        while (left > 0.0001) {
          const h = Math.min(0.004, left);
          s.v += ((target - s.x) * k - c * s.v) * h;
          s.x += s.v * h;
          left -= h;
        }
      };
      const spSide = () => searchEl.offsetHeight || 42;
      const spPop = () => {
        const gcs = window.getComputedStyle;
        if (typeof gcs !== 'function') return 96;
        const v = parseFloat(gcs(searchEl).getPropertyValue('--pop'));
        return v > 20 ? v : 96;
      };
      const spDockW = () => {
        const v = dockEl ? parseFloat(dockEl.style.getPropertyValue('--dock-w')) : 0;
        return v > 0 ? v : 0;
      };
      /* 悬停 / 键盘焦点 / 指针停滞（is-peek）时显示向左弹出的短框 */
      const spPeek = () => {
        if (searchEl.classList.contains('expanded')) return false;
        if (searchEl.matches(':hover')) return true;
        if (searchEl.classList.contains('is-peek')) return true;
        if (searchToggle && searchToggle.matches(':focus-visible')) return true;
        return false;
      };
      const spTarget = () => {
        const side = spSide();
        if (searchEl.classList.contains('expanded')) return { w: Math.max(side, spDockW()), l: 0, hot: 0 };
        if (spPeek()) { const w = Math.max(side, spPop()); return { w, l: side - w, hot: 1 }; }
        return { w: side, l: 0, hot: 0 };
      };
      const spApply = () => {
        const side = spSide();
        const w = Math.max(side * 0.9, spW.x || side);
        searchEl.style.width = w.toFixed(2) + 'px';
        searchEl.style.left = spL.x.toFixed(2) + 'px';
        const h = Math.max(0, Math.min(1.1, spHot.x));
        if (searchIcon) searchIcon.style.transform = `scale(${(1 + 0.12 * h).toFixed(3)})`;
        searchEl.style.translate = `0 ${(-1 * h).toFixed(2)}px`;
      };
      const spTick = (now) => {
        spRaf = 0;
        const dt = Math.min(0.032, Math.max(0.001, (now - spLast) / 1000));
        spLast = now;
        const tg = spTarget();
        const expanded = searchEl.classList.contains('expanded');
        let moving = false;
        if (searchReduce) {
          spW.x = tg.w; spW.v = 0; spL.x = tg.l; spL.v = 0; spHot.x = tg.hot; spHot.v = 0;
        } else {
          /* 展开 / 收起：k 150、阻尼 0.82（柔和带一点回弹，和选类按钮的 130~200 / 0.82 同档）；
             悬停短框：k 190、阻尼 0.86（响应快一点但仍柔） */
          const k = expanded ? 150 : 190, zeta = expanded ? 0.82 : 0.86;
          spStep(spW, tg.w, k, zeta, dt);
          spStep(spL, tg.l, k, zeta, dt);
          spStep(spHot, tg.hot, 170, 0.85, dt);
          moving = Math.abs(spW.x - tg.w) + Math.abs(spW.v) > 0.25 ||
                   Math.abs(spL.x - tg.l) + Math.abs(spL.v) > 0.25 ||
                   Math.abs(spHot.x - tg.hot) + Math.abs(spHot.v) > 0.004;
        }
        spApply();
        if (moving) {
          spRaf = requestAnimationFrame(spTick);
        } else {
          spW.x = tg.w; spW.v = 0; spL.x = tg.l; spL.v = 0; spHot.x = tg.hot; spHot.v = 0;
          spApply();
        }
      };
      const spWake = () => {
        if (!spRaf) { spLast = performance.now(); spRaf = requestAnimationFrame(spTick); }
      };
      /* 初始值取当前布局（启动瞬间可能正好悬停 / 展开） */
      spW.x = searchEl.offsetWidth || spSide();
      spL.x = searchEl.offsetLeft || 0;
      spHot.x = spPeek() ? 1 : 0;
      spApply();
      /* 展开 / 收起 / is-peek 增删（bindStickyHover 的 240ms 停滞）都改 class → 唤醒弹簧；
         指针进出、键盘焦点切换同理 */
      if (window.MutationObserver) {
        new MutationObserver(spWake).observe(searchEl, { attributes: true, attributeFilter: ['class'] });
      }
      searchEl.addEventListener('pointerenter', spWake);
      searchEl.addEventListener('pointerleave', spWake);
      searchEl.addEventListener('focusin', spWake);
      searchEl.addEventListener('focusout', spWake);
      window.addEventListener('resize', spWake);
    } else if (searchEl && window.matchMedia) {
      /* ===== 触控端搜索弹簧 / 跟手拖动 ===== */
      const searchToggle = searchEl.querySelector('.sSearchToggle');
      const searchIcon = searchEl.querySelector('.sSearchIcon');
      const searchInput = searchEl.querySelector('#settingsSearch');
      const settingsPanel = document.getElementById('settings');
      const searchBoxEl = document.getElementById('settingsBox');
      const searchReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const spW = { x: 0, v: 0 };      /* 搜索框当前宽度（px） */
      const spPress = { x: 0, v: 0 };  /* 按下弹性 0~1 */
      const spPulse = { x: 0, v: 0 };  /* 展开 / 收起脉冲（欠阻尼回弹；展开为正、收起为负 = 先缩再弹回） */
      let spRaf = 0, spLast = 0, pressed = false;
      let spExpanded = searchEl.classList.contains('expanded');
      /* 跟手拖动：按住搜索圆钮向右拉 → 搜索条按手指位移 1:1 变宽（像把胶囊拉开），
         松手再决定展开 / 回弹；展开后按住放大镜向左拖 → 按手指位移实时收窄，松手决定收起 / 弹回。
         不拖动（普通点按）仍走原生 click，键盘 / 辅助功能不受影响 */
      let pullId = null, pullMode = '', pullX0 = 0, pullW0 = 0, pullDx = 0, pullMoved = false, spBlockClick = false;
      /* 定步长子步积分：半隐式欧拉在 dt 大（低帧率 / 卡顿）时数值阻尼会把过冲吃光，
         子步到 4ms 后 60Hz 与 120Hz 屏上的弹性手感一致 */
      const spStep = (s, target, k, zeta, dt) => {
        const c = 2 * zeta * Math.sqrt(k);
        let left = dt;
        while (left > 0.0001) {
          const h = Math.min(0.004, left);
          s.v += ((target - s.x) * k - c * s.v) * h;
          s.x += s.v * h;
          left -= h;
        }
      };
      const spUiS = () => {
        const gcs = window.getComputedStyle;
        if (typeof gcs !== 'function') return 1;
        const v = parseFloat(gcs(document.documentElement).getPropertyValue('--ui-s'));
        return (v > 0.5 && v < 2) ? v : 1;
      };
      /* 圆钮直径 = 搜索框布局高度（宽度在弹簧里变，高度恒为 --side） */
      const spSide = () => searchEl.offsetHeight || 42;
      const spDockW = () => {
        const v = dockEl ? parseFloat(dockEl.style.getPropertyValue('--dock-w')) : 0;
        return v > 0 ? v : 0;
      };
      const spApply = () => {
        const expanded = searchEl.classList.contains('expanded');
        const side = spSide();
        /* 下限 0.82：收起时允许圆钮明显缩过头再弹回（Q 弹收拢，不是硬停） */
        const w = Math.max(side * 0.82, spW.x || side);
        searchEl.style.width = w.toFixed(2) + 'px';
        const pr = Math.max(0, Math.min(1.18, spPress.x));
        const pu = Math.max(-0.95, Math.min(1.15, spPulse.x));
        /* 按下放大只在「圆钮」上做：被拉开一点后逐渐收回到 1；
           展开瞬间搜索条纵向也带轻微弹性呼吸，收起脉冲为负 → 圆钮先捏扁再弹回 */
        const roundness = expanded ? 0 : Math.max(0, 1 - Math.max(0, w - side) / (side * 0.55));
        const sx = 1 + 0.11 * pr * roundness + 0.08 * pu * roundness;
        const sy = sx + 0.045 * pu * (1 - roundness);
        searchEl.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
        searchEl.style.translate = `0 ${(-2.5 * pr * roundness * spUiS()).toFixed(2)}px`;
        if (searchIcon) {
          searchIcon.style.transform = `scale(${(1 + 0.22 * pr + 0.22 * pu).toFixed(3)})`;
        }
      };
      const spTick = (now) => {
        spRaf = 0;
        const dt = Math.min(0.032, Math.max(0.001, (now - spLast) / 1000));
        spLast = now;
        const expanded = searchEl.classList.contains('expanded');
        const pulling = !!pullMode;
        const side = spSide();
        const targetW = expanded ? Math.max(side, spDockW()) : side;
        const targetPress = pressed ? 1 : 0;
        let moving = false;
        if (searchReduce) {
          if (!pulling) { spW.x = targetW; spW.v = 0; }
          spPress.x = targetPress; spPress.v = 0;
          spPulse.x = 0; spPulse.v = 0;
        } else {
          /* 拖动跟手期间宽度由指针位移直接写（不经过弹簧），松手后才由弹簧接手 */
          if (!pulling) {
            /* 展开：k 270、阻尼 0.58 → 过冲约 10.5% 再回落（Q 弹有力）；
               收起：k 240、阻尼 0.62 → 明显缩过头再弹回圆钮 */
            spStep(spW, targetW, expanded ? 270 : 240, expanded ? 0.58 : 0.62, dt);
            /* 上限只用于展开过冲；收起时 targetW 是圆钮宽度，若也套这个上限会把长条一帧截成 110px（硬跳） */
            if (expanded && spW.x > targetW + side * 1.15) { spW.x = targetW + side * 1.15; spW.v = 0; }
            if (!expanded && spW.x < side * 0.82) { spW.x = side * 0.82; spW.v = 0; }
            moving = Math.abs(spW.x - targetW) + Math.abs(spW.v) > 0.08;
          }
          /* 按下与展开脉冲：降阻尼增强 Q 弹回弹 */
          spStep(spPress, targetPress, 380, 0.56, dt);
          spStep(spPulse, 0, 210, 0.46, dt);
          moving = moving ||
                   Math.abs(spPress.x - targetPress) + Math.abs(spPress.v) > 0.002 ||
                   Math.abs(spPulse.x) + Math.abs(spPulse.v) > 0.002;
        }
        spApply();
        if (moving) {
          spRaf = requestAnimationFrame(spTick);
        } else {
          /* 收尾：按到目标值停表；收起后清掉内联宽 / 缩放，交还 CSS 的圆钮尺寸。
             手指还按着拖动时不能清（宽度正由手指控制） */
          if (!pulling) { spW.x = targetW; spW.v = 0; }
          spPress.x = targetPress; spPress.v = 0;
          spPulse.x = 0; spPulse.v = 0;
          spApply();
          if (!expanded && !pulling) {
            searchEl.style.width = '';
            searchEl.style.scale = '';
            searchEl.style.translate = '';
            if (searchIcon) searchIcon.style.transform = '';
          }
        }
      };
      const spWake = () => {
        if (!spRaf) { spLast = performance.now(); spRaf = requestAnimationFrame(spTick); }
      };
      spW.x = spSide();
      spApply();
      /* 展开 / 收起（点击圆钮、Esc、关闭面板、切换分类都会改 expanded 类）→ 唤醒弹簧；
         展开瞬间给放大镜一记脉冲；收起瞬间给一记反向脉冲（圆钮先被捏扁一点再弹回）。
         在微任务里先把当前宽度写成内联，避免 CSS 的 width: var(--dock-w) 抢在 rAF 之前画出一帧跳变 */
      if (window.MutationObserver) {
        new MutationObserver(() => {
          const ex = searchEl.classList.contains('expanded');
          if (ex === spExpanded) return;
          spExpanded = ex;
          if (ex) {
            searchEl.style.width = Math.max(spSide() * 0.9, spW.x || spSide()).toFixed(2) + 'px';
            if (!searchReduce) { spPulse.x = 1; spPulse.v = 0; }
          } else if (!searchReduce) {
            spPulse.x = -0.85; spPulse.v = 0;
          }
          spWake();
        }).observe(searchEl, { attributes: true, attributeFilter: ['class'] });
      }
      /* 拖动手势处理完要拦掉随后到达的原生 click（否则展开 / 收起会被触发两次）；
         400ms 后自动放开，避免某次手势没派发 click 时把下一次点击误吞 */
      const spBlock = () => {
        spBlockClick = true;
        setTimeout(() => { spBlockClick = false; }, 400);
      };
      searchEl.addEventListener('click', (e) => {
        if (!spBlockClick) return;
        spBlockClick = false;
        e.preventDefault(); e.stopPropagation();
      }, true);
      const pullDown = (e) => {
        if (e.pointerType === 'mouse') return;
        const expanded = searchEl.classList.contains('expanded');
        const onToggle = e.target && e.target.closest && e.target.closest('.sSearchToggle');
        if (expanded) {
          /* 展开后只有按到放大镜才参与拖收；输入框里选字 / 打字不碰；
             有输入内容时不支持拖收（保留原生点击「聚焦」语义） */
          if (!onToggle) return;
          if (searchInput && searchInput.value) return;
          pullMode = 'close';
        } else {
          pullMode = 'open';
        }
        pullId = e.pointerId;
        pullX0 = e.clientX;
        pullW0 = spW.x || spSide();
        pullDx = 0; pullMoved = false;
        spBlockClick = false;
        pressed = true;
        spWake();
      };
      const pullMove = (e) => {
        if (!pullMode || pullId !== e.pointerId) return;
        if (e.pointerType === 'mouse') return;
        const dx = e.clientX - pullX0;
        pullDx = dx;
        if (!pullMoved) {
          if (Math.abs(dx) < 6) return;
          pullMoved = true;
          try { searchEl.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        }
        const side = spSide();
        if (pullMode === 'open') {
          /* 向右拉 1:1 跟手；向左拉只给一点橡皮筋阻力（提示可以取消） */
          const maxW = spDockW() || (side + dx);
          spW.x = dx >= 0 ? Math.min(maxW, side + dx) : Math.max(side * 0.94, side + dx * 0.22);
          /* 拉开一点就先把选类胶囊 / 引导让出去（和展开态一致），免得长条压着它们 */
          if (settingsPanel) {
            if (searchBoxEl) {
              if (dx > 8) searchBoxEl.classList.add('search-open');
              else if (dx < 4) searchBoxEl.classList.remove('search-open');
            }
          }
        } else {
          /* 展开后按住放大镜向左拖：1:1 收窄；向右拖给阻力 */
          spW.x = dx <= 0 ? Math.max(side, pullW0 + dx)
                          : Math.min(pullW0 + dx * 0.22, pullW0 + side * 0.2);
        }
        spW.v = 0;
        spApply();
        spWake();
      };
      const pullEnd = (e) => {
        if (!pullMode || pullId !== e.pointerId) return;
        const mode = pullMode;
        const moved = pullMoved;
        const dx = pullDx;
        pullId = null; pullMode = ''; pullMoved = false;
        pressed = false;
        if (!moved) {
          /* 没拖动 = 普通点按，交给原生 click 展开 / 收起 */
          spWake();
          return;
        }
        if (mode === 'open') {
          if (dx >= -12) {
            /* 松手时已经拉开过：直接提交展开（复用 toggle 的展开逻辑：加 expanded / search-open / 聚焦输入框） */
            if (searchToggle) searchToggle.click();
            spBlock();
          } else {
            /* 向左拖回取消：让出状态还原，弹簧收回圆钮 */
            if (searchBoxEl) searchBoxEl.classList.remove('search-open');
            spBlock();
          }
        } else {
          const closing = dx <= -36 || spW.x < pullW0 * 0.62;
          if (closing) {
            /* 拖得够远：提交收起（复用 toggle 收起逻辑：清空 / 失焦 / 移除 expanded） */
            if (searchToggle) searchToggle.click();
            spBlock();
          } else {
            /* 没拖够：松手弹回展开长度 */
            spBlock();
          }
        }
        spWake();
      };
      const pullCancel = (e) => {
        if (!pullMode || pullId !== e.pointerId) return;
        const mode = pullMode;
        pullId = null; pullMode = ''; pullMoved = false;
        pressed = false;
        if (mode === 'open' && searchBoxEl && !searchEl.classList.contains('expanded')) {
          searchBoxEl.classList.remove('search-open');
        }
        spWake();
      };
      searchEl.addEventListener('pointerdown', pullDown);
      window.addEventListener('pointermove', pullMove);
      window.addEventListener('pointerup', pullEnd);
      window.addEventListener('pointercancel', pullCancel);
      /* 面板关闭时指针不一定回到搜索框上，统一复位按下 / 拖动状态 */
      if (settingsPanel && window.MutationObserver) {
        new MutationObserver(() => {
          if (!settingsPanel.classList.contains('show') && (pressed || pullMode)) {
            pressed = false; pullId = null; pullMode = ''; pullMoved = false;
            spWake();
          }
        }).observe(settingsPanel, { attributes: true, attributeFilter: ['class'] });
      }
      window.addEventListener('resize', () => {
        if (!searchEl.classList.contains('expanded')) { spW.x = spSide(); spW.v = 0; spApply(); }
        else spWake();
      });
    }
  }

  function refreshSettings() {
    applyBg(); applyFont(); syncSize(); buildBgGrid(); buildFonts();
    $('#swDate').checked = !!state.settings.showDate;
    $('#swYear').checked = !!state.settings.showYear;
    $('#swMonthDay').checked = !!state.settings.showMonthDay;
    $('#swWeekday').checked = !!state.settings.showWeekday;
    $('#swFlip').checked = !!state.settings.flip;
    if ($('#swClockGlass')) $('#swClockGlass').checked = !!state.settings.clockGlass;
    applyClockGlass();
    if ($('#swSegGhost')) $('#swSegGhost').checked = state.settings.segGhost !== false;
    if ($('#swMotto')) $('#swMotto').checked = !!state.settings.showMotto;
    if ($('#swCountdown')) $('#swCountdown').checked = state.settings.showCountdown !== false;
    if ($('#swSound')) $('#swSound').checked = !!state.settings.soundEnabled;
    if ($('#swAutoBreak')) $('#swAutoBreak').checked = !!state.settings.pomoAutoBreak;
    if ($('#swTotalMin')) {
      $('#swTotalMin').checked = state.settings.pomoTimeStyle === 'totalMinutes'
        && state.settings.swTimeStyle === 'totalMinutes';
    }
    paintPomoInputs();

    if ($('#targetTitleInput')) $('#targetTitleInput').value = state.settings.targetTitle || '目标';
    if ($('#targetDateInput')) $('#targetDateInput').value = state.settings.targetDate || '';
    if (state.settings.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(state.settings.targetDate)) {
      const parts = state.settings.targetDate.split('-');
      if ($('#dpYearInput')) $('#dpYearInput').value = parts[0];
      if ($('#dpMonthInput')) $('#dpMonthInput').value = parseInt(parts[1], 10);
      if ($('#dpDayInput')) $('#dpDayInput').value = parseInt(parts[2], 10);
    }

    $('#dateSizeRange').value = state.settings.dateSize || 22;
    const spNum = Math.round((state.settings.dateSpacing === undefined ? 0.22 : state.settings.dateSpacing) * 100);
    $('#dateSpacingRange').value = spNum;
    if ($('#dateSpacingVal')) $('#dateSpacingVal').textContent = spNum;
    $('#todoSizeRange').value = state.settings.todoSize || 14;
    $('#todoSizeVal').textContent = state.settings.todoSize || 14;
    applyTapFx();
    applyCountdownPos();
    if (paintAllRanges) paintAllRanges();

    const to = state.settings.todoOpacity !== undefined ? state.settings.todoOpacity : 0.6;
    $('#todoOpacityRange').value = Math.round(to * 100);
    $('#todoOpacityVal').textContent = Math.round(to * 100) + '%';

    const dim = U.clamp(state.settings.dim, 0, 1, 0.62);
    const dimRange = $('#dimRange');
    if (dimRange) dimRange.value = Math.round(dim * 100);
    if ($('#dimVal')) $('#dimVal').textContent = Math.round(dim * 100) + '%';

    const blur = U.clamp(state.settings.bgBlur, 0, 20, 0);
    if ($('#blurRange')) $('#blurRange').value = blurPxToPct(blur);
    if ($('#blurVal')) $('#blurVal').textContent = blurPxToPct(blur) + '%';
    applyBgBlur();

    syncSecStyleButtons();
    applySecStyle(); applyFlip();
    // v1.11.1：所有滑块按当前值重绘填充比例（程序化赋值不会触发 input）
    paintAllRanges();
    const swFx = $('#swScreenFx');
    if (swFx) swFx.checked = !!state.settings.screenFx;
    /* 白噪音功能开关：状态在 StudyAmbient 里（localStorage 键独立），
       打开设置时同步一次，避免面板重建后与真实状态脱节 */
    const swNoise = $('#swNoiseFeature');
    if (swNoise && window.StudyAmbient) {
      swNoise.checked = !!window.StudyAmbient.getState().uiEnabled;
    }
    /* 面板重建后混音台也要对齐（分类 / 子选项 / 载入态都在这一份状态里） */
    if (ambientSync) ambientSync();
    renderRemind('L'); renderRemind('R');
    applyDate(); applyMottoSetting(); updateVisibility(); updateDbHint();
    applyScreenFx();
    /* v2.4.2（辰笺）：版本号集中到「设置 → 关于」，取 util.js 的 VERSION 避免手改对不上 */
    const verEl = $('#aboutVer');
    if (verEl && U.VERSION) verEl.textContent = 'v' + U.VERSION;
    applyAboutIcon();
  }

  /* 关于页图标跟随系统深浅动态切换：深色 → 图标 1（墨夜），浅色 → 图标 2（素笺）。
     主界面本身固定深色，但系统切浅色时关于页图标要跟着换（运行中实时响应）。 */
  const ABOUT_ICON_DARK = 'assets/icons/app-icon-192.png';
  const ABOUT_ICON_LIGHT = 'assets/icons/app-icon-light-192.png';
  function applyAboutIcon() {
    const img = document.querySelector('.abLogo');
    if (!img) return;
    let light = false;
    try { light = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches); } catch (e) {}
    const want = light ? ABOUT_ICON_LIGHT : ABOUT_ICON_DARK;
    if (img.getAttribute('src') !== want) img.setAttribute('src', want);
  }
  function initAboutIcon() {
    applyAboutIcon();
    try {
      const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)');
      if (!mq) return;
      if (mq.addEventListener) mq.addEventListener('change', applyAboutIcon);
      else if (mq.addListener) mq.addListener(applyAboutIcon);
    } catch (e) { /* 老环境无 matchMedia 时保持默认深色图标 */ }
  }

  function openSettings() {
    refreshSettings();
    applyTitleTone();
    /* 白噪音浮窗层级高于设置面板，打开设置前先收起，免得两块叠在一起 */
    const ambPanel = $('#ambientPanel');
    if (ambPanel) ambPanel.classList.remove('show');
    /* 打开设置就是个用户手势，顺手把白噪音缓冲在后台建好 */
    try {
      if (window.StudyAmbient && StudyAmbient.getState().uiEnabled) StudyAmbient.warmBuffers();
    } catch (e) { /* 忽略 */ }
    /* 番茄钟 / 正计时下打开设置直接进「专注」板块（要调的就是时长）；
       时钟模式保持原有行为，不动分类 */
    const m = state.settings.mode;
    if (m === 'pomodoro' || m === 'stopwatch') {
      const focusTab = document.querySelector('.sTabBtn[data-tab="focus"]');
      if (focusTab && !focusTab.classList.contains('active')) focusTab.click();
    }
    settingsEl.classList.add('show');
  }
  function closeSettings() {
    settingsEl.classList.remove('show');
    closeFontDetail();
    closeBgDetail();
    resetSettingsSearch();
    const dpPopover = $('#datePickerPopover');
    if (dpPopover) dpPopover.classList.remove('show');
  }

  /* ===== 待办 ===== */
  const typingLock = { L: false, R: false };
  function getTodos(side) { return state.todos[side] || []; }

  function renderRemind(side) {
    const rem = side === 'L' ? remindL : remindR;
    /* v2.2.0：左右两侧各管各的，不再「只显示选中一侧」——
       左栏对应主界面左侧、右栏对应右侧，两边都有内容就两边都显示 */
    const list = getTodos(side);
    rem.style.fontSize = (state.settings.todoSize || 14) + 'px';
    rem.innerHTML = '';
    if (!list.length) { rem.classList.remove('show'); return; }
    const label = document.createElement('div');
    label.className = 'rmLabel'; label.textContent = '今日待办';
    rem.appendChild(label);
    const op = state.settings.todoOpacity !== undefined ? state.settings.todoOpacity : 0.6;
    list.forEach((t) => {
      const line = document.createElement('div');
      line.className = 'rmLine' + (t.done ? ' done' : '');
      line.style.opacity = op;
      line.textContent = (t.done ? '✓ ' : '• ') + t.text;
      rem.appendChild(line);
    });
    rem.classList.add('show');
  }

  /* ===== 统一待办新增弹窗（v2.3.0）=====
     两栏各自的输入框删掉了：一个入口、一个弹窗，位置在弹窗里选。
     弹窗记着上次放的那一侧（settings.todoDefaultSide），下次预选同一侧。 */
  let todoAddSide = 'L';
  let lastDeletedTodo = null;
  let lastAddedTodo = null;
  let lastToggledTodo = null;
  function deleteTodo(side, idx) {
    const list = state.todos[side];
    if (!list || !list[idx]) return;
    lastDeletedTodo = { side, idx, item: list[idx] };
    list.splice(idx, 1);
    saveTodos(); renderTodos();
  }
  function undoDeleteTodo() {
    if (!lastDeletedTodo) return;
    const { side, idx, item } = lastDeletedTodo;
    if (!state.todos[side]) state.todos[side] = [];
    const targetIdx = Math.min(Math.max(0, idx), state.todos[side].length);
    state.todos[side].splice(targetIdx, 0, item);
    lastDeletedTodo = null;
    lastAddedTodo = { side, idx: targetIdx };
    saveTodos(); renderTodos();
  }
  function updateTodoUndoButtons() {
    const show = Boolean(lastDeletedTodo);
    const stBtn = $('#stTodoUndo');
    const lBtn = $('#todoUndoL');
    const rBtn = $('#todoUndoR');
    if (stBtn) stBtn.style.display = show ? '' : 'none';
    if (lBtn) lBtn.style.display = (show && lastDeletedTodo.side === 'L') ? '' : 'none';
    if (rBtn) rBtn.style.display = (show && lastDeletedTodo.side === 'R') ? '' : 'none';
  }
  function todoSideOf() {
    if (todoAddSide === 'L' || todoAddSide === 'R') return todoAddSide;
    return state.settings.todoDefaultSide === 'R' ? 'R' : 'L';
  }
  function paintTodoSide() {
    const side = todoSideOf();
    document.querySelectorAll('#todoAddSideOpts .sideOpt, #stAgSideOpts .sideOpt').forEach((b) => {
      b.classList.toggle('active', b.dataset.todoSide === side);
    });
  }
  function openTodoAdd(side) {
    const box = $('#todoAddBox');
    if (!box) return;
    todoAddSide = (side === 'L' || side === 'R') ? side : todoSideOf();
    paintTodoSide();
    box.classList.add('show');
    box.setAttribute('aria-hidden', 'false');
    const inp = $('#todoAddInput');
    if (inp) {
      inp.value = '';
      /* 面板刚弹出来时输入框还没完成布局，等一帧再聚焦，iOS 上才弹得出键盘 */
      setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
    }
    /* 主界面左上面板是 hover 展开的：弹窗期间别让它收回去 */
    typingLock.L = true; typingLock.R = true;
  }
  function closeTodoAdd() {
    const box = $('#todoAddBox');
    if (!box || !box.classList.contains('show')) return;
    box.classList.remove('show');
    box.setAttribute('aria-hidden', 'true');
    typingLock.L = false; typingLock.R = false;
    /* 主界面：面板恢复「鼠标移开就收起」的行为，指针早就不在了，直接收 */
    ['L', 'R'].forEach((k) => {
      const zone = k === 'L' ? zoneL : zoneR;
      if (zone && !TOUCH) hidePanel(zone);
    });
  }
  function submitTodoAdd() {
    const inp = $('#todoAddInput');
    const okBtn = $('#todoAddOk');
    const text = (inp && inp.value || '').trim();
    if (!text) {
      if (inp) {
        inp.classList.remove('is-nudge');
        void inp.offsetWidth;
        inp.classList.add('is-nudge');
        inp.focus();
      }
      return false;
    }
    const side = todoSideOf();
    if (!state.todos[side]) state.todos[side] = [];
    state.todos[side].push({ text: text, done: false });
    lastAddedTodo = { side, idx: state.todos[side].length - 1 };
    if (okBtn) {
      okBtn.classList.remove('is-spin');
      void okBtn.offsetWidth;
      okBtn.classList.add('is-spin');
      setTimeout(() => okBtn.classList.remove('is-spin'), 260);
    }
    /* 记住这次的选择 —— 下次打开弹窗就预选这一侧 */
    state.settings.todoDefaultSide = side;
    saveTodos(); saveSettings(); renderTodos();
    /* 统一微光反馈：落在「刚加进去的那一条」上，视线自然跟过去 */
    if (window.TapPulse) {
      const landed = document.querySelector(
        '#stTodoList' + side + ' .stTodoItem:last-child') || $('#stTodoAddOpen');
      if (landed) window.TapPulse.fireAt(landed);
    }
    if (inp) inp.value = '';
    closeTodoAdd();
    return true;
  }

  /* 跨区迁移：一条待办换到另一侧，成功后在它落下的位置亮一下 */
  function moveTodo(from, idx) {
    const to = from === 'L' ? 'R' : 'L';
    const item = state.todos[from] && state.todos[from][idx];
    if (!item) return;
    state.todos[from].splice(idx, 1);
    if (!state.todos[to]) state.todos[to] = [];
    state.todos[to].push(item);
    saveTodos(); renderTodos();
    if (window.TapPulse) {
      const landed = document.querySelector(
        '#stTodoList' + to + ' .stTodoItem:last-child') || $('#todoList' + to);
      if (landed) window.TapPulse.fireAt(landed);
    }
  }

  /* 设置面板内的待办管理（v2.3.0）：两栏只负责「看 / 勾 / 删 / 迁移」，
     新增统一走上面的弹窗；两栏都空的时候整块收起，只留一个空状态入口。 */
  function renderSetTodos() {
    const cols = $('#stTodoCols');
    if (!cols) return;
    let total = 0;
    ['L', 'R'].forEach((side) => {
      const list = getTodos(side);
      const left = side === 'L';
      const box = left ? $('#stTodoListL') : $('#stTodoListR');
      const cnt = left ? $('#todoCntSetL') : $('#todoCntSetR');
      const undone = list.filter((t) => !t.done).length;
      total += undone;
      if (cnt) cnt.textContent = undone;
      if (!box) return;
      box.innerHTML = '';
      list.forEach((t, idx) => {
        const row = document.createElement('div');
        const isNew = lastAddedTodo && lastAddedTodo.side === side && lastAddedTodo.idx === idx;
        row.className = 'stTodoItem' + (t.done ? ' done' : '') + (isNew ? ' is-enter' : '');
        const ck = document.createElement('span');
        const isPop = lastToggledTodo && lastToggledTodo.side === side && lastToggledTodo.idx === idx;
        ck.className = 'ck' + (t.done ? ' done' : '') + (isPop ? ' is-pop' : '');
        ck.onclick = () => {
          state.todos[side][idx].done = !state.todos[side][idx].done;
          lastToggledTodo = { side, idx };
          saveTodos(); renderTodos();
        };
        const tx = document.createElement('span');
        tx.className = 'txt' + (t.done ? ' done' : '');
        tx.textContent = t.text;
        /* 迁移：一条箭头，方向就是「会去哪一栏」，不做拖拽（桌面 / 触屏都能点） */
        const mv = document.createElement('button');
        mv.className = 'mv';
        mv.innerHTML = U.icon(side === 'L' ? 'arrowR' : 'arrowL');
        mv.title = side === 'L' ? '移到右侧' : '移到左侧';
        mv.setAttribute('aria-label', (side === 'L' ? '把这条移到右侧：' : '把这条移到左侧：') + t.text);
        mv.onclick = () => moveTodo(side, idx);
        const del = document.createElement('button');
        del.className = 'del'; del.innerHTML = U.icon('close');
        del.setAttribute('aria-label', '删除这条待办');
        del.onclick = () => deleteTodo(side, idx);
        row.appendChild(ck); row.appendChild(tx); row.appendChild(mv); row.appendChild(del);
        box.appendChild(row);
      });
    });
    const all = getTodos('L').length + getTodos('R').length;
    if ($('#todoCntSet')) $('#todoCntSet').textContent = total + ' 项';
    /* 有内容才画中间那条淡分割线；两栏都空时整块收成一条虚线入口 */
    cols.classList.toggle('hasItems', all > 0);
    cols.classList.toggle('is-empty', all === 0);
    const empty = $('#stTodoEmpty');
    if (empty) empty.classList.toggle('show', all === 0);
    paintTodoSide();
  }

  function initSetTodos() {
    const openBtn = $('#stTodoAddOpen');
    const emptyBtn = $('#stTodoEmpty');
    if (openBtn) openBtn.addEventListener('click', () => openTodoAdd());
    if (emptyBtn) emptyBtn.addEventListener('click', () => openTodoAdd());
    ['#stTodoUndo', '#todoUndoL', '#todoUndoR'].forEach((sel) => {
      const btn = $(sel);
      if (btn && !btn.dataset.bound) {
        btn.dataset.bound = '1';
        btn.addEventListener('click', undoDeleteTodo);
      }
    });

    const agSideOpts = $('#stAgSideOpts');
    if (agSideOpts && !agSideOpts.dataset.bound) {
      agSideOpts.dataset.bound = '1';
      agSideOpts.querySelectorAll('.sideOpt').forEach((b) => {
        b.addEventListener('click', () => {
          todoAddSide = b.dataset.todoSide === 'R' ? 'R' : 'L';
          state.settings.todoDefaultSide = todoAddSide;
          saveSettings();
          paintTodoSide();
        });
      });
    }
    const agInp = $('#stTodoAgInput');
    if (agInp && !agInp.dataset.bound) {
      agInp.dataset.bound = '1';
      agInp.addEventListener('submit', (e) => {
        const text = String((e && e.detail && e.detail.value) || agInp.value || '').trim();
        if (!text) return;
        const side = todoSideOf();
        if (!state.todos[side]) state.todos[side] = [];
        state.todos[side].push({ text: text, done: false });
        lastAddedTodo = { side, idx: state.todos[side].length - 1 };
        state.settings.todoDefaultSide = side;
        saveTodos(); saveSettings(); renderTodos();
        if (window.TapPulse) {
          const landed = document.querySelector('#stTodoList' + side + ' .stTodoItem:last-child') || agInp;
          if (landed) window.TapPulse.fireAt(landed);
        }
        try { agInp.value = ''; } catch (err) {}
      });
    }

    const box = $('#todoAddBox');
    if (box && !box.dataset.bound) {
      box.dataset.bound = '1';
      const inp = $('#todoAddInput');
      if (inp) {
        inp.addEventListener('animationend', () => inp.classList.remove('is-nudge'));
        inp.addEventListener('input', () => inp.classList.remove('is-nudge'));
      }
      $('#todoAddOk').addEventListener('click', submitTodoAdd);
      $('#todoAddCancel').addEventListener('click', closeTodoAdd);
      $('#todoAddClose').addEventListener('click', closeTodoAdd);
      /* 点遮罩空白处关闭，点面板内部不关 */
      box.addEventListener('pointerdown', (e) => { if (e.target === box) closeTodoAdd(); });
      if (inp) {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); submitTodoAdd(); }
        });
      }
      const sideOpts = $('#todoAddSideOpts');
      if (sideOpts) {
        sideOpts.querySelectorAll('.sideOpt').forEach((b) => {
          b.addEventListener('click', () => {
            todoAddSide = b.dataset.todoSide === 'R' ? 'R' : 'L';
            paintTodoSide();
            if (inp) inp.focus();
          });
        });
      }
      /* Esc 关弹窗（比设置面板的层级更靠前，先吃掉这次按键） */
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && box.classList.contains('show')) {
          e.preventDefault(); e.stopPropagation(); closeTodoAdd();
        }
      }, true);
    }
  }

  function renderTodos() {
    ['L', 'R'].forEach((z) => {
      const sideTodos = getTodos(z);
      const list = z === 'L' ? $('#todoListL') : $('#todoListR');
      const cnt = z === 'L' ? $('#todoCntL') : $('#todoCntR');
      list.innerHTML = '';
      cnt.textContent = sideTodos.filter((t) => !t.done).length;
      if (!sideTodos.length) {
        const tip = document.createElement('div');
        tip.className = 'emptyTip'; tip.textContent = '还没有待办，点击下方添加';
        list.appendChild(tip);
      } else {
        sideTodos.forEach((t, idx) => {
          const row = document.createElement('div');
          const isNew = lastAddedTodo && lastAddedTodo.side === z && lastAddedTodo.idx === idx;
          row.className = 'todoItem' + (isNew ? ' is-enter' : '');
          const ck = document.createElement('span');
          const isPop = lastToggledTodo && lastToggledTodo.side === z && lastToggledTodo.idx === idx;
          ck.className = 'ck' + (t.done ? ' done' : '') + (isPop ? ' is-pop' : '');
          ck.onclick = () => {
            state.todos[z][idx].done = !state.todos[z][idx].done;
            lastToggledTodo = { side: z, idx };
            saveTodos(); renderTodos();
          };
          const tx = document.createElement('span');
          tx.className = 'txt' + (t.done ? ' done' : '');
          tx.textContent = t.text;
          const del = document.createElement('button');
          del.className = 'del'; del.innerHTML = U.icon('close');
          del.setAttribute('aria-label', '删除待办：' + t.text);
          del.onclick = () => deleteTodo(z, idx);
          row.appendChild(ck); row.appendChild(tx); row.appendChild(del);
          list.appendChild(row);
        });
      }
      renderRemind(z);
    });
    renderSetTodos();
    updateTodoUndoButtons();
    lastAddedTodo = null;
    lastToggledTodo = null;
  }

  const HOVER_DELAY = 500;
  function showPanel(zone) {
    zone.querySelector('.todoPanel').classList.add('show');
    zone.classList.add('hovered');
  }
  function hidePanel(zone) {
    /* 引导的待办那一步要按住两栏 —— 否则用户鼠标一动，刚滑出来的面板就缩回去了 */
    if (window.StudyCoach && StudyCoach.isTodoLocked && StudyCoach.isTodoLocked()) return;
    zone.querySelector('.todoPanel').classList.remove('show');
    zone.classList.remove('hovered');
  }
  const hoverTimer = { L: null, R: null };
  function bindZone(zone, key) {
    if (TOUCH) {
      // 触摸设备：待办面板已隐藏，增删改查全部在设置内完成（v1.7.0）
      return;
    }
    zone.addEventListener('mouseenter', () => {
      clearTimeout(hoverTimer[key]);
      const rem = key === 'L' ? remindL : remindR;
      rem.classList.remove('show');
      hoverTimer[key] = setTimeout(() => showPanel(zone), HOVER_DELAY);
    });
    zone.addEventListener('mouseleave', () => {
      clearTimeout(hoverTimer[key]);
      if (!typingLock[key]) { hidePanel(zone); renderRemind(key); }
    });
  }

  /* 主界面左右面板的「＋ 添加待办」（v2.3.0）：不再就地展开输入框，
     统一打开那个带「放到左侧 / 右侧」的弹窗 —— 两处入口、一套逻辑 */
  function bindAdd(zoneKey) {
    const zone = zoneKey === 'L' ? zoneL : zoneR;
    const btn = zone && zone.querySelector('.addBtn');
    if (!btn) return;
    btn.addEventListener('click', () => openTodoAdd(zoneKey));
  }

  /* ===== 鼠标悬浮感应（触摸设备跳过） ===== */
  let modeBarTimer = null;
  let _lastMouseY = 999;
  function showModeBarTemporarily(ms = 2000) {
    if (!modeBar || TOUCH) return;
    modeBar.classList.add('show');
    clearTimeout(modeBarTimer);
    modeBarTimer = setTimeout(() => {
      if (_lastMouseY >= 75) modeBar.classList.remove('show');
    }, ms);
  }
  if (!TOUCH) {
    document.addEventListener('mousemove', (e) => {
      _lastMouseY = e.clientY;
      const nearTop = e.clientY < 75;
      if (nearTop) { modeBar.classList.add('show'); clearTimeout(modeBarTimer); }
      else if (!nearTop) modeBar.classList.remove('show');
    });
  }

  /* v2.4.2：右下角图标按钮 —— 全屏态只换图标与 aria-label（不挂 title，
     悬停气泡在角落会挡视线），不参与布局变化 */
  function updateFsBtn() {
    if (!fsBtn) return;
    const on = !!document.fullscreenElement;
    fsBtn.classList.toggle('on', on);
    fsBtn.setAttribute('aria-label', on ? '退出全屏' : '全屏显示');
  }
  updateFsBtn();
  fsBtn.addEventListener('click', () => {
    if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen(); }
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    updateFsBtn();
    /* 视口整个换掉了，刚才那圈微光还按旧坐标摆着 —— 会变成按钮旁边
       一颗孤零零的小点。进出的瞬间直接清场。 */
    if (window.TapPulse) TapPulse.clear();
  });

  /* ===== 触摸设备交互（v1.7.0 / v1.7.2）=====
   * - 模式栏不常驻：点按屏幕顶部边缘临时唤出，2.6 秒后自动隐藏；
   * - 全屏直接用右下角那颗图标按钮（v2.4.2 起它常驻，不用再铺一层隐形热区）。 */
  if (TOUCH) {
    const topZone = document.createElement('div');
    topZone.id = 'topHotzone';
    topZone.addEventListener('click', () => {
      modeBar.classList.add('show');
      clearTimeout(modeBarTimer);
      modeBarTimer = setTimeout(() => modeBar.classList.remove('show'), 2600);
    });
    document.body.appendChild(topZone);
  }

  /* ===== 鼠标空闲隐藏 ===== */
  const IDLE_TIME = 3000;
  let hideTimer = null;
  function armHide() {
    clearTimeout(hideTimer);
    document.body.style.cursor = 'default';
    hideTimer = setTimeout(() => { document.body.style.cursor = 'none'; }, IDLE_TIME);
  }
  if (!TOUCH) {
    document.addEventListener('mousemove', armHide);
    document.addEventListener('mousedown', armHide);
  }

  /* ===== 新手引导 ===== */
  const onboardEl = $('#onboard');
  function showOnboard() {
    const de = document.documentElement;
    const wasBooting = de.classList.contains('booting');
    /* 重看动画时先把功能提示收掉，免得两层盖在一起 */
    if (window.StudyCoach) window.StudyCoach.stop();
    /* 时序上「先引导、后主界面」：引导打开期间给 <html> 挂 intro，
       主界面整层不可见（不是被半透明层盖住），撤掉时才一起放出来。 */
    de.classList.add('intro');
    de.classList.remove('booting');
    if (onboardEl) {
      onboardEl.classList.remove('touring');
      /* 重看动画时主界面会先消失，这里让引导直接全不透明，
         不要「UI 先没了、纸底再淡入」那一下空拍 */
      if (!wasBooting) {
        onboardEl.classList.add('obInstant');
        void onboardEl.offsetWidth;
      }
      onboardEl.classList.add('show');
      if (!wasBooting) {
        requestAnimationFrame(() => onboardEl.classList.remove('obInstant'));
      }
    }
    /* 全屏引导动画：铺满词云 → 横向流动 → 聚球 → 收成光点 → 展开成时钟/书/笔；
       减少动效偏好直接定格 */
    if (window.StudyIntro) window.StudyIntro.play({ reduced: REDUCED });
  }
  function hideOnboard() {
    document.documentElement.classList.remove('booting', 'intro');
    if (onboardEl) onboardEl.classList.remove('show', 'touring');
    if (window.StudyIntro) window.StudyIntro.stop();
    if (window.StudyTour) window.StudyTour.stop();
  }
  function closeOnboard() { hideOnboard(); try { localStorage.setItem(OBKEY, '1'); } catch (e) {} }
  /* 开场动画一结束就进功能介绍（tour.js），欢迎页留到四页之后 */
  function openTour() {
    if (!window.StudyTour) { showWelcome(); return; }
    if (window.StudyIntro) window.StudyIntro.stop();
    if (onboardEl) onboardEl.classList.add('touring');
    window.StudyTour.start();
  }
  /* 四页看完 → 回到「欢迎来到 TRG 的自习世界」，定格 3 秒自动进主界面 */
  function showWelcome() {
    if (onboardEl) onboardEl.classList.remove('touring');
    if (window.StudyTour) window.StudyTour.stop();
    if (window.StudyIntro) window.StudyIntro.showWelcome();
    else closeOnboard();
  }
  function setupOnboard() {
    let seen = false;
    try { seen = localStorage.getItem(OBKEY) === '1'; } catch (e) {}
    const reopenBtn = $('#obReopen');
    if (reopenBtn) {
      reopenBtn.addEventListener('click', (e) => {
        /* 鼠标点完立刻失焦：引导层关掉后按钮还留着焦点，之后一按键盘（Esc / 空格 / 方向键）
           就会命中 :focus-visible 冒出焦点环（就是那个「概率出现的绿色包裹」）；
           键盘触发的 click（detail === 0）保留焦点，不影响键盘导航 */
        if (e.detail > 0) reopenBtn.blur();
        showOnboard();
      });
    }
    bindStickyHover(reopenBtn, 'is-peek', 240);
    document.addEventListener('study:intro-done', openTour);
    document.addEventListener('study:tour-done', showWelcome);
    /* 欢迎页没有按钮：intro.js 定格 3 秒后派发这个事件，自动进主界面。
       主界面露面后再过 420ms（引导层淡出 320ms）打功能提示，两块不重叠。 */
    document.addEventListener('study:welcome-done', function () {
      closeOnboard();
      if (window.StudyCoach) setTimeout(function () { window.StudyCoach.start(); }, 420);
    });
    /* 立刻显示：引导自己的纸底就是第一帧，不用再等 400ms 露一下时钟。
       但要等 DOM 解析完 —— app.js 在解析阶段就 init 了，这时 intro.js 还没
       取到画布，太早调用会白跑一次。 */
    if (seen) {
      document.documentElement.classList.remove('booting');
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showOnboard, { once: true });
    } else {
      showOnboard();
    }
  }

  /* ===== 全局快捷键 ===== */
  function setupShortcuts() {
    document.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ||
                     !!(e.target && e.target.isContentEditable);
      // Esc 始终生效（输入框内也能关闭浮层）
      if (e.key === 'Escape') {
        /* 裁剪浮窗是模态：打开时 Esc 只关它，不误触其它浮层 */
        const cropModalEl = $('#cropModal');
        if (cropModalEl && cropModalEl.classList.contains('show')) {
          closeCropper();
          return;
        }
        /* 一层一层退：先关最上面的二级浮窗，再关设置本身 */
        const fdEl = $('#fontDetail');
        if (fdEl && fdEl.classList.contains('show')) { closeFontDetail(); return; }
        const bgEl = $('#bgDetail');
        if (bgEl && bgEl.classList.contains('show')) { closeBgDetail(); return; }
        closeFontDetail(); closeSettings();
        const pop = $('#datePickerPopover');
        if (pop) pop.classList.remove('show');
        return;
      }
      if (typing) return;
      /* 引导页（开场动画 / 功能介绍）打开时，主界面快捷键一律不响应 */
      const obEl = $('#onboard');
      if (obEl && obEl.classList.contains('show')) return;
      /* 裁剪浮窗打开时屏蔽主界面快捷键，避免空格 / F 误触 */
      const cropOpen = $('#cropModal');
      if (cropOpen && cropOpen.classList.contains('show')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.settings.mode === 'pomodoro') togglePomodoro();
        if (state.settings.mode === 'stopwatch') toggleStopwatch();
      } else if (e.key === 'f' || e.key === 'F') {
        fsBtn.click();
      }
    });
  }

  /* ===== 事件绑定 ===== */
  function bindEvents() {
    initSettingsSearch();
    document.querySelectorAll('.modeBtn').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    /* v2.4.2：这三个按钮点下去会重绘自己的图标与文字（innerHTML 换掉），
       冒泡到 #clock 时 e.target 已经不在文档里，closest('#timerControls') 找不到祖先 →
       被当成「点了时钟」又弹一次设置。这里直接截断冒泡，别指望下游的 closest。 */
    timerToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.settings.mode === 'pomodoro') togglePomodoro();
      if (state.settings.mode === 'stopwatch') toggleStopwatch();
    });
    timerResetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.settings.mode === 'pomodoro') resetPomodoro();
      if (state.settings.mode === 'stopwatch') resetStopwatch();
    });
    timerSkipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      skipPomodoroStage();
    });
    if (mottoWrap) mottoWrap.addEventListener('click', (e) => {
      e.stopPropagation();
      showNextMotto();
    });

    elClock.addEventListener('click', (e) => {
      if (e.target.closest('#timerControls') || e.target.closest('#mottoWrap')
          || e.target.closest('.pqArr')) return;
      openSettings();
    });
    elClock.addEventListener('keydown', (e) => {
      if (e.target !== elClock || e.key !== 'Enter') return;
      e.preventDefault(); openSettings();
    });
    $('#sClose').addEventListener('click', closeSettings);
    settingsEl.addEventListener('click', (e) => {
      if (e.target === settingsEl) closeSettings();
    });

    $('#swDate').addEventListener('change', function () {
      state.settings.showDate = this.checked; saveSettings(); refreshSettings();
    });
    $('#swYear').addEventListener('change', function () {
      state.settings.showYear = this.checked; saveSettings(); applyDate();
    });
    $('#swMonthDay').addEventListener('change', function () {
      state.settings.showMonthDay = this.checked; saveSettings(); applyDate();
    });
    $('#swWeekday').addEventListener('change', function () {
      state.settings.showWeekday = this.checked; saveSettings(); applyDate();
    });
    $('#swFlip').addEventListener('change', function () {
      state.settings.flip = this.checked; saveSettings(); applyFlip();
    });
    const swClockGlass = $('#swClockGlass');
    if (swClockGlass) swClockGlass.addEventListener('change', function () {
      state.settings.clockGlass = this.checked; saveSettings(); applyClockGlass();
    });
    const swSegGhost = $('#swSegGhost');
    if (swSegGhost) swSegGhost.addEventListener('change', function () {
      state.settings.segGhost = this.checked; saveSettings(); applySegGhost();
    });
    const swMotto = $('#swMotto');
    if (swMotto) swMotto.addEventListener('change', function () {
      state.settings.showMotto = this.checked; saveSettings(); applyMottoSetting();
    });
    const swCountdown = $('#swCountdown');
    if (swCountdown) swCountdown.addEventListener('change', function () {
      state.settings.showCountdown = this.checked;
      saveSettings(); updateVisibility();
    });
    const swSound = $('#swSound');
    if (swSound) swSound.addEventListener('change', function () {
      state.settings.soundEnabled = this.checked; saveSettings();
    });
    const swAutoBreak = $('#swAutoBreak');
    if (swAutoBreak) swAutoBreak.addEventListener('change', function () {
      state.settings.pomoAutoBreak = this.checked; saveSettings();
    });
    const testChimeBtn = $('#testChimeBtn');
    if (testChimeBtn) testChimeBtn.addEventListener('click', () => {
      if (window.StudySound) window.StudySound.playFocusChime();
    });

    /* 番茄钟时长：专注时长 = 时 + 分（内部仍存总分钟 pomoWorkMin，上限 12 小时）；休息只有分钟 */
    const pomoWorkInput = $('#pomoWorkInput'), pomoBreakInput = $('#pomoBreakInput');
    const pomoWorkHourInput = $('#pomoWorkHourInput');
    function pomoWorkSaved() { return state.settings.pomoWorkMin || 25; }
    function updatePomoWork(totalMin) {
      const v = Math.min(720, Math.max(1, totalMin));
      state.settings.pomoWorkMin = v;
      paintPomoInputs();
      saveSettings();
      const p = state.pomodoro;
      if (p.status === 'work' && !p.isRunning) {
        p.remaining = pomoDurationSec(true); p.phaseTotal = p.remaining;
        saveTimers(); renderCurrentMode();
      }
      updatePomoQuick();
    }
    function updatePomoBreak(val) {
      const v = Math.min(60, Math.max(1, val));
      state.settings.pomoBreakMin = v;
      if (pomoBreakInput) pomoBreakInput.value = v;
      saveSettings();
      const p = state.pomodoro;
      if (p.status === 'break' && !p.isRunning) {
        p.remaining = pomoDurationSec(false); p.phaseTotal = p.remaining;
        saveTimers(); renderCurrentMode();
      }
      updatePomoQuick();
    }
    /* v1.11.3：主界面时长调整——时钟框里每一列数字上下的三角箭头。
       分 ±1（专注 1–720、休息 1–60 分钟）；时 ±60 分钟；秒 ±5（0–55）。
       按住箭头连续加减（先慢后快），点一下只走一格。 */
    function quickAdjustPomo(unit, delta) {
      if (!delta) return;
      const isWork = state.pomodoro.status === 'work';
      const keyMin = isWork ? 'pomoWorkMin' : 'pomoBreakMin';
      const keySec = isWork ? 'pomoWorkSec' : 'pomoBreakSec';
      const maxMin = isWork ? 720 : 60;
      let min = state.settings[keyMin] || (isWork ? 25 : 5);
      let sec = state.settings[keySec] || 0;
      if (unit === 'sec') {
        /* 秒到边界继续按住时跨到分钟上，手感接近真实表盘 */
        if (sec + delta > 55) { sec = 0; min = Math.min(maxMin, min + 1); }
        else if (sec + delta < 0) { sec = 55; min = Math.max(1, min - 1); }
        else sec = sec + delta;
      } else {
        const step = unit === 'hour' ? (delta > 0 ? 60 : -60) : delta;
        min = Math.min(maxMin, Math.max(1, min + step));
        paintPomoInputs();
      }
      state.settings[keyMin] = min;
      state.settings[keySec] = sec;
      saveSettings();
      const p = state.pomodoro;
      if (!p.isRunning) {
        const prevH = elTH ? elTH.textContent : '';
        const prevM = elTM ? elTM.textContent : '';
        const prevS = elTS ? elTS.textContent : '';
        p.remaining = min * 60 + sec;
        p.phaseTotal = p.remaining;
        saveTimers();
        renderCurrentMode();
        const rollDir = Math.sign(delta) || 1;
        if (elTH && elTH.textContent !== prevH) rollPomoCell(elTH, prevH, elTH.textContent, rollDir);
        if (elTM && elTM.textContent !== prevM) rollPomoCell(elTM, prevM, elTM.textContent, rollDir);
        if (elTS && elTS.textContent !== prevS) rollPomoCell(elTS, prevS, elTS.textContent, rollDir);
      }
      updatePomoQuick();
    }
    /* 按住连发：按下立即走一格，380ms 后每 90ms 走一格；按住超过 1.8s 加速到 45ms，
       从 25 分一路加到小时不必点几十下 */
    document.querySelectorAll('#time .pqArr').forEach((btn) => {
      let holdTimer = null, repTimer = null, holdFrom = 0;
      const fire = () => quickAdjustPomo(btn.dataset.unit, parseInt(btn.dataset.delta, 10) || 0);
      const step = () => {
        fire();
        repTimer = setTimeout(step, Date.now() - holdFrom > 1800 ? 45 : 90);
      };
      const stop = () => {
        clearTimeout(holdTimer); clearTimeout(repTimer);
        holdTimer = repTimer = null;
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        holdFrom = Date.now();
        fire();
        holdTimer = setTimeout(step, 380);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
      btn.addEventListener('click', (e) => { e.stopPropagation(); });
    });
    if (pomoWorkInput) pomoWorkInput.addEventListener('change', function () {
      const mm = Math.min(59, Math.max(0, parseInt(this.value, 10) || 0));
      updatePomoWork(Math.floor(pomoWorkSaved() / 60) * 60 + mm);
    });
    if (pomoWorkHourInput) pomoWorkHourInput.addEventListener('change', function () {
      const hh = Math.min(12, Math.max(0, parseInt(this.value, 10) || 0));
      updatePomoWork(hh * 60 + (pomoWorkSaved() % 60));
    });
    if ($('#pomoWorkUp')) $('#pomoWorkUp').addEventListener('click', () => updatePomoWork(pomoWorkSaved() + 1));
    if ($('#pomoWorkDown')) $('#pomoWorkDown').addEventListener('click', () => updatePomoWork(pomoWorkSaved() - 1));
    if ($('#pomoWorkHourUp')) $('#pomoWorkHourUp').addEventListener('click', () => updatePomoWork(pomoWorkSaved() + 60));
    if ($('#pomoWorkHourDown')) $('#pomoWorkHourDown').addEventListener('click', () => updatePomoWork(pomoWorkSaved() - 60));
    if (pomoBreakInput) pomoBreakInput.addEventListener('change', function () {
      updatePomoBreak(parseInt(this.value, 10) || 5);
    });
    if ($('#pomoBreakUp')) $('#pomoBreakUp').addEventListener('click', () => updatePomoBreak((state.settings.pomoBreakMin || 5) + 1));
    if ($('#pomoBreakDown')) $('#pomoBreakDown').addEventListener('click', () => updatePomoBreak((state.settings.pomoBreakMin || 5) - 1));

    /* 时长显示格式：番茄钟与正计时合并成一个「显示为总分钟」开关 */
    const swTotalMin = $('#swTotalMin');
    if (swTotalMin) swTotalMin.addEventListener('change', function () {
      const style = this.checked ? 'totalMinutes' : 'adaptive';
      state.settings.pomoTimeStyle = style;
      state.settings.swTimeStyle = style;
      saveSettings(); renderCurrentMode();
    });

    /* 本地数据 JSON 备份：导出 / 导入配置、待办与专注记录 */
    const exportBtn = $('#exportBackupBtn');
    const importBtn = $('#importBackupBtn');
    const importInput = $('#importBackupInput');
    const flashBtn = (btn, text, fallback) => {
      if (!btn) return;
      btn.textContent = text;
      setTimeout(() => { btn.textContent = fallback; }, 1500);
    };
    if (exportBtn) exportBtn.addEventListener('click', async () => {
      try {
        const focusRecords = (window.StudyDB && window.StudyDB.getFocusRecords)
          ? await window.StudyDB.getFocusRecords() : [];
        const payload = {
          version: U.VERSION,
          exportedAt: new Date().toISOString(),
          settings: state.settings,
          todos: state.todos,
          timers: { pomodoro: state.pomodoro, stopwatch: state.stopwatch },
          focusRecords
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chenjian-backup-${U.localDateKey(new Date())}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        flashBtn(exportBtn, '已导出', '导出');
      } catch (e) {
        flashBtn(exportBtn, '失败', '导出');
      }
    });
    if (importBtn && importInput) {
      importBtn.addEventListener('click', () => {
        importInput.value = '';
        importInput.click();
      });
      importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        try {
          const raw = await file.text();
          const data = JSON.parse(raw);
          if (!data || typeof data !== 'object' || (!data.settings && !data.todos && !data.timers && !data.focusRecords)) {
            flashBtn(importBtn, '格式无效', '导入');
            return;
          }
          if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
            Object.assign(state.settings, data.settings);
            if (obsoleteBgMap[state.settings.bg]) state.settings.bg = obsoleteBgMap[state.settings.bg];
            if (obsoleteFontMap[state.settings.font]) state.settings.font = obsoleteFontMap[state.settings.font];
            saveSettings();
          }
          if (data.todos && typeof data.todos === 'object') {
            state.todos = {
              L: Array.isArray(data.todos.L) ? data.todos.L : [],
              R: Array.isArray(data.todos.R) ? data.todos.R : []
            };
            saveTodos();
          }
          if (data.timers && typeof data.timers === 'object') {
            if (data.timers.pomodoro && typeof data.timers.pomodoro === 'object') {
              Object.assign(state.pomodoro, data.timers.pomodoro, { isRunning: false, endAt: 0 });
            }
            if (data.timers.stopwatch && typeof data.timers.stopwatch === 'object') {
              Object.assign(state.stopwatch, data.timers.stopwatch, { isRunning: false, startAt: 0 });
            }
            saveTimers();
          }
          if (Array.isArray(data.focusRecords) && window.StudyDB && window.StudyDB.replaceFocusRecords) {
            await window.StudyDB.replaceFocusRecords(data.focusRecords);
          }
          applyFont(); syncSize(); applyFlip(); applySecStyle(); syncSecStyleButtons();
          applyDate(); applyMottoSetting(); renderTodos();
          applyCountdownPos(); applyTapFx(); applyClockGlass();
          if ($('#swSound')) $('#swSound').checked = !!state.settings.soundEnabled;
          if ($('#swAutoBreak')) $('#swAutoBreak').checked = !!state.settings.pomoAutoBreak;
          if ($('#swTotalMin')) {
            $('#swTotalMin').checked = state.settings.pomoTimeStyle === 'totalMinutes'
              && state.settings.swTimeStyle === 'totalMinutes';
          }
          paintPomoInputs();
          setMode(state.settings.mode || 'clock', true);
          updateVisibility();
          flashBtn(importBtn, '已导入', '导入');
        } catch (e) {
          flashBtn(importBtn, '格式无效', '导入');
        }
      });
    }
    const modeSwitchGroup = $('#modeSwitchGroup');
    if (modeSwitchGroup) {
      if (!TOUCH) modeSwitchGroup.style.display = 'none'; // 桌面端用顶部模式栏与快捷键
      modeSwitchGroup.querySelectorAll('.sideOpt').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === state.settings.mode);
        btn.addEventListener('click', function () {
          const chosen = this.dataset.mode;
          setMode(chosen);
          modeSwitchGroup.querySelectorAll('.sideOpt').forEach((b) => {
            b.classList.toggle('active', b.dataset.mode === chosen);
          });
        });
      });
    }

    /* 倒数日配置 */
    const targetTitleInput = $('#targetTitleInput');
    if (targetTitleInput) targetTitleInput.addEventListener('input', function () {
      state.settings.targetTitle = this.value.trim(); saveSettings(); renderCountdownLine();
    });
    const targetDateInput = $('#targetDateInput');
    if (targetDateInput) targetDateInput.addEventListener('change', function () {
      state.settings.targetDate = this.value; saveSettings(); renderCountdownLine();
    });

    /* 滑块联动 */
    const dateSizeRange = $('#dateSizeRange');
    dateSizeRange.addEventListener('input', () => {
      elDate.style.fontSize = dateSizeRange.value + 'px';
      $('#dateSizeVal').textContent = dateSizeRange.value;
    });
    dateSizeRange.addEventListener('change', () => {
      state.settings.dateSize = parseInt(dateSizeRange.value, 10); saveSettings(); applyDate();
    });
    const dateSpacingRange = $('#dateSpacingRange');
    dateSpacingRange.addEventListener('input', () => {
      /* 拖动预览与存盘后的重绘走同一个函数（窄屏自动收窄，不横向溢出） */
      paintDateSpacing(dateSpacingRange.value / 100);
    });
    dateSpacingRange.addEventListener('change', () => {
      state.settings.dateSpacing = dateSpacingRange.value / 100; saveSettings(); applyDate();
    });

    /* 目标倒计时字号（v2.2.0）：拖动实时看效果，松手写入设置 */
    const countdownSizeRange = $('#countdownSizeRange');
    if (countdownSizeRange) {
      countdownSizeRange.addEventListener('input', () => {
        const px = parseInt(countdownSizeRange.value, 10);
        $('#countdownSizeVal').textContent = px;
        fitToWidth(countdownLine, px, 11);
        /* 字号一变，方案 B 下名句的让位距离也要跟着重算 */
        syncCdGap();
      });
      countdownSizeRange.addEventListener('change', () => {
        state.settings.countdownSize = parseInt(countdownSizeRange.value, 10);
        saveSettings(); applyCountdownSize();
      });
    }

    /* 倒计时位置（v2.3.0）：两套布局方案二选一，切换时立刻挪 DOM，不用重开面板 */
    const cdPosOpts = $('#countdownPosOpts');
    if (cdPosOpts) {
      cdPosOpts.querySelectorAll('.sideOpt').forEach((b) => {
        b.addEventListener('click', function () {
          state.settings.countdownPos = this.dataset.cdPos === 'below' ? 'below' : 'above';
          saveSettings();
          applyCountdownPos();
          if (window.TapPulse) window.TapPulse.fireAt(this);
        });
      });
    }

    /* 触控反馈（v2.3.0）：开关 + 光晕大小；关掉时参数块整块收起 */
    const swTap = $('#swTapFx');
    if (swTap) {
      swTap.addEventListener('change', function () {
        state.settings.tapFx = this.checked;
        saveSettings(); applyTapFx();
        /* 打开的那一刻自己亮一下，等于当场演示 */
        if (this.checked && window.TapPulse) window.TapPulse.fireAt(this);
      });
    }
    const tapSizeRange = $('#tapSizeRange');
    if (tapSizeRange) {
      tapSizeRange.addEventListener('input', () => {
        const px = parseInt(tapSizeRange.value, 10);
        if ($('#tapSizeVal')) $('#tapSizeVal').textContent = px;
        paintRange(tapSizeRange);
        if (window.TapPulse) window.TapPulse.setSize(px);
      });
      tapSizeRange.addEventListener('change', () => {
        state.settings.tapSize = parseInt(tapSizeRange.value, 10);
        saveSettings(); applyTapFx();
        if (window.TapPulse) window.TapPulse.fire(tapSizeRange.getBoundingClientRect().left +
          tapSizeRange.getBoundingClientRect().width / 2, window.innerHeight / 2);
      });
    }
    const todoSizeRange = $('#todoSizeRange');
    todoSizeRange.addEventListener('input', () => {
      const px = parseInt(todoSizeRange.value, 10);
      $('#todoSizeVal').textContent = px;
      remindL.style.fontSize = px + 'px'; remindR.style.fontSize = px + 'px';
    });
    todoSizeRange.addEventListener('change', () => {
      state.settings.todoSize = parseInt(todoSizeRange.value, 10); saveSettings();
      renderRemind('L'); renderRemind('R');
    });
    const todoOpacityRange = $('#todoOpacityRange');
    todoOpacityRange.addEventListener('input', () => {
      const op = todoOpacityRange.value / 100;
      document.querySelectorAll('.todoRemind .rmLine').forEach((el) => { el.style.opacity = op; });
      $('#todoOpacityVal').textContent = todoOpacityRange.value + '%';
    });
    todoOpacityRange.addEventListener('change', () => {
      state.settings.todoOpacity = todoOpacityRange.value / 100; saveSettings();
      renderRemind('L'); renderRemind('R');
    });
    const dimRange = $('#dimRange');
    if (dimRange) {
      dimRange.addEventListener('input', () => {
        const pct = snapDim(parseInt(dimRange.value, 10));
        if (pct !== parseInt(dimRange.value, 10)) {
          dimRange.value = pct;  // 靠档时把滑块也吸过去
          paintRange(dimRange);  // 程序化改值不会触发填充重绘，补一次
        }
        state.settings.dim = pct / 100;
        elVignette.style.opacity = state.settings.dim;
        applyTitleTone();
        $('#dimVal').textContent = pct + '%';
      });
      dimRange.addEventListener('change', () => {
        state.settings.dim = snapDim(parseInt(dimRange.value, 10)) / 100; saveSettings();
        syncWindowRainBackdrop();
      });
    }
    const blurRange = $('#blurRange');
    if (blurRange) {
      blurRange.addEventListener('input', () => {
        const pct = parseInt(blurRange.value, 10) || 0;
        state.settings.bgBlur = blurPctToPx(pct);
        applyBgBlur();
        $('#blurVal').textContent = pct + '%';
      });
      blurRange.addEventListener('change', () => {
        state.settings.bgBlur = blurPctToPx(blurRange.value);
        saveSettings();
        syncWindowRainBackdrop();
      });
    }

    /* v1.9.3：拖动滑块时设置面板半透明，方便看时钟变化。
       v1.11.1：字号 / 粗细改用常驻的「时钟预览」块反馈，不再变透明，
       带 data-nodim 的滑块跳过；其余（日期、待办、背景暗化与模糊度）保持原行为。
       触摸设备既没有 mouseleave、change 也常不触发，导致松手后一直半透明。
       用「指针抬起 / 触摸结束」立即恢复 + 停止输入 0.7 秒自动恢复双保险。 */
    const ranges = document.querySelectorAll('#settingsBox input[type=range]:not([data-nodim])');
    let undimTimer = null;
    const undim = () => {
      clearTimeout(undimTimer);
      settingsBox.classList.remove('dim');
    };
    ranges.forEach((r) => {
      r.addEventListener('input', () => {
        settingsBox.classList.add('dim');
        clearTimeout(undimTimer);
        undimTimer = setTimeout(undim, 700);
      });
      ['change', 'pointerup', 'touchend', 'pointercancel', 'blur'].forEach((evt) => {
        r.addEventListener(evt, undim);
      });
    });
    /* 手指滑出滑块范围再抬起时，滑块自身收不到抬起事件 */
    document.addEventListener('pointerup', undim);
    document.addEventListener('touchend', undim);
    document.addEventListener('pointercancel', undim);
    settingsBox.addEventListener('mouseleave', undim);

    document.querySelectorAll('#secStyleOpts .posOpt').forEach((b) => {
      b.addEventListener('click', function () {
        state.settings.secStyle = this.dataset.sec === 'equal' ? 'equal' : 'compact';
        state.settings.showSec = true; // 选了样式就等于要显示秒
        saveSettings();
        syncSecStyleButtons();
        updateVisibility();
      });
    });

    const swSec = $('#swSec');
    if (swSec) swSec.addEventListener('change', function () {
      state.settings.showSec = this.checked;
      saveSettings();
      updateVisibility();
    });

    fontEntry.addEventListener('click', openFontDetail);
    fontEntry.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.code !== 'Space') return;
      e.preventDefault(); e.stopPropagation(); openFontDetail();
    });
    $('#fdBack').addEventListener('click', closeFontDetail);
    fontDetail.addEventListener('click', (e) => { if (e.target === fontDetail) closeFontDetail(); });

    const bgEntryEl = $('#bgEntry');
    if (bgEntryEl) {
      bgEntryEl.addEventListener('click', openBgDetail);
      bgEntryEl.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.code !== 'Space') return;
        e.preventDefault(); e.stopPropagation(); openBgDetail();
      });
    }
    const bgBackEl = $('#bgBack');
    if (bgBackEl) bgBackEl.addEventListener('click', closeBgDetail);
    const bgDetailEl = $('#bgDetail');
    if (bgDetailEl) bgDetailEl.addEventListener('click', (e) => { if (e.target === bgDetailEl) closeBgDetail(); });

    bindZone(zoneL, 'L'); bindZone(zoneR, 'R');
    bindAdd('L'); bindAdd('R');
  }

  /* ===== 白噪音：功能开关 + 混音台 =====
     v2.2.0：只剩真实录音，音轨扩到 17 条 / 5 个分类，雨声带子选项。
     两处 UI（左下浮窗、设置 → 专注）共用同一套构建逻辑与同一份状态。 */
  let ambientSync = null;

  /* 引导第 4 步会把白噪音浮窗摆出来让用户自己试：那期间功能开关虽然是关的，
     入口和预设也要能点（否则就是「点了没反应」，v2.6.0 修的就是这个） */
  function coachDemo() {
    return !!(window.StudyCoach && StudyCoach.isDemo && StudyCoach.isDemo());
  }

  function initAmbientMixer() {
    const ambientBtn = $('#ambientBtn'), ambientPanel = $('#ambientPanel');
    const A = window.StudyAmbient;
    if (!ambientBtn || !ambientPanel || !A) return;

    const st = A.getState();
    const featSw = $('#swNoiseFeature');
    const body = $('#noiseBody');
    const noiseGroup = $('#noiseGroup');
    const playBtn = $('#noisePlayBtn');
    const masterToggle = $('#ambMasterToggle');

    /* 当前分类（两处面板同步） */
    let cat = 'rain';
    const mixers = [];

    /* 预设：只改各轨音量，不碰「子选项」（雨声还是你上次挑的那种雨） */
    const PRESETS = {
      rainy:   { rain: 76, wind: 12, lake: 8 },
      fire:    { campfire: 80, library: 22 },
      library: { library: 82, clock: 16 },
      waves:   { waves: 78, wind: 18 },
      jungle:  { jungle: 46, field: 34, droplets: 12 }
    };

    function trackLabelState(row, key) {
      const s = A.trackStatus ? A.trackStatus(key) : 'idle';
      row.dataset.state = s;
    }

    function makeItem(key) {
      const tr = A.tracks[key];
      const item = document.createElement('div');
      item.className = 'ambItem';

      const row = document.createElement('div');
      row.className = 'ambTrack';
      row.dataset.track = key;

      /* 名字本身就是开关：点一下 0 ↔ 65，不用先找滑块 */
      const lbl = document.createElement('button');
      lbl.type = 'button';
      lbl.className = 'trLbl';
      lbl.title = '点击开启 / 关闭';
      const icon = document.createElement('span');
      icon.className = 'trIcon';
      icon.textContent = tr.icon;
      const name = document.createElement('span');
      name.textContent = tr.name;
      const dot = document.createElement('span');
      dot.className = 'trDot';
      dot.setAttribute('aria-hidden', 'true');
      lbl.appendChild(icon); lbl.appendChild(name); lbl.appendChild(dot);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0'; slider.max = '100'; slider.step = '1';
      slider.value = st.tracks[key] || 0;
      slider.setAttribute('aria-label', tr.name + '音量');
      paintRange(slider);

      const val = document.createElement('span');
      val.className = 'trVal';
      val.textContent = (st.tracks[key] || 0) + '%';

      slider.addEventListener('input', function () {
        const v = parseInt(this.value, 10) || 0;
        val.textContent = v + '%';
        A.setTrackVolume(key, v);
        /* 拖动音轨即视为「想听」：未播放就顺手起播 */
        if (v > 0 && !st.enabled) A.toggleMasterSound(true);
        syncAll();
      });

      lbl.addEventListener('click', function () {
        const v = st.tracks[key] > 0 ? 0 : 65;
        A.setTrackVolume(key, v);
        if (v > 0 && !st.enabled) A.toggleMasterSound(true);
        syncAll();
      });

      /* 桌面端悬停 450ms 再下这条录音（只是路过就不浪费流量） */
      let hoverTimer = 0;
      row.addEventListener('pointerenter', function () {
        if (TOUCH) return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { A.prefetchTrack(key); }, 450);
      });
      row.addEventListener('pointerleave', function () { clearTimeout(hoverTimer); });

      row.appendChild(lbl); row.appendChild(slider); row.appendChild(val);
      item.appendChild(row);

      /* 子选项：目前只有雨声 9 种。
         以前是 5 列文字胶囊，九个挤成 5+4 两排读不清；现在是一排「圆圈图标 + 下面小字」，
         图标见 ambient.js 里每个 variant 的 icon 字段。 */
      if (tr.variants) {
        const vars = document.createElement('div');
        vars.className = 'ambVars';
        vars.dataset.count = tr.variants.length;
        tr.variants.forEach((v) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ambVar' + (st.variants[key] === v.id ? ' active' : '');
          b.dataset.variant = v.id;
          b.setAttribute('aria-label', tr.name + '·' + v.name);
          b.setAttribute('aria-pressed', st.variants[key] === v.id ? 'true' : 'false');
          b.innerHTML = '<span class="vIc">' + (v.icon ? U.icon(v.icon) : '') + '</span>'
            + '<span class="vName">' + v.name + '</span>';
          b.addEventListener('click', function () {
            if (A.setVariant(key, v.id)) syncAll();
          });
          vars.appendChild(b);
        });
        item.appendChild(vars);
      }
      return item;
    }

    function renderRows(mixer) {
      mixer.rows.innerHTML = '';
      Object.keys(A.tracks).forEach((k) => {
        if (A.tracks[k].cat === cat) mixer.rows.appendChild(makeItem(k));
      });
    }

    function renderAll() {
      mixers.forEach((m) => {
        m.tabs.querySelectorAll('.ambCat').forEach((b) => {
          b.classList.toggle('active', b.dataset.cat === cat);
        });
        renderRows(m);
      });
      syncAll();
    }

    function buildMixer(container) {
      if (!container) return;
      container.innerHTML = '';

      const tabs = document.createElement('div');
      tabs.className = 'ambCats';
      tabs.setAttribute('role', 'tablist');
      tabs.setAttribute('aria-orientation', 'vertical');
      A.cats.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ambCat';
        b.dataset.cat = c.id;
        b.textContent = c.name;
        b.setAttribute('role', 'tab');
        b.addEventListener('click', function () {
          if (cat === c.id) return;
          cat = c.id;
          renderAll();
        });
        tabs.appendChild(b);
      });

      const rows = document.createElement('div');
      rows.className = 'ambRows';

      container.appendChild(tabs);
      container.appendChild(rows);
      mixers.push({ tabs, rows });
    }

    function syncAll() {
      const feat = !!st.uiEnabled, playing = !!st.enabled;
      /* 引导演示期间功能开关还是关的：这时不能把入口藏起来、也不能把浮窗收掉，
         否则指针刚点开总开关，浮窗就跟着没了（用户看到的是「点了就关」） */
      const demo = coachDemo();
      ambientBtn.classList.toggle('is-off', !feat && !demo);
      ambientBtn.classList.toggle('playing', playing);
      if (!feat && !demo) ambientPanel.classList.remove('show');
      if (body) body.classList.toggle('collapsed', !feat);
      /* 关闭时标题行下面那条分隔线与 12px 间距一起收掉，卡片只剩一行 */
      if (noiseGroup) noiseGroup.classList.toggle('off', !feat);
      if (featSw) featSw.checked = feat;
      if (masterToggle) masterToggle.checked = playing;
      if (playBtn) {
        btnLabel(playBtn, playing ? 'pause' : 'play', playing ? '暂停' : '播放');
        playBtn.classList.toggle('on', playing);
      }

      const pairs = [['#ambMasterVol', '#ambMasterVolVal'], ['#setMasterVol', '#setMasterVolVal']];
      pairs.forEach(([rSel, vSel]) => {
        const r = $(rSel), v = $(vSel);
        /* 程序化改 value 不会触发 input，填充必须手动重绘 */
        if (r) { r.value = st.masterVol; paintRange(r); }
        if (v) v.textContent = st.masterVol + '%';
      });

      document.querySelectorAll('.ambTrack').forEach((row) => {
        const key = row.dataset.track;
        const v = st.tracks[key] || 0;
        const sl = row.querySelector('input[type=range]');
        const out = row.querySelector('.trVal');
        if (sl) {
          if (document.activeElement !== sl) sl.value = v;
          paintRange(sl);
        }
        if (out) out.textContent = v + '%';
        row.dataset.on = v > 0 ? '1' : '0';
        trackLabelState(row, key);
        /* 子选项的高亮也要跟着状态走（切雨型时不能还停在旧胶囊上） */
        const item = row.parentElement;
        if (item) {
          item.querySelectorAll('.ambVar').forEach((b) => {
            const on = st.variants[key] === b.dataset.variant;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
      });
    }

    buildMixer($('#ambTrackList'));
    buildMixer($('#setTrackList'));
    renderAll();

    /* 引擎那边「载入中 / 已就绪」有变化就叫一声，徽标跟着走 */
    A.onStatus(syncAll);
    ambientSync = syncAll;

    /* 功能开关：只放出入口 / 展开内容，不启动声音 */
    if (featSw) {
      featSw.addEventListener('change', function () {
        A.setFeatureEnabled(this.checked);
        syncAll();
      });
    }

    /* 面板总开关（浮窗里） */
    if (masterToggle) {
      masterToggle.addEventListener('change', function () {
        A.toggleMasterSound(this.checked);
        syncAll();
      });
    }

    /* 设置里的播放 / 暂停 */
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        A.toggleMasterSound(!st.enabled);
        syncAll();
      });
    }

    /* 主音量：两处滑块同步 */
    [['#ambMasterVol', '#ambMasterVolVal'], ['#setMasterVol', '#setMasterVolVal']].forEach(([rSel, vSel]) => {
      const r = $(rSel);
      if (!r) return;
      r.addEventListener('input', function () {
        const v = parseInt(this.value, 10);
        A.setMasterVolume(v);
        const out = $(vSel);
        if (out) out.textContent = v + '%';
        const twin = $((rSel === '#ambMasterVol' ? '#setMasterVol' : '#ambMasterVol'));
        if (twin) { twin.value = v; paintRange(twin); }
        const twinOut = $((rSel === '#ambMasterVol' ? '#setMasterVolVal' : '#ambMasterVolVal'));
        if (twinOut) twinOut.textContent = v + '%';
      });
    });

    /* 左下角浮窗入口（功能关闭时按钮不显示，这里再兜一道） */
    ambientBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!st.uiEnabled && !coachDemo()) return;
      if (A.warm) A.warm();
      ambientPanel.classList.toggle('show');
    });
    document.addEventListener('click', (e) => {
      if (!ambientPanel.contains(e.target) && e.target !== ambientBtn && !ambientBtn.contains(e.target)) {
        ambientPanel.classList.remove('show');
      }
    });

    /* 五个预设：两处按钮共用 */
    document.querySelectorAll('.ambPresetBtn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!st.uiEnabled && !coachDemo()) return;
        const target = PRESETS[btn.dataset.preset];
        if (!target) return;
        if (A.applyMix) A.applyMix(target);
        A.toggleMasterSound(true);
        syncAll();
      });
    });

    syncAll();
  }

  /* ===== 氛围微动粒子 / 屏幕效果 ===== */
  const FX_SUPPORTED = ['rain', 'snow', 'dust', 'fireflies', 'windowRain'];
  const FX_HINT_DEFAULT = '前四种是轻量 Canvas 粒子；💧 窗户雨滴用 WebGL 实时折射，水滴里映出的是窗外壁纸，像隔着一层真玻璃';

  /* 当前真正生效的效果名：屏幕效果关闭时一律为 none */
  function activeFx() {
    if (!state.settings.screenFx) return 'none';
    const e = state.settings.particleEffect;
    return FX_SUPPORTED.indexOf(e) >= 0 ? e : 'rain';
  }

  /* 壁纸、暗化、模糊度或裁切变化时，重新烘焙窗户雨滴的折射底图。
     纯白壁纸不压暗（与 #vignette 的 opacity 0 保持一致），否则雨滴会变成墨点。 */
  function syncWindowRainBackdrop() {
    if (!window.StudyWindowRain) return;
    const raw = resolveBg(state.settings.bg);
    const solid = isSolidBg(raw);
    window.StudyWindowRain.setBackdrop(raw,
      solid ? 0 : U.clamp(state.settings.dim, 0, 1, 0.62),
      solid ? 0 : U.clamp(state.settings.bgBlur, 0, 20, 0),
      solid ? null : bgCropOf(state.settings.bg));
  }

  function windowRainUsable() {
    return !!(window.StudyWindowRain && window.StudyWindowRain.isSupported());
  }

  /* 统一入口：所有影响屏幕效果的设置变化都从这里刷新，避免「点了没反应」 */
  function applyScreenFx() {
    const fx = activeFx();
    const isWindow = fx === 'windowRain';

    if (window.StudyParticles) window.StudyParticles.setEffect(isWindow ? 'none' : fx);
    if (isWindow) syncWindowRainBackdrop();
    if (window.StudyWindowRain) window.StudyWindowRain.setEnabled(isWindow);

    const body = $('#fxBody');
    if (body) body.classList.toggle('collapsed', !state.settings.screenFx);

    document.querySelectorAll('#particleOpts .particleOpt').forEach((b) => {
      b.classList.toggle('active', b.dataset.effect === (state.settings.particleEffect || 'rain'));
    });

    const rainBox = $('#rainParamsBox');
    if (rainBox) {
      rainBox.style.display = (state.settings.screenFx && state.settings.particleEffect === 'rain') ? 'block' : 'none';
    }
  }

  /* WebGL2 不可用时给出就地说明，不让用户以为「坏了」。
     v1.11.1：这行提示平时隐藏（不再常驻说明），只在真正不支持时才显示。 */
  function markWindowRainUnsupported() {
    const hint = $('#fxHint');
    if (!hint) return;
    hint.textContent = '当前浏览器不支持 WebGL2，窗户雨滴无法启用。可换用较新的浏览器，或改用细雨、飘雪等粒子效果。';
    hint.style.color = '#ffb4a2';
    hint.style.display = 'block';
  }

  function initParticles() {
    if (window.StudyParticles) window.StudyParticles.init();
    if (window.StudyWindowRain) window.StudyWindowRain.init();
    syncWindowRainBackdrop();

    const speedLabels = ['', '极慢静谧 (1档)', '舒缓细雨 (2档)', '适中雨势 (3档)', '较快降雨 (4档)', '急雨 (5档)'];
    const densityLabels = ['', '零星微雨 (1档)', '疏朗细雨 (2档)', '标准降雨 (3档)', '密集降雨 (4档)', '密雨倾盆 (5档)'];
    const rainSpeedRange = $('#rainSpeedRange'),
          rainDensityRange = $('#rainDensityRange'), rainSpeedVal = $('#rainSpeedVal'),
          rainDensityVal = $('#rainDensityVal');

    function syncRainParamsUI() {
      const sp = state.settings.rainSpeed || 2, den = state.settings.rainDensity || 2;
      if (rainSpeedRange) rainSpeedRange.value = sp;
      if (rainDensityRange) rainDensityRange.value = den;
      if (rainSpeedVal) rainSpeedVal.textContent = speedLabels[sp] || `${sp}档`;
      if (rainDensityVal) rainDensityVal.textContent = densityLabels[den] || `${den}档`;
    }

    if (window.StudyParticles) {
      window.StudyParticles.setConfig({
        rainSpeed: state.settings.rainSpeed || 2,
        rainDensity: state.settings.rainDensity || 2
      });
    }
    syncRainParamsUI();

    const motionHint = $('#motionHint');
    if (motionHint && REDUCED) motionHint.style.display = 'block';

    /* 屏幕效果总开关：关掉后整块选项收起，画面完全静止 */
    const swFx = $('#swScreenFx');
    if (swFx) {
      swFx.checked = !!state.settings.screenFx;
      swFx.addEventListener('change', function () {
        state.settings.screenFx = this.checked;
        saveSettings();
        applyScreenFx();
      });
    }

    /* 效果选项：与「无」互斥的关系改由上面的总开关承担 */
    document.querySelectorAll('#particleOpts .particleOpt').forEach((btn) => {
      btn.addEventListener('click', function () {
        const chosen = this.dataset.effect;
        if (chosen === 'windowRain' && !windowRainUsable()) {
          markWindowRainUnsupported();
          return;
        }
        state.settings.particleEffect = chosen;
        state.settings.screenFx = true;   // 直接点选项即视为要开启
        saveSettings();
        applyScreenFx();
      });
    });

    if (rainSpeedRange) rainSpeedRange.addEventListener('input', function () {
      const val = parseInt(this.value, 10) || 2;
      state.settings.rainSpeed = val; saveSettings();
      if (rainSpeedVal) rainSpeedVal.textContent = speedLabels[val] || `${val}档`;
      if (window.StudyParticles) window.StudyParticles.setConfig({ rainSpeed: val });
    });
    if (rainDensityRange) rainDensityRange.addEventListener('input', function () {
      const val = parseInt(this.value, 10) || 2;
      state.settings.rainDensity = val; saveSettings();
      if (rainDensityVal) rainDensityVal.textContent = densityLabels[val] || `${val}档`;
      if (window.StudyParticles) window.StudyParticles.setConfig({ rainDensity: val });
    });

    applyScreenFx();
  }

  /* ===== 自定义暗黑主题目标日期选择器 ===== */
  function initCustomDatePicker() {
    const btn = $('#customDateBtn'), popover = $('#datePickerPopover'),
          monthTitle = $('#dpMonthTitle'), prevBtn = $('#dpPrevMonth'),
          nextBtn = $('#dpNextMonth'), daysGrid = $('#dpDaysGrid'),
          hiddenInput = $('#targetDateInput'),
          yearInput = $('#dpYearInput'), monthInput = $('#dpMonthInput'), dayInput = $('#dpDayInput');
    if (!btn || !popover || !daysGrid) return;

    const now0 = new Date();
    let curYear = now0.getFullYear(), curMonth = now0.getMonth();

    function parseTargetDate() {
      const d = state.settings.targetDate;
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        const parts = d.split('-').map(Number);
        return { y: parts[0], m: parts[1] - 1, d: parts[2] };
      }
      const n = new Date();
      return { y: n.getFullYear(), m: n.getMonth(), d: n.getDate() };
    }
    function formatYMD(y, m, d) {
      return y + '-' + U.pad2(m + 1) + '-' + U.pad2(d);
    }
    function renderCalendar() {
      if (monthTitle) monthTitle.textContent = `${curYear}年 ${curMonth + 1}月`;
      daysGrid.innerHTML = '';
      const targetStr = state.settings.targetDate;
      const todayStr = U.localDateKey(new Date());
      const firstDayWeek = new Date(curYear, curMonth, 1).getDay();
      const totalDays = new Date(curYear, curMonth + 1, 0).getDate();
      const prevMonthDays = new Date(curYear, curMonth, 0).getDate();
      for (let i = firstDayWeek - 1; i >= 0; i--) {
        const span = document.createElement('span');
        span.className = 'dpDay other-month'; span.textContent = prevMonthDays - i;
        daysGrid.appendChild(span);
      }
      for (let day = 1; day <= totalDays; day++) {
        const btnDay = document.createElement('button');
        btnDay.type = 'button'; btnDay.className = 'dpDay'; btnDay.textContent = day;
        const dateStr = formatYMD(curYear, curMonth, day);
        if (dateStr === targetStr) btnDay.classList.add('active');
        if (dateStr === todayStr) btnDay.classList.add('today');
        btnDay.addEventListener('click', (e) => { e.stopPropagation(); selectDate(dateStr, true); });
        daysGrid.appendChild(btnDay);
      }
    }
    function selectDate(dateStr, closeAfterSelect = false) {
      state.settings.targetDate = dateStr; saveSettings(); syncDisplay();
      renderCountdownLine();
      if (popover.classList.contains('show')) {
        const t = parseTargetDate(); curYear = t.y; curMonth = t.m; renderCalendar();
      }
      if (closeAfterSelect) closePopover();
    }
    function syncDisplay() {
      const d = state.settings.targetDate, t = parseTargetDate();
      if (hiddenInput) hiddenInput.value = d || '';
      if (yearInput) yearInput.value = t.y;
      if (monthInput) monthInput.value = t.m + 1;
      if (dayInput) dayInput.value = t.d;
    }
    function adjustDatePart(part, delta) {
      const curr = parseTargetDate();
      if (part === 'year') curr.y = Math.min(2099, Math.max(2020, curr.y + delta));
      else if (part === 'month') {
        curr.m += delta;
        if (curr.m < 0) { curr.m = 11; curr.y = Math.max(2020, curr.y - 1); }
        else if (curr.m > 11) { curr.m = 0; curr.y = Math.min(2099, curr.y + 1); }
      } else if (part === 'day') {
        const dt = new Date(curr.y, curr.m, curr.d + delta);
        curr.y = dt.getFullYear(); curr.m = dt.getMonth(); curr.d = dt.getDate();
      }
      const maxDays = new Date(curr.y, curr.m + 1, 0).getDate();
      if (curr.d > maxDays) curr.d = maxDays;
      if (curr.d < 1) curr.d = 1;
      selectDate(formatYMD(curr.y, curr.m, curr.d), false);
    }
    function handleDateInputsManual() {
      let y = parseInt(yearInput ? yearInput.value : '', 10);
      let m = parseInt(monthInput ? monthInput.value : '', 10);
      let d = parseInt(dayInput ? dayInput.value : '', 10);
      if (isNaN(y) || y < 2020) y = new Date().getFullYear();
      if (y > 2099) y = 2099;
      if (isNaN(m) || m < 1) m = 1;
      if (m > 12) m = 12;
      const maxDays = new Date(y, m, 0).getDate();
      if (isNaN(d) || d < 1) d = 1;
      if (d > maxDays) d = maxDays;
      selectDate(formatYMD(y, m - 1, d), false);
    }
    if ($('#dpYearUp')) $('#dpYearUp').addEventListener('click', () => adjustDatePart('year', 1));
    if ($('#dpYearDown')) $('#dpYearDown').addEventListener('click', () => adjustDatePart('year', -1));
    if (yearInput) yearInput.addEventListener('change', handleDateInputsManual);
    if ($('#dpMonthUp')) $('#dpMonthUp').addEventListener('click', () => adjustDatePart('month', 1));
    if ($('#dpMonthDown')) $('#dpMonthDown').addEventListener('click', () => adjustDatePart('month', -1));
    if (monthInput) monthInput.addEventListener('change', handleDateInputsManual);
    if ($('#dpDayUp')) $('#dpDayUp').addEventListener('click', () => adjustDatePart('day', 1));
    if ($('#dpDayDown')) $('#dpDayDown').addEventListener('click', () => adjustDatePart('day', -1));
    if (dayInput) dayInput.addEventListener('change', handleDateInputsManual);

    function openPopover() {
      const t = parseTargetDate(); curYear = t.y; curMonth = t.m;
      renderCalendar(); popover.classList.add('show');
      const rect = btn.getBoundingClientRect();
      const popoverWidth = popover.offsetWidth || 270;
      const popoverHeight = popover.offsetHeight || 310;
      let left = rect.right - popoverWidth;
      if (left < 14) left = 14;
      if (left + popoverWidth > window.innerWidth - 14) left = window.innerWidth - popoverWidth - 14;
      let top;
      if (rect.bottom + 8 + popoverHeight <= window.innerHeight - 16) top = rect.bottom + 8;
      else if (rect.top - 8 - popoverHeight >= 16) top = rect.top - 8 - popoverHeight;
      else top = Math.max(16, Math.round((window.innerHeight - popoverHeight) / 2));
      popover.style.left = `${Math.round(left)}px`;
      popover.style.top = `${Math.round(top)}px`;
    }
    function closePopover() { popover.classList.remove('show'); }
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); e.preventDefault();
      if (popover.classList.contains('show')) closePopover(); else openPopover();
    });
    if (prevBtn) prevBtn.addEventListener('click', (e) => {
      e.stopPropagation(); curMonth--;
      if (curMonth < 0) { curMonth = 11; curYear--; }
      renderCalendar();
    });
    if (nextBtn) nextBtn.addEventListener('click', (e) => {
      e.stopPropagation(); curMonth++;
      if (curMonth > 11) { curMonth = 0; curYear++; }
      renderCalendar();
    });
    popover.querySelectorAll('.dpPill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const days = parseInt(pill.dataset.days, 10);
        if (days) {
          const target = U.addDays(new Date(), days);
          selectDate(U.localDateKey(target), true);
        }
      });
    });
    popover.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', (e) => {
      if (popover.classList.contains('show') && !popover.contains(e.target) && !btn.contains(e.target)) closePopover();
    });
    const sBody = document.querySelector('.sBody');
    if (sBody) sBody.addEventListener('scroll', () => { if (popover.classList.contains('show')) closePopover(); });
    window.addEventListener('resize', () => { if (popover.classList.contains('show')) closePopover(); });
    syncDisplay();
  }

  /* ===== 数字滚动动效工厂（提取自 06 侧边跷板 bendGlyph + press/kick/tilt） ===== */
  const _pomoRollers = new WeakMap();
  function createBendRoller(hostEl, rollClass, isVisibleFn) {
    if (!hostEl || !hostEl.appendChild || typeof document.createElement !== 'function') return null;
    const reduceMq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const sat = (t) => Math.min(1, Math.max(0, t));
    const sm = (a, b, t) => { const u = sat((t - a) / (b - a)); return u * u * (3 - 2 * u); };
    const ease = (t) => sm(0, 1, t);
    const bump = (t, mid, lo, hi) => Math.exp(-(((t - mid) / (t < mid ? lo : hi)) ** 2));
    const wave = (t, w, d) => (t < 0 ? 0 : Math.sin(w * t) * Math.exp(-d * t));
    const MOTION_S = 0.135, PULSE_T = 60 / 128, SPAN = 0.717, SETTLE_S = 0.42;

    const roll = document.createElement('span');
    roll.className = rollClass;
    roll.setAttribute('aria-hidden', 'true');
    const stage = document.createElement('span');
    stage.className = 'nsRollStage';
    const gOld = document.createElement('span');
    gOld.className = 'nsRollGlyph';
    const gNew = document.createElement('span');
    gNew.className = 'nsRollGlyph';
    stage.appendChild(gOld);
    stage.appendChild(gNew);
    roll.appendChild(stage);
    hostEl.appendChild(roll);

    let rafId = 0, rolling = false, at = 0, fromText = '', toText = '', dir = 1, fontSize = 14;

    const stop = () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      rolling = false;
      hostEl.classList.remove('is-rolling');
      stage.style.transform = '';
    };

    const paintGlyph = (el, text, gap) => {
      const dist = Math.abs(gap);
      if (dist > 0.999) { el.style.opacity = '0'; return; }
      const depth = 1 - sm(0.06, 0.98, dist);
      const z = 0.665 + 0.335 * depth;
      const gain = 1 - sm(0.22, 0.83, dist);
      const ry = (0.137 + 0.863 * depth) * z;
      const py = fontSize * SPAN * gap * (1 - 0.268 * dist);
      el.textContent = text;
      el.style.opacity = gain.toFixed(3);
      el.style.transform = `translate3d(0, ${py.toFixed(2)}px, 0) scale(${z.toFixed(4)}, ${ry.toFixed(4)})`;
    };

    const frame = () => {
      rafId = 0;
      if (isVisibleFn && !isVisibleFn()) { stop(); return; }
      const elapsed = Math.max(0, (nowMs() - at) / 1000);
      const u = sat(elapsed / MOTION_S);
      const p = ease(u);
      const h = (elapsed - MOTION_S) / PULSE_T;
      const press = bump(h, -0.087, 0.194, 0.146);
      const kick = wave(h + 0.05, 13.43, 5.82);
      const tilt = dir * (press - 0.268 * kick);
      const stageY = -0.026 * fontSize * tilt;
      const stageS = 1 - 0.03 * press + 0.023 * kick;
      const stageRot = -0.028 * tilt;
      stage.style.transform = `translate3d(0, ${stageY.toFixed(2)}px, 0) rotate(${stageRot.toFixed(4)}rad) scale(${stageS.toFixed(4)})`;
      paintGlyph(gOld, fromText, -dir * p);
      paintGlyph(gNew, toText, dir * (1 - p));
      if (elapsed < SETTLE_S) {
        if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(frame);
      } else {
        stop();
      }
    };

    const trigger = (prevStr, nextStr, rollDir, syncTarget) => {
      if ((reduceMq && reduceMq.matches) || typeof requestAnimationFrame !== 'function') return;
      if (isVisibleFn && !isVisibleFn()) return;
      if (prevStr === '' || prevStr === nextStr) return;
      if (!rolling) {
        const target = syncTarget || hostEl;
        const cs = typeof window.getComputedStyle === 'function' ? window.getComputedStyle(target) : null;
        if (cs) {
          fontSize = parseFloat(cs.fontSize) || 14;
          roll.style.fontSize = cs.fontSize;
          roll.style.fontWeight = cs.fontWeight;
          roll.style.fontFamily = cs.fontFamily;
        }
        if (rollClass === 'nsRoll' && syncTarget && syncTarget.offsetWidth > 0) {
          roll.style.width = syncTarget.offsetWidth + 'px';
        }
        rolling = true;
        hostEl.classList.add('is-rolling');
      }
      fromText = prevStr;
      toText = nextStr;
      dir = rollDir || 1;
      at = nowMs();
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      frame();
    };

    return { trigger, stop };
  }

  function rollPomoCell(digitEl, prevStr, nextStr, dir) {
    if (!digitEl || !digitEl.closest) return;
    const cell = digitEl.closest('.tCell');
    if (!cell) return;
    let roller = _pomoRollers.get(cell);
    if (!roller) {
      roller = createBendRoller(cell, 'tRoll', () => state.settings.mode === 'pomodoro' && !state.pomodoro.isRunning);
      if (!roller) return;
      _pomoRollers.set(cell, roller);
    }
    roller.trigger(String(prevStr || ''), String(nextStr || ''), dir || 1, digitEl);
  }

  /* ===== 极简苹果开关弹性（提取自 26-switch-apple，无 I/O 符号） ===== */
  function initAppleSwitches() {
    if (typeof document.querySelectorAll !== 'function' || typeof requestAnimationFrame !== 'function') return;
    const reduceMq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceMq && reduceMq.matches) return;
    const switches = document.querySelectorAll('.switch');
    if (!switches || !switches.length) return;
    const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const easeOutCubic = (x) => { const u = clamp01(x); return 1 - (1 - u) ** 3; };
    const springEval = (dt, stiffness, damping) => {
      if (dt <= 0) return 0;
      const w0 = Math.sqrt(stiffness);
      const zeta = damping / (2 * w0);
      if (zeta < 1) {
        const wd = w0 * Math.sqrt(1 - zeta * zeta);
        const env = Math.exp(-zeta * w0 * dt);
        return 1 - env * (Math.cos(wd * dt) + (zeta * w0 / wd) * Math.sin(wd * dt));
      }
      const env = Math.exp(-w0 * dt);
      return 1 - env * (1 + w0 * dt);
    };

    const checkedDesc = (typeof HTMLInputElement !== 'undefined' && Object.getOwnPropertyDescriptor)
      ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')
      : null;

    switches.forEach((sw) => {
      const input = sw.querySelector && sw.querySelector('input[type="checkbox"]');
      if (!input || sw.dataset.appleSw) return;
      sw.dataset.appleSw = '1';
      sw.classList.add('is-js-sw');

      let pos = input.checked ? 1 : 0;
      let startPos = pos;
      let targetPos = pos;
      let snapAt = 0;
      let hasHit = false;
      let pressing = false;
      let pressAt = 0;
      let rafId = 0;
      let lastChecked = Boolean(input.checked);

      const measure = () => {
        const tw = sw.offsetWidth || (sw.classList.contains('sm') ? 34 : 44);
        const th = sw.offsetHeight || (sw.classList.contains('sm') ? 19 : 24);
        const pad = 3;
        const thumbH = Math.max(8, th - pad * 2);
        return { tw, pad, thumbH };
      };

      const paint = (rawPos, stretchPx, scaleVal) => {
        const { tw, pad, thumbH } = measure();
        const thumbW = thumbH + Math.max(0, stretchPx);
        const maxTravel = Math.max(0, tw - pad * 2 - thumbW);
        const tx = maxTravel * rawPos;
        sw.style.setProperty('--sw-w', thumbW.toFixed(2) + 'px');
        sw.style.setProperty('--sw-x', tx.toFixed(2) + 'px');
        sw.style.setProperty('--sw-scale', scaleVal.toFixed(4));
      };

      const step = () => {
        rafId = 0;
        const tNow = nowMs();
        const { thumbH } = measure();
        const pressDt = pressing ? Math.max(0, (tNow - pressAt) / 1000) : 0;
        const pressP = pressing ? clamp01(pressDt / 0.11) : 0;
        const hitDt = hasHit ? Math.max(0, (tNow - snapAt) / 1000) : 99;
        const sp = hasHit ? springEval(hitDt, 380, 25) : 1;
        pos = startPos + (targetPos - startPos) * sp;
        const stretch = pressing
          ? easeOutCubic(pressP) * thumbH * 0.22
          : (hasHit ? Math.max(0, Math.exp(-hitDt * 15) * thumbH * 0.18) : 0);
        const scaleVal = pressing
          ? 1 - 0.018 * easeOutCubic(pressP)
          : (hasHit ? 1 + 0.016 * Math.exp(-hitDt * 13) * Math.sin(hitDt * 28) : 1);
        paint(pos, stretch, scaleVal);
        const animating = (pressing && pressP < 1) || (hasHit && hitDt < 0.58);
        if (animating) {
          rafId = requestAnimationFrame(step);
        } else {
          hasHit = false;
          if (!pressing) paint(targetPos, 0, 1);
        }
      };

      const kick = () => {
        if (!rafId) rafId = requestAnimationFrame(step);
      };

      const triggerToggle = (nextChecked, animate) => {
        const next = nextChecked ? 1 : 0;
        if (next === targetPos && lastChecked === Boolean(nextChecked)) return;
        lastChecked = Boolean(nextChecked);
        startPos = pos;
        targetPos = next;
        pressing = false;
        if (animate) {
          snapAt = nowMs();
          hasHit = true;
          kick();
        } else {
          hasHit = false;
          pos = next;
          paint(pos, 0, 1);
        }
      };

      sw.addEventListener('pointerdown', (e) => {
        if (input.disabled) return;
        const row = sw.closest && sw.closest('.toggleRow');
        if (row && row.classList.contains('is-locked')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pressing = true;
        pressAt = nowMs();
        kick();
      });
      const release = () => {
        if (!pressing) return;
        pressing = false;
        kick();
      };
      sw.addEventListener('pointerup', release);
      sw.addEventListener('pointercancel', release);
      sw.addEventListener('pointerleave', release);

      input.addEventListener('change', () => {
        triggerToggle(input.checked, true);
      });

      if (checkedDesc && checkedDesc.get && checkedDesc.set) {
        try {
          Object.defineProperty(input, 'checked', {
            configurable: true,
            get() { return checkedDesc.get.call(this); },
            set(v) {
              const prev = Boolean(checkedDesc.get.call(this));
              checkedDesc.set.call(this, v);
              const next = Boolean(checkedDesc.get.call(this));
              if (prev !== next) {
                const settingsEl = $('#settings');
                const visible = Boolean(settingsEl && settingsEl.classList.contains('show'));
                triggerToggle(next, visible);
              }
            }
          });
        } catch (err) {}
      }

      paint(pos, 0, 1);
    });
  }

  function initNumStepperRoll() {
    if (typeof document.querySelectorAll !== 'function') return;
    const steppers = document.querySelectorAll('.numStepper');
    if (!steppers || !steppers.length) return;
    const settingsEl = $('#settings');
    const valDesc = (typeof HTMLInputElement !== 'undefined' && Object.getOwnPropertyDescriptor)
      ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
      : null;
    const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    steppers.forEach((stepper) => {
      const input = stepper.querySelector && stepper.querySelector('.nsInput');
      if (!input) return;
      const roller = createBendRoller(stepper, 'nsRoll', () => Boolean(settingsEl && settingsEl.classList.contains('show')));
      if (!roller) return;
      const upBtn = stepper.querySelector('.nsUp');
      const downBtn = stepper.querySelector('.nsDown');

      let lastVal = String(input.value || '');
      let lastBtnDir = 0, lastBtnAt = 0;

      /* 边界禁用（仅非环绕步进器；月/日允许跨月/跨年故保持可用） */
      const syncBounds = () => {
        const id = input.id;
        let disableDown = false, disableUp = false;
        if (id === 'pomoBreakInput') {
          const v = Number(input.value);
          disableDown = Number.isFinite(v) && v <= 1;
          disableUp = Number.isFinite(v) && v >= 60;
        } else if (id === 'pomoWorkHourInput') {
          const total = typeof pomoWorkSaved === 'function' ? pomoWorkSaved() : 0;
          disableDown = total < 60;
          disableUp = total >= 720;
        } else if (id === 'pomoWorkInput') {
          const total = typeof pomoWorkSaved === 'function' ? pomoWorkSaved() : 0;
          disableDown = total <= 1;
          disableUp = total >= 720;
        } else if (id === 'dpYearInput') {
          const v = Number(input.value);
          disableDown = Number.isFinite(v) && v <= 2020;
          disableUp = Number.isFinite(v) && v >= 2099;
        }
        if (downBtn) downBtn.disabled = disableDown;
        if (upBtn) upBtn.disabled = disableUp;
      };

      const triggerInputRoll = (prevStr, nextStr) => {
        if (document.activeElement === input) return;
        const prevNum = Number(prevStr), nextNum = Number(nextStr);
        if (!Number.isFinite(prevNum) || !Number.isFinite(nextNum) || prevNum === nextNum) return;
        const dir = (nowMs() - lastBtnAt < 180 && lastBtnDir) ? lastBtnDir : (Math.sign(nextNum - prevNum) || 1);
        roller.trigger(prevStr, nextStr, dir, input);
      };

      /* 长按连发（420ms 起跳 → 112ms 间隔），触碰边界自动停止 */
      let holdDelay = 0, holdTick = 0, holdBtn = null, holdRepeated = false, swallowClick = false;
      const stopHold = () => {
        if (holdDelay) { clearTimeout(holdDelay); holdDelay = 0; }
        if (holdTick) { clearInterval(holdTick); holdTick = 0; }
        if (holdRepeated) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 0); }
        holdRepeated = false;
        holdBtn = null;
      };

      stepper.addEventListener('pointerdown', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('.nsArrow') : null;
        if (!btn || btn.disabled) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        stopHold();
        holdBtn = btn;
        holdDelay = setTimeout(() => {
          holdDelay = 0;
          if (!holdBtn || holdBtn.disabled) { stopHold(); return; }
          holdRepeated = true;
          holdBtn.click();
          syncBounds();
          holdTick = setInterval(() => {
            if (!holdBtn || holdBtn.disabled) { stopHold(); return; }
            holdBtn.click();
            syncBounds();
          }, 112);
        }, 420);
      });
      stepper.addEventListener('pointerup', stopHold);
      stepper.addEventListener('pointercancel', stopHold);
      stepper.addEventListener('lostpointercapture', stopHold);
      window.addEventListener('blur', stopHold);

      stepper.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('.nsArrow') : null;
        if (!btn) return;
        if (swallowClick && e.isTrusted) {
          swallowClick = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        lastBtnDir = btn.classList.contains('nsUp') ? 1 : -1;
        lastBtnAt = nowMs();
        setTimeout(syncBounds, 0);
      }, true);

      if (valDesc && valDesc.get && valDesc.set) {
        try {
          Object.defineProperty(input, 'value', {
            configurable: true,
            get() { return valDesc.get.call(this); },
            set(v) {
              const prev = String(valDesc.get.call(this) || '');
              valDesc.set.call(this, v);
              const next = String(valDesc.get.call(this) || '');
              lastVal = next;
              triggerInputRoll(prev, next);
              syncBounds();
            }
          });
        } catch (err) { /* 忽略不支持重定义 value 的环境 */ }
      }

      input.addEventListener('focus', () => {
        roller.stop();
        setTimeout(() => { try { input.select(); } catch (e) {} }, 0);
      });
      input.addEventListener('blur', () => { lastVal = String(input.value || ''); syncBounds(); });
      input.addEventListener('change', () => {
        const next = String(input.value || '');
        triggerInputRoll(lastVal, next);
        lastVal = next;
        syncBounds();
      });
      syncBounds();
    });
  }

  /* ===== 分段控件滑动指示胶囊（同步 Pad 底栏非线性弹性弹簧） ===== */
  function initSegmentedPills() {
    if (typeof document.querySelectorAll !== 'function') return;
    const groups = document.querySelectorAll('.sideOpts, .posOpts, .taSideOpts');
    if (!groups || !groups.length) return;
    const reduceMq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    const stepSpring = (s, target, k, zeta, dt) => {
      const c = 2 * zeta * Math.sqrt(k);
      let left = dt;
      while (left > 0.0001) {
        const h = Math.min(0.004, left);
        s.v += ((target - s.x) * k - c * s.v) * h;
        s.x += s.v * h;
        left -= h;
      }
    };
    groups.forEach((wrap) => {
      if (!wrap.querySelectorAll || !wrap.insertBefore) return;
      const btns = wrap.querySelectorAll('.sideOpt, .posOpt');
      if (!btns || btns.length < 2) return;
      const pill = document.createElement('span');
      pill.className = 'segPill';
      pill.setAttribute('aria-hidden', 'true');
      wrap.insertBefore(pill, wrap.firstChild);
      wrap.classList.add('has-seg-pill');

      const xS = { x: 0, v: 0 }, wS = { x: 0, v: 0 };
      let tx = 0, tw = 0, rafId = 0, lastMs = null;

      const paint = () => {
        const stretch = Math.min(12, Math.abs(xS.v) * 0.016);
        const pw = Math.max(0, wS.x + stretch);
        pill.style.width = pw.toFixed(2) + 'px';
        pill.style.transform = `translate3d(${(xS.x - pw / 2).toFixed(2)}px, 0, 0)`;
      };

      const stopRaf = () => {
        if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        rafId = 0; lastMs = null;
      };

      const step = (ms) => {
        rafId = 0;
        const dt = lastMs === null ? 0 : Math.min(0.064, Math.max(0, (ms - lastMs) / 1000));
        lastMs = ms;
        stepSpring(xS, tx, 155, 0.68, dt);
        stepSpring(wS, tw, 165, 0.72, dt);
        const minCx = tw / 2 - 4;
        const maxCx = (wrap.clientWidth || (tx + tw / 2)) - tw / 2 + 4;
        if (xS.x < minCx) { xS.x = minCx; xS.v = 0; }
        if (xS.x > maxCx) { xS.x = maxCx; xS.v = 0; }
        paint();
        if (Math.abs(xS.x - tx) + Math.abs(xS.v) < 0.08 && Math.abs(wS.x - tw) + Math.abs(wS.v) < 0.08) {
          xS.x = tx; xS.v = 0; wS.x = tw; wS.v = 0;
          paint();
          lastMs = null;
          return;
        }
        if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(step);
      };

      const sync = (animate) => {
        const active = wrap.querySelector('.sideOpt.active, .posOpt.active');
        if (!active) { pill.classList.remove('ready'); stopRaf(); return; }
        const left = active.offsetLeft || 0;
        const width = active.offsetWidth || 0;
        if (width <= 0) return;
        tx = left + width / 2;
        tw = width;
        if (!animate || !pill.classList.contains('ready') || (reduceMq && reduceMq.matches) || typeof requestAnimationFrame !== 'function') {
          stopRaf();
          xS.x = tx; xS.v = 0; wS.x = tw; wS.v = 0;
          pill.classList.add('ready');
          paint();
        } else {
          const dx = tx - xS.x;
          if (Math.abs(dx) > 1) xS.v += Math.sign(dx) * Math.min(240, 80 + Math.abs(dx) * 1.4);
          if (!rafId) {
            lastMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            rafId = requestAnimationFrame(step);
          }
        }
      };

      if (window.MutationObserver) {
        new MutationObserver(() => sync(true)).observe(wrap, {
          subtree: true, attributes: true, attributeFilter: ['class']
        });
      }
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => sync(false)).observe(wrap);
      }
      sync(false);
    });
  }

  /* ===== 关于页首卡连点 5 次全屏彩蛋 ===== */
  function initAboutEasterEgg() {
    if (typeof document.querySelector !== 'function') return;
    const hero = document.querySelector('#tab-about > .aboutHero');
    if (!hero) return;
    let clicks = 0, lastClick = 0, tiltTimer = 0, running = false;

    const launchEgg = () => {
      if (running || !document.body || typeof document.createElement !== 'function') return;
      running = true;
      const logo = hero.querySelector ? hero.querySelector('.abLogo') : null;
      const rect = logo && logo.getBoundingClientRect ? logo.getBoundingClientRect() : null;
      const vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
      const startW = rect && rect.width ? rect.width : 72;
      const startH = rect && rect.height ? rect.height : 72;
      const startX = rect ? (rect.left + startW / 2) : (vw / 2);
      const startY = rect ? (rect.top + startH / 2) : (vh / 2);

      const overlay = document.createElement('div');
      overlay.className = 'eggOverlay';
      overlay.setAttribute('aria-hidden', 'true');
      document.body.appendChild(overlay);
      hero.classList.add('egg-flying');

      const fly = document.createElement('img');
      fly.className = 'eggFlyLogo';
      fly.src = (logo && logo.getAttribute && logo.getAttribute('src')) || 'assets/icons/app-icon-192.png';
      fly.style.width = startW + 'px';
      fly.style.height = startH + 'px';
      fly.style.transform = `translate3d(${(startX - startW / 2).toFixed(1)}px, ${(startY - startH / 2).toFixed(1)}px, 0) scale(1) rotate(-7deg)`;
      overlay.appendChild(fly);

      const dropSpecs = [
        { cls: 'eggWord', text: '辰笺', deg: -90, rad: 210, rot: -8, delay: 720 },
        { cls: 'eggChip', text: '25:00', deg: -60, rad: 235, rot: 12, delay: 790 },
        { cls: 'eggStar', text: '✦', deg: -30, rad: 185, rot: 28, delay: 860 },
        { cls: 'eggWord', text: '静候时辰', deg: 0, rad: 255, rot: 10, delay: 930 },
        { cls: 'eggSwitch', text: '', deg: 30, rad: 225, rot: -14, delay: 1000 },
        { cls: 'eggWord', text: '专注当下', deg: 60, rad: 245, rot: 16, delay: 1070 },
        { cls: 'eggStar', text: '✦', deg: 90, rad: 200, rot: -32, delay: 1140 },
        { cls: 'eggChip', text: 'v2.5.1', deg: 120, rad: 240, rot: -12, delay: 1210 },
        { cls: 'eggWord', text: '律己以待', deg: 150, rad: 225, rot: 15, delay: 1280 },
        { cls: 'eggWord', text: '化屏为时', deg: 180, rad: 260, rot: -10, delay: 1350 },
        { cls: 'eggStar', text: '✦', deg: 210, rad: 195, rot: 36, delay: 1420 },
        { cls: 'eggWord', text: '星辰为伴', deg: 240, rad: 235, rot: -16, delay: 1490 }
      ];
      const drops = dropSpecs.map((sp) => {
        const d = document.createElement('div');
        d.className = 'eggDrop ' + sp.cls;
        if (sp.text) d.textContent = sp.text;
        d.style.opacity = '0';
        d.style.transform = 'translate(-50%, -50%) translate3d(0, 0, 0) scale(.35)';
        overlay.appendChild(d);
        return { el: d, sp };
      });

      const finale = document.createElement('div');
      finale.className = 'eggFinale';
      const msg = '前途漫漫，星河与你。';
      const orangeSet = new Set([2, 3, 5, 6]);
      const charEls = Array.from(msg).map((ch, idx) => {
        const span = document.createElement('span');
        span.className = 'eggChar ' + (orangeSet.has(idx) ? 'orange' : 'white');
        span.textContent = ch;
        finale.appendChild(span);
        return span;
      });
      overlay.appendChild(finale);

      const timers = [];
      const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); };
      const launchedAt = Date.now();
      const cleanup = (returnMain = true) => {
        timers.forEach(clearTimeout);
        overlay.classList.add('out');
        if (returnMain) {
          const closeBtn = $('#sClose');
          if (closeBtn && typeof closeBtn.click === 'function') closeBtn.click();
        }
        setTimeout(() => {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          hero.classList.remove('egg-flying', 'egg-tilt');
          running = false;
        }, 480);
      };
      overlay.addEventListener('click', () => {
        if (Date.now() - launchedAt < 1200) return;
        cleanup(false);
      });

      if (state.settings.soundEnabled && window.StudySound && typeof window.StudySound.playBreakChime === 'function') {
        window.StudySound.playBreakChime();
      }

      /* 第 1 步：淡入背景，图标边飞向正中边旋转 3 圈变大 */
      requestAnimationFrame(() => {
        overlay.classList.add('show');
        fly.style.transition = 'transform 2.0s cubic-bezier(.22, 1, .36, 1), opacity .7s ease, filter .7s ease';
        fly.style.transform = `translate3d(${(vw / 2 - startW / 2).toFixed(1)}px, ${(vh / 2 - startH / 2).toFixed(1)}px, 0) scale(2.2) rotate(1080deg)`;
      });

      /* 第 2 步：旋转途中向周围 360° 均匀散落文字与小组件 */
      const kScale = Math.min(1, Math.min(vw, vh) / 760);
      drops.forEach(({ el, sp }) => {
        later(() => {
          const radAng = sp.deg * Math.PI / 180;
          const sx = Math.round(Math.cos(radAng) * sp.rad * kScale);
          const sy = Math.round(Math.sin(radAng) * sp.rad * kScale);
          el.style.transition = 'transform 1.75s cubic-bezier(.16, .84, .32, 1), opacity .55s ease, filter .65s ease';
          el.style.opacity = '1';
          el.style.transform = `translate(-50%, -50%) translate3d(${sx}px, ${sy}px, 0) rotate(${sp.rot}deg) scale(1)`;
        }, sp.delay);
      });

      /* 第 3 步：图标与散落组件一齐模糊消散 */
      later(() => {
        fly.style.opacity = '0';
        fly.style.filter = 'blur(10px)';
        fly.style.transform = `translate3d(${(vw / 2 - startW / 2).toFixed(1)}px, ${(vh / 2 - startH / 2).toFixed(1)}px, 0) scale(2.65) rotate(1260deg)`;
        drops.forEach(({ el, sp }) => {
          const radAng = sp.deg * Math.PI / 180;
          const sx = Math.round(Math.cos(radAng) * sp.rad * kScale * 1.22);
          const sy = Math.round(Math.sin(radAng) * sp.rad * kScale * 1.22);
          el.style.opacity = '0';
          el.style.filter = 'blur(8px)';
          el.style.transform = `translate(-50%, -50%) translate3d(${sx}px, ${sy}px, 0) rotate(${sp.rot * 1.3}deg) scale(.65)`;
        });
      }, 3300);

      /* 第 4 步：打字效果逐字浮现（橙色与淡白色交错） */
      const typeStart = 3950, typeStep = 235;
      charEls.forEach((span, idx) => {
        later(() => span.classList.add('on'), typeStart + idx * typeStep);
      });

      /* 第 5 步：打完后缓缓变大一格，停留片刻再先慢后快非线性持续放大并消失 */
      const typedAt = typeStart + charEls.length * typeStep + 320;
      later(() => finale.classList.add('step-up'), typedAt);
      later(() => finale.classList.add('zoom-out'), typedAt + 1900);
      later(cleanup, typedAt + 3850);
    };

    hero.addEventListener('click', () => {
      if (running) return;
      const now = Date.now();
      if (now - lastClick > 1600) clicks = 0;
      clicks++;
      lastClick = now;
      clearTimeout(tiltTimer);
      hero.classList.add('egg-tilt');
      if (clicks < 5) {
        tiltTimer = setTimeout(() => hero.classList.remove('egg-tilt'), 320);
        return;
      }
      clicks = 0;
      launchEgg();
    });
  }

  /* ===== 主初始化入口 ===== */
  function init() {
    /* v2.2.0：先把 HTML 里所有 <span data-ic="…"> 填成圆角 SVG 图标，
       首帧在 html.booting（整层透明）里完成，用户看不到替换过程 */
    U.mountIcons();
    bindEvents();
    initSettingsTabs();
    initAmbientMixer();
    initParticles();
    initSetTodos();
    initCustomDatePicker();
    initNumStepperRoll();
    initAppleSwitches();
    initSegmentedPills();
    initAboutEasterEgg();
    setupShortcuts();
    setupOnboard();
    bindSizeControl();
    /* v1.11.1：任意滑块拖动时同步填充比例（事件委托，新增滑块无需单独绑定） */
    if (document.addEventListener) {
      document.addEventListener('input', (e) => {
        const t = e.target;
        if (t && t.type === 'range') paintRange(t);
      }, true);
    }
    paintAllRanges();

    preloadFonts();
    applyFont(); syncSize(); applyFlip(); applySecStyle(); syncSecStyleButtons();
    initAboutIcon();   // 关于页图标按系统深浅选 1 / 2 并监听切换
    applyDate(); applyMottoSetting(); renderTodos();
    /* v2.3.0：启动时就把「倒计时位置」「触控反馈」按存档摆好 —— 之前只在打开设置时
       才应用，方案 B 的用户刷新后会看到倒计时还挂在日期下面 */
    applyCountdownPos();
    applyTapFx();
    applyClockGlass();   // v2.4.2：玻璃效果按存档摆好，刷新后不用先进一次设置
    startMottoRotation();   // 名句每 5 分钟自动翻页
    window.addEventListener('resize', () => {
      clearTimeout(relayoutTimer);
      relayoutTimer = setTimeout(relayoutForViewport, 140);
      /* 裁剪用 px 定位，窗口尺寸变了要按新尺寸重算，否则裁剪区域会偏 */
      refreshBgCrop();
      if (window.StudyWindowRain) window.StudyWindowRain.resize();
    });
    hydrateTimers();
    setMode(state.settings.mode || 'clock', true); // 启动时不弹出模式栏
    updateVisibility();
    tick(); // 立即渲染并启动唯一心跳

    initBackgroundStorage(); // 异步，不阻塞上面的渲染
    setTimeout(dismissSplash, 2800); // 兜底：壁纸迟迟未就绪也按时淡出启动页
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    if (!TOUCH) armHide();
  }

  init();
})();
