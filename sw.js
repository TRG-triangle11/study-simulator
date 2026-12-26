/**
 * sw.js — 自习模拟器 Service Worker (v2.6.0)
 *
 * 目标：装到手机主屏后离线也能打开、断网不白屏。
 * 策略：
 *   - 安装时预缓存「应用外壳」（页面、样式、脚本、字体、图标），保证首屏离线可用
 *   - 页面导航：网络优先（有网就拿到最新版），失败回落缓存
 *   - 其它同源资源：缓存优先（`?v=` 带版本号，内容不变），命中不到再走网络并顺手缓存
 *   - 壁纸等大图不预缓存，按需缓存，避免首次安装就下载十几 MB
 *   - 窗户雨滴的第三方库 assets/vendor/raindrop-fx.min.js **不进外壳**：
 *     只有开了这个特效的人才会按需下载（180KB），下载后由「其它资源」那条
 *     规则缓存进版本缓存，之后离线可用。v2.4.0 起雨滴改回这套 WebGL2 实现。
 *   - v2.2.0 新增 coach.js（进主界面后的功能提示），已加入外壳清单；
 *     录音仍不进外壳，按需缓存到跨版本持久的媒体缓存里。
 *   - v2.3.0 新增 pulse.js（点击微光反馈），已加入外壳清单。
 *
 * 注意：File 协议（双击 index.html）下浏览器不注册 Service Worker，
 * 页面里已做协议判断，不会报错。
 */
'use strict';

const VERSION = '2.6.0';
const CACHE = 'study-sim-' + VERSION;
/* v1.7.3：壁纸等图片放独立媒体缓存，跨版本持久——
   版本更新只重建外壳缓存，不再把几十 MB 的壁纸一起清掉重新下载 */
const MEDIA_CACHE = 'study-sim-media';
/* v1.9.4：字体放进跨版本持久缓存。字体内容几乎不变，但此前每次版本更新
   都会被 install 的 cache:'reload' 强制重新下载近 1MB，iPad 上表现为
   「先显示系统字体、很久才换成鸿蒙字体」。 */
const FONT_CACHE = 'study-sim-fonts';

const SHELL = [
  './',
  './index.html',
  './style.css?v=2.6.0',
  './util.js?v=2.6.0',
  './db.js?v=2.6.0',
  './sound.js?v=2.6.0',
  './ambient.js?v=2.6.0',
  './particles.js?v=2.6.0',
  './window-rain.js?v=2.6.0',
  './intro.js?v=2.6.0',
  './tour.js?v=2.6.0',
  './pulse.js?v=2.6.0',
  './tips.js?v=2.6.0',
  './coach.js?v=2.6.0',
  './ag-input.js?v=2.6.0',
  './app.js?v=2.6.0',
  './manifest.webmanifest',
  './assets/icons/app-icon-192.png',
  './assets/icons/app-icon-512.png',
  './assets/icons/app-icon-maskable-512.png',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/app-icon-light-192.png',
  './assets/icons/favicon.svg',
  './assets/icons/github-avatar.jpg',
  /* v1.9.0：HarmonyOS 6 档真实字重 + Outfit 可变字体（按需加载，未用到的字重不会预下载） */
  './assets/fonts/harmonyos-sans-sc-thin.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-light.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-regular.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-medium.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-bold.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-black.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-bold-extra.woff2?v=fonts1',
  './assets/fonts/harmonyos-sans-sc-regular-extra.woff2?v=fonts1',
  './assets/fonts/egg-xiaobiaosong.woff2?v=fonts1',
  './assets/fonts/dseg7-classic-700.woff2',
  './assets/fonts/dseg7-classic-400-normal.woff2',
  './assets/fonts/space-mono-700.woff2',
  './assets/fonts/ibm-plex-mono-700.woff2',
  './assets/fonts/outfit-variable.woff2?v=fonts1',
  /* v2.0.1：Barlow 静态 9 字重 + Jost / Nunito Sans 可变字体（均为 SIL OFL 1.1） */
  './assets/fonts/barlow-100.woff2?v=fonts1',
  './assets/fonts/barlow-200.woff2?v=fonts1',
  './assets/fonts/barlow-300.woff2?v=fonts1',
  './assets/fonts/barlow-400.woff2?v=fonts1',
  './assets/fonts/barlow-500.woff2?v=fonts1',
  './assets/fonts/barlow-600.woff2?v=fonts1',
  './assets/fonts/barlow-700.woff2?v=fonts1',
  './assets/fonts/barlow-800.woff2?v=fonts1',
  './assets/fonts/barlow-900.woff2?v=fonts1',
  './assets/fonts/jost-variable.woff2?v=fonts1',
  './assets/fonts/nunito-sans-variable.woff2?v=fonts1',
  /* v2.1：引导页词云字体（按词库生成的字形子集，共约 600KB，见 tests/tools/subset-intro-fonts.py） */
  './assets/fonts/intro-serif-cn-300.woff2?v=fonts2',
  './assets/fonts/intro-serif-cn-400.woff2?v=fonts2',
  './assets/fonts/intro-serif-cn-500.woff2?v=fonts2',
  './assets/fonts/intro-serif-cn-700.woff2?v=fonts2',
  './assets/fonts/intro-serif-cn-900.woff2?v=fonts2',
  './assets/fonts/intro-sans-cn-300.woff2?v=fonts2',
  './assets/fonts/intro-sans-cn-500.woff2?v=fonts2',
  './assets/fonts/intro-sans-cn-700.woff2?v=fonts2',
  './assets/fonts/intro-serif-jp-400.woff2?v=fonts2',
  './assets/fonts/intro-serif-jp-700.woff2?v=fonts2',
  './assets/fonts/intro-sans-jp-400.woff2?v=fonts2',
  './assets/fonts/intro-serif-kr-400.woff2?v=fonts2',
  './assets/fonts/intro-sans-kr-400.woff2?v=fonts2',
  /* 介绍页（四个节目）宋体：Noto Serif SC 按 unicode-range 分片，
     让 iPad 等没有系统宋体的设备与电脑端渲染一致；只加载命中字符的分片 */
  './assets/fonts/tour-serif-106.woff2?v=fonts1',
  './assets/fonts/tour-serif-111.woff2?v=fonts1',
  './assets/fonts/tour-serif-112.woff2?v=fonts1',
  './assets/fonts/tour-serif-113.woff2?v=fonts1',
  './assets/fonts/tour-serif-114.woff2?v=fonts1',
  './assets/fonts/tour-serif-115.woff2?v=fonts1',
  './assets/fonts/tour-serif-116.woff2?v=fonts1',
  './assets/fonts/tour-serif-117.woff2?v=fonts1',
  './assets/fonts/tour-serif-118.woff2?v=fonts1',
  './assets/fonts/tour-serif-119.woff2?v=fonts1'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 单个资源失败不阻断安装，避免某个文件缺失导致整个离线能力失效
    const isFont = (url) => url.indexOf('./assets/fonts/') === 0;
    await Promise.all(SHELL.filter((url) => !isFont(url))
      .map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null)));
    /* 字体单独放持久缓存，且已缓存就跳过 —— 版本更新不再重复下载 */
    const fcache = await caches.open(FONT_CACHE);
    await Promise.all(SHELL.filter(isFont).map(async (url) => {
      if (await fcache.match(url)) return;
      await fcache.add(new Request(url, { cache: 'reload' })).catch(() => null);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k === CACHE || k === MEDIA_CACHE || k === FONT_CACHE ? null : caches.delete(k))));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：网络优先，断网回落缓存首页
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (err) {
        const cached = await caches.match('./index.html');
        return cached || Response.error();
      }
    })());
    return;
  }

  // 音频（白噪音录音）：缓存优先，并且**忽略 Range**。
  // 媒体元素会先发分段请求去读时长/元数据，Service Worker 回整段 200 最稳；
  // 这些文件都在 3MB 以内，整段读并不亏，而且第二次起完全离线可用。
  if (req.destination === 'audio' || /\.(mp3|ogg|m4a)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const hit = await cache.match(url.pathname, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(new Request(url.href, { mode: 'same-origin', credentials: 'same-origin' }));
        if (res && res.status === 200) cache.put(url.pathname, res.clone());
        return res;
      } catch (err) {
        return Response.error();
      }
    })());
    return;
  }

  // 其它资源：缓存优先
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        // 图片进媒体缓存、字体进持久字体缓存，其余进版本缓存
        const name = req.destination === 'image' ? MEDIA_CACHE
                   : req.destination === 'font' ? FONT_CACHE : CACHE;
        if (['image', 'font', 'style', 'script'].indexOf(req.destination) >= 0) {
          const cache = await caches.open(name);
          cache.put(req, res.clone());
        }
      }
      return res;
    } catch (err) {
      const loose = await caches.match(req, { ignoreSearch: true });
      return loose || Response.error();
    }
  })());
});
