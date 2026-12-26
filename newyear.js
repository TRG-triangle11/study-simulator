/**
 * newyear.js — 跨年倒计时与烟花彩蛋（独立可删模块）
 *
 * 触发规则（本地时间）：
 *   - 12 月 31 日 23:59:50 ~ 23:59:59：全屏最后 10 秒倒计时
 *   - 1 月 1 日 00:00:00 ~ 00:00:29：自动衔接烟花秀 + 新年祝福（每年仅自动触发一次）
 *
 * 移除方法（跨年后随时可删）：
 *   1. 删除 index.html 中的 <script src="newyear.js?v=2.5.1"></script>
 *   2. 删除 newyear.js 与 test-newyear.html
 *
 * 内嵌烟花引擎：fireworks-js 2.10.8 (MIT) — https://github.com/crashmax-dev/fireworks-js
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.StudyNewYear) return;

  /* ── 内嵌 fireworks-js 2.10.8 UMD（MIT License），走 CommonJS 分支隔离全局作用域 ── */
  var _fwExports = {};
  (function (exports, module) {
/**
 * name: fireworks-js
 * version: 2.10.8
 * author: Vitalij Ryndin (https://crashmax.ru)
 * homepage: https://fireworks.js.org
 * license MIT
 */
(function(c,u){typeof exports=="object"&&typeof module<"u"?u(exports):typeof define=="function"&&define.amd?define(["exports"],u):(c=typeof globalThis<"u"?globalThis:c||self,u(c.Fireworks={}))})(this,function(c){"use strict";function u(e){return Math.abs(Math.floor(e))}function p(e,t){return Math.random()*(t-e)+e}function o(e,t){return Math.floor(p(e,t+1))}function g(e,t,i,s){const n=Math.pow;return Math.sqrt(n(e-i,2)+n(t-s,2))}function f(e,t,i=1){if(e>360||e<0)throw new Error(`Expected hue 0-360 range, got \`${e}\``);if(t>100||t<0)throw new Error(`Expected lightness 0-100 range, got \`${t}\``);if(i>1||i<0)throw new Error(`Expected alpha 0-1 range, got \`${i}\``);return`hsla(${e}, 100%, ${t}%, ${i})`}const v=e=>{if(typeof e=="object"&&e!==null){if(typeof Object.getPrototypeOf=="function"){const t=Object.getPrototypeOf(e);return t===Object.prototype||t===null}return Object.prototype.toString.call(e)==="[object Object]"}return!1},b=["__proto__","constructor","prototype"],w=(...e)=>e.reduce((t,i)=>(Object.keys(i).forEach(s=>{b.includes(s)||(Array.isArray(t[s])&&Array.isArray(i[s])?t[s]=i[s]:v(t[s])&&v(i[s])?t[s]=w(t[s],i[s]):t[s]=i[s])}),t),{});function S(e,t){let i;return(...s)=>{i&&clearTimeout(i),i=setTimeout(()=>e(...s),t)}}class O{x;y;ctx;hue;friction;gravity;flickering;lineWidth;explosionLength;angle;speed;brightness;coordinates=[];decay;alpha=1;constructor({x:t,y:i,ctx:s,hue:n,decay:h,gravity:a,friction:r,brightness:l,flickering:d,lineWidth:x,explosionLength:m}){for(this.x=t,this.y=i,this.ctx=s,this.hue=n,this.gravity=a,this.friction=r,this.flickering=d,this.lineWidth=x,this.explosionLength=m,this.angle=p(0,Math.PI*2),this.speed=o(1,10),this.brightness=o(l.min,l.max),this.decay=p(h.min,h.max);this.explosionLength--;)this.coordinates.push([t,i])}update(t){this.coordinates.pop(),this.coordinates.unshift([this.x,this.y]),this.speed*=this.friction,this.x+=Math.cos(this.angle)*this.speed,this.y+=Math.sin(this.angle)*this.speed+this.gravity,this.alpha-=this.decay,this.alpha<=this.decay&&t()}draw(){const t=this.coordinates.length-1;this.ctx.beginPath(),this.ctx.lineWidth=this.lineWidth,this.ctx.fillStyle=f(this.hue,this.brightness,this.alpha),this.ctx.moveTo(this.coordinates[t][0],this.coordinates[t][1]),this.ctx.lineTo(this.x,this.y),this.ctx.strokeStyle=f(this.hue,this.flickering?p(0,this.brightness):this.brightness,this.alpha),this.ctx.stroke()}}class E{constructor(t,i){this.options=t,this.canvas=i,this.pointerDown=this.pointerDown.bind(this),this.pointerUp=this.pointerUp.bind(this),this.pointerMove=this.pointerMove.bind(this)}active=!1;x;y;get mouseOptions(){return this.options.mouse}mount(){this.canvas.addEventListener("pointerdown",this.pointerDown),this.canvas.addEventListener("pointerup",this.pointerUp),this.canvas.addEventListener("pointermove",this.pointerMove)}unmount(){this.canvas.removeEventListener("pointerdown",this.pointerDown),this.canvas.removeEventListener("pointerup",this.pointerUp),this.canvas.removeEventListener("pointermove",this.pointerMove)}usePointer(t,i){const{click:s,move:n}=this.mouseOptions;(s||n)&&(this.x=t.pageX-this.canvas.offsetLeft,this.y=t.pageY-this.canvas.offsetTop,this.active=i)}pointerDown(t){this.usePointer(t,this.mouseOptions.click)}pointerUp(t){this.usePointer(t,!1)}pointerMove(t){this.usePointer(t,this.active)}}class M{hue;rocketsPoint;opacity;acceleration;friction;gravity;particles;explosion;mouse;boundaries;sound;delay;brightness;decay;flickering;intensity;traceLength;traceSpeed;lineWidth;lineStyle;autoresize;constructor(){this.autoresize=!0,this.lineStyle="round",this.flickering=50,this.traceLength=3,this.traceSpeed=10,this.intensity=30,this.explosion=5,this.gravity=1.5,this.opacity=.5,this.particles=50,this.friction=.95,this.acceleration=1.05,this.hue={min:0,max:360},this.rocketsPoint={min:50,max:50},this.lineWidth={explosion:{min:1,max:3},trace:{min:1,max:2}},this.mouse={click:!1,move:!1,max:1},this.delay={min:30,max:60},this.brightness={min:50,max:80},this.decay={min:.015,max:.03},this.sound={enabled:!1,files:["explosion0.mp3","explosion1.mp3","explosion2.mp3"],volume:{min:4,max:8}},this.boundaries={debug:!1,height:0,width:0,x:50,y:50}}update(t){Object.assign(this,w(this,t))}}class z{constructor(t,i){this.options=t,this.render=i}tick=0;rafId=0;fps=60;tolerance=.1;now;mount(){this.now=performance.now();const t=1e3/this.fps,i=s=>{this.rafId=requestAnimationFrame(i);const n=s-this.now;n>=t-this.tolerance&&(this.render(),this.now=s-n%t,this.tick+=n*(this.options.intensity*Math.PI)/1e3)};this.rafId=requestAnimationFrame(i)}unmount(){cancelAnimationFrame(this.rafId)}}class L{constructor(t,i,s){this.options=t,this.updateSize=i,this.container=s}resizer;mount(){if(!this.resizer){const t=S(()=>this.updateSize(),100);this.resizer=new ResizeObserver(t)}this.options.autoresize&&this.resizer.observe(this.container)}unmount(){this.resizer&&this.resizer.unobserve(this.container)}}class T{constructor(t){this.options=t,this.init()}buffers=[];audioContext;onInit=!1;get isEnabled(){return this.options.sound.enabled}get soundOptions(){return this.options.sound}init(){!this.onInit&&this.isEnabled&&(this.onInit=!0,this.audioContext=new(window.AudioContext||window.webkitAudioContext),this.loadSounds())}async loadSounds(){for(const t of this.soundOptions.files){const i=await(await fetch(t)).arrayBuffer();this.audioContext.decodeAudioData(i).then(s=>{this.buffers.push(s)}).catch(s=>{throw s})}}play(){if(this.isEnabled&&this.buffers.length){const t=this.audioContext.createBufferSource(),i=this.buffers[o(0,this.buffers.length-1)],s=this.audioContext.createGain();t.buffer=i,s.gain.value=p(this.soundOptions.volume.min/100,this.soundOptions.volume.max/100),s.connect(this.audioContext.destination),t.connect(s),t.start(0)}else this.init()}}class C{x;y;sx;sy;dx;dy;ctx;hue;speed;acceleration;traceLength;totalDistance;angle;brightness;coordinates=[];currentDistance=0;constructor({x:t,y:i,dx:s,dy:n,ctx:h,hue:a,speed:r,traceLength:l,acceleration:d}){for(this.x=t,this.y=i,this.sx=t,this.sy=i,this.dx=s,this.dy=n,this.ctx=h,this.hue=a,this.speed=r,this.traceLength=l,this.acceleration=d,this.totalDistance=g(t,i,s,n),this.angle=Math.atan2(n-i,s-t),this.brightness=o(50,70);this.traceLength--;)this.coordinates.push([t,i])}update(t){this.coordinates.pop(),this.coordinates.unshift([this.x,this.y]),this.speed*=this.acceleration;const i=Math.cos(this.angle)*this.speed,s=Math.sin(this.angle)*this.speed;this.currentDistance=g(this.sx,this.sy,this.x+i,this.y+s),this.currentDistance>=this.totalDistance?t(this.dx,this.dy,this.hue):(this.x+=i,this.y+=s)}draw(){const t=this.coordinates.length-1;this.ctx.beginPath(),this.ctx.moveTo(this.coordinates[t][0],this.coordinates[t][1]),this.ctx.lineTo(this.x,this.y),this.ctx.strokeStyle=f(this.hue,this.brightness),this.ctx.stroke()}}class y{target;container;canvas;ctx;width;height;traces=[];explosions=[];waitStopRaf;running=!1;opts;sound;resize;mouse;raf;constructor(t,i={}){this.target=t,this.container=t,this.opts=new M,this.createCanvas(this.target),this.updateOptions(i),this.sound=new T(this.opts),this.resize=new L(this.opts,this.updateSize.bind(this),this.container),this.mouse=new E(this.opts,this.canvas),this.raf=new z(this.opts,this.render.bind(this))}get isRunning(){return this.running}get version(){return"2.10.8"}get currentOptions(){return this.opts}start(){this.running||(this.canvas.isConnected||this.createCanvas(this.target),this.running=!0,this.resize.mount(),this.mouse.mount(),this.raf.mount())}stop(t=!1){this.running&&(this.running=!1,this.resize.unmount(),this.mouse.unmount(),this.raf.unmount(),this.clear(),t&&this.canvas.remove())}async waitStop(t){if(this.running)return new Promise(i=>{this.waitStopRaf=()=>{this.waitStopRaf&&(requestAnimationFrame(this.waitStopRaf),!this.traces.length&&!this.explosions.length&&(this.waitStopRaf=null,this.stop(t),i()))},this.waitStopRaf()})}pause(){this.running=!this.running,this.running?this.raf.mount():this.raf.unmount()}clear(){this.ctx&&(this.traces=[],this.explosions=[],this.ctx.clearRect(0,0,this.width,this.height))}launch(t=1){for(let i=0;i<t;i++)this.createTrace();this.waitStopRaf||(this.start(),this.waitStop())}updateOptions(t){this.opts.update(t)}updateSize({width:t=this.container.clientWidth,height:i=this.container.clientHeight}={}){this.width=t,this.height=i,this.canvas.width=t,this.canvas.height=i,this.updateBoundaries({...this.opts.boundaries,width:t,height:i})}updateBoundaries(t){this.updateOptions({boundaries:t})}createCanvas(t){t instanceof HTMLCanvasElement?(t.isConnected||document.body.append(t),this.canvas=t):(this.canvas=document.createElement("canvas"),this.container.append(this.canvas)),this.ctx=this.canvas.getContext("2d"),this.updateSize()}render(){if(!this.ctx||!this.running)return;const{opacity:t,lineStyle:i,lineWidth:s}=this.opts;this.ctx.globalCompositeOperation="destination-out",this.ctx.fillStyle=`rgba(0, 0, 0, ${t})`,this.ctx.fillRect(0,0,this.width,this.height),this.ctx.globalCompositeOperation="lighter",this.ctx.lineCap=i,this.ctx.lineJoin="round",this.ctx.lineWidth=p(s.trace.min,s.trace.max),this.initTrace(),this.drawTrace(),this.drawExplosion()}createTrace(){const{hue:t,rocketsPoint:i,boundaries:s,traceLength:n,traceSpeed:h,acceleration:a,mouse:r}=this.opts;this.traces.push(new C({x:this.width*o(i.min,i.max)/100,y:this.height,dx:this.mouse.x&&r.move||this.mouse.active?this.mouse.x:o(s.x,s.width-s.x*2),dy:this.mouse.y&&r.move||this.mouse.active?this.mouse.y:o(s.y,s.height*.5),ctx:this.ctx,hue:o(t.min,t.max),speed:h,acceleration:a,traceLength:u(n)}))}initTrace(){if(this.waitStopRaf)return;const{delay:t,mouse:i}=this.opts;(this.raf.tick>o(t.min,t.max)||this.mouse.active&&i.max>this.traces.length)&&(this.createTrace(),this.raf.tick=0)}drawTrace(){let t=this.traces.length;for(;t--;)this.traces[t].draw(),this.traces[t].update((i,s,n)=>{this.initExplosion(i,s,n),this.sound.play(),this.traces.splice(t,1)})}initExplosion(t,i,s){const{particles:n,flickering:h,lineWidth:a,explosion:r,brightness:l,friction:d,gravity:x,decay:m}=this.opts;let P=u(n);for(;P--;)this.explosions.push(new O({x:t,y:i,ctx:this.ctx,hue:s,friction:d,gravity:x,flickering:o(0,100)<=h,lineWidth:p(a.explosion.min,a.explosion.max),explosionLength:u(r),brightness:l,decay:m}))}drawExplosion(){let t=this.explosions.length;for(;t--;)this.explosions[t].draw(),this.explosions[t].update(()=>{this.explosions.splice(t,1)})}}c.Fireworks=y,c.default=y,Object.defineProperties(c,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}})});
  })(_fwExports, { exports: _fwExports });
  var FireworksCtor = _fwExports.Fireworks || _fwExports.default || window.Fireworks;

  /* ── 独立样式注入（随模块自理，不修改 style.css） ── */
  var STYLE_ID = 'ny-style';
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = [
      '@font-face {',
      '  font-family: "NY Xiaobiaosong";',
      '  src: url("assets/fonts/ny-xiaobiaosong.woff2") format("woff2");',
      '  font-weight: 400;',
      '  font-style: normal;',
      '  font-display: swap;',
      '}',
      '.nyOverlay {',
      '  position: fixed; inset: 0; z-index: 99990;',
      '  display: flex; align-items: center; justify-content: center;',
      '  background: radial-gradient(circle at 50% 42%, rgba(18, 22, 32, .56), rgba(6, 8, 13, .84));',
      '  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);',
      '  opacity: 0; transition: opacity .65s cubic-bezier(.22, 1, .36, 1);',
      '  pointer-events: auto; user-select: none; overflow: hidden;',
      '}',
      '.nyOverlay.is-open { opacity: 1; }',
      '.nyOverlay.is-fw { background: radial-gradient(circle at 50% 48%, rgba(12, 14, 24, .34), rgba(3, 5, 10, .72)); backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }',
      '.nyCanvasWrap { position: absolute; inset: 0; pointer-events: none; }',
      '.nyCanvasWrap canvas { width: 100%; height: 100%; display: block; }',
      '.nyCenter { position: relative; z-index: 2; text-align: center; padding: 24px; pointer-events: none; }',
      '.nyLabel {',
      '  font-size: clamp(20px, 3.2vw, 32px); font-weight: 500; letter-spacing: .24em; text-indent: .24em;',
      '  color: rgba(255, 248, 234, .84); margin-bottom: 18px;',
      '  text-shadow: 0 2px 16px rgba(0, 0, 0, .55);',
      '}',
      '.nyLabelYear {',
      '  font-family: "Barlow", sans-serif;',
      '  display: inline-block; font-weight: 800; font-size: 1.28em; letter-spacing: .06em; text-indent: 0;',
      '  margin: 0 .1em;',
      '  background: linear-gradient(180deg, #fff6d6 0%, #ffc86b 55%, #ff9338 100%);',
      '  -webkit-background-clip: text; background-clip: text; color: transparent;',
      '  filter: drop-shadow(0 0 18px rgba(255, 168, 76, .6));',
      '}',
      '.nyNum {',
      '  font-size: clamp(88px, 22vw, 210px); font-weight: 700; line-height: 1;',
      '  font-variant-numeric: tabular-nums;',
      '  color: #fff6e5;',
      '  text-shadow: 0 0 36px rgba(255, 184, 92, .62), 0 0 80px rgba(255, 138, 61, .28), 0 8px 28px rgba(0, 0, 0, .5);',
      '}',
      '.nyNum.is-tick { animation: nyPop .72s cubic-bezier(.18, .92, .32, 1.18); }',
      '@keyframes nyPop {',
      '  0% { opacity: 0; transform: scale(.68); filter: blur(6px); }',
      '  35% { opacity: 1; transform: scale(1.06); filter: blur(0); }',
      '  100% { opacity: 1; transform: scale(1); filter: blur(0); }',
      '}',
      '.nyGreeting { animation: nyGreetIn 1.1s cubic-bezier(.16, 1, .3, 1) both; }',
      '@keyframes nyGreetIn {',
      '  0% { opacity: 0; transform: translateY(18px) scale(.92); filter: blur(6px); }',
      '  100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }',
      '}',
      '.nyHeroRow {',
      '  display: flex; align-items: center; justify-content: center;',
      '  gap: clamp(32px, 5.4vw, 78px); flex-wrap: nowrap;',
      '}',
      '.nyMid {',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center;',
      '  text-align: center;',
      '}',
      '.nySideWord {',
      '  font-family: "NY Xiaobiaosong", "FZXBSJW--GB1-0", "STSong", serif;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center;',
      '  gap: clamp(16px, 2.6vw, 34px);',
      '  font-size: clamp(30px, 4.4vw, 56px); font-weight: 400; line-height: 1;',
      '  white-space: nowrap;',
      '  background: linear-gradient(180deg, #ff9a8b 0%, #f43b3b 48%, #c91818 100%);',
      '  -webkit-background-clip: text; background-clip: text; color: transparent;',
      '  filter: drop-shadow(0 4px 24px rgba(235, 42, 42, .52));',
      '}',
      '.nySideWord span { display: block; line-height: 1; }',
      '.nyYear {',
      '  font-family: "Barlow", sans-serif;',
      '  font-size: clamp(104px, 18vw, 212px); font-weight: 900; line-height: .88; letter-spacing: .09em; text-indent: .09em;',
      '  background: linear-gradient(180deg, #fff9ee 0%, #ffd28a 58%, #ff9d4a 100%);',
      '  -webkit-background-clip: text; background-clip: text; color: transparent;',
      '  filter: drop-shadow(0 8px 34px rgba(255, 152, 64, .48));',
      '}',
      '.nySub {',
      '  font-family: "Egg Xiaobiaosong", "FZXBSJW--GB1-0", "STSong", "SimSun", serif;',
      '  font-size: clamp(22px, 3.2vw, 36px); letter-spacing: .26em; text-indent: .26em;',
      '  color: rgba(255, 244, 224, .9); margin-top: clamp(28px, 4.2vw, 48px);',
      '  text-shadow: 0 2px 18px rgba(0, 0, 0, .62);',
      '}',
      '.nySub em { font-style: normal; color: #ffab5c; }',
      '.nyClose {',
      '  position: fixed; top: 20px; right: 20px; z-index: 3;',
      '  width: 36px; height: 36px; border-radius: 50%;',
      '  border: 1px solid rgba(255, 255, 255, .24);',
      '  background: rgba(18, 22, 30, .48); color: rgba(255, 255, 255, .82);',
      '  font-size: 18px; line-height: 1; cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  transition: background-color .18s ease, color .18s ease, transform .18s ease;',
      '}',
      '.nyClose:hover { background: rgba(255, 255, 255, .18); color: #fff; transform: scale(1.06); }',
      '@media (prefers-reduced-motion: reduce) {',
      '  .nyNum.is-tick, .nyGreeting { animation: none; }',
      '}'
    ].join('\n');
    document.head.appendChild(s);
  }

  var overlay = null;
  var fwInstance = null;
  var mode = 'idle'; // 'idle' | 'countdown' | 'fireworks'
  var autoCloseTimer = 0;
  var previewTimer = 0;
  var removeTimer = 0;
  var lastTickSec = -1;
  var reducedMotion = false;
  try {
    reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {}

  function storageKey(year) { return 'study_newyear_seen_' + year; }
  function markSeen(year) {
    try { localStorage.setItem(storageKey(year), '1'); } catch (e) {}
  }
  function hasSeen(year) {
    try { return localStorage.getItem(storageKey(year)) === '1'; } catch (e) { return false; }
  }

  function clearTimers() {
    if (autoCloseTimer) { clearTimeout(autoCloseTimer); autoCloseTimer = 0; }
    if (previewTimer) { clearInterval(previewTimer); previewTimer = 0; }
    if (removeTimer) { clearTimeout(removeTimer); removeTimer = 0; }
  }

  function destroyFireworks() {
    if (fwInstance) {
      try { fwInstance.stop(true); } catch (e) {}
      fwInstance = null;
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && mode !== 'idle') {
      e.preventDefault();
      e.stopPropagation();
      stop();
    }
  }

  function ensureOverlay() {
    ensureStyle();
    if (removeTimer) { clearTimeout(removeTimer); removeTimer = 0; }
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'nyOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '跨年倒计时与烟花');
    overlay.innerHTML =
      '<div class="nyCanvasWrap"></div>' +
      '<div class="nyCenter"></div>' +
      '<button type="button" class="nyClose" aria-label="关闭跨年特效">×</button>';
    overlay.querySelector('.nyClose').addEventListener('click', stop);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKeyDown, true);
    requestAnimationFrame(function () {
      if (overlay) overlay.classList.add('is-open');
    });
    return overlay;
  }

  function renderCountdown(secLeft, targetYear) {
    var el = ensureOverlay();
    el.classList.remove('is-fw');
    destroyFireworks();
    mode = 'countdown';
    var center = el.querySelector('.nyCenter');
    var numEl = center.querySelector('.nyNum');
    if (!numEl) {
      center.innerHTML =
        '<div class="nyLabel">距离 <span class="nyLabelYear">' + targetYear + '</span> 年还有</div>' +
        '<div class="nyNum"></div>';
      numEl = center.querySelector('.nyNum');
    } else {
      var lbl = center.querySelector('.nyLabel');
      if (lbl) lbl.innerHTML = '距离 <span class="nyLabelYear">' + targetYear + '</span> 年还有';
    }
    var display = String(Math.max(1, secLeft));
    if (numEl.textContent !== display) {
      numEl.textContent = display;
      numEl.classList.remove('is-tick');
      void numEl.offsetWidth;
      numEl.classList.add('is-tick');
    }
  }

  function startFireworks(targetYear, durationMs) {
    clearTimers();
    var el = ensureOverlay();
    el.classList.add('is-fw');
    mode = 'fireworks';
    var center = el.querySelector('.nyCenter');
    center.innerHTML =
      '<div class="nyGreeting">' +
      '<div class="nyHeroRow">' +
      '<span class="nySideWord"><span>新</span><span>年</span></span>' +
      '<div class="nyMid">' +
      '<div class="nyYear">' + targetYear + '</div>' +
      '<div class="nySub">前途<em>漫漫</em>，<em>星河</em>与你。</div>' +
      '</div>' +
      '<span class="nySideWord"><span>快</span><span>樂</span></span>' +
      '</div>' +
      '</div>';

    destroyFireworks();
    var wrap = el.querySelector('.nyCanvasWrap');
    if (wrap && typeof FireworksCtor === 'function' && !reducedMotion) {
      wrap.innerHTML = '';
      fwInstance = new FireworksCtor(wrap, {
        autoresize: true,
        opacity: 0.55,
        acceleration: 1.03,
        friction: 0.97,
        gravity: 1.4,
        particles: 72,
        traceLength: 3,
        traceSpeed: 9,
        explosion: 6,
        intensity: 34,
        flickering: 45,
        lineStyle: 'round',
        hue: { min: 15, max: 52 },
        delay: { min: 24, max: 52 },
        rocketsPoint: { min: 18, max: 82 },
        lineWidth: {
          explosion: { min: 1.2, max: 3.2 },
          trace: { min: 1, max: 2 }
        },
        brightness: { min: 55, max: 88 },
        decay: { min: 0.012, max: 0.026 },
        mouse: { click: true, move: false, max: 2 }
      });
      fwInstance.start();
    }

    autoCloseTimer = setTimeout(stop, durationMs || 45000);
  }

  function stop() {
    clearTimers();
    destroyFireworks();
    mode = 'idle';
    lastTickSec = -1;
    document.removeEventListener('keydown', onKeyDown, true);
    if (overlay) {
      var target = overlay;
      overlay = null;
      target.classList.remove('is-open');
      removeTimer = setTimeout(function () {
        if (target.parentNode) target.parentNode.removeChild(target);
        removeTimer = 0;
      }, 650);
    }
  }

  function previewCountdown(seconds, targetYear) {
    stop();
    var count = Math.max(1, parseInt(seconds, 10) || 10);
    var yr = parseInt(targetYear, 10) || (new Date().getFullYear() + 1);
    renderCountdown(count, yr);
    previewTimer = setInterval(function () {
      count -= 1;
      if (count <= 0) {
        clearInterval(previewTimer);
        previewTimer = 0;
        startFireworks(yr, 45000);
      } else {
        renderCountdown(count, yr);
      }
    }, 1000);
  }

  function previewFireworks(targetYear) {
    stop();
    var yr = parseInt(targetYear, 10) || (new Date().getFullYear() + 1);
    startFireworks(yr, 45000);
  }

  /* ── 本地时钟轮询：12/31 23:59:50 自动倒计时，01/01 00:00:00 自动放烟花 ── */
  function tickClock() {
    var now = new Date();
    var m = now.getMonth();
    var d = now.getDate();
    var h = now.getHours();
    var min = now.getMinutes();
    var sec = now.getSeconds();

    if (m === 11 && d === 31 && h === 23 && min === 59 && sec >= 50) {
      var left = 60 - sec;
      if (left !== lastTickSec) {
        lastTickSec = left;
        renderCountdown(left, now.getFullYear() + 1);
      }
      return;
    }

    if (m === 0 && d === 1 && h === 0 && min === 0 && sec < 30) {
      var yr = now.getFullYear();
      if (!hasSeen(yr) && mode !== 'fireworks') {
        markSeen(yr);
        startFireworks(yr, 45000);
      }
    }
  }

  setInterval(tickClock, 200);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tickClock);
  } else {
    tickClock();
  }

  window.StudyNewYear = {
    previewCountdown: previewCountdown,
    previewFireworks: previewFireworks,
    stop: stop
  };
})();
