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
check('版本号为 2.1.0', () => assert.strictEqual(U.VERSION, '2.1.0'));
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
  assert.deepStrictEqual(order, ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'window-rain.js', 'intro.js', 'tour.js', 'app.js']);
});
check('模式栏为时钟 / 番茄钟 / 正计时，大时钟常驻', () => {
  const html = read('index.html');
  const bar = html.match(/<div id="modeBar"[\s\S]*?<\/div>/);
  assert.ok(bar, '未找到模式栏');
  assert.ok(bar[0].includes('data-mode="stopwatch"'), '正计时按钮缺失');
  assert.ok(bar[0].includes('>正计时</button>'), '正计时按钮文案缺失');
  assert.ok(!bar[0].includes('data-mode="target"'), '倒数日按钮仍存在');
  assert.ok(!/\(\d\)/.test(bar[0]), '按钮文案仍含括号数字');
  assert.ok(bar[0].includes('>时钟</button>'));
  assert.ok(bar[0].includes('>番茄钟</button>'));
  // 禅意模式已整体移除
  assert.ok(!bar[0].includes('禅意') && !html.includes('modeZenBtn'), '禅意按钮仍在模式栏');
  assert.ok(!html.includes('zenToast') && !html.includes('zen-mode'), '禅意提示元素仍在');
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
  assert.ok(app.includes('setDigits(elTS, pad(s))'), '番茄钟/正计时秒位未实时渲染（v1.7.8 重做时长格式）');
});
check('目标倒计时配置集中在「日期待办」页', () => {
  const html = read('index.html');
  const start = html.indexOf('id="tab-date-todo"');
  const end = html.indexOf('<!-- /sBody -->', start);   // 目标与待办是最后一个分类页
  const focusStart = html.indexOf('id="tab-focus"');
  assert.ok(focusStart > 0 && start > focusStart && end > start, '设置页结构异常');
  const pane = html.slice(start, end), focusPane = html.slice(focusStart, start);
  assert.ok(pane.includes('目标倒计时'), '缺少目标倒计时分组');
  ['swCountdown', 'targetTitleInput', 'dpYearInput', 'dpMonthInput', 'dpDayInput', 'targetDateInput']
    .forEach((id) => assert.ok(pane.includes('id="' + id + '"'), id + ' 不在日期待办页'));
  assert.ok(!focusPane.includes('targetTitleInput'), '目标名称仍留在专注计时页');
  assert.ok(!focusPane.includes('swCountdown'), '倒计时开关仍留在专注计时页');
  assert.strictEqual((html.match(/id="swCountdown"/g) || []).length, 1, '倒计时开关重复');
});

check('设置分四类：字体 / 外观 / 番茄钟 / 目标与待办', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const tabs = ['appearance', 'backdrop', 'focus', 'date-todo'];
  tabs.forEach((t) => {
    assert.ok(html.includes('data-tab="' + t + '"'), '缺少分类 ' + t);
    assert.ok(html.includes('id="tab-' + t + '"'), '缺少分类面板 ' + t);
  });
  assert.strictEqual((html.match(/class="sTabBtn/g) || []).length, 4, '分类应为 4 个');
  // v1.11.9：统计分类整体移除
  assert.ok(!html.includes('data-tab="stats"') && !html.includes('id="tab-stats"'), '统计分类未移除');
  // 标签顺序与文案
  const labels = ['字体', '外观', '番茄钟', '目标与待办'];
  const got = [...html.matchAll(/class="sTabBtn[^"]*"[^>]*>([^<]+)</g)]
    .map((m) => m[1].replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ''));
  assert.deepStrictEqual(got, labels, '分类名称或顺序不对');
  // 面板顺序：字体 → 外观 → 番茄钟 → 目标与待办
  const order = tabs.map((t) => html.indexOf('id="tab-' + t + '"'));
  order.forEach((v, i) => { if (i) assert.ok(v > order[i - 1], '分类顺序错误：' + tabs[i]); });
  // 字体页：字体/字号/字重/秒数/时钟框；外观页：壁纸/暗化/模糊/屏幕效果
  const appPane = html.slice(html.indexOf('id="tab-appearance"'), html.indexOf('id="tab-backdrop"'));
  ['fontEntry', 'sizeRange', 'clockWeightGroup', 'swSec', 'swFlip'].forEach((id) => {
    assert.ok(appPane.includes('id="' + id + '"'), id + ' 不在字体页');
  });
  ['bgEntry', 'dimRange', 'blurRange', 'swScreenFx'].forEach((id) => {
    assert.ok(!appPane.includes('id="' + id + '"'), id + ' 仍在字体页');
  });
  const bgPane = html.slice(html.indexOf('id="tab-backdrop"'), html.indexOf('id="tab-focus"'));
  ['bgEntry', 'dimRange', 'blurRange', 'swScreenFx'].forEach((id) => {
    assert.ok(bgPane.includes('id="' + id + '"'), id + ' 不在外观页');
  });
  // 日期显示与专注寄语归到外观页，番茄钟 / 目标与待办页不再各留一块
  ['swDate', 'dateSizeRange', 'dateSpacingRange', 'swMotto'].forEach((id) => {
    assert.ok(bgPane.includes('id="' + id + '"'), id + ' 不在外观页');
  });
  // 屏幕效果 → 专注寄语（整宽）→ 日期显示（整宽、内部左右两列）
  assert.ok(bgPane.indexOf('id="fxGroup"') < bgPane.indexOf('id="mottoGroup"')
    && bgPane.indexOf('id="mottoGroup"') < bgPane.indexOf('id="dateShowGroup"'), '外观页三块顺序不对');
  assert.ok(!bgPane.includes('>专注寄语<') && bgPane.includes('显示名句') && !html.includes('dateShowCols'), '寄语标题未去掉、未改成显示名句或日期仍保留两栏');
  assert.ok(bgPane.indexOf('id="swDate"') < bgPane.indexOf('id="dateSubRow"')
    && bgPane.indexOf('id="dateSubRow"') < bgPane.indexOf('id="dateSizeRange"')
    && bgPane.indexOf('id="dateSizeRange"') < bgPane.indexOf('id="dateSpacingRange"'), '日期显示内部顺序不对');
  assert.ok(html.includes('class="dateSliderRow"')
    && css.includes('.dateSliderRow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr))'), '日期两个滑块未并排一行');
  // 滑块数值只保留标题行右侧一处，不再有 <output> 重复显示
  assert.ok(!html.includes('<output') && !/<output/.test(css)
    && css.includes('.sLabel .val { color: var(--white-85); font-weight: 500; margin-left: auto }'), '滑块数值仍重复或未靠右');
  // 数值去掉单位（百分比保留）；字间距不显示数值
  assert.ok(html.includes('id="dateSizeVal">22</span>') && html.includes('id="todoSizeVal">14</span>')
    && html.includes('id="sizeVal">120</span>') && !html.includes('dateSpacingVal'), '滑块数值单位未去掉或字间距仍有数值');
  assert.ok(!html.includes('class="sGroup wide" id="todoGroup"')
    && html.includes('class="sGroup" id="todoListGroup"'), '待办设置与待办内容未拆成左右两块');
  assert.ok(html.includes('id="stTodoEmpty"') && app.includes('emptyEl.style.display'), '待办空提示未移到添加框下方');
  assert.ok(css.includes('#tab-backdrop > #mottoGroup') && css.includes('#tab-backdrop > #dateShowGroup')
    && css.includes('grid-row: 4 }'), '寄语与日期显示未整宽独占一行');
  assert.ok(css.includes('#dateShowGroup .dateSub { flex-wrap: nowrap }'), '三个子开关未强制横排');
  // 日期字号 / 字间距的标题与滑块之间要留出 20px，不能贴着
  assert.ok(css.includes('#dateShowGroup .dateSliderRow > .sGroup > .sLabel { margin-bottom: 20px }'), '日期滑块与标题间距过近');
  // 「屏幕效果」「日期显示」两张卡去掉标题，只留内容
  ['fxGroup', 'dateShowGroup'].forEach((id) => {
    assert.ok(!new RegExp('<div class="sGroup[^"]*" id="' + id + '">\\s*<div class="sLabel"').test(html), id + ' 的标题未删除');
  });
  const focusPaneNow = html.slice(html.indexOf('id="tab-focus"'), html.indexOf('id="tab-date-todo"'));
  assert.ok(!focusPaneNow.includes('id="mottoGroup"'), '专注寄语仍在番茄钟页');
  const todoPane = html.slice(html.indexOf('id="tab-date-todo"'), html.indexOf('<!-- /sBody -->'));
  assert.ok(!todoPane.includes('id="dateShowGroup"'), '日期显示仍在目标与待办页');
  // 搜索图标覆盖新分类
  assert.ok(app.includes("backdrop: '<svg '"), '搜索图标缺少壁纸分类');
});
check('v1.11.1：Bento 网格布局 + 时钟滑块不再触发面板变透明', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // 四个卡片页使用 Bento 网格，统计页保持块级
  ['appearance', 'backdrop', 'focus', 'date-todo'].forEach((t) => {
    assert.ok(html.includes('id="tab-' + t + '"'), '缺少面板 ' + t);
  });
  assert.ok((html.match(/class="sTabPane bento/g) || []).length === 4, 'Bento 面板数量不对');
  assert.ok(css.includes('.sTabPane.bento {'), '缺少 Bento 网格样式');
  assert.ok(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/.test(css), 'Bento 未做两列');
  assert.ok(css.includes('.sBody > .sTabPane > .sGroup {'), '分组未做成卡片');
  assert.ok(css.includes('.sBody > .sTabPane > .sGroup.wide { grid-column: 1 / -1 }'), '整宽卡片未跨两列');
  // 时钟相关滑块不参与「拖动时面板变透明」
  assert.ok(html.includes('id="sizeRange"') && html.includes('data-nodim="1"'), '字号滑块未标记为不变透明');
  assert.ok(/id="clockWeightRange"[^>]*data-nodim="1"/.test(html), '粗细滑块未标记为不变透明');
  assert.ok(app.includes("input[type=range]:not([data-nodim])"), '变透明逻辑未排除时钟滑块');
});
check('v1.11.1：分栏紧凑排版 + 固定面板尺寸 + 番茄钟快速调整条', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // 外观 / 壁纸两页：左一整列 + 右上下两块 + 底部整宽
  assert.ok(html.includes('splitGrid" id="tab-appearance"') && html.includes('splitGrid" id="tab-backdrop"'), '两页未启用分栏');
  ['fontGroup', 'bgGroup'].forEach((id) => assert.ok(html.includes('class="sGroup splitLeft" id="' + id + '"'), '左列卡片缺失 ' + id));
  ['secStyleGroup', 'clockFrameGroup', 'dimGroup', 'blurGroup'].forEach((id) => assert.ok(html.includes('class="sGroup splitRight" id="' + id + '"'), '右列卡片缺失 ' + id));
  assert.ok(css.includes('.sTabPane.splitGrid > .splitLeft  { grid-column: 1; grid-row: 1 / span 2; }'), '左列未跨两行');
  // 行高 auto + 卡片拉伸 → 左右两列底边齐平（不再一高一矮）
  assert.ok(css.includes('.sTabPane.splitGrid > .sGroup { align-self: stretch; }'), '分栏卡片仍未拉伸对齐');
  assert.ok(!/\.sTabPane\.splitGrid > \.sGroup \{ align-self: start; \}/.test(css), '分栏卡片仍按内容高度留白');
  assert.ok(css.includes('.sTabPane.splitGrid > .splitRight { grid-column: 2; align-self: stretch; }'), '右列卡片未拉伸');
  // 面板高度按视口自适应（矮屏收缩、全屏 / 平板伸长），内容区保留滚动兜底
  assert.ok(css.includes('height: min(calc(100vh - 32px), 740px);'), '缺少 vh 兜底的自适应高度');
  assert.ok(css.includes('height: min(calc(100dvh - 32px), 740px);'), '缺少 dvh 自适应高度');
  assert.ok(!css.includes('height: min(570px'), '仍残留 570px 固定上限');
  assert.ok(!/min-height: min\(500px/.test(css), '仍残留随内容变化的最小高度');
  assert.ok(/\.sBody \{[\s\S]*?overflow-y: auto;/.test(css), '内容区不能内部滚动');
  assert.ok(css.includes('height: calc(100dvh - var(--safe-top) - var(--safe-bottom) - 16px)'), '移动端未固定高度');
  // v1.11.3：时长调整三角在时钟框内部（不再有浮在框外的长条）
  assert.ok(!html.includes('id="pomoBar"'), '残留框外调整条');
  ['hour', 'min', 'sec'].forEach((u) => {
    assert.ok(html.includes('data-unit="' + u + '"'), '缺少 ' + u + ' 列的调整按钮');
  });
  assert.ok(/<span id="tM">00<\/span>/.test(html), '分钟数字结构被破坏');
  const timeBlock = html.slice(html.indexOf('id="time"'), html.indexOf('id="timerControls"'));
  assert.ok(/class="pqArr up"[\s\S]*?<span id="tM">00<\/span>[\s\S]*?class="pqArr down"/.test(timeBlock), '三角未分列在数字上下');
  assert.ok(/\.pqArr \{[\s\S]{0,600}?position: absolute;/.test(css), '三角未脱离文档流');
  assert.ok(css.includes('html.pomo-idle #time .pqArr { display: flex }'), '未开始时未显示三角');
  assert.ok(!css.includes('zen-mode') && !app.includes('zenMode'), '禅意模式残留样式或逻辑');
  assert.ok(css.includes('#time.flip .tCell {'), '时钟框未挂到数字列容器');
  assert.ok(/\.pqArr \{[\s\S]*?calc\(var\(--fs, 120px\)/.test(css), '三角尺寸未按 --fs 折算');
  assert.ok(app.includes('function updatePomoQuick()') && app.includes('p.remaining >= (p.phaseTotal || 0)'), '开始后未自动隐藏');
  assert.ok(app.includes('function quickAdjustPomo(unit, delta)'), '调整未支持分/秒');
  assert.ok(app.includes("document.querySelectorAll('#time .pqArr')"), '三角按钮未绑定');
  assert.ok(app.includes("e.target.closest('.pqArr')"), '点击三角会误开设置面板');
  assert.ok(app.includes("setTimeout(step, Date.now() - holdFrom"), '按住未连续加减');
});
check('v1.11.2：时长支持秒 + 计时模式恒显示时钟框 + 时/分/秒自适应', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  // 秒级时长：默认字段 + 总时长换算 + 持久化
  assert.ok(app.includes('pomoWorkSec: 0, pomoBreakSec: 0'), '缺少秒字段默认值');
  assert.ok(app.includes('function pomoDurationSec(isWork)'), '缺少总时长换算');
  assert.ok(app.includes('p.remaining = pomoDurationSec(true)'), '重置未按分+秒换算');
  assert.ok(app.includes('p.remaining = pomoDurationSec(false)'), '休息阶段未按分+秒换算');
  // 快速调整：分 / 时 / 秒三档步进，秒 0-55（越界跨到分钟）、分钟按阶段封顶
  assert.ok(app.includes("if (unit === 'sec')") && app.includes('sec + delta > 55'), '秒步进缺上界');
  assert.ok(app.includes("unit === 'hour'") && app.includes('const maxMin = isWork ? 720 : 60'), '时/分步进缺阶段上限');
  // 番茄钟与正计时强制显示翻页框，时钟模式仍按开关
  assert.ok(app.includes("const on = !!state.settings.flip || m === 'pomodoro' || m === 'stopwatch'"), '计时模式未强制时钟框');
  assert.ok(app.includes('applyFlip();   // v1.11.2'), '模式切换后未重新应用时钟框');
  // 未开始时秒列强制显示（三角在秒列上），且三列框高一致
  assert.ok(app.includes('state.settings.showSec || m === \'stopwatch\' || idlePomo'), '未开始时秒列未强制显示');
  assert.ok(css.includes('#time[data-mode="pomodoro"] .tCell { min-height: calc(var(--fs, 120px) * 1.62) }'), '三列框高不一致');
  // 删除描述后收紧间距，避免行距过大
  assert.ok(css.includes('.toggles { display: flex; flex-direction: column; gap: 10px }'), '开关行间距未收紧');
  assert.ok(/\.secBody \{\n  overflow: hidden; max-height: 220px; margin-top: 8px;/.test(css), '秒数开关与按钮间距未收紧');
});
check('v1.11.1：设置项不再常驻说明文字，异常提示仅在触发时显示', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  assert.ok(!html.includes('class="tDesc"'), '仍有设置项下方的说明文字');
  assert.ok(!css.includes('.toggleRow .tDesc'), '残留说明文字样式');
  assert.ok(!html.includes('id="cropTip"') && !css.includes('.cropTip {'), '裁剪浮窗仍带说明行');
  // 只允许默认隐藏的动态提示，不得有可见的静态说明
  const visibleHints = (html.match(/<div[^>]*class="[^"]*miniHint[^"]*"[^>]*>[^<]+/g) || [])
    .filter((m) => !/style="display:none"/.test(m));
  assert.strictEqual(visibleHints.length, 0, '仍有常驻的说明文字');
  ['fxHint', 'motionHint', 'dbHint'].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), '缺少动态提示容器 ' + id);
  });
  assert.ok(app.includes("hint.style.display = 'block'"), 'WebGL2 不支持时提示无法显示');
  // 描述不存在时搜索索引仍要能正常工作
  assert.ok(app.includes("descEl ? descEl.textContent : ''"), '搜索索引未兼容无描述');
});

check('静态资源带版本参数，避免改完仍用旧缓存', () => {
  const html = read('index.html');
  assert.ok(/style\.css\?v=/.test(html), '样式表未带版本参数');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1]);
  assert.ok(scripts.length >= 6 && scripts.every((s) => /\?v=/.test(s)), '存在未带版本参数的脚本');
});
check('秒数样式：开关 + 两档 + 常驻时钟预览，关闭即收起', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  // v1.11.1：预览从秒数样式里提出，独立成块并常驻显示
  assert.ok(html.includes('id="clockPreview"'), '缺少常驻时钟预览');
  assert.ok(html.includes('id="clockPreviewBox"'), '时钟预览未独立成块');
  assert.ok(app.includes('function renderClockPreview()'), '缺少预览渲染函数');
  assert.ok(app.includes('renderClockPreview()'), '预览未接入渲染链路');
  assert.ok(app.includes('syncSecStyleButtons();'), '初始未同步按钮选中态');
  // 关闭秒针时只有「缩小 / 等大」两档，且没有第三个「关闭」按钮
  const opts = html.match(/<div class="posOpts" id="secStyleOpts">[\s\S]*?<\/div>/);
  assert.ok(opts, '未找到秒数选项容器');
  assert.strictEqual((opts[0].match(/class="posOpt"/g) || []).length, 2, '秒数选项不是两档');
  assert.ok(html.includes('>缩小</button>') && !html.includes('>紧凑</button>'), '档位文案未改为「缩小」');
  // 预览块不再随秒数开关收起，且预览框不再塞在秒数样式里
  const secGroup = (html.match(/id="secBody"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/) || [])[0] || '';
  assert.ok(!secGroup.includes('secPreview'), '旧缩略预览仍塞在秒数样式里');
  assert.ok(css.includes('.clockPreview'), '缺少时钟预览样式');
  // v1.11.1：预览卡片本身就是那块黑色预览——不要标题、不要说明文字、不要折叠小三角
  const pvBox = (html.match(/<div class="sGroup wide previewBox" id="clockPreviewBox">([\s\S]*?)<\/div>\s*<\/div>/) || [])[1] || '';
  assert.ok(pvBox, '未找到时钟预览卡片');
  assert.ok(!pvBox.includes('sLabel'), '预览块仍带标题（会生成折叠小三角）');
  assert.ok(!pvBox.includes('miniHint'), '预览块仍带说明文字');
  assert.ok(css.includes('.sGroup.previewBox') && /padding:\s*0/.test(css), '预览块未铺满整张卡片');
  // v1.11.1：秒前冒号必须独立成元素，且不随秒数放大、不进翻页小方框
  assert.ok(html.includes('class="cpSecColon"'), '秒前冒号仍写在秒数里，会跟着秒数一起放大/进框');
  assert.ok(html.includes('id="cpS">00</span>'), '秒数元素仍含冒号前缀');
  assert.ok(!app.includes("':' + pad(now.getSeconds())"), '渲染时仍给秒数加冒号前缀');
  assert.ok(css.includes('.clockPreview .cpSecColon') && /\.clockPreview \.cpSecColon[\s\S]{0,160}font-size: \.42em/.test(css), '秒前冒号未固定为小号');
  const flipRule = (css.match(/\.clockPreview\.flip [^{]+\{[^}]*\}/) || [])[0] || '';
  assert.ok(!flipRule.includes('cpSecColon') && !flipRule.includes('cpColon'), '翻页框把冒号也包进去了');
  // 收起由 applySecStyle 统一驱动（开关、模式切换都走这里）
  const body = app.slice(app.indexOf('function applySecStyle'), app.indexOf('function syncSecStyleButtons'));
  assert.ok(body.includes("classList.toggle('collapsed', !showSec)"), '关闭秒针未收起选项');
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
  // 标题只有「设置」二字；版本号移至面板左下角（极淡，不占标题行）
  assert.ok(/<div class="sTitle">\s*<h2>设置<\/h2>\s*<\/div>/.test(html), '标题行仍带版本号');
  assert.ok(/<span class="ver" id="verText">v[\d.]+<\/span>[\s\S]*?<span class="credit">/.test(html), '版本号未移到面板左下角');
  assert.ok(/\.ver \{\n  position: absolute; left: 26px; bottom: 6px;/.test(css), '版本号未绝对定位到左下角');
  // v1.12.0：标题绝对居中；搜索默认圆钮、点开展开长条；占位符只留「搜索」二字
  assert.ok(/\.sTitle \{\n  position: absolute; left: 50%; top: 50%; transform: translate\(-50%, -50%\);/.test(css), '「设置」未相对面板居中');
  assert.ok(/\.sSearch \{\n  position: relative; flex: 0 0 auto; z-index: 2;/.test(css), '搜索未回到左侧 flex 流');
  assert.ok(/width: 36px; height: 36px; min-width: 0; margin: 0; padding: 0;/.test(css), '搜索未收成圆钮');
  assert.ok(css.includes('border: 1px solid transparent; border-radius: 50%;'), '圆钮边框/圆角缺失');
  assert.ok(/\.sSearch\.expanded \{\n  width: 232px;/.test(css), '展开长条样式缺失');
  assert.ok(html.includes('id="sSearchToggle"') && html.includes('class="sSearchToggle"'), '缺少搜索圆钮按钮');
  assert.ok(app.includes("toggle.addEventListener('click', () =>"), '圆钮未接展开事件');
  assert.ok(app.includes("wrap.classList.remove('expanded')"), '重置时未收回圆钮');
  assert.ok(css.includes('.sHeadBtns { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; margin-left: auto }'), '按钮组未靠右');
  assert.ok(/id="settingsSearch" placeholder="搜索"/.test(html), '搜索占位符仍带举例文字');
  // 搜索框位于头部（在 Tab 之前），结果层在内容容器内
  const head = html.indexOf('class="sHeader"');
  const search = html.indexOf('class="sSearch"');
  const tabs = html.indexOf('class="sTabs"');
  assert.ok(head > -1 && search > head && search < tabs, '搜索框未移入标题行');
  assert.ok(html.includes('class="sMain"'), '缺少内容容器 sMain');
  assert.ok(html.indexOf('id="sSearchResults"') > html.indexOf('id="sBody"'), '结果层未覆盖在内容区');
  // 图标改为矢量 SVG，避免字形基线偏移
  assert.ok(/<svg class="sSearchIcon"/.test(html), '搜索图标不是 SVG');
  // 搜索默认 36px 圆钮、展开 232px 长条，右侧按钮不被挤压换行
  assert.ok(/\.sSearch \{[\s\S]*?width: 36px/.test(css), '搜索圆钮宽度不对');
  assert.ok(/\.sSearch\.expanded \{[\s\S]*?width: 232px/.test(css), '展开长条宽度不对');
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
  // 输入法拼音分隔符适配：shi'jian / shi-jian / shi jian 等都要归一成 shijian
  const normSrc = app.slice(app.indexOf('function norm(s)'), app.indexOf('function isSubseq'));
  assert.ok(normSrc.includes("\\s\\u3000") && normSrc.includes("'") && normSrc.includes('\-'), '归一函数未去掉输入法分隔符');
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

check('v1.4.0 新增：名句库 / 关闭秒针 / 壁纸浮窗 / 分组固定展开', () => {
  const app = read('app.js');
  const html = read('index.html');
  const css = read('style.css');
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
  // 设置分组固定展开：不再注入标题小三角，也没有折叠交互与折叠样式
  assert.ok(!app.includes('initGroupCollapse') && !app.includes('sCaret'), '分组折叠逻辑仍在');
  assert.ok(!css.includes('.sCaret') && !css.includes('.sGroup.collapsed'), '折叠样式仍在');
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
  assert.ok(!/@media \(hover: none\) \{\s*body:not\([^)]*\) #modeBar/.test(css), '触摸端模式栏仍强制常显');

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
check('v1.9.1：字体顺序 / 字重档位滑块 / 单档字体置灰', () => {
  const app = read('app.js');
  const html = read('index.html');
  // Harmony / Outfit 前两位，Futura / Barlow 三四位，其余顺移
  const fontsBlock = (app.match(/const FONTS = \[([\s\S]*?)\n  \];/) || [])[1] || '';
  const order = Array.from(fontsBlock.matchAll(/\{ id: '(\w+)'/g), (m) => m[1]);
  assert.deepStrictEqual(order, ['modern', 'outfit', 'futura', 'barlow', 'dseg7', 'spacemono', 'plexmono', 'avenir'], '字体顺序不符');
  assert.ok(fontsBlock.includes("name: 'Harmony'") && !fontsBlock.includes('现代无衬线'), '首款字体名未改成 Harmony');
  assert.ok(fontsBlock.includes("name: 'Outfit'") && !fontsBlock.includes('圆润数字'), '第二款字体名未简化为 Outfit');
  assert.ok(html.includes('id="feCurName">Harmony<'), '字体入口静态兜底文案未同步');
  // 档位滑块（索引 0..n-1），界面不出现 100-900 数字与说明行
  assert.ok(html.includes('id="clockWeightRange" min="0" max="5" step="1"'), '字重滑块不是档位式');
  assert.ok(html.includes('id="clockWeightVal"') && !html.includes('clockWeightOut'), '字重状态未改为标签显示');
  assert.ok(!html.includes('clockWeightHint'), '仍显示字重说明行');
  assert.ok(!app.includes('WEIGHT_LABELS'), '旧的无级字重映射未移除');
  // 只显示状态词；写入 CSS 变量的必须是真实档位
  assert.ok(app.includes('if (val) val.textContent = label'), '滑块输出未改为状态词');
  assert.ok(app.includes('clockWeightEffective(fn)'), 'CSS 变量未使用真实档位字重');
  // 单档字体：置灰禁用而非隐藏，隐藏项不进搜索结果
  assert.ok(html.includes('id="clockWeightGroup"'), '缺少粗细滑块容器');
  assert.ok(app.includes("block.classList.toggle('is-disabled', !usable)"), '单档字体未置灰字重滑块');
  assert.ok(app.includes('range.disabled = !usable'), '单档字体未禁用字重滑块');
  assert.ok(app.includes("if (g.style.display === 'none') return"), '隐藏设置项仍会被搜索命中');
});

check('v1.11.1：字号与粗细并入时间字体组 + iOS 滑块 + 字体小矩形预览', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // v1.11.1：字体组位于左列，入口缩短（字体名可换到第二行），两个滑块依次竖排
  const group = (html.match(/<div class="sGroup splitLeft" id="fontGroup">([\s\S]*?)<\/div>\s*<\/div>\s*<div class="sGroup splitRight"/) || [])[1] || '';
  assert.ok(group.includes('id="fontEntry"') && group.includes('class="dualSliders"'), '字体入口与双滑块未合并');
  assert.ok(group.includes('id="sizeRange"') && group.includes('id="clockWeightRange"'), '双栏滑块缺失');
  assert.ok(group.includes('compactEntry'), '入口行未改用紧凑两行样式');
  assert.ok(css.includes('.splitGrid .dualSliders { flex-direction: column'), '左列滑块未依次竖排');
  // iOS 风格：填充色 + 白色圆点
  assert.ok(css.includes('var(--fill, 50%)'), '滑块缺少已滑过填充色');
  assert.ok(/input\[type=range\]::-webkit-slider-thumb \{[\s\S]{0,160}background: #fff/.test(css), '滑块圆点不是白色');
  assert.ok(app.includes('function paintRange(el)') && app.includes('paintAllRanges()'), '滑块填充未随值更新');
  // 字体预览：9:41 + 小矩形卡片
  assert.ok(app.includes("pre.textContent = '9:41'"), '字体预览文字未改为 9:41');
  assert.ok(css.includes('.fdGrid { display: grid; grid-template-columns: repeat(4, 1fr)'), '字体预览未改为多列小矩形');
  assert.ok(css.includes('aspect-ratio: 16 / 9'), '字体卡片不是矩形块');
  assert.ok(css.includes('.fdCard .fdName') && css.includes('position: absolute; left: 0; right: 0; bottom: 0'), '字体名称未做底部标签');
  assert.ok(css.includes('.dSlider.is-disabled'), '字重不可调时缺少置灰样式');
  assert.ok(app.includes("querySelectorAll('.dSlider')"), '字号/粗细未进入设置搜索');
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
  assert.ok(app.includes("openCropper(URL.createObjectURL(f), { mode: 'upload', file: f, ownUrl: true })"), '上传未接入裁剪浮窗');
  assert.ok(app.includes('function cropRect()'), '缺少参数化裁剪输出');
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
  assert.strictEqual(U.VERSION, '2.1.0', '版本号未同步');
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
  assert.ok(css.includes('#time.segment.flip .tCell'), '数码管翻页小方框阴影未加强');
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
  // v1.12.2：移除书桌 / 窗前两张，剩 5 张氛围图 + 纯黑（无文件）
  assert.ok(urls.length === 5, '在用壁纸应为 5 张，实际 ' + urls.length);
  urls.forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少 ' + p));
  const names = ['默认·纯黑', '高楼夜景', '沿江高楼', '高楼黄昏', '高楼俯瞰', '高楼俯瞰·夜空'];
  names.forEach((n) => assert.ok(app.includes("'" + n + "'"), '缺少改名后的壁纸 ' + n));
  assert.ok(!/unavailable:\s*true/.test(app), '仍残留占位条目');
  // v2.0.2：宫崎骏动漫 13 张 + 作者摄影作品 8 张，文件必须真实存在
  assert.ok(app.includes('const GHIBLI_COUNT = 13'), '宫崎骏动漫未按 13 张接入');
  for (let i = 1; i <= 13; i++) {
    const p = 'assets/walls/ghibli/g' + String(i).padStart(2, '0') + '.jpg';
    assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少 ' + p);
  }
  ['01', '02', '03', '04', '05', '06', '07', '08'].forEach((k) => {
    const p = 'assets/walls/photo/p' + k + '.jpg';
    assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少 ' + p);
  });
  // 摄影作品名字就是原文件名
  ['暮叶桥海', '桥下花海', '桥夜摇曳', '于草地呼吸', '花之呼吸', '绿园寻踪', '行远将至', '求是一路']
    .forEach((n) => assert.ok(app.includes("'" + n + "'"), '摄影作品缺名字 ' + n));
});
check('v1.10.0：两张定稿壁纸接入且网页无占位', () => {
  const app = read('app.js');
  const css = read('style.css');
  ['assets/desk_sunset_real.jpg', 'assets/desk_field_day.jpg'].forEach((p) => {
    assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少定稿壁纸 ' + p);
    const buf = fs.readFileSync(path.join(ROOT, p));
    assert.strictEqual(buf.slice(0, 2).toString('hex'), 'ffd8', p + ' 不是有效 jpg');
  });
  assert.ok(!app.includes("id: 'desk_sunset_real'") && !app.includes("id: 'desk_field_day'"), '两张定稿壁纸仍在列表');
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
  assert.strictEqual(U.VERSION, '2.1.0', '版本号未同步');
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
  if (sel === '.sTabBtn') return preset(sel, ['appearance', 'backdrop', 'focus', 'date-todo', 'stats'], 'tab');
  if (sel === '.sTabPane') return preset(sel, [1, 2, 3, 4, 5], 'x');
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
check('v1.11.6：数码管暗段阴影可切换 / 1 的字形补偿', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');
  // 设置项：只在数码管字体下出现的一行开关
  assert.ok(html.includes('id="swSegGhost"'), '缺少暗段阴影开关');
  assert.ok(html.includes('class="toggleRow segOnly" id="segGhostRow"'), '开关未挂 segOnly 标记');
  assert.ok(css.includes('.segOnly { display: none; }'), '专属开关默认未隐藏');
  assert.ok(css.includes('html.seg-font .segOnly { display: flex; }'), '数码管时未显示专属开关');
  // 默认开启（保持原有效果），关掉后暗段隐藏
  assert.ok(app.includes('flip: true, segGhost: true'), '暗段开关默认值缺失');
  assert.ok(css.includes('#time.segment.seg-plain #timeGhost { display: none !important; }'), '关闭后暗段未隐藏');
  // 逐位拆分 +「1」的字形空白补偿
  assert.ok(app.includes('function setDigits(el, text, force)'), '缺少逐位渲染函数');
  assert.ok(app.includes("s.className = ch === '1' ? 'dg dg1' : 'dg';"), '未对 1 单独标记');
  assert.ok(css.includes('.fdPre.segment .dg1 { margin-left: -.45em;'), '字体卡片未补偿 1 的空隙');
  assert.ok(css.includes('#time.segment.seg-plain:not(.flip) .tCell .dg1:not(:first-child)'), '主时钟未补偿 1 的空隙');
  assert.ok(app.includes('function applySegGhost()'), '缺少暗段应用函数');
  assert.ok(app.includes('state.settings.segGhost = this.checked'), '开关未绑定');
  // 换字体时同步 html 上的数码管标记（专属开关靠它显隐）
  assert.ok(app.includes("rootEl.classList.toggle('seg-font', !!fn.segment)"), '未同步 seg-font 标记');
  // v1.11.7：开关归到「时钟框」卡片里，与翻页时钟框并列
  assert.ok(/id="clockFrameGroup"[\s\S]*?id="segGhostRow"/.test(html), '暗段阴影开关不在「时钟框」卡片内');
  // 当前壁纸缩略图：压在选择框的下一层（框本身变成封面按钮），随壁纸切换刷新
  assert.ok(/id="bgEntry"[\s\S]*?id="bgThumb"/.test(html), '缩略图不在「选择壁纸」框内');
  assert.ok(css.includes('.thumbEntry .bgThumb {'), '缩略图未压在选择框底层');
  assert.ok(app.includes('function renderBgThumb()'), '缩略图未渲染');
  assert.ok(app.includes('    renderBgThumb();'), 'applyBg 未调用缩略图渲染');
  // 壁纸页三列 + 竖直滑块（暗化 / 模糊）
  assert.ok(css.includes('#tab-backdrop { grid-template-columns: minmax(0, 2.9fr)'), '壁纸页三列比例未调整');
  assert.ok(css.includes('#tab-backdrop > #mottoGroup { grid-column: 2 / -1; grid-row: 1;'), '专注寄语未在右上角');
  assert.ok(css.includes('#tab-backdrop > #dimGroup  { grid-column: 2; grid-row: 2 }'), '暗化模糊未靠下');
  assert.ok(css.includes('#tab-backdrop > #bgGroup { grid-column: 1; grid-row: 1 / span 2; align-self: stretch }')
    && !css.includes('margin: auto 0'), '壁纸卡未与右侧底边对齐或被居中留白');
  assert.ok(css.includes('rotate(-90deg)'), '竖滑块样式缺失');
  assert.ok(css.includes('writing-mode: vertical-rl'), '暗化 / 模糊的标题未竖排');
  assert.ok(css.includes('aspect-ratio: 16 / 9'), '壁纸预览未锁定 16:9');
  assert.ok(html.includes('class="sizeRow vRange"'), '滑块容器未改为竖排');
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

check('iOS 控制中心风格竖滑块 + 名称嵌在胶囊内', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // 名称仍是 sGroup 直接子元素（搜索索引靠 :scope > .sLabel），短名用 data-short 显示
  assert.ok(html.includes('<div class="sLabel" data-short="暗化">背景暗化程度</div>'), '暗化名称结构不对');
  assert.ok(html.includes('<div class="sLabel" data-short="模糊">背景模糊度</div>'), '模糊名称结构不对');
  assert.ok(css.includes('content: attr(data-short)'), '短名未用 data-short 渲染');
  assert.ok(css.includes('font-size: 0; line-height: 1.1;'), '完整名未隐藏（会与短名重复显示）');
  assert.ok(css.includes('top: 76px; transform: translate(-50%, -50%)'), '标注未移到缩小后胶囊正中');
  assert.ok(css.includes('font-size: 16px; font-weight: 700') && css.includes('letter-spacing: .16em'), '标注未用大字粗体拉开字距');
  // 胶囊：宽 46 / 高 156 / 圆角 23；thumb 透明
  assert.ok(/\.vRange \{\n  position: relative; flex: 0 0 auto;\n  height: 122px; width: 40px/.test(css), '胶囊尺寸不对');
  assert.ok(css.includes('border-radius: 20px;'), '胶囊圆角缺失');
  assert.ok(css.includes('opacity: 0;') && css.includes('::-webkit-slider-thumb'), '圆点未隐藏');
  // 搜索仍能命中完整名（textContent 是完整名，短名只在伪元素里）
  assert.ok(app.includes('const label = g.querySelector(\':scope > .sLabel\')'), '搜索索引未读 sLabel');
});

check('暗化吸附档 + 0% 下限 + 模糊百分比显示', () => {
  const html = read('index.html');
  const app = read('app.js');
  assert.ok(html.includes('id="dimRange" min="0" max="100" step="1"'), '暗化未支持 0% 与无级调节');
  assert.ok(html.includes('id="blurRange" min="0" max="100" step="1"'), '模糊未改百分比刻度');
  assert.ok(app.includes('DIM_SNAPS') && app.includes('0, 25, 50, 75, 100'), '暗化缺少吸附档位');
  assert.ok(app.includes('function snapDim(pct)'), '缺少吸附函数');
  assert.ok(app.includes("paintRange(dimRange);  // 程序化改值不会触发填充重绘"), '吸附后未重绘填充');
  assert.ok(!app.includes('U.clamp(state.settings.dim, 0.15'), '暗化下限仍卡在 15%');
  // 模糊改百分比显示，但效果仍是 px（20px = 100%）
  assert.ok(app.includes('const blurPctToPx') && app.includes('blurPctToPx(pct)'), '模糊百分比未换算成 px');
  assert.ok(app.includes("$('#blurVal').textContent = pct + '%'"), '模糊仍显示 px');
  assert.ok(app.includes("'blur(' + b + 'px)'"), '模糊效果映射变了');
});

check('v1.12.2：壁纸分组滚动栏 + 作者署名', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  // 三组：默认 / Vibe 氛围 / 作者摄影作品
  assert.ok(app.includes("const BG_GROUPS") && app.includes("{ id: 'default', name: '默认' }"), '缺少分组定义');
  assert.ok(app.includes("{ id: 'vibe', name: 'Vibe 氛围' }"), '缺少 Vibe 分组');
  assert.ok(app.includes("{ id: 'photo', name: '作者摄影作品' }"), '缺少摄影作品分组');
  assert.ok(app.includes("class = 'bgGroup'") === false && app.includes("sec.className = 'bgGroup'"), '未渲染分组');
  assert.ok(app.includes("row.className = 'bgRow'"), '未渲染横向滚动栏');
  assert.ok(css.includes('.bgRow {') && css.includes('overflow-x: auto'), '滚动栏未横向滚动');
  assert.ok(css.includes('scroll-snap-type: x proximity'), '未启用滚动吸附');
  assert.ok(css.includes('.bgEmpty {') && app.includes("empty.textContent = '图片整理中，敬请期待'"), '空组无占位提示');
  // 横滚栏两侧小箭头
  assert.ok(app.includes("wrap.className = 'bgRowWrap'") && css.includes('.bgRowWrap {'), '滚动栏未包一层箭头容器');
  assert.ok(app.includes("b.className = 'bgScrollArrow bgScroll'") && css.includes('.bgScrollArrow {'), '缺少左右滚动箭头');
  assert.ok(app.includes('row.scrollBy({') && css.includes('.bgScrollArrow.is-hidden'), '箭头点击或到头淡出缺失');
  // 自定义壁纸并入「默认」组，不再单开一组；上传入口也在默认组末尾
  assert.ok(app.includes("custom: true, objectUrl: b.objectUrl, group: 'default'"), '自定义壁纸未并入默认组');
  assert.ok(app.includes('const groups = BG_GROUPS.slice();') && !app.includes("id: 'custom', name: '我的自定义'"),
    '仍在单独创建「我的自定义」分组');
  assert.ok(app.includes("g.id === 'default'"), '上传卡片未放在默认组');
  // 作者署名：设置右下 + 引导底部
  assert.ok(html.includes('class="credit"') && html.includes('由 TRG 制作的自习时钟'), '设置右下角缺署名');
  assert.ok(css.includes('.credit {') && css.includes('right: 26px; bottom: 6px;'), '署名位置不对');
  assert.ok(html.includes('class="obCredit"') && html.includes('由 TRG 制作'), '引导页缺作者介绍');
});

check('引导页全屏词云动画（词云流动 → 球 → 光点 → 时钟/书/笔）+ 竖滑块标注字重', () => {
  const html = read('index.html'), css = read('style.css');
  const intro = read('intro.js'), app = read('app.js');
  assert.ok(html.includes('id="obCanvas"') && html.includes('src="intro.js?v='), '全屏动画画布 / 脚本未接入');
  assert.ok(!html.includes('id="onboardBox"') && !html.includes('class="obCloud"'), '旧的卡片式引导仍在');
  assert.ok(html.includes('欢迎来到TRG的自习世界') && html.includes('class="obWelcome"'), '欢迎语文案缺失');
  assert.ok(html.includes('id="obSkipHint"') && html.includes('class="obCredit"'),
    '跳过提示 / 署名缺失');
  assert.ok(!html.includes('id="obClose"'), 'v2.1.0 欢迎页不再有「开始专注自习」按钮');
  assert.ok(css.includes('#onboard.obFinal .obWelcome') && css.includes('#obCanvas {'), '定格态 / 画布样式缺失');
  assert.ok(css.includes('font-size: 16px; font-weight: 700;'), '竖滑块标注字重未调细');
  assert.ok(app.includes('window.StudyIntro.play({ reduced: REDUCED })'), '引导动画未接入减少动效偏好');
  // 词库要多语言 + 够密集
  const words = (intro.match(/\['[^']+',\s*[0-4]/g) || []).length;
  assert.ok(words >= 260, '词云条目不足，实际 ' + words);
  assert.ok(intro.includes('var CN =') && intro.includes('var EN =') && intro.includes('var JP =')
    && intro.includes('var KR ='), '缺中 / 英 / 日 / 韩词库');
  // 五幕：平面词云 → 流动 → 聚球 → 收成光点 → 光点熄灭交接给功能页
  // （开场结尾不再展开静物 —— 那幅画和结尾欢迎页相同；renderForge 只服务欢迎页）
  ['function buildCloud(', 'function renderFlow(', 'function renderSphere(',
    'function renderCollapse(', 'function renderBridge(', 'function renderForge('].forEach((fn) => {
    assert.ok(intro.includes(fn), '分镜缺函数 ' + fn);
  });
  // 开场流程：收光点后走衔接幕再 finish，结尾不再定格静物
  assert.ok(intro.includes('renderBridge(t - t4)') && intro.includes('/ P_BRIDGE')
    && !/\/ P_FORGE/.test(intro) && !intro.includes('renderForge(k);'),
    '开场结尾仍会展开静物（和欢迎页重复）');
  var finBody = intro.slice(intro.indexOf('function finish() {'), intro.indexOf('study:intro-done'));
  assert.ok(finBody.length > 0 && finBody.includes('clearRect') && !finBody.includes('drawStatic()'),
    'finish 未改成清屏交接');
  // 终态是一张学习静物：书 / 计算器 / 铅笔 / 秒表
  ['function drawStandBook(', 'function drawCalc(',
    'function drawPencil(', 'function drawWatch('].forEach((fn) => {
    assert.ok(intro.includes(fn), '终态缺学习元素 ' + fn);
  });
  // 成带滚动：每条带一张离屏位图，整条横向循环 + 纵向漂移；带内网格避让，字不压字
  assert.ok(intro.includes('function bandBegin(') && intro.includes('function bandStep(')
    && intro.includes('function drawBand(') && intro.includes('function drawScene('),
    '缺成带滚动（画面固定、文字流动）实现');
  assert.ok(intro.includes('ctx.drawImage(b.cv') && intro.includes('wrap(b.phase + b.speed'),
    '带未按离屏位图循环绘制，会逐字 fillText 卡顿');
  assert.ok(intro.includes('function fits(px, py, w, h)') && intro.includes('function mark(px, py, w, h)'),
    '缺带内碰撞检测（文字会互相覆盖）');
  assert.ok(intro.includes('bw * 0.37'), '缺同组第 2 条带的 37% 相位错位');
  assert.ok(intro.includes('Math.sin(tAbs * 0.001 * b.freq + b.ph)'),
    '缺纵向漂移（除横向外还要有竖向移动）');
  assert.ok(/var target = base \* st\.lineScale \* rand\(1\.7, 3\.9\)/.test(intro)
    && intro.includes('clamp(target / Math.max(1, tw0), 0.72, 1.58)'),
    '行内字号没按目标词宽浮动，会出现整屏一样大的字');
  assert.ok(intro.includes('function fontMetric(') && intro.includes('actualBoundingBoxAscent'),
    '缺真实字形度量（中文 em 框 ≠ 字形框，会顶出画布）');
  assert.ok(intro.includes('function drawDots(') && intro.includes('ctx.beginPath();\n      for (var q = 0'),
    '粒子未批量绘制');
  // 字体族多套：中文衬线 / 黑体、日韩衬线黑体、英文衬线无衬线
  ['serifCN', 'sansCN', 'serifJP', 'sansJP', 'serifKR', 'sansKR', 'serifEN', 'sansEN'].forEach((k) => {
    assert.ok(intro.includes(k + ':'), '字体栈缺 ' + k);
  });
  // 浅色底 + 单一蓝色系
  assert.ok(css.includes('background: radial-gradient(ellipse at 50% 38%, #fbfdff'), '引导页仍是深色底');
  assert.ok(intro.includes("'#15334f'") && intro.includes("'#24557d'") && intro.includes("'#3a7fae'"),
    '蓝色系墨色分档缺失');
  assert.ok(intro.includes("'v'"), '词云缺竖排词');
  // 欢迎语横竖混排（竖排四字逐字 + 横排）
  assert.ok(intro.includes('var vtext =') && intro.includes('var htext ='), '欢迎语未做横竖混排');
  assert.ok(intro.includes('GOLDEN') && intro.includes('performance.now()'), '缺少黄金角球面或动画时钟');
  assert.ok(read('sw.js').includes("'./intro.js?v="), 'intro.js 未加入 SW 离线外壳');
});

check('引导词云字体：字形子集体积 / 授权 / 离线外壳一致', () => {
  const css = read('style.css'), sw = read('sw.js'), intro = read('intro.js');
  const files = [
    'intro-serif-cn-300', 'intro-serif-cn-400', 'intro-serif-cn-500',
    'intro-serif-cn-700', 'intro-serif-cn-900',
    'intro-sans-cn-300', 'intro-sans-cn-500', 'intro-sans-cn-700',
    'intro-serif-jp-400', 'intro-serif-jp-700', 'intro-sans-jp-400',
    'intro-serif-kr-400', 'intro-sans-kr-400'
  ];
  files.forEach((n) => {
    const p = path.join(ROOT, 'assets/fonts', n + '.woff2');
    assert.ok(fs.existsSync(p), '缺字体子集 ' + n);
    const size = fs.statSync(p).size;
    assert.ok(size > 4000 && size < 160000, n + ' 体积异常：' + size);
    assert.ok(css.includes(n + '.woff2?v=fonts2'), 'style.css 未声明 ' + n);
    assert.ok(sw.includes("'./assets/fonts/" + n + ".woff2?v=fonts2'"), 'sw.js SHELL 缺 ' + n);
  });
  assert.ok(css.includes("font-family: 'Intro Serif CN'") && css.includes("font-family: 'Intro Serif KR'"),
    '缺词云字体族声明');
  // 商业字体不得随包分发，只能在字体栈里引用系统名
  assert.ok(!fs.existsSync(path.join(ROOT, 'assets/fonts/STZHONGS.TTF')), '商业字体不应入库');
  ['"STZhongsong"', '"FZDaBiaoSong-B06S"', '"HYXuanSong 55S"', '"YEFONTGangFengSong"',
    '"TpldKangXiDictTrial"', '"ToronoGlitchSerif H1 Heavy"', '"TT Commons"',
    '"Times New Roman"', '"Batang"', '"Alimama FangYuanTi VF"'].forEach((n) => {
    assert.ok(intro.includes(n), '字体栈缺系统 / 商用字体 ' + n);
  });
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/fonts/OFL-noto-cjk.txt')), '缺 Noto OFL 授权文本');
  assert.ok(fs.existsSync(path.join(ROOT, 'tests/tools/subset-intro-fonts.py')), '缺子集生成脚本');
});

check('引导第二段：功能介绍页（4 页 · 文字与元素对角 · 景深 · 翻页）', () => {
  const html = read('index.html'), css = read('style.css');
  const tour = read('tour.js'), app = read('app.js'), intro = read('intro.js');
  assert.ok(html.includes('id="obTour"') && html.includes('src="tour.js?v='), '功能页 DOM / 脚本未接入');
  assert.ok(html.includes('id="tourTitle"') && html.includes('id="tourSub"') && html.includes('id="tourNext"'),
    '缺标题 / 副标题 / 下一步');
  assert.ok(html.includes('id="tourSkip"') && html.includes('id="tourDots"'), '缺跳过 / 进度点');
  const slides = (tour.match(/\{ title: '/g) || []).length;
  assert.ok(slides === 4, '功能页应为 4 页，实际 ' + slides);
  ['artTomato', 'artDial', 'artWindow', 'artList'].forEach((fn) => {
    assert.ok(tour.includes('function ' + fn), '缺元素绘制 ' + fn);
  });
  assert.ok(tour.includes('远景') && tour.includes('0.12 * mul') && tour.includes('0.07 * mul'),
    '缺景深远景 / 中景层');
  /* 翻页是「旧页淡出 + 新页淡入」的交叉过渡，而不是直接换一张 */
  assert.ok(tour.includes('transIdx') && tour.includes('function paintSlide('),
    '功能页翻页未做交叉淡入淡出');
  assert.ok(tour.includes('var PAL =') && tour.includes('usePalette()'), '功能页未接深浅色调色板');
  assert.ok(css.includes('.tourText.pos-tl') && css.includes('.tourText.pos-bl') && css.includes('.tourText.pos-tr'),
    '缺自由搭配的版式');
  assert.ok(css.includes('#onboard.touring .obWelcome'), '进入功能页后开场文字未让位');
  /* v2.1.0：欢迎页没有按钮，定格 3 秒自动进主界面 */
  assert.ok(app.includes("document.addEventListener('study:welcome-done', closeOnboard)"),
    '欢迎页定格后未自动关闭引导');
  assert.ok(intro.includes('var HOLD_MS = 3000') && intro.includes("new CustomEvent('study:welcome-done')"),
    '欢迎页缺少 3 秒自动进入');
  assert.ok(app.includes("document.addEventListener('study:intro-done', openTour)"), '开场动画结束未自动进入功能页');
  assert.ok(app.includes("document.addEventListener('study:tour-done', showWelcome)"), '功能页结束未回到欢迎页');
  assert.ok(intro.includes("dispatchEvent(new CustomEvent('study:intro-done'))"), '开场动画结束未派发事件');
  assert.ok(intro.includes('function showWelcome()') && intro.includes('showWelcome: showWelcome'),
    '缺欢迎页重绘入口');
  assert.ok(tour.includes("'继续'"), '功能页末页按钮文案未改');
  assert.ok(app.includes('window.StudyTour.start()'), '未启动功能页');
  assert.ok(read('sw.js').includes("'./tour.js?v="), 'tour.js 未加入 SW 离线外壳');
});

check('番茄钟板块：无副标题 / 提示音居首 / 时分双步进 / 合并总分钟 / 跳过改名', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  const pane = html.slice(html.indexOf('id="tab-focus"'), html.indexOf('id="tab-date-todo"'));
  assert.ok(!pane.includes('番茄钟时长配置'), '「番茄钟时长配置」副标题仍在');
  assert.ok(pane.indexOf('专注提示音') < pane.indexOf('专注时长'), '专注提示音未排在第一');
  assert.ok(pane.indexOf('专注时长') < pane.indexOf('休息时长'), '专注 / 休息时长顺序不对');
  assert.ok(pane.includes('id="pomoWorkHourInput"') && pane.includes('id="pomoWorkInput"'), '专注时长缺「时 + 分」双步进');
  assert.ok(!/专注时长 \(分钟\)/.test(pane) && !/休息时长 \(分钟\)/.test(pane), '时长仍带括号分钟备注');
  assert.ok(pane.includes('id="swTotalMin"') && !pane.includes('swPomoTotalMin') && !pane.includes('swStopwatchTotalMin'),
    '总分钟开关未合并成一个');
  assert.ok(pane.includes('class="chimeBtn"') && pane.includes('<svg'), '试听未改为圆形图标按钮');
  assert.ok(css.includes('.chimeBtn {') && css.includes('.timeSteppers {'), '试听按钮或时分步进样式缺失');
  assert.ok(app.includes("state.pomodoro.status === 'break' ? '▶ 继续专注' : '⏭ 立刻休息'"), '跳过按钮未按阶段改名');
  assert.ok(app.includes("if (m === 'pomodoro' || m === 'stopwatch') {") && app.includes('focusTab'),
    '番茄钟 / 正计时打开设置未默认番茄钟板块');
  assert.ok(app.includes('pomoTimeStyle = style') && app.includes('swTimeStyle = style'), '合并后的总分钟开关未同时作用于两种计时');
});

check('名句 5 分钟自动轮换 + 三角改圆角', () => {
  const app = read('app.js');
  const css = read('style.css');
  assert.ok(app.includes('const MOTTO_ROTATE_MS = 5 * 60 * 1000'), '名句轮换间隔不是 5 分钟');
  assert.ok(app.includes('startMottoRotation()') && app.includes('if (!state.settings.showMotto) return;'),
    '名句轮换未启动或未尊重关闭状态');
  assert.ok(css.includes('--triMask:') && css.includes('mask-image: var(--triMask)') && css.includes('rotate(180deg)'),
    '三角未改为圆角蒙版或未翻转');
  assert.ok(!css.includes('border-bottom: calc(var(--fs, 120px) * .115) solid currentColor'), '尖锐的 border 三角仍在');
});

check('v2.0.1：模式按钮无提示 / 去掉数字快捷键 / 壁纸浮窗固定返回 / 目标名称只填中间词', () => {
  const html = read('index.html');
  const app = read('app.js');
  const css = read('style.css');
  const bar = html.match(/<div id="modeBar"[\s\S]*?<\/div>/)[0];
  assert.ok(!/title=/.test(bar), '模式按钮仍带 title 悬停提示');
  assert.ok(!app.includes("e.key === '1') { setMode") && !app.includes("else if (e.key === '2')"),
    '数字键切换模式的快捷键仍在');
  assert.ok(css.includes('#bgDetailBox {') && css.includes('display: flex; flex-direction: column;')
    && css.includes('#bgDetailBox .bgGrid {') && css.includes('overflow-y: auto'), '壁纸浮窗未改成列表滚动 + 固定底部按钮');
  const btns = (css.match(/#bgDetailBox \.fdBtns \{([\s\S]*?)\}/) || [])[1] || '';
  assert.ok(/position:\s*absolute/.test(btns) && !/border-top/.test(btns) && !/padding-top/.test(btns),
    '「返回」按钮未改成悬浮固定（仍占底部一整行）');
  assert.ok(css.includes('.bgRow::-webkit-scrollbar { display: none }'), '横滚栏滚动条未隐藏');
  assert.ok(app.includes("targetTitle: '目标'") && app.includes('`距离 ${name} 还有${days}天`'), '目标名称未固定为「距离 xxx 还有 N 天」');
  assert.ok(app.includes("replace(/^距离\\s*/, '')") && app.includes("replace(/\\s*还有$/, '')"), '旧目标名称数据未迁移');
  assert.ok(html.includes('class="targetNameRow"') && html.includes('>距离</span>') && html.includes('>还有</span>'),
    '目标名称输入框两侧缺少固定句式');
});

check('v2.0.2：新增宫崎骏动漫分组 / 动漫卡不显示名字 / 摄影作品名即文件名', () => {
  const app = read('app.js');
  const css = read('style.css');
  const groups = ['default', 'vibe', 'photo', 'ghibli'];
  const order = Array.from(app.matchAll(/const BG_GROUPS = \[([\s\S]*?)\];/g))[0];
  assert.ok(order, '未找到 BG_GROUPS');
  const ids = Array.from(order[1].matchAll(/id: '([a-z]+)'/g), (m) => m[1]);
  assert.deepStrictEqual(ids, groups, '分组顺序应为 默认 / Vibe 氛围 / 作者摄影作品 / 宫崎骏动漫');
  assert.ok(/'宫崎骏动漫'/.test(order[1]), '缺少「宫崎骏动漫」分组');
  // 动漫卡不写字：noTag + name 为空，卡片渲染处按 noTag 跳过
  assert.ok(app.includes('noTag: true') && app.includes('if (b.name && !b.noTag)'),
    '宫崎骏动漫卡片仍会显示名字');
  // 入口行拿不到名字时退回组名
  assert.ok(app.includes("curBg.name || (grp && grp.name)"), '入口行未退回显示组名');
  // 组内不再出现空占位
  assert.ok(css.includes('.bgEmpty {'), '空组占位样式被误删');
});

check('v2.0.3：壁纸卡去掉透明边框亮圈 / 浮窗无顶栏标题 / 摄影组在前', () => {
  const app = read('app.js');
  const html = read('index.html');
  const css = read('style.css');
  // 卡片不再用透明边框把图片画到 border-box（会沿圆角多出一圈亮边）
  const card = css.slice(css.indexOf('.bgCard {'), css.indexOf('.bgCard:hover'));
  assert.ok(!card.includes('border: 2px solid transparent'), '壁纸卡仍带透明边框，会出现一圈亮边');
  assert.ok(/\.bgCard\.active \{ box-shadow: inset 0 0 0 2px var\(--color-accent\)/.test(css),
    '选中态未改为内阴影描边');
  // 浮窗顶栏标题已删除
  const box = html.slice(html.indexOf('id="bgDetailBox"'), html.indexOf('id="cropModal"'));
  assert.ok(!box.includes('选择背景壁纸</div>'), '浮窗顶栏「选择背景壁纸」仍在');
  // 摄影作品排在宫崎骏动漫之前
  const order = Array.from(app.matchAll(/const BG_GROUPS = \[([\s\S]*?)\];/g))[0][1];
  assert.ok(order.indexOf("'photo'") < order.indexOf("'ghibli'"), '作者摄影作品未排在宫崎骏动漫之前');
  assert.ok(app.includes("'求是一路'") && !app.includes("'IMG_4115'"), 'IMG_4115 未改名为「求是一路」');
});

check('v2.0.4：壁纸浮窗改成实色面板，避免玻璃把壁纸透进缩略图缝隙', () => {
  const css = read('style.css');
  const box = css.slice(css.indexOf('#bgDetailBox {'), css.indexOf('#bgDetailBox .fdLabel'));
  assert.ok(!box.includes('backdrop-filter'), '壁纸浮窗仍带 backdrop-filter 玻璃底');
  assert.ok(box.includes('background: #0e131b'), '壁纸浮窗未改实色底');
  const card = css.slice(css.indexOf('.bgCard {'), css.indexOf('.bgCard:hover'));
  assert.ok(card.includes('background-color: #0a0c10') && card.includes('background-repeat: no-repeat'),
    '缩略图缺少深色底 / no-repeat 兜底');
});

check('v2.0.1 追加：Futura / Barlow / Avenir Next 三款几何字体 + 9 档粗细', () => {
  const app = read('app.js');
  const css = read('style.css');
  const sw = read('sw.js');
  const fontsBlock = (app.match(/const FONTS = \[([\s\S]*?)\n  \];/) || [])[1] || '';
  ['futura', 'barlow', 'avenir'].forEach((id) => {
    assert.ok(fontsBlock.includes("{ id: '" + id + "'"), id + ' 未加入字体列表');
    const at = app.indexOf("{ id: '" + id + "'");
    const seg = app.slice(at, at + 800);
    assert.ok(seg.includes('stops: [{ w: 100') && seg.includes("w: 900, label: '极粗'"), id + ' 未配满 9 档字重');
  });
  /* 商业字体只引用系统名，绝不打包文件 */
  assert.ok(fontsBlock.includes('"Futura-Bold", "Futura", "Jost"')
    && fontsBlock.includes('"AvenirNext-Bold", "Avenir Next", "Nunito Sans"'),
    'Futura / Avenir Next 未用「系统名优先 + OFL 回退」字体栈');
  assert.ok(!css.includes("font-family: 'Futura'") && !css.includes("font-family: 'Avenir Next'"),
    '误把商业字体打包成 @font-face');
  /* Barlow 9 档 + 两套可变回退：@font-face、文件、SW 缓存三者齐全 */
  for (let w = 100; w <= 900; w += 100) {
    const f = 'assets/fonts/barlow-' + w + '.woff2';
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' 缺失');
    assert.ok(css.includes("font-weight: " + w + "; font-display: swap; src: url('" + f + "?v=fonts1')"), f + ' 未注册 @font-face');
    assert.ok(sw.includes("'./" + f + "?v=fonts1'"), f + ' 未进 SW 缓存');
  }
  ['jost-variable.woff2', 'nunito-sans-variable.woff2'].forEach((n) => {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets/fonts/' + n)), n + ' 缺失');
    assert.ok(sw.includes('assets/fonts/' + n + '?v=fonts1'), n + ' 未进 SW 缓存');
  });
  ['OFL-barlow.txt', 'OFL-jost.txt', 'OFL-nunito-sans.txt'].forEach((n) => {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets/fonts/' + n)), n + ' 授权文件缺失');
  });
  assert.ok(css.includes("font-family: 'Jost'; font-style: normal; font-weight: 100 900"), 'Jost 可变字重未声明');
  assert.ok(css.includes("font-family: 'Nunito Sans'; font-style: normal; font-weight: 100 900"), 'Nunito Sans 可变字重未声明');
});
check('设置面板高度随视口自适应，日期标题与滑块间距拉开', () => {
  const css = read('style.css');
  const box = css.slice(css.indexOf('#settingsBox {'), css.indexOf('#settings.show #settingsBox'));
  assert.ok(/height:\s*min\(calc\(100vh - 32px\), 740px\)/.test(box), '缺少 vh 兜底的自适应高度');
  assert.ok(/height:\s*min\(calc\(100dvh - 32px\), 740px\)/.test(box), '面板未按 dvh 自适应');
  assert.ok(box.includes('max-height: none'), '面板仍被 max-height 限制');
  assert.ok(!/height:\s*min\(570px/.test(box), '面板仍锁死 570px 上限');
  assert.ok(css.includes('#dateShowGroup .dateSliderRow > .sGroup > .sLabel { margin-bottom: 20px }'),
    '日期字号 / 字间距标题与滑块间距未拉开到 20px');
});
check('日期卡滑块到底框线的间距与其它进度条一致', () => {
  const css = read('style.css');
  const standard = css.slice(css.indexOf('.sBody > .sTabPane > .sGroup {'), css.indexOf('.sBody > .sTabPane > .sGroup.wide'));
  assert.ok(standard.includes('padding: 12px 14px 13px'), '卡片默认内边距已变，需同步校核日期卡');
  assert.ok(css.includes('#tab-backdrop > #dateShowGroup { padding: 12px 14px 13px }'),
    '日期卡内边距未回到标准值，滑块圆点会贴着下框线');
  assert.ok(!css.includes('#tab-backdrop > #dateShowGroup { padding: 10px 14px }'), '日期卡仍是收窄的 10px 底部内边距');
});
check('v2.0.2：番茄钟「显示模式」整宽独占一行', () => {
  const html = read('index.html');
  assert.ok(/<div class="sGroup wide" id="modeSwitchGroup">/.test(html), '显示模式未加 wide，仍只占半行');
});
check('v2.0.2：壁纸浮窗改用 360px 缩略图，原图按需加载', () => {
  const app = read('app.js');
  assert.ok(app.includes('function resolveThumb(') && app.includes('resolveThumb(state.settings.bg)'),
    '设置入口缩略图未切到小图');
  assert.ok(app.includes('const cardUrl = b.thumb || b.url;'), '壁纸卡片未优先使用缩略图');
  const thumbs = Array.from(app.matchAll(/thumb: '(assets\/walls\/thumbs\/[^']+)'/g), (m) => m[1]);
  assert.ok(thumbs.length === 5, 'Vibe 氛围缩略图应为 5 张，实际 ' + thumbs.length);
  assert.ok(app.includes('thumb: `assets/walls/thumbs/g${k}.jpg`')
    && app.includes('thumb: `assets/walls/thumbs/p${k}.jpg`'), '动漫 / 摄影组未接入缩略图');
  thumbs.forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), '缺少缩略图 ' + p));
  const dir = path.join(ROOT, 'assets/walls/thumbs');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg'));
  assert.ok(files.length === 26, '缩略图文件应为 26 张，实际 ' + files.length);
});
check('v2.0.2：长按壁纸进裁剪编辑，参数化裁剪 + 原图始终保留', () => {
  const app = read('app.js'), html = read('index.html'), css = read('style.css');
  assert.ok(app.includes('bgCrops: {}'), '设置里缺少裁剪参数表');
  assert.ok(app.includes('function bgCropOf(') && app.includes('function applyCropStyle(')
    && app.includes('function refreshBgCrop('), '参数化裁剪的核心函数不全');
  assert.ok(app.includes('applyCropStyle(elBg, url, bgCropOf(state.settings.bg))'),
    '主背景未应用裁剪参数（改裁剪框不会即时生效）');
  assert.ok(app.includes('function openBgEditor(') && app.includes('openBgEditor(b)'),
    '长按壁纸未接入裁剪编辑');
  assert.ok(app.includes('mode: \'edit\'') && app.includes('longFired'), '缺少编辑态或长按判定');
  assert.ok(app.includes('function cropRect()') && !app.includes('function cropOutput()'),
    '裁剪结果仍被烘焙成新图片，原图无法恢复');
  assert.ok(app.includes('compressImage(st.file)'), '上传未保存完整原图');
  assert.ok(app.includes('delete state.settings.bgCrops[id]'), '缺少恢复原图逻辑');
  assert.ok(html.includes('id="cropRestore"') && html.includes('id="cropNote"'), '恢复原图按钮 / 提示缺失');
  assert.ok(css.includes('.cropNote.show') && css.includes('#cropRestore { margin-right: auto }'),
    '裁剪浮窗新样式缺失');
});

check('v2.1.0：跟随系统的深浅色（面板 / 引导 / 词云线稿）', () => {
  const html = read('index.html'), css = read('style.css');
  const intro = read('intro.js'), tour = read('tour.js');
  assert.ok(html.includes("setAttribute('data-theme'") && html.includes('prefers-color-scheme: light'),
    'index.html 未在样式之前写入 data-theme');
  assert.ok(html.indexOf("setAttribute('data-theme'") < html.indexOf('style.css?v='),
    'data-theme 必须写在 <link rel=stylesheet> 之前，否则会闪一帧');
  assert.ok(html.includes("new CustomEvent('study:theme')"), '系统切换主题时未派发事件');
  assert.ok(css.includes('html[data-theme="light"] {') && css.includes('--panel-bg: rgba(255, 255, 255, .78)'),
    '浅色主题的面板变量未定义');
  ['#bgDetailBox', '.datePickerPopover', '#ambientPanel', '.todoPanel', '#modeBar', '.timerBtn']
    .forEach((sel) => {
      assert.ok(css.includes('html[data-theme="light"] ' + sel), '浅色主题未覆盖 ' + sel);
    });
  assert.ok(css.includes('html[data-theme="dark"] #onboard'), '引导页未做深色底');
  assert.ok(intro.includes('var PAL =') && intro.includes('function prefDark()'),
    '词云未接深浅色调色板');
  assert.ok(tour.includes('function usePalette()'), '功能页未接深浅色调色板');
  assert.ok(intro.includes("addEventListener('study:theme'") && tour.includes("addEventListener('study:theme'"),
    '主题切换后画布没有重绘入口');
});

check('v2.1.0：壁纸切换不再跳图 / 失败保留原图', () => {
  const app = read('app.js'), html = read('index.html'), css = read('style.css');
  assert.ok(html.includes('id="bgPrev"'), '缺少壁纸淡出过渡层');
  assert.ok(css.includes('#bgPrev {'), '过渡层样式缺失');
  assert.ok(app.includes('let _bgGen = 0;') && app.includes('if (gen !== _bgGen) return;'),
    '壁纸加载缺少世代号校验，慢回调会覆盖新壁纸');
  assert.ok(app.includes('function loadBgImage(') && app.includes('(attempt || 0) < 2'),
    '壁纸加载失败没有重试');
  assert.ok(app.includes('壁纸加载失败，保留当前壁纸') && !app.includes("state.settings.bg = 'black';\n        saveSettings();\n      }\n      applyBg();"),
    '加载失败仍会回退成纯黑');
  assert.ok(app.includes('function bgCrossfade('), '壁纸切换不是淡入淡出');
});

check('v2.1.0：二级浮窗动画 + 触摸端 hover + 音量按钮亮度', () => {
  const css = read('style.css'), app = read('app.js');
  assert.ok(css.includes('#fontDetail, #bgDetail, #cropModal {') && css.includes('visibility: hidden'),
    '二级浮窗仍是 display:none ↔ flex，无法过渡');
  assert.ok(css.includes('#settings.secondary #settingsBox'), '打开二级界面时一级没有退后');
  assert.ok(app.includes('function setSecondary('), '缺少一级退后的开关');
  assert.ok(css.includes('.sTabPane.active { animation: paneIn'), '分类切换没有淡入');
  assert.ok(css.includes('@media (hover: none)') && css.includes('#mottoWrap:hover #mottoText { background: none'),
    '触摸端仍会留下名句的 hover 框');
  assert.ok(/@media \(hover: none\)[\s\S]*#ambientBtn:hover \{ transform: none/.test(css),
    '触摸端音量按钮仍会保持悬停态');
  assert.ok(css.includes('#ambientBtn.playing {\n  opacity: .82;'), '播放态音量按钮仍然过亮');
});

check('v2.1.0：词云分批构建 + 阶段衔接不跳帧', () => {
  const intro = read('intro.js');
  assert.ok(intro.includes('var cloudJob = null;') && intro.includes('function cloudStep('),
    '词云仍是一次性同步构建，进入动画会卡一下');
  assert.ok(intro.includes('if (cloudJob) cloudStep(7);'), '帧循环里没有补建词云');
  assert.ok(intro.includes('cloudBegin();          // 只建空壳'), 'start 仍在同步构建整屏词云');
  assert.ok(intro.includes('function renderFlow(t, tAbs)') && intro.includes('renderFlow(t - t1, t)'),
    '流动阶段仍用本幕内时间，进入流动会整体回跳一帧');
  assert.ok(intro.includes('function measure(text, size, weight, fam)') && intro.includes('var W100 = {}'),
    '量字未做 100px 参考缓存');
  assert.ok(intro.includes('function setFont(target, font)'), '缺少重复字体赋值拦截');
});

check('v2.1.0：新用户首帧不露时钟 + 词云分帧不卡帧', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js'), intro = read('intro.js');
  // 首帧：样式层先把主界面藏起来，引导显示时再撤
  assert.ok(html.includes("getItem('studySimOnboardSeen') !== '1'")
    && html.includes("classList.add('booting')"), 'index.html 未在首帧标记 booting');
  assert.ok(css.includes('html.booting body > *:not(#bg):not(#bgPrev):not(#vignette):not(#splash):not(#onboard)'),
    'booting 状态下主界面仍会显示');
  assert.ok(app.includes("document.documentElement.classList.remove('booting')"),
    '引导显示 / 关闭时未撤销 booting');
  assert.ok(!app.includes("setTimeout(showOnboard, 400)"), '仍在等 400ms 才显示引导（会先闪一下时钟）');
  assert.ok(intro.includes('if (!cv) { pendingPlay = o; return; }'),
    'intro 早于 init 被调用时不会补启动，引导会一直空着');
  // 词云：排版按小步推进 + 建好的带子淡入
  assert.ok(intro.includes('function bandBegin(') && intro.includes('function bandStep(')
    && intro.includes('function bandFinish('), '单条带未拆成可续的三步（单帧仍会卡住）');
  assert.ok(intro.includes('bandStep(j.build, 6)') && intro.includes('if (bandStep(j.build, 6))'),
    '帧循环没有按小步推进带子排版');
  assert.ok(intro.includes('var fade = clamp((now - b.born) / 320, 0, 1)'),
    '新带子没有淡入，会出现半条带子突然冒出');
  // 语言按词混排，不是一条带一种语言
  assert.ok(intro.includes('var LANG_W =') && intro.includes('function pickLang()')
    && intro.includes('var lg = pickLang();'), '词云仍按整条带定语言（整行英文 / 整行日文）');
});

check('v2.1.0：纯白壁纸（黑字）+ 浅色毛玻璃', () => {
  const app = read('app.js'), css = read('style.css');
  assert.ok(app.includes("id: 'white',             name: '默认·纯白'"), '壁纸列表里没有纯白');
  assert.ok(app.includes('function isSolidBg(url)'), '纯色壁纸没有统一判定');
  assert.ok(app.includes("url === 'white' ? '#ffffff' : '#0a0c10'"), '纯白底没有写进 applyBg');
  assert.ok(app.includes("setAttribute('data-wall', url === 'white' ? 'white' : '')"),
    '纯白壁纸没有给 <html> 打标记');
  assert.ok(css.includes('html[data-wall="white"] #time { color: #14202c; }'), '纯白底上时钟数字仍是白色');
  assert.ok(css.includes('html[data-wall="white"] #time.flip .tCell'), '纯白底上翻页框仍是深色');
  assert.ok(/html\[data-wall="white"\][\s\S]{0,400}#mottoText/.test(css), '纯白底上名句仍是浅色');
  // 浅色面板：半透 + backdrop-filter
  assert.ok(css.includes('--panel-blur: blur(30px) saturate(190%)'), '浅色面板没有加强毛玻璃');
  assert.ok(/html\[data-theme="light"\] #fontDetailBox[\s\S]{0,200}backdrop-filter/.test(css),
    '二级浮窗没有毛玻璃');
  assert.ok(css.includes('backdrop-filter: blur(30px) saturate(180%)')
    || css.includes('backdrop-filter: blur(30px) saturate(190%)'), '浮窗缺少模糊参数');
});

check('v2.1.0：欢迎页 = 学习静物插画（四件 / 堆叠层级 / 淡化配色 / 双竖排 / TRG 上书 / 3 秒自动进入）', () => {
  const html = read('index.html'), css = read('style.css'), intro = read('intro.js'), app = read('app.js');
  // 四件，绘制顺序 = 层级（从下往上：秒表垫底 → 书 → 计算器 → 铅笔）
  assert.ok(/var ART_ORDER = \['watch', 'standBook', 'calc', 'pencil'\]/.test(intro)
    && intro.includes('ART_DRAW[ART_ORDER[i]](k, g)'),
    '静物登记表不是四件或层级顺序不对');
  // 秒表垫底且再放大一档（直径 1.16R，被书与计算器盖住）
  assert.ok(intro.includes('watch: { w: 1.16, h: 1.16 }'), '秒表没有再放大 / 没有垫到最底层');
  // 本子与钢笔已删除，不留死代码
  assert.ok(!intro.includes('function drawNote(') && !intro.includes('function drawPen('),
    '本子 / 钢笔的绘制函数还留着');
  // 计算器向右倾（正角度）且比上一版更大
  assert.ok(intro.includes('calc: { w: 0.80, h: 1.04, rot: 0.13 }'), '计算器没有放大 / 向右倾');
  // 书放大到 1.55R
  assert.ok(intro.includes('standBook: { w: 1.11, h: 1.55 }'), '书没有放大到 1.55R');
  // 堆叠：色块必须是不透明实色，否则两件会穿透成一片交叉线
  assert.ok(intro.includes('function tint(hex, a)') && intro.includes("return 'rgb('"),
    'tint 仍返回半透明色（元素会互相穿透）');
  assert.ok(intro.includes('function shadowOn()') && intro.includes('shadowOn();'),
    '缺元素投影（没有「压在桌上」的层级感）');
  // 秒表：没有表冠 / 提环，盘面上也不再写 TRG
  assert.ok(!intro.includes('- r * 0.115, r * 0.105'), '秒表顶上还留着提环');
  assert.ok(!intro.includes('cw = r * 0.20'), '秒表顶上还留着表冠');
  assert.ok(!intro.includes('byp = y + r * 0.50'), '表盘上还画着 TRG');
  // TRG 写在书封第二道短横线上：鸿蒙细体、字号对齐底部提示语
  assert.ok(intro.includes("ctx.fillText(brand.charAt(bi), bxp, 67.1)"),
    'TRG 没有写到书封第二道短横线上');
  assert.ok(intro.includes('bs = 3.2')
    && intro.includes('"Intro Serif CN","Noto Serif SC"')
    && intro.includes("document.fonts.load('300 12px \"Intro Serif CN\"')"),
    'TRG 不是 Noto Serif 细体 / 字号没收敛 / 细体没有预加载');
  // 铅笔用圆角轮廓（肩部 / 笔尾不是直角）
  assert.ok(intro.includes('function roundedPoly(') && intro.includes('roundedPoly(pts, rad)'),
    '铅笔还是几段矩形拼的（边角太硬）');
  // 两列竖排
  assert.ok(intro.includes("var vtext = '自习世界'") && intro.includes("var htext = '欢迎来到'")
    && intro.includes('g.hTop + i * g.hgap') && intro.includes('g.vTop + i * g.vgap'),
    '「欢迎来到」/「自习世界」没有竖排');
  // 提示语两行：一行在图形下、一行在其下方
  assert.ok(intro.includes("spacedText('正在进入自习世界……'") && intro.includes("spacedText('稍后可在设置重新预览动画'")
    && intro.includes('g.hintY = g.textY + g.textSize * 1.95'), '提示语两行未排在同一列');
  assert.ok(!html.includes('class="obReplayHint"'), '角落里仍留着旧的提示小字');
  assert.ok(app.includes("document.addEventListener('study:welcome-done', closeOnboard)"),
    '欢迎页定格后未自动关闭引导');
  assert.ok(intro.includes('var HOLD_MS = 3000'), '欢迎页缺少 3 秒自动进入');
});

check('v2.1.0：首帧时序（先引导后主界面）而不是「被引导盖住」+ 音量键恒深色', () => {
  const css = read('style.css'), app = read('app.js');
  // 引导期间主界面整层不可见：intro 与 booting 同一套规则
  assert.ok(css.includes('html.intro body > *:not(#bg):not(#bgPrev):not(#vignette):not(#splash):not(#onboard)'),
    '引导打开时主界面仍然渲染在引导下面（会闪一下时钟）');
  assert.ok(css.includes('html.booting #onboard { opacity: 1;'), '首帧引导纸底不是一上来就不透明');
  assert.ok(app.includes("de.classList.add('intro')") && app.includes("classList.remove('booting', 'intro')"),
    '引导打开 / 关闭未切换 intro 层');
  assert.ok(css.includes('#onboard.obInstant'), '重看动画没有「直接不透明」的过渡开关');
  // 左下角音量键：字面量白色，不跟主题翻转
  assert.ok(/\/\* v2\.1\.0：左下角音量键不跟深浅色翻转[\s\S]{0,600}color: rgba\(255, 255, 255, \.70\)/.test(css),
    '音量键仍按主题翻转');
  assert.ok(!/html\[data-theme="light"\] #ambientBtn[^{]*\{[^}]*rgba\(255, 255, 255/.test(css),
    '浅色主题仍把音量键改成白底');
  assert.ok(!/html\[data-wall="white"\] #ambientBtn/.test(css), '纯白壁纸仍把音量键改成白底');
  assert.ok(!/#ambientBtn\.playing \{[\s\S]{0,160}var\(--white-85\)/.test(css), '播放态仍用会翻转的变量');
});

check('v2.1.0：终态静物用 flat-lay 场景参数（画面比例 92 / 桌面透视 100 / 接触阴影 90）', () => {
  const intro = read('intro.js');
  // 场景参数固定成定稿这一套，不再是实验页的滑块
  assert.ok(intro.includes('var SCENE = {') && intro.includes('scale: 92')
    && intro.includes('perspective: 100') && intro.includes('shadow: 90'),
    'SCENE 参数不是 scale 92 / perspective 100 / shadow 90');
  assert.ok(intro.includes('pencilAngle: 30'), '铅笔不是与竖直线夹 30°');
  assert.ok(intro.includes('clamp(SCENE.pencilAngle, 5, 60)'),
    '铅笔角仍按「与水平线夹角」在换算');
  // 接地阴影：整组底下那层椭圆软影
  assert.ok(intro.includes('function drawDeskShadow(g, k)') && intro.includes('drawDeskShadow(g, k);'),
    '缺接地阴影（物件会像贴在纸上）');
  // 投影方向跟光源走，不再写死向下
  assert.ok(intro.includes("var rad = (SCENE.light + 180) * Math.PI / 180"),
    '投影方向没有跟光源走');
  // 每件都有 rot / sy 通道（透视压缩用）
  ['b.rot || 0', 'w.rot || 0', 'c.rot || 0'].forEach((t) => {
    assert.ok(intro.includes(t), '静物缺旋转通道 ' + t);
  });
  assert.ok(intro.includes('ctx.scale(1, b.sy || 1)') && intro.includes('ctx.scale(1, c.sy || 1)'),
    '静物缺透视压缩通道');
});
