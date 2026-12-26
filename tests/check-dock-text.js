/**
 * check-dock-text.js — 真实 Chrome 底栏文字防裁切 & 越界检查（零外部依赖）
 *
 *   node tests/check-dock-text.js
 *
 * 在触控模拟（1180×820, hover: none）与桌面端（1280×800, hover: hover）下，
 * 打开设置面板并逐一切换 5 个分类标签，验证：
 *   1. 当前激活的 .sTabLabel 无水平/垂直裁切（scrollWidth <= clientWidth, scrollHeight <= clientHeight）
 *   2. 触控端 .sGuideLabel 无水平/垂直裁切
 *   3. 整个 .sDock 位于 #settingsBox 边界内不溢出
 */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];
const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error('未找到 Chrome / Edge 可执行文件');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (u) => new Promise((res, rej) => {
  http.get(u, (r) => {
    let d = '';
    r.on('data', (c) => { d += c; });
    r.on('end', () => {
      try { res(JSON.parse(d)); } catch (e) { rej(e); }
    });
  }).on('error', rej);
});

async function runMode(port, mode) {
  const prof = path.join(os.tmpdir(), `chenjian-dock-check-${mode.name}-${Date.now()}`);
  const proc = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${prof}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let targets;
    for (let i = 0; i < 40; i++) {
      try { targets = await getJson(`http://127.0.0.1:${port}/json`); break; } catch { await sleep(150); }
    }
    if (!targets) throw new Error('Chrome CDP 启动超时');
    const page = targets.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 1;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) rej(m.error); else res(m.result);
      }
    };
    await new Promise((r) => { ws.onopen = r; });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const cid = id++;
      pending.set(cid, { res, rej });
      ws.send(JSON.stringify({ id: cid, method, params }));
    });
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return r.result && r.result.value;
    };

    await send('Emulation.setDeviceMetricsOverride', {
      width: mode.width, height: mode.height, deviceScaleFactor: 2, mobile: mode.mobile
    });
    if (mode.mobile) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    }
    await send('Page.enable');
    const url = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
    await send('Page.navigate', { url });
    await sleep(1400);

    await evalJs(`
      localStorage.setItem('studySimOnboardSeen', '1');
      document.documentElement.classList.remove('booting');
      document.getElementById('settings').classList.add('show');
    `);
    await sleep(450);

    const tabs = ['appearance', 'backdrop', 'focus', 'date-todo', 'about'];
    for (const tab of tabs) {
      await evalJs(`document.querySelector('.sTabBtn[data-tab="${tab}"]').click();`);
      await sleep(550);
      const res = await evalJs(`(() => {
        const b = document.querySelector('.sTabBtn[data-tab="${tab}"]');
        const l = b.querySelector('.sTabLabel');
        const dock = document.querySelector('.sDock').getBoundingClientRect();
        const box = document.getElementById('settingsBox').getBoundingClientRect();
        const gl = document.querySelector('.sGuideLabel');
        return {
          tab: '${tab}',
          lblText: l.textContent.trim(),
          lblClientW: l.clientWidth, lblScrollW: l.scrollWidth,
          lblClientH: l.clientHeight, lblScrollH: l.scrollHeight,
          guideClientW: gl.clientWidth, guideScrollW: gl.scrollWidth,
          guideClientH: gl.clientHeight, guideScrollH: gl.scrollHeight,
          dockLeft: dock.left, dockRight: dock.right,
          boxLeft: box.left, boxRight: box.right
        };
      })()`);

      if (mode.mobile) {
        assert.ok(res.lblScrollW <= res.lblClientW,
          `[${mode.name}] 「${res.lblText}」水平裁切: scrollW=${res.lblScrollW} > clientW=${res.lblClientW}`);
        assert.ok(res.lblScrollH <= res.lblClientH,
          `[${mode.name}] 「${res.lblText}」垂直裁切: scrollH=${res.lblScrollH} > clientH=${res.lblClientH}`);
        assert.ok(res.guideScrollW <= res.guideClientW,
          `[${mode.name}] 「引导」水平裁切: scrollW=${res.guideScrollW} > clientW=${res.guideClientW}`);
        assert.ok(res.guideScrollH <= res.guideClientH,
          `[${mode.name}] 「引导」垂直裁切: scrollH=${res.guideScrollH} > clientH=${res.guideClientH}`);
      }
      assert.ok(res.dockLeft >= res.boxLeft - 0.5 && res.dockRight <= res.boxRight + 0.5,
        `[${mode.name}] 底栏越界: dock=[${res.dockLeft.toFixed(1)}, ${res.dockRight.toFixed(1)}], box=[${res.boxLeft.toFixed(1)}, ${res.boxRight.toFixed(1)}]`);
      console.log(`  PASS  [${mode.name}] ${res.tab} (${res.lblText}) lbl=${res.lblClientW}x${res.lblClientH} scroll=${res.lblScrollW}x${res.lblScrollH} dock=[${Math.round(res.dockLeft - res.boxLeft)}px..${Math.round(res.boxRight - res.dockRight)}px]`);
    }
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { proc.kill(); } catch {}
    await sleep(250);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  console.log('\n[Real Chrome Dock Text & Bounds Check]');
  await runMode(9235, { name: 'touch', width: 1180, height: 820, mobile: true });
  await runMode(9236, { name: 'pc', width: 1280, height: 800, mobile: false });
  console.log('\n全部真实浏览器校验通过！\n');
})().catch((e) => {
  console.error('\n校验失败：', e && e.message);
  process.exit(1);
});
