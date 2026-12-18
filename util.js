/**
 * util.js — 自习模拟器公共工具层 (v1.3)
 *
 * 职责：
 *   1. 统一「本地时区日期」口径，杜绝 toISOString() 在 UTC+8 凌晨的跨日错误
 *   2. 计时状态机的纯函数（可脱离 DOM 单测）
 *   3. 全局共享唯一 AudioContext（sound.js 与 ambient.js 复用）
 *
 * 以普通脚本加载（保持 file:// 双击可用），同时兼容 Node require 以便自测。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.StudyUtil = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var VERSION = '2.5.0';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ===== 圆角图标（v2.2.0）=====
     以前这些图形都是字符：▶ ✕ ＋ › ▲ ▼ ↺ ⏭。字符的笔画是实心三角与直角端点，
     放大看全是尖角，跟界面上的圆角胶囊放在一起很扎眼。这里一律换成内联 SVG：
       · 实心三角：三角形 + 同色粗描边 + stroke-linejoin: round，三个角被磨圆；
       · 线条：stroke-linecap: round，端点与拐角都是圆的。
     viewBox 按图形本身填满（12 格或 12×8），所以 1em 字号 ≈ 图形实际尺寸，
     换字号时不用改图标。 */
  var ICONS = {
    /* 三角一律按正三角（高 ≈ 宽 ÷ 0.866）取形：v2.2.0 之前的老三角 8.2 宽 × 7.2 高再各加 2.4 描边，
       渲染成 10.6×9.6 —— 横向多出整整一格，所以看着扁。现在把高抬起来、宽收窄，
       加完描边正好 8.9×10.3，是等边三角形。 */
    play: { vb: '0 0 12 12', d: '<path d="M2.85 1.96 9.55 6 2.85 10.04Z" fill="currentColor" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' },
    /* 暂停两条竖也与 play 同高（同一个按钮在 play / pause 之间切）；间距 ≈ 一条竖的 0.8，太挤会糊成方块 */
    pause: { vb: '0 0 12 12', d: '<path d="M4.05 2.2V9.8M8.15 2.2V9.8" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>' },
    /* 跳段：三角与 play 同高（休息结束那个按钮会在 play/skip 之间切换，大小要一致），右侧竖条留 1 格空隙 */
    skip: { vb: '0 0 12 12', d: '<path d="M1.2 2.1 7.6 6 1.2 9.9Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10.55 2.6V9.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    /* 重置：用户指定的 icons8 重启图标（圆环 + 折角箭头）。
       加工两处，走向与角度不动：① 加 1.4 同色描边 + 圆角连接，环厚 4→5.4 且转角变圆；
       ② 原图箭头右上那个 90° 直角（16,4）本是硬角，换成半径 2 的二次曲线，
          和其它端点的 R2 圆头对齐。 */
    reset: { vb: '1 1 48 48', d: '<path d="M25 2a2 2 0 1 0 0 4c10.52 0 19 8.48 19 19s-8.48 19-19 19S6 35.52 6 25c0-5.48 2.31-10.39 6-13.86V15a2 2 0 1 0 4 0V6.2Q16 4 13.8 4H5a2 2 0 1 0 0 4h4.53C4.91 12.21 2 18.27 2 25c0 12.68 10.32 23 23 23s23-10.32 23-23S37.68 2 25 2z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>' },
    close: { vb: '0 0 12 12', d: '<path d="M2.4 2.4 9.6 9.6M9.6 2.4 2.4 9.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
    plus: { vb: '0 0 12 12', d: '<path d="M6 1.9V10.1M1.9 6H10.1" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' },
    chev: { vb: '0 0 12 12', d: '<path d="M4.2 2.6 8.4 6 4.2 9.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
    chevL: { vb: '0 0 12 12', d: '<path d="M7.8 2.6 3.6 6 7.8 9.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
    up: { vb: '0 0 12 8', d: '<path d="M2.6 6.5 6 2.6 9.4 6.5Z" fill="currentColor" stroke="currentColor" stroke-width="2.7" stroke-linejoin="round"/>' },
    down: { vb: '0 0 12 8', d: '<path d="M2.6 1.5 6 5.4 9.4 1.5Z" fill="currentColor" stroke="currentColor" stroke-width="2.7" stroke-linejoin="round"/>' },
    /* v2.3.0 新增：
       hand —— 指引手（食指朝上、三指并拢 + 拇指），只描边，放大看也是圆头；
       arrowR / arrowL —— 待办跨区迁移的箭头，与 chev 同一套笔画粗细。 */
    hand: { vb: '0 0 24 24', d:
      '<path d="M9.4 12.2V4.9a1.9 1.9 0 0 1 3.8 0v6.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M13.2 11.4V9.3a1.8 1.8 0 0 1 3.6 0v2.1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M16.8 11.6a1.8 1.8 0 0 1 3.6 0v3.5c0 3.4-2.8 6.2-6.2 6.2h-1.9c-1.5 0-2.9-.6-4-1.7l-3.1-3.4a1.85 1.85 0 0 1 2.7-2.5l1.5 1.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },
    arrowR: { vb: '0 0 12 12', d: '<path d="M1.9 6h7.6M6.5 2.5 10 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },
    arrowL: { vb: '0 0 12 12', d: '<path d="M10.1 6H2.5M5.5 2.5 2 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },

    /* ===== 雨声的子选项图标 =====
       这些位置原来是一行文字胶囊，九个挤成 5+4 两排，谁也读不进去。
       改成「圆圈 + 下面小字」后，图形要能在 15px 上认出区别，所以：
         · 一律 24 单位、1.9 描边、圆头圆角，跟 hand / arrowL 同一套笔画；
         · 只画轮廓不填色，避免在深色小圆里糊成一团；
         · 云、伞、帐篷这类取常用线条造型（lucide 的骨形）再按 1.9 收细。 */
    /* 窗外：窗框 + 十字窗棂 */
    window: { vb: '0 0 24 24', d:
      '<rect x="4.2" y="4.4" width="15.6" height="15.2" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/>'
      + '<path d="M12 4.6v14.8M4.4 12h15.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 小雨：云 + 三滴短线 */
    rainL: { vb: '0 0 24 24', d:
      '<path d="M4.5 14.6A6.6 6.6 0 1 1 15.4 8h1.7a4.2 4.2 0 0 1 2.3 7.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M8.4 17v2.4M12 17.4v2.6M15.6 17v2.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 大雨：云 + 三道斜长线 */
    rainH: { vb: '0 0 24 24', d:
      '<path d="M4.5 14.6A6.6 6.6 0 1 1 15.4 8h1.7a4.2 4.2 0 0 1 2.3 7.7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M8.6 16.4 7.2 21.4M12.4 16.4 11 21.4M16.2 16.4 14.8 21.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 打窗：一块玻璃 + 两滴挂在玻璃上的水珠（大水滴占满内侧，16px 下也认得出） */
    pane: { vb: '0 0 24 24', d:
      '<rect x="4.4" y="4.4" width="15.2" height="15.2" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.9"/>'
      + '<path d="M9.4 8c1.1 1.4 1.7 2.2 1.7 3a1.7 1.7 0 0 1-3.4 0c0-.8.6-1.6 1.7-3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
      + '<path d="M15.1 12.2c.9 1.1 1.3 1.8 1.3 2.4a1.3 1.3 0 0 1-2.6 0c0-.6.4-1.3 1.3-2.4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' },
    /* 屋檐：屋脊 + 挑出去的檐口 + 檐下滴水（有檐口那根横线才不像一顶「房子」） */
    eaves: { vb: '0 0 24 24', d:
      '<path d="M3.4 10.6 12 4.2l8.6 6.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M4.2 12.4h15.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'
      + '<path d="M8 15v2.4M12 15v3.4M16 15v2.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 伞上：伞面 + 弯把 */
    umbrella: { vb: '0 0 24 24', d:
      '<path d="M21.4 12.2a9.4 9.4 0 0 0-18.8 0z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>'
      + '<path d="M12 12.4v6.4a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 帐篷：A 形棚 + 门帘 */
    tent: { vb: '0 0 24 24', d:
      '<path d="M3.6 20.4 13.9 3.4M20.4 20.4 10.1 3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M15.6 20.4 12 14.8l-3.6 5.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M2.6 20.4h18.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 叶上：叶子 + 叶脉 */
    leaf: { vb: '0 0 24 24', d:
      '<path d="M11 20.2A7 7 0 0 1 9.8 6.2C15.4 5.1 16.9 4.6 18.9 2.2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M2.6 21.4c0-3 1.9-5.4 5.1-6 2.4-.5 4.9-2 5.9-3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
    /* 雷雨：闪电（不画云，小尺寸下云和闪电会糊成一团） */
    bolt: { vb: '0 0 24 24', d:
      '<path d="M13.4 2.6 6.2 13.2h4.6l-1.6 8.2 7.6-10.6h-4.6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },
    /* GitHub 官方 mark（16×16 实心剪影，用于「关于」页作者旁的 GitHub 主页链接） */
    github: { vb: '0 0 16 16', d:
      '<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" fill="currentColor"/>' },

    /* ===== 设置分类栏的五个图标（2026-12-17 用户从候选页选定：字体 F / 外观 D / 专注 C / 目标与待办 D / 关于 A）=====
       统一 24 单位、1.9 描边、圆头圆角，跟 rainL / hand 同一套笔画；
       分类栏常态只露它们，悬停展开时文字备注在图标下方。 */
    /* 字体：字母 A + 三根排版横线 */
    tabFont: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M3.2 16.4 7.1 7.2l3.9 9.2"/><path d="M4.6 13.2h5"/>'
      + '<path d="M14.4 7.4h6.4"/><path d="M14.4 12h6.4"/><path d="M14.4 16.6h4.2"/></g>' },
    /* 外观：日月（月亮 + 一圈短光芒） */
    tabLook: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M12 8.2a2.83 2.83 0 0 0 4 4 4 4 0 1 1-4-4"/>'
      + '<path d="M12 2.6v1.7"/><path d="M12 19.7v1.7"/><path d="m5.2 5.2 1.2 1.2"/>'
      + '<path d="m17.6 17.6 1.2 1.2"/><path d="M2.6 12h1.7"/><path d="M19.7 12h1.7"/>'
      + '<path d="m6.4 17.6-1.2 1.2"/><path d="m18.8 5.2-1.2 1.2"/></g>' },
    /* 专注：秒表（表冠 + 按钮 + 指针） */
    tabFocus: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<circle cx="12" cy="13.8" r="7.2"/><path d="M9.8 3.4h4.4"/><path d="M12 3.6v3"/>'
      + '<path d="M12 13.8l2.8-2.8"/><path d="m18.8 8.2 1.2-1.2"/></g>' },
    /* 目标与待办：待办清单（方框 + 勾 + 三行横线） */
    tabTodo: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="3.2" y="4.6" width="6" height="6" rx="1.8"/><path d="m3.2 17 2 2 4-4"/>'
      + '<path d="M13 7h7.8"/><path d="M13 12.4h7.8"/><path d="M13 17.8h7.8"/></g>' },
    /* 关于：圆圈 i */
    tabAbout: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<circle cx="12" cy="12" r="9.2"/><path d="M12 11.2v4.8"/><path d="M12 7.8h.01"/></g>' },
    /* 引导：指南针（圆环 + 菱形指针），放在设置底栏右侧圆钮，重看引导 */
    guide: { vb: '0 0 24 24', d:
      '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<circle cx="12" cy="12" r="9.2"/>'
      + '<path d="M12 6.2l1.9 3.9 3.9 1.9-3.9 1.9-1.9 3.9-1.9-3.9L8.2 12l3.9-1.9z" fill="currentColor" stroke="none"/></g>' }
  };

  /** 取一枚圆角图标的 SVG 字符串；颜色一律 currentColor，跟着文字走 */
  function icon(name, extraClass) {
    var it = ICONS[name];
    if (!it) return '';
    return '<svg class="ic ic-' + name + (extraClass ? ' ' + extraClass : '') + '"'
      + ' viewBox="' + it.vb + '" aria-hidden="true" focusable="false">' + it.d + '</svg>';
  }

  /** 把 HTML 里 <span data-ic="play"> 之类的一次性填成 SVG（静态按钮用，免得到处贴长串 path） */
  function mountIcons(root) {
    var scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope || !scope.querySelectorAll) return;
    var list = scope.querySelectorAll('[data-ic]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute('data-ic-done') === '1') continue;
      el.innerHTML = icon(el.getAttribute('data-ic'));
      el.setAttribute('data-ic-done', '1');
    }
  }

  /** 本地时区 YYYY-MM-DD；绝不使用 UTC 的 toISOString().slice(0,10) */
  function localDateKey(date) {
    var d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** 'YYYY-MM-DD' -> 本地零点 Date；非法日期（如 2 月 30 日）返回 null */
  function parseLocalDate(str) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return null;
    var parts = str.split('-').map(Number);
    var dt = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
    if (dt.getFullYear() !== parts[0] || dt.getMonth() !== parts[1] - 1 || dt.getDate() !== parts[2]) return null;
    return dt;
  }

  function addDays(date, n) {
    var d = new Date(date instanceof Date ? date.getTime() : date);
    d.setDate(d.getDate() + n);
    return d;
  }

  function clamp(n, min, max, fallback) {
    var v = Number(n);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  }

  /* ===== 计时状态机（纯函数） =====
   * 番茄钟：运行时用 endAt 绝对时间戳推导剩余秒；暂停时用冻结的 remaining。
   * 正计时：baseElapsed + 本次运行的墙钟差，不用 setInterval 逐秒累加，后台节流不漂移。
   */
  function pomodoroRemaining(p, now) {
    if (!p) return 0;
    if (p.isRunning) {
      return Math.max(0, Math.ceil((p.endAt - now) / 1000));
    }
    return Math.max(0, Math.floor(p.remaining || 0));
  }

  function stopwatchElapsed(s, now) {
    if (!s) return 0;
    var base = Math.max(0, Math.floor(s.baseElapsed || 0));
    if (s.isRunning) {
      return Math.max(0, base + Math.floor((now - s.startedAt) / 1000));
    }
    return base;
  }

  function splitHMS(totalSec) {
    var t = Math.max(0, Math.floor(totalSec || 0));
    return { h: Math.floor(t / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 };
  }

  /** 距目标日期的自然日天数：本地零点对齐，只按天计，过期按 0 处理 */
  function daysUntil(dateStr) {
    var target = parseLocalDate(dateStr);
    if (!target) return 0;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((target.getTime() - today.getTime()) / 86400000));
  }

  /** 秒 -> 中文展示文本 */
  function formatDuration(seconds) {
    var mins = Math.round((seconds || 0) / 60);
    if (mins < 60) return mins + ' 分钟';
    var h = Math.floor(mins / 60), m = mins % 60;
    return m ? h + ' 小时 ' + m + ' 分' : h + ' 小时';
  }

  /** 兼容 1.2 记录的 durationMinutes 与 1.3 的 durationSeconds */
  function recordSeconds(r) {
    if (!r) return 0;
    if (typeof r.durationSeconds === 'number') return r.durationSeconds;
    return Math.round((r.durationMinutes || 0) * 60);
  }

  /* ===== 全局唯一 AudioContext ===== */
  /* ===== 拼音索引（离线字符表，供设置搜索做全拼 / 首字母 / 模糊匹配） =====
   * 只收录设置界面出现过的汉字，表体约 2.5 KB，随脚本离线加载，零网络依赖。
   * 格式 "音节:汉字串" 以 ; 分隔，按音节归并比逐字列出更省体积。
   */
  var PY_TABLE = 'ai:挨爱矮;an:安按暗案;ao:熬;ba:吧把;bai:白百败;ban:办半板版;bang:帮绑;bao:保包宝抱薄;bei:倍北备悲焙背被;ben:奔本;bi:壁必比毕碧避闭;bian:便变扁编辨边遍;biao:标表;bie:别;bing:并柄病;bo:博播泊玻钵;bu:不布步补部;cai:才材菜裁采;can:参残;cang:沧藏;cao:操;ce:侧册测策;ceng:层曾;cha:差查;chan:产禅;chang:场常长;chao:潮超;che:彻撤车;chen:尘晨沉衬;cheng:乘呈城成承撑称程诚;chi:吃尺持斥迟;chong:充冲;chou:抽;chu:储出初处楚触除;chuan:串传船;chuang:创窗;chui:垂;chun:春纯;chuo:戳;ci:刺次此词;cong:从;cou:凑;cu:促粗;cui:脆;cun:存寸村;cuo:蹉错;da:大打答达;dai:代带待怠;dan:但单担淡;dang:当挡档;dao:倒到导道;de:得德的;deng:灯等;di:低地底抵滴笛第迪;dian:典点电;diao:掉;die:叠;ding:定顶;diu:丢;dong:东冬冻动;dou:兜抖斗都;du:度杜渡独笃读;duan:断段短端;dui:对队;duo:多朵;er:二儿尔而迩;fa:发法;fan:凡反帆泛番繁翻范返;fang:仿妨放方访防;fei:废非;fen:份分奋氛粉;feng:缝锋风;fou:否;fu:付俯副复幅服浮父符腹覆负赋赴辅;gai:改盖该;gan:干感敢赶;gao:高;ge:个各格隔;gei:给;gen:根跟;geng:更;gong:供公共功工弓拱躬;gou:勾构沟篝苟;gu:古固故辜顾;gua:挂;guan:关官管观;guang:光;gui:归规贵轨;gun:滚;guo:国果过;hai:海还;han:函含寒憾汉汗;hang:航;hao:号好皓;he:何合和核;hei:黑;hen:很痕;heng:恒横衡;hong:弘烘红鸿;hou:厚后;hu:乎互呼忽户糊;hua:化华滑画花话;huai:坏;huan:唤换欢环缓;huang:晃荒谎黄;hui:会回恢悔毁绘辉;hun:昏混;huo:或活火霍;ji:几击即及基寂寄己急技挤既机极济积级继计记辑迹际集饥鸡;jia:价加架;jian:件健兼减剑剪坚建渐监简荐见谏键间;jiang:将江降;jiao:交焦胶脚角较;jie:截捷接洁界皆结节解阶;jin:仅今劲尽津浸禁筋紧近进金;jing:净境径景竞精经镜静;jiu:久九就旧;ju:具句局居惧拒据聚距;juan:捐;jue:决绝觉;jun:君均;ka:卡;kai:开;kan:槛看瞰;kao:考靠;ke:刻可壳客棵科颗;kong:控空;kou:口;ku:库苦;kua:跨;kuai:块快;kuan:宽;kuang:况框;kui:跬;kun:坤;kuo:廓扩括;la:拉蜡;lai:来莱赖;lan:兰懒拦栏蓝览;lang:朗浪;lao:老;le:乐;lei:类累;li:例利力励历理璃砺礼离立粒里;lian:联连链;liang:两亮量;liao:了;lie:列;lin:临;ling:凌另岭灵铃零;liu:六刘柳流浏留;long:拢;lou:楼漏镂;lu:录炉芦路露;luan:乱;lun:论轮;luo:络罗落逻;ma:吗码马;man:慢曼满漫;mang:芒;mao:冒毛貌锚;me:么;mei:媒梅每没美;men:们门;meng:梦蒙;mi:密谧迷;mian:免勉眠面;miao:描秒;ming:名命明;mo:墨寞摸末模磨莫默;mou:某;mu:姆幕木母目;na:哪纳那;nai:耐;nan:南男难;nang:囊;ne:呢;nei:内;neng:能;ni:你匿尼拟逆;nian:年念;nie:捏;ning:凝宁;niu:钮;nu:努;nuan:暖;ou:偶;pa:啪帕怕;pai:拍排;pan:判畔盘;pao:抛;pei:培配;pen:盆;pi:僻匹噼皮;pian:偏片;piao:漂飘;pin:拼频;ping:屏平;po:破;pu:普铺;qi:七其启器弃憩期气起齐;qian:乾前千嵌浅签迁;qiang:墙强;qiao:乔;qie:且切茄锲;qin:勤;qing:倾情擎晴清请轻;qiong:穷;qiu:求裘;qu:区去取渠趋驱;quan:全圈权;que:确缺;ran:染然;rang:让;rao:扰;re:热;ren:人任忍认;reng:仍;ri:日;rong:容;rou:柔;ru:入如;rui:锐;run:润;ruo:若;sai:塞;san:三散;sang:桑;se:色;sha:杀沙;shan:删善山闪;shang:上伤尚;shao:少稍韶;she:射舍设;shen:什伸深身;sheng:剩升声生盛省;shi:世事使势十史士失始实室市式时是湿矢石示视识试诗适释;shou:受守手收首;shu:书属数术束树疏竖署舒输述鼠;shua:刷;shuang:双;shui:水谁;shun:瞬顺;shuo:烁说;si:丝似四思斯死;song:送颂;sou:搜;su:素速;suan:算;sui:岁随;suo:所索缩;ta:他塔它;tai:台太态;tan:弹探;tang:唐;tao:套;te:特;teng:腾;ti:体屉提替题;tian:填天添田;tiao:条调跳;tie:贴;ting:停听;tong:同桶统通铜;tou:头投透;tu:图徒突途;tui:推腿退;tuo:托拖脱跎;wa:挖;wai:外;wan:万完挽晚;wang:往忘望王网;wei:为伟伪位唯围尾微未维苇;wen:文温稳纹问;wo:我;wu:五兀务吾悟无物舞芜误雾;xi:习兮吸喜嬉希息晰析汐系细西隙;xia:下夏霞;xian:先弦显现线羡闲限险陷;xiang:享像向响想橡相详项香;xiao:小效校消销;xie:些写懈泄;xin:信心新;xing:型幸形性星行醒;xiong:雄;xiu:休修;xu:序绪续虚许需须;xuan:悬旋渲选;xue:学雪;xun:循询;ya:压涯;yan:延沿眼研衍言颜验;yang:仰央样;yao:要;ye:业也夜腋野页;yi:一义以依已异意易毅溢疑益移议遗;yin:因引阴隐音;ying:应影映硬英萤;yong:勇拥永用;you:优又右有由;yu:与于余域愚榆欲玉语雨预鱼;yuan:元原圆怨愿渊源缘远;yue:月约越;yun:云允匀运;za:杂;zai:再在载;zan:暂;zao:噪早造;ze:则择责;zen:怎;zeng:增;zhai:摘窄;zhan:占展站;zhang:丈张章;zhao:找照罩;zhe:折着者这遮;zhen:帧真针;zheng:争挣整正蒸证;zhi:之值制只址志执指支止治直知纸置职至致质;zhong:中众种终重钟;zhou:周舟轴;zhu:主住助柱注烛珠筑逐驻;zhuan:专转;zhuang:壮状装;zhui:追;zhun:准;zhuo:卓桌;zi:子字自资;zong:总棕纵;zou:奏走;zu:卒祖组足阻;zui:最;zun:尊遵;zuo:作做坐左昨';
  var _pyCharMap = null;
  function pinyinCharMap() {
    if (_pyCharMap) return _pyCharMap;
    var map = {};
    PY_TABLE.split(';').forEach(function (seg) {
      var i = seg.indexOf(':');
      if (i < 0) return;
      var syl = seg.slice(0, i);
      var chars = seg.slice(i + 1);
      for (var k = 0; k < chars.length; k++) map[chars.charAt(k)] = syl;
    });
    _pyCharMap = map;
    return map;
  }

  /* 全拼：汉字转无声调拼音并连写；字母数字原样保留，标点与空格丢弃 */
  function toPinyin(text) {
    var map = pinyinCharMap();
    var s = String(text == null ? '' : text).toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (map[ch]) out += map[ch];
      else if (/[a-z0-9]/.test(ch)) out += ch;
    }
    return out;
  }

  /* 首字母：字体 -> zt，番茄钟 -> fqz */
  function toPinyinInitials(text) {
    var map = pinyinCharMap();
    var s = String(text == null ? '' : text).toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (map[ch]) out += map[ch].charAt(0);
      else if (/[a-z0-9]/.test(ch)) out += ch;
    }
    return out;
  }

  var _audioCtx = null;
  /* v2.2.0：allowResume=false 用于「只建缓冲、不出声」的预热场景
     （打开设置时顺手把噪声算好），不要因为算数据就音频会话常驻 */
  function getAudioContext(allowResume) {
    if (!_audioCtx) {
      var Ctx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
      if (!Ctx) return null;
      try { _audioCtx = new Ctx(); } catch (e) { return null; }
    }
    if (_audioCtx.state === 'suspended' && allowResume !== false) {
      // 浏览器自动播放策略：仅在用户手势调用链中 resume 才会生效
      try { _audioCtx.resume(); } catch (e) {}
    }
    return _audioCtx;
  }

  return {
    VERSION: VERSION,
    pad2: pad2,
    localDateKey: localDateKey,
    parseLocalDate: parseLocalDate,
    addDays: addDays,
    clamp: clamp,
    pomodoroRemaining: pomodoroRemaining,
    stopwatchElapsed: stopwatchElapsed,
    splitHMS: splitHMS,
    daysUntil: daysUntil,
    formatDuration: formatDuration,
    recordSeconds: recordSeconds,
    toPinyin: toPinyin,
    toPinyinInitials: toPinyinInitials,
    getAudioContext: getAudioContext,
    icon: icon,
    mountIcons: mountIcons
  };
});
