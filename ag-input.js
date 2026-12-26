/* 夏夏的AI灵感 · 16种浮光UI · 文字输入 · MIT */
(function(){
"use strict";
if (typeof window === "undefined" || typeof customElements === "undefined" || typeof HTMLElement === "undefined" || typeof matchMedia === "undefined") return;
if (customElements.get("ag-input")) return;
// 浮光 UI · 公用的色板、几何及界面图标
const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
const wrap=(n,k)=>((n%k)+k)%k;
const mix=(a,b,v)=>a+(b-a)*v;
const times=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const two=v=>String(v).padStart(2,'0');
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colorMap={
  rose: {name:'玫瑰', rgb:[1,.305,.684], colors:['#2b033a','#a80f67','#f845a0','#ff9fc7','#fff2df'],accent:'#ff76b9'},
  iris: {name:'鸢尾', rgb:[.58,.376,1], colors:['#15103a','#5110b3','#9b59ff','#c3baff','#ecfcff'],accent:'#ae8aff'},
  ice:  {name:'冰川', rgb:[.174,.786,.94], colors:['#051f45','#0d67b3','#18d3e8','#a6f7ff','#edffff'],accent:'#66ddf5'},
  gold: {name:'琥珀', rgb:[1,.526,.17], colors:['#401226','#b33918','#fe843c','#ffd5a0','#fff7d6'],accent:'#ffa964'}
};
const palettes=Object.keys(colorMap);
const noMotion=matchMedia('(prefers-reduced-motion: reduce)');
const pathMap={
  add:'<path d="M4.5 12h15M12 4.5v15"/>',
  minus:'<path d="M5 12h14"/>',
  pencil:'<path d="M15.6 4.9l3.5 3.5M4 20l4.4-1.2L20 7.2c1.6-1.65.3-3.15-.2-3.65-.6-.62-2.08-1.76-3.72-.12L5 14.8ZM13.5 20H21"/>',
  check:'<path d="m5.2 12 4.3 4.3L19 6.8" stroke-width="2.4"/>',
  reset:'<path d="M4 4v5h5M4.3 8a8.75 8.75 0 1 1-.9 6.3"/>',
  clock:'<circle cx="12" cy="12" r="9.15"/><path d="M12 6v6l4.1 2.5"/>',
  location:'<path d="M20.2 10c0 5.06-6.4 10.26-7.88 11.38a.56.56 0 0 1-.64 0C10.2 20.26 3.8 15.06 3.8 10A8.2 8.2 0 0 1 20.2 10Z"/><circle cx="12" cy="10" r="2.9"/>',
  globe:'<circle cx="12" cy="12" r="9.65"/><ellipse cx="12" cy="12" rx="4.14" ry="9.65"/><path d="M2.5 12h19"/>',
  bell:'<path d="M19 10a7 7 0 0 0-14 0c0 5-2.5 5.7-2.5 7.2 0 .8.8.8 1.7.8h15.6c.9 0 1.7 0 1.7-.8 0-1.5-2.5-2.2-2.5-7.2ZM10 21a3.8 3.8 0 0 0 4 0"/>',
  muteBell:'<path d="M5 9a9 9 0 0 0-.05 1c0 5-2.45 5.7-2.45 7.2 0 .8.8.8 1.7.8H16M8.5 4.1A7 7 0 0 1 19 10c0 2 .45 3.4.94 4.4M10 21a3.8 3.8 0 0 0 4 0M3 3l18 18"/>',
  timer:'<circle cx="12" cy="13.7" r="8.1"/><path d="M9 2h6m-3 0v3.3m7.3-.5-1.65 2.5M12 14l3.1-4.1"/>',
  list:'<path d="M10 6h11M10 12h11M10 18h11M2 5.8l1.6 1.6 3-3M2 12h4m-4 6h4"/>',
  undo:'<path d="M4 10h10a6 6 0 1 1 0 12h-4M9 5l-5 5 5 5"/>',
  next:'<path d="m9 5 7 7-7 7"/>', prev:'<path d="m15 5-7 7 7 7"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  sun:'<circle cx="12" cy="12" r="4.35"/>'+times(8,i=>'<path transform="rotate('+i*45+' 12 12)" d="M12 1.45V4"/>'),
  sound:'<path d="M2.5 9.5a1 1 0 0 1 1-1h3L11 4.6c.65-.52 1.4-.2 1.4.65v13.5c0 .85-.75 1.17-1.4.65l-4.5-3.9h-3a1 1 0 0 1-1-1zM16 8.3a5.3 5.3 0 0 1 0 7.4M18.85 5.25a9.45 9.45 0 0 1 0 13.5"/>',
  move:'<path d="M9.1 4.9C8.1 10.7 7 12 1.8 13 7 14 8.1 15.3 9.1 21.1c1-5.8 2.1-7.1 7.3-8.1-5.2-1-6.3-2.3-7.3-8.1Zm8.8-3.4c-.52 3.2-1.15 3.84-4.2 4.38 3.05.52 3.68 1.18 4.2 4.35.55-3.17 1.15-3.83 4.2-4.35-3.05-.54-3.65-1.18-4.2-4.38Z"/>',
  fx:'<path d="M2 11v2m4-6v10m4-14v18m4-13v8m4-11v14m4-9v4"/>',
  play:'<path d="M7 4.9c0-1.19 1.2-1.8 2.12-1.2l11 7.1a1.4 1.4 0 0 1 0 2.4l-11 7.1C8.2 20.9 7 20.3 7 19.1Z" stroke="none" fill="currentColor"/>',
  pause:'<path d="M8.1 5.5v13m7.8-13v13" stroke-width="4.1"/>',
  back:'<path d="M5.1 5v14m13.75-1.1a1.15 1.15 0 0 1-1.8.98L7.3 12.95a1.1 1.1 0 0 1 0-1.9l9.75-5.93a1.15 1.15 0 0 1 1.8.98z" stroke-width="2" fill="currentColor"/>',
  forward:'<path d="M18.9 5v14M5.15 6.1a1.15 1.15 0 0 1 1.8-.98l9.75 5.93a1.1 1.1 0 0 1 0 1.9l-9.75 5.93a1.15 1.15 0 0 1-1.8-.98z" stroke-width="2" fill="currentColor"/>',
  repeat:'<path d="m15 2.5 3.7 3.4L15 9.3M3 12a6 6 0 0 1 6-6h9.2M9 21.5l-3.7-3.4L9 14.7M21 12a6 6 0 0 1-6 6H5.8"/>',
  shuffle:'<path d="M3 6h1.5c3 0 4.55 2.23 5.95 4.16m3.2 4.14C15.1 16.23 16.1 18 19 18h2m-3-3 3 3-3 3M3 18h1.5C10.8 18 12 6 18.5 6H21m-3-3 3 3-3 3"/>',
  flower:times(5,i=>'<path transform="rotate('+i*72+' 12 12)" d="M12 12C9.2 10.9 6.9 5.7 9.6 2.91a3.42 3.42 0 0 1 4.8 0c2.5 2.45.82 6.32-2.4 9.09Z"/>'),
  orbit:'<path d="M5.4 13.7a7.3 7.3 0 1 1 2.65 4m-3.4-4.93C2.45 14.63.98 16.19 1.5 17.5c.84 2.1 6.04 1.24 12.04-1.98C19.6 12.3 23.45 8.6 22.5 6.64c-.45-.95-2-.96-4.1-.59"/><circle cx="16.4" cy="3.05" r=".61" fill="currentColor"/>',
  water:times(3,i=>'<path transform="translate(0 '+i*5.4+')" d="M2 8c3.45 0 3.67-3.1 6.87-3.1S12.55 8 15.6 8c2.39 0 3.93-1.02 6.4-3"/>'),
  butterfly:'<path d="M12 10.5C8.7 4.45 1.8 1.55 1.95 5.2 2.1 9.1 2.55 12.38 6.36 13c-4.04 1.24-1.48 7.98 1.78 7.02 1.74-.58 3.08-2.56 3.86-5.65.78 3.09 2.12 5.07 3.86 5.65 3.26.96 5.82-5.78 1.78-7.02 3.81-.62 4.26-3.9 4.41-7.8C22.2 1.55 15.3 4.45 12 10.5Zm0 0v3.87M10 4l2 3 2-3"/>',
  heart:'<path d="M12 20.3C9.46 18.5 2.25 13.8 2.25 8.64A5.38 5.38 0 0 1 12 5.43a5.38 5.38 0 0 1 9.75 3.21C21.75 13.8 14.54 18.5 12 20.3Z"/>',
  download:'<path d="M12 2.8v12.35M7.25 10.7l4.75 4.75 4.75-4.75M3.5 15.6v2.7a2.2 2.2 0 0 0 2.2 2.2h12.6a2.2 2.2 0 0 0 2.2-2.2v-2.7"/>',
  tick:'<path d="m4 12 5 5L20 6"/>',
  grid:times(4,i=>'<rect x="'+(3+10.6*(i%2))+'" y="'+(3+10.6*Math.floor(i/2))+'" width="7.4" height="7.4" rx="2.05"/>'),
  solo:'<rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5.3"/><circle cx="12" cy="12" r="3.4"/>',
  full:'<path d="M8.5 3H5a2 2 0 0 0-2 2v3.5M15.5 3H19a2 2 0 0 1 2 2v3.5M3 15.5V19a2 2 0 0 0 2 2h3.5m7 0H19a2 2 0 0 0 2-2v-3.5"/>',
  exit:'<path d="M3 8.5h3.5a2 2 0 0 0 2-2V3m7 0v3.5a2 2 0 0 0 2 2H21m0 7h-3.5a2 2 0 0 0-2 2V21m-7 0v-3.5a2 2 0 0 0-2-2H3"/>',
  code:'<path d="m7.5 7-5 5 5 5m9-10 5 5-5 5M14 4l-4 16"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15.75 5V4.8A1.8 1.8 0 0 0 14 3H5a2 2 0 0 0-2 2v9a1.8 1.8 0 0 0 1.8 1.8H5"/>',
  focus:'<path d="M10 3H5a2 2 0 0 0-2 2v5m18 4v5a2 2 0 0 1-2 2h-5M14 3h5a2 2 0 0 1 2 2v5M3 14v5a2 2 0 0 0 2 2h5"/><circle cx="12" cy="12" r="1.9"/>'
};
function icon(n,scale=24,w=1.65){
  return '<svg aria-hidden="true" width="'+scale+'" height="'+scale+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+w+'">'+pathMap[n]+'</svg>';
}
function saveBlob(blob,file){
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;link.download=file;link.style.display='none';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function animate(node,keyframes,ms,easing='cubic-bezier(.19,1,.26,1)'){
  return !noMotion.matches && node?.animate?.(keyframes,{duration:ms,easing});
}
function freshLight(){return {x:0,y:0,z:0,tx:0,ty:0,tz:0,rx:0,ry:0,age:2}}
function approach(x,y,k,dt) {return x+(y-x)*(1-Math.exp(-k*dt))}
function groupNext(e,current,length,axis='both') {
  const k=e.key;
  if(k==='Home')return 0;
  if(k==='End')return length-1;
  if((k==='ArrowRight'&&axis!=='y')||(k==='ArrowDown'&&axis!=='x'))return wrap(current+1,length);
  if((k==='ArrowLeft'&&axis!=='y')||(k==='ArrowUp'&&axis!=='x'))return wrap(current-1,length);
  return -1;
}

// 丝光图形由参数曲面和纤维投影得出，没有位图素材。
const PI=Math.PI, TAU=2*PI, {sin,cos,pow,sqrt,abs}=Math;
function seeded(seed){
  let n=seed>>>0;
  return ()=>{ n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296 };
}
function silk(ctx, size, palette, shape, frame, detail=1, seed=42){
  const W=ctx.canvas.width,H=ctx.canvas.height;
  ctx.save();
  ctx.translate(W*.5,H*.5);
  ctx.scale(size,size);
  const rand=seeded(seed), t=frame;
  const [shadow,deep,mid,light,shine]=palette;
  function grad(x1,y1,x2,y2,stops) {
    const g=ctx.createLinearGradient(x1,y1,x2,y2);
    for (let i=0;i<stops.length;i++)g.addColorStop(i/(stops.length-1),stops[i]);
    return g;
  }
  function fog(x,y,r,col,alpha) {
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,col);g.addColorStop(.38,col+'67');g.addColorStop(1,col+'00');
    ctx.fillStyle=g;ctx.globalAlpha=alpha;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function point(x,y,r=1,c=shine,a=1) {
    ctx.fillStyle=c;ctx.globalAlpha=a;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
  }
  function trace(P,N,w,col,alpha,from=0,to=1) {
    ctx.beginPath();
    for(let i=0;i<=N;++i)ctx.lineTo(...P(from+(to-from)*i/N));
    ctx.strokeStyle=col;ctx.lineWidth=w;ctx.globalAlpha=alpha;ctx.stroke();
  }
  ctx.globalCompositeOperation='lighter';ctx.lineJoin='round';ctx.lineCap='round';
  // 外围稀薄的发光微尘
  function dust(n,rx,ry){
    for(let i=0;i<n;i++){
      const a=TAU*rand(),r=.45+rand()*.7;
      const x=cos(a)*rx*r+.025*sin(i+t),y=sin(a)*ry*r+.021*cos(i*3+t);
      const strength=pow(rand(),3);
      const k=.45+.55*sqSin(i+t);
      if(i%12===0) fog(x,y,.028+rand()*.014,mid,.35*k);
      point(x,y,.001+strength*.005,rand()<.4?mid:light,(.18+strength*.75)*k);
    }
  }
  function sqSin(a){const v=sin(a);return v*v}
  function flower(){
    const layers=[
      [6,1.00,.22,.33],
      [5,.714,.76,.55],
      [4,.438,.35,.61]
    ];
    fog(0,0,.98,deep,.27);fog(-.20,-.23,.68,mid,.105);
    ctx.rotate(-.12+.045*sin(t*.74));
    ctx.scale(1,.898);
    const detailN=Math.floor(75*detail);
    for(let layer=0;layer<layers.length;layer++){
      const [count,rad,offset,twist]=layers[layer];
      for(let j=0;j<count;j++){
        const ang=TAU*j/count + offset +.05*sin(19*j+layer)+.048*sin(t*.38+layer+.51*j);
        const sx=cos(ang),sy=sin(ang);
        const lean=ang*2.4+layer*.8+t*.74;
        const radius=rad*(.943+.075*sin(j*2+layer+1.2)+.038*sin(t+.37*j));
        const wide=(3.95+.38*cos(j*2)) / count;
        function petal(s,v) {
          const F=ang+v*wide*(.44+.775*s)+twist*(s-1)*1.87+.146*sin(4*s+v*2+lean)*s+.086*sin(6*v+lean+.32)*s*s;
          const fall=.255+.745*sqrt(Math.max(.000001,1-pow(abs(v),2.83)));
          const f=(.983+.056*sin(6.8*v+lean)+.042*sin(3.1*v+ang))*fall;
          const z=sin(PI*.93*s)*(.24+.14*sin(v*4+lean))-.21*v*v*s +.116*cos(lean+3*v)*s*s;
          const r=radius*(s*f+.072*sin(v*5+lean)*s*s*fall);
          const shift=1+.13*z;
          return [r*cos(F)*shift+.09*z*rad*fall,r*sin(F)*shift-.48*z*rad*fall];
        }
        const hue=(cos(ang+1.8)+1)*.5;
        const bright=light;
        const front=grad(-sx*.065,-sy*.065,sx*radius,sy*radius,[shadow,deep,mid,bright,shine]);
        const dye=grad(-sy*radius*.67,sx*radius*.67,sy*radius*.72,-sx*radius*.72,[mid,shadow,deep,light,mid]);
        ctx.globalCompositeOperation='source-over';
        ctx.beginPath();
        for(let k=0;k<=45;k++)ctx.lineTo(...petal(k/45,-1));
        for(let k=1;k<=64;k++)ctx.lineTo(...petal(1,k/32-1));
        for(let k=45;k>=0;k--)ctx.lineTo(...petal(k/45,1));
        ctx.closePath();ctx.fillStyle=dye;ctx.globalAlpha=.195;ctx.fill();
        ctx.globalCompositeOperation='lighter';
        for(let i=0;i<=detailN;i++){
          const k=(i+(rand()-.5)*.7)/detailN;
          const v=.996*Math.sin((k-.5)*PI);
          const glow=.13+.87*pow(.5+.5*cos(v*6+ang*2.4+t*.54),2);
          trace(s=>petal(s,v),32,.0021/detail,front,(.023+.135*glow)*(.65+rand()*.47),.07,1);
        }
        for(let i=0;i<=detailN*1.04;i++){
          const k=(i+(rand()-.5)*.91)/(detailN*1.04);
          const s=1-.95*pow(Math.max(0,1-k),2.05);
          trace(v=>petal(s,sin(v*PI*.5)),60,.0033/detail,dye,.194*(.40+k)*(.64+rand()*.65),-1,1);
        }
        const edge=grad(-sy*radius*.66,sx*radius*.66,sy*radius*.66,-sx*radius*.66,[shadow+'36',light,shine,mid,deep+'21']);
        
        trace(v=>petal(1,sin(v*PI/2)),110,.012,edge,.088,-1,1);
        trace(v=>petal(1,sin(v*PI/2)),120,.0028,edge,.34+hue*.28,-1,1);
        for(let i=0;i<5;i++){
          const v=rand()*1.76-.88;
          const p=petal(.987+rand()*.04,v);
          point(p[0],p[1],rand()*.0052+.0016,shine,.64);
        }
      }
    }
    fog(0,0,.27,mid,.24);
    fog(0,0,.115,light,.27);
    for(let i=0;i<75;i++){
      const a=rand()*TAU, r=rand()*.148;
      const x=cos(a)*r,y=sin(a)*r;
      point(x,y,.0015+rand()*.0055,light,.4+rand()*.56);
    }
  }
  function halo(x,y,r,c,a){
    fog(x,y,r*1.25,c,a*.35);fog(x,y,r*.4,c,a*.67);point(x,y,r*.065,shine,a);
  }
  function orbit(){
    // 行星、环和卫星均绕倾斜的同一轴公转。先绘远面，后绘近面。
    ctx.save();ctx.rotate(-.39+.051*sin(t*.75));
    const R=.662, yaw=t*.213, pitch=.28+.078*sin(.58*t);
    const M=.76+.18*cos(t*.41), glowX=.59*cos(yaw-1.1),glowY=.59*sin(yaw-1.1);
    const count=Math.floor(detail*148);
    function plane(a,r){return [cos(a)*r,sin(a)*pitch*r-.012*r*cos(a+yaw)]}
    const gradRing=grad(-1.18,0,1.21,0,[light,mid,shine,deep,light]);
    function rings(front){
      const offset=front?0:PI;
      for(let j=0;j<count;j++){
        const k=j/count,r=.791+k*.392;
        const v= .066+.92*pow(.5+.5*sin(11.2*k+.55),4)+.32*pow(.5+.5*cos(44*k),2);
        trace(a=>plane(a,r),85,.0025/detail,gradRing, (.032+.19*v)*(.62+.48*rand()),offset,offset+PI);
      }
      for(const r of [.785,.854,1.02,1.205]){
        trace(a=>plane(a,r),126,.003,gradRing,.63,offset,offset+PI);
      }
      for(let i=0;i<210;i++){
        const a=offset+PI*((rand()+t*.059)%1), radius=.79+rand()*.4;
        const p=plane(a,radius+.002*sin(i+t));
        point(...p,.001+.0038*rand(),i%3?light:shine,.3+rand()*.66);
      }
    }
    fog(0,0,1.09,deep,.34);
    fog(glowX,glowY,.48,mid,.25);
    rings(false);
    ctx.save();
    ctx.beginPath();ctx.arc(0,0,R,0,TAU);ctx.clip();ctx.globalCompositeOperation='source-over';
    const g=ctx.createRadialGradient(-.26,.16,.04,0,0,R);
    g.addColorStop(0,'#05020c');g.addColorStop(.52,shadow);g.addColorStop(.86,deep);g.addColorStop(1,mid);
    ctx.globalAlpha=1;ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
    ctx.globalCompositeOperation='lighter';
    fog(glowX,glowY,.56,light,.77);
    const aurora=grad(-R,-.3,R,.4,[mid,deep,light,shine,deep]);
    const N=Math.round(228*detail);
    for(let i=0;i<=N;i++){
      const p=i/N,lat=(p-.5)*PI;
      const r=R*cos(lat);
      const alpha=.115+.23*pow(.5+.5*cos(21*p+1.1*sin(4*p+t*.45)),2);
      trace(v=>{
        const q=PI*v;
        const x=r*cos(q),z=r*sin(q);
        const v1=.20*sin(6.4*x+lat*4+t*.58)+.086*cos(lat*7.3+7*x+t*.8);
        return [x,R*sin(lat)*.97+z*(.24+v1)];
      },48,.0019/detail,aurora,alpha*(.39+rand()*.52),0,1);
    }
    ctx.rotate(yaw-1.1);
    for(let i=0;i<34;i++){
      const k=i/33;
      trace(a=>[cos(a)*(R-.055*k*k),sin(a)*(R-.055*k*k)],124,.0026,light,(1-k)*.96,-1.8+k*.65,1.76-k*1.1);
    }
    ctx.restore();
    trace(a=>[R*cos(a),R*sin(a)],144,.0055,shine,.74,0,TAU);
    rings(true);
    const glimmer=plane((.45+t*.35)%PI,.875);
    halo(...glimmer,.118,light,.95);
    halo(glowX*1.135,glowY*1.135,.24,mid,M);
    const moon=plane(t*.47-1.1,1.31);
    if(moon[0]*moon[0]+moon[1]*moon[1]>.47||moon[1]>0){
      const [x,y]=moon;
      fog(x,y,.142,mid,.52);
      ctx.globalCompositeOperation='source-over';
      const lunar=ctx.createRadialGradient(x-.013,y+.013,0,x,y,.049);
      lunar.addColorStop(0,shadow);lunar.addColorStop(.61,deep);lunar.addColorStop(1,light);
      point(x,y,.049,lunar,1);
    }
    ctx.restore();
  }
  function water(){
    ctx.save();
    ctx.rotate(-.136+.042*sin(t*.58));
    fog(0,0,1.1,deep,.28);
    const amp=t*.59;
    for(let band=0;band<4;band++){
      const flip=band%2?1:-1;
      const col=grad(-1.28,0,1.28,0,[deep+'00',mid+'a0',band%2?light:deep,band%2?mid:shine,light,mid+'bd',deep+'00']);
      const phase=band*1.21+amp;
      const wave=(a,v)=>{
        const x=(a-.5)*2.6;
        const h=pow(Math.max(0,sin(PI*a)),.76);
        const y=.38*sin(4.35*x+phase+1.7*v)+.27*cos(2.46*x+band+amp*.51)
          +.15*sin(7.11*x+v*3.82-amp+band*.21)+v*.21;
        const curl=.25*cos(phase-x*2.7+3.85*v);
        return [x+curl*h, (.19*flip+.84*y)*h];
      };
      const count=Math.round(162*detail);
      for(let i=0;i<count;i++){
        const k=i/count;
        const v=cos(PI*k)*.52;
        const fade=.63+.34*cos(v*3+band);
        trace(a=>wave(a,v),110,.003/detail,col, (.114+.12*pow(k,2))*fade*(.6+.5*rand()));
      }
      trace(a=>wave(a,.52),156,.009,col,.103);
      trace(a=>wave(a,-.52),156,.0035,col,.49);
      for(let i=0;i<180;i++){
        const u=(rand()+.058*t)%1;
        const [x,y]=wave(u,rand()-.5);
        const jitter=(rand()-.5)*.08;
        const rad=.001+rand()*.003;
        point(x,y+jitter,rad,shine,(.25+rand()*.7)*sin(PI*u));
        if(i%43===1)fog(x,y,.056,mid,.19);
      }
    }
    ctx.restore();
  }
  function butterfly(){
    // 镜像双翼由独立的翼膜、侧脉、鳞粉带和触须组成。
    fog(0,0,1.12,deep,.21);
    ctx.save();ctx.rotate(-.112+.044*cos(.9*t));
    const beat=cos(t*1.68), N=Math.floor(130*detail);
    for(let side of [-1,1]){
      ctx.save();ctx.scale(side*(.969+.048*beat+.038*side*sin(t)),1);
      const vein=grad(.05,.02,1,-.62,[shadow,deep,mid,light,shine]);
      const rim=grad(.15,.79,.77,-.8,[light,mid,deep,light,shine]);
      for(let wing=0;wing<2;wing++){
        const big=wing===1;
        function contour(v){
          const f=sin(PI*v),flute=.035*cos(12*PI*v+.2)*f;
          if(big){
            return [(.105+1.1*pow(f,.64)+.26*v+flute)*(.93+.034*beat),
              -.148-.594*sin(PI*v+.46)+.277*v+.036*cos(11*PI*v)*f];
          }
          return [.16+.644*pow(f,.63)+.085*(1.-v)+flute*.96,
             .125+.514*sin(PI*v-.87)+.193*v+.126*pow(f,2)*cos(v*4.3)+flute];
        }
        function wingAt(v,r){
          const p=contour(v);
          const u=sin(PI*r),fold=.04*sin(v*6.44+r*2.64+t*.43)*u;
          return [.013+r*p[0]-.096*u+fold, .012+r*p[1]+(big?-.105:.104)*u+fold+.032*r*beat];
        }
        const color=big?vein:rim;
        ctx.globalCompositeOperation='source-over';
        ctx.beginPath();ctx.moveTo(0,0);
        for(let i=0;i<=128;i++)ctx.lineTo(...wingAt(i/128,1));
        ctx.closePath();ctx.fillStyle=color;ctx.globalAlpha=.16;ctx.fill();
        ctx.globalCompositeOperation='lighter';
        for(let i=0;i<N;i++){
          const r=.076+.924*sin(i/N*PI*.5);
          const a=pow(.5+.5*sin(r*22),2);
          trace(v=>wingAt(v,r),100,.0036/detail,rim,.08+.097*a);
        }
        for(let i=0;i<N;i++){
          const v=(i+.6*rand())/N;
          const rays=.1+.146*pow(.5+.5*cos(v*38+1.16),3);
          trace(r=>wingAt(v,r),28,.0036/detail,color,rays*(.48+.45*rand()));
        }
        for(let i=0;i<7;i++){
          const v=.061+i*.147;
          trace(r=>wingAt(v,r),38,.0032,rim,.35);
          const spot=wingAt(v,.871);
          fog(...spot,.041,mid,.48);point(...spot,.0098+rand()*.0065,light,.94);
        }
        trace(v=>wingAt(v,1),160,.0047,rim,.94);
        trace(v=>wingAt(v,.953),160,.0023,rim,.49);
        for(let i=0;i<132;i++){
          const p=wingAt(rand(),.76+rand()*.255);
          point(p[0],p[1],.001+.0042*rand(),shine,.15+rand()*.6);
        }
      }
      ctx.restore();
      trace(s=>[side*s*(.04+s*.204),-.125-.31*s-.034*sin(4*s)],32,.005,light,.94);
      halo(.245*side,-.41,.065,light,.9);
    }
    ctx.globalCompositeOperation='source-over';
    ctx.beginPath();ctx.ellipse(0,.048,.031,.231,0,0,TAU);
    ctx.fillStyle=grad(-.036,0,.036,0,[light,shadow,mid,shine]);ctx.globalAlpha=.99;ctx.fill();
    ctx.globalCompositeOperation='lighter';halo(0,-.14,.11,light,1);fog(0,0,.18,mid,.53);
    ctx.restore();
  }
  dust(245,1.17,.91);
  [flower,orbit,water,butterfly][shape]();
  ctx.restore();
}

// 全组玻璃共用一个绘制面。独立使用控件时也可自动创建。
const FS = "precision highp float;\nvarying vec2 local;\nuniform vec2 size;\nuniform vec3 tint;\nuniform float phase, radius, amount, power, aa, pad, direction;\nuniform vec3 touch;\nuniform vec3 ripple;\n\nfloat gauss(vec2 p, vec2 r) {\n    vec2 q = p / r;\n    return exp(-dot(q,q));\n}\nfloat sdf(vec2 p, vec2 halfSize, float r) {\n    vec2 q = abs(p) - halfSize + r;\n    return length(max(q,0.)) + min(max(q.x,q.y),0.) - r;\n}\nfloat sq(float x) { return x*x; }\nfloat grain(vec2 v) {\n    vec3 p = fract(vec3(v.xyx) * .1031);\n    p += dot(p,p.yzx + 33.33);\n    return fract((p.x + p.y) * p.z);\n}\nvoid main(){\n    vec2 p = local - size*.5;\n    vec2 uv = local/size;\n    vec2 halfSize = size*.5;\n    float d = sdf(p,halfSize,radius);\n    float inner = max(0.,-d);\n    float depth = clamp(min(size.x,size.y)*.135,8.,46.);\n    float lit = power * amount;\n    float t = phase;\n    float sway = cos(t);\n    float up = .5 + .5*sin(t);\n    float drift = .5 + .5*sway;\n    vec2 q = vec2(mix(1.-uv.x,uv.x,direction), uv.y);\n    vec2 m = (local-touch.xy);\n    float hotspot = touch.z*exp(-dot(m,m)/sq(3.5*depth+12.));\n    float sparkle = touch.z*exp(-dot(m,m)/sq(1.45*depth+1.));\n    float age = ripple.z;\n    float wave = smoothstep(.0,.085,age) * (1.-smoothstep(.12,.78,age));\n    float ring = length(local-ripple.xy) - depth*6.8*(1.-sq(1.-min(age*1.3,1.)));\n    wave *= exp(-sq(ring/(depth*.47+3.)));\n    float bleed = 0.;\n    // 玻璃外的反射光与底边的折射光有相位差\n    float contact = clamp(min(size.x,size.y)/150.,.32,1.);\n    float bx = .465+.236*cos(t-.47);\n    float by = size.y*(1.-q.y);\n    float tx = .57 + .187*cos(t+.28);\n    float ty = q.y*size.y;\n    float farSide = size.x*(1.-q.x);\n    float nearSide = size.x*q.x;\n    float top = gauss(vec2((q.x-tx)*size.x,ty),vec2(size.x*.245,depth*1.7));\n    float bottom = gauss(vec2((q.x-bx)*size.x,by),vec2(size.x*.248,depth*1.29));\n    float tail = gauss(vec2((q.x-bx)*size.x,by),vec2(size.x*.16,depth*1.02));\n    float right = gauss(vec2(farSide,(q.y-(.44+.13*sway))*size.y),vec2(depth*1.3,size.y*.25));\n    float left = gauss(vec2(nearSide,(q.y-.72)*size.y),vec2(depth*.92,size.y*.3));\n    bleed = top*(.045+.17*up) + (.124+.15*(1.-up))*bottom + tail*(.435-.39*up)\n          + right*(.028+.19*drift)+left*(.035+.062*(1.-drift));\n    bleed += (top+bottom)*.035 + hotspot*.145*exp(-abs(d)/(1.14*depth));\n    bleed += (.042+.017*up)*gauss(vec2((q.x-.52)*size.x,by),vec2(size.x*.64,depth*2.91));\n    bleed *= lit*mix(.54,1.,contact)*(1.-smoothstep(pad*.53,pad,d));\n    vec3 outside = tint*bleed * vec3(1.,.87,.975);\n    float outA = max(max(outside.r,outside.g),outside.b);\n    if(d>aa) {\n        float n = (grain(floor(gl_FragCoord.xy))-.5)*.006*min(1.,outA*90.);\n        gl_FragColor = vec4(max(vec3(0.),outside+n), outA);\n        return;\n    }\n    // 镜片的内表面。位移和微小的剪切使光带能从底边卷入圆角。\n    float x = q.x, y = q.y;\n    float edge = exp(-inner/(depth*.51));\n    float body = exp(-sq(inner/(depth*.89)));\n    float corner = (x-.5)*sway*.045;\n    float base = .010 + .044*edge + .032*body + .002*(1.-y);\n    vec3 ink = base * vec3(1.19,.856,1.08) + vec3(.004,.001,.005);\n    float dy = depth*(.074 - .315*sway + (1.13 - .50*sway)*(x-.55));\n    float dx = depth*(.50 - .38*sway);\n    vec2 z = vec2(x*size.x,y*size.y)-halfSize+vec2(dx,dy);\n    float curve = sdf(z,halfSize, min(radius*1.48, min(halfSize.x,halfSize.y)));\n    float envelope = 1.-smoothstep(-.46*depth,.91*depth,curve);\n    float focus = .684+.143*sway;\n    float nearLight = gauss(vec2(x-focus,y-(.97+.03*sway)),vec2(.331,.43));\n    float soft = gauss(vec2(x-(focus+.095),y-(.80+.065*sway)),vec2(.342,.59));\n    float lip = exp(-abs(curve+depth*.39)/(.76*depth));\n    float lower = exp(-sq((curve+depth*.33)/(depth*1.19)));\n    float aura = (.44*nearLight+.302*soft)*envelope;\n    aura += (.13*lower+.152*lip)*nearLight*envelope;\n    aura += .088*gauss(vec2(x-(.73+.095*sway),y-.14),vec2(.336,.56));\n    aura += .058*top + .052*right + .028*left;\n    aura += (.15*hotspot+.047*sparkle+.105*wave)*(.28+edge*.95);\n    ink += tint*aura*lit;\n    // 内壁阴影、倒角和只在掠射光下显现的两条高光\n    float rim = exp(-inner/max(.72,depth*.047));\n    float broad = exp(-inner/max(1.6,depth*.138));\n    float topLeft = gauss(q-vec2(.058,.102),vec2(.275,.311));\n    float topRight = gauss(q-vec2(.947,.10),vec2(.21,.16));\n    float topEdge = gauss(q-vec2(.38,.00),vec2(.365,.055));\n    float bottomEdge = gauss(q-vec2(bx,1.),vec2(.225,.048));\n    float fresnel = .021+.244*topLeft+.04*topRight+.051*topEdge+.17*bottomEdge;\n    fresnel *= .83+.17*up;\n    vec3 coating = mix(vec3(1.),tint,.51);\n    ink += coating*(rim*.78+broad*.32)*fresnel;\n    ink += tint*lit*(rim*(hotspot*.45+sparkle*.16)+broad*hotspot*.16);\n    ink += vec3(1.,.92,1.)*(hotspot*.073 + sparkle*.046) * (body+.037);\n    float glint = gauss(vec2(q.x-(.35+.282*cos(t+.52)),q.y-.004),vec2(.106,.011));\n    ink += coating * glint * (.125+.05*up)*.9;\n    ink *= 1.-.33*exp(-inner/1.12)*smoothstep(.64,.99,y);\n    // 将高亮留给玻璃的倒角，避开中间承载文字的区域。\n    float lum = dot(ink,vec3(.261,.625,.114));\n    float limit = .352+.60*(1.-smoothstep(.16*depth,1.16*depth,inner));\n    float shoulder = limit*.71;\n    if(lum>shoulder){\n        ink *= (shoulder+(limit-shoulder)*(1.-exp(-(lum-shoulder)/(limit-shoulder))))/lum;\n    }\n    float n = (grain(floor(gl_FragCoord.xy))-.5)*.009;\n    ink += vec3(n);\n    float mask = 1.-smoothstep(-.52*aa,.52*aa,d);\n    gl_FragColor = vec4(mix(max(outside,vec3(0.)),ink,mask),mix(outA,clamp(.36+max(ink.r,max(ink.g,ink.b))*.9,.36,.92),mask));\n}";
const VS = `attribute vec2 vertex;
varying vec2 local;
uniform vec2 size, position, resolution;
uniform float pad;
void main() {
    local = (size + pad*2.)*vertex - pad;
    vec2 clip = (position + local) / resolution;
    gl_Position = vec4(clip.x*2.-1., 1.-clip.y*2., 0., 1.);
}`;
class Surface {
  constructor(host, canvas) {
    this.host=host; this.canvas=canvas; this.dirty=true;
    this.restored=()=>{this.init(); this.invalidate()};
    canvas.addEventListener('webglcontextlost', e=>{e.preventDefault();this.fallback()});
    canvas.addEventListener('webglcontextrestored', this.restored);
    this.init();
  }
  init() {
    try {
      const gl=this.gl=this.canvas.getContext('webgl', {
        alpha:true,depth:false,stencil:false,antialias:false,premultipliedAlpha:true, preserveDrawingBuffer:false
      });
      if(!gl) return this.fallback();
      const program=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,FS]]) {
        const s=gl.createShader(type);
        gl.shaderSource(s,src); gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(program,s); gl.deleteShader(s);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program); this.program=program;
      const buf=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buf);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0, 1,0, 0,1, 1,1]),gl.STATIC_DRAW);
      const attr=gl.getAttribLocation(program,'vertex');
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
      this.u={};
      for (const name of 'position size resolution pad tint phase radius amount power aa direction touch ripple'.split(' ')) {
        this.u[name]=gl.getUniformLocation(program,name);
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0,0,0,0);
      this.ready=true; this.canvas.hidden=false;
      this.host.toggleAttribute('data-soft',false);
    } catch(e) {
      console.warn('已使用柔光渲染', e.message);
      this.fallback();
    }
  }
  fallback() {
    this.ready=false;
    this.canvas.hidden=true;
    this.host.toggleAttribute('data-soft',true);
    this.invalidate();
  }
  invalidate(){this.dirty=true;this.host.redraw?.()}
  resize(items) {
    this.dirty=false;
    const canvas=this.canvas, cr=this.host.getBoundingClientRect();
    const pad=108;
    const left=clamp(Math.floor(cr.left),0,pad);
    const right=clamp(Math.floor(document.documentElement.clientWidth-cr.right),0,pad);
    const w=cr.width+left+right,h=cr.height+pad*2;
    this.width=w;this.height=h;
    this.scale=Math.min(2.25,Math.max(1,window.devicePixelRatio||1),
      Math.sqrt(4700000/(w*h)),4096/Math.max(w,h));
    canvas.style.cssText='position:absolute;top:-'+pad+'px;left:-'+left+'px;pointer-events:none;z-index:-1;display:block;max-width:none;width:'+w+'px;height:'+h+'px';
    canvas.width=Math.round(w*this.scale); canvas.height=Math.round(h*this.scale);
    this.list=[];
    for(const el of items){
      el.toggleAttribute('data-soft',!this.ready);
      const b=el.getBoundingClientRect();
      if (!b.width||!b.height)continue;
      const r=Math.min(b.height/2,b.width/2,(el.round||.115)*b.width);
      el.style.setProperty('--ag-radius',r+'px');
      el.rect={x:b.left-cr.left+left,y:b.top-cr.top+pad,w:b.width,h:b.height,r};
      this.list.push(el);
    }
    if(!this.ready)return;
    const gl=this.gl;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform2f(this.u.resolution,w,h);
    gl.uniform1f(this.u.aa,1/this.scale);
  }
  draw(items, t, rgb, power, step) {
    if(this.dirty||!this.list)this.resize(items);
    if(!this.ready)return;
    const gl=this.gl,u=this.u;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform3fv(u.tint,rgb);
    gl.uniform1f(u.power,power);
    for(const el of this.list){
      const b=el.rect, m=el.light;
      const span=Math.min(108, Math.min(b.h,b.w)*.39+17);
      gl.uniform2f(u.size,b.w,b.h);
      gl.uniform2f(u.position,b.x,b.y);
      gl.uniform1f(u.radius,b.r);
      gl.uniform1f(u.pad,span);
      gl.uniform1f(u.amount,el.strength??1);
      gl.uniform1f(u.direction,el.mirror?0:1);
      gl.uniform1f(u.phase,t*(el.speed||1.54)+(el.phase||0));
      gl.uniform3f(u.touch,m.x,m.y,m.z);
      gl.uniform3f(u.ripple,m.rx,m.ry,m.age);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
}

// 四段短曲的音符、节拍与音色在本地合成。只在主动播放或打开按键音后启动音频。
const records=[
  {title:'Silk Bloom',bpm:80,base:50,scale:[0,2,4,6,7,9,11],
   bass:[0,4,5,3,0,2,3,4], mel:[9,11,7,6,5,4,5,7,12,11,9,7,9,8,6,4,11,12,14,11,8,9,7,5,6,7,9,7,5,4,3,4]},
  {title:'Lunar Drift',bpm:64,base:48,scale:[0,2,3,5,7,9,10],
   bass:[0,2,6,3,0,2,4,6],mel:[11,9,7,4,9,7,6,7,11,13,12,9,8,9,6,4,7,4,8,9,11,12,11,6,9,7,6,4,8,7,4,3]},
  {title:'Tidal Blue',bpm:72,base:53,scale:[0,2,4,5,7,9,11],
   bass:[3,4,2,5,3,0,1,4],mel:[7,9,11,12,11,8,7,6,9,11,13,11,9,7,6,4,7,9,11,12,14,11,9,7,5,7,6,4,6,8,7,6]},
  {title:'Wingbeat',bpm:96,base:51,scale:[0,2,4,5,7,9,11],
   bass:[0,4,1,5,3,4,0,4],mel:[11,14,12,11,8,9,7,6,9,12,14,13,11,9,7,9,10,9,7,5,6,7,9,11,14,11,9,7,6,4,6,7]}
];
const durationOf=i=>32*60/records[i].bpm;
let sharedAudio;
const buffers=new Map();
function audioBus(){
  const AC=globalThis.AudioContext||globalThis.webkitAudioContext;
  if(!AC)return null;
  if(!sharedAudio||sharedAudio.state==='closed')sharedAudio=new AC();
  if(sharedAudio.state==='suspended')sharedAudio.resume().catch(()=>{});
  return sharedAudio;
}
function earcon(i=0){
  const ac=audioBus();if(!ac)return;
  const t=ac.currentTime;
  const f=[597,752,894,1004,1193,1341][wrap(i,6)];
  for(const [ratio,level,fade] of [[1,.043,.135],[2.018,.011,.074],[3.92,.006,.036]]){
    const osc=ac.createOscillator(),gain=ac.createGain();
    osc.frequency.setValueAtTime(ratio*f*1.055,t);osc.frequency.exponentialRampToValueAtTime(ratio*f,t+.021);
    gain.gain.setValueAtTime(.00001,t);gain.gain.exponentialRampToValueAtTime(level,t+.003);
    gain.gain.exponentialRampToValueAtTime(.00001,t+fade);
    osc.connect(gain).connect(ac.destination);osc.start(t);osc.stop(t+fade+.01);
  }
}
function composition(track, rate=32000){
  const rec=records[track], rand=seeded(381+track),beat=60/rec.bpm;
  // 周期波表减少长曲的三角函数开销，线性插值保留相位。
  const table=new Float32Array(32769);
  for(let i=0;i<=32768;i++)table[i]=Math.sin(i*TAU/32768);
  function osc(phase){
    const x=phase*32768,whole=x|0,i=whole&32767;
    return table[i]+(x-whole)*(table[i+1]-table[i]);
  }
  const n=Math.round(32*beat*rate),L=new Float32Array(n),R=new Float32Array(n);
  const note=degree=>rec.base+rec.scale[wrap(degree,7)]+12*Math.floor(degree/7);
  const tone=(d,t,len,amp,pan,voice=0)=>{
    const freq=440*pow(2,(note(d)-69)/12), w=freq/rate;
    const start=Math.round(t*rate),end=Math.min(n,start+Math.round(len*rate));
    const left=amp*sqrt(.5-.44*pan),right=amp*sqrt(.5+.44*pan);
    const attack=(voice===0?[.007,.029,.014,.004][track]:voice===1?.32:.074)*rate;
    const release=(voice===0?.45:voice===1?.9:.36)*rate;
    const decay=Math.exp(-(voice===0?(1.45+freq*.00075):voice===1?.37:1.14)/rate);
    const bell=[.121,.042,.074,.154][track],harm=[2.731,3.997,2.011,3.872][track];
    const index=[.057,.045,.049,.072][track];
    let env=1,br=1;const dim=Math.exp(-3.6/rate);
    for(let k=start;k<end;k++){
      const z=k-start, q=z*w;
      const on=Math.min(1,z/attack), off=Math.min(1,(end-k)/release);
      const val=voice===0?
        osc(q+index*br*osc(2.004*q))+.292*br*osc(2.002*q)+.12*br*br*osc(3.014*q)+.079*osc(q*1.003)+bell*br*osc(q*harm):
        voice===1?.52*osc(q)+.39*osc(q*1.0037)+.09*osc(2*q):osc(q)+.104*osc(2*q);
      const v=val*env*on*(2-on)*off;
      L[k]+=v*left;R[k]+=v*right;env*=decay;br*=dim;
    }
  };
  for(let bar=0;bar<8;bar++){
    const t=bar*4*beat,d=rec.bass[bar];
    tone(d-7,t,3.93*beat,.175,0,2);
    [0,2,4,6].forEach((interval,k)=>tone(d+interval-(k>=2&&d>3?7:0),t+k*.036,5.8*beat,.069,[-.56,.46,-.33,.48][k],1));
    for(let j=0;j<4;j++){
      const time=t+beat*[[0,.74,1.99,3.25],[0,1.23,2.75,3.5],[0,.51,1.75,2.75],[0,.72,1.5,2.99]][track][j]+.003*rand();
      if(j===1&&(bar+track)%3===0)continue;
      if(track===1&&j===3&&bar%2===0)continue;
      if(j===3&&bar===7)continue;
      tone(rec.mel[bar*4+j],time,3.2*beat,[.202,.111,.161,.091][j],(rand()-.5)*.78);
      if(track===0&&j===0)tone(rec.mel[bar*4]+7,time+.48*beat,2*beat,.04,.63);
      if(j===2||j===0)tone(d+(j?4:2),time+.48*beat,2.63*beat,.081,j?.58:-.45);
      if(track===3||track===2&&bar>2)tone(d+4+(j%2?3:0),time+.235*beat,1.55*beat,.038,j*.42-.7);
    }
  }
  // 左右交叉的早反射与尾音，结尾自然收束
  for(const delay of [.167*beat,.393*beat,.758*beat,.101,.052]){
    const offset=Math.round(delay*rate);
    let l=0,r=0;
    for(let i=offset;i<n;i++){
      l+=.26*(L[i-offset]-l);r+=.27*(R[i-offset]-r);
      R[i]+=.153*l;L[i]+=.158*r;
    }
  }
  let peak=.001;
  for(let i=0;i<n;i++){
    const fade=Math.min(1,(n-i)/(rate*.89),i/(rate*.025));
    L[i]*=fade;R[i]*=fade;peak=Math.max(peak,abs(L[i]),abs(R[i]));
  }
  const scale=Math.min(1.4,.65/peak);
  for(let i=0;i<n;i++){L[i]*=scale;R[i]*=scale}
  return [L,R];
}
// 为原生音频元素封装内存中的双声道 WAV，不请求媒体文件。
function trackWave(index){
  const [L,R]=composition(index);
  const buffer=new ArrayBuffer(44+L.length*4),v=new DataView(buffer);
  function label(at,s){for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
  label(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);label(8,'WAVE');label(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);
  v.setUint32(24,32000,true);v.setUint32(28,128000,true);
  v.setUint16(32,4,true);v.setUint16(34,16,true);
  label(36,'data');v.setUint32(40,buffer.byteLength-44,true);
  for(let i=0;i<L.length;i++){
    v.setInt16(44+i*4,L[i]*27852,true);
    v.setInt16(46+i*4,R[i]*27852,true);
  }
  return buffer;
}
const warming=new Map();
function warmTrack(index){
  if(buffers.has(index)||warming.has(index)||!globalThis.Worker)return;
  const source=[
    'const TAU=2*Math.PI,{sin,cos,abs,pow,sqrt}=Math,records='+JSON.stringify(records)+';',
    seeded.toString(),'const wrap='+wrap.toString()+';',composition.toString(),trackWave.toString(),
    'onmessage=e=>{const out=trackWave(e.data);postMessage(out,[out]);close()}'
  ].join('\n');
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try{
    const worker=new Worker(url);
    warming.set(index,worker);
    worker.onmessage=e=>{
      buffers.set(index,new Blob([e.data],{type:'audio/wav'}));
      worker.terminate();warming.delete(index);
    };
    worker.onerror=e=>{e.preventDefault();worker.terminate();warming.delete(index)};
    worker.postMessage(index);
  }catch{}finally{URL.revokeObjectURL(url)}
}
function trackURL(index){
  warming.get(index)?.terminate();warming.delete(index);
  if(!buffers.has(index))buffers.set(index,new Blob([trackWave(index)],{type:'audio/wav'}));
  return URL.createObjectURL(buffers.get(index));
}

const uiStyles="/* 只在控件的 Shadow DOM 内生效。各面板依自身宽度进行缩放。 */\n:host{\n  display:block;box-sizing:border-box;position:relative;isolation:isolate;\n  font:400 16px/1.1 \"Helvetica Neue\",\"Helvetica\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif;\n  color:#fffafe;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;\n  font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none;\n  -webkit-tap-highlight-color:transparent;min-width:0;container-type:inline-size;\n  width:var(--ag-width,100%);color-scheme:dark;\n}\n:host([hidden]),[hidden]{display:none!important}\n:host([disabled]){pointer-events:none;opacity:.48}\n*{box-sizing:border-box}\nbutton,input{font:inherit;margin:0;padding:0;color:inherit;outline:none;border:0;cursor:pointer;background:none;letter-spacing:inherit;-webkit-tap-highlight-color:transparent}\nbutton{display:flex;justify-content:center;align-items:center;touch-action:manipulation}\nbutton:focus-visible,input:focus-visible{outline:2px solid var(--ag-light);outline-offset:2px;border-radius:8px}\nsvg{flex-shrink:0;display:block;pointer-events:none}\n.face,.skin{position:absolute;inset:0;border-radius:var(--ag-radius,34px)}\n.face{transition:color .35s;isolation:isolate}\n.skin{display:none;z-index:-1;pointer-events:none}\n:host([data-soft]) .skin{\n  display:block;background:radial-gradient(ellipse 72% 88% at 77% 99%,rgb(var(--ag-rgb)/calc(.76*var(--ag-power,.9))),transparent 77%),radial-gradient(ellipse at 92% 8%,rgb(var(--ag-rgb)/.15),transparent 52%),rgba(10,12,18,.42);\n  box-shadow:inset 1px 1px 2px rgb(255 230 245/.24),inset 0 0 20px #ffffff10,0 8px 27px -12px rgb(var(--ag-rgb)/.6);\n}\n:host([data-soft]) .skin::after{content:\"\";position:absolute;inset:0;border-radius:inherit;\n background:radial-gradient(ellipse 35% 34% at 49% 99%,rgb(var(--ag-rgb)/.28),transparent);\n animation:soft-drift 3.2s ease-in-out infinite alternate;animation-play-state:var(--ag-drift)}\n@keyframes soft-drift {0%{opacity:.16}100%{opacity:1}}\n/* 地区选择器 */\n:host(ag-picker){aspect-ratio:var(--picker-ratio,1.32)}\n.list{position:absolute;inset:9.4cqw 0;display:grid;grid-template-rows:repeat(var(--rows),1fr);touch-action:pan-y}\n:host([drag]) .list{touch-action:none}\n.grab{position:absolute;inset:0 auto 0 8%;width:30%;touch-action:none;cursor:ns-resize}\n.list button{position:relative;display:flex;justify-content:flex-start;align-items:center;padding-left:46.5%;\n  color:rgba(255,244,252,.656);font-size:5.03cqw;font-weight:350;letter-spacing:.004em;\n  text-shadow:0 .065em .35em #1e001657;transition:color .24s,text-shadow .22s;touch-action:inherit;\n}\n.list button span{white-space:nowrap;text-overflow:ellipsis;max-width:92%;overflow:hidden;padding:.05em 0 .18em;line-height:1.24}\n.list button[aria-checked=true]{color:#fffafb;text-shadow:0 0 .65em #ffffff33,0 .08em .26em #0006}\n.list button:focus-visible{outline-offset:-2px;border-radius:10cqw}\n.ribbon{position:absolute;left:4%;width:92%;height:calc(100%/var(--rows));top:0;\n  transform:translate3d(0,calc(var(--i)*100%),0);pointer-events:none;\n  background:linear-gradient(90deg,transparent 3%,#fff1 28%,#ffffff31 51%,#ffffff1b 71%,transparent 98%);\n  transition:transform .394s cubic-bezier(.19,.88,.20,1.065)}\n.ribbon i{position:absolute;left:19.76%;top:50%;width:3.8cqw;aspect-ratio:1;border-radius:50%;border:max(1.45px,.45cqw) solid #fff;transform:translate(-50%,-50%);box-shadow:0 0 1.75cqw #ffffff24;transform-origin:0 0}\n/* 明暗调节 */\n:host(ag-slider){aspect-ratio:332/86}\n:host(ag-slider) .face{display:flex;align-items:center;padding:0 7.1cqw 0 5.1cqw;gap:3.5cqw}\n.sun{border-radius:50%;width:12.5cqw;aspect-ratio:1}\n.sun svg{width:7.6cqw;height:auto;transform:rotate(calc(var(--v)*90deg));opacity:calc(.52 + var(--v)*.47);transition:transform .1s}\n.readout{flex:0 0 13.1cqw;text-align:right;font-size:4.52cqw;letter-spacing:-.01em;color:#fff9fe}\n.level{position:relative;display:flex;align-items:center;justify-content:space-between;flex:1;height:16cqw;touch-action:none}\n.level i{display:block;width:max(1.1px,.46cqw);background:#fff7ff;border-radius:10px;transition:height .09s}\n.level b{position:absolute;left:calc(var(--v)*100%);top:50%;height:10.1cqw;width:1.26cqw;border-radius:5cqw;background:#fff;box-shadow:0 0 8px #ffffff91,0 0 5px #21071955;transform:translate(-50%,-50%)}\n.level input{appearance:none;-webkit-appearance:none;position:absolute;inset:0 -2cqw;height:100%;width:calc(100% + 4cqw);opacity:0;touch-action:none}\n.level input::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:4cqw;height:14cqw}\n.level input::-moz-range-thumb{width:4cqw;height:14cqw;border:0}\n.level:has(:focus-visible){outline:2px solid var(--ag-light);outline-offset:3px;border-radius:6px}\n/* 开关 */\n:host(ag-switches){aspect-ratio:var(--switch-ratio,332/142)}\n.switches{position:absolute;inset:4.45cqw 7.75cqw;display:flex;flex-direction:column}\n.switches button{flex:1;font-size:4.46cqw;letter-spacing:.038em;text-shadow:0 1px 3px #0005}\n.switches svg{width:6.2cqw;height:auto;margin-right:4cqw}\n.switches button span{flex:1;text-align:left;opacity:.94;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.switches i{position:relative;display:block;width:14.35cqw;height:8.37cqw;border-radius:100px;\n  background:#ffffff17;box-shadow:0 0 0 1px #ffffff19 inset,0 2px 5px #0003 inset;transition:background .3s,box-shadow .3s}\n.switches b{position:absolute;left:1.05cqw;top:1.05cqw;width:6.27cqw;aspect-ratio:1;border-radius:50%;\n background:linear-gradient(145deg,#fff,#dad6df);box-shadow:1px 2px 4px #0005,0 0 0 .5px #fff4 inset;\n transition:transform .37s cubic-bezier(.25,.93,.18,1.19),width .16s}\n.switches button[aria-checked=true] i{background:linear-gradient(120deg,rgb(var(--ag-rgb)/.97),var(--ag-accent));\n box-shadow:0 0 6cqw rgb(var(--ag-rgb)/.36),0 0 0 .29cqw #ffd9ec3d inset,0 0 1.8cqw rgb(var(--ag-rgb)/.5) inset}\n.switches button[aria-checked=true] b{transform:translateX(5.98cqw);background:#fff}\n.switches button:active b{width:7.4cqw}\n.switches button[aria-checked=true]:active b{transform:translateX(4.85cqw)}\n/* 形态选择与分段选择 */\n:host(ag-motifs){aspect-ratio:360/86}\n:host(ag-segment){aspect-ratio:332/76}\n.choices{position:absolute;inset:0 5%;display:grid;grid-template-columns:repeat(var(--n),1fr)}\n.choices button{position:relative;font-size:4.27cqw;gap:2.45cqw;color:#fffc;transition:color .26s,transform .26s;text-shadow:0 2px 6px #0005}\n.choices button:focus-visible{outline-offset:-1.35cqw;border-radius:18cqw}\n.choices button[aria-checked=true]{color:#fff}\n.choices button:active{transform:scale(.88)}\n.choices button svg{width:7.45cqw;height:auto;transition:transform .4s cubic-bezier(.22,.84,.24,1.38),filter .45s}\n.choices button[aria-checked=true] svg{transform:scale(1.08);filter:drop-shadow(0 0 6px var(--ag-accent))}\n.float{position:absolute;top:0;bottom:0;width:calc(100%/var(--n));display:grid;place-items:center;\n transform:translateX(calc(100%*var(--i)));transition:transform .46s cubic-bezier(.21,.94,.17,1.045)}\n.float i{height:71%;width:96%;border-radius:50cqw;box-shadow:0 1px 1px #ffffff25 inset,0 0 1.5px #fff6 inset,0 2px 9px #09000833;\n background:linear-gradient(134deg,#ffffff1e,#ffffff0b),radial-gradient(ellipse at 50% 100%,rgb(var(--ag-rgb)/.39),transparent 74%)}\n:host(ag-motifs) .float i{width:auto;aspect-ratio:1;height:70%;border-radius:50%}\n:host(ag-motifs) .choices button[aria-checked=false]{color:#fff9fcaa}\n:host(ag-segment) .choices{inset:0 3.1%}\n.fmt{width:4.9cqw;height:4.9cqw;border:max(1.2px,.45cqw) solid currentColor;border-radius:1.05cqw}\n.fmt1{height:5.5cqw;width:4.1cqw}\n.fmt2{width:6cqw;height:3.8cqw}\n/* 收藏与导出 */\n:host(ag-heart){aspect-ratio:1}\n.love,.save{width:100%;height:100%;border-radius:inherit;position:relative}\n.love:focus-visible,.save:focus-visible{border-radius:inherit}\n.love svg{width:36.3cqw;height:auto;z-index:1;fill:transparent;transition:color .23s,fill .22s,filter .22s,transform .29s}\n.love[aria-pressed=true] svg{color:var(--ag-light);fill:var(--ag-accent);filter:drop-shadow(0 0 9px rgb(var(--ag-rgb)/.64))}\n.love i{position:absolute;width:42%;height:42%;border:1.5px solid var(--ag-accent);border-radius:50%;opacity:0}\n.sparks{position:absolute;inset:0;pointer-events:none;display:grid;place-items:center}\n.sparks i{position:absolute;width:5%;height:5%;border-radius:50%;opacity:0;box-shadow:0 0 8px var(--ag-accent);background:var(--ag-light)}\n.sparks i:nth-child(2n){width:3%;height:3%;background:white}\n:host(ag-export){aspect-ratio:224/76}\n.save{font-size:7.35cqw;letter-spacing:.045em;gap:4.8cqw;overflow:hidden}\n.save span{position:absolute;display:flex;align-items:center;gap:5cqw;transition:transform .46s cubic-bezier(.18,.88,.19,1),opacity .3s}\n.save svg{width:10.3cqw;height:auto;transition:translate .29s}\n.save .success,.save .busy{transform:translateY(190%);opacity:0}\n.save[data-state=busy] .normal,.save[data-state=ok] .normal{transform:translateY(-190%);opacity:0}\n.save[data-state=ok] .success,.save[data-state=busy] .busy{transform:translateY(0);opacity:1}\n.busy i{width:8cqw;aspect-ratio:1;border:1.7px solid white;border-right-color:transparent;border-radius:50%;animation:ag-rotate .6s linear infinite}\n@keyframes ag-rotate{to{rotate:360deg}}\n/* 月历 */\n:host(ag-calendar){aspect-ratio:332/330}\n.cal{position:absolute;inset:6.75cqw 6.45cqw 7cqw}\n.caltop{display:flex;align-items:center;justify-content:space-between;margin-bottom:1.85cqw}\n.caltop button{height:11.5cqw;min-width:10.5cqw;font-size:5.55cqw;border-radius:10cqw;transition:background .22s,transform .14s}\n.caltop>div{display:flex;gap:1.15cqw}\n.caltop svg{width:5.05cqw;height:auto}\nbutton.month{padding-left:3.1cqw;gap:1.4cqw;font-weight:500;letter-spacing:-.018em}\n.month span{font-weight:370;color:#fff9fee3}\n.month svg{width:4.15cqw;opacity:.7;transition:rotate .28s}\n.month[aria-expanded=true] svg{rotate:180deg}\n.datebody{height:calc(100% - 13.35cqw);position:relative;touch-action:pan-y}\n.week,.days,.months{display:grid;grid-template-columns:repeat(7,1fr);place-items:center}\n.week{height:10.9cqw;color:#fffaff99;font-size:3.77cqw;font-weight:440}\n.days{grid-template-rows:repeat(var(--weeks),1fr);height:calc(100% - 10.9cqw);font-size:4.49cqw}\n.days button,.months button{border-radius:50%;width:100%;height:100%;position:relative;isolation:isolate;font-weight:400;text-shadow:0 1px 4px #0005}\n.days button:before,.months button:before{content:\"\";position:absolute;width:10.8cqw;aspect-ratio:1;border-radius:50%;z-index:-1;transition:background-color .22s,box-shadow .18s}\n.days[style*=\"--weeks:6\"] button:before{width:9.52cqw}\n.days button[aria-pressed=true]::before,.months button[aria-pressed=true]::before{\n background:radial-gradient(ellipse at 76% 102%,rgb(var(--ag-rgb)/.98),rgb(var(--ag-rgb)/.26) 64%,#ffffff21);\n box-shadow:inset 0 0 0 max(1px,.34cqw) #fffe,inset 0 0 2.5cqw rgb(var(--ag-rgb)/.68),0 0 6.9cqw rgb(var(--ag-rgb)/.74)}\n.days button[aria-current=date][aria-pressed=false]::after{content:\"\";position:absolute;bottom:4%;height:1.05cqw;aspect-ratio:1;border-radius:50%;background:var(--ag-accent)}\n.days button:focus-visible,.months button:focus-visible{outline-offset:-.4cqw;border-radius:12cqw}\n.days .other{color:#fffaff55}\n.months{height:78%;grid-template-columns:repeat(3,1fr);font-size:4.75cqw}\n.months button::before{width:87%;height:79%;border-radius:10cqw}\n.today{width:100%;height:22%;font-size:4.26cqw;color:#fff;}\n@media(hover:hover){\n .list button:hover,.choices button:hover,:host(ag-motifs) .choices button:hover{color:#fff}\n .love:hover svg{transform:scale(1.085)}\n .save:hover svg{translate:0 9%}\n .switches button:hover i{outline:1px solid #fffc}\n .caltop button:not(.month):hover,.days button[aria-pressed=false]:hover::before,.months button[aria-pressed=false]:hover::before{background:#ffffff1c}\n .caltop button:active{transform:scale(.92)}\n .month:hover svg{opacity:1}\n}\n@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:.001s!important;animation-duration:.001s!important;animation-iteration-count:1!important}}\n.fmt3{width:5.52cqw;height:4.14cqw}\n/* 光丝播放器 */\n:host(ag-player){aspect-ratio:360/432}\n:host(ag-player) .face{overflow:hidden}\n.art{position:absolute;top:2.2cqw;width:88%;height:61.2cqw;left:6%;pointer-events:none;mix-blend-mode:screen}\n.art canvas{display:block;width:100%;height:100%;mask-image:radial-gradient(ellipse 57% 55%,#000 80%,transparent 100%)}\n.song{position:absolute;top:62.7cqw;left:0;right:0;text-align:center;\n font-size:6.72cqw;line-height:1.15;font-weight:450;letter-spacing:-.029em;color:#fffaff}\n.timeline{position:absolute;top:74.4cqw;left:9.6%;width:80.8%}\n.bars{height:9.6cqw;display:flex;align-items:center;justify-content:space-between;position:relative}\n.bars i{width:.516cqw;min-height:.82cqw;border-radius:1cqw;background:#fffafe9e;transition:background .2s,transform .24s}\n.bars input{position:absolute;width:100%;height:12cqw;inset:-1.2cqw 0;opacity:0;touch-action:none;appearance:none;}\n.bars input::-webkit-slider-thumb{appearance:none;width:1cqw;height:10cqw}\n.bars input::-moz-range-thumb{width:1cqw;height:10cqw;border:0}\n.bars:has(:focus-visible){outline:2px solid var(--ag-light);outline-offset:4px;border-radius:4px}\n.bars i.heard{background:var(--ag-light);box-shadow:0 0 1.8cqw var(--ag-accent)}\n.timing{display:flex;justify-content:space-between;align-items:center;color:#fff9;line-height:4cqw;margin-top:1.15cqw;letter-spacing:.015em;font-size:3.29cqw}\n.transport{display:flex;width:86%;position:absolute;bottom:8.6cqw;left:7%;align-items:center;justify-content:space-between}\n.ctl{width:12cqw;height:12cqw;border-radius:50%;transition:transform .26s,opacity .22s,box-shadow .32s}\n.ctl svg{width:6.3cqw;height:auto}\n.ctl.shuffle,.ctl.repeat{position:relative;color:#fff9fcaf}\n.shuffle svg,.repeat svg{width:5.57cqw}\n.ctl.play{width:17cqw;height:17cqw;border-radius:50%;background:linear-gradient(137deg,#fff,#fff8fd);color:#100d13;\n box-shadow:0 0 9cqw #ffffff1d,0 1px 3px #21081355,0 1cqw 4cqw #2407104d}\n.play svg{width:8.3cqw}\n.playing .ctl.play{box-shadow:0 0 9cqw rgb(var(--ag-rgb)/.4),0 0 4cqw #fff3}\n.ctl[aria-pressed=true]{color:#fff;filter:drop-shadow(0 0 1.2cqw var(--ag-accent))}\n.ctl[aria-pressed=true]::after{content:\"\";position:absolute;bottom:-.3cqw;width:1cqw;aspect-ratio:1;background:var(--ag-light);border-radius:50%}\n@media(hover:hover){\n .ctl:hover{transform:scale(1.09);color:#fff}\n .ctl.play:hover{color:#100d13;box-shadow:0 0 12cqw rgb(var(--ag-rgb)/.56),0 0 1.8cqw #fff5}\n .bars:hover i{transform:scaleY(1.15)}\n}\n.ctl:active,.ctl.play:active{transform:scale(.91)}\n@media(prefers-reduced-motion:reduce){.ctl,.bars i{transition:none}}\n/* 专注页的七枚控件 */\n:host(ag-select){aspect-ratio:332/82}\n:host(ag-input){aspect-ratio:auto;height:var(--ag-height,42px);--ag-radius:22px}\n.select,.stepper{display:flex;align-items:center;width:100%;height:100%;padding:0 5.5cqw 0 8.5cqw}\n.add{display:flex;align-items:center;width:100%;height:100%;padding:0 6px 0 15px;gap:8px}\n.add>svg{width:16px;height:16px;color:rgba(255,250,251,.78)}\n.add input{cursor:text;user-select:text;-webkit-user-select:text;min-width:0;flex:1;padding:6px 4px;font-size:var(--ag-font,13.5px);line-height:1.3;outline:none}\n.add input::placeholder{color:#fff9feaa;opacity:1;letter-spacing:.045em}\n.add button{width:calc(var(--ag-height,42px) - 12px);height:calc(var(--ag-height,42px) - 12px);flex:0 0 auto;border-radius:50%;transition:background .25s,transform .21s;\n background:radial-gradient(ellipse at 63% 110%,rgb(var(--ag-rgb)/.53),#fff1),#ffffff0d;box-shadow:inset 0 1px 1px #fff5,0 4px 14px #09050c30}\n.add button svg{width:15px;height:15px}\n.add:focus-within{border-radius:inherit;box-shadow:0 0 0 1px var(--ag-light)}\n.add button:active{transform:scale(.91)}\n:host(ag-checklist){aspect-ratio:332/286}\n.tasks{position:absolute;inset:6.85cqw 6.7cqw 7cqw 8.64cqw;display:flex;flex-direction:column}\n.task-head{display:flex;align-items:center;justify-content:space-between;margin:1.7cqw 1.8cqw 4.4cqw .7cqw;gap:2.4cqw}\n.task-head>span:first-child{font-weight:500;font-size:5.19cqw;letter-spacing:.04em}\n.counter{font-size:4.3cqw;color:#fffaffbd}\n.undo{font-size:3.77cqw;color:var(--ag-light);margin-left:auto}\n.rows{margin-left:-6.1cqw;padding-left:6.1cqw;scrollbar-width:thin;scrollbar-color:#ffffff3d transparent;flex:1;overflow:auto;overscroll-behavior:contain}\n.task{height:14.39cqw;display:flex;align-items:center;justify-content:space-between;gap:1.3cqw}\n.check{flex:1;min-width:0;justify-content:flex-start;font-size:4.5cqw;letter-spacing:.023em;height:100%;gap:4.18cqw;padding-left:.8cqw}\n.check span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;transition:color .3s;text-shadow:0 1px 3px #0005;line-height:1.7}\n.check i{display:grid;place-items:center;width:6.25cqw;aspect-ratio:1;flex:0 0 auto;border-radius:50%;box-shadow:0 0 0 max(1.25px,.38cqw) inset #fff9fbbb;transition:box-shadow .31s,background-color .3s}\n.check svg{width:4.8cqw;height:auto;opacity:0;transition:opacity .19s}\n.check[aria-checked=true] span{color:#fff9fba1;text-decoration:line-through}\n.check[aria-checked=true] i{background:var(--ag-accent);box-shadow:inset 0 0 1px 1px #fffd,0 0 4.8cqw rgb(var(--ag-rgb)/.64)}\n.check[aria-checked=true] svg{opacity:1;color:#24041c}\n.drop{width:10cqw;height:10cqw;color:#fffdfbc0;opacity:.56;transition:opacity .25s}\n.drop svg{width:4.3cqw;height:auto}\n.task button:focus-visible{outline-offset:-2px}\n.empty{height:100%;display:grid;place-items:center;color:#fffb;font-size:4.3cqw}\n:host(ag-progress){aspect-ratio:332/114}\n.progress{position:absolute;inset:0 9.25cqw;display:grid;grid-template-columns:1fr auto;align-content:center;align-items:center;row-gap:5.4cqw}\n.progress span{font-size:4.45cqw;letter-spacing:.045em}\n.progress b{font-size:5.33cqw;font-weight:400}\n.rail{width:100%;height:2.4cqw;border-radius:20px;box-shadow:inset 0 1px 3px #0004,0 1px 1px #fff1;background:#ffffff24;grid-column:1/-1}\n.rail i{display:block;position:relative;width:var(--pct);height:100%;border-radius:inherit;\n background:linear-gradient(90deg,rgb(var(--ag-rgb)/.58),var(--ag-accent) 76%,var(--ag-light));box-shadow:0 0 5cqw rgb(var(--ag-rgb)/.69),0 1px 1px #ffffff75 inset;transition:width .54s cubic-bezier(.18,.84,.20,1)}\n.rail i:after{content:\"\";position:absolute;right:0;top:0;width:min(2.4cqw,100%);height:100%;border-radius:inherit;background:#fff;box-shadow:0 0 3cqw var(--ag-accent)}\n:host(ag-stepper){aspect-ratio:360/76}\n.stepper{justify-content:space-between;padding:0 5.3cqw}\n.stepper button{width:13.2cqw;aspect-ratio:1;border-radius:50%}\n.stepper svg{width:6cqw;height:auto}\n.stepper label{display:flex;align-items:center;gap:1.9cqw;font-size:4.28cqw;letter-spacing:.055em}\n.stepper input{appearance:textfield;-moz-appearance:textfield;width:9cqw;text-align:center;font-size:max(16px,6cqw);padding:1cqw 0;cursor:text;user-select:text;-webkit-user-select:text}\n.stepper input::-webkit-inner-spin-button,.stepper input::-webkit-outer-spin-button{appearance:none}\n.stepper button:disabled{opacity:.28;cursor:default}\n:host(ag-select){isolation:isolate}\n:host(ag-select[expanded]){z-index:10}\n.select{gap:4cqw;padding:0 8.25cqw;font-size:5.08cqw;letter-spacing:-.015em;border-radius:inherit}\n.select span{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:left}\n.select svg:first-child{width:6.9cqw;height:auto}\n.select svg:last-child{width:5.5cqw;height:auto;transition:rotate .23s}\n.select[aria-expanded=true] svg:last-child{rotate:180deg}\n#listbox{max-height:clamp(98px,calc(var(--room,330px) - var(--menu-reserve,0px)),334px);position:absolute;left:0;right:0;top:calc(100% + 3.1cqw);padding:3cqw;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;\n background:radial-gradient(ellipse at 92% 100%,rgb(var(--ag-rgb)/.264),transparent 64%),#0c070efa;\n border-radius:9cqw;box-shadow:inset 0 0 0 1px #fff2,inset 1px 2px 2px #fff1,0 12px 50px #000a;z-index:10}\n#listbox.above{top:auto;bottom:calc(100% + 3.1cqw)}\n#listbox button{width:100%;font-size:4.7cqw;justify-content:space-between;padding:0 5cqw;height:clamp(33px,calc((var(--room,330px) - var(--menu-reserve,0px) - 6cqw - 2px)/var(--option-count,6)),45px);border-radius:6cqw;color:#fffc}\n#listbox button.cursor{color:white;background:#ffffff14}\n#listbox button svg{opacity:0}\n#listbox button[aria-selected=true] svg{opacity:1;color:var(--ag-light)}\n:host(ag-timer){aspect-ratio:1}\n.dial,.scrub{position:absolute;inset:0;width:100%;height:100%;border-radius:50%}\n.scrub{cursor:grab;touch-action:none}\n.scrub:active{cursor:grabbing}\n.scrub:focus-visible{outline:2px solid var(--ag-light);outline-offset:3px}\n.bead{filter:drop-shadow(0 0 6px var(--ag-accent))}\n.arc{filter:drop-shadow(0 0 5px rgb(var(--ag-rgb)/.95))}\n.time-text{pointer-events:none;position:absolute;top:31.7%;left:0;width:100%;display:flex;align-items:center;justify-content:center;\n font-weight:300;font-size:17.52cqw;letter-spacing:-.042em;line-height:1;color:#fffafe;text-shadow:0 1px 13px #220b1866}\n.time-text i{width:4.2cqw;height:11.25cqw;margin:0 .48cqw 0 1.3cqw;display:flex;flex-direction:column;justify-content:space-around;align-items:center}\n.time-text i::before,.time-text i::after{content:\"\";width:1.37cqw;aspect-ratio:1;background:#fff;border-radius:50%}\n.counting .time-text i{animation:blip 1s cubic-bezier(.26,.02,.05,.99) infinite}\n@keyframes blip{0%,75%,100%{opacity:1}45%{opacity:.22}}\n.timer-btns{display:flex;align-items:center;justify-content:center;gap:4cqw;width:100%;position:absolute;top:56.5%;pointer-events:none}\n.timer-btns button{border-radius:50%;width:13cqw;aspect-ratio:1;pointer-events:auto;transition:transform .28s;color:#fffdfcd9}\n.timer-btns button svg{width:6.25cqw;height:auto}\n.timer-btns .go{background:#fff;color:#100c12;width:16.5cqw;box-shadow:0 4px 18px #12000d44,0 0 8cqw #fff1}\n.timer-btns .go svg{width:8.2cqw}\n.timer-btns .bell[aria-pressed=true]{color:var(--ag-light);filter:drop-shadow(0 0 1cqw var(--ag-accent))}\n.timer-btns button:active{transform:scale(.92)}\n:host(ag-clock){aspect-ratio:332/314}\n.clock-face{position:absolute;inset:0;overflow:hidden;border-radius:inherit;isolation:isolate}\n.zone-title{position:absolute;top:9.7%;left:8.35%;right:8.35%;display:flex;align-items:center;justify-content:space-between;gap:1.8cqw}\n.zone-title div{display:flex;align-items:center;gap:1.66cqw;min-width:0;max-width:62%;font-size:4.73cqw;font-weight:450}\n.zone-title .city{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.45}\n.zone-title svg{width:5.3cqw;height:auto}\n.zone-title .localdate{font-size:4.04cqw;color:#fffaffb3;white-space:nowrap}\ntime{position:absolute;top:22.8%;width:100%;display:flex;align-items:baseline;justify-content:center;font-size:15.37cqw;letter-spacing:-.032em;font-weight:300;line-height:1}\n.ss{font-size:8cqw;color:#fff9fcba;margin-left:1cqw;letter-spacing:.002em}\n.ampm{font-size:4.35cqw;font-weight:500;color:#fffdfce6;letter-spacing:.022em}\n.ampm:not(:empty){margin-left:2.1cqw}\n.landscape{position:absolute;bottom:-1.2%;left:0;width:100%;height:auto;pointer-events:none}\n@media(hover:hover){\n .task .drop{opacity:0}\n .task:hover .drop,.task:focus-within .drop{opacity:.71}\n .task .drop:hover{opacity:1}\n .check:hover i{box-shadow:inset 0 0 0 1px #fff,0 0 3cqw var(--ag-accent)}\n .stepper button:hover:enabled,.add button:hover{background-color:#ffffff16}\n .timer-btns button:hover{transform:scale(1.075)}\n}\n@media(prefers-reduced-motion:reduce){.counting .time-text i{animation:none}.rail i,.check i,.check span,.timer-btns button{transition:none}}";
let styleSheet;
if('adoptedStyleSheets' in ShadowRoot.prototype && 'replaceSync' in CSSStyleSheet.prototype) {
  styleSheet=new CSSStyleSheet(); styleSheet.replaceSync(uiStyles);
}
function paintTheme(host,palette) {
  const theme=colorMap[palette];
  host.style.setProperty('--ag-accent',theme.accent);
  host.style.setProperty('--ag-rgb',theme.rgb.map(v=>Math.round(v*255)).join(' '));
  host.style.setProperty('--ag-light',theme.colors[3]);
}
// Canvas 与界面解耦。滚动、重排、切换单件时只重新量取位置，不替换控件。
class Pool {
  constructor(host,canvas) {
    this.host=host;this.canvas=canvas;
    this.items=new Set();this.t=0;this.prev=0;
    this.palette=colorMap[host.getAttribute('palette')]?host.getAttribute('palette'):'rose';
    this.rgb=[...colorMap[this.palette].rgb];this.power=.914;this.target=.914;
    this.moving=!noMotion.matches; this.sounds=false;
    this.request=0;this.onscreen=true;this.wanted=true;
    this.step=this.step.bind(this);
    this.sizeWatch=new ResizeObserver(()=>this.resize());
    this.sizeWatch.observe(host);
    this.viewWatch=new IntersectionObserver(entries=>{
      this.onscreen=entries[0].isIntersecting;
      if(this.onscreen)this.wake();
    },{rootMargin:'120px'});
    this.viewWatch.observe(host);
    this.paint=new Surface(host,canvas);
    this.apply();
    this.listen=()=>{ if(!document.hidden){this.resize();this.wake()} };
    this.motionChange=()=>{ this.setMotion(!noMotion.matches);host.dispatchEvent(new Event('motionpreference')) };
    this.resized=()=>this.resize();
    noMotion.addEventListener?.('change',this.motionChange);
    window.addEventListener('resize',this.resized);
    document.addEventListener('visibilitychange',this.listen);
    this.wake();
  }
  apply(){
    paintTheme(this.host,this.palette);
    this.host.toggleAttribute('data-still',!this.moving);
    this.host.style.setProperty('--ag-power',this.target);
    this.host.style.setProperty('--ag-drift',this.moving?'running':'paused');
  }
  setPalette(id){
    if(!colorMap[id]||id===this.palette)return;
    this.palette=id;this.apply();
    for(const item of this.items)item.onTint?.();
    this.wake();
  }
  setMotion(on){this.moving=!!on;this.apply();this.wake()}
  setLight(v){this.target=.22+.97*clamp(Number(v)||0,0,100)/100;this.apply();this.wake()}
  add(el){this.items.add(el);this.sizeWatch.observe(el);this.resize()}
  drop(el){this.items.delete(el);this.sizeWatch.unobserve(el);this.resize()}
  resize(){this.paint.dirty=true;this.wake()}
  wake(){
    this.wanted=true;
    if(!this.request&&!this.disposed&&this.onscreen&&!document.hidden)this.request=requestAnimationFrame(this.step);
  }
  step(now) {
    this.request=0;
    if(!this.onscreen||this.disposed||document.hidden)return;
    const dt=this.prev===0?0:clamp((now-this.prev)*.001,0,.065);
    this.prev=now;
    if(this.moving)this.t+=dt;
    const color=colorMap[this.palette].rgb;
    let playing=false,changed=this.wanted||this.paint.dirty||this.moving;
    this.wanted=false;
    if(abs(this.target-this.power)>.0004){
      this.power=approach(this.power,this.target,16,dt);changed=true;
    } else this.power=this.target;
    for(let i=0;i<3;i++){
      if(abs(this.rgb[i]-color[i])>.0006){
        this.rgb[i]=approach(this.rgb[i],color[i],14,dt);changed=true;
      }else this.rgb[i]=color[i];
    }
    if(this.paint.dirty)this.paint.resize(this.items);
    for(const el of this.paint.list){
      const m=el.light;
      const busy=(m.z>.001||m.tz>0)&&(abs(m.tx-m.x)+abs(m.ty-m.y)>.08);
      if(busy||abs(m.tz-m.z)>.001||m.age<1){
        m.x=approach(m.x,m.tx,14,dt);
        m.y=approach(m.y,m.ty,14,dt);
        m.z=approach(m.z,m.tz,m.tz?12:6,dt);
        m.age+=dt;changed=true;
      }
      if(el.onFrame?.(this.t,now,dt))playing=true;
    }
    if(changed)this.paint.draw(this.items,this.t,this.rgb,this.power,dt);
    if((changed||playing||this.wanted)&&!this.request)this.request=requestAnimationFrame(this.step);
    else if(!this.request)this.prev=0;
  }
  dispose(){
    this.disposed=true;this.sizeWatch.disconnect();this.viewWatch.disconnect();
    cancelAnimationFrame(this.request);
    window.removeEventListener('resize',this.resized);
    noMotion.removeEventListener?.('change',this.motionChange);
    document.removeEventListener('visibilitychange',this.listen);
    this.items.clear();
  }
}
class Gallery extends HTMLElement{
  constructor(){
    super();
    this.attachShadow({mode:'open'}).innerHTML='<style>:host{position:relative;display:block;isolation:isolate}:host([hidden]){display:none}canvas{pointer-events:none}</style><canvas aria-hidden="true"></canvas><slot></slot>';
  }
  connectedCallback(){
    if(!this.pool||this.pool.disposed)this.pool=new Pool(this,this.shadowRoot.querySelector('canvas'));
    this.shadowRoot.querySelector('slot').onslotchange=()=>this.refresh();
  }
  disconnectedCallback(){this.pool?.dispose()}
  static get observedAttributes(){return ['palette']}
  attributeChangedCallback(n,old,v){if(n==='palette'&&this.pool)this.pool.setPalette(v)}
  get palette(){return this.pool?.palette||'rose'}
  set palette(v){if(colorMap[v])this.setAttribute('palette',v)}
  set brightness(v){this.pool.setLight(v)}
  get brightness(){return Math.round((this.pool.target-.22)/.0097)}
  get motion(){return this.pool.moving}
  set motion(v){this.pool.setMotion(v)}
  get audio(){return this.pool.sounds}
  set audio(v){this.pool.sounds=!!v}
  redraw(){this.pool?.wake()}
  refresh(){this.pool?.resize()}
}
class Glass extends HTMLElement{
  constructor(){
    super();
    this.attachShadow({mode:'open'});
    if(styleSheet)this.shadowRoot.adoptedStyleSheets=[styleSheet];
    this.light=freshLight();
  }
  connectedCallback(){
    if(this.active)return;
    this.active=true;
    this.group=this.closest('ag-stage');
    if(!this._built){
      this._built=true;
      this.shadowRoot.innerHTML=(styleSheet?'':'<style>'+uiStyles+'</style>')+'<canvas class="glassSkin" aria-hidden="true" hidden></canvas><div class="skin" aria-hidden="true"></div><div class="face"></div>';
      this.face=this.$('.face');
      this.face.inert=this.hasAttribute('disabled');
      this.make();
      const point=e=>{
        const b=this.getBoundingClientRect(),m=this.light;
        m.tx=e.clientX-b.left;m.ty=e.clientY-b.top;
        if(m.z<.01){m.x=m.tx;m.y=m.ty}
        m.tz=this.pool.moving?1:.26;
        this.redraw();
      };
      this.addEventListener('pointermove',point);
      this.addEventListener('pointerenter',point);
      const dark=()=>{this.light.tz=0;this.redraw()};
      this.addEventListener('pointerleave',dark);
      this.addEventListener('pointercancel',dark);
      this.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')dark()});
      this.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        point(e);
        const m=this.light;
        m.rx=m.tx;m.ry=m.ty;m.age=this.pool.moving?0:1;
        this.redraw();
      });
      this.shadowRoot.addEventListener('click',e=>{
        if(this.pool?.sounds && !this.silent && e.target.closest('button')) this.chime();
      });
    }
    const local=this.$('.glassSkin');
    local.hidden=!!this.group;
    if(this.group&&!this.group.pool)this.group.connectedCallback();
    this.pool=this.group?.pool||new Pool(this,local);
    this.pool.add(this);
    this.onConnect?.();
  }
  disconnectedCallback(){
    this.active=false;this.pool?.drop(this);
    if(!this.group)this.pool?.dispose();
    this.onDisconnect?.();
  }
  static get observedAttributes(){return ['value','palette','disabled']}
  attributeChangedCallback(n,old,v){
    if(!this._built||old===v)return;
    if(n==='value')this.value=v;
    if(n==='palette'&&!this.group)this.pool?.setPalette(v);
    if(n==='disabled')this.face.inert=v!==null;
  }
  $(q){return this.shadowRoot.querySelector(q)}
  $$(q){return Array.from(this.shadowRoot.querySelectorAll(q))}
  redraw(){this.pool?.wake()}
  get value(){return this._value}
  set value(v){this._value=v;this.sync?.();this.redraw()}
  get palette(){return this.pool?.palette||this.getAttribute('palette')||'rose'}
  set palette(v){if(this.group)this.group.palette=v;else if(colorMap[v])this.setAttribute('palette',v)}
  chime(i=0){if(this.pool?.sounds)earcon(i)}
  emit(type='change',detail={}){
    this.dispatchEvent(new CustomEvent(type,{bubbles:true,composed:true,detail:{value:this.value,...detail}}));
    this.redraw();
  }
  press(v,meta={}){
    const last=this.value;
    this.value=v;
    if(last!==this.value)this.emit('change',meta);
  }
  readItems(fallback){
    const raw=this.getAttribute('options');
    const list=raw?.split('|').map(it=>it.trim()).filter(Boolean);
    return list?.length>1?list:fallback;
  }
  arrows(el,choose,axis){
    el.addEventListener('keydown',e=>{
      const i=groupNext(e,this.index,this.items.length,axis);
      if(i>=0){
        e.preventDefault();e.stopPropagation();choose(i);this.buttons[i].focus({preventScroll:true});this.chime(i);
      }
    });
  }
  select(i){
    this.buttons.forEach((b,k)=>{
      b.setAttribute('aria-checked',String(i===k));b.tabIndex=i===k?0:-1;
    });
    this.face.style.setProperty('--i',i);
  }
}

class Field extends Glass {
  make(){
    this.round=.5;this.phase=2.18;this.strength=.45;this.speed=1.21;
    const placeholder=esc(this.getAttribute('placeholder')||'添加一件待办');
    this.face.innerHTML='<form class="add" autocomplete="off">'+icon('pencil',21)+
    '<input type="text" maxlength="64" aria-label="'+placeholder+'" placeholder="'+placeholder+'" enterkeyhint="done"><button type="submit" aria-label="添加">'+icon('add')+'</button></form>';
    this.input=this.$('input');
    this._value=this._value??this.getAttribute('value')??'';this.sync();
    this.input.addEventListener('input',e=>{e.stopPropagation();this._value=this.input.value;this.emit('input')});
    this.input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.value='';this.input.blur()}});
    this.$('form').onsubmit=e=>{
      e.preventDefault();e.stopPropagation();const value=this.input.value.trim();
      if(!value){this.input.focus();return}
      this._value=value;this.emit('submit');this.chime(3);
      animate(this.$('button'),[{rotate:'0deg'},{rotate:'90deg'}],320);
    };
  }
  sync(){this._value=String(this._value??'').slice(0,64);this.input.value=this._value}
}

const components={'ag-stage':Gallery,'ag-input':Field};
for(const [tag,klass] of Object.entries(components)){
  if(!customElements.get(tag))customElements.define(tag,klass);
}
const existing=window.Afterglow||{};
window.Afterglow=Object.freeze({...existing,palettes,colorMap,icon,components:Object.assign({},existing.components||{},components)});
})();
