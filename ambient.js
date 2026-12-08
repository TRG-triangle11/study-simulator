/**
 * ambient.js — 白噪音引擎 (v2.2.0)
 *
 * 这一版把 v2.2.0 之前的「程序合成」整条删掉了，只留真实录音：
 *   audio/ 目录下的 mp3（moodist 原件 + XMSLEEP 补齐），全部做过响度归一。
 * 播放入口两级：
 *   1) fetch + decodeAudioData → AudioBufferSourceNode(loop)，循环精确到采样，
 *      还能进同一条压限总线（http / PWA 走这条）
 *   2) <audio loop> + element.volume 斜坡（file:// 下 fetch 被浏览器拦掉，
 *      这一级保证双击 index.html 也出真声）
 *
 * 设计要点：
 *   - 18 条混音轨按 5 个分类摆放；雨声 / 行走带「子选项」，切换时新旧音源交叉淡化
 *   - 录音没下完时先记「载入中」，到位了自动接上；暂停再播从原位置续上
 *   - 主输出串一级压限器，多轨叠加不削波
 *   - 「功能开关」与「正在播放」仍是两个状态：打开功能只放出入口，不出声
 */
(function () {
  "use strict";

  const AMB_KEY = 'studySimAmbient';

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  /* ===== 音源目录 =====
     cat 决定它出现在浮窗 / 设置的哪个分类页；
     variants 表示这条轨有子选项（雨声 9 种、行走 2 种），切换只换音源不动音量。 */
  const CATS = [
    { id: 'base',   name: '底噪' },
    { id: 'rain',   name: '雨声' },
    { id: 'nature', name: '自然' },
    { id: 'wild',   name: '野外' },
    { id: 'place',  name: '场所' }
  ];

  const TRACKS = {
    white: {
      cat: 'base', name: '白噪音', icon: '🌫️',
      src: 'audio/noise/white-noise.mp3'
    },
    fan: {
      cat: 'base', name: '吊扇', icon: '🌀',
      src: 'audio/things/ceiling-fan.mp3'
    },
    clock: {
      cat: 'base', name: '时钟', icon: '🕰️',
      src: 'audio/things/clock.mp3'
    },
    chimes: {
      cat: 'base', name: '风铃', icon: '🎐',
      src: 'audio/things/wind-chimes.mp3'
    },

    rain: {
      cat: 'rain', name: '雨声', icon: '🌧️',
      variants: [
        { id: 'window',   name: '窗外', src: 'audio/rain/rain-on-window.mp3' },
        { id: 'light',    name: '小雨', src: 'audio/rain/light-rain.mp3' },
        { id: 'heavy',    name: '大雨', src: 'audio/rain/heavy-rain.mp3' },
        { id: 'glass',    name: '打窗', src: 'audio/rain/heavy-rain-on-glass.mp3' },
        { id: 'eaves',    name: '屋檐', src: 'audio/rain/rain-on-eaves.mp3' },
        { id: 'umbrella', name: '伞上', src: 'audio/rain/rain-on-umbrella.mp3' },
        { id: 'tent',     name: '帐篷', src: 'audio/rain/rain-on-tent.mp3' },
        { id: 'leaves',   name: '叶上', src: 'audio/rain/rain-on-leaves.mp3' },
        { id: 'thunder',  name: '雷雨', src: 'audio/rain/thunder.mp3' }
      ]
    },

    river: {
      cat: 'nature', name: '河流', icon: '🏞️',
      src: 'audio/nature/river.mp3'
    },
    lake: {
      cat: 'nature', name: '湖泊', icon: '🪷',
      src: 'audio/nature/lake.mp3'
    },
    waves: {
      cat: 'nature', name: '海浪', icon: '🌊',
      src: 'audio/nature/waves.mp3'
    },
    campfire: {
      cat: 'nature', name: '篝火', icon: '🔥',
      src: 'audio/nature/campfire.mp3'
    },
    wind: {
      cat: 'nature', name: '风吹树林', icon: '🍃',
      src: 'audio/nature/wind.mp3'
    },
    howl: {
      cat: 'nature', name: '呼啸的风', icon: '🌬️',
      src: 'audio/nature/howling-wind.mp3'
    },

    field: {
      cat: 'wild', name: '田野', icon: '🌾',
      src: 'audio/nature/field.mp3'
    },
    jungle: {
      cat: 'wild', name: '丛林', icon: '🌴',
      src: 'audio/nature/jungle.mp3'
    },
    droplets: {
      cat: 'wild', name: '水滴', icon: '💦',
      src: 'audio/nature/droplets.mp3'
    },
    snow: {
      cat: 'wild', name: '雪', icon: '❄️',
      src: 'audio/nature/walk-in-snow.mp3'
    },
    walk: {
      cat: 'wild', name: '行走', icon: '👣',
      variants: [
        { id: 'leaves', name: '落叶', src: 'audio/nature/walk-on-leaves.mp3' },
        { id: 'gravel', name: '碎石', src: 'audio/nature/walk-on-gravel.mp3' }
      ]
    },

    library: {
      cat: 'place', name: '图书馆', icon: '📚',
      src: 'audio/places/library.mp3'
    },
    road: {
      cat: 'place', name: '道路', icon: '🛣️',
      src: 'audio/urban/road.mp3'
    }
  };

  const DEFAULT_TRACKS = {
    white: 0, fan: 0, clock: 0, chimes: 0,
    rain: 60,
    river: 0, lake: 0, waves: 0, campfire: 0, wind: 0, howl: 0,
    field: 0, jungle: 0, droplets: 0, snow: 0, walk: 0,
    library: 0, road: 0
  };
  const DEFAULT_VARIANTS = { rain: 'window', walk: 'leaves' };

  /* 旧版的两条合成轨：迁移到对应的真实录音，音量带过去 */
  const LEGACY_KEYS = { fire: 'campfire', night: 'wind' };

  function makeBaseState() {
    return {
      enabled: false,
      uiEnabled: false,
      masterVol: 80,
      tracks: Object.assign({}, DEFAULT_TRACKS),
      variants: Object.assign({}, DEFAULT_VARIANTS)
    };
  }

  function loadState() {
    const base = makeBaseState();
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem(AMB_KEY)); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;

    /* 旧版只有 enabled：曾经开过声音的，视为功能已启用 */
    base.uiEnabled = typeof parsed.uiEnabled === 'boolean' ? parsed.uiEnabled : !!parsed.enabled;
    /* 音频必须由用户手势启动：每次打开页面一律从「未播放」开始 */
    base.enabled = false;

    if (Number.isFinite(Number(parsed.masterVol))) {
      base.masterVol = clamp(Number(parsed.masterVol), 0, 100);
    }
    const old = (parsed.tracks && typeof parsed.tracks === 'object') ? parsed.tracks : {};
    Object.keys(base.tracks).forEach((k) => {
      let v = old[k];
      if (v === undefined) {
        /* 从旧键搬过来（fire → campfire / night → wind） */
        Object.keys(LEGACY_KEYS).forEach((lk) => {
          if (LEGACY_KEYS[lk] === k && old[lk] !== undefined) v = old[lk];
        });
      }
      const n = Number(v);
      if (Number.isFinite(n)) base.tracks[k] = clamp(n, 0, 100);
    });
    if (parsed.variants && typeof parsed.variants === 'object') {
      Object.keys(base.variants).forEach((k) => {
        const id = parsed.variants[k];
        if (TRACKS[k] && TRACKS[k].variants && TRACKS[k].variants.some((x) => x.id === id)) {
          base.variants[k] = id;
        }
      });
    }
    return base;
  }

  const state = loadState();

  function saveState() {
    try { localStorage.setItem(AMB_KEY, JSON.stringify(state)); } catch (e) { /* 隐私模式忽略 */ }
  }

  /* ===== 音源定位 ===== */
  function variantOf(key) {
    const t = TRACKS[key];
    if (!t || !t.variants) return null;
    const id = state.variants[key];
    return t.variants.filter((v) => v.id === id)[0] || t.variants[0];
  }
  function srcOf(key) {
    const t = TRACKS[key];
    if (!t) return '';
    if (t.variants) {
      const v = variantOf(key);
      return v ? v.src : '';
    }
    return t.src || '';
  }

  /* ===== 音频上下文与主输出 ===== */
  function audioCtx(allowResume) {
    return window.StudyUtil ? window.StudyUtil.getAudioContext(allowResume !== false) : null;
  }

  let _master = null;
  function masterNode() {
    const ctx = audioCtx(true);
    if (!ctx) return null;
    if (_master) return _master;
    _master = ctx.createGain();
    _master.gain.setValueAtTime(state.masterVol / 100, ctx.currentTime);
    let tail = _master;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      /* 多轨叠加时兜住峰值；-8dB 起控、5:1，正常单轨不会被压到 */
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-8, ctx.currentTime);
      comp.knee.setValueAtTime(8, ctx.currentTime);
      comp.ratio.setValueAtTime(5, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.25, ctx.currentTime);
      _master.connect(comp);
      tail = comp;
    }
    tail.connect(ctx.destination);
    return _master;
  }

  /* 音量曲线：线性百分比听感太冲，指数化之后小音量段更细 */
  function curve(v) {
    v = clamp(Number(v) || 0, 0, 1);
    return Math.pow(v, 1.45) * 0.9;
  }

  /* ===== 录音缓冲 ===== */
  const decoded = {};     // src -> AudioBuffer
  const loading = {};     // src -> Promise
  const failed = {};      // src -> true
  const els = {};         // src -> <audio>
  const CAN_FETCH = (typeof location === 'undefined') ? true : location.protocol !== 'file:';

  function loadBuffer(src) {
    if (decoded[src]) return Promise.resolve(decoded[src]);
    if (failed[src] || !src || !CAN_FETCH) return Promise.resolve(null);
    if (loading[src]) return loading[src];
    const ctx = audioCtx(false);
    if (!ctx) return Promise.resolve(null);

    loading[src] = fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then((ab) => new Promise((resolve, reject) => {
        /* 同时挂回调与 Promise：老 Safari 只认回调 */
        let settled = false;
        const ok = (buf) => { if (!settled) { settled = true; resolve(buf); } };
        const bad = (err) => { if (!settled) { settled = true; reject(err); } };
        try {
          const p = ctx.decodeAudioData(ab, ok, bad);
          if (p && typeof p.then === 'function') p.then(ok, bad);
        } catch (e) { bad(e); }
      }))
      .then((buf) => {
        decoded[src] = buf;
        return buf;
      })
      .catch(() => {
        failed[src] = true;
        return null;
      })
      .then((buf) => {
        delete loading[src];
        notify();
        return buf;
      });
    return loading[src];
  }

  /* ===== 正在播放的节点 ===== */
  const active = {};      // key -> node
  const pending = {};     // key -> src（录音还在路上）
  const resumeAt = {};    // key -> 秒，暂停后从这里续上

  function bufferNode(buf, offset) {
    const ctx = audioCtx(true);
    if (!ctx) return null;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    const master = masterNode();
    if (!master) return null;
    gain.connect(master);

    const dur = buf.duration || 1;
    const at = Number.isFinite(offset) && offset > 0 ? offset % dur : 0;
    const t0 = ctx.currentTime;
    try { src.start(0, at); } catch (e) { /* 已启动过则忽略 */ }

    return {
      kind: 'buffer',
      gain,
      setVolume(v, tc) {
        try { gain.gain.setTargetAtTime(curve(v), ctx.currentTime, tc || 0.06); } catch (e) {}
      },
      fadeIn(v) {
        try {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.setTargetAtTime(curve(v), t + 0.01, 0.12);
        } catch (e) {}
      },
      offset() { return (at + (ctx.currentTime - t0)) % dur; },
      stop() {
        try {
          const t = ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(gain.gain.value, t);
          gain.gain.setTargetAtTime(0.0001, t, 0.05);
        } catch (e) {}
        setTimeout(() => { try { src.stop(); } catch (e) {} }, 220);
      }
    };
  }

  function rampElement(el, target, ms) {
    if (el._ramp) clearInterval(el._ramp);
    const from = el.volume;
    const steps = Math.max(1, Math.round(ms / 40));
    let i = 0;
    el._ramp = setInterval(() => {
      i++;
      el.volume = clamp(from + (target - from) * (i / steps), 0, 1);
      if (i >= steps) { clearInterval(el._ramp); el._ramp = null; }
    }, 40);
  }

  function elementFor(src) {
    if (els[src]) return els[src];
    const el = document.createElement('audio');
    el.preload = 'auto';
    el.loop = true;
    el.setAttribute('playsinline', '');
    el.style.display = 'none';
    el.addEventListener('error', () => {
      failed[src] = true;
      /* 正在播这条的轨要放下，别让按钮显示播放中却一片安静 */
      Object.keys(active).forEach((k) => {
        if (active[k] && active[k].el === el) {
          delete active[k];
          try { el.pause(); } catch (e) {}
        }
      });
      notify();
    });
    el.src = src;
    (document.body || document.documentElement).appendChild(el);
    els[src] = el;
    return el;
  }

  function elementNode(src, offset) {
    const el = elementFor(src);
    const dur = el.duration || 0;
    el.currentTime = Number.isFinite(offset) && offset > 0
      ? (dur ? offset % dur : offset)
      : 0;
    el.volume = 0;
    try { const p = el.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    return {
      kind: 'element',
      el,
      setVolume(v) {
        rampElement(el, curve(v) * (state.masterVol / 100), 140);
      },
      fadeIn(v) {
        rampElement(el, curve(v) * (state.masterVol / 100), 180);
      },
      offset() { return el.currentTime || 0; },
      stop() {
        rampElement(el, 0, 150);
        setTimeout(() => { try { el.pause(); } catch (e) {} }, 210);
      }
    };
  }

  /* ===== 状态通知（UI 靠它刷新「载入中 / 播放中」） ===== */
  let statusCb = null;
  function notify() {
    if (typeof statusCb === 'function') {
      try { statusCb(); } catch (e) { /* UI 自己的错误不该拖垮音频 */ }
    }
  }

  /* ===== 轨道生命周期 ===== */
  function startTrack(key, offset) {
    if (!state.enabled || active[key] || pending[key]) return;
    if (!TRACKS[key]) return;
    const src = srcOf(key);
    if (!src) return;

    if (decoded[src]) {
      const node = bufferNode(decoded[src], offset);
      if (!node) return;
      active[key] = node;
      node.fadeIn(state.tracks[key] / 100);
      notify();
      return;
    }

    /* file:// 下 fetch 必被拦，直接走 <audio> */
    if (!CAN_FETCH) {
      const node = elementNode(src, offset);
      active[key] = node;
      node.fadeIn(state.tracks[key] / 100);
      notify();
      return;
    }

    pending[key] = src;
    notify();
    loadBuffer(src).then((buf) => {
      if (pending[key] !== src) return;
      delete pending[key];
      if (!state.enabled || state.tracks[key] <= 0) { notify(); return; }
      if (buf) {
        const node = bufferNode(buf, offset);
        if (node) {
          active[key] = node;
          node.fadeIn(state.tracks[key] / 100);
        }
      } else {
        /* 录音真的拿不到（404 / 解码失败）：最后试一次 <audio> */
        const node = elementNode(src, 0);
        active[key] = node;
        node.fadeIn(state.tracks[key] / 100);
      }
      notify();
    });
  }

  function stopTrack(key) {
    delete pending[key];
    const node = active[key];
    if (!node) return;
    delete active[key];
    try { resumeAt[key] = node.offset ? node.offset() : 0; } catch (e) { resumeAt[key] = 0; }
    try { node.stop(); } catch (e) {}
  }

  function stopAllTracks() {
    Object.keys(pending).forEach((k) => { delete pending[k]; });
    Object.keys(active).forEach(stopTrack);
    notify();
  }

  function applyMasterVolume() {
    const ctx = audioCtx(false);
    if (_master && ctx) {
      try { _master.gain.setTargetAtTime(state.masterVol / 100, ctx.currentTime, 0.06); } catch (e) {}
    }
    /* <audio> 兜底轨不在 Web Audio 总线上，主音量得自己乘进去 */
    Object.keys(active).forEach((k) => {
      const n = active[k];
      if (n && n.el && n.setVolume) n.setVolume(state.tracks[k] / 100);
    });
  }

  function setMasterVolume(v) {
    state.masterVol = clamp(Number(v) || 0, 0, 100);
    saveState();
    applyMasterVolume();
    notify();
  }

  function setTrackVolume(key, v) {
    if (!TRACKS[key]) return;
    state.tracks[key] = clamp(Number(v) || 0, 0, 100);
    saveState();
    if (!state.enabled || state.tracks[key] <= 0) {
      stopTrack(key);
      notify();
      return;
    }
    if (!active[key]) startTrack(key, resumeAt[key] || 0);
    if (active[key] && active[key].setVolume) {
      active[key].setVolume(state.tracks[key] / 100, 0.08);
    }
    notify();
  }

  /* 预设一次性套用：只写一遍存储、只通知一次 UI */
  function applyMix(map) {
    map = map || {};
    Object.keys(TRACKS).forEach((k) => {
      state.tracks[k] = clamp(Number(map[k]) || 0, 0, 100);
    });
    saveState();
    if (state.enabled) {
      Object.keys(TRACKS).forEach((k) => {
        if (state.tracks[k] > 0) {
          if (!active[k]) startTrack(k, resumeAt[k] || 0);
          else if (active[k].setVolume) active[k].setVolume(state.tracks[k] / 100, 0.1);
        } else {
          stopTrack(k);
        }
      });
    }
    notify();
  }

  function setVariant(key, id) {
    const t = TRACKS[key];
    if (!t || !t.variants) return false;
    if (!t.variants.some((v) => v.id === id)) return false;
    if (state.variants[key] === id) return false;
    state.variants[key] = id;
    saveState();
    /* 正在播 / 正在载入：换源重来，旧源淡出、新源淡入，中间不留白 */
    if (state.enabled && state.tracks[key] > 0 && (active[key] || pending[key])) {
      stopTrack(key);
      startTrack(key, 0);
    }
    notify();
    return true;
  }

  /* ===== 引导演示豁免（v2.6.0）=====
     引导第 4 步会把浮窗摆出来给用户试。功能开关可能还是关的，
     此时 toggleMasterSound / 预设按钮一律直接 return —— 用户点下去毫无反应，
     看起来就是「开关点不了」。演示期间打开这个豁免，让控件真的可用。 */
  let demoBypass = false;
  function setDemoBypass(on) { demoBypass = !!on; }
  function usable() { return state.uiEnabled || demoBypass; }

  function toggleMasterSound(force) {
    /* 功能没开时不允许「隐身播放」（引导演示期间例外） */
    if (!usable() && force !== false) return false;
    const on = typeof force === 'boolean' ? force : !state.enabled;
    state.enabled = on;
    saveState();

    if (!on) {
      stopAllTracks();
      return false;
    }
    const ctx = audioCtx(true);
    if (!ctx) { state.enabled = false; saveState(); return false; }
    masterNode();
    applyMasterVolume();
    Object.keys(TRACKS).forEach((k) => {
      if (state.tracks[k] > 0) startTrack(k, resumeAt[k] || 0);
      else stopTrack(k);
    });
    notify();
    return true;
  }

  function setFeatureEnabled(on) {
    state.uiEnabled = !!on;
    if (!state.uiEnabled) {
      state.enabled = false;
      stopAllTracks();
    } else {
      /* 只建上下文、不 resume；顺手把当前有音量的轨拉下来 */
      audioCtx(false);
      prefetchSelected();
    }
    saveState();
    notify();
    return state.uiEnabled;
  }

  /* ===== 预取 ===== */
  function prefetchSelected() {
    if (!CAN_FETCH) return;
    Object.keys(TRACKS).forEach((k) => {
      if (state.tracks[k] > 0) loadBuffer(srcOf(k));
    });
  }
  function prefetchTrack(key) {
    if (!CAN_FETCH || !usable() || !TRACKS[key]) return;
    if (state.tracks[key] <= 0) loadBuffer(srcOf(key));
  }
  /* 兼容旧调用：预热 = 建上下文 + 预取当前选中的轨（不再生成噪声缓冲） */
  function warm() {
    audioCtx(false);
    if (state.uiEnabled) prefetchSelected();
  }

  function trackStatus(key) {
    if (active[key]) return 'playing';
    if (pending[key]) return 'loading';
    if (failed[srcOf(key)]) return 'failed';
    return 'idle';
  }

  /* ===== 试听（v2.3.0）=====
     引导里的「演示态」用：播一小段就走，不写进 active[]、不动各轨音量、
     不影响用户正在播的混音，也不改任何设置。走主总线（压限兜底），
     音量固定 —— 用户自己的主音量设置不参与，演示就是演示。 */
  let previewNode = null, previewTimer = null;

  function stopPreview() {
    if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
    const node = previewNode;
    previewNode = null;
    if (node && node.stop) { try { node.stop(); } catch (e) {} }
  }

  function preview(key, ms) {
    if (!TRACKS[key]) return false;
    const src = srcOf(key);
    if (!src) return false;
    stopPreview();
    const dur = Math.max(1200, Number(ms) || 5000);
    const attach = (node) => {
      if (!node) return false;
      previewNode = node;
      node.fadeIn(0.8);
      previewTimer = setTimeout(stopPreview, dur);
      return true;
    };
    if (decoded[src]) return attach(bufferNode(decoded[src], 0));
    /* file:// 下 fetch 必被拦，直接走 <audio>；此时 play() 需要用户手势，试听本身就是点击触发的 */
    if (!CAN_FETCH) return attach(elementNode(src, 0));
    loadBuffer(src).then((buf) => { if (buf) attach(bufferNode(buf, 0)); });
    return true;
  }

  /* 入口按钮的初始显隐：ambient.js 早于 app.js 执行，先在首帧前藏好 */
  try {
    const btn = document.getElementById('ambientBtn');
    if (btn) btn.classList.toggle('is-off', !state.uiEnabled);
  } catch (e) {}

  window.StudyAmbient = {
    cats: CATS,
    tracks: TRACKS,
    getState: () => state,
    srcOf,
    setMasterVolume,
    setTrackVolume,
    applyMix,
    setVariant,
    toggleMasterSound,
    setFeatureEnabled,
    setDemoBypass,
    stopAllTracks,
    warmBuffers: warm,
    warm,
    prefetchTrack,
    initTrack: startTrack,
    trackStatus,
    preview,
    stopPreview,
    onStatus(fn) { statusCb = fn; },
    /* 诊断用：哪些录音已解码 / 哪些彻底失败 / 哪些在走 <audio> */
    sourceInfo: () => ({
      decoded: Object.keys(decoded).map((k) => ({ src: k, sec: +decoded[k].duration.toFixed(1) })),
      failed: Object.keys(failed),
      elements: Object.keys(els),
      loading: Object.keys(loading),
      active: Object.keys(active)
    })
  };
})();
