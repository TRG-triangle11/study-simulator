/**
 * smoke.js — 自习模拟器 v1.3 离线自测（零依赖，Node 原生运行）
 *
 *   node tests/smoke.js
 *
 * 覆盖：
 *   1. util.js 纯函数（本地日期、计时状态机、时长换算）
 *   2. index.html 中 DOM id 与 JS 引用的静态一致性
 *   3. 资源引用（CSS 字体 / 壁纸路径）是否全部存在
 *   4. 在最小 DOM stub 中依次加载全部脚本，验证初始化链路不抛错
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;

function check(name, fn) {
  try { fn(); console.log('  PASS  ' + name); passed++; }
  catch (e) { console.error('  FAIL  ' + name + ' :: ' + (e && e.message)); failed++; }
}

console.log('\n[1] util.js 纯函数');
const U = require(path.join(ROOT, 'util.js'));
check('版本号为 1.11.0', () => assert.strictEqual(U.VERSION, '1.11.0'));
check('本地日期在 UTC+8 凌晨不跨日', () => {
  assert.strictEqual(U.localDateKey(new Date(2026, 10, 13, 0, 30)), '2026-11-13');
  assert.strictEqual(U.localDateKey(new Date(2026, 0, 1, 7, 59)), '2026-01-01');
});
check('非法日期被拒绝', () => {
  assert.strictEqual(U.parseLocalDate('2026-02-30'), null);
  assert.strictEqual(U.parseLocalDate('bad'), null);
  const d = U.parseLocalDate('2026-12-12');
  assert.strictEqual(d.getMonth(), 11);
});
check('addDays 跨月正确', () => {
  assert.strictEqual(U.localDateKey(U.addDays(new Date(2026, 0, 31), 1)), '2026-02-01');
});
check('番茄钟剩余时间由绝对时间戳推导', () => {
  const now = 1700000000000;
  assert.strictEqual(U.pomodoroRemaining({ isRunning: true, endAt: now + 65000 }, now), 65);
  assert.strictEqual(U.pomodoroRemaining({ isRunning: true, endAt: now - 100 }, now), 0);
  assert.strictEqual(U.pomodoroRemaining({ isRunning: false, remaining: 42 }, now), 42);
});
check('目标倒数只按自然日计算', () => {
  assert.strictEqual(U.daysUntil(U.localDateKey(U.addDays(new Date(), 287))), 287);
  assert.strictEqual(U.daysUntil(U.localDateKey(new Date())), 0);
  assert.strictEqual(U.daysUntil(U.localDateKey(U.addDays(new Date(), -5))), 0);
  assert.strictEqual(U.daysUntil('bad'), 0);
});
check('时长格式化与 1.2 记录兼容', () => {
  assert.strictEqual(U.recordSeconds({ durationMinutes: 25 }), 1500);
  assert.strictEqual(U.recordSeconds({ durationSeconds: 90 }), 90);
  assert.strictEqual(U.formatDuration(3600), '1 小时');
  assert.strictEqual(U.formatDuration(1500), '25 分钟');
});
check('正计时由墙钟差推导（不逐秒累加）', () => {
  const now = 1700000000000;
  assert.strictEqual(U.stopwatchElapsed({ baseElapsed: 10, startedAt: now - 3000, isRunning: true }, now), 13);
  assert.strictEqual(U.stopwatchElapsed({ baseElapsed: 90, isRunning: false }, now), 90);
  assert.deepStrictEqual(U.splitHMS(3600 + 120 + 3), { h: 1, m: 2, s: 3 });
});
check('clamp 对非法值回退', () => {
  assert.strictEqual(U.clamp(undefined, 1, 5, 2), 2);
  assert.strictEqual(U.clamp(99, 1, 5, 2), 5);
});

console.log('\n[2] DOM 引用一致性');
check('JS 中引用的 #id 均存在于 index.html', () => {
  const html = read('index.html');
  const js = ['app.js', 'particles.js', 'ambient.js', 'db.js'].map(read).join('\n');
  const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  const refs = new Set(Array.from(js.matchAll(/\$\('#([A-Za-z0-9_-]+)'\)/g), (m) => m[1]));
  const runtimeCreated = new Set(['particleCanvas']); // 运行时由 JS 创建
  const missing = [...refs].filter((id) => !ids.has(id) && !runtimeCreated.has(id));
  assert.deepStrictEqual(missing, []);
});
check('index.html 脚本加载顺序正确（util 最先）', () => {
  const html = read('index.html');
  const order = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1].split('?')[0]);
  assert.deepStrictEqual(order, ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'window-rain.js', 'app.js']);
});
check('模式栏为时钟 / 番茄钟 / 正计时 / 禅意，大时钟常驻', () => {
  const html = read('index.html');
  const bar = html.match(/<div id="modeBar"[\s\S]*?<\/div>/);
  assert.ok(bar, '未找到模式栏');
  assert.ok(bar[0].includes('data-mode="stopwatch"'), '正计时按钮缺失');
  assert.ok(bar[0].includes('>正计时</button>'), '正计时按钮文案缺失');
  assert.ok(!bar[0].includes('data-mode="target"'), '倒数日按钮仍存在');
  assert.ok(!/\(\d\)/.test(bar[0]), '按钮文案仍含括号数字');
  assert.ok(bar[0].includes('>时钟</button>'));
  assert.ok(bar[0].includes('>番茄钟</button>'));
  assert.ok(html.includes('id="countdownLine"'), '缺少倒数文字行');
  assert.ok(!html.includes('id="targetTitle"'), '旧倒数标题元素未移除');
  const css = read('style.css');
  assert.ok(!css.includes('[data-mode="target"]'), 'CSS 仍存在隐藏大时钟的倒数日规则');
  const app = read('app.js');
  assert.ok(app.includes("(state.settings.showDate && m === 'clock')"), '日期未限制为仅时钟模式显示（v1.7.8 用户要求）');
  assert.ok(app.includes("if (!['clock', 'pomodoro', 'stopwatch'].includes(initialSettings.mode))"), '旧设置未做模式回落兼容');
});
check('正计时链路完整（渲染 / 控制 / 归档 / 旧数据兼容）', () => {
  const app = read('app.js');
  ['function renderStopwatchTime', 'function startStopwatch', 'function pauseStopwatch',
    'function resetStopwatch', "queuePendingRecord('stopwatch', delta, now)",
    'stopwatch: persisted.stopwatch', 'const p = t.pomodoro || t, s = t.stopwatch || {};']
    .forEach((frag) => assert.ok(app.includes(frag), '缺少 ' + frag));
  assert.ok(app.includes('elTS.textContent = pad(s)'), '番茄钟/正计时秒位未实时渲染（v1.7.8 重做时长格式）');
});
check('目标倒计时配置集中在「日期待办」页', () => {
  const html = read('index.html');
  const start = html.indexOf('<div class="sTabPane" id="tab-date-todo">');
  const end = html.indexOf('<!-- Tab 4', start);
  const focusStart = html.indexOf('<div class="sTabPane" id="tab-focus">');
  assert.ok(focusStart > 0 && start > focusStart && end > start, '设置页结构异常');
  const pane = html.slice(start, end), focusPane = html.slice(focusStart, start);
  assert.ok(pane.includes('目标倒计时'), '缺少目标倒计时分组');
  ['swCountdown', 'targetTitleInput', 'dpYearInput', 'dpMonthInput', 'dpDayInput', 'targetDateInput']
    .forEach((id) => assert.ok(pane.includes('id="' + id + '"'), id + ' 不在日期待办页'));
  assert.ok(!focusPane.includes('targetTitleInput'), '目标名称仍留在专注计时页');
  assert.ok(!focusPane.includes('swCountdown'), '倒计时开关仍留在专注计时页');
  assert.strictEqual((html.match(/id="swCountdown"/g) || []).length, 1, '倒计时开关重复');
});

check('静态资源带版本参数，避免改完仍用旧缓存', () => {
  const html = read('index.html');
  assert.ok(/style\.css\?v=/.test(html), '样式表未带版本参数');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1]);
  assert.ok(scripts.length >= 6 && scripts.every((s) => /\?v=/.test(s)), '存在未带版本参数的脚本');
});
check('秒数样式：开关 + 两档 + 实时预览，关闭即收起', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  assert.ok(html.includes('id="secPreview"'), '缺少秒样式预览');
  assert.ok(app.includes("$('#secPreview')"), '预览未与秒样式联动');
  assert.ok(app.includes('syncSecStyleButtons();'), '初始未同步按钮选中态');
  // 关闭秒针时只有「缩小 / 等大」两档，且没有第三个「关闭」按钮
  const opts = html.match(/<div class="posOpts" id="secStyleOpts">[\s\S]*?<\/div>/);
  assert.ok(opts, '未找到秒数选项容器');
  assert.strictEqual((opts[0].match(/class="posOpt"/g) || []).length, 2, '秒数选项不是两档');
  assert.ok(html.includes('>缩小</button>') && !html.includes('>紧凑</button>'), '档位文案未改为「缩小」');
  assert.ok(html.includes('class="pvInner"') || html.includes("class='pvInner'"), '预览缺少基线对齐内层');
  // 左列两档 + 右侧预览：容器横向 flex，选项列纵向
  assert.ok(/\.secBody \{[\s\S]*?display: flex/.test(css) && /\.secBody \.posOpts \{[\s\S]*?flex-direction: column/.test(css), '秒数区域未排成左列按钮 + 右侧预览');
  // 收起由 applySecStyle 统一驱动（开关、模式切换都走这里）
  const body = app.slice(app.indexOf('function applySecStyle'), app.indexOf('function syncSecStyleButtons'));
  assert.ok(body.includes("classList.toggle('collapsed', !showSec)"), '关闭秒针未收起选项与预览');
  assert.ok(css.includes('.secBody.collapsed') && /max-height:\s*0/.test(css), '缺少收起时的折叠样式');
});

check('设置搜索框存在且可跨分类跳转', () => {
  const html = read('index.html');
  const app = read('app.js');
  assert.ok(html.includes('id="settingsSearch"'), '缺少搜索输入框');
  assert.ok(html.includes('id="sSearchResults"'), '缺少搜索结果容器');
  assert.ok(app.includes('function initSettingsSearch'), '缺少搜索逻辑');
  assert.ok(app.includes("querySelectorAll('.sTabPane')"), '未跨分类收集设置项');
  assert.ok(app.includes('scrollIntoView'), '搜索结果未定位到目标');
  assert.ok(app.includes('function resetSettingsSearch'), '关闭设置未重置搜索');
});

check('v1.4.3：设置头部搜索 + 结果覆盖层 + 拼音搜索', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  // 标题简化为「设置」，版本号在其下方
  assert.ok(/<div class="sTitle">\s*<h2>设置<\/h2>\s*<span class="ver">/.test(html), '标题未改为「设置 + 下方版本号」');
  // 搜索框位于头部（在 Tab 之前），结果层在内容容器内
  const head = html.indexOf('class="sHeader"');
  const search = html.indexOf('class="sSearch"');
  const tabs = html.indexOf('class="sTabs"');
  assert.ok(head > -1 && search > head && search < tabs, '搜索框未移入标题行');
  assert.ok(html.includes('class="sMain"'), '缺少内容容器 sMain');
  assert.ok(html.indexOf('id="sSearchResults"') > html.indexOf('id="sBody"'), '结果层未覆盖在内容区');
  // 图标改为矢量 SVG，避免字形基线偏移
  assert.ok(/<svg class="sSearchIcon"/.test(html), '搜索图标不是 SVG');
  // 搜索框右对齐、宽度收窄，右侧按钮不被挤压换行
  assert.ok(/\.sSearch \{[\s\S]*?flex: 0 1 330px/.test(css), '搜索框未收窄并右对齐');
  assert.ok(/\.sLink \{[\s\S]*?white-space: nowrap/.test(css), '标题行按钮可能被挤压换行');
  assert.ok(css.includes('.sSearchResults {\n  position: absolute'), '结果层未绝对定位覆盖');
  // 搜索时内容区只压暗、不隐藏（否则底下的设置会消失，失去位置感）
  assert.ok(!/#settingsBox\.searching \.sBody \{[^}]*display:\s*none/.test(css), '搜索时仍在隐藏内容区');
  assert.ok(/#settingsBox\.searching \.sBody \{[^}]*opacity/.test(css), '搜索时未压暗内容区');
  // 拼音匹配
  assert.ok(app.includes('scoreOf') && app.includes('isSubseq'), '缺少拼音 / 模糊打分');
  assert.strictEqual(U.toPinyin('字体'), 'ziti');
  assert.strictEqual(U.toPinyinInitials('时间字体'), 'sjzt');
  assert.strictEqual(U.toPinyin('背景壁纸').includes('bizhi'), true);
  assert.strictEqual(U.toPinyin('番茄钟'), 'fanqiezhong');
  // 搜索时打字不改变当前分类，点击后才跳转
  assert.ok(app.includes("results.addEventListener('click'"), '缺少点击空白关闭结果层');
});

check('秒数样式切换立即生效（v1.4.1 回归）', () => {
  const app = read('app.js');
  const from = app.indexOf('function updateVisibility');
  const body = app.slice(from, app.indexOf('function setMode', from));
  assert.ok(body.length > 0, '未找到 updateVisibility');
  assert.ok(/applySecStyle\(\)/.test(body), 'updateVisibility 未应用秒数样式，切换会延迟生效');
  assert.ok(!/^\s*syncGhostSeconds\(\);/m.test(body), '仍停留在只同步暗段、不更新 sec-eq 状态');
});

check('v1.4.0 新增：名句库 / 关闭秒针 / 壁纸浮窗 / 分组折叠', () => {
  const app = read('app.js');
  const html = read('index.html');
  const from = app.indexOf('const MOTTO_LIST');
  const block = app.slice(from, app.indexOf('];', from));
  const items = block.split('\n').filter((l) => /^\s*"/.test(l))
    .map((l) => l.trim().replace(/^"/, '').replace(/",?$/, ''));
  assert.ok(items.length >= 100, '名句不足 100 条，当前 ' + items.length);
  assert.ok(items.every((m) => m.length <= 40), '存在过长名句');
  assert.ok(html.includes('id="swSec"'), '缺少秒数开关');
  assert.ok(!html.includes('data-sec="off"'), '仍是三选一，未改为开关 + 两档');
  assert.ok(html.includes('id="secBody"'), '缺少可收起的秒数选项容器');
  assert.ok(app.includes('state.settings.showSec = this.checked'), '开关未与显示秒数联动');
  assert.ok(html.includes('id="bgEntry"') && html.includes('id="bgDetail"'), '壁纸未改为入口 + 浮窗');
  assert.ok(app.includes('initGroupCollapse'), '缺少分组折叠逻辑');
  assert.ok(!html.includes('（自动补天数）') && !html.includes('（支持上下键调节或点击日历）'), '括号备注未删除');
  assert.ok(app.includes('preloadFonts'), '缺少字体预加载');
});

check('v1.5.0：PWA 可安装（manifest / sw / 图标 / iOS 主屏）', () => {
  const html = read('index.html');
  // 头部必需项
  assert.ok(html.includes('viewport-fit=cover'), '缺少 viewport-fit=cover，刘海屏会留白');
  assert.ok(html.includes('rel="manifest"'), '缺少 manifest 引用');
  assert.ok(html.includes('apple-mobile-web-app-capable'), '缺少 iOS 全屏 meta');
  assert.ok(html.includes('apple-touch-icon'), '缺少 iOS 主屏图标');
  // v1.7.2：meta theme-color 已移除（iPadOS PWA 会用它染状态栏与底部安全区，造成壁纸上下黑条），
  // Android 所需的 theme_color 保留在 manifest.webmanifest 中
  assert.ok(!html.includes('name="theme-color"'), 'meta theme-color 应已移除');

  // manifest 结构与图标文件
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.strictEqual(manifest.display, 'standalone');
  assert.ok(manifest.start_url && manifest.name, 'manifest 缺少 name / start_url');
  const purposes = manifest.icons.map((i) => i.purpose || 'any');
  assert.ok(purposes.includes('any') && purposes.includes('maskable'), 'manifest 缺少 any / maskable 图标');
  manifest.icons.forEach((i) => {
    const p = path.join(ROOT, i.src);
    assert.ok(fs.existsSync(p), '缺少图标文件 ' + i.src);
    const buf = fs.readFileSync(p);
    assert.strictEqual(buf.slice(1, 4).toString('ascii'), 'PNG', i.src + ' 不是 PNG');
  });

  // Service Worker：预缓存清单里的文件都要真实存在，否则离线会缺件
  const sw = read('sw.js');
  const shell = (sw.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
  const urls = Array.from(shell.matchAll(/'([^']+)'/g), (m) => m[1]).filter((u) => u.startsWith('./'));
  assert.ok(urls.length >= 15, 'SW 预缓存清单过少');
  urls.forEach((u) => {
    const rel = u.replace(/^\.\//, '').split('?')[0];
    if (!rel || rel === '') return;
    assert.ok(fs.existsSync(path.join(ROOT, rel)), 'SW 预缓存了不存在的文件: ' + u);
  });
  // file:// 下不注册，避免控制台报错
  assert.ok(html.includes("/^https?:$/.test(location.protocol)"), 'SW 注册缺少协议判断');
});

check('v1.6.0：屏幕效果总开关 + 窗户雨滴接入完整', () => {
  const html = read('index.html');
  const app = read('app.js');
  const fx = read('window-rain.js');
  const css = read('style.css');

  // 结构：一个总开关 + 五个同级选项，「无」与旧的独立玻璃雨滴开关都已移除
  assert.ok(html.includes('id="swScreenFx"'), '缺少屏幕效果总开关');
  assert.ok(html.includes('data-effect="windowRain"'), '缺少窗户雨滴选项');
  assert.ok(!html.includes('data-effect="none"'), '「无」选项应已删除');
  assert.ok(!html.includes('swGlassRain'), '旧玻璃雨滴开关应已移除');
  assert.ok(html.includes('window-rain.js'), '页面未加载 window-rain.js');

  // 联动：统一刷新入口，开关与选项都走同一条链路
  assert.ok(app.includes('function applyScreenFx'), '缺少统一刷新入口 applyScreenFx');
  assert.ok(app.includes('window.StudyWindowRain.setEnabled'), '开关未与特效联动');
  assert.ok(app.includes('syncWindowRainBackdrop'), '壁纸或暗化变化未重新采样底图');
  assert.ok(app.includes("state.settings.screenFx = true"), '点选项未自动开启屏幕效果');
  assert.ok(!app.includes('glassRain: false'), '旧默认项 glassRain 未清理');

  // 第三方库：本地自托管 + 许可证 + 透明叠加改造 + 能力检测
  assert.ok(fx.includes('assets/vendor/raindrop-fx.min.js'), '未引用本地 vendored 库');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/vendor/raindrop-fx.min.js')), '第三方库文件缺失');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/vendor/LICENSE-raindrop-fx.txt')), '第三方许可证缺失');
  assert.ok(fx.includes('__overlay'), '未启用透明叠加改造');
  assert.ok(fx.includes("getContext('webgl2')"), '缺少 WebGL2 能力检测');
  assert.ok(fx.includes('visibilitychange'), '缺少后台暂停');
  assert.ok(fx.includes('devicePixelRatio'), '缺少高分屏适配');

  // 样式：画布层级 + 选项组收起
  assert.ok(css.includes('#rainDropFx'), '缺少画布层级样式');
  assert.ok(css.includes('.fxBody.collapsed'), '缺少选项组收起样式');
});

check('v1.5.0：窄屏排版与安全区', () => {
  const app = read('app.js');
  const css = read('style.css');
  assert.ok(app.includes('function fitToWidth'), '缺少窄屏字号回缩');
  assert.ok(app.includes('relayoutForViewport'), '缺少旋转/缩放后的重排');
  assert.ok(css.includes('env(safe-area-inset-top'), '缺少刘海安全区适配');
  assert.ok(css.includes('100dvh'), '缺少动态视口高度（iOS 工具栏）适配');
});

check('v1.7.0：触摸端交互 + 设置内待办 + 字体子集', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  const sw = read('sw.js');

  // 触摸端：面板隐藏 + 热区逻辑；桌面 mousemove 逻辑保留
  assert.ok(css.includes('.todoZone { display: none !important; }'), '触摸端待办面板未隐藏');
  assert.ok(css.includes('#topHotzone') && css.includes('#fsHotzone'), '缺少触摸热区样式');
  assert.ok(app.includes("id = 'topHotzone'") && app.includes("id = 'fsHotzone'"), '触摸热区未创建');
  assert.ok(app.includes('document.addEventListener(\'mousemove\''), '桌面鼠标感应被误删');
  assert.ok(!/@media \(hover: none\) \{\s*body:not\(\.zen-mode\) #modeBar/.test(css), '触摸端模式栏仍强制常显');

  // 待办设置化：显示区域 / 列表 / 添加入口
  assert.ok(html.includes('id="todoSideOpts"') && html.includes('id="stTodoList"'), '缺少设置内待办管理');
  assert.ok(html.includes('id="stTodoAddBtn"'), '缺少 + 添加入口');
  assert.ok(html.includes('id="todoSizeRange"') && html.includes('id="todoOpacityRange"'), '字号/透明度设置丢失');
  assert.ok(app.includes("state.settings.todoSide || 'L'"), '显示区域设置未生效');
  assert.ok(app.includes('function renderSetTodos'), '缺少设置内待办渲染');

  // 氛围按钮圆形化：SVG 图标 + 圆形容器
  assert.ok(html.includes('id="ambientBtn"') && /<svg[^>]*stroke="currentColor"/.test(html), '氛围按钮缺少声音图标');
  assert.ok(css.includes('border-radius: 50%') && css.includes('#ambientBtn.playing'), '氛围按钮未圆形化');

  // 字体子集：文件显著缩小且关键 URL 带版本参数（穿透 SW 旧缓存）
  ['regular', 'bold'].forEach((w) => {
    const f = 'assets/fonts/harmonyos-sans-sc-' + w + '.woff2';
    const size = fs.statSync(path.join(ROOT, f)).size;
    assert.ok(size < 1024 * 1024, f + ' 未子集化（' + (size / 1024).toFixed(0) + 'KB）');
  });
  assert.ok(css.includes('harmonyos-sans-sc-regular.woff2?v='), '字体 URL 缺少版本参数');
  assert.ok(sw.includes('harmonyos-sans-sc-regular.woff2?v='), 'SW 外壳字体缺少版本参数');
});

check('v1.7.2：PWA 黑边修复 + 按钮移位 + 数码管预览', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  // iOS PWA 不再用 meta theme-color 染状态栏（manifest 的 theme_color 保留给 Android）
  assert.ok(!html.includes('name="theme-color"'), 'meta theme-color 应移除');
  assert.ok(html.includes('apple-mobile-web-app-status-bar-style" content="black-translucent'), 'black-translucent 缺失');
  // 氛围按钮在左下，面板锚点同步
  const ambCss = css.slice(css.indexOf('#ambientBtn {'), css.indexOf('#ambientBtn {') + 400);
  assert.ok(ambCss.includes('left: calc(28px + var(--safe-left'), '氛围按钮未移至左下');
  const panelCss = css.slice(css.indexOf('#ambientPanel {'), css.indexOf('#ambientPanel {') + 400);
  assert.ok(panelCss.includes('left: 28px'), '混音面板锚点未同步');
  // 触摸端圆形全屏按钮
  assert.ok(html.includes('id="fsRoundBtn"') && html.includes('icoExpand'), '缺少圆形全屏按钮');
  assert.ok(css.includes('#fsRoundBtn.on .icoCompress'), '全屏态图标切换缺失');
  assert.ok(app.includes('updateFsRound'), '全屏按钮状态未联动');
  // 数码管预览专项修正
  assert.ok(css.includes('.fdPre.segment'), '缺少数码管预览修正样式');
  assert.ok(app.includes("' segment'"), '预览未打 segment 类');
});

console.log('\n[3] 资源文件完整性');
check('v1.9.1：字体顺序 / 字重档位滑块 / 单档字体隐藏', () => {
  const app = read('app.js');
  const html = read('index.html');
  // Outfit 移到第二位，其余顺移
  const fontsBlock = (app.match(/const FONTS = \[([\s\S]*?)\n  \];/) || [])[1] || '';
  const order = Array.from(fontsBlock.matchAll(/\{ id: '(\w+)'/g), (m) => m[1]);
  assert.deepStrictEqual(order, ['modern', 'outfit', 'dseg7', 'spacemono', 'plexmono'], '字体顺序不符');
  // 档位滑块（索引 0..n-1），界面不出现 100-900 数字与说明行
  assert.ok(html.includes('id="clockWeightRange" min="0" max="5" step="1"'), '字重滑块不是档位式');
  assert.ok(html.includes('<output id="clockWeightOut">粗</output>'), '输出仍显示数字');
  assert.ok(!html.includes('clockWeightHint'), '仍显示字重说明行');
  assert.ok(!app.includes('WEIGHT_LABELS'), '旧的无级字重映射未移除');
  // 只显示状态词；写入 CSS 变量的必须是真实档位
  assert.ok(app.includes('if (out) out.textContent = label'), '滑块输出未改为状态词');
  assert.ok(app.includes('clockWeightEffective(fn)'), 'CSS 变量未使用真实档位字重');
  // 单档字体整组隐藏，且隐藏项不进搜索结果
  assert.ok(html.includes('id="clockWeightGroup"'), '缺少可隐藏的设置组容器');
  assert.ok(app.includes("group.style.display = 'none'"), '单档字体未隐藏字重组');
  assert.ok(app.includes("if (g.style.display === 'none') return"), '隐藏设置项仍会被搜索命中');
});

check('v1.9.2：名句脱离文档流，开关不影响时钟位置', () => {
  const css = read('style.css');
  const block = (css.match(/#mottoWrap \{([\s\S]*?)\}/) || [])[1] || '';
  assert.ok(/position:\s*absolute/.test(block), '名句未脱离文档流');
  assert.ok(/top:\s*100%/.test(block), '名句未锚定在时钟下方');
  assert.ok(/translateX\(-50%\)/.test(block), '名句水平居中失效');
  assert.ok(!/#mottoWrap \{ margin-left: auto/.test(css), '旧的 auto margin 居中规则残留');
  assert.ok(/#mottoWrap \{ display: none !important/.test(css), '横屏矮屏名句仍会溢出屏幕');
});

check('v1.9.2 补：Outfit 保留真无级连续滑块', () => {
  const app = read('app.js');
  assert.ok(/id: 'outfit'[\s\S]{0,200}variable: true/.test(app), 'Outfit 未标记为可变字体');
  assert.ok(app.includes('if (fn && fn.variable) return clockWeightValue()'), '可变字体未恢复连续字重');
  assert.ok(app.includes('range.min = 100; range.max = 900; range.step = 1'), 'Outfit 滑块不是连续式');
  assert.ok(app.includes('state.settings.clockWeight = U.clamp(parseInt(wr.value, 10) || 700, 100, 900, 700)'), '连续滑块写入逻辑缺失');
  assert.ok(app.includes('weightLabel(fn, w)'), '可变字体缺少状态词显示');
  // 固定档位字体仍按档位跳，单档字体仍隐藏
  assert.ok(app.includes('range.min = 0; range.max = stops.length - 1'), '固定档位字体被误改成连续');
});

check('v1.9.3：iPad 字体回退修复 + 触摸端滑块松手恢复', () => {
  const css = read('style.css');
  const app = read('app.js');
  // 静态字体不再无条件背负可变字体属性
  const timeBlock = (css.match(/#time \{([\s\S]*?)\}/) || [])[1] || '';
  assert.ok(!/font-variation-settings/.test(timeBlock), '#time 仍无条件带 font-variation-settings');
  assert.ok(css.includes('html.font-variable #time'), '缺少可变字体条件规则');
  assert.ok(app.includes("classList.toggle('font-variable', !!fn.variable)"), 'JS 未按字体打标记');
  // 字体备用裸地址
  assert.ok(css.includes("format('woff2'), url('assets/fonts/harmonyos-sans-sc-regular.woff2')"), '缺少裸 URL 备用地址');
  // 触摸端松手恢复
  assert.ok(app.includes("['change', 'pointerup', 'touchend', 'pointercancel', 'blur']"), '滑块缺少多事件恢复');
  assert.ok(app.includes('undimTimer = setTimeout(undim, 700)'), '缺少防抖自动恢复');
  assert.ok(app.includes("document.addEventListener('touchend', undim)"), '缺少手指滑出后的兜底');
});

check('v1.9.4：字体跨版本持久缓存 + 预载', () => {
  const sw = read('sw.js');
  const html = read('index.html');
  const css = read('style.css');
  // 持久字体缓存：安装跳过已缓存、激活不清、运行时字体也进该缓存
  assert.ok(sw.includes("FONT_CACHE = 'study-sim-fonts'"), '缺少持久字体缓存');
  assert.ok(sw.includes('k === FONT_CACHE'), 'activate 会误删字体缓存');
  assert.ok(sw.includes('if (await fcache.match(url)) return'), '版本更新仍会重复下载字体');
  assert.ok(sw.includes("req.destination === 'font' ? FONT_CACHE"), '运行时字体未进持久缓存');
  // 字体地址固定，不再每次版本更新都变
  assert.ok(css.includes('?v=fonts1') && sw.includes('?v=fonts1'), '字体 URL 未固定');
  assert.ok(html.includes('rel="preload" as="font"'), '缺少字体预载');
});

check('v1.9.5：名句与悬停提示恢复 1.6/1.7 的上下顺序与间距', () => {
  const css = read('style.css');
  const app = read('app.js');
  const motto = (css.match(/#mottoWrap \{([\s\S]*?)\}/) || [])[1] || '';
  const hint = (css.match(/#clock \.hint \{([\s\S]*?)\}/) || [])[1] || '';
  // 名句脱离文档流仍是前提，否则开关名句会把时钟顶走
  assert.ok(/position:\s*absolute/.test(motto) && /top:\s*100%/.test(motto), '名句不再锚定时钟下方');
  // #clock 自带 24px 内边距 == 1.6/1.7 的 margin-top:24px，故归零即回到历史位置
  assert.ok(/margin:\s*0;/.test(motto), '名句没有回到紧贴时钟的历史位置');
  // 提示移到名句下方，不再是 -22px（贴在时钟上、把名句挤下去）
  assert.ok(/bottom:\s*-60px/.test(hint), '悬停提示未移到名句下方');
  assert.ok(!/bottom:\s*-22px/.test(hint), '仍残留 v1.9.4 的贴时钟提示位置');
  // 名句关闭时提示复位，且 JS 真的打了标记
  assert.ok(css.includes('#clock.motto-off .hint { bottom: -34px }'), '名句关闭时提示位置未复位');
  assert.ok(app.includes("classList.toggle('motto-off', !on)"), 'JS 未同步名句开关状态');
});

check('v1.10.0：壁纸裁剪 / 顺序 / 占位清零 / 界面居中', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // 裁剪浮窗、两个比例与框选大小
  assert.ok(html.includes('id="cropModal"') && html.includes('id="cropFrame"'), '缺少裁剪浮窗');
  assert.ok(html.includes('data-ratio="16:9"') && html.includes('data-ratio="4:3"'), '缺少 16:9 / 4:3 两个比例选项');
  assert.ok(html.includes('id="cropZoom"') && html.includes('id="cropImg"'), '裁剪预览或框选大小调节缺失');
  // 比例自动识别、上传走裁剪、输出与触摸拖动
  assert.ok(app.includes("const CROP_RATIOS = { '16:9': 16 / 9, '4:3': 4 / 3 }"), '比例常量缺失');
  assert.ok(app.includes('function detectCropRatio()'), '缺少屏幕比例自动识别');
  assert.ok(app.includes('openCropper(f)'), '上传未接入裁剪浮窗');
  assert.ok(app.includes('function cropOutput()'), '缺少裁剪输出');
  assert.ok(app.includes('setPointerCapture(ev.pointerId)'), '裁剪框不支持触摸拖动');
  assert.ok(app.includes("if (cropModalEl && cropModalEl.classList.contains('show'))"), 'Esc 未优先关闭裁剪浮窗');
  // 自定义壁纸永远在最后，网页里不再有任何占位
  assert.ok(app.includes('DEFAULT_BGS.concat(customCards)'), '自定义壁纸没有排在最后');
  assert.ok(!app.includes("note.textContent = '待重制'"), '网页仍会生成待重制占位卡片');
  assert.ok((app.match(/unavailable: true/g) || []).length === 0, '占位条目未彻底清除');
  // 界面重心：以大时钟为基准上移，且安全区规则不会覆盖掉
  assert.ok(css.includes('--clock-lift: 21px'), '缺少可微调的居中修正量');
  assert.ok(css.includes('calc(var(--safe-bottom) + var(--clock-lift, 21px) * 2)'), '安全区规则会覆盖居中修正');
  // 版本已同步
  assert.strictEqual(U.VERSION, '1.11.0', '版本号未同步');
});

check('CSS 引用的字体文件均存在', () => {
  const css = read('style.css');
  const urls = Array.from(css.matchAll(/url\('(assets\/[^']+)'\)/g), (m) => m[1].split('?')[0]);
  assert.ok(urls.length >= 6);
  urls.forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少 ' + p));
});
check('自托管字体均为有效 woff2，旧字体已移除', () => {
  const css = read('style.css');
  const urls = [...new Set(Array.from(css.matchAll(/url\('(assets\/fonts\/[^']+)'\)/g), (m) => m[1].split('?')[0]))];
  assert.ok(urls.length >= 7, '字体声明过少');
  urls.forEach((p) => {
    const buf = fs.readFileSync(path.join(ROOT, p));
    assert.strictEqual(buf.slice(0, 4).toString('ascii'), 'wOF2', p + ' 不是有效 woff2');
  });
  ['orbitron-500-latin.woff2', 'orbitron-700-latin.woff2', 'cinzel-600-latin.woff2',
    'share-tech-mono-400.woff2', 'roboto-mono-700.woff2', 'dseg7-modern-700.woff2'].forEach((f) => {
    assert.ok(!fs.existsSync(path.join(ROOT, 'assets/fonts', f)), '旧字体未删除: ' + f);
  });
});
check('字体方案已更新且倒计时开关存在', () => {
  const app = read('app.js');
  const html = read('index.html');
  assert.ok(!/id: '(orbitron|cinzel|dsd7|sharetech|robotomono)'/.test(app), '仍引用已删除字体');
  ['modern', 'dseg7', 'spacemono', 'plexmono', 'outfit'].forEach((id) => {
    assert.ok(app.includes(`id: '${id}'`), '缺少字体 ' + id);
  });
  assert.ok(app.includes('DSEG7 Classic'), '数码管未切换到 DSEG7 Classic');
  assert.ok(html.includes('id="swCountdown"'), '缺少倒计时开关');
  assert.ok(html.includes('id="timeGhost"'), '缺少七段暗段底层');
  assert.ok(app.includes('showCountdown: false'), '默认应为关闭（v1.7.5 起新用户默认隐藏倒计时行）');
});
check('v1.11.0：数码管专属阴影与间距 + 日期/名句 45° 双层斜投影', () => {
  const css = read('style.css');
  const app = read('app.js');
  // 数码管标记类由 applySecStyle 统一驱动
  assert.ok(app.includes("clockEl.classList.toggle('segFont', segment)"), '未标记数码管字体');
  // 关闭翻页框无阴影、打开才有，且小方框投影加深
  assert.ok(css.includes('#time.segment:not(.flip) { text-shadow: none !important; }'), '数码管关闭翻页框仍显示阴影');
  assert.ok(css.includes('#time.segment.flip { text-shadow: 0 2px 18px rgba(0,0,0,.55); }'), '数码管打开翻页框未显示阴影');
  assert.ok(css.includes('#time.segment.flip #tH'), '数码管翻页小方框阴影未加强');
  assert.ok(css.includes('0 .14em .34em rgba(0,0,0,.62)'), '翻页框阴影加深值缺失');
  // 日期与名句的硬边 + 柔化双层 45° 投影
  assert.ok(css.includes('text-shadow: 2px 2px 0 rgba(0,0,0,.55), 3px 3px 7px rgba(0,0,0,.5)'), '日期斜投影未改为双层');
  assert.ok(css.includes('text-shadow: 2px 2px 0 rgba(0,0,0,.6), 3px 3px 6px rgba(0,0,0,.55)'), '名句斜投影未改为双层');
  assert.ok(css.includes('-webkit-text-shadow:'), '缺少 WebKit 前缀投影');
  // 数码管专属间距，其它字体不受影响
  assert.ok(css.includes('#clock.segFont #date { margin-bottom: 20px; }'), '数码管日期间距未加大');
  assert.ok(css.includes('#clock.segFont #mottoWrap { margin-top: 12px; }'), '数码管名句间距未加大');
  assert.ok(css.includes('#clock.segFont .hint { bottom: -72px }'), '数码管提示未随名句下移');
  assert.ok(css.includes('body.segFont { --clock-lift: 25px; }'), '数码管居中补偿缺失');
});
check('DEFAULT_BGS 引用的壁纸均存在', () => {
  const app = read('app.js');
  const urls = Array.from(app.matchAll(/url: '(assets\/[^']+)'/g), (m) => m[1]);
  // v1.10.0：7 张在用壁纸 + 纯黑（无文件）；网页里已无占位条目
  assert.ok(urls.length === 7, '在用壁纸应为 7 张，实际 ' + urls.length);
  urls.forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少 ' + p));
  const names = ['默认·纯黑', '高楼夜景', '沿江高楼', '高楼黄昏', '高楼俯瞰', '高楼俯瞰·夜空',
                 '书桌·黄昏·写实', '窗前·碧绿田野'];
  names.forEach((n) => assert.ok(app.includes("'" + n + "'"), '缺少改名后的壁纸 ' + n));
  assert.ok(!/unavailable:\s*true/.test(app), '仍残留占位条目');
});
check('v1.10.0：两张定稿壁纸接入且网页无占位', () => {
  const app = read('app.js');
  const css = read('style.css');
  ['assets/desk_sunset_real.jpg', 'assets/desk_field_day.jpg'].forEach((p) => {
    assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少定稿壁纸 ' + p);
    const buf = fs.readFileSync(path.join(ROOT, p));
    assert.strictEqual(buf.slice(0, 2).toString('hex'), 'ffd8', p + ' 不是有效 jpg');
  });
  assert.ok(app.includes("id: 'desk_sunset_real'") && app.includes("id: 'desk_field_day'"), '两张定稿壁纸未接入列表');
  assert.ok(!/\.bgCard\.off/.test(css), '占位卡片样式未清理');
  assert.ok(fs.existsSync(path.join(ROOT, '待做壁纸清单.md')), '待做清单文件缺失');
});
check('v1.11.0：背景模糊度调节', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const rain = read('window-rain.js');
  assert.ok(html.includes('id="blurRange"') && html.includes('背景模糊度'), '缺少模糊度滑块');
  assert.ok(app.includes('elBg.style.filter = b > 0'), '主壁纸未应用模糊');
  assert.ok(app.includes("elBg.style.transform = 'scale('"), '模糊时未补偿虚边');
  assert.ok(app.includes('bgBlur: 0') && app.includes('function applyBgBlur()'), '设置或应用函数缺失');
  assert.ok(app.includes('U.clamp(state.settings.bgBlur, 0, 20, 0)'), '模糊度未做范围钳制');
  assert.ok(rain.includes('setBackdrop: function (url, dim, blur)'), '窗户雨滴底图未同步模糊');
  assert.strictEqual(U.toPinyin('背景模糊度'), 'beijingmohudu', '新设置文案拼音索引缺失');
  assert.strictEqual(U.VERSION, '1.11.0', '版本号未同步');
});
check('1.2 历史版本快照完整', () => {
  ['README.md', 'app.js', 'db.js', 'index.html', 'style.css', 'ambient.js', 'particles.js', 'sound.js']
    .forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, 'history/1.2', f)), '缺少 ' + f));
  // 顶层 17 项（15 张壁纸 + 1 个字体副本 + fonts/ 子目录）
  const entries = fs.readdirSync(path.join(ROOT, 'history/1.2/assets'));
  assert.ok(entries.length >= 16, '快照 assets 文件数异常：' + entries.length);
  assert.ok(entries.includes('fonts'), '缺少 fonts 子目录');
});

console.log('\n[4] 初始化链路（最小 DOM 环境）');

function makeEl(tag) {
  const classes = new Set();
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    id: '', className: '', textContent: '', value: '', checked: false,
    title: '', style: {}, dataset: {}, children: [],
    offsetWidth: 270, offsetHeight: 310,
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : !!force;
        if (on) classes.add(c); else classes.delete(c);
        return on;
      }
    },
    appendChild(child) { this.children.push(child); return child; },
    insertBefore(child) { this.children.push(child); return child; },
    removeChild() {},
    setAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return makeEl('div'); },
    querySelectorAll(sel) { return queryAll(sel); },
    closest() { return null; }, contains() { return false; },
    getBoundingClientRect() { return { left: 0, right: 100, top: 0, bottom: 30, width: 100, height: 30 }; },
    focus() {}, click() {}, blur() {},
    getContext() { return ctx2d; },
    toDataURL() { return 'data:image/png;base64,'; },
    toBlob(cb) { cb(null); }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return ''; },
    set() { el.children = []; }
  });
  return el;
}

const ctx2d = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => {} : undefined)),
  set: (t, k, v) => { t[k] = v; return true; }
});

function preset(sel, keys, prop) {
  return keys.map((k) => {
    const e = makeEl('button');
    e.dataset[prop] = k;
    return e;
  });
}
function queryAll(sel) {
  if (sel === '.modeBtn') return preset(sel, ['clock', 'pomodoro', 'stopwatch'], 'mode');
  if (sel === '.sTabBtn') return preset(sel, ['appearance', 'focus', 'date-todo', 'stats'], 'tab');
  if (sel === '.sTabPane') return preset(sel, [1, 2, 3, 4], 'x');
  if (sel === '#secStyleOpts .posOpt') return preset(sel, ['compact', 'equal'], 'sec');
  if (sel === '#particleOpts .particleOpt') return preset(sel, ['none', 'rain', 'snow', 'dust', 'fireflies'], 'effect');
  if (sel === '.ambPresetBtn') return preset(sel, ['rain', 'fire', 'library', 'waves'], 'preset');
  if (sel === '.dpPill') return preset(sel, ['7', '30', '100', '365'], 'days');
  return [];
}

const elCache = new Map();
function byKey(kind, key) {
  const k = kind + ':' + key;
  if (!elCache.has(k)) {
    const e = makeEl('div');
    if (kind === 'id') e.id = key;
    elCache.set(k, e);
  }
  return elCache.get(k);
}

const store = new Map();
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
};

const documentStub = {
  body: makeEl('body'),
  documentElement: makeEl('html'),
  hidden: false,
  fullscreenElement: null,
  querySelector: (sel) => (sel.startsWith('#') ? byKey('id', sel.slice(1)) : byKey('sel', sel)),
  querySelectorAll: queryAll,
  getElementById: (id) => (id === 'particleCanvas' ? null : byKey('id', id)),
  createElement: (tag) => makeEl(tag),
  addEventListener() {}, removeEventListener() {},
  exitFullscreen() {}
};
documentStub.documentElement.requestFullscreen = () => {};

const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
  localStorage, document: documentStub,
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  alert: () => {}, confirm: () => true,
  addEventListener() {}, removeEventListener() {},
  Image: class { set src(v) {} },
  URL: { createObjectURL: () => 'blob:stub', revokeObjectURL: () => {} },
  Blob: class Blob {},
  AudioContext: undefined
};
const ctx = vm.createContext(sandbox);
ctx.window = ctx;
ctx.globalThis = ctx;

check('全部脚本加载并初始化无异常', () => {
  ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'app.js'].forEach((f) => {
    vm.runInContext(read(f), ctx, { filename: f });
  });
  assert.ok(ctx.StudyUtil, 'StudyUtil 未挂载');
  assert.ok(ctx.StudyDB, 'StudyDB 未挂载');
  assert.ok(ctx.StudyAmbient, 'StudyAmbient 未挂载');
  assert.ok(ctx.StudyParticles, 'StudyParticles 未挂载');
  assert.ok(ctx.StudySound, 'StudySound 未挂载');
});
check('所有 JS 文件语法可解析', () => {
  ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'app.js'].forEach((f) => {
    new vm.Script(read(f), { filename: f });
  });
});

// 给异步初始化（IndexedDB 降级探测、待写队列）一次微任务机会再退出
setImmediate(() => {
  console.log(`\n结果：${passed} 通过，${failed} 失败\n`);
  process.exit(failed ? 1 : 0);
});
