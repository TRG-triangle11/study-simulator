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
check('版本号为 2.6.0', () => assert.strictEqual(U.VERSION, '2.6.0'));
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
  assert.deepStrictEqual(order, ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'window-rain.js', 'intro.js', 'tour.js', 'pulse.js', 'tips.js', 'coach.js', 'ag-input.js', 'app.js', 'newyear.js']);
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
  const end = html.indexOf('id="tab-about"', start);   // 「关于」页垫在目标与待办之后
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

check('设置分五类：字体 / 外观 / 专注 / 待办 / 关于', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const tabs = ['appearance', 'backdrop', 'focus', 'date-todo', 'about'];
  tabs.forEach((t) => {
    assert.ok(html.includes('data-tab="' + t + '"'), '缺少分类 ' + t);
    assert.ok(html.includes('id="tab-' + t + '"'), '缺少分类面板 ' + t);
  });
  assert.strictEqual((html.match(/class="sTabBtn/g) || []).length, 5, '分类应为 5 个');
  // v1.11.9：统计分类整体移除
  assert.ok(!html.includes('data-tab="stats"') && !html.includes('id="tab-stats"'), '统计分类未移除');
  // 标签顺序与文案（2026-12-17 起按钮里是 图标 span + 文字备注 span）
  const labels = ['字体', '外观', '专注', '待办', '关于'];
  const got = [...html.matchAll(/class="sTabBtn[^"]*"[^>]*>[\s\S]*?<span class="sTabLabel">([^<]+)<\/span>/g)]
    .map((m) => m[1].replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ''));
  assert.deepStrictEqual(got, labels, '分类名称或顺序不对');
  // 选类栏图标：用户从候选页选定的五个矢量图标，emoji 全部撤掉
  const tabIcons = [...html.matchAll(/data-tab="[^"]+" role="tab"><span class="sTabIc" data-ic="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(tabIcons, ['tabFont', 'tabLook', 'tabFocus', 'tabTodo', 'tabAbout'],
    '选类栏图标未按选定方案替换');
  const tabIconUtil = read('util.js');
  tabIcons.forEach((n) => assert.ok(new RegExp('\\b' + n + ':\\s*\\{').test(tabIconUtil), '图标库缺少 ' + n));
  const tabsHtml = html.slice(html.indexOf('class="sTabs"'), html.indexOf('</div>', html.indexOf('class="sTabs"')));
  assert.ok(!/[🔣🎨🎯📓ℹ️]/.test(tabsHtml), '选类栏仍残留 emoji');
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
  /* v2.2.0：屏幕动态效果移到「显示日期栏」下面 */
  assert.ok(bgPane.indexOf('id="themeGroup"') < bgPane.indexOf('id="mottoGroup"')
    && bgPane.indexOf('id="mottoGroup"') < bgPane.indexOf('id="dateShowGroup"')
    && bgPane.indexOf('id="dateShowGroup"') < bgPane.indexOf('id="fxGroup"'), '外观页各块顺序不对');
  assert.ok(!bgPane.includes('>专注寄语<') && bgPane.includes('显示名句') && !html.includes('dateShowCols'), '寄语标题未去掉、未改成显示名句或日期仍保留两栏');
  assert.ok(bgPane.indexOf('id="swDate"') < bgPane.indexOf('id="dateSubRow"')
    && bgPane.indexOf('id="dateSubRow"') < bgPane.indexOf('id="dateSizeRange"')
    && bgPane.indexOf('id="dateSizeRange"') < bgPane.indexOf('id="dateSpacingRange"'), '日期显示内部顺序不对');
  assert.ok(html.includes('class="dateSliderRow"')
    && css.includes('.dateSliderRow {\n  position: relative;\n  display: flex; flex-direction: column; gap: var(--date-row-gap, 14px);\n  margin-top: 0;\n}')
    && css.includes('.dateSliderRow > .sGroup {\n  position: relative;\n  display: flex; align-items: center; gap: 14px; min-width: 0;\n}')
    && css.includes('.dateSliderRow > .sGroup > .sLabel {\n  flex: 0 0 auto; margin-bottom: 0; min-width: 5.8em; white-space: nowrap;\n}'),
    '日期字号 / 字间距未按「标签在左、进度条在右」单行排列');
  // 滑块数值只保留标题行右侧一处，不再有 <output> 重复显示
  assert.ok(!html.includes('<output') && !/<output/.test(css)
    && css.includes('.sLabel .val { color: var(--white-85); font-weight: 500; margin-left: auto }'), '滑块数值仍重复或未靠右');
  // 数值去掉单位（百分比保留）；日期字间距补回整数数值
  assert.ok(html.includes('id="dateSizeVal">22</span>') && html.includes('id="todoSizeVal">14</span>')
    && html.includes('id="sizeVal">120</span>') && html.includes('id="dateSpacingVal">22</span>'), '滑块数值单位未去掉或日期字间距缺少数值');
  assert.ok(!html.includes('class="sGroup wide" id="todoGroup"')
    && html.includes('class="sGroup wide" id="todoListGroup"'), '待办设置与待办内容未拆成上下两块');
  /* v2.3.0：空状态只有一套（横跨整张卡），两栏都空时才显出来 */
  assert.ok(html.includes('id="stTodoEmpty"') && !html.includes('id="stTodoEmptyL"')
    && app.includes("empty.classList.toggle('show'"), '待办空状态按钮缺失或仍分两套');
  assert.ok(css.includes('#tab-backdrop > #mottoGroup') && css.includes('#tab-backdrop > #dateShowGroup')
    && css.includes('grid-row: 4 }'), '寄语与日期显示未整宽独占一行');
  assert.ok(css.includes('#dateShowGroup .dateSub { flex-wrap: nowrap }'), '三个子开关未强制横排');
  // 日期字号 / 字间距：标签在左、滑条在右，单行不换行；字体入口「当前：xxx」居中
  assert.ok(css.includes('.dateSliderRow > .sGroup > .sLabel {\n  flex: 0 0 auto; margin-bottom: 0; min-width: 5.8em; white-space: nowrap;\n}')
    && css.includes('.dateSliderRow .sizeRow { flex: 1 1 auto; min-width: 0; }')
    && css.includes('#fontEntry .feCur { text-align: center; padding-right: 0; }'),
    '日期滑块标签 / 字体入口当前字体未按要求对齐');
  // 「屏幕效果」「日期显示」两张卡去掉标题，只留内容
  ['fxGroup', 'dateShowGroup'].forEach((id) => {
    assert.ok(!new RegExp('<div class="sGroup[^"]*" id="' + id + '">\\s*<div class="sLabel"').test(html), id + ' 的标题未删除');
  });
  const focusPaneNow = html.slice(html.indexOf('id="tab-focus"'), html.indexOf('id="tab-date-todo"'));
  assert.ok(!focusPaneNow.includes('id="mottoGroup"'), '专注寄语仍在番茄钟页');
  const todoPane = html.slice(html.indexOf('id="tab-date-todo"'), html.indexOf('id="tab-about"'));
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
  assert.ok(!css.includes('max-width: 560px'), '还留着手机竖屏的面板规则');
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
  /* 三列框高一致靠同一圈内边距（数字 + 上下箭头带）；不用 min-height 兜底，
     否则开始计时后那圈空白继续占位、框缩不回去 */
  assert.ok(css.includes('html.pomo-idle #time.flip[data-mode="pomodoro"] .sec-wrap .tCell,'),
    '未开始时秒列框没有跟另外两列同一圈内边距（三列框高不一致）');
  assert.ok(!/#time\[data-mode="pomodoro"\] \.tCell \{ min-height/.test(css),
    '还留着 min-height 兜底（开始计时后框缩不回去）');
  // 删除描述后收紧间距，统一走 --toggles-gap（PC 14px / 触控 12*ui-s）
  assert.ok(/\.sBody \{[\s\S]*?--toggles-gap: 14px;/.test(css)
    && css.includes('.toggles { display: flex; flex-direction: column; gap: var(--toggles-gap, 14px) }'), '开关行间距未统一');
  assert.ok(css.includes('.secBody.collapsed { max-height: 0; opacity: 0; pointer-events: none; }') &&
    css.includes('#secStyleGroup .toggles { flex: 1 1 auto; justify-content: center; }'), '秒数开关与按钮间距未收紧 / 未在卡内居中');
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
  // 预览框按字号分三档高度（48–96 → 92 / 97–160 → 128 / 161–200 → 164）并带平滑过渡
  const pvRule = (css.match(/\n\.clockPreview \{[\s\S]*?\n\}/) || [])[0] || '';
  assert.ok(/height: 128px;/.test(pvRule) && /transition: height/.test(pvRule) && !/min-height/.test(pvRule), '时钟预览框应为 128px 默认档高并带平滑过渡');
  assert.ok(css.includes('.clockPreview.tier-sm { height: 92px; }') && css.includes('.clockPreview.tier-lg { height: 164px; }'), '时钟预览框缺少小档 / 大档高度规则');
  // 预览字号跟主时钟一样到 200（最大 110px），不再在 160 提前封顶；也不写内联 minHeight
  const rcp = app.slice(app.indexOf('function renderClockPreview'), app.indexOf('function applyClockSize'));
  assert.ok(/U\.clamp\(state\.settings\.size, 48, 200, 120\)/.test(rcp) && /U\.clamp\(px \* 0\.55, 22, 110\)/.test(rcp) &&
    rcp.includes("box.classList.toggle('tier-sm', px <= 96)") &&
    rcp.includes("box.classList.toggle('tier-lg', px > 160)"), '时钟预览字号范围或高度分档切换缺失');
  assert.ok(!/minHeight/.test(rcp), '时钟预览仍在按字号改框高');
  assert.ok(/fitToWidth\(elTime, U\.clamp\(state\.settings\.size, 48, 200, 120\), 30\)/.test(app), '主时钟字号范围被误改（应仍可到 200）');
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
  // 标题只有「设置」二字；v2.4.2（辰笺）起面板左下角版本号与右下角署名已删，集中进「关于」页
  assert.ok(/<div class="sTitle">\s*<h2>设置<\/h2>\s*<\/div>/.test(html), '标题行仍带版本号');
  assert.ok(!html.includes('id="verText"') && !html.includes('class="ver"'), '面板左下角仍残留版本号');
  assert.ok(!html.includes('class="credit"'), '面板右下角仍残留作者署名');
  assert.ok(!/\.ver \{|\.credit \{/.test(css), '版本号 / 署名的旧样式仍在');
  assert.ok(html.includes('id="tab-about"') && html.includes('id="aboutVer"'), '缺少关于页或版本号钩子');
  assert.ok(app.includes("$('#aboutVer')") && !app.includes("$('#verText')"), '版本号未同步到关于页');
  // v1.12.0：标题绝对居中；搜索默认圆钮、点开展开长条；占位符只留「搜索」二字
  assert.ok(/\.sTitle \{\n  position: absolute; left: 50%; top: 50%; transform: translate\(-50%, -50%\)( scale\(1\))?;/.test(css), '「设置」未相对面板居中');
  assert.ok(/\.sSearch \{\n  position: absolute; left: 0; top: 50%; z-index: 3;/.test(css), '搜索未钉在底栏左侧');
  assert.ok(/width: var\(--side, 42px\); height: var\(--side, 42px\)/.test(css), '搜索圆钮未与选类按钮同径（42px）');
  assert.ok(/border: \.5px solid rgba\(255, 255, 255, \.17\); border-radius: 999px;/.test(css), '圆钮边框/圆角缺失（应与底栏同一套液态玻璃）');
  assert.ok(/\.sSearch\.expanded \{\n  left: 0; width: var\(--dock-w\);/.test(css), '搜索展开未占满底栏宽度（--dock-w）');
  assert.ok(html.includes('class="sSearchLabel">搜索</span>'), '搜索圆钮缺少悬停文字「搜索」');
  assert.ok(html.includes('id="sSearchToggle"') && html.includes('class="sSearchToggle"'), '缺少搜索圆钮按钮');
  assert.ok(app.includes("toggle.addEventListener('click', () =>"), '圆钮未接展开事件');
  assert.ok(app.includes("wrap.classList.remove('expanded')"), '重置时未收回圆钮');
  assert.ok(css.includes('.sDock {') && /width: var\(--dock-w\); height: var\(--dock-h\);/.test(css), '底栏舞台未按 --dock-w / --dock-h 定宽定高');
  assert.ok(/id="settingsSearch" placeholder="搜索"/.test(html), '搜索占位符仍带举例文字');
  // 底栏顺序：（搜索）（五个一起的）（引导）—— 搜索在选类胶囊左侧、引导在右侧
  const dock = html.indexOf('class="sDock"');
  const search = html.indexOf('class="sSearch"');
  const tabs = html.indexOf('class="sTabs"');
  const guide = html.indexOf('class="sGuide"');
  assert.ok(dock > -1 && search > dock && tabs > search && guide > tabs, '底栏顺序应为 搜索 / 选类胶囊 / 引导');
  assert.ok(html.includes('id="obReopen" aria-label="重看引导"'), '引导圆钮缺失或位置不对');
  assert.ok(html.includes('class="sGuideIc" data-ic="guide"'), '引导按钮缺少图标');
  assert.ok(html.includes('class="sGuideLabel">引导</span>'), '引导按钮缺少悬停文字');
  assert.ok(html.includes('class="sMain"'), '缺少内容容器 sMain');
  assert.ok(html.indexOf('id="sSearchResults"') > html.indexOf('id="sBody"'), '结果层未覆盖在内容区');
  // 图标改为矢量 SVG，避免字形基线偏移
  assert.ok(/<svg class="sSearchIcon"/.test(html), '搜索图标不是 SVG');
  // 搜索 38px 圆钮（与选类按钮同径）、展开占满底栏宽度
  assert.ok(/\.sSearch \{[\s\S]*?width: var\(--side, 42px\)/.test(css), '搜索圆钮宽度不对');
  assert.ok(/\.sSearch\.expanded \{[\s\S]*?width: var\(--dock-w\)/.test(css), '搜索展开宽度不对');
  assert.ok(/\.sGuide \{[\s\S]*?white-space: nowrap/.test(css), '引导圆钮可能被挤压换行');
  assert.ok(/\.sSearchResults \{[\s\S]*?position: absolute; top: 12px; left: 12px; right: 12px;/.test(css), '结果层未绝对定位覆盖');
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
  /* v2.7.0：命中闪光框要比元素外扩一圈才框得住 —— 画在面板外的固定层上，
     逐帧跟着目标对位（.sBody 会把它裁掉，且结果行是平滑滚进视野的） */
  assert.ok(app.includes("hitRing.id = 'searchHitRing'"), '命中闪光还是画在元素自身上（会被 .sBody 裁掉）');
  assert.ok(app.includes('const PAD = 4;') && app.includes('r.left - PAD'), '命中框没有比元素外扩');
  assert.ok(app.includes('requestAnimationFrame(() => follow('), '命中框没有跟着滚动逐帧对位');
  assert.ok(css.includes('#searchHitRing') && css.includes('z-index: 11'), '命中框样式缺失或被设置面板压住');
  assert.ok(!css.includes('.searchHit {'), '旧的 inset 描边方案还在');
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

  /* v2.4.0：雨滴改回 raindrop-fx（WebGL2）。v2.2.0 曾换成自绘 canvas 2D，
     用户比较后认为二代的物理观感更好，于是恢复；库文件重新变成必需资源。 */
  const vendor = read('assets/vendor/raindrop-fx.min.js');
  assert.ok(fx.includes('assets/vendor/raindrop-fx.min.js'), '窗户雨滴没有引用 raindrop-fx');
  assert.ok(fx.includes('RaindropFX'), '没有用 RaindropFX 实例化');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/vendor/raindrop-fx.min.js')), '第三方库文件缺失');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/vendor/LICENSE-raindrop-fx.txt')), '第三方许可证缺失');
  /* 本地改造：不跳过背景合成的话，这层会画成不透明，把时钟整个盖住 */
  assert.ok(vendor.includes('__overlay'), 'vendor 库的透明层改造丢了（会盖住时钟）');
  assert.ok(fx.includes('o.__overlay = true'), '没有打开透明层开关');
  /* 懒加载：不用这个特效的人不该付这 180KB */
  assert.ok(/function loadLib\(\)[\s\S]{0,400}document\.createElement\('script'\)/.test(fx),
    '库不是按需注入的（会在首屏就下载）');
  assert.ok(fx.includes('libSrc()') && fx.includes("'?v=' + v"), '库地址没带版本号（SW 会读到旧缓存）');
  const swSrc = read('sw.js');
  const shellBlock = (swSrc.match(/const SHELL = \[[\s\S]*?\];/) || [''])[0];
  assert.ok(!shellBlock.includes('raindrop-fx'), 'raindrop-fx 进了 SW 外壳（等于人人必下）');
  assert.ok(fx.includes("getContext('webgl2')"), '缺少 WebGL2 能力检测');
  assert.ok(fx.includes('WEBGL_lose_context'), '探测完没有释放 WebGL 上下文');
  assert.ok(fx.includes('visibilitychange'), '缺少后台暂停');
  assert.ok(fx.includes('devicePixelRatio'), '缺少高分屏适配');
  assert.ok(fx.includes('dprCap'), '缺少 DPR 上限（移动端会烫）');
  /* 壁纸裁切：v2.4.0 补的，缺了裁切过的壁纸在雨滴里会错位 */
  assert.ok(fx.includes('backdropCrop') && fx.includes('crop.x + crop.w / 2'),
    '折射底图没有跟壁纸裁切对齐');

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
  assert.ok(css.includes('#topHotzone'), '缺少触摸顶部热区样式');
  assert.ok(app.includes("id = 'topHotzone'"), '触摸顶部热区未创建');
  /* v2.4.2：底边全屏热区删掉了 —— 右下角图标按钮常驻，隐形热区只会误触 */
  assert.ok(!css.includes('#fsHotzone') && !app.includes("id = 'fsHotzone'"), '底边全屏热区还在（已不需要）');
  assert.ok(app.includes('document.addEventListener(\'mousemove\''), '桌面鼠标感应被误删');
  assert.ok(!/@media \(hover: none\) \{\s*body:not\([^)]*\) #modeBar/.test(css), '触摸端模式栏仍强制常显');

  // 待办设置化：列表 / 唯一添加入口 / 统一新增弹窗
  assert.ok(html.includes('id="stTodoListL"') && html.includes('id="stTodoListR"'), '缺少设置内左右两栏待办');
  /* v2.3.0：取消左右双独立添加入口 —— 只剩一个「添加待办」按钮 + 一个弹窗 */
  assert.ok(html.includes('id="stTodoAddOpen"') && html.includes('id="todoAddBox"')
    && html.includes('id="todoAddSideOpts"'), '缺少统一待办新增入口 / 弹窗');
  assert.ok(!html.includes('class="stTodoAddBtn"') && !html.includes('id="stTodoInputL"')
    && !html.includes('id="stTodoInputR"'), '左右两栏的独立输入框仍未移除');
  assert.ok(html.includes('id="todoSizeRange"') && html.includes('id="todoOpacityRange"'), '字号/透明度设置丢失');
  /* v2.2.0：取消「显示区域」，左右两栏各自独立、都显示 */
  assert.ok(!html.includes('id="todoSideOpts"') && app.includes("['L', 'R'].forEach((side) =>")
    && !app.includes('settings.todoSide'), '待办左右分区逻辑未生效');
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
  // 补充字形分片：主分片（1304 字）缺「辰笺款党」，用同族同字重 + unicode-range 追加官方完整字体裁出的字形
  [['bold', 'U+7B3A, U+8FB0'], ['regular', 'U+515A, U+6B3E']].forEach(([w, range]) => {
    const f = 'assets/fonts/harmonyos-sans-sc-' + w + '-extra.woff2';
    assert.ok(fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).size < 4096,
      f + ' 缺失或过大（应只有约 1KB）');
    assert.ok(css.includes('harmonyos-sans-sc-' + w + '-extra.woff2?v=') &&
      new RegExp("font-weight: " + (w === 'bold' ? 700 : 400) + ";[^}]*unicode-range: " + range.replace(/\+/g, '\\+')).test(css),
      '缺少 ' + w + ' 补充分片声明（同族同字重 + unicode-range）');
    assert.ok(sw.includes("'./assets/fonts/harmonyos-sans-sc-" + w + "-extra.woff2?v=fonts1'"),
      'SW 预缓存缺 ' + w + ' 补充分片');
  });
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
  // 全屏按钮：右下角圆形图标按钮（桌面与触控共用一颗，v2.4.2 起）
  assert.ok(/id="fsBtn"[^>]*aria-label="全屏显示"/.test(html) && html.includes('icoExpand'),
    '缺少右下角圆形全屏按钮');
  assert.ok(!html.includes('id="fsRoundBtn"'), '旧的触摸端圆形按钮还留着（已合并）');
  assert.ok(css.includes('#fsBtn.on .icoCompress'), '全屏态图标切换缺失');
  assert.ok(css.includes('right: calc(28px + var(--safe-right))'), '全屏按钮没有贴右下角');
  assert.ok(app.includes('fsBtn.classList.toggle(\'on\', on)'), '全屏按钮状态未联动');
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
  assert.ok(css.includes('.splitGrid .dualSliders { position: relative; flex-direction: column'), '左列滑块未依次竖排');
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
  assert.ok(!/#mottoWrap \{ display: none !important/.test(css), '还留着矮屏隐藏名句的规则');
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
  assert.ok(css.includes('--clock-lift: 0px'), '缺少可微调的居中修正量');
  assert.ok(css.includes('calc(var(--safe-bottom) + var(--clock-lift, 0px) * 2)'), '安全区规则会覆盖居中修正');
  // 版本已同步
  assert.strictEqual(U.VERSION, '2.6.0', '版本号未同步');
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
  assert.ok(!css.includes('body.segFont { --clock-lift'),
    '日期已脱离文档流，数码管不该再有独立的居中补偿');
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
check('v1.10.0：定稿壁纸已下线 + 网页无占位 + 壁纸目录不留孤儿', () => {
  const app = read('app.js');
  const css = read('style.css');
  /* v2.4.0：书桌·黄昏 / 窗前·碧绿田野 这两张定稿已从列表移除，文件也一并删掉
     （629KB 死重量）。留着「不许再回来」的反向断言，防止以后又误接回去。 */
  ['assets/desk_sunset_real.jpg', 'assets/desk_field_day.jpg'].forEach((p) => {
    assert.ok(!fs.existsSync(path.join(ROOT, p)), '已下线的定稿壁纸又回到仓库: ' + p);
  });
  assert.ok(!app.includes("id: 'desk_sunset_real'") && !app.includes("id: 'desk_field_day'"), '两张定稿壁纸仍在列表');
  assert.ok(!/\.bgCard\.off/.test(css), '占位卡片样式未清理');
  /* v2.4.0：待做清单已删除（用户不要这份文件），列表外的图也不许出现在 assets/ 里 */
  assert.ok(!fs.existsSync(path.join(ROOT, '待做壁纸清单.md')), '待做壁纸清单已删除，不该再出现');

  /* 壁纸目录里不许有「列表之外的图」：主图与缩略图都要能对上 DEFAULT_BGS 的生成规则 */
  const used = new Set();
  [...app.matchAll(/url: '(assets\/[^']+\.jpg)'/g)].forEach((m) => used.add(m[1]));
  [...app.matchAll(/thumb: '(assets\/[^']+)'/g)].forEach((m) => used.add(m[1]));
  const ghibli = Number((/const GHIBLI_COUNT = (\d+)/.exec(app) || [])[1] || 0);
  assert.ok(ghibli > 0, 'GHIBLI_COUNT 丢了');
  for (let i = 1; i <= ghibli; i++) {
    const k = String(i).padStart(2, '0');
    used.add('assets/walls/ghibli/g' + k + '.jpg');
    used.add('assets/walls/thumbs/g' + k + '.jpg');
  }
  const photoN = (app.match(/\['\d\d', '[^']+'\]/g) || []).length;
  for (let i = 1; i <= photoN; i++) {
    const k = String(i).padStart(2, '0');
    used.add('assets/walls/photo/p' + k + '.jpg');
    used.add('assets/walls/thumbs/p' + k + '.jpg');
  }
  const orphans = [];
  const scan = (dir) => {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).filter((n) => /\.(jpg|jpeg|png)$/i.test(n))
      .forEach((n) => { const p = dir + '/' + n; if (!used.has(p)) orphans.push(p); });
  };
  ['assets', 'assets/walls/ghibli', 'assets/walls/photo', 'assets/walls/thumbs'].forEach(scan);
  assert.deepStrictEqual(orphans, [], '有壁纸没有被列表引用：' + orphans.join(', '));
  [...used].forEach((p) => assert.ok(fs.existsSync(path.join(ROOT, p)), '列表里的壁纸文件缺失: ' + p));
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
  assert.ok(rain.includes('setBackdrop: function (url, dim, blur, crop)'), '窗户雨滴底图未同步模糊');
  assert.strictEqual(U.toPinyin('背景模糊度'), 'beijingmohudu', '新设置文案拼音索引缺失');
  assert.strictEqual(U.VERSION, '2.6.0', '版本号未同步');
});
check('1.2 历史快照已移除（代码在 git 历史里）', () => {
  /* v2.4.0：项目约定「后续版本用 git tag，不再复制物理快照目录」。
     v1.2 的完整代码在首个提交 1e723c2 里，删掉 17MB 快照不影响回退能力。 */
  assert.ok(!fs.existsSync(path.join(ROOT, 'history')), 'history/ 物理快照又回来了（应改用 git 历史）');
});

console.log('\n[4] 初始化链路（最小 DOM 环境）');

function makeEl(tag) {
  const classes = new Set();
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    id: '', className: '', textContent: '', value: '', checked: false,
    title: '', dataset: {}, children: [],
    style: { setProperty() {}, getPropertyValue() { return ''; }, removeProperty() {} },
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
  assert.ok(css.includes('#tab-backdrop > #dimGroup > .sLabel'), '暗化 / 模糊标签样式缺失');
  assert.ok(css.includes('aspect-ratio: 16 / 9'), '壁纸预览未锁定 16:9');
  assert.ok(html.includes('class="sizeRow vRange"'), '滑块容器未改为竖排');
});

check('v2.7.0：引导「先演一遍再交给你」（入场 / 收起 / 点击缩放 / 小高亮框）', () => {
  const html = read('index.html'), css = read('style.css'), coach = read('coach.js');

  /* 1) 指针从屏幕角落入场，每一步演完自动淡出（不再停在那儿） */
  assert.ok(coach.includes('function cornerPos(name)') && /enter:\s*'br'/.test(coach),
    '指针没有从屏幕角落入场');
  assert.ok(/function placeCursor\(x, y\)/.test(coach) && coach.includes("transitionDuration = '0ms'"),
    '入场就位不是瞬移（会从上一个位置拉一条长线）');
  assert.ok(coach.includes('function enterHandoff()') && coach.includes('hideCursor();'),
    '每一步演完没有收起指针');
  /* 演完 → 提示卡补「试试吧！」并挪到右下角，点继续才回原位 */
  assert.ok(coach.includes('function placeTipCorner()') && coach.includes('function setTry(on)') && coach.includes('setTry(handoff)'),
    '演完没有把提示卡交到右下角 / 没有亮出「试试吧」胶囊');
  assert.ok(coach.includes('var handoff = false;'), '缺少「演完交给用户」的状态');

  /* 2) 点击的缩放动画要看得出来 */
  assert.ok(css.includes('@keyframes coachTap') && css.includes('transform: scale(.70)'),
    '点击缩放动画太弱或没有');

  /* 3) 待办是一整段连着演（左上 → 右上），编号仍是第 3 步 */
  assert.ok((coach.match(/no: 3,/g) || []).length === 1, '待办又被拆成左右两个子步了');
  assert.ok(coach.includes('var TOTAL = 5;') && coach.includes("step.no + ' / ' + TOTAL"),
    '编号会顶成 3 / 6');

  /* 4) 弹窗打开时高亮框让开、提示卡保留 */
  assert.ok(coach.includes('function setSpot(on)') && coach.includes('spotOff: true'),
    '点开弹窗时高亮框没有让开');
  assert.ok(coach.includes('function placeTipClearOfDialog()'), '提示卡会压在弹窗底下');

  /* 5) 白噪音：先只圈圆按钮 → 点开后框才放大到浮窗 → 五个预设各来一个小框 */
  assert.ok(coach.includes("radius: '50%'"), '音量键的高亮框不是圆的');
  assert.ok(coach.includes('if (demoOn && panelOpen && step.demoSel)'),
    '浮窗还没点开就把框放大到浮窗了');
  assert.ok(coach.includes('function setChips(list)') && html.includes('id="coachChips"'),
    '缺少浮窗里的小高亮框');
  assert.ok(css.includes('#coachChips') && css.includes('.coachChip'), '小高亮框没有样式');
  assert.ok(css.includes('z-index: 16'), '小高亮框被浮窗压住了（浮窗是 15）');
  assert.ok(coach.includes("click: '#ambMasterToggle'"), '总开关的点击没落在真的 checkbox 上');

  /* 6) 全屏后按钮会变宽变位，指针和框要跟着重落。
        全屏那一瞬视口尺寸还没落定，只量一次会停在旧位置 → 连补三拍 */
  assert.ok(coach.includes('function onViewportChange()') && coach.includes("addEventListener('fullscreenchange'"),
    '全屏后没有重新对位');
  assert.ok(coach.includes('[0, 120, 360].forEach') && coach.includes('function onViewportSettle()'),
    '全屏后只量了一次（框会停在旧位置）');

  /* 7) 顺手修的真 bug：#todoAddBox 原来嵌在 #settings 里，主界面调出来是隐形的 */
  const iBox = html.indexOf('id="todoAddBox"'), iSet = html.indexOf('</div> <!-- /settings -->');
  assert.ok(iSet > 0 && iSet < iBox, '#todoAddBox 还在 #settings 里面（关闭设置时主界面看不见弹窗）');
});

check('v2.4.0 收尾：引导交接 / 关闭直接消失 / 全屏按下态 / 无浅色', () => {
  const coach = read('coach.js'), css = read('style.css'), app = read('app.js');
  /* 演完 → 提示卡补「试试吧！」并挪到右下角，点继续才回原位 */
  assert.ok(coach.includes('function enterHandoff()') && coach.includes('function placeTipCorner()'),
    '演完没有把提示卡交到右下角');
  /* 「轮到你试试吧！」从正文里拿出来，单独一枚突出显示的胶囊（不混在 .coachText 里） */
  assert.ok(!coach.includes('（试试吧！）'), '「试试吧」不应再拼进正文文案');
  const htmlTry = read('index.html');
  assert.ok(/<div class="coachGo" id="coachGo" hidden>[\s\S]*?轮到你试试吧！/.test(htmlTry), '缺少独立的「轮到你试试吧！」提示胶囊');
  assert.ok(css.includes('.coachGo {') && css.includes('.coachGo[hidden] { display: none; }') && css.includes('@keyframes coachGoGlow'), '「试试吧」胶囊缺少突出显示的样式 / 发光动画');
  /* 关闭动作不再用指针：设置 / 弹窗 / 白噪音浮窗一律直接消失 */
  assert.ok(coach.includes('function closeSettingsDirect()') && coach.includes('function closeAmbientPanel()'),
    '关闭动作还是靠指针滑过去点');
  assert.ok(!/at:\s*'#todoAddClose'/.test(coach), '关弹窗还在用指针');
  assert.ok(!/at:\s*'#sClose'/.test(coach), '关设置还在用指针');
  /* 全屏按钮改成右下角圆形后不再需要 translateX 居中补丁 */
  assert.ok(!css.includes('translateX(-50%) scale(.97)'),
    '全屏按钮还带着旧的居中补丁（已不需要）');
  assert.ok(css.includes('#fsBtn:active,'), '全屏按钮没有统一的按下反馈');
  /* 设置打开时不再把主界面藏起来（用户明确不要这个效果） */
  assert.ok(!css.includes('data-settings-open') && !app.includes('data-settings-open'),
    '设置打开时又把主界面藏起来了');
  /* 壁纸卡片也走同一套渐变样式 */
  assert.ok(app.includes('solidBgStyle(b.url)'), '壁纸卡片没走渐变样式');
});

check('所有 JS 文件语法可解析', () => {
  /* v2.3.0：把 pulse.js / coach.js / window-rain.js / intro.js / tour.js 也纳进来，
     之前只校验 6 个老文件，新脚本语法错了这里发现不了 */
  ['util.js', 'db.js', 'sound.js', 'ambient.js', 'particles.js', 'window-rain.js',
    'intro.js', 'tour.js', 'pulse.js', 'coach.js', 'app.js'].forEach((f) => {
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
  assert.ok(css.includes('font-size: 0; line-height: 1.2;'), '完整名未隐藏（会与短名重复显示）');
  /* 胶囊中心 = 卡片中心 - 9px（vBody 居中时下方还有数值一行），不再写死 76px：
     面板拉宽 / 卡片被网格拉伸后写死的 76px 会偏到胶囊上半截 */
  assert.ok(css.includes('order: 2; position: static; transform: none;') &&
    css.includes('.vThumbVal {') &&
    app.includes("el.id === 'dimRange' || el.id === 'blurRange'"), '暗化/模糊标签下移或圆钮内百分比未配置');
  // 胶囊：宽 40 / 高 122 / 圆角 20；实心白圆钮
  assert.ok(/\.vRange \{\n  position: relative; flex: 0 0 auto;\n  height: 122px; width: 40px/.test(css), '胶囊尺寸不对');
  assert.ok(css.includes('border-radius: 20px;'), '胶囊圆角缺失');
  assert.ok(css.includes('width: 32px; height: 32px; margin-top: 0; border-radius: 50%;') &&
    css.includes('#ffffff 0%, #eaf7f0 68%, #cde9db 100%') &&
    css.includes('.vRange input[type=range]::-webkit-slider-runnable-track') &&
    css.includes('::-webkit-slider-thumb'), '竖滑块卡边内嵌胶囊 + 实心白色按钮缺失');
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
  // 作者署名：v2.4.2（辰笺）起设置右下角那一行已删，作者信息移到「设置 → 关于」；引导页底部保留
  assert.ok(!html.includes('class="credit"'), '设置右下角仍残留署名');
  assert.ok(html.includes('id="tab-about"') && html.includes('class="abAuthorName"') && html.includes('TRG'),
    '关于页缺作者信息');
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
  assert.ok(css.includes('font-size: 13px; font-weight: 500;'), '竖滑块底部标注字重缺失');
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
  assert.ok(/var target = base \* st\.lineScale \* rand\(1\.9, 4\.4\)/.test(intro)
    && intro.includes('clamp(target / Math.max(1, tw0), 0.62, 1.72)'),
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
  assert.ok(tour.includes('var PAL =') && tour.includes('var P = PAL.light;')
    && tour.includes('function usePalette()'), '功能页没有跟随系统深浅色的调色板');
  assert.ok(css.includes('.tourText.pos-tl') && css.includes('.tourText.pos-bl') && css.includes('.tourText.pos-tr'),
    '缺自由搭配的版式');
  assert.ok(css.includes('#onboard.touring .obWelcome'), '进入功能页后开场文字未让位');
  /* v2.1.0：欢迎页没有按钮，定格 3 秒自动进主界面 */
  assert.ok(app.includes("addEventListener('study:welcome-done'") && app.includes('closeOnboard();'),
    '欢迎页定格后未自动关闭引导');
  assert.ok(intro.includes('var HOLD_MIN = 1500, HOLD_MAX = 3000') && intro.includes("new CustomEvent('study:welcome-done')")
    && intro.includes('function readyToEnter()'), '欢迎页缺少「加载完成即进入」的自检');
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
  assert.ok(app.includes("btnLabel(timerSkipBtn, state.pomodoro.status === 'break' ? 'play' : 'skip',"),
    '跳过按钮未按阶段改名');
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

check('v2.2.0：二级浮窗统一走液态玻璃，缩略图缝隙不再发亮', () => {
  const css = read('style.css');
  for (const sel of ['#fontDetailBox {', '#bgDetailBox {', '#cropBox {']) {
    const i = css.indexOf(sel);
    assert.ok(i > 0, `缺少 ${sel}`);
    const block = css.slice(i, css.indexOf('}', i));
    assert.ok(block.includes('var(--glass-sheen), var(--glass-tint-panel)'),
      `${sel} 没有用液态玻璃配方`);
    assert.ok(block.includes('backdrop-filter: var(--glass-blur)'), `${sel} 没有毛玻璃模糊`);
    assert.ok(block.includes('var(--glass-edge)'), `${sel} 缺少玻璃内高光边`);
  }
  // 光晕是「玻璃直接压在白壁纸上」造成的；现在遮罩先压暗一层，缝隙里不会再有亮斑
  assert.ok(/#fontDetail\.show[\s\S]{0,300}background: rgba\(6, 10, 14, \.5[0-9]?\)/.test(css)
    || css.includes('background: rgba(6, 10, 14, .52)'), '二级浮窗下面没有压暗遮罩');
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
  assert.ok(css.includes('.dateSliderRow > .sGroup > .sLabel {\n  flex: 0 0 auto; margin-bottom: 0; min-width: 5.8em; white-space: nowrap;\n}')
    && css.includes('.dateSliderRow {\n  position: relative;\n  display: flex; flex-direction: column; gap: var(--date-row-gap, 14px);\n  margin-top: 0;\n}'),
    '日期字号 / 字间距未按统一行距排成「标签在左、滑条在右」两行');
});
check('日期卡滑块到底框线的间距与「粗细」那条一致', () => {
  const css = read('style.css');
  const standard = css.slice(css.indexOf('.sBody > .sTabPane > .sGroup {'), css.indexOf('.sBody > .sTabPane > .sGroup.wide'));
  assert.ok(standard.includes('padding: 12px 14px 13px'), '卡片默认内边距已变，需同步校核日期卡');
  /* 日期卡 / 屏幕效果 / 触控反馈都回到卡片默认内边距，不再各自加减几像素导致一宽一窄 */
  assert.ok(!css.includes('#tab-backdrop > #dateShowGroup { padding:')
    && !css.includes('#tab-backdrop > #fxGroup { padding:')
    && !css.includes('#tab-backdrop > #tapGroup  { grid-column: 1 / -1; grid-row: 5; padding:'),
    '日期卡 / 屏幕效果 / 触控反馈仍单独改内边距，与其它卡片一宽一窄');
});
check('v2.0.2：番茄钟「显示模式」整宽独占一行', () => {
  const html = read('index.html');
  assert.ok(/<div class="sGroup wide" id="modeSwitchGroup">/.test(html), '显示模式未加 wide，仍只占半行');
  /* 分组胶囊底按内容宽度（inline-flex），不能有内联 display:flex 把它撑满整行、右边空出一大段灰底 */
  assert.ok(/<div class="sideOpts">\s*<button class="sideOpt active" data-mode="clock">/.test(html) &&
    !/<div class="sideOpts"[^>]*style=/.test(html),
    '显示模式按钮组被内联 display:flex 撑满整行（右侧溢出一段空灰底）');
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

check('固定深色：浅色模式与切换已整体移除', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');
  const tour = read('tour.js');
  assert.ok(html.includes("setAttribute('data-theme', 'dark')"), 'index.html 没有固定深色');
  assert.ok(html.indexOf("setAttribute('data-theme', 'dark')") < html.indexOf('style.css?v='),
    'data-theme 必须写在 <link rel=stylesheet> 之前，否则会闪一帧');
  assert.ok(!html.includes('themeMode') && !html.includes('themeOpts') && !html.includes('深浅模式'),
    '设置里还留着深浅模式切换');
  assert.ok(!app.includes('themeMode') && !app.includes('studyTheme'), 'app.js 还留着主题切换逻辑');
  assert.ok(!css.includes('html[data-theme="light"]'), '样式表里还留着浅色规则');

  /* 引导页例外：词云 / 功能介绍 / 欢迎页跟着系统深浅色走 */
  assert.ok(css.includes('html[data-intro="dark"] #onboard'), '引导页的深色纸底丢了');
  assert.ok(css.includes('html[data-intro="dark"] .tourTitle'), '功能介绍页的深色文字丢了');
  assert.ok(html.includes("setAttribute('data-intro'"),
    'index.html 没有在首帧前写引导页配色（会闪一帧）');
  assert.ok(html.indexOf("setAttribute('data-intro'") < html.indexOf('style.css?v='),
    'data-intro 必须写在 <link rel=stylesheet> 之前');
  assert.ok(!css.includes('html[data-intro="light"] #onboard'),
    '浅色纸底应当是基础样式，不需要单独写一套');
  const intro = read('intro.js');
  assert.ok(intro.includes('function prefDark()') && intro.includes('function usePalette()')
    && intro.includes('function onTheme()'), '开场动画没有跟随系统深浅色');
  assert.ok(intro.includes("addEventListener('change', onTheme)"), '系统切换深浅色时没有重画');
  assert.ok(tour.includes("addEventListener('change', onTheme)"), '功能介绍页没有跟随系统切换');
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

check('程序画的彩色渐变壁纸（纯白已删）', () => {
  const app = read('app.js'), css = read('style.css');
  assert.ok(app.includes("id: 'aurora'"), '壁纸列表里没有彩色渐变');
  assert.ok(!app.includes("id: 'white'"), '纯白壁纸还在列表里');
  assert.ok(app.includes('const AURORA_BG = ['), '彩色渐变没有定义');
  assert.ok(/radial-gradient/.test(app) && /linear-gradient/.test(app), '彩色壁纸不是渐变');
  assert.ok(app.includes('function solidBgStyle(url)'), '纯色壁纸没有统一样式入口');
  assert.ok(app.includes("url === 'black' || url === 'aurora'"), '纯色壁纸判定没更新');
  assert.ok(!css.includes('data-wall'), '纯白壁纸的深墨样式还留着');
  assert.ok(css.includes('--glass-blur: blur(34px) saturate(200%)'), '浮窗缺少模糊参数');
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
  assert.ok(app.includes("addEventListener('study:welcome-done'") && app.includes('closeOnboard();'),
    '欢迎页定格后未自动关闭引导');
  assert.ok(intro.includes('var HOLD_MIN = 1500, HOLD_MAX = 3000') && intro.includes('readyToEnter()'),
    '欢迎页缺少「1.5s 起自检、3s 兜底」的过渡');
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

/* ================= v2.2.0 ================= */
check('v2.2.0：专注页 = 番茄钟 + 白噪音两个子栏目', () => {
  const html = read('index.html');
  const css = read('style.css');
  const pane = html.slice(html.indexOf('id="tab-focus"'), html.indexOf('id="tab-date-todo"'));
  assert.ok(pane.includes('id="pomodoroGroup"') && pane.includes('<span class="sectName">番茄钟</span>'),
    '番茄钟子栏目或缺副标题');
  assert.ok(pane.includes('id="swNoiseFeature"') && pane.includes('id="noiseBody"'),
    '白噪音子栏目结构缺失');
  assert.ok(/class="noiseBody collapsed"/.test(pane), '白噪音默认应只显示开关，内容先收起');
  assert.ok(pane.includes('id="setTrackList"') && pane.includes('id="setMasterVol"') && pane.includes('id="noisePlayBtn"'),
    '白噪音内容缺混音台 / 播放键');
  assert.ok(css.includes('.noiseBody.collapsed { max-height: 0'), '白噪音内容没有收起动画');
  assert.ok(css.includes('.sectHead {'), '子栏目副标题样式缺失');
  assert.ok(!html.includes('Web Audio 原生合成'), '仍保留「Web Audio 原生合成」描述文字');
  assert.ok(!html.includes('100% 离线可用'), '仍保留「100% 离线可用」描述文字');
  assert.ok(/<h3>白噪音<\/h3>/.test(html) && !html.includes('混音台'), '浮窗标题仍带「混音台」');
  assert.ok(!html.includes('（含水滴）') && !read('ambient.js').includes('含水滴'), '音轨名称仍带「（含水滴）」');
});

check('v2.2.0：白噪音功能开关与播放状态分离', () => {
  const amb = read('ambient.js'), app = read('app.js'), css = read('style.css');
  assert.ok(amb.includes('uiEnabled') && amb.includes('function setFeatureEnabled'),
    '白噪音缺独立的「功能启用」状态');
  assert.ok(/uiEnabled: false/.test(amb), '白噪音功能默认就是打开的');
  assert.ok(/if \(!usable\(\) && force !== false\) return false;/.test(amb) && amb.includes('function usable() { return state.uiEnabled || demoBypass; }'),
    '功能关闭时仍允许「隐身播放」');
  /* v2.7.0：引导演示期间要能真的点（原来点了一点反应都没有） */
  assert.ok(amb.includes('function setDemoBypass(on)') && amb.includes('setDemoBypass,'),
    '白噪音缺少引导演示豁免');
  assert.ok(app.includes('A.setFeatureEnabled(this.checked)'), '功能开关未绑定');
  assert.ok(app.includes("btnLabel(playBtn, playing ? 'pause' : 'play', playing ? '暂停' : '播放')"),
    '设置里没有播放 / 暂停反馈');
  assert.ok(app.includes("buildMixer($('#ambTrackList'))") && app.includes("buildMixer($('#setTrackList'))"),
    '两处混音台未共用同一套构建');
  assert.ok(css.includes('#ambientBtn.is-off { display: none }'), '功能关闭时音量小按钮没有隐藏');
});

check('v2.2.0：白噪音引擎（录音 / 压限 / 淡出停轨）', () => {
  const amb = read('ambient.js');
  assert.ok(amb.includes('createDynamicsCompressor'), '主输出缺压限器，多轨叠加会削波');
  assert.ok(/gain\.gain\.setTargetAtTime\(0\.0001/.test(amb), '停轨没有先淡出再销毁节点');
  assert.ok(/function bufferNode/.test(amb) && /src\.loop = true/.test(amb), '录音不是无缝循环');
  ['rain', 'campfire', 'library', 'wind', 'waves'].forEach((k) => {
    assert.ok(new RegExp('\\b' + k + ': \\{').test(amb), '缺少音轨 ' + k);
  });
});

/* ================= v2.2.0 ================= */
check('v2.2.0：设置内容区隐藏滚动条（换分类不再左移）', () => {
  const css = read('style.css');
  const body = css.slice(css.indexOf('.sBody {'), css.indexOf('.sBody > .sTabPane > .sGroup {'));
  assert.ok(/scrollbar-width:\s*none/.test(body), '内容区仍会显示占位滚动条');
  assert.ok(!/scrollbar-width:\s*thin/.test(body), '内容区还留着 thin 滚动条');
  assert.ok(/\.sBody::-webkit-scrollbar \{[\s\S]*?width:\s*0/.test(css), 'WebKit 滚动条未隐藏');
});

check('v2.2.0：白噪音浮窗与设置面板共用一层液态玻璃', () => {
  const css = read('style.css');
  const panel = css.slice(css.indexOf('#ambientPanel {'), css.indexOf('.ambHeader {'));
  assert.ok(/width:\s*436px/.test(panel), '浮窗没加宽，四个预设排不进一行');
  assert.ok(/background:\s*var\(--glass-sheen\),\s*var\(--glass-tint\)/.test(panel),
    '浮窗没有用统一的玻璃底（斜向高光 + 半透底）');
  assert.ok(/backdrop-filter:\s*var\(--glass-blur\)/.test(panel), '浮窗没有毛玻璃');
  /* 高光边现在由 --glass-edge 统一提供 */
  assert.ok(/--glass-edge:\s*inset 0 1px 0 rgba\(255, 255, 255, \.16\)/.test(css),
    '玻璃配方缺顶部高光边');
  assert.ok(/box-shadow:\s*var\(--panel-shadow\),\s*var\(--glass-edge\)/.test(panel),
    '浮窗没有接上那一道内高光');
  assert.ok(/#ambientPanel \.ambPresets \{[\s\S]*?grid-template-columns:\s*repeat\(5/.test(css),
    '浮窗里五个预设没有固定成一行');
  /* 设置页那张卡片窄，必须仍可折行 */
  assert.ok(/\.ambPresets \{\s*display: flex; gap: 6px; flex-wrap: wrap;/.test(css),
    '设置页的预设行被一起改成一行了');
});

check('v2.2.0：设置面板 = 同一层液态玻璃', () => {
  const css = read('style.css');
  const box = css.slice(css.indexOf('#settingsBox {'), css.indexOf('#settings.show #settingsBox'));
  assert.ok(/background:\s*var\(--glass-sheen\),\s*var\(--glass-tint-panel\)/.test(box),
    '设置面板没有玻璃底（还是实色 --panel-bg）');
  assert.ok(/backdrop-filter:\s*var\(--glass-blur\)/.test(box), '设置面板没有毛玻璃');
  assert.ok(/box-shadow:\s*var\(--panel-shadow\),\s*var\(--glass-edge\)/.test(box),
    '设置面板没有内高光边');
  assert.ok(/--glass-blur:\s*blur\(34px\) saturate\(200%\)/.test(css), '玻璃模糊半径与浮窗不一致');
  assert.ok(/--glass-tint-panel:\s*rgba\(15, 20, 28, \.62\)/.test(css),
    '深色面板底色过透，密排小字会读不清');
});

check('v2.2.0：点击手感（按下即反馈 + 过渡提速）', () => {
  const css = read('style.css');
  assert.ok(/\.sTabBtn:active \{ transform: scale\(\.97\) \}/.test(css), '分类标签没有按下态');
  assert.ok(/\.sTabBtn \{[\s\S]*?transition: color \.12s, background-color \.12s/.test(css),
    '分类标签过渡仍是 .2s all');
  assert.ok(/\.noiseBody \{[\s\S]*?transition: max-height \.2s/.test(css), '白噪音展开动画仍偏慢');
  assert.ok(/\.switch \.slider::before \{[\s\S]*?transition: transform \.16s/.test(css), '开关拨钮过渡仍偏慢');
  assert.ok(/\.ambPresetBtn:active \{ transform: scale\(\.96\)/.test(css), '预设按钮没有按下态');
});

check('v2.2.0：预设 / 联动后滑块填充跟着走', () => {
  const app = read('app.js');
  const start = app.indexOf('function syncAll()');
  const sync = app.slice(start, app.indexOf('buildMixer($(\'#ambTrackList\'))', start));
  assert.ok(/if \(sl\) \{[\s\S]*?paintRange\(sl\);/.test(sync), '音轨滑块程序化赋值后没有重绘填充');
  assert.ok(/if \(r\) \{ r\.value = st\.masterVol; paintRange\(r\); \}/.test(sync), '主音量滑块没有重绘填充');
  assert.ok(/if \(twin\) \{ twin\.value = v; paintRange\(twin\); \}/.test(app), '两处主音量联动时没有重绘填充');
});

/* ================= v2.2.0 ================= */
check('v2.2.0：白噪音只剩真实录音（程序合成整条移除）', () => {
  const amb = read('ambient.js');
  assert.ok(!amb.includes('createOscillator'), '还留着振荡器（合成轨没删干净）');
  assert.ok(!amb.includes('makeChannel') && !amb.includes('buildBuffer'), '还留着噪声缓冲生成');
  assert.ok(amb.includes('function loadBuffer(') && amb.includes('decodeAudioData'),
    '录音没有解码成 AudioBuffer');
  assert.ok(/src\.loop = true/.test(amb), '录音不是无缝循环');
  assert.ok(amb.includes('CAN_FETCH') && amb.includes("location.protocol !== 'file:'"),
    'file:// 没有单独判断（fetch 在 file 协议下必被拦）');
  assert.ok(amb.includes('function elementFor(') && amb.includes('el.loop = true'), '缺少 <audio> 兜底');
  assert.ok(amb.includes('function prefetchSelected('), '打开功能时没有预取当前音量的轨');
  assert.ok(amb.includes('function applyMix('), '预设没有一次性套用入口');
});

check('v2.4.2：17 条音轨 / 5 个分类 / 雨声带子选项（行走·落叶·碎石已删）', () => {
  const amb = read('ambient.js');
  ['白噪音', '吊扇', '风铃', '时钟', '图书馆', '道路', '雨声', '河流', '湖泊',
    '海浪', '篝火', '风吹树林', '呼啸的风', '田野', '丛林', '水滴', '雪'].forEach((n) => {
    assert.ok(amb.includes("name: '" + n + "'"), '缺少音轨 ' + n);
  });
  assert.ok(/const CATS = \[[\s\S]*?'底噪'[\s\S]*?'雨声'[\s\S]*?'自然'[\s\S]*?'野外'[\s\S]*?'场所'[\s\S]*?\];/.test(amb),
    '五个分类没齐');
  /* 野外的「行走」只有落叶 / 碎石两档，两档都删了就整条轨一起消失 */
  assert.ok(!/walk: \{/.test(amb) && !amb.includes('落叶') && !amb.includes('碎石'),
    '行走 / 落叶 / 碎石 没删干净');
  assert.ok(!amb.includes('walk-on-leaves') && !amb.includes('walk-on-gravel'),
    '已废弃的行走录音仍被引用');
  const rain = amb.slice(amb.indexOf("rain: {"), amb.indexOf("river: {"));
  const rainVars = (rain.match(/\{ id: '/g) || []).length;
  assert.strictEqual(rainVars, 9, '雨声子选项不是 9 种');
  assert.ok(/const DEFAULT_VARIANTS = \{ rain: 'window' \};/.test(amb),
    '默认子选项里还留着行走');
  assert.ok(amb.includes('function setVariant(') && amb.includes('stopTrack(key);\n      startTrack(key, 0);'),
    '切换子选项时没有换源重来（会留白）');
  assert.ok(amb.includes('function applyMix(') && amb.includes('setVariant,'), '预设 / 子选项接口未导出');
});

check('v2.2.0：分类栏左侧竖排（设置页与浮窗共用）/ 设置页预设均分一行', () => {
  const css = read('style.css');
  const app = read('app.js');
  /* 分类：左侧竖排标签栈；行高写死 30px，不再跟右侧列表等高
     （等高会让每格 22.4 → 29.6 之间跳，同一列控件每页一副胖瘦） */
  assert.ok(/\.ambMixer \{\s*display: grid; grid-template-columns: 56px minmax\(0, 1fr\);/.test(css),
    '混音台没改成「左侧分类栏 + 右侧列表」两列');
  assert.ok(/\.ambCats \{\s*display: grid; grid-auto-rows: 30px;/.test(css),
    '分类没有再竖排，或行高没写死（会随右侧列表高度变形）');
  assert.ok(css.includes('justify-content: safe center'), '音轨列表没有做安全居中（短分类会贴着顶部留一大片空）');
  assert.ok(app.includes("tabs.setAttribute('aria-orientation', 'vertical')"), '竖排分类缺少 aria-orientation');
  /* 子选项：一排圆圈图标 + 下面小字（不再是 5 列文字胶囊挤成 5+4） */
  assert.ok(/\.ambVars \{[^}]*grid-auto-flow: column/.test(css),
    '子选项没改成「有几个分几格」的一排布局');
  assert.ok(css.includes('.ambVar .vIc'), '子选项缺少圆圈图标样式');
  assert.ok(app.includes("'<span class=\"vIc\">'"), '子选项按钮里没有图标圆圈');
  assert.ok(read('ambient.js').includes("icon: 'window'"), '雨声子选项缺少图标字段');
  /* 预设：只有设置页那张卡片均分满一行（浮窗另有固定 grid） */
  assert.ok(css.includes('.ambPresets.noisePresets {'), '设置页五个预设没有单列规则');
  assert.ok(!/\.noisePresets \{[^}]*flex-wrap/.test(css), '设置页预设仍在折行');
});

check('v2.2.0：图形一律圆角（不再拿 ▶ ✕ ＋ › 这类字符当图标）', () => {
  const util = read('util.js'), html = read('index.html'), app = read('app.js'), css = read('style.css');
  /* 统一图标表：实心三角靠 stroke-linejoin: round 磨圆三个角，线条靠 stroke-linecap: round */
  assert.ok(util.includes('var ICONS = {') && util.includes('function icon(') && util.includes('function mountIcons('),
    '缺少统一的圆角图标表 / 挂载函数');
  ['play', 'pause', 'skip', 'reset', 'close', 'plus', 'chev', 'chevL', 'up', 'down'].forEach((n) => {
    assert.ok(util.includes(n + ': { vb:'), '图标表缺少 ' + n);
  });
  const iconBlock = util.slice(util.indexOf('var ICONS = {'), util.indexOf('function icon('));
  assert.ok((iconBlock.match(/stroke-linejoin="round"/g) || []).length >= 4,
    '实心三角没有圆角连接（三个角会是尖的）');
  assert.ok((iconBlock.match(/stroke-linecap="round"/g) || []).length >= 5,
    '线条图标没有圆头端点');
  /* 渲染层不许再出现字符图标 */
  assert.ok(!/<button[^>]*>\s*[▶◀▲▼✕＋‹›⏸⏭]/.test(html), 'HTML 里还有拿字符当图标的按钮');
  assert.ok(!/textContent\s*=\s*'(?:▶|⏸|⏭|↺)/.test(app), 'JS 仍在往按钮里写字符图标');
  assert.ok(app.includes('U.mountIcons();'), '启动时没有把 data-ic 占位填成 SVG');
  assert.ok(css.includes('.ic {') && css.includes('.ic-up, .ic-down'), '缺少图标盒子样式（尺寸 / 垂直对齐）');
  /* 复选框勾号：以前是两条边框转 -45°，拐角与笔端都是直角 */
  assert.ok(css.includes('--checkMask') && css.includes('mask: var(--checkMask)'),
    '复选框勾号还是直角折线');
});

check('v2.2.0：播放三角是正三角（不是被横向拉长）+ 重置加粗磨圆', () => {
  const util = read('util.js');
  const iconBlock = util.slice(util.indexOf('var ICONS = {'), util.indexOf('function icon('));
  /* 从图标表里抠出某个三角形的三个点与描边宽度，算「加完描边」后的包围盒宽高比。
     等边三角形 = 高 × √3/2，宽高比 0.866；老版是 10.6×9.6 ≈ 1.10，所以看着扁。 */
  const triBox = (name) => {
    const at = iconBlock.indexOf(name + ': {');
    assert.ok(at > 0, '图标表缺少 ' + name);
    const seg = iconBlock.slice(at, iconBlock.indexOf('},', at));
    const d = seg.slice(seg.indexOf('d="') + 3);
    const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    assert.ok(n.length >= 7, name + ' 的路径解析不出来（需要 3 个点 + 描边宽）');
    const sw = n[6];
    return { w: Math.abs(n[2] - n[0]) + sw, h: Math.abs(n[5] - n[1]) + sw, sw: sw };
  };
  const play = triBox('play');
  const ratio = play.w / play.h;
  assert.ok(Math.abs(ratio - 0.866) <= 0.04,
    '播放三角宽高比 ' + ratio.toFixed(3) + '，应为正三角 0.866（大于 1 就是被横向拉长）');
  /* 休息结束按钮会在 play / skip 之间切换，两个三角要高矮一致 */
  const skip = triBox('skip');
  assert.ok(Math.abs(skip.h - play.h) <= 1.0,
    'skip 三角高 ' + skip.h.toFixed(2) + ' 与 play ' + play.h.toFixed(2) + ' 差太多（同一按钮切换会跳大小）');
  /* 重置：实心轮廓再加同色描边 = 整体加粗；原图箭头右上那个 90° 直角要换成圆弧 */
  const resetAt = iconBlock.indexOf('reset: {');
  const resetSeg = iconBlock.slice(resetAt, iconBlock.indexOf('},', resetAt));
  assert.ok(/stroke-width="1\.[2-9]/.test(resetSeg), '重置图标没有加粗（描边 < 1.2）');
  assert.ok(resetSeg.includes('stroke-linejoin="round"'), '重置图标的描边没有圆角连接');
  assert.ok(/V[0-9.]+Q16 4 13\.8 4/.test(resetSeg),
    '重置箭头右上还是 90° 直角（应换成半径 2 的圆弧）');
});

check('v2.2.0：打开目标倒计时不再把时钟数字往下顶（头顶文字零高度溢出）', () => {
  const html = read('index.html'), css = read('style.css');
  /* 结构：#date 与 #countdownLine 必须在同一个 #clockHead 里，且在 #timeWrap 之前 */
  const headAt = html.indexOf('id="clockHead"');
  assert.ok(headAt > 0, '缺少 #clockHead 容器');
  const headSeg = html.slice(headAt, html.indexOf('id="timeWrap"'));
  assert.ok(headSeg.includes('id="date"') && headSeg.includes('id="countdownLine"'),
    '日期与倒计时没有收进 #clockHead');
  /* 「专注中」徽标也得在头顶这一组里：它留在流内的话，进番茄钟会把整块撑高、
     数字上移，而且会被向上溢出的倒计时压住 */
  assert.ok(headSeg.includes('id="timerBadge"'), '「专注中」徽标还在流内，会和倒计时重叠');
  assert.ok(html.indexOf('id="countdownLine"') < html.indexOf('id="timeWrap"'),
    '倒计时跑到了时钟数字下面');
  /* 样式：高度恒为 0 + flex-end 向上溢出 —— 这样倒计时开关不改变文档流高度 */
  const rule = css.slice(css.indexOf('#clockHead {'), css.indexOf('#countdownLine {'));
  assert.ok(rule.includes('height: 0'), '#clockHead 不是零高度，倒计时仍会撑开布局');
  assert.ok(rule.includes('overflow: visible'), '#clockHead 会把溢出的文字裁掉');
  assert.ok(rule.includes('justify-content: flex-end'), '#clockHead 的内容没有贴着时钟顶端往上堆');
  assert.ok(rule.includes('flex-direction: column'), '#clockHead 里日期与倒计时没有竖排');
  /* 倒计时自己不许再留一整行的下边距（原来 34px，就是数字被顶下去的那半个行高） */
  const cd = css.slice(css.indexOf('#countdownLine {'), css.indexOf('#countdownLine {') + 400);
  assert.ok(/margin-bottom: (8|10)px/.test(cd), '倒计时与数字之间还留着大段空隙');
});

check('v2.2.0：二级界面退后动画不再掉帧（去掉 filter 动画 + 统一玻璃）', () => {
  const css = read('style.css');
  const i = css.indexOf('#settings.secondary #settingsBox {');
  assert.ok(i > 0, '缺少一级面板退后规则');
  const block = css.slice(i, css.indexOf('}', i));
  /* filter: blur() 叠在 backdrop-filter 上，每帧都要重新光栅化整块面板，
     实测打开二级浮窗掉 280~316ms 的帧；只留 transform / opacity 就回到满帧。 */
  assert.ok(!/filter\s*:/.test(block), '一级面板退后时又加了 filter 动画（会掉帧）');
  assert.ok(block.includes('transform:') && block.includes('opacity:'),
    '退后状态缺少缩小 / 变淡，层级关系看不出来');
  const tr = css.slice(css.indexOf('#settingsBox { transition:'), css.indexOf('#settings.secondary'));
  assert.ok(!/filter/.test(tr), '过渡列表里还留着 filter');
});

check('v2.4.2：25 条录音已入库且体积在预算内', () => {
  const files = [
    'audio/noise/white-noise.mp3',
    'audio/things/ceiling-fan.mp3', 'audio/things/clock.mp3', 'audio/things/wind-chimes.mp3',
    'audio/rain/rain-on-window.mp3', 'audio/rain/light-rain.mp3', 'audio/rain/heavy-rain.mp3',
    'audio/rain/heavy-rain-on-glass.mp3', 'audio/rain/rain-on-eaves.mp3',
    'audio/rain/rain-on-umbrella.mp3', 'audio/rain/rain-on-tent.mp3',
    'audio/rain/rain-on-leaves.mp3', 'audio/rain/thunder.mp3',
    'audio/nature/river.mp3', 'audio/nature/lake.mp3', 'audio/nature/waves.mp3',
    'audio/nature/campfire.mp3', 'audio/nature/wind.mp3', 'audio/nature/howling-wind.mp3',
    'audio/nature/field.mp3', 'audio/nature/jungle.mp3', 'audio/nature/droplets.mp3',
    'audio/nature/walk-in-snow.mp3',
    'audio/places/library.mp3', 'audio/urban/road.mp3'
  ];
  let total = 0;
  files.forEach((f) => {
    const p = path.join(ROOT, f);
    assert.ok(fs.existsSync(p), '缺少录音 ' + f);
    const size = fs.statSync(p).size;
    assert.ok(size > 90 * 1024, f + ' 体积异常（可能没下完）');
    total += size;
  });
  assert.ok(total < 34 * 1024 * 1024, '录音合计 ' + (total / 1048576).toFixed(1) + ' MB，超出预算');
  assert.ok(fs.existsSync(path.join(ROOT, 'audio/CREDITS.md')), '缺少音源与许可说明');
  assert.ok(fs.existsSync(path.join(ROOT, 'audio/INVENTORY.md')), '缺少完整音源清单');
});

check('v2.4.0：窗户雨滴改回 raindrop-fx（幂等开关 / 底图只烘一次 / 透明层）', () => {
  const rain = read('window-rain.js'), app = read('app.js');

  /* 幂等：applyScreenFx 随每次设置变化被调用，已经在跑就不能重启 */
  assert.ok(/if \(on === enabled && \(ready \|\| starting \|\| !on\)\) return on;/.test(rain),
    'setEnabled 不幂等（打开设置会把雨滴清空重来）');
  /* 底图缓存：开设置面板会连续调好几次 setBackdrop，同一套参数只能烘一次 */
  assert.ok(rain.includes('function backdropKeyOf') && rain.includes('if (key === bakedKey) return;'),
    '底图没有按参数缓存（每次都要重新解码图片 + 上传纹理）');
  /* 裁切后的壁纸也要按同一套铺法折射，否则雨滴里的画面跟屏幕对不上 */
  assert.ok(rain.includes('crop.x + crop.w / 2') && rain.includes('backdropCrop'),
    '折射底图没有跟壁纸裁切对齐');
  assert.ok(app.includes('bgCropOf(state.settings.bg));'), '底图没有把壁纸裁切参数带过去');
  /* 程序画的壁纸（纯黑 / 彩色）不压暗，否则雨滴成墨点 */
  assert.ok(app.includes('solid ? 0 : U.clamp(state.settings.dim'), '纯色壁纸仍给雨滴底图压暗');

  /* 参数调优：移动端更少更小、减少动态效果时再降一档 */
  assert.ok(rain.includes('REDUCED') && rain.includes('prefers-reduced-motion'),
    '没有照顾「减少动态效果」偏好');
  assert.ok(/o\.spawnLimit = REDUCED \? 140 : \(mobile \? 260 : 520\)/.test(rain),
    '雨滴数量没有按设备 / 偏好分档');
  assert.ok(rain.includes('backgroundWrapMode'), '缺少底图铺法设置');
  assert.ok(rain.includes("o.mist = false"), '叠加模式下没关迷雾层（白算力）');

  /* 尺寸与暂停 */
  assert.ok(/resizeTimer = setTimeout\(function \(\) \{[\s\S]{0,120}\}, 160\)/.test(rain),
    'resize 没有防抖');
  assert.ok(rain.includes("canvas.classList.add('on')") && rain.includes("canvas.classList.remove('on')"),
    '画布的显示态没跟着开关切换');
});

check('v2.2.0：音频请求进 Service Worker 媒体缓存', () => {
  const sw = read('sw.js');
  assert.ok(/req\.destination === 'audio'/.test(sw), 'SW 没有接管音频请求');
  assert.ok(sw.includes("cache.match(url.pathname, { ignoreSearch: true })"),
    '音频缓存没有按路径忽略查询串');
  assert.ok(/res\.status === 200/.test(sw), '把 206 分段响应也缓存了');
});

check('v2.2.0：起步五条录音已入库且体积在预算内', () => {
  /* v2.3.0：wind-in-trees 已被 wind.mp3 取代、文件删掉，这里换回实际在用的那一条；
     另外断言「不再有代码引用不到的多余录音」—— 归档时不带垃圾 */
  const files = [
    'audio/rain/rain-on-window.mp3',
    'audio/nature/campfire.mp3',
    'audio/places/library.mp3',
    'audio/nature/wind.mp3',
    'audio/nature/waves.mp3'
  ];
  let total = 0;
  files.forEach((f) => {
    const p = path.join(ROOT, f);
    assert.ok(fs.existsSync(p), '缺少录音 ' + f);
    const size = fs.statSync(p).size;
    assert.ok(size > 100 * 1024, f + ' 体积异常（可能没下完）');
    total += size;
  });
  assert.ok(total < 9 * 1024 * 1024, '五条录音合计 ' + (total / 1048576).toFixed(1) + ' MB，超出预算');
  assert.ok(!fs.existsSync(path.join(ROOT, 'audio/nature/wind-in-trees.mp3')),
    'wind-in-trees.mp3 已确认不再被任何音轨引用（actual src 是 wind.mp3），不该再回到仓库');
  /* 25 条录音每条都要有音轨认领，否则就是占着 1MB 的垃圾文件 */
  const amb = read('ambient.js');
  const disk = [];
  ['noise', 'rain', 'things', 'nature', 'places', 'urban', 'wild'].forEach((cat) => {
    const dir = path.join(ROOT, 'audio', cat);
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).filter((n) => /\.mp3$/i.test(n))
      .forEach((n) => disk.push('audio/' + cat + '/' + n));
  });
  const orphan = disk.filter((f) => !amb.includes(f));
  assert.deepStrictEqual(orphan, [], '有录音文件没有被任何音轨引用：' + orphan.join(', '));
  assert.ok(disk.length >= 25, '录音总数只有 ' + disk.length + ' 条');
  assert.ok(fs.existsSync(path.join(ROOT, 'audio/CREDITS.md')), '缺少音源与许可说明');
  assert.ok(fs.existsSync(path.join(ROOT, 'audio/INVENTORY.md')), '缺少完整音源清单');
});

/* ===== v2.3.0：本轮四条改动 ===== */

check('v2.3.0：点击微光反馈取代游离萤火（不再有自己飘的光点）', () => {
  const html = read('index.html'), css = read('style.css');
  const pulse = read('pulse.js'), coach = read('coach.js'), app = read('app.js');
  const sw = read('sw.js');

  /* 旧的引导萤火虫整块删掉 —— 反馈要跟着手走，不能自己在屏幕上逛 */
  assert.ok(!coach.includes('coachFly') && !css.includes('.coachFly')
    && !html.includes('coachFly'), '旧的游离式萤火虫（.coachFly）还没删干净');

  /* 独立图层 + 只画不吃事件 */
  assert.ok(html.includes('id="pulseLayer"'), '缺少点击微光的独立图层');
  const layer = css.slice(css.indexOf('#pulseLayer {'), css.indexOf('#pulseLayer {') + 220);
  assert.ok(layer.includes('position: fixed') && layer.includes('pointer-events: none'),
    '#pulseLayer 会挡住点击（或没铺满视口）');
  assert.ok(html.indexOf('pulse.js') < html.indexOf('coach.js')
    && html.indexOf('coach.js') < html.indexOf('app.js'), 'pulse.js 的加载顺序不对');
  assert.ok(sw.includes("'./pulse.js?v="), 'pulse.js 没进 Service Worker 外壳（离线会没有反馈）');

  /* 纯雾散光斑（无中心小点、无硬描边）+ 长按常显 / 松手雾散两态 */
  const dot = css.slice(css.indexOf('.tapPulse {'), css.indexOf('@keyframes tapPulse'));
  assert.ok(dot.includes('radial-gradient'), '光晕不是软光斑');
  assert.ok(!css.includes('.tapPulse::after'), '仍残留中心亮核小点');
  assert.ok(css.includes('.tapPulse.hold') && css.includes('.tapPulse.release'),
    '缺少长按常显（.hold）与松手雾散（.release）动画');
  assert.ok(dot.indexOf('box-shadow: 0 0 0 1px') < 0, '光晕又加回了硬描边（看起来像空心圆环）');
  assert.ok(css.includes('prefers-reduced-motion') || pulse.includes('prefers-reduced-motion'),
    '没有照顾「减少动态效果」的系统设置');
  assert.ok(css.includes('.tapPulse.calm'), '减少动态效果时没有降级成「只亮不放大」');

  /* 视口安全边距：先挪进屏内（最多半径 55%），挪不够就把半径压到最近边 */
  assert.ok(pulse.includes('function place(x, y, r)'), '缺少光晕落点计算');
  assert.ok(pulse.includes('r * 0.55'), '贴边点击时圆心没有往屏内挪');
  assert.ok(pulse.includes('Math.min(r, cx, W - cx, cy, H - cy)'),
    '贴边点击时光晕没有按最近边收半径（会被裁成残缺的圆）');
  assert.ok(pulse.includes('MAX_LIVE') && pulse.includes('if (live >= MAX_LIVE) return null'),
    '连点没有上限（会堆出一屏幕光斑）');
  assert.ok(pulse.includes("typeof x !== 'number'") && pulse.includes('isFinite'),
    '非法坐标没有拦（会画出 NaN 位置的鬼影）');

  /* 按下屏幕任意位置（含空白处）即触发长按雾光、移动跟随、松手雾散，仅排除全屏按钮与鼠标非左键 */
  assert.ok(!pulse.includes('var HIT ='), '仍存在白名单限制，点击空白处不会触发');
  assert.ok(pulse.includes("addEventListener('pointerdown', onDown, true)")
    && pulse.includes("addEventListener('pointermove', onMove, true)")
    && pulse.includes("addEventListener('pointerup', onUp, true)")
    && pulse.includes("addEventListener('pointercancel', onUp, true)"),
    '没有接住按下 / 移动 / 松手事件');

  /* 总控开关 + 尺寸参数 */
  assert.ok(html.includes('id="swTapFx"') && html.includes('id="tapSizeRange"')
    && html.includes('id="tapBody"'), '缺少触控反馈的开关 / 尺寸滑块');
  assert.ok(html.includes('id="tapGroup"'), '「触控反馈」没做成独立一张卡');
  assert.ok(app.includes('function applyTapFx()'), '缺少设置 → 特效的同步函数');
  assert.ok(app.includes("tapFx: true") && app.includes("tapSize: 46"), '缺少 tapFx / tapSize 默认值');
  assert.ok(app.includes('body.classList.toggle(\'collapsed\', !on)'),
    '关掉开关时参数没有一起收起');
  assert.ok(/function setSize\(v\) \{\s*size = clamp\(Number\(v\) \|\| 46, 24, 90\)/.test(pulse),
    '尺寸参数没有夹到 24~90 之间');

  /* 全屏按钮不画微光：进出全屏是整窗在变，视口一换光斑就落不到原处，
     过渡里会变成按钮旁边一颗孤零零的小点 */
  assert.ok(pulse.includes("t.closest('#fsBtn')"),
    '全屏按钮还会画点击微光（全屏过渡里会剩一颗小点）');
  assert.ok(pulse.includes('function clear()') && app.includes('TapPulse.clear()'),
    '进出全屏时没有清掉残留光斑');
});

check('v2.3.0：统一待办弹窗 + 默认位置记忆 + 跨区迁移', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');

  /* 主界面左右面板不再各带一个输入框 */
  assert.ok(!html.includes('class="addInput"') && !html.includes('class="addGo"'),
    '主界面左右面板还留着各自的输入框');
  assert.ok(!html.includes('id="stTodoInputL"') && !html.includes('id="stTodoInputR"'),
    '设置页两栏还留着各自的输入框');
  assert.ok(!html.includes('class="stTodoAddBtn"'), '还留着旧的「+ 添加」小按钮');

  /* 一个入口 + 一个弹窗，且弹窗在 #settings 之外（主界面也能用） */
  const boxAt = html.indexOf('id="todoAddBox"');
  assert.ok(boxAt > 0 && boxAt > html.indexOf('id="settings"'), '统一弹窗位置不对');
  assert.ok(html.includes('id="todoAddInput"') && html.includes('id="todoAddSideOpts"')
    && html.includes('data-todo-side="L"') && html.includes('data-todo-side="R"'),
    '弹窗里缺少输入框或左右位置选择');
  assert.ok(html.includes('id="todoAddOk"') && html.includes('id="todoAddCancel"')
    && html.includes('id="todoAddClose"'), '弹窗按钮不全');
  assert.ok(css.includes('#todoAddBox.show'), '弹窗没有显示态样式');

  /* 默认存储位置记忆：存进设置，下次打开预选同一侧 */
  assert.ok(app.includes("todoDefaultSide: 'L'"), '缺少「默认放哪一侧」的设置项');
  assert.ok(app.includes('state.settings.todoDefaultSide = side'),
    '提交后没有记住这次选的那一侧');
  assert.ok(app.includes('function todoSideOf()') && app.includes('settings.todoDefaultSide === \'R\''),
    '弹窗没有按记忆预选左右');
  assert.ok(app.includes('function paintTodoSide()'), '弹窗的左右选中态没有绘制');
  assert.ok(app.includes('function openTodoAdd(side)') && app.includes('function closeTodoAdd()'),
    '缺少弹窗开关函数');
  assert.ok(app.includes("$('#stTodoAddOpen')") && app.includes("$('#stTodoEmpty')"),
    '「添加待办」与空状态两个入口没有都接到弹窗');
  assert.ok(app.includes('typingLock.L = true'), '弹窗打开时主界面面板会自己收回去');

  /* 跨区迁移：一条箭头，方向就是「会去哪一栏」 */
  assert.ok(app.includes('function moveTodo(from, idx)'), '缺少待办跨区迁移');
  assert.ok(app.includes("state.todos[to].push(item)") && app.includes("state.todos[from].splice(idx, 1)"),
    '迁移没有真的把条目搬过去');
  assert.ok(app.includes("U.icon(side === 'L' ? 'arrowR' : 'arrowL')"), '迁移按钮的箭头方向不对');
  assert.ok(css.includes('.stTodoItem .mv {'), '迁移按钮没有样式');
  assert.ok(app.includes("'#stTodoList' + to + ' .stTodoItem:last-child'"),
    '迁移成功后微光没落在新位置');

  /* 空状态只有一套，两栏都空时才出现 */
  assert.ok(!html.includes('id="stTodoEmptyL"') && !html.includes('id="stTodoEmptyR"'),
    '空状态还是两套');
  assert.ok(app.includes("empty.classList.toggle('show', all === 0)"), '空状态显隐条件不对');
  assert.ok(css.includes('.stTodoCols.is-empty { display: none }'), '两栏都空时没有整块收起');
});

check('v2.5.0：引导改成独立界面（不拦点击 / 指针会动 / 强制常显 / 贴边不越界）', () => {
  const html = read('index.html'), css = read('style.css');
  const coach = read('coach.js'), amb = read('ambient.js');

  /* 1) 引导层只做视觉，不拦点击 —— 用户能自己点时钟、模式栏、待办 */
  const coachShow = css.slice(css.indexOf('#coach.show {'), css.indexOf('#coach.show {') + 200);
  assert.ok(coachShow.includes('pointer-events: none'), '引导层还在拦截点击（用户没法自己试）');
  const tipRule = css.slice(css.indexOf('.coachTip {'), css.indexOf('.coachTip {') + 320);
  assert.ok(tipRule.includes('pointer-events: auto'), '提示卡自己也点不动了');

  /* 2) 模式栏 / 全屏按钮平时跟着鼠标隐显，引导期间必须强制常显 */
  assert.ok(css.includes('html[data-coach="1"] #modeBar'), '引导期间模式栏没有强制常显');
  assert.ok(css.includes('html[data-coach="1"] #fsBtn'), '引导期间全屏按钮没有强制常显');
  assert.ok(coach.includes('function holdUI(on)') && coach.includes("setAttribute('data-coach', '1')"),
    '缺少强制常显的开关');
  assert.ok(coach.includes('holdUI(true)') && coach.includes('holdUI(false)'), '开始 / 结束没有开合强制常显');
  assert.ok(/hold:\s*true/.test(coach), '模式栏 / 全屏步骤没有标 hold');

  /* 3) 鼠标指针：会滑过去、会按下去，按下时复用微光 */
  assert.ok(html.includes('id="coachCursor"'), '缺少鼠标指针');
  assert.ok(!html.includes('id="coachHand"'), '旧的手指图标还在');
  assert.ok(css.includes('.coachCursor') && css.includes('@keyframes coachTap'), '指针没有按下动画');
  assert.ok(coach.includes('function moveCursor(') && coach.includes('function tapCursor('),
    '缺少指针移动 / 按下');
  assert.ok(coach.includes('TapPulse.fireAt'), '指针按下时没有触发点击微光');
  assert.ok(coach.includes('function playSeq('), '缺少动作序列播放');
  /* 第一步要真的把设置点开、停一下再关掉 */
  assert.ok(/at:\s*'#clock',[^}]*click:\s*true/.test(coach), '第一步没有真的点开设置');
  /* 第一步打开后不再自动关：用户点「继续」时才直接关掉（不做指针滑过去点叉的动画） */
  assert.ok(coach.includes('function closeSettingsDirect()'), '点「继续」时设置没有直接关掉');
  assert.ok(!/at:\s*'#sClose'/.test(coach), '第一步还在用指针滑过去点关闭');

  /* 4) 高亮框按目标真实矩形动态算（不写死），贴边也完整包住目标，并持续跟踪动画后的位置 */
  assert.ok(coach.includes('function spotGeom(r, step)') && coach.includes('var x = Math.max(0, r.x - pad)') && coach.includes('var right = Math.min(W, r.x + r.w + pad)'), '高亮框未按目标真实矩形动态计算 / 贴边仍会裁掉目标');
  assert.ok(coach.includes('if (x > r.x) x = r.x;') && coach.includes('if (right < r.x + r.w) right = r.x + r.w;'), '贴边时高亮框仍可能包不住目标');
  assert.ok(coach.includes('function syncSpot()') && coach.includes('setInterval(syncSpot, 90)'), '高亮框没有持续跟随目标（滑入 / 浮窗展开后会错位）');
  assert.ok(!coach.includes('fallback: function ()') && !coach.includes('y: window.innerHeight - 68'), '引导仍写死兜底坐标');

  /* 5) 用户自己点进设置 → 聚光让开、介绍四个分类，关掉再回来 */
  assert.ok(coach.includes('function enterSettingsIntro()'), '缺少设置分类介绍');
  assert.ok(coach.includes('function exitSettingsIntro()'), '缺少设置关闭后的恢复');
  assert.ok(coach.includes('function watchSettings()') && coach.includes("attributeFilter: ['class']"),
    '没有监听设置面板的开合');
  assert.ok(coach.includes('字体 / 外观 / 专注 / 待办'), '设置介绍没点出四个分类');
  assert.ok(coach.includes('function placeTipBySettings()'), '提示卡没有让到设置面板外侧');

  /* 6) 白噪音：演示态保留，但删掉「试听一下」和「演示中」标签，改成指针引导 */
  assert.ok(coach.includes('function setDemo(on)'), '缺少演示态开关');
  assert.ok(coach.includes("btn.classList.remove('is-off')"), '演示态没有把音量键放出来');
  assert.ok(coach.includes("btn.classList.toggle('is-off', !ambientEnabled())"),
    '演示结束没有回落到用户原来的开关状态');
  /* v2.7.0：演示不再「假装」—— 功能关着时也能真的点（否则就是「点了没反应」），
     浮窗由指针点出来；用户真把声音打开了就把功能开关一起打开，不留矛盾状态 */
  assert.ok(coach.includes('A.setDemoBypass(true)') && coach.includes('A.setDemoBypass(false)'),
    '演示期间没有放开白噪音的操作权限');
  assert.ok(/at:\s*'#ambientBtn',[^}]*click:\s*true/.test(coach), '白噪音浮窗不是指针点出来的');
  assert.ok(coach.includes('A.getState().enabled') && coach.includes('A.setFeatureEnabled(true)'),
    '用户在演示里打开声音后没有把功能开关一起打开');
  /* v2.7.0：浮窗不再靠 MutationObserver 强行按住 —— 指针自己点开、自己点回去 */
  assert.ok(coach.includes("panelOpen: true") && coach.includes('function closeAmbientPanel()'),
    '白噪音浮窗没有「点开 / 收掉」的完整动作');
  assert.ok(coach.includes("demoSel: '#ambientPanel'"), '演示态没有把高亮目标换成浮窗');
  assert.ok(!coach.includes('StudyAmbient.preview'), '引导里还在调试听');
  assert.ok(!html.includes('id="coachTry"'), '「试听一下」按钮还没删');
  assert.ok(!html.includes('id="coachDemoTag"'), '「演示中」标签还没删');
  assert.ok(!css.includes('.coachTry') && !css.includes('.coachDemoTag'), '试听 / 标签的样式还在');
  assert.ok(coach.includes("at: '#ambientBtn'") && coach.includes('ambPresetBtn'),
    '白噪音步骤没有用指针引导（指音量键 → 指预设）');

  /* 7) 全屏：不加解释性小字 */
  assert.ok(!/浏览器边框和地址栏都会让开/.test(coach), '全屏步骤还留着解释小字');

  assert.ok(coach.includes('isDemo: function () { return demoOn; }'), '演示态没有对外暴露');
});

check('v2.3.0：倒计时两套布局（A 日期上方 / B 时间与名言之间）', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');

  assert.ok(html.includes('id="cdSlot"'), '缺少方案 B 的挂载点 #cdSlot');
  assert.ok(html.indexOf('id="timeWrap"') < html.indexOf('id="cdSlot"')
    && html.indexOf('id="cdSlot"') < html.indexOf('id="timerControls"'),
    '#cdSlot 没落在时钟与按钮之间');
  assert.ok(html.includes('id="countdownPosOpts"') && html.includes('data-cd-pos="above"')
    && html.includes('data-cd-pos="below"'), '缺少倒计时位置的两个选项');
  assert.ok(app.includes("countdownPos: 'above'"), '缺少倒计时位置的默认值（默认应在上方）');

  /* 同一行文字在两个容器间搬家 */
  assert.ok(app.includes('function applyCountdownPos()'), '缺少位置应用函数');
  assert.ok(app.includes('slot.appendChild(countdownLine)'), '方案 B 没有把倒计时挪到 #cdSlot');
  assert.ok(app.includes('head.insertBefore(countdownLine, elDate)'),
    '方案 A 没有把倒计时插到日期上方（初始 DOM 里它本来就在 head 内，只判断 parentNode 会漏掉排序）');
  /* 初始化时就要应用一次，否则刷新后方案 B 的用户看到的还是 A */
  assert.ok(/applyDate\(\); applyMottoSetting\(\); renderTodos\(\);[\s\S]{0,200}applyCountdownPos\(\)/.test(app),
    'init 里没有应用倒计时位置（刷新后设置不生效）');

  /* 两种方案都不许把时钟数字顶走 */
  assert.ok(css.includes('#cdSlot { display: block; }') && css.includes('#cdSlot:empty { display: none }'),
    '#cdSlot 空着时仍占位置');
  assert.ok(css.includes('body.cd-below #mottoWrap { top: calc(100% + var(--cd-gap, 40px)) }'),
    '方案 B 时名句没有按 --cd-gap 往下让位');
  assert.ok(app.includes('function syncCdGap()') && app.includes("setProperty('--cd-gap'"),
    '没有按倒计时实际高度算让位距离');
  assert.ok(app.includes("classList.toggle('cd-below', below && on)"),
    '关掉倒计时时没有把让位状态一起摘掉');
  /* 方案 B 时「点按打开设置」那行提示也要跟着名句一起下移，否则压在名句上 */
  assert.ok(css.includes('body.cd-below #clock .hint { bottom: calc(-60px - var(--cd-gap, 40px)) }'),
    '倒计时在时钟下方时，提示会盖住名句');
  assert.ok(css.includes('body.cd-below #clock.segFont .hint')
    && css.includes('body.cd-below #clock.motto-off .hint'),
    '数码管字体 / 关掉名句时，提示没有跟着让位');
});

check('v2.3.0：滑块圆点不再被裁成「底部切掉一块」', () => {
  const css = read('style.css');
  /* 轨道比控件矮时 Chrome 会把圆点裁掉 —— 高度必须留够；2026-12-19 起按设计稿收窄为 16/3/16 */
  const baseAt = css.indexOf('input[type=range] {\n  -webkit-appearance: none');
  assert.ok(baseAt > 0, '找不到滑块的基类规则');
  const base = css.slice(baseAt, baseAt + 520);
  assert.ok(/height: *16px/.test(base), '滑块高度没留够（圆点会被裁）');
  assert.ok(base.includes('background-size: 100% 3px'), '轨道不是用 background-size 画的');
  assert.ok(base.includes('background-position: center'), '轨道没有垂直居中');
  assert.ok(base.includes('background-repeat: no-repeat'), '轨道背景会重复');
  assert.ok(!/height: *4px/.test(base), '滑块高度又退回成轨道粗细');
  /* background 简写会把 size / position 一起重置 —— 覆盖处必须用 background-image */
  assert.ok(css.includes('.dSlider.is-disabled input[type=range] { background-image:'),
    '禁用态的覆盖也用了简写（圆点会变灰变扁）');
  /* 触摸端轨道更粗，同样要留高度 */
  assert.ok(/@media \(hover: none\)[\s\S]{0,600}input\[type=range\][\s\S]{0,120}height: 24px/.test(css)
    || css.includes('height: 24px; background-size: 100% 7px'), '触摸端滑块没有单独加高');
  /* 日期字距：星期与日期之间也要跟着缩放，不能只有日期那一段变 */
  assert.ok(css.includes('#date .dateWd { margin-left: calc(var(--date-sp, .22em) * .8) }'),
    '星期几的字距没跟着「字间距」滑块走');
});

check('竖屏 / 窄屏适配整体移除，只维护横屏（电脑 / iPad 横放）', () => {
  const css = read('style.css'), app = read('app.js');
  assert.ok(!/@media[^{]*max-width/.test(css), '样式表里还留着 max-width 媒体查询');
  assert.ok(!/@media[^{]*max-height/.test(css), '样式表里还留着 max-height 媒体查询');
  assert.ok(!/@media[^{]*orientation/.test(css), '样式表里还留着 orientation 媒体查询');
  assert.ok(!css.includes('grid-column: 1; grid-row: auto'), '还留着窄屏单列复位');
  /* 触控设备的 hover 规则不属于竖屏，必须留着（iPad 横放也没有 hover） */
  assert.ok(css.includes('@media (hover: none)'), '触控设备的 hover 规则被一起删掉了');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), '减少动态的规则被一起删掉了');
  assert.ok(!app.includes('window.innerWidth < 768'), 'app.js 里还按 768 分档');
  assert.ok(!app.includes('window.innerWidth < 560'), 'app.js 里还按 560 分档');
});

/* ===== v2.5.0：布局重排 / 圆角 tooltip / 词云分布 / 设置分类介绍 ===== */

check('v2.5.0：目标与待办改成上下三段，两个滑块左右分居', () => {
  const css = read('style.css'), html = read('index.html');

  /* 目标倒计时整宽占上半、待办设置整宽一条、待办内容整宽在下 */
  assert.ok(css.includes('#tab-date-todo { grid-template-columns: minmax(0, 1fr); }'),
    '目标与待办还是两列（应为单列三段）');
  assert.ok(css.includes('#tab-date-todo > #countdownGroup { grid-column: 1; grid-row: 1; }'), '目标倒计时没排第一行');
  assert.ok(css.includes('#tab-date-todo > #todoGroup { grid-column: 1; grid-row: 2; }'), '待办设置没排第二行');
  assert.ok(css.includes('#tab-date-todo > #todoListGroup { grid-column: 1; grid-row: 3; }'), '待办内容没排第三行');

  /* 待办设置里两条滑块左右分居 */
  const tg = css.slice(css.indexOf('#todoGroup .toggles {'), css.indexOf('#todoGroup .toggles {') + 240);
  assert.ok(tg.includes('display: grid'), '待办设置没有改成网格');
  assert.ok(tg.includes('minmax(0, 1fr) minmax(0, 1fr)'), '两条滑块没有等分成左右两列');

  /* 设置里不许再有解释性备注（用户明确要求过） */
  const a = html.indexOf('<div class="toggleRow cdPosRow">');
  const b = html.indexOf('countdownPosOpts', a);
  const seg = a >= 0 ? html.slice(a, b) : '';
  assert.ok(a > 0 && !seg.includes('tSub'), '「倒计时位置」下面又加了备注');
});

check('v2.5.0：自定义圆角提示气泡（取代原生直角 title）', () => {
  const html = read('index.html'), css = read('style.css'), tips = read('tips.js'), sw = read('sw.js');
  const app = read('app.js');

  assert.ok(html.includes('tips.js?v='), '页面没有加载 tips.js');
  assert.ok(sw.includes("'./tips.js?v="), 'tips.js 没进 Service Worker 外壳');
  assert.ok(html.indexOf('pulse.js') < html.indexOf('tips.js'), 'tips.js 加载顺序不对');

  /* 触控端不接管：没有 hover 的设备直接 return */
  assert.ok(tips.includes("matchMedia('(hover: hover)')") && tips.includes('if (!canHover) return'),
    '触控端也接管了 tooltip（那里根本没有悬浮）');

  /* 拦掉原生提示：进入时把 title 暂存到 data-tip 再删掉，离开还原 */
  assert.ok(tips.includes("el.setAttribute('data-tip', t)") && tips.includes("el.removeAttribute('title')"),
    '没有拦住原生 title（会和自定义气泡一起弹）');
  assert.ok(tips.includes('function restore(el)') && tips.includes("el.setAttribute('title', t)"),
    '离开时没有把 title 还回去');
  assert.ok(tips.includes("addEventListener('mouseover'") && tips.includes("addEventListener('mouseout'"),
    '缺少鼠标进出事件');

  /* 气泡本体：圆角 + 深色 + 小尖角，浅色主题有单独一套 */
  const rule = css.slice(css.indexOf('#tipBubble {'), css.indexOf('#tipBubble {') + 560);
  assert.ok(rule.includes('border-radius: 9px'), '提示气泡不是圆角');
  assert.ok(rule.includes('position: fixed') && rule.includes('pointer-events: none'), '气泡会挡鼠标');
  assert.ok(css.includes('#tipBubble::after'), '气泡没有小尖角');

  /* 位置：上方放不下就翻到下方，左右夹进视口 */
  assert.ok(tips.includes('var below = false') && tips.includes("bubble.dataset.below = below ? '1' : '0'"),
    '气泡没有上下翻转逻辑');
  assert.ok(tips.includes('Math.min(x, Math.max(8, W - bw - 8))'), '气泡没有夹进视口');

  /* 停留才弹：从屏幕下方滑向时钟去点设置时半路扫过寄语，不该闪一下 */
  assert.ok(tips.includes('var DWELL = 600') && tips.includes('function cancelShow()'),
    '提示气泡还是鼠标一进就弹（路过也会闪）');
  assert.ok(tips.includes('if (pendingEl && !(to && pendingEl.contains(to))) cancelShow()'),
    '指针离开时没有取消待显示的气泡');
  assert.ok(tips.includes('HIDE_DELAY'), '离开后没有缓冲就收（元素边界上抖一下会闪）');
  assert.ok(tips.includes('DWELL_WARM') && tips.includes('lastShownAt'),
    '刚看过提示后换到旁边元素还要再等一整轮');

  /* 点一下不能把 title 还回去：指针还停在原地，浏览器过一拍又弹原生直角框
     （点寄语换一句时最明显）。改成这一拍走完再校验：元素没了才收，文案变了跟上 */
  assert.ok(tips.includes('function revalidate(el)') && tips.includes('el.isConnected'),
    '点一下就把 title 还回去了（原生直角框会再弹出来）');
  assert.ok(tips.includes("addEventListener('click'"), '点击后没有重新校验气泡');

  /* 全屏按钮上不该再挂提示备注 */
  assert.ok(!/id="fsBtn"[^>]*title=/.test(html), '全屏按钮的 HTML 上还留着 title');
  assert.ok(!app.includes('fsBtn.title'), '全屏按钮的 title 还在被动态赋值');
});

check('v2.5.0：词云字号不再连成片、空白收紧', () => {
  const intro = read('intro.js');

  /* 字号节奏：六档轮转 + 抖动，相邻带必换档 */
  assert.ok(intro.includes('var TIERS = [0.62, 0.18, 0.40, 0.10, 0.78, 0.30]'),
    '字号还是固定序列（相邻几条会连成一片小字或一片大字）');
  assert.ok(intro.includes('TIERS[j.bi % TIERS.length] + rand(-0.07, 0.07)'), '字号没有加抖动');
  assert.ok(!intro.includes('var SEQ = [0.06, 0.13, 0.24'), '旧的固定字号序列还在');

  /* 行放大降频降幅：原来 16% 的行放大到 1.42 倍，会出现整行特别大 */
  assert.ok(intro.includes('st.lineScale = (Math.random() < 0.10) ? rand(1.10, 1.24) : 1;'),
    '整行放大还是太频繁 / 幅度太大');

  /* 带内上下留白收紧 */
  assert.ok(intro.includes('var amp = 0.6 + base * 0.03 + Math.random() * 0.9'),
    '带高留白还是太松（字小的带子上下会空一截）');

  /* 空带不再按字号高度推进（会凭空留白） */
  assert.ok(intro.includes('else j.y += 2;'), '没排下词的带子仍在占一整块高度');

  /* 词间距收敛到更稳定的比例 */
  assert.ok(intro.includes('st.x += tw + size * rand(0.16, 0.30)'), '词间距还是 0.14~0.42 的大范围随机');

  /* 随机文字特性保留：仍然按词挑语言、随机字重 / 字体 */
  assert.ok(intro.includes('function pickLang()') && intro.includes('function famOf(lg)'),
    '随机文字特性被改没了');
});

check('v2.5.0：用户点进设置后按分类给介绍', () => {
  const coach = read('coach.js');
  assert.ok(coach.includes('var TAB_INTRO = ['), '缺少设置分类简介表');
  ['appearance', 'backdrop', 'focus', 'date-todo'].forEach((t) => {
    assert.ok(coach.includes("['" + t + "'"), '缺少 ' + t + ' 这一类的简介');
  });
  assert.ok(coach.includes('function watchTabs()'), '没有监听设置分类切换');
  assert.ok(coach.includes('watchTabs();'), '分类监听没有接上');
});

/* ===== v2.7.0：滑块标题 / 倒计时位置 / 指针 / 待办演示 / 加载过渡 / 词云补洞 ===== */

check('所有横向进度条数值移至右侧并预留统一等宽数值槽', () => {
  const html = read('index.html'), css = read('style.css');
  // 标题仍保留 .sLabel.sizeLbl（与正文同色同号）
  ['dateSizeGroup', 'tapSizeGroup', 'countdownSizeGroup', 'todoSizeGroup', 'todoOpacityGroup'].forEach((id) => {
    const i = html.indexOf('id="' + id + '"');
    assert.ok(i > 0, '找不到 ' + id);
    const seg = html.slice(i, i + 120);
    assert.ok(seg.includes('class="sLabel sizeLbl"'), id + ' 的标题没有用 sizeLbl');
  });
  assert.ok(css.includes('.sLabel.sizeLbl { font-size: 14px; color: var(--white-90)'), '滑块标题不是正文字号 / 颜色');
  // 所有横向滑块数值都位于各自 <input type="range"> 之后
  [
    ['sizeRange', 'sizeVal'],
    ['clockWeightRange', 'clockWeightVal'],
    ['dateSizeRange', 'dateSizeVal'],
    ['dateSpacingRange', 'dateSpacingVal'],
    ['tapSizeRange', 'tapSizeVal'],
    ['countdownSizeRange', 'countdownSizeVal'],
    ['todoSizeRange', 'todoSizeVal'],
    ['todoOpacityRange', 'todoOpacityVal'],
    ['rainSpeedRange', 'rainSpeedVal'],
    ['rainDensityRange', 'rainDensityVal']
  ].forEach(([rId, vId]) => {
    const ri = html.indexOf('id="' + rId + '"');
    const vi = html.indexOf('id="' + vId + '"');
    assert.ok(ri > 0 && vi > ri, vId + ' 没有放在 ' + rId + ' 右侧');
  });
  // 统一的 --val-slot / --val-slot-pct（右对齐，滑条位置不变）+ 待办滑条与全局 range 防溢出
  assert.ok(
    css.includes('--val-slot: 30px;') &&
    css.includes('--val-slot-pct: 36px;') &&
    css.includes('--val-slot: calc(36px * var(--ui-s));') &&
    css.includes('--val-slot-pct: calc(44px * var(--ui-s));') &&
    css.includes('.sizeRow .sVal,\n.splitGrid .dualSliders .dVal {') &&
    css.includes('flex: 0 0 var(--val-slot, 30px);') &&
    css.includes('text-align: right;') &&
    css.includes('flex: 1; min-width: 0; height: 16px;') &&
    /#todoSizeGroup > \.sizeRow input\[type=range\],\s*#todoOpacityGroup > \.sizeRow input\[type=range\] \{\s*flex: 1 1 0; min-width: 0; width: 0;\s*\}/.test(css),
    '缺少统一的 --val-slot 数值槽样式或待办滑条防溢出规则');
  // 壁纸旁那两个竖滑块（暗化 / 模糊）保持原样
  assert.ok(html.includes('<div class="sLabel" data-short="暗化">背景暗化程度</div>'), '壁纸旁的竖滑块被误改');
  // 设置面板里不许再出现解释性小字
  assert.ok(!html.includes('class="tSub"'), '设置面板里还有 .tSub 说明');
});

check('v2.7.0：倒计时位置两个选项回到标题右边', () => {
  const css = read('style.css');
  assert.ok(css.includes('#countdownGroup .cdPosRow { flex-direction: row; align-items: center; gap: 14px }'),
    '倒计时位置仍是上下两行');
  assert.ok(css.includes('#countdownGroup .cdPosRow .sideOpts { margin-left: auto'), '两个选项没有靠右');
  assert.ok(!/\.cdPosRow \{ flex-direction: column/.test(css), '窄屏又把倒计时位置改回竖排');
});

check('v2.7.0：引导指针换回指引手', () => {
  const html = read('index.html'), css = read('style.css'), coach = read('coach.js');
  assert.ok(html.includes('<div class="coachCursor" id="coachCursor" aria-hidden="true"></div>'),
    '指针容器里还塞着旧箭头');
  assert.ok(!html.includes('M5.2 3.4 18.6 11'), '旧的白色箭头 SVG 还在');
  assert.ok(coach.includes("StudyUtil.icon('hand')"), '指针没有用回 hand 图标');
  assert.ok(css.includes('.coachCursor .ic { display: block; width: 26px; height: 26px; transform-origin: 12px 3px }'),
    '指针尺寸 / 缩放原点不对');
});

check('v2.7.0：待办那一步先左上再右上，鼠标动不会收回去', () => {
  const coach = read('coach.js'), app = read('app.js');
  assert.ok(coach.includes('lockTodos: true'), '待办那一步没有按住面板');
  assert.ok(coach.includes('isTodoLocked: function () { return active && todoLock && !handoff && !paused; }'), '没有对外暴露锁定状态');
  assert.ok(app.includes('StudyCoach.isTodoLocked()'), 'app.js 没有理会引导的锁定');
  /* v2.7.0：一整段连着演 —— 左上角出现 → 左栏滑出来（不点）→ 滑到右上角
     → 右栏滑出来 → 才在右边点一次「添加待办」。早先是左右各试一遍。 */
  assert.ok((coach.match(/no: 3,/g) || []).length === 1, '待办还是拆成了左右两个子步');
  assert.ok(coach.includes("sel: '#todoZoneLeft', place: 'bottom'"), '待办那一步的目标不是左栏热区');
  assert.ok(coach.includes("enter: 'tl'"), '指针不是从左上角出现');
  assert.ok(coach.includes("{ at: '#todoZoneLeft', dx: 14, dy: 52") && coach.includes("{ at: '#todoZoneRight', dx: 50, dy: 52"),
    '没有先左后右地滑过去');
  assert.ok(coach.includes("{ at: '#todoZoneRight .addBtn'"), '没有在右栏点开新建弹窗');
  assert.ok(!coach.includes("{ at: '#todoZoneLeft .addBtn'"), '左栏也点了「添加待办」（应该只在右边点一次）');
  assert.ok(coach.includes('function zoneEnter(side)') && coach.includes('function zoneLeave(side)'),
    '待办没有走真实的悬停（还是直接加类摆样子）');
  assert.ok(coach.includes("dispatchEvent(new MouseEvent('mouseenter'") && coach.includes("dispatchEvent(new MouseEvent('mouseleave'"),
    '没有派发真实的 mouseenter / mouseleave');
  assert.ok(!coach.includes('左上、右上各一栏待办'), '标题里还写着「左上角 / 右上角」');
  assert.ok(coach.includes('把鼠标移到屏幕左右边缘'), '没有告诉用户「移到屏幕边缘」');
});

check('v2.7.0：欢迎页按加载进度进入（1.5s 起、3s 兜底）', () => {
  const intro = read('intro.js');
  assert.ok(intro.includes('var HOLD_MIN = 1500, HOLD_MAX = 3000, HOLD_STEP = 120;'), '缺最短 / 最长停留');
  assert.ok(intro.includes('function readyToEnter()') && intro.includes("document.fonts.status === 'loading'"),
    '没有自检字体与资源');
  assert.ok(!intro.includes('var HOLD_MS = 3000'), '旧的死等 3 秒还在');
});

check('v2.7.0：词云收尾补洞（空白处补小字 / 中字）', () => {
  const intro = read('intro.js');
  assert.ok(intro.includes('st.fillGaps = function ()'), '没有补洞逻辑');
  assert.ok(intro.includes('if (j.build.fillGaps) j.build.fillGaps();'), '补洞没有接在收尾前');
  assert.ok(intro.includes('gapW < base * 1.7'), '补洞阈值不对');
  assert.ok(intro.includes('base * rand(0.44, 0.68)'), '补的字号不是小字 / 中字');
});

check('v2.4.2（辰笺）：全局更名 + 设置「关于」页', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const swShell = (read('sw.js').match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
  /* 三种名字各归其位：标签页只留主名称「辰笺」；manifest 全名 / 短名；启动页 = 产品全名 */
  assert.ok(html.includes('<title>辰笺</title>'),
    '标签页标题不是主名称「辰笺」（只留两个字）');
  assert.ok(!/<title>[^<]*v\d/.test(html), '标签页标题仍带版本号');
  assert.ok(/name="apple-mobile-web-app-title" content="辰笺"/.test(html), 'iOS 主屏名未改为「辰笺」');
  assert.ok(html.includes('<div class="spName">辰笺 · 自习时钟</div>'), '启动页产品名未更名');
  assert.strictEqual(manifest.name, '辰笺 · 自习时钟', 'manifest 全名不对');
  assert.strictEqual(manifest.short_name, '辰笺', 'manifest 短名不对');
  assert.ok(!html.includes('自习模拟器'), '页面里仍残留旧名「自习模拟器」');
  /* 关于页（2026-12-19 傍晚）：两卡统一「图片 → 主名称 → 备注 → 其他」节奏；
     头部顺序：时钟图标 → 产品名 → slogan（备注）→ 版本号胶囊（底部） */
  assert.ok(html.includes('data-tab="about"') && html.includes('id="tab-about"'), '缺少关于分类');
  const abStart = html.indexOf('class="sGroup aboutWide aboutHero"');
  const abLogo = html.indexOf('class="abLogo"', abStart);
  const abName = html.indexOf('<div class="abName">辰笺</div>', abStart);
  const abVerPos = html.indexOf('id="aboutVer"', abStart);
  const abTag = html.indexOf('<div class="abTag">一款为学生党定制的自习时钟</div>', abStart);
  const abHeroEnd = html.indexOf('class="sGroup aboutWide aboutAuthor"', abStart);
  const abAuthorEnd = html.indexOf('class="sGroup aboutWide aboutIntroText"', abStart);
  assert.ok(abStart > 0 && abLogo > 0 && abLogo < abName && abName < abTag && abTag < abVerPos
    && abVerPos < abHeroEnd && abHeroEnd < abAuthorEnd,
    '关于页头部顺序应为 图标 → 产品名 → slogan（备注）→ 版本号（底部胶囊）');
  assert.ok(!html.includes('class="abShape"') && !css.includes('.abShape') && !html.includes('aboutHeroMain'),
    '关于页仍残留缺角 L 形底板（应拆成普通独立卡片）');
  assert.ok(!app.includes('layoutAboutShape') && !app.includes('runAboutShape') && !app.includes('--ab-arm-top'),
    'app.js 仍残留缺角 L 形路径计算（新布局纯 CSS 排版即可）');
  assert.ok(html.includes('<div class="abName">辰笺</div>'), '关于页缺产品名');
  assert.ok(html.includes('<div class="abTag">一款为学生党定制的自习时钟</div>'), '关于页缺产品全名 / slogan（设计台草稿文案）');
  assert.ok(/<img class="abLogo" src="assets\/icons\/app-icon-192\.png"/.test(html), '关于页图标未沿用现有图标');
  assert.ok(html.includes('id="aboutVer">v2.6.0<'), '关于页缺版本号');
  const abPhrases = ['专注当下', '静候时辰', '化屏为时', '律己以待'];
  assert.ok(html.includes('class="sGroup aboutWide aboutIntroText"') &&
    abPhrases.every((p) => html.includes('<span class="abPhrase">' + p + '</span>')) &&
    !html.includes('专注当下，静候时辰。<br>'),
    '关于页四句短语应拆成四个 .abPhrase 一排显示（不再是两句两行）');
  assert.ok(!html.includes('class="aboutTags"') && !html.includes('class="abMetaList"') && !html.includes('产品介绍'),
    '关于页仍残留长介绍 / 功能标签 / 应用信息');
  const abPane = html.slice(html.indexOf('id="tab-about"'), html.indexOf('<!-- /sBody -->'));
  assert.ok(html.includes('class="abAuthorName">TRG<') && html.includes('class="abAuthorRole">制作人<'),
    '关于页缺作者名 / 备注「制作人」');
  assert.ok(!html.includes('class="aboutQuote"') && !abPane.includes('<div class="sLabel">作者</div>'),
    '作者卡片仍残留已隐藏的引言 / 「作者」小标题');
  assert.ok(html.includes('class="abAvatar"') && html.includes('src="assets/icons/github-avatar.jpg"'),
    '关于页缺作者 GitHub 头像');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/icons/github-avatar.jpg')), 'GitHub 头像文件缺失');
  assert.ok(swShell.includes("'./assets/icons/github-avatar.jpg'"), 'SW 预缓存缺 GitHub 头像');
  assert.ok(html.includes('class="abGithub"') && html.includes('href="https://github.com/TRG-triangle11"')
    && html.includes('target="_blank"') && html.includes('rel="noopener noreferrer"'),
    '关于页缺作者 GitHub 主页链接');
  assert.ok(html.includes('data-ic="github"') && /github:\s*\{[^}]*vb:\s*'0 0 16 16'/.test(read('util.js')),
    'GitHub 图标未进 ICONS');
  assert.ok(/#tab-about\.active \{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);[^}]*gap:\s*10px;/.test(css),
    '关于页未做成「时钟 / 作者」左右两列 + 四句话通栏下面（grid 两列 + 10px 间距）');
  assert.ok(/#tab-about > \.aboutHero \{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*align-items:\s*center;/.test(css),
    '关于页头部没有居中竖排');
  assert.ok(/\.abTag \{[^}]*margin:\s*8px 0 0;[^}]*color:\s*var\(--white-55\)/.test(css) &&
    !/\.abTag \{[^}]*position:\s*absolute/.test(css),
    'slogan 应作为备注行放在主名称下方（版本号已移到最底部）');
  assert.ok(/#tab-about > \.aboutIntroText \{[^}]*grid-column:\s*1 \/ -1;[^}]*display:\s*flex;[^}]*align-items:\s*center;/.test(css) &&
    !/\.aboutIntroText \{[^}]*position:\s*absolute/.test(css) &&
    /\.abPhrase \{[^}]*flex:\s*1 1 0/.test(css) &&
    /\.abPhrase \+ \.abPhrase::before \{[^}]*border-radius:\s*50%/.test(css),
    '四句短语未放在下面通栏（跨两列、一排四等分、圆点分隔）');
  assert.ok(/#tab-about > \.aboutAuthor \{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*justify-content:\s*center;/.test(css) &&
    !/#tab-about > \.aboutAuthor \{[^}]*position:\s*absolute/.test(css),
    '作者卡片应独立成块（不再绝对定位嵌进缺角）');
  assert.ok(/\.abAuthorName\s*\{[^}]*font-weight:\s*700[^}]*font-synthesis:\s*none/.test(css),
    '作者名 TRG 未显式调用字体粗版（700 + font-synthesis: none）');
  assert.ok(/\.abAuthorName\s*\{[^}]*letter-spacing:\s*\.02em/.test(css), '作者名 TRG 字距未收紧');
  assert.ok(css.includes('.abAvatar') && css.includes('.abGithub'), '缺少 GitHub 头像 / 主页链接样式');
  assert.ok(/\.abAvatar \{[^}]*width: 72px; height: 72px;/.test(css) && /width="72" height="72"/.test(html),
    '作者头像偏小（应与头部图标同大 72px）');
  assert.ok(/\.aboutAuthorHead\s*\{[^}]*flex-direction:\s*column[^}]*align-items:\s*center/.test(css) &&
    /#tab-about > \.aboutAuthor \{[^}]*padding:\s*24px 16px 22px;[^}]*justify-content:\s*center;/.test(css) &&
    /\.abGithub \{[^}]*margin:\s*12px 0 0/.test(css),
    '作者卡片内容未居中竖排（头像 → 名字 → 备注 → 按钮）');
  /* 两卡视觉节奏统一：主名称同字体栈同字号同字重（汉字字距 .16em 略放开）/ 备注行同字号同色 / 底部胶囊同材质 */
  assert.ok(/\.abName \{[^}]*font-family:\s*var\(--font-body\);[^}]*font-size:\s*22px; font-weight:\s*700;[^}]*letter-spacing:\s*\.16em/.test(css) &&
    /\.abAuthorName \{[^}]*font-family:\s*var\(--font-body\);[^}]*font-size:\s*22px;[^}]*font-weight:\s*700[^}]*letter-spacing:\s*\.02em/.test(css),
    '左右主名称字体不一致（辰笺应与 TRG 同字体栈 / 22px / 700，汉字字距 .16em）');
  assert.ok(/\.abTag \{[^}]*font-size:\s*12px;[^}]*color:\s*var\(--white-55\)/.test(css) &&
    /\.abAuthorRole \{[^}]*margin-top:\s*8px;[^}]*font-size:\s*12px;[^}]*color:\s*var\(--white-55\)/.test(css),
    '左右备注行不一致（slogan 与「制作人」应同为 12px / white-55）');
  assert.ok(/\.abVer \{[^}]*height:\s*24px;[^}]*padding:\s*0 10px;[^}]*border-radius:\s*999px;[^}]*font-size:\s*11px/.test(css) &&
    /\.abGithub \{[^}]*height:\s*28px;[^}]*padding:\s*0 12px;[^}]*border-radius:\s*999px;[^}]*font-size:\s*12px/.test(css),
    '版本号应比 GitHub 按钮收小一号（24px 高 / 11px 字），GitHub 按钮保持 28px / 12px');
  assert.ok(/\.abLogo \{[^}]*box-shadow:\s*0 6px 16px rgba\(0, 0, 0, \.34\)/.test(css) &&
    /\.abAvatar \{[^}]*box-shadow:\s*0 6px 16px rgba\(0, 0, 0, \.34\)/.test(css),
    '两张卡片顶部图片的投影不一致');
  assert.ok(!/\.abLogo\s*\{[^}]*pointer-events:\s*none/.test(css),
    '关于页图标仍设 pointer-events: none（设计台点击会穿透、选不中它）');
  assert.ok(app.includes("const verEl = $('#aboutVer')"), '关于页版本号未取 U.VERSION');
});

check('v2.4.2：玻璃效果（跟着时钟框 / 默认关 / 只作用在三个数字框上）', () => {
  const html = read('index.html'), css = read('style.css'), app = read('app.js');
  assert.ok(html.includes('id="swClockGlass"'), '设置里缺少玻璃底板开关');
  assert.ok(html.includes('玻璃效果') && !html.includes('玻璃数字框'), '开关名字不是「玻璃效果」');
  assert.ok(!/id="swClockGlass"[^>]*checked/.test(html), '玻璃底板开关默认被勾上（应保持原来的实心暗底）');
  assert.ok(app.includes('clockGlass: false'), '玻璃底板默认值不是关闭');
  assert.ok(app.includes('function applyClockGlass()') && app.includes("classList.toggle('glass'"),
    '玻璃底板没有作用到时钟上');
  assert.ok(app.includes("$('#swClockGlass')") && app.includes('state.settings.clockGlass = this.checked'),
    '玻璃底板开关没有接线');
  /* 跟着「翻页时钟框」走：钟框关掉就变灰、不生效（番茄钟的强制翻页框不能把它带出来） */
  assert.ok(html.includes('id="glassRow"'), '缺少玻璃效果那一行的钩子');
  assert.ok(css.includes('.toggleRow.is-locked'), '钟框关闭时玻璃那一行没有变灰');
  assert.ok(app.includes('const locked = !state.settings.flip'), '玻璃没有跟着时钟框的总开关');
  assert.ok(app.includes('!!state.settings.clockGlass && !locked'), '钟框关掉后玻璃仍然生效');
  assert.ok(app.includes("classList.toggle('is-locked'"), '玻璃那一行没有跟着变灰');
  const flipFn = app.slice(app.indexOf('function applyFlip()'), app.indexOf('/* v2.4.2：时钟的玻璃效果'));
  assert.ok(flipFn.includes('applyClockGlass();'), '切翻页框后没有重算玻璃（钟框关了玻璃还挂着）');
  /* 玻璃只该落在「翻页时钟框」那三个数字框上，不是整块时钟卡片 */
  const gs = css.indexOf('#clock.glass #time.flip .tCell,');
  const glass = css.slice(gs, css.indexOf('}', gs) + 1);
  assert.ok(glass.includes('backdrop-filter: blur(') && glass.includes('saturate('),
    '玻璃没有用「模糊 + 高饱和」的液态玻璃材质');
  assert.ok(glass.includes('inset 0 1px 0 rgba(255, 255, 255, .30)')
    && glass.includes('border-top-color: rgba(255, 255, 255, .26)'),
    '玻璃缺顶缘那道镜面高光（液态玻璃的关键）');
  /* 框底那条细横线现在默认态也去掉了（只在玻璃态隐藏过，用户发现默认也有） */
  assert.ok(!css.includes('#time.flip .tCell::before'),
    '数字框底部那道细横线还在');
  assert.ok(css.includes('#time.flip .tCell::after'), '中间那道翻页铰链线被一起删掉了（应保留）');
  assert.ok(glass.indexOf('background-color') < glass.indexOf('background-image'),
    '玻璃底色被 background 简写冲掉了');
  assert.ok(glass.includes('0 10px 26px rgba(0, 0, 0, .12)'), '玻璃框缺浮起来的投影');
  assert.ok(glass.includes('inset 0 -12px 20px -24px rgba(0, 0, 0, .18)'), '玻璃框缺底部的厚度内影');
  /* 通透 + 不绚丽：照 apple-edition 液态玻璃的结构（低 tint + 斜向 sheen + 提亮），
     饱和度只取原样 110%（以前 250% 放大成彩虹，55% 又压暗成黑砖） */
  const sat = glass.match(/saturate\(\s*([\d.]+)%\s*\)/);
  assert.ok(sat && parseFloat(sat[1]) >= 80 && parseFloat(sat[1]) <= 150,
    '玻璃饱和度过高或过低（<80% 会压暗显厚、>150% 会放大成彩虹）');
  assert.ok(/blur\(\s*3\.5px\s*\)/.test(glass), '模糊半径不对（大了轮廓抹平，就显得不透明）');
  assert.ok(glass.includes('brightness(1.11)'), '缺一点点提亮（没有它框内发黑、显厚）');
  assert.ok(glass.includes('background-color: rgba(10, 14, 20, .20)'), '玻璃底色不对');
  assert.ok(glass.includes('linear-gradient(158deg, rgba(255, 255, 255, .18) 0%'),
    '缺少 apple-edition 那种斜向薄 sheen');
  assert.ok(!/rgba\(255, 255, 255, \.06\) 46%/.test(glass) && !/rgba\(255, 255, 255, \.11\) 100%/.test(glass),
    '整块均匀白渐变回来了（框会被填成灰雾）');
  assert.ok(glass.includes('inset 0 -1px 0 rgba(255, 255, 255, .07)'), '底缘回光没了');
  /* 位置 / 内边距 / 翻页分隔线一律不动：开关一拨数字不能跳 */
  assert.ok(!glass.includes('padding'), '玻璃改了内边距（切换时会顶动数字）');
  assert.ok(!css.includes('#clock.glass::before'), '玻璃还画成整块卡片（应是三个数字框）');
  assert.ok(!app.includes('--glass-top') && !app.includes('layoutClockGlass'),
    '还留着整块卡片的测量逻辑（已不需要）');
  assert.ok(!css.includes('#clock.glass:hover { transform: none'),
    '时钟还在玻璃态下禁止缩放（现在玻璃在数字框上，不需要）');
});

check('v2.4.2：设置收起有淡出 / 计时按钮不误开设置 / 箭头带跟着开始收回去', () => {
  const css = read('style.css'), app = read('app.js');

  /* 收起动画：共享的 visibility:hidden 会抢在过渡开始前生效，面板啪一下消失 */
  assert.ok(!/#settings, #onboard, #ambientPanel \{\s*visibility: hidden/.test(css),
    '设置又被塞回共享的 visibility 规则（收起动画会被抢掉）');
  assert.ok(/#settings \{ visibility: hidden; transition: opacity \.25s ease, visibility 0s linear \.25s \}/.test(css),
    '设置收起的 visibility 没有延后');
  assert.ok(/#settings\.show \{ visibility: visible; transition: opacity \.25s ease, visibility 0s \}/.test(css),
    '设置打开时 visibility 没有立即生效');
  assert.ok(/#ambientPanel \{ visibility: hidden; transition:[^}]*visibility 0s linear \.2s/.test(css),
    '白噪音浮窗收起的 visibility 没有延后');

  /* 计时按钮：btnLabel 会换掉 innerHTML，冒泡到 #clock 时 closest 已经找不到 #timerControls */
  const bind = app.slice(app.indexOf("timerToggleBtn.addEventListener('click'"),
    app.indexOf("elClock.addEventListener('click'"));
  assert.ok((bind.match(/e\.stopPropagation\(\)/g) || []).length >= 4,
    '计时控制栏 / 寄语没有截断冒泡（点一下会顺带弹出设置）');

  /* 箭头带：只在「未开始」时留内边距，开始后整块收回去（并带过渡） */
  assert.ok(/#time\.flip\[data-mode="pomodoro"\] \.tCell,\n#time\.flip\[data-mode="pomodoro"\] #timeGhost \.g \{ transition: padding \.3s/.test(css),
    '箭头带收起没有过渡');
  assert.ok(/html\.pomo-idle #time\.flip\[data-mode="pomodoro"\] \.tCell,[\s\S]{0,260}?padding-top: calc\(var\(--fs, 120px\) \* \.3\)/.test(css),
    '箭头带没有只在未开始时占高度');
  assert.ok(!/#time\.flip\[data-mode="pomodoro"\] \.tCell \{\n  padding-top/.test(css),
    '开始计时后箭头带还占着高度（框收不回去）');
});

check('v2.4.2：全屏后按钮隐去（悬停才浮现）', () => {
  const css = read('style.css');
  const on = css.slice(css.indexOf('#fsBtn.on {'), css.indexOf('#fsBtn.on {') + 320);
  assert.ok(on.includes('opacity: 0 !important'), '全屏态按钮还常亮着（应隐去）');
  const hover = css.slice(css.indexOf('#fsBtn.on:hover'), css.indexOf('#fsBtn.on:hover') + 160);
  assert.ok(hover.includes('opacity: 1 !important'), '全屏态按钮悬停不浮现（找不到退出入口）');
  assert.ok(!css.includes('#fsBtn.on { opacity: .9'), '旧的「全屏态 .9 亮度」还留着');
});


check('v2.4.2：选类栏常态只露图标、悬停展开图标文字并排', () => {
  const css = read('style.css'), app = read('app.js');
  assert.ok(/\.sTabIc \{[\s\S]*?width: 24px; height: 24px/.test(css), '选类栏图标尺寸未放大到 24px');
  assert.ok(/\.sTabLabel \{[\s\S]*?flex: 0 0 auto;[\s\S]*?width: 0; height: auto;[\s\S]*?opacity: 0/.test(css),
    '选类栏文字备注常态未隐藏或缺少 flex: 0 0 auto / height: auto');
  const labelBlock = css.slice(css.indexOf('.sTabLabel {'), css.indexOf('.sTabBtn.is-hot'));
  assert.ok(/font-size: 12px; line-height: 1\.35;/.test(labelBlock), '选类栏展开文字字号应为 12px 且行高 1.35 防裁切');
  assert.ok(!/transform:\s*translateY/.test(labelBlock), '选类栏文字不应再加 translateY 偏移（会显得上偏 / 下偏）');
  assert.ok(!/[;{\s]max-height\s*:/.test(labelBlock), '选类栏文字又用 max-height 过渡了（从 0 撑开会把汉字上下裁成一条缝、看着闪）');
  assert.ok(!/transition\s*:/.test(labelBlock), '选类栏文字仍挂 CSS transition（会跟弹簧引擎逐帧写入的 inline style 打架）');
  const btnBlock = css.slice(css.indexOf('.sTabBtn {'), css.indexOf('.sTabBtn:active'));
  assert.ok(/flex-direction: row/.test(btnBlock), '选类栏按钮展开应为图标与文字并排');
  assert.ok(/height: 41px; min-width: 41px;/.test(btnBlock) && /padding: 0 8.5px; border-radius: 999px;/.test(btnBlock),
    '选类栏按钮常态应为 41×41 正圆（24px 图标 + 左右 8.5px 内边距，与两侧 42px 圆钮视觉等大）');
  assert.ok(!/--sTabD/.test(css), '选类栏仍残留上一版的等径变量');
  /* 弹性 = 跟随指针的弹簧物理（不是固定时长的关键帧 / CSS 曲线） */
  assert.ok(!css.includes('--spring: linear') && !css.includes('sTabsPop'), '选类栏仍残留固定时长的 CSS 弹簧曲线 / 回弹关键帧');
  assert.ok(!/\.sTabs:hover/.test(css) && !css.includes('.sTabs.is-pinned'), '选类栏仍用 :hover 展开 / 高亮钉住（应由 JS 弹簧按指针位置逐帧驱动）');
  assert.ok(css.includes('.sTabBtn.is-hot') && css.includes('.sTabBtn.active.is-hot'), '选类栏缺少指针高亮样式');
  assert.ok(app.includes('initTabsSpring') && app.includes("matchMedia('(hover: hover)')") && app.includes("matchMedia('(prefers-reduced-motion: reduce)')"),
    'app.js 缺少选类栏弹簧引擎 / 触控端与减少动效的守卫');
  assert.ok(app.includes('requestAnimationFrame(tick)') && app.includes('Math.exp(-((px - it.cx) ** 2) / (SIGMA * SIGMA))'),
    'app.js 缺少逐帧弹簧积分与指针邻近度（高斯衰减）计算');
  assert.ok(/step\(it\.open, openTarget, 130 \+ 70 \* q, 0\.82, dt\)/.test(app) && /step\(it\.hot, q, 170, 0\.85, dt\)/.test(app),
    'app.js 缺少 open / hot 两根弹簧（放慢 + 加重阻尼，不再滑手）');
  assert.ok(/HOLD_MS = 240/.test(app) && /EXIT_PAD = 26/.test(app) && /HOT_PAD_X = 10/.test(app),
    '选类栏缺少离开停滞 / 扩大响应区 / 高亮保持区');
  assert.ok(app.includes('const openFor = (it) =>') && app.includes('inside && hotEl === it.btn'),
    '选类栏应只展开指针压着的那一颗（全展开会把目标按钮推走导致点不到）');
  assert.ok(app.includes("document.addEventListener('pointermove', track)") && app.includes("el.addEventListener('pointerenter', track)"),
    'app.js 缺少选类栏指针跟随 / 进出监听（含外扩响应区与停滞计时）');
  assert.ok(app.includes('BULGE') && app.includes('LIFT') && app.includes('it.ic.style.transform'),
    'app.js 缺少指针附近的鼓包 / 上浮 / 图标放大');
  assert.ok(!css.includes('.sTabs:focus-within'), '选类栏仍用 :focus-within（鼠标点过后关掉再打开会卡在展开态）');
  const tabsBlock = css.slice(css.indexOf('.sTabs {'), css.indexOf('.sTabs::-webkit-scrollbar'));
  assert.ok(!/[;\s]width:\s*\d+px/.test(tabsBlock), '选类栏宽度不应写死 px（应由内容撑开）');
  assert.ok(/\.sTabs \{[\s\S]*?gap: 4px;[\s\S]*?padding: 0;/.test(tabsBlock), '选类胶囊未收紧成 42px 高（无内边距 + 41px 按钮 + 描边，与两侧圆钮视觉等大）');
  assert.ok(/@media \(hover: none\) \{[\s\S]*?\.sDock \{ --side: calc\(48px \* var\(--ui-s\)\); --gap: 10px;[\s\S]*?\.sTabPill \{[\s\S]*?linear-gradient\(150deg,[\s\S]*?rgba\(76, 175, 125, \.44\)[\s\S]*?\.sTabLabel \{[\s\S]*?opacity: 0;/.test(css),
    '触控端选类栏应为「01 伸缩标签」模式（翠绿玻璃胶囊，未选中标签收起）');
  /* 触控端底栏：按住滑动（伸缩标签）；PC 端启用常驻滑动胶囊 + 悬停展开 */
  assert.ok(app.includes('const touchMode = !HOVER') && app.includes("el.addEventListener('pointerdown', touchDown)") && app.includes("el.addEventListener('pointermove', touchMove)") && app.includes('const openFor = (it) => (((inside && hotEl === it.btn)'),
    '触控端选类栏缺少按住滑动或 PC 端 openFor 缺失');
  assert.ok(app.includes('function applyUiScale()') && app.includes("setProperty('--ui-s'") && css.includes('--ui-s: 1;'), '缺少按分辨率自适应缩放（--ui-s）');
  assert.ok(/@media \(hover: hover\) \{\s*\.sSearch:not\(\.expanded\):hover \{/.test(css) && !/^\.sSearch:not\(\.expanded\):hover,/m.test(css),
    '搜索悬停弹出仍对触控端生效（点击会先左弹再展开、卡顿）');
  assert.ok(css.includes('.coachGo {') && !css.includes('（试试吧！）'), '「试试吧」应像标题一样单独突出显示，不混在正文');
  /* 顶部标题跟随当前分类 */
  assert.ok(app.includes("appearance: '字体'") && app.includes("backdrop: '外观'") && app.includes("focus: '专注'") && app.includes("'date-todo': '待办'") && app.includes("about: '关于'"),
    '设置标题未按分类映射为两个字的主名称（字体 / 外观 / 专注 / 待办 / 关于）');
  assert.ok(app.includes('setTabTitle(btn.dataset.tab)'), '切换分类时未同步顶部标题');
});

check('触控端细节（底栏对齐 / 底栏宽度跟随 / 介绍页宋体 / 词云清晰度 / 引导框）', () => {
  const css = read('style.css'), app = read('app.js'), tour = read('tour.js'), intro = read('intro.js'),
    sw = read('sw.js'), coach = read('coach.js');
  /* 触控端底栏三块不等宽（搜索圆钮 / 选类胶囊 / 引导带字胶囊）：
     胶囊必须钉在搜索钮右侧 --gap 处，居中会往右压到引导胶囊上 */
  assert.ok(/@media \(hover: none\) \{[\s\S]*?\.sTabs \{\s*left: calc\(var\(--side\) \+ var\(--gap\)\); transform: translate\(0, -50%\);/.test(css),
    '触控端选类胶囊仍居中定位（底栏三块不等宽时会压到右侧引导胶囊）');
  assert.ok(/#settingsBox\.search-open \.sDock > \.sTabs \{ transform: translate\(0, -50%\) scale\(\.9\); \}/.test(css),
    '触控端搜索展开时选类胶囊淡出未保持左对齐（会往左跳一下）');
  /* 底栏总宽随内容变化重算：字体加载完 / 缩放变化 / 弹簧回弹静止都要重算，否则胶囊长出底栏压住引导钮 */
  assert.ok(app.includes('syncDockFn') && app.includes('tabsEl._restW || tabsEl.offsetWidth') &&
    app.includes('new ResizeObserver(() => syncDockSize())'),
    '底栏总宽（--dock-w）未在选类胶囊静止宽度变化时重算（胶囊会压到引导钮上）');
  assert.ok(app.includes('if (!inside && !kbFocus) {') && app.includes("setDockExtraFn = (extra) =>"),
    '底栏弹性撑开未区分「展开态静止」与「收起态静止」（指针压着时会把展开宽度记成静止宽度，底栏缩回去）');
  /* 介绍页四个标题统一宋体：随项目分发的 Tour Serif（Noto Serif SC 分片），iPad 不再掉成系统字体 */
  const serifFaces = (css.match(/@font-face \{ font-family: 'Tour Serif';/g) || []).length;
  assert.ok(serifFaces >= 10, '介绍页宋体分片 @font-face 数量不足（应覆盖四个标题全部字符）');
  assert.ok(/\.tourTitle \{[\s\S]*?font-family: "Tour Serif", "Noto Serif SC"/.test(css) && tour.includes('"Tour Serif"'),
    '介绍页标题字体栈首位不是随项目分发的 Tour Serif（iPad 会掉成系统字体）');
  assert.ok(sw.includes('./assets/fonts/tour-serif-106.woff2?v=fonts1') && sw.includes('./assets/fonts/tour-serif-119.woff2?v=fonts1'),
    'Service Worker 未预缓存介绍页宋体分片（离线时介绍页会掉回系统字体）');
  /* 词云画布按真实 DPR 出图，iPad 2x 屏不再用 1.5 倍位图拉伸发虚 */
  assert.ok(/cloudDpr = dpr;/.test(intro) && !intro.includes('Math.min(1.5, dpr)'),
    '词云画布仍被限制在 1.5 倍（iPad 2x 屏字会发虚）');
  /* 引导高亮框动态跟随目标、且「轮到你试试吧！」是标题式强调 */
  assert.ok(coach.includes('spotGeom') && coach.includes('syncSpot') && coach.includes('setInterval(syncSpot, 90)'),
    '引导高亮框未动态跟随目标矩形（模式栏 / 浮窗展开后框不全）');
  assert.ok(/\.coachGo \{[\s\S]*?font-size: 15\.5px;[\s\S]*?text-shadow:/.test(css) && !/\.coachGo \{[^}]*background-color/.test(css),
    '「轮到你试试吧！」未做成与引导标题同级的强调文字（不应是胶囊底）');
  /* 触控端面板比例（2026-12-20）：用户嫌之前 680px*ui-s（816px）太大，回到老版本
     580px 基准稍大一点；ui-s 同步压到 1.05~1.12，实测面板约 609~650px（占屏 ~56%） */
  assert.ok(/@media \(hover: none\) \{[\s\S]*?#settingsBox \{\s*width: min\(94vw, calc\(580px \* var\(--ui-s\)\)\);/.test(css),
    '触控端设置面板未回到 580px 基准（比例过大）');
  /* 缩放系数同步压小：分母 820→960、上限 1.3→1.12、下限 1.06→1.05，
     常见 iPad（1180×820/1080×810/1024×768）落 1.05、1366×1024 落 1.12。 */
  assert.ok(app.includes('Math.max(1.05, Math.min(1.12, Math.sqrt(W * H) / 960))') &&
    !app.includes('Math.max(1.06, Math.min(1.3, Math.sqrt(W * H) / 820))'),
    '触控端 --ui-s 缩放未压小（整体比例仍过大）');
  /* 触控端设置内容适配：面板拉宽后不能只放大底栏 —— 横向滑条改成实心胶囊条、
     步进器箭头热区放大到手指能点、开关 / 分段按钮 / 小按钮同步放大 */
  assert.ok(/#settingsBox \.sBody input\[type=range\]:not\(#dimRange\):not\(#blurRange\) \{\s*height: calc\(26px \* var\(--ui-s\)\);\s*padding: calc\(3px \* var\(--ui-s\)\);[\s\S]*?background-size: 100% 100%;/.test(css) &&
    /#settingsBox \.sBody input\[type=range\]:not\(#dimRange\):not\(#blurRange\)::-webkit-slider-runnable-track \{[\s\S]*?var\(--fill, 50%\)/.test(css) &&
    /#settingsBox \.sBody input\[type=range\]:not\(#dimRange\):not\(#blurRange\)::-webkit-slider-thumb \{[\s\S]*?width: calc\(20px \* var\(--ui-s\)\);[\s\S]*?opacity: 1;/.test(css) &&
    /\.numStepper\.sm \{ height: calc\(40px \* var\(--ui-s\)\);/.test(css) &&
    /\.numStepper\.sm \.nsBtns \{ width: calc\(32px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.dateAdjustRow \.numStepper\.sm \.nsInput\.sm \{ width: calc\(44px \* var\(--ui-s\)\) !important; \}/.test(css) &&
    /\.switch \{ width: calc\(52px \* var\(--ui-s\)\); height: calc\(29px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.sideOpt, \.posOpt \{\s*min-height: calc\(40px \* var\(--ui-s\)\);/.test(css),
    '触控端设置内容未做触控适配（横向滑条胶囊条 / 步进器箭头热区 / 开关 / 分段按钮）');
  /* 触控端排版：普通行距与进度条行距统一 12*ui-s + 淡分割线、
     滑条 16*ui-s、卡片内边距与网格缝收紧、显示名句卡垂直居中、目标名称输入框与分段控件等高、关于页文字放大 */
  assert.ok(/\.sBody \{\s*\/\*[\s\S]*?\*\/\s*--toggles-gap: calc\(12px \* var\(--ui-s\)\);\s*--slider-row-gap: calc\(12px \* var\(--ui-s\)\);/.test(css) &&
    /\.sBody \.toggles \{ gap: var\(--toggles-gap\); \}/.test(css) &&
    /\.sBody \.toggleRow \{ min-height: calc\(42px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.sBody > \.sTabPane\.bento \{ gap: calc\(10px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.sBody > \.sTabPane > \.sGroup \{\s*padding: calc\(12px \* var\(--ui-s\)\) calc\(15px \* var\(--ui-s\)\) calc\(14px \* var\(--ui-s\)\);/.test(css) &&
    /#tab-backdrop > #mottoGroup \{\s*display: flex; flex-direction: column; justify-content: center;/.test(css) &&
    /\.targetNameInput \{ min-height: calc\(44px \* var\(--ui-s\)\); \}/.test(css) &&
    !/#countdownSizeGroup \.sizeRow \{ max-width: calc\(420px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.abPhrase \{ font-size: calc\(16px \* var\(--ui-s\)\); color: var\(--white-80\); \}/.test(css),
    '触控端排版未按新规格收紧（正文行距 / 卡片内边距 / 名句卡居中 / 输入框等高 / 关于页字号）');
  /* 触控端字号与行距配套：正文标题 16*ui-s、灰字标签提亮、子开关与入口文案放大；
     否则行距放宽后字还是 13px 灰字，看起来又小又淡 */
  assert.ok(/\.sBody \.tName \{ font-size: calc\(16px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.sBody \.sLabel \{ font-size: calc\(16px \* var\(--ui-s\)\); color: var\(--white-85\); \}/.test(css) &&
    /#dateShowGroup \.subToggle span \{ font-size: calc\(15px \* var\(--ui-s\)\); \}/.test(css) &&
    /\.sBody \.compactEntry \.feName \{ font-size: calc\(14px \* var\(--ui-s\)\); color: var\(--white-80\); \}/.test(css) &&
    /\.sBody \.miniHint \{ font-size: calc\(12\.5px \* var\(--ui-s\)\); color: var\(--white-60\); \}/.test(css),
    '触控端正文 / 灰字标签未跟着行距一起放大提亮');
  /* 触控端浮层：日历格子、待办新增弹窗、待办条目同步放大；四句短语圆点居中在块边界 */
  assert.ok(/\.datePickerPopover \{\s*width: calc\(340px \* var\(--ui-s\)\);/.test(css) &&
    /#todoAddBox \.taSideOpts \.sideOpt \{\s*min-height: calc\(40px \* var\(--ui-s\)\);/.test(css) &&
    /#settingsBox \.stTodoItem \.ck \{\s*flex-basis: calc\(20px \* var\(--ui-s\)\);/.test(css) &&
    /\.abPhrase \+ \.abPhrase::before \{[\s\S]*?margin-left: -1\.5px;/.test(css),
    '触控端浮层（日历 / 待办弹窗 / 待办条目）未放大，或四句短语分隔圆点未居中');
  /* 外观页暗化 / 模糊的竖排标签：跟随胶囊居中（胶囊中心 = 卡片中心 - 9px），
     不再写死 76px —— 面板拉宽 / 卡片被网格拉伸后竖排字会飘到胶囊上半截 */
  assert.ok(/#tab-about > \.aboutHero/.test(css) &&
    /#tab-backdrop > #dimGroup > \.sLabel,\s*#tab-backdrop > #blurGroup > \.sLabel \{[\s\S]*?order: 2;/.test(css),
    '外观页标签未下移到胶囊下方');
  /* 触控端底栏：「01 伸缩标签」翠绿玻璃胶囊 + 定宽排开邻居 + 拖动划选提交 */
  assert.ok(/\.sTabPill \{[\s\S]*?border-radius: 999px;[\s\S]*?box-shadow:[\s\S]*?opacity: 0;/.test(css) &&
    /@media \(hover: none\) \{[\s\S]*?\.sTabPill \{[\s\S]*?opacity: 1;/.test(css) &&
    /\.sTabBtn\.active::before,\s*\.sTabBtn\.is-hot::before,\s*\.sTabBtn\.active\.is-hot::before \{ background-color: transparent; box-shadow: none; \}/.test(css) &&
    /\.sTabs \{\s*left: calc\(var\(--side\) \+ var\(--gap\)\);[\s\S]*?overflow: visible;/.test(css),
    '触控端指示胶囊样式缺失（常驻 / 选中薄片让位 / 不裁剪投影）');
  assert.ok(app.includes("pill.className = 'sTabPill'") && app.includes('el.insertBefore(pill, el.firstChild)') &&
    app.includes('stepSpring(vSpring, m.goal, 155, 0.68, dt)') &&
    app.includes('stepSpring(wSpring, 1, 145, 0.76, dt)') &&
    app.includes('stepSpring(bounceS, 0, 170, 0.54, dt)') &&
    app.includes('const edgeFromClientX = (clientX) =>') &&
    app.includes('stepSpring(edgeS, targetEdge, 320, 0.76, dt)') &&
    app.includes('stepSpring(edgeS, 0, 180, 0.50, dt)') &&
    app.includes('const vFromClientX = (clientX) =>') &&
    app.includes('const weightsFromV = (v) =>') &&
    app.includes('if (scrubbing) {'),
    '触控端缺少先快后慢弹性动画 / 边缘拉伸挤压回弹 / 连续跟手划选');
  assert.ok(app.includes("el.classList.add('is-dragging')") && app.includes("el.classList.remove('is-dragging')") &&
    app.includes('target.click()') && app.includes('blockClick') &&
    app.includes("el.addEventListener('click', (e) => {") && app.includes('if (!blockClick) return;') &&
    app.includes('const activeIdx = items.findIndex'),
    '触控端点击同步 / 拖动松手提交切换 / 拦截重复 click 逻辑缺失');
  /* 触控端防裁字机制：.sTabLabel / .sGuideLabel 禁用 1em 截断，measureTouch 临时放宽按钮宽并使用 scrollWidth */
  const touchTabLabelBlock = css.slice(css.indexOf('  .sTabLabel {'), css.indexOf('  .sTabBtn:hover {'));
  const touchGuideLabelBlock = css.slice(css.indexOf('  .sGuideLabel {'), css.indexOf('  .sBody { padding-bottom'));
  assert.ok(
    touchTabLabelBlock.includes('flex: 0 0 auto;') &&
    touchTabLabelBlock.includes('height: auto;') &&
    touchTabLabelBlock.includes('line-height: 1.35;') &&
    !touchTabLabelBlock.includes('height: 1em') &&
    touchGuideLabelBlock.includes('height: auto;') &&
    touchGuideLabelBlock.includes('line-height: 1.35;') &&
    !touchGuideLabelBlock.includes('height: 1em') &&
    app.includes("it.btn.style.width = 'auto';") &&
    app.includes('const sw = it.label.scrollWidth || 0;'),
    '触控端底栏文字防裁切（height: auto / line-height: 1.35 / measureTouch scrollWidth）缺失');
  const hoverPillBlock = css.slice(css.indexOf('@media (hover: hover) {\n  .sTabPill'), css.indexOf('/* 引导圆钮'));
  assert.ok(/@media \(hover: hover\) \{\s*\.sTabPill \{\s*opacity: 1;/.test(css) &&
    hoverPillBlock.includes('rgba(76, 175, 125, .44)') &&
    !hoverPillBlock.includes('.sTabBtn.is-hot::before') &&
    !hoverPillBlock.includes('.sTabBtn:hover::before') &&
    app.includes('const it = items.find((x) => x.btn.classList.contains(\'active\')) || items[0];') &&
    app.includes('step(pillX, pt.cx, 230, 0.78, dt)') &&
    app.includes('Math.min(0.12, Math.abs(pillX.v) * 0.00010)'),
    'PC 端未统一翠绿胶囊配色、未保留淡色悬停预览或未锚定选中项');
  /* 触控端搜索：展开向右弹性过冲；收起不再向左跳（:focus-visible 短框预览只对 hover 设备生效，
     --dock-w 的量测基准改为选类胶囊高度，不再受搜索过渡中途宽度影响） */
  assert.ok(/@media \(hover: hover\) \{\s*\.sSearch:not\(\.expanded\)\.is-peek,\s*\.sSearch:not\(\.expanded\):has\(\.sSearchToggle:focus-visible\) \{/.test(css) &&
    /@media \(hover: hover\) \{\s*\.sSearch:not\(\.expanded\)\.is-peek \.sSearchLabel,\s*\.sSearch:not\(\.expanded\):has\(\.sSearchToggle:focus-visible\) \.sSearchLabel \{/.test(css),
    '短搜索框预览（is-peek / :focus-visible）仍对触控端生效（收起长条时会先向左跳一下）');
  /* 触控端搜索弹簧：宽度不再走 CSS transition，改由 JS 弹簧逐帧驱动（展开过冲 / 收起顺滑），
     按下圆钮 / 放大镜有弹性放大 + 上浮，展开瞬间图标有脉冲回弹 */
  assert.ok(/\.sSearch \{\s*padding: 0; overflow: hidden;\s*transition: border-color \.2s ease, background-color \.2s ease, color \.12s;/.test(css) &&
    /\.sSearch\.expanded \{\s*transition: border-color \.2s ease, background-color \.2s ease, color \.12s;/.test(css) &&
    !/\.sSearch\.expanded \{\s*transition: left \.26s/.test(css),
    '触控端搜索仍在使用 CSS width / left transition（死板弹出，没有弹簧物理）');
  assert.ok(app.includes('const spTick = (now) =>') && app.includes('const spApply = () =>') &&
    app.includes('spStep(spW, targetW, expanded ? 270 : 240, expanded ? 0.58 : 0.62, dt)') &&
    app.includes('spStep(spPress, targetPress, 380, 0.56, dt)') &&
    app.includes('spStep(spPulse, 0, 210, 0.46, dt)') &&
    app.includes('spPulse.x = 1') &&
    app.includes('spPulse.x = -0.85') &&
    app.includes('if (!expanded && spW.x < side * 0.82) { spW.x = side * 0.82; spW.v = 0; }') &&
    app.includes('searchEl.style.width = w.toFixed(2) + \'px\'') &&
    app.includes('const roundness = expanded ? 0 :') &&
    app.includes("searchEl.addEventListener('pointerdown', pullDown)") &&
    app.includes("window.addEventListener('pointermove', pullMove)") &&
    app.includes('spW.x = dx >= 0 ? Math.min(maxW, side + dx) : Math.max(side * 0.94, side + dx * 0.22)') &&
    app.includes('spW.x = dx <= 0 ? Math.max(side, pullW0 + dx)') &&
    app.includes('const closing = dx <= -36 || spW.x < pullW0 * 0.62') &&
    app.includes('spBlockClick') &&
    /\.sSearch:not\(\.expanded\), \.sSearchToggle \{\s*touch-action: none;/.test(css),
    '触控端搜索缺少弹簧驱动 / 跟手拖动（按住拉开跟手、松手提交、放大镜向左拖收窄 / 未禁掉浏览器横向手势）');
  /* 桌面端搜索同样走弹簧（和选类按钮一套物理）：悬停短框 / 点击展开长条逐帧积分，
     不再用 CSS 的 width / left transition；悬停时图标放大 + 上浮同选类按钮的 hot 态 */
  assert.ok(app.includes("window.matchMedia('(hover: hover)').matches") &&
    app.includes('const spPeek = () =>') &&
    app.includes('const spTarget = () =>') &&
    app.includes('spStep(spW, tg.w, k, zeta, dt)') &&
    app.includes('spStep(spL, tg.l, k, zeta, dt)') &&
    app.includes('spStep(spHot, tg.hot, 170, 0.85, dt)') &&
    app.includes('const k = expanded ? 150 : 190, zeta = expanded ? 0.82 : 0.86;') &&
    app.includes("searchIcon.style.transform = `scale(${(1 + 0.12 * h).toFixed(3)})`") &&
    app.includes('searchEl.style.left = spL.x.toFixed(2) + \'px\'') &&
    /\.sSearch \{\n  position: absolute; left: 0; top: 50%; z-index: 3;[\s\S]*?transition: border-color \.2s ease, background-color \.2s ease, color \.12s;/.test(css) &&
    !/\.sSearch \{\n  position: absolute; left: 0; top: 50%; z-index: 3;(?:(?!\n\})[\s\S])*?transition: (?:left|width)/.test(css) &&
    /\.sSearch:not\(\.expanded\):active \{ transform: translateY\(-50%\) scale\(\.97\); \}/.test(css),
    '桌面端搜索未接上弹簧（仍是 CSS width / left 固定曲线，比选类按钮快且硬）');
  /* 桌面端收起时「搜索」二字不能错位向右漂：label 不再做 -6px 横向滑入，占位字起点统一交给 input 的
     margin-left: 40px（圆钮 / 短框 / 长条三态一致，padding 不再跳变），收起时 placeholder 快速淡出、label 原位淡入 */
  assert.ok(/\.sSearchLabel \{[\s\S]*?left: 40px;[\s\S]*?transform: translate\(0, -50%\);[\s\S]*?transition: opacity \.2s ease;/.test(css) &&
    /\.sSearch \{\n  position: absolute; left: 0; top: 50%; z-index: 3;[\s\S]*?padding: 0 10px 0 0;/.test(css) &&
    /\.sSearch input \{[^}]*margin: 0 0 0 40px;[^}]*transition: opacity \.12s ease;\s*\}/.test(css) &&
    /@media \(hover: none\) \{[\s\S]*?\.sSearch input \{[^}]*margin-left: 0;/.test(css) &&
    /\.sSearch\.expanded input \{ opacity: 1; pointer-events: auto; transition: opacity \.16s ease \.08s; \}/.test(css) &&
    !/\.sSearchLabel \{[^}]*translate\(-6px/.test(css),
    '桌面端收起时「搜索」二字仍会向右漂 / 与占位字错位（label 横向滑入或收起延迟淡出）');
  /* 桌面端不能被触控适配带偏：输入框占位字仍走公共的淡入淡出，触控的「立即隐藏」只在 hover:none 里覆盖 */
  assert.ok(/@media \(hover: none\) \{[\s\S]*?\.sSearch input \{ font-size: calc\(15px \* var\(--ui-s\)\); margin-left: 0; transition: none; \}/.test(css) &&
    /@media \(hover: none\) \{[\s\S]*?\.sSearch\.expanded input \{ transition: opacity \.14s ease \.1s; \}/.test(css),
    '触控端搜索占位字的隐藏 / 淡入规则丢失（收起时「搜索」二字会从圆钮里漏出来）');
  const syncSeg = app.slice(app.indexOf('const syncDockSize ='), app.indexOf('setDockExtraFn = (extra)'));
  assert.ok(syncSeg.includes('const sidePx = tabsEl.offsetHeight || 42;') &&
    !syncSeg.includes('searchEl.offsetWidth'),
    '触控端底栏宽度仍在量搜索框宽度（搜索收起过渡中会把 --dock-w 算大、整条底栏向左跳）');
  /* 触控端搜索收起时占位字不能漏出来：输入框立即隐藏（transition: none）+ 圆钮裁剪溢出 + 隐藏桌面用 label */
  assert.ok(/\.sSearch input \{[^}]*transition: none;/.test(css) &&
    /\.sSearch\.expanded input \{[^}]*transition: opacity \.14s ease \.1s;/.test(css) &&
    /\.sSearch \{\s*padding: 0; overflow: hidden;/.test(css) &&
    /\.sSearchLabel \{[^}]*display: none; \}/.test(css),
    '触控端搜索收起时占位字未立即隐藏 / 未裁剪溢出（「搜索」二字会闪现到圆钮外）');
});

check('设置面板视觉分区（顶栏标题胶囊 / 正文 / 底栏三件套）', () => {
  const css = read('style.css'), html = read('index.html'), util = read('util.js'), app = read('app.js');
  const box = css.slice(css.indexOf('#settingsBox {'), css.indexOf('#settings.show #settingsBox'));
  assert.ok(/padding: 14px 16px;/.test(box), '设置外框内边距未收紧，分区没有呼吸位');
  /* 顶栏：去掉视觉阴影，只留标题胶囊（与底栏同形）+ 间距 */
  const header = css.slice(css.indexOf('.sHeader {'), css.indexOf('.sTitle {'));
  assert.ok(/min-height: 42px;/.test(header) && /margin-bottom: 10px;/.test(header), '顶栏高度 / 与正文的间距不对');
  assert.ok(!/background|border:|box-shadow|border-radius/.test(header), '顶栏仍残留视觉阴影 / 底色（应只靠边距分区）');
  const title = css.slice(css.indexOf('.sTitle {'), css.indexOf('.sHeader h2'));
  assert.ok(/border-radius: 999px;/.test(title), '标题区域未做成和底栏同形的圆角胶囊');
  assert.ok(/height: 42px; padding: 0 24px;/.test(title), '标题胶囊高度 / 左右内边距不对');
  assert.ok(/background-color: var\(--pill-bg, rgba\(255, 255, 255, \.02\)\);/.test(title) &&
    /border: \.5px solid var\(--pill-border, rgba\(255, 255, 255, \.20\)\);/.test(title) &&
    /rgb\(255 255 255 \/ var\(--pill-hi, \.12\)\)/.test(title) &&
    !/rgba\(14, 18, 25, \.52\)/.test(title),
    '标题胶囊未做自适应配色（应走 --pill-* 变量，深色底用暗玻璃 / 明亮底用通透浅玻璃）');
  assert.ok(app.includes('function applyTitleTone()') && app.includes('function bgTitleLuma(') &&
    app.includes("setProperty('--pill-bg'") && app.includes("setProperty('--pill-hi'") &&
    app.includes('applyTitleTone();'),
    '标题胶囊缺少按壁纸亮度自适应写 --pill-* 变量的逻辑');
  assert.ok(/backdrop-filter: blur\(16px\) saturate\(160%\)/.test(title), '标题胶囊缺少毛玻璃');
  /* 正文：只留 12px 内边距，去掉暗底 / 描边 / 内阴影 */
  const content = css.slice(css.indexOf('.sContent {'), css.indexOf('.sSearchResults {'));
  assert.ok(/padding: 12px 12px 0;/.test(content), '正文缺少内边距');
  assert.ok(!/background|border|box-shadow|border-radius/.test(content), '正文仍残留视觉阴影 / 面板底（应只靠边距分区）');
  assert.ok(/\.sMain \{[\s\S]*?margin-bottom: 62px;/.test(css), '正文没有给底栏让出独立一栏');
  const body = css.slice(css.indexOf('.sBody {'), css.indexOf('.sBody > .sTabPane > .sGroup {'));
  assert.ok(!/padding-bottom: 72px/.test(body), '正文仍在底部垫高 72px（内容还从底栏底下穿过）');
  assert.ok(/padding: 0 2px 14px;/.test(body), '正文内边距未改成四周留白');
  const results = css.slice(css.indexOf('.sSearchResults {'), css.indexOf('.sSearchResults::-webkit-scrollbar'));
  assert.ok(/top: 12px; left: 12px; right: 12px;/.test(results) && /max-height: calc\(100% - 24px\);/.test(results),
    '搜索结果未对齐正文内边距 / 仍扣着旧的 72px');
  /* 底栏：搜索圆钮 + 选类胶囊 + 引导圆钮同排居中 */
  const dock = css.slice(css.indexOf('.sDock {'), css.indexOf('#settings.show .sDock'));
  assert.ok(/position: absolute; left: 50%; bottom: 14px;/.test(dock), '底栏未定位在面板底部中央');
  assert.ok(/--side: 42px;[\s\S]*?--gap: 10px;[\s\S]*?--dock-w: 326px;[\s\S]*?--dock-h: 42px;[\s\S]*?width: var\(--dock-w\); height: var\(--dock-h\);/.test(dock),
    '底栏舞台尺寸 / 两侧圆钮与胶囊间距变量不对（应与选类圆钮同径 42、间距 10）');
  assert.ok(app.includes('syncDockSize') && app.includes("setProperty('--dock-w'") && app.includes("setProperty('--dock-h'"),
    'app.js 未按实际内容写入底栏舞台尺寸');
  const tabs = css.slice(css.indexOf('.sTabs {'), css.indexOf('.sTabs::-webkit-scrollbar'));
  assert.ok(/position: absolute; left: 50%; top: 50%; z-index: 2;/.test(tabs), '选类胶囊未居中钉在底栏舞台');
  const guide = css.slice(css.indexOf('.sGuide {'), css.indexOf('.sGuideIc {'));
  assert.ok(/width: 42px; height: 42px; padding: 0 9px;/.test(guide) && /border-radius: 999px;/.test(guide), '引导圆钮未与选类按钮同径（42px 正圆）');
  assert.ok(/left: calc\(var\(--dock-w\) - var\(--side\)\);/.test(guide) && /width: 78px;/.test(guide), '引导圆钮应钉在右端、悬停向外伸长且图标原地不动（78px，文字不贴边）');
  assert.ok(/\.sGuideIc \{[\s\S]*?width: 24px; height: 24px/.test(css), '引导图标应与选类图标同大（24px）');
  assert.ok(/background-color: rgba\(14, 18, 25, \.52\);/.test(guide) && /backdrop-filter: blur\(22px\) saturate\(190%\)/.test(guide),
    '引导圆钮缺少底栏同款液态玻璃');
  assert.ok(/\.sGuide:hover \.sGuideLabel,\s*\.sGuide:focus-visible \.sGuideLabel,\s*\.sGuide\.is-peek \.sGuideLabel \{[\s\S]*?width: 26px; margin-left: 6px;/.test(css),
    '引导圆钮悬停未展开「引导」文字');
  /* 搜索圆钮：悬停弹出「原来的搜索框缩短版」（--pop 96px，图标钉在原地 + 灰色占位字「搜索」），
     点击后占满底栏 + 引导/胶囊淡出 */
  assert.ok(/--pop: 96px;/.test(dock) && /@media \(hover: hover\) \{\s*\.sSearch:not\(\.expanded\):hover \{\s*left: calc\(var\(--side, 42px\) - var\(--pop, 96px\)\);\s*width: var\(--pop, 96px\);/.test(css) && /\.sSearch:not\(\.expanded\)\.is-peek,\s*\.sSearch:not\(\.expanded\):has\(\.sSearchToggle:focus-visible\) \{\s*left: calc\(var\(--side, 42px\) - var\(--pop, 96px\)\);/.test(css),
    '搜索圆钮悬停未向左弹出短搜索框（右缘钉住、left 取负，--pop 96px，且只对 hover 设备生效）');
  assert.ok(/\.sSearchToggle \{\s*position: absolute; left: 8.5px;/.test(css) && !/hover \.sSearchToggle/.test(css),
    '搜索图标悬停时不应位移（必须钉在圆钮原位）');
  assert.ok(/\.sSearchLabel \{[\s\S]*?left: 40px;[\s\S]*?color: var\(--white-40\);/.test(css) &&
    /\.sSearch input \{[^}]*margin: 0 0 0 40px;/.test(css) &&
    /@media \(hover: hover\) \{\s*\.sSearch:not\(\.expanded\):hover \.sSearchLabel \{\s*opacity: 1;/.test(css) &&
    /\.sSearch:not\(\.expanded\)\.is-peek \.sSearchLabel,\s*\.sSearch:not\(\.expanded\):has\(\.sSearchToggle:focus-visible\) \.sSearchLabel \{\s*opacity: 1;/.test(css),
    '搜索悬停未显示灰色占位字「搜索」，或占位字与图标间距 / 展开 placeholder 起点未对齐（应同为 40px）');
  assert.ok(!/translate: calc\(var\(--pop\) - var\(--side\)\) 0;/.test(css) && !/\.sDock > \.sSearch:not\(\.expanded\):hover ~ \.sTabs/.test(css),
    '搜索向左弹出后仍残留把选类胶囊 / 引导钮向右推开的规则');
  assert.ok(/\.sSearch:not\(\.expanded\)::before \{\s*content: ''; position: absolute; inset: -9px;/.test(css) &&
    /\.sGuide::before \{\s*content: ''; position: absolute; inset: -9px;/.test(css),
    '搜索 / 引导圆钮缺少外扩 9px 的隐形响应热区');
  assert.ok(/bindStickyHover\(wrap, 'is-peek', 240\)/.test(app) && /bindStickyHover\(reopenBtn, 'is-peek', 240\)/.test(app),
    '搜索 / 引导圆钮缺少悬停停滞（移出后延迟 240ms 收回）');
  assert.ok(/\.sSearchIcon \{[\s\S]*?stroke-width: 2\.5;/.test(css) && /<svg class="sSearchIcon" viewBox="0 0 24 24"/.test(html) && !/viewBox="-3 1/.test(html),
    '搜索图标未重绘（居中 viewBox + 2.5 加粗圆头圆角）');
  assert.ok(/\.sClose \{\s*width: 36px; height: 36px;[\s\S]*?border-radius: 50%;/.test(css), '右上角关闭钮未改成圆形');
  assert.ok(/\.sTitle \{[\s\S]*?transition: transform \.44s cubic-bezier\(\.32, 1\.62, \.5, 1\)/.test(css) &&
    /\.sTitle:hover \{\s*transform: translate\(-50%, -50%\) scale\(1\.055\);/.test(css) &&
    /@keyframes sTitlePop \{[\s\S]*?\.sTitle\.is-pop \{ animation: sTitlePop/.test(css) &&
    app.includes("titlePill.classList.add('is-pop')"),
    '顶部标题胶囊缺少弹性悬停 / 切换回弹互动');
  assert.ok(/\.sSearchToggle \{ left: calc\(13px \* var\(--ui-s\)\); width: calc\(22px \* var\(--ui-s\)\); height: calc\(22px \* var\(--ui-s\)\); \}/.test(css),
    '触控端搜索图标未在放大后的圆钮内居中（13 + 11 = 24 = 48/2）');
  /* 2026-12-20 卡顿修复：底栏让位宽度改由弹簧状态算出（extraPx），不再在 apply() 里
     读 el.offsetWidth——那是写完内联样式后的强制同步布局，iPad 拖动时每帧触发、非常卡。
     仍保留 setDockExtraFn 写 --dock-w，两侧圆钮照常跟着胶囊让位。 */
  assert.ok(app.includes('const extra = Math.max(0, extraPx);') && app.includes('setDockExtraFn(extra)') &&
    !/const extra = Math\.max\(0, el\.offsetWidth - restW\)/.test(app) &&
    app.includes("dockEl.style.setProperty('--dock-w', (dockBaseW + Math.max(0, extra || 0)).toFixed(1) + 'px')") &&
    !app.includes('sideL.style.translate') && !app.includes('sideR.style.translate'),
    '选类胶囊展开时底栏未跟着弹性撑开 / 仍在每帧读 offsetWidth（卡顿）');
  assert.ok(/#settingsBox\.search-open \.sDock > \.sGuide \{[^}]*opacity: 0; pointer-events: none;/.test(css) && /translateX\(12px\) scale\(\.8\)/.test(css),
    '搜索展开时右侧引导钮缺少淡出 / 轻推动画');
  assert.ok(/#settingsBox\.search-open \.sDock > \.sTabs \{[^}]*opacity: 0; pointer-events: none;/.test(css),
    '搜索展开时选类胶囊缺少淡出');
  assert.ok(app.includes("settingsBox.classList.add('search-open')") && app.includes("settingsBox.classList.remove('search-open')"),
    'app.js 未在展开 / 收起搜索时切换 search-open 状态');
  assert.ok(/\bguide:\s*\{/.test(util), '图标库缺少引导图标 guide');
  assert.ok(html.indexOf('class="sDock"') < html.indexOf('id="obReopen"'), '引导按钮不在底栏内');
  assert.ok(!html.includes('class="sLink"') && !css.includes('.sLink {'), '旧文字版引导按钮 / 样式仍在');
  assert.ok(!html.includes('class="sHeadBtns"'), '头部旧按钮组仍在');
  assert.ok(/@media \(hover: none\) \{[\s\S]*?\.sDock \{ --side: calc\(48px \* var\(--ui-s\)\); --gap: 10px; --dock-h: var\(--side\); \}/.test(css),
    '触控端底栏圆钮 / 胶囊尺寸未按分辨率放大');
  assert.ok(app.includes("new ResizeObserver(() => { readRects(); wake(); }).observe(searchWrap)"),
    '搜索展开平移底栏时未重读选类按钮矩形（指针高亮会错位）');
  /* 2026-12-18：底栏三块统一 180deg 竖向玻璃渐变（材质一致、不再分裂） */
  const dockGlass = [tabs, guide, css.slice(css.indexOf('.sSearch {'), css.indexOf('.sSearch:not(.expanded)::before'))];
  assert.ok(dockGlass.every((b) => b.includes('background-image: linear-gradient(180deg, rgba(255,255,255,.13) 0%')),
    '底栏搜索 / 选类胶囊 / 引导未统一用 180deg 竖向渐变（斜向渐变在宽胶囊上会被拉平，材质对不上）');
  /* 选类按钮底色内收 2px：不和胶囊描边贴死，长条不再被亮色圆片劈开 */
  assert.ok(!/0 8px 26px/.test(css) && /\.sTabs \{[\s\S]*?0 0 24px rgba\(0, 0, 0, \.32\);/.test(tabs) &&
    /0 0 24px rgba\(0, 0, 0, \.32\);/.test(guide) && /0 0 24px rgba\(0, 0, 0, \.32\);/.test(css.slice(css.indexOf('.sSearch {'), css.indexOf('.sSearch:not(.expanded)::before'))),
    '底栏阴影未改成居中匀称（仍残留上窄下宽的 0 8px 26px 偏移阴影）');
  assert.ok(/\.sTabBtn::before \{[\s\S]*?inset: 3px; z-index: -1;/.test(css) &&
    /\.sTabBtn\.active::before \{[\s\S]*?background-color: rgba\(255, 255, 255, \.20\);/.test(css) &&
    /\.sTabBtn\.is-hot::before \{[\s\S]*?rgba\(255, 255, 255, \.09\)/.test(css),
    '选类按钮悬停 / 高亮 / 选中底色未内收 3px 画在 ::before 上（会顶到胶囊边界显得分裂）');
  /* 焦点环：底栏圆钮 / 关闭钮不套全局绿色外描边（改成贴边柔白内环，鼠标点引导后主动 blur） */
  assert.ok(/#settingsBox \.sDock button:focus-visible,\s*#settingsBox \.sClose:focus-visible \{[\s\S]*?outline: 2px solid rgba\(255, 255, 255, \.55\);\s*outline-offset: -2px;/.test(css),
    '底栏圆钮 / 关闭钮缺少非绿色的贴边焦点环覆盖（全局绿色外描边会包成绿圈）');
  assert.ok(/reopenBtn\.addEventListener\('click', \(e\) => \{[\s\S]*?if \(e\.detail > 0\) reopenBtn\.blur\(\);/.test(app),
    '点击引导按钮后未在鼠标点击时主动失焦（引导关闭后按键盘会冒出焦点环）');
});

check('图标 1 / 2 / 3：深色主图标、浅色动态切换、备案图标索引', () => {
  const html = read('index.html');
  const app = read('app.js');
  const sw = read('sw.js');
  /* 1 深色（墨夜·琥珀段）主图标；2 浅色（素笺·朱砂段）；3 备案（墨夜·青段） */
  ['assets/icons/app-icon-192.png', 'assets/icons/app-icon-512.png',
    'assets/icons/app-icon-maskable-512.png', 'assets/icons/apple-touch-icon-180.png',
    'assets/icons/app-icon.svg',
    'assets/icons/app-icon-light-192.png', 'assets/icons/app-icon-light-512.png',
    'assets/icons/app-icon-light-maskable-512.png', 'assets/icons/apple-touch-icon-light-180.png',
    'assets/icons/app-icon-light.svg',
    'assets/icons/alternates/icon-3-cyan-192.png', 'assets/icons/alternates/icon-3-cyan-512.png',
    'assets/icons/alternates/icon-3-cyan-maskable-512.png', 'assets/icons/alternates/icon-3-cyan-180.png',
    'assets/icons/alternates/icon-3-cyan.svg', 'assets/icons/alternates/INDEX.md'
  ].forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, f)), '缺少图标资源：' + f));
  const svg1 = read('assets/icons/app-icon.svg');
  const svg2 = read('assets/icons/app-icon-light.svg');
  const svg3 = read('assets/icons/alternates/icon-3-cyan.svg');
  assert.ok(svg1.includes('#E9B15F') && svg1.includes('#F1ECDD') && svg1.includes('#1C3D31'),
    '图标 1 配色不对（应墨夜底 + 月白环 + 琥珀段）');
  assert.ok(svg2.includes('#C0523A') && svg2.includes('#24312B') && svg2.includes('#F7F1E5'),
    '图标 2 配色不对（应纸底 + 墨环 + 朱砂段）');
  assert.ok(svg3.includes('#6FC9B9') && svg3.includes('#E9B15F') && svg3.includes('#F1ECDD'),
    '图标 3 配色不对（应墨夜底 + 月白环 + 青段 + 琥珀针）');
  /* 右上 1/4 段：dash 211.5 + 圆头，rotate 279.15（12 点 → 3 点） */
  [svg1, svg2, svg3].forEach((s) => {
    assert.ok(s.includes('stroke-dasharray="211.5 850.4"') && s.includes('rotate(279.15 256 256)'),
      '图标右上 1/4 段参数不一致（应为 12 点 → 3 点、圆头收口）');
  });
  /* 关于页图标按系统深浅动态切换，初始仍为深色版（避免结构断言失效） */
  assert.ok(/<img class="abLogo" src="assets\/icons\/app-icon-192\.png"/.test(html),
    '关于页图标初始 src 应保持深色版 app-icon-192.png');
  assert.ok(app.includes("ABOUT_ICON_LIGHT = 'assets/icons/app-icon-light-192.png'") &&
    app.includes("matchMedia('(prefers-color-scheme: light)')") &&
    app.includes('function initAboutIcon()') && app.includes('mq.addEventListener') &&
    app.includes('initAboutIcon();') && app.includes('applyAboutIcon();'),
    '关于页图标缺少按系统深浅动态切换 / 监听变化');
  assert.ok(html.includes('media="(prefers-color-scheme: light)" href="assets/icons/apple-touch-icon-light-180.png"'),
    '缺少浅色 apple-touch-icon 声明');
  assert.ok(sw.includes("'./assets/icons/app-icon-light-192.png'"), 'SW 预缓存缺浅色关于页图标');
  /* PNG 实际像素尺寸必须与文件名一致（曾因无头 Chrome 小窗截图裁切，192/180 只存了左上角） */
  const pngSize = (f) => {
    const b = fs.readFileSync(path.join(ROOT, f));
    assert.ok(b.slice(1, 4).toString('ascii') === 'PNG', '不是合法 PNG：' + f);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  [['assets/icons/app-icon-512.png', 512], ['assets/icons/app-icon-192.png', 192],
    ['assets/icons/apple-touch-icon-180.png', 180], ['assets/icons/app-icon-maskable-512.png', 512],
    ['assets/icons/app-icon-light-512.png', 512], ['assets/icons/app-icon-light-192.png', 192],
    ['assets/icons/apple-touch-icon-light-180.png', 180], ['assets/icons/app-icon-light-maskable-512.png', 512],
    ['assets/icons/alternates/icon-3-cyan-512.png', 512], ['assets/icons/alternates/icon-3-cyan-192.png', 192],
    ['assets/icons/alternates/icon-3-cyan-180.png', 180], ['assets/icons/alternates/icon-3-cyan-maskable-512.png', 512]
  ].forEach(([f, n]) => {
    const [w, h] = pngSize(f);
    assert.ok(w === n && h === n, `图标尺寸不符：${f} 实际 ${w}x${h}，应为 ${n}x${n}`);
  });
  /* 标签页图标：改用新缺口环钟 favicon.svg（默认浅色 / 深色切换），不再用旧的内联时钟 */
  assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="assets/icons/favicon.svg'),
    '标签页图标未改用 favicon.svg');
  assert.ok(!html.includes('rel="icon" href="data:image/svg+xml'), '标签页仍残留旧内联时钟图标');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/icons/favicon.svg')), '缺少 favicon.svg');
  const fav = read('assets/icons/favicon.svg');
  assert.ok(fav.includes('#E9B15F') && fav.includes('#C0523A') && fav.includes('prefers-color-scheme: dark'),
    'favicon.svg 应同时包含深色（墨夜）/浅色（素笺）两套配色并随系统切换');
  assert.ok(sw.includes("'./assets/icons/favicon.svg'"), 'SW 预缓存缺 favicon.svg');
});

check('设计台平板模式：画布按 ?touch=1 走触控布局', () => {
  const html = read('index.html');
  const app = read('app.js');
  const studioHtml = read('studio.html');
  const studioJs = read('studio/studio.js');
  const server = read('studio-server.js');
  /* 主界面：头部脚本在样式表之前打 html.touch-ui（?touch=1 或真触控设备），app.js 用同一开关走触控分支 */
  assert.ok(html.indexOf("classList.add('touch-ui')") !== -1 && html.indexOf("classList.add('touch-ui')") < html.indexOf('href="style.css'),
    'index.html 头部缺少 touch-ui 标记（或晚于样式表，会闪一帧桌面布局）');
  assert.ok(app.includes("const FORCE_TOUCH = /[?&]touch=1(?:&|$)/.test((window.location && window.location.search) || '')") &&
    app.includes('const TOUCH = FORCE_TOUCH ||') && app.includes('const HOVER = !FORCE_TOUCH &&') &&
    app.includes('const touchMode = !HOVER') && app.includes('const touch = TOUCH;'),
    'app.js 触控分支未统一走 TOUCH / HOVER 开关（?touch=1 时仍按桌面分支渲染）');
  /* 设计台：画布下拉含平板预设，切到平板预设重新载入带 touch=1 的 iframe */
  assert.ok(/<optgroup label="平板（触控）">/.test(studioHtml) && studioHtml.includes('value="1180x820"') && studioHtml.includes('value="820x1180"'),
    'studio.html 画布下拉缺少平板预设');
  assert.ok(/touch: true/.test(studioJs) && studioJs.includes("(touchMode ? '&touch=1' : '')") &&
    studioJs.includes('if (nextTouch !== touchMode)') && studioJs.includes('reloadCanvas();'),
    'studio.js 平板模式未带 touch=1 重载画布');
  /* 服务端：平板模式改写样式表（媒体查询 → html.touch-ui / html:not(.touch-ui)），磁盘 style.css 不改 */
  assert.ok(server.includes('function touchCss(css)') &&
    server.includes("html.touch-ui'") && server.includes("'html:not(.touch-ui)'") &&
    server.includes('touchCss(css),') &&
    server.includes("relFromRoot === 'style.css' && u.searchParams.get('touch') === '1'"),
    'studio-server 未提供平板模式的触控改写样式');
});

check('字体入口预览 + 滑条收窄铺满 + 设置行淡分割线（2026-12-19 设计稿）', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  /* 字体入口拉高（133px）并在中间放当前字体的 9:41 预览，点开前就能看出字体长相 */
  assert.ok(html.includes('id="fePreview"') && html.indexOf('id="fePreview"') > html.indexOf('id="fontEntry"') &&
    html.indexOf('id="fePreview"') < html.indexOf('id="feCurName"'),
    '字体入口缺少预览节点（或位置不在「选择字体」与「当前」之间）');
  assert.ok(css.includes('#fontGroup { display: flex; flex-direction: column; }') &&
    /#fontEntry \{ flex: 1 1 auto; min-height: 133px;/.test(css) &&
    /#fontEntry \.fePreview \{[\s\S]*?font-size: 40px;/.test(css) &&
    /#fontEntry \.fePreview\.segment \{ font-size: 28px; \}/.test(css),
    '字体入口未拉高 / 缺少预览样式');
  assert.ok(app.includes('function renderFePreview(fn)') && app.includes('renderFePreview(fn)') &&
    app.includes("fePreview.classList.toggle('segment', seg)") &&
    app.includes("s.className = ch === '1' ? 'dg dg1' : 'dg'"),
    '字体入口预览未随字体切换更新（数码管未逐位补偿）');
  /* 滑条按设计稿收窄：PC 16px 高 / 3px 轨道 / 16px 圆点；触控胶囊条 16*ui-s */
  const baseAt = css.indexOf('input[type=range] {\n  -webkit-appearance: none');
  const base = css.slice(baseAt, baseAt + 520);
  assert.ok(/height: *16px/.test(base) && base.includes('background-size: 100% 3px') &&
    /input\[type=range\]::-webkit-slider-thumb \{\n  -webkit-appearance: none; width: 16px; height: 16px/.test(css),
    'PC 滑条未按设计稿收窄为 16 / 3 / 16');
  assert.ok(/#settingsBox \.sBody input\[type=range\]:not\(#dimRange\):not\(#blurRange\) \{\s*height: calc\(26px \* var\(--ui-s\)\);/.test(css),
    '触控端横向胶囊条高度应为 26*ui-s（含内嵌圆钮）');
  /* 滑条不再固定窄宽度留白：整行就铺满整行，并排的各占一半（PC 与触控同规则） */
  assert.ok(!css.includes('#countdownSizeGroup .sizeRow { max-width: 340px }') &&
    !css.includes('#countdownSizeGroup .sizeRow { max-width: calc(420px * var(--ui-s)); }') &&
    !css.includes('#dateShowGroup .sizeRow input[type=range] { max-width: 260px }') &&
    !css.includes('#settingsBox .sBody .sizeRow input[type=range] { max-width: calc(420px * var(--ui-s)); }'),
    '仍有滑条被固定窄宽度限制（右边会空一大截）');
  /* 卡片内设置行之间用淡分割线分隔，线画在 gap 正中不占布局；并排的待办设置不加线 */
  assert.ok(/\.sBody \{[\s\S]*?--toggles-gap: 14px;/.test(css) &&
    css.includes('.toggles { display: flex; flex-direction: column; gap: var(--toggles-gap, 14px) }') &&
    /\.sBody \.toggles > \.toggleRow \+ \.toggleRow::before,[\s\S]*?top: calc\(var\(--toggles-gap, 14px\) \/ -2\); height: 1px;/.test(css) &&
    /#dateShowGroup \.dateSliderRow::before \{[\s\S]*?top: calc\(var\(--date-row-gap, 14px\) \/ -2\); height: 1px;/.test(css) &&
    /#dateSizeGroup \+ #dateSpacingGroup::before \{[\s\S]*?top: calc\(var\(--date-row-gap, 14px\) \/ -2\); height: 1px;/.test(css) &&
    /\.splitGrid \.dualSliders::before,[\s\S]*?\.splitGrid \.dualSliders \.dSlider \+ \.dSlider::before \{[\s\S]*?height: 1px;/.test(css) &&
    css.includes('#todoGroup .toggles > .sGroup::before { display: none }') &&
    css.includes('.toggles .sGroup { margin-top: 0 !important; margin-bottom: 0 !important; }'),
    '设置卡片内缺少淡分割线（或并排的待办设置被误加线 / sGroup 仍有额外上边距）');
  /* 触控端普通行距与进度条行距统一 12*ui-s，分割线位置跟随变量 */
  assert.ok(/\.sBody \{\s*\/\*[\s\S]*?\*\/\s*--toggles-gap: calc\(12px \* var\(--ui-s\)\);\s*--slider-row-gap: calc\(12px \* var\(--ui-s\)\);/.test(css) &&
    /\.sBody \.toggles \{ gap: var\(--toggles-gap\); \}/.test(css) &&
    /\.sBody \.toggleRow \{ min-height: calc\(42px \* var\(--ui-s\)\); \}/.test(css) &&
    /#fontEntry \.fePreview \{ font-size: calc\(42px \* var\(--ui-s\)\); \}/.test(css),
    '触控端行距 / 入口预览字号未同步');
});

check('所有进度条行间距统一走 --slider-row-gap（已统一到 14px / 12*ui-s）', () => {
  const css = read('style.css');
  assert.ok(
    css.includes('.splitGrid .dualSliders { position: relative; flex-direction: column; gap: var(--slider-row-gap, 14px); margin-top: 0 }') &&
    css.includes('#fontEntry { flex: 1 1 auto; min-height: 133px; margin-bottom: var(--slider-row-gap, 14px); }') &&
    css.includes('.dateBody {\n  display: flex; flex-direction: column; gap: var(--date-row-gap, 14px);') &&
    css.includes('#tapBody {\n  margin-top: calc(var(--slider-row-gap, 14px) / 2);\n  padding-top: calc(var(--slider-row-gap, 14px) / 2);\n  border-top: 1px solid var(--white-08);\n}'),
    '字号/粗细、字体入口、日期栏、光晕大小的进度条行距/分割线未统一');
  assert.ok(
    /#countdownSizeGroup \{[\s\S]*?margin-top: calc\(var\(--slider-row-gap, 14px\) - var\(--toggles-gap, 14px\)\) !important;[\s\S]*?margin-bottom: calc\(var\(--slider-row-gap, 14px\) - var\(--toggles-gap, 14px\)\) !important;/.test(css) &&
    /#countdownGroup \.toggles > #countdownSizeGroup::before,[\s\S]*?top: calc\(var\(--slider-row-gap, 14px\) \/ -2\);/.test(css),
    '倒计时字号行距 / 分割线未与其它进度条统一');
  assert.ok(
    /\.splitGrid \.dualSliders::before,[\s\S]*?\.splitGrid \.dualSliders \.dSlider \+ \.dSlider::before \{ top: calc\(var\(--slider-row-gap\) \/ -2\); \}/.test(css) &&
    /#fontEntry \{\s*padding: calc\(12px \* var\(--ui-s\)\) calc\(14px \* var\(--ui-s\)\);\s*margin-bottom: var\(--slider-row-gap\);\s*\}/.test(css),
    '触控端字号/粗细分割线位置未与 #fontEntry 底部间距对齐');
});

check('PC 与触控统一行高与行距（PC 32px/14px，触控 42*ui-s/12*ui-s）', () => {
  const css = read('style.css');
  const html = read('index.html');
  assert.ok(
    /\.sBody \{[\s\S]*?--toggles-gap: 14px;\s*--slider-row-gap: 14px;\s*--date-row-gap: 14px;\s*--row-h: 32px;/.test(css) &&
    css.includes('.sBody .toggleRow,\n.sBody .toggles > .sGroup,\n.sBody .dateSliderRow > .sGroup,\n.sBody #tapSizeGroup,\n.sBody .splitGrid .dualSliders .dSlider {\n  min-height: var(--row-h, 32px);\n  box-sizing: border-box;\n}'),
    'PC 端统一行高/行距变量或滑条行覆盖缺失');
  assert.ok(
    /\.sBody \{\s*\/\*[\s\S]*?\*\/\s*--toggles-gap: calc\(12px \* var\(--ui-s\)\);\s*--slider-row-gap: calc\(12px \* var\(--ui-s\)\);\s*--date-row-gap: calc\(12px \* var\(--ui-s\)\);\s*--row-h: calc\(42px \* var\(--ui-s\)\);/.test(css) &&
    /\.sBody \.toggles > \.toggleRow,\s*\.sBody \.toggles > \.sGroup \{\s*min-height: var\(--row-h, calc\(42px \* var\(--ui-s\)\)\);/.test(css),
    '触控端统一行高/行距规则缺失');
  assert.ok(
    !html.includes('<div class="toggleRow" style="margin-bottom:12px">') &&
    css.includes('#rainParamsBox .toggleRow + .toggleRow { margin-top: var(--toggles-gap, 14px); }') &&
    css.includes('#rainParamsBox .toggleRow + .toggleRow::before {'),
    '细雨参数面板未改用统一行距与居中分割线');
});

check('日期区三处间距统一 + 倒计时字号滑条左端对齐「年」字', () => {
  const css = read('style.css');
  assert.ok(
    /\.sBody \{[\s\S]*?--slider-row-gap: 14px;\s*--date-row-gap: 14px;/.test(css) &&
    /\.dateSliderRow \{\n  position: relative;\n  display: flex; flex-direction: column; gap: var\(--date-row-gap, 14px\);/.test(css) &&
    /\.dateBody \{\n  display: flex; flex-direction: column; gap: var\(--date-row-gap, 14px\);/.test(css) &&
    /#dateShowGroup \.dateSliderRow::before \{[\s\S]*?top: calc\(var\(--date-row-gap, 14px\) \/ -2\); height: 1px;/.test(css) &&
    /#dateSizeGroup \+ #dateSpacingGroup::before \{[\s\S]*?top: calc\(var\(--date-row-gap, 14px\) \/ -2\); height: 1px;/.test(css),
    'PC 日期区三处间距或分割线未统一到 --date-row-gap');
  assert.ok(
    (css.match(/#countdownSizeGroup > \.sizeRow \{ justify-content: flex-end; \}/g) || []).length >= 2 &&
    /#countdownSizeGroup > \.sizeRow #countdownSizeRange \{\n  width: 191px; flex: 0 0 191px;\n\}/.test(css) &&
    /#countdownSizeGroup > \.sizeRow #countdownSizeRange \{\n    width: calc\(266px \* var\(--ui-s\)\); flex: 0 0 calc\(266px \* var\(--ui-s\)\);\n  \}/.test(css),
    '倒计时字号滑条左端对齐「年」字 / 触控端未同步对齐');
  assert.ok(
    /--date-row-gap: calc\(12px \* var\(--ui-s\)\);/.test(css) &&
    /\.sBody \.dateSliderRow \{ gap: var\(--date-row-gap\); margin-top: 0; \}/.test(css) &&
    /#dateSizeGroup \+ #dateSpacingGroup::before \{ top: calc\(var\(--date-row-gap\) \/ -2\); \}/.test(css),
    '触控端日期区间距未与全局行距统一 / 分割线未跟随');
});

check('长条滑动条等长：日期字号/字间距/光晕大小 = 倒计时字号（PC 191px / 触控 266px*ui-s）', () => {
  const css = read('style.css');
  const ids = '#dateSizeRange, #dateSpacingRange, #tapSizeRange';
  const rows = '#dateSizeGroup > .sizeRow, #dateSpacingGroup > .sizeRow, #tapSizeGroup > .sizeRow';
  /* 这三条长条滑条原本铺满整行，比倒计时字号长一截。现在统一与倒计时等长、右端贴边：
     PC 固定 191px，触控 calc(266px * var(--ui-s))，两端都要有 flex-end + flex:0 0 固定宽。 */
  assert.ok(
    css.includes(rows + ' {\n  justify-content: flex-end;\n}') &&
    css.includes(ids + ' {\n  width: 191px; flex: 0 0 191px;\n}'),
    'PC 端三条长条滑条未与倒计时字号等长（191px/右端贴边）');
  assert.ok(
    css.includes('  ' + rows + ' {\n    justify-content: flex-end;\n  }') &&
    css.includes('  ' + ids + ' {\n    width: calc(266px * var(--ui-s)); flex: 0 0 calc(266px * var(--ui-s));\n  }'),
    '触控端三条长条滑条未与倒计时字号等长（266px*ui-s）');
});

check('触控端底栏留白防裁切 + 番茄钟自动连播/阶段提示 + JSON 备份导出导入', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const sound = read('sound.js');
  const db = read('db.js');

  assert.ok(
    css.includes('padding: 0 calc(11px * var(--ui-s));') &&
    app.includes('if (setDockExtraFn) setDockExtraFn(0);'),
    '触控端底栏留白或伸缩标签定宽模式未配置');

  assert.ok(
    html.includes('id="swAutoBreak"') &&
    app.includes('pomoAutoBreak: false') &&
    app.includes('startPomodoro(true)') &&
    sound.includes('function playBreakChime()') &&
    app.includes('window.TapPulse.fireAt(timerBadge'),
    '番茄钟自动连播、休息提示音或微光提醒缺失');

  assert.ok(
    html.includes('id="exportBackupBtn"') &&
    html.includes('id="importBackupBtn"') &&
    html.includes('id="importBackupInput"') &&
    db.includes('async function dbReplaceFocusRecords(') &&
    app.includes('chenjian-backup-'),
    '本地数据 JSON 导出导入功能缺失');
});

check('数字步进器（目标日期 / 番茄钟 / 主屏番茄钟数字块）独立提取 06 侧边跷板数字滚动动效', () => {
  const css = read('style.css');
  const app = read('app.js');
  assert.ok(
    app.includes('function createBendRoller(') &&
    app.includes('function rollPomoCell(') &&
    app.includes('function initNumStepperRoll()') &&
    app.includes('initNumStepperRoll();') &&
    app.includes('0.665 + 0.335 * depth') &&
    app.includes('0.137 + 0.863 * depth') &&
    app.includes('SPAN = 0.717') &&
    app.includes("rollClass === 'nsRoll' && syncTarget && syncTarget.offsetWidth > 0") &&
    !app.includes('roll.style.color = cs.color'),
    'app.js 缺少侧边跷板数字滚动复用工厂 / 番茄钟数字块接入，或仍读取透明 input 颜色');
  assert.ok(
    css.includes('.numStepper.is-rolling .nsInput') &&
    css.includes('.nsRoll {') &&
    css.includes('color: #fff;') &&
    css.includes('.tCell.is-rolling > #tH') &&
    css.includes('.tRoll {') &&
    css.includes('.nsRollStage {') &&
    css.includes('.nsRollGlyph {'),
    'style.css 缺少数字步进器 / 番茄钟数字块滚动覆盖层样式');
});

check('分段控件（显示模式 / 日期上方·时间下方 / 秒数样式 / 待办左右）滑动指示胶囊动画', () => {
  const css = read('style.css');
  const app = read('app.js');
  assert.ok(
    app.includes('function initSegmentedPills()') &&
    app.includes('initSegmentedPills();') &&
    app.includes("document.querySelectorAll('.sideOpts, .posOpts, .taSideOpts')") &&
    app.includes('stepSpring(xS, tx, 155, 0.68, dt)') &&
    css.includes('.segPill {') &&
    css.includes('.has-seg-pill .sideOpt.active'),
    '分段控件滑动指示胶囊动画未完整接入');
});

check('关于页全屏彩蛋（小标宋子集嵌入）+ Pad 端介绍句单行防串行', () => {
  const css = read('style.css');
  const app = read('app.js');
  const sw = read('sw.js');
  assert.ok(
    fs.existsSync(path.join(ROOT, 'assets/fonts/egg-xiaobiaosong.woff2')) &&
    css.includes("font-family: 'Egg Xiaobiaosong'") &&
    sw.includes('./assets/fonts/egg-xiaobiaosong.woff2?v=fonts1') &&
    app.includes('function initAboutEasterEgg()') &&
    app.includes('前途漫漫，星河与你。') &&
    css.includes('.eggOverlay {') &&
    css.includes('@keyframes eggFinaleZoom') &&
    /@media \(hover: none\) \{[\s\S]*?\.abTag \{[\s\S]*?white-space: nowrap;/.test(css),
    '关于页全屏彩蛋 / 小标宋子集嵌入或 Pad 端介绍句单行样式缺失');
});
