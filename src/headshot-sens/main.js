import '@fontsource-variable/inter';
import '../base.css';
import './app.css';

const $=i=>document.getElementById(i),cv=$('cv'),g=cv.getContext('2d'),R=Math.PI/180,YAW=.07,VF=70.53;
const MULT=[.64,.8,1,1.25,1.5625],HEAD=.13,PEN=.4,CAP=4;
const SET=[[6,14],[9,10],[11,18],[13,12],[15,16],[18,11],[21,15],[24,12],[27,17],[31,13]];
let yaw=0,pitch=0,mode='idle',mul=1,bot=null,plan=[],bi=0,queue=[],trials=[],shot=null,flash=0,turned=0,W=0,H=0,scale=1,hist=[],base=null,last=null,ac=null,prev=performance.now(),spawnAt=0,kills=0;
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const shuffle=a=>{a=[...a];for(let i=a.length;i-->1;){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const fmt=s=>s.toFixed(3).replace(/0$/,'');
const cfg=()=>({sens:+$('sens').value,dpi:+$('dpi').value,len:+$('len').value});
const cm=(s,d)=>360/(YAW*s*d)*2.54;
const ok=()=>{const c=cfg();return c.sens>=.02&&c.sens<=5&&c.dpi>=100&&c.dpi<=32000};
function fields(){const c=cfg();if(ok()){$('cm').textContent=cm(c.sens,c.dpi).toFixed(1)+' cm/360';$('edpi').textContent='eDPI '+Math.round(c.sens*c.dpi);save('sf-cfg',c);$('err').hidden=true}else{$('cm').textContent='–';$('edpi').textContent=''}}
function card(t,p,a,b){$('card').hidden=!t;if(!t)return;$('ct').textContent=t;$('cp').textContent=p;$('go').textContent=a||'';$('go').hidden=!a;$('go2').textContent=b||'';$('go2').hidden=!b}
function beep(f,d){try{ac??=new AudioContext();const o=ac.createOscillator(),v=ac.createGain();o.frequency.value=f;o.type='triangle';v.gain.setValueAtTime(.12,ac.currentTime);v.gain.exponentialRampToValueAtTime(.001,ac.currentTime+d);o.connect(v).connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch{}}

// pointer lock, raw input where the browser offers it
async function lock(){
  try{if(!document.fullscreenElement)await $('stage').requestFullscreen()}catch{}
  // Chrome refuses a new lock for about a second after Esc, so wait and ask again
  const ask=async()=>{try{await cv.requestPointerLock({unadjustedMovement:true})}catch{await cv.requestPointerLock()}};
  try{await ask()}
  catch{await new Promise(r=>setTimeout(r,1400));try{await ask()}catch{card('The browser didn\u2019t release the mouse yet','Wait a second, then try again.','Try again');return false}}
  return true}
const locked=()=>document.pointerLockElement===cv;

function idle(){mode='idle';bot=null;mul=1;yaw=pitch=0;
  if(!matchMedia('(any-pointer:fine)').matches)card('Open this on your PC','The test needs your real mouse. Set your sens and DPI there, then start.');
  else card('Ready when you are','Click to fire, Esc to stop. You won\u2019t see which sens you\u2019re on until the end.','Start test','Practice')}
function check(){if(ok())return true;$('err').textContent='Enter a sens between 0.02 and 5 and a DPI between 100 and 32000.';$('err').hidden=false;$('sens').focus();return false}
async function start(){if(!check())return;base=cfg();trials=[];bi=0;plan=[];
  for(let r=0;r<base.len;r++){let o;do o=shuffle([0,1,2,3,4]);while(plan.length&&o[0]===plan.at(-1));plan.push(...o)}
  if(await lock())ready()}
async function practice(m=1){if(!check())return;base=cfg();if(await lock()){mode='practice';mul=m;turned=0;kills=0;card();spawnAt=performance.now()+300;queue=[]}}
function ready(){mode='ready';mul=MULT[plan[bi]];bot=null;yaw=pitch=0;card(`Round ${bi+1} of ${plan.length}`,'Swipe around to feel the speed, then click to begin. The first two dummies are warm-up.')}
function begin(){mode='test';card();queue=[[14,12,1],[20,14,1],...shuffle(SET)];trials=trials.filter(t=>t.b!==bi);spawnAt=performance.now()+500}
function spawn(){
  if(!queue.length){if(mode==='practice')queue=shuffle(SET);else{bi++;if(bi<plan.length)ready();else done();return}}
  const [o,d,w]=queue.shift(),side=Math.random()<.5?-1:1,h=(Math.random()-.5)*1.1,a=yaw+side*o*R,tp=Math.atan2(h,d);
  bot={a,d,h,w,t0:performance.now(),miss:0,y0:yaw,p0:pitch,dy:a-yaw,dp:tp-pitch,peak:0,pp:0,flick:null}}
const cam=(x,y,z)=>{const c=Math.cos(yaw),s=Math.sin(yaw),X=x*c-z*s,Z=x*s+z*c,C=Math.cos(pitch),S=Math.sin(pitch);return[X,y*C-Z*S,y*S+Z*C]};
const headCam=b=>cam(Math.sin(b.a)*b.d,b.h,Math.cos(b.a)*b.d);
const prog=b=>((yaw-b.y0)*b.dy+(pitch-b.p0)*b.dp)/(b.dy**2+b.dp**2);
function fire(){
  flash=performance.now();if(!bot){beep(160,.05);return}
  const [x,y,z]=headCam(bot),t=(performance.now()-bot.t0)/1000;
  if(z>0&&Math.hypot(x,y)<=HEAD){beep(1250,.12);end(t)}
  else{bot.miss++;beep(z>0&&Math.abs(x)<.28&&y>0&&y<1.55?420:160,.06)}}
function end(t){
  if(mode==='test'&&!bot.w)trials.push({b:bi,k:plan[bi],first:bot.miss===0&&t<CAP,eff:Math.min(CAP,t+PEN*bot.miss),flick:bot.flick});
  if(t<CAP)kills++;shot={...bot,at:performance.now()};bot=null;spawnAt=performance.now()+260}
function done(){document.exitPointerLock();if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});idle();finish(trials,base,true);$('res').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}

// analysis: least-squares curve of time against log2(sens multiplier)
function fit(pts){let s=[0,0,0,0,0],t=[0,0,0];for(const[x,y]of pts){let p=1;for(let i=0;i<5;i++){s[i]+=p;if(i<3)t[i]+=p*y;p*=x}}
  const m=[[s[0],s[1],s[2],t[0]],[s[1],s[2],s[3],t[1]],[s[2],s[3],s[4],t[2]]];
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)if(j!==i){const f=m[j][i]/m[i][i];for(let k=i;k<4;k++)m[j][k]-=f*m[i][k]}
  const c=m.map((r,i)=>r[3]/r[i]),f=x=>c[0]+c[1]*x+c[2]*x*x,L=Math.log2(MULT[4]);
  const v=c[2]>1e-6?Math.max(-L,Math.min(L,-c[1]/(2*c[2]))):f(-L)<f(L)?-L:L;return{f,v}}
function finish(tr,b,store){
  const by=MULT.map((_,k)=>tr.filter(t=>t.k===k)),X=MULT.map(Math.log2),pts=tr.map(t=>[X[t.k],t.eff]),F=fit(pts),boot=[];
  for(let i=0;i<500;i++)boot.push(fit(by.flatMap((a,k)=>a.map(()=>[X[k],a[Math.random()*a.length|0].eff]))).v);
  boot.sort((p,q)=>p-q);const lo=boot[50],hi=boot[449],gain=1-F.f(F.v)/F.f(0),stay=(lo<=0&&hi>=0)||gain<.02,edge=!stay&&Math.abs(F.v)>.6;
  const peak=b.sens*2**F.v,pick=stay?b.sens:peak;last={pick,b};
  const few=tr.filter(t=>t.eff<CAP).length<tr.length/2;$('copy').hidden=$('tryit').hidden=few;
  $('rh').textContent=few?'Not enough headshots to tell':stay?'Keep your current sens':edge?'Your best sens may be further out':'Your headshot sens';
  $('num').textContent=few?'–':fmt(pick);const info=s=>`eDPI ${Math.round(s*b.dpi)}, ${cm(s,b.dpi).toFixed(1)} cm/360`;$('cur').textContent=fmt(b.sens);$('cursub').textContent=info(b.sens);$('sub').textContent=few?'':info(pick);
  const rng=`${fmt(b.sens*2**lo)} to ${fmt(b.sens*2**hi)}`;
  $('why').textContent=few?'More than half the dummies timed out or took too many shots. Warm up in practice, then run the test again.':stay?`Your fastest point was ${fmt(peak)}, but the difference from ${fmt(b.sens)} is too small to trust. Your best sens is probably somewhere from ${rng}.`
   :edge?`You kept getting faster towards ${peak>b.sens?'higher':'lower'} sens, up to the edge of the test. Set ${fmt(peak)} as your sens above and run it again.`
   :`Headshots came about ${Math.round(gain*100)}% faster here than at ${fmt(b.sens)}. Your best sens is probably somewhere from ${rng}. Give it a week before judging it, since a new sens feels off at first.`;
  const mt=by.map(a=>mean(a.map(t=>t.eff))),bk=mt.indexOf(Math.min(...mt));
  $('rows').innerHTML=by.map((a,k)=>{const fl=a.map(t=>t.flick).filter(x=>x!=null).sort((p,q)=>p-q),m=fl.length?fl[fl.length>>1]:null,d=m==null?0:Math.round((m-1)*100);
    return `<tr${k===bk?' class="best"':''}><td>${fmt(b.sens*MULT[k])}${k===2?' (yours)':''}</td><td>${Math.round(mean(a.map(t=>+t.first))*100)}%</td><td>${mt[k].toFixed(2)} s</td><td>${m==null?'–':Math.abs(d)<4?'On target':Math.abs(d)+'% '+(d>0?'past':'short')}</td></tr>`}).join('');
  $('res').hidden=false;plot=()=>drawPlot(b,mt,F,few?null:pick,X);plot();
  if(store&&!few){save('sf-last',{tr,b});hist.unshift({at:Date.now(),e:peak*b.dpi,dpi:b.dpi});hist=hist.slice(0,20);save('sf-hist',hist);runs()}}
let plot=()=>{};
function drawPlot(b,mt,F,pick,X){const s=$('plot'),w=s.clientWidth,h=300;if(!w)return;s.setAttribute('viewBox',`0 0 ${w} ${h}`);
  const cur=Array.from({length:41},(_,i)=>X[0]+(X[4]-X[0])*i/40),ys=[...mt,...cur.map(F.f)],a=Math.min(...ys),z=Math.max(...ys),q=(z-a||1);
  const px=x=>44+(x-X[0])/(X[4]-X[0])*(w-88),py=y=>50+(z-y)/q*(h-120),p=Math.log2((pick??b.sens)/b.sens),pxp=px(p);
  s.innerHTML=(pick==null?'':`<line x1="${pxp}" x2="${pxp}" y1="26" y2="${h-34}" stroke="#7c89f9" stroke-width="3"/><text x="${Math.max(40,Math.min(w-40,pxp))}" y="18" text-anchor="middle" class="u">Use ${fmt(pick)}</text>`)+`<path d="M${cur.map(x=>px(x).toFixed(1)+' '+py(F.f(x)).toFixed(1)).join('L')}" fill="none" stroke="#5c6066" stroke-width="3"/>`+
  mt.map((y,k)=>`<circle cx="${px(X[k])}" cy="${py(y)}" r="7" fill="#f7f8f8"/><text x="${px(X[k])}" y="${py(y)+(py(y)>h/2?26:-15)}" text-anchor="middle" class="v">${y.toFixed(2)}</text><text x="${px(X[k])}" y="${h-10}" text-anchor="middle">${fmt(b.sens*MULT[k])}</text>`).join('')}
function runs(){const d=cfg().dpi||800;$('clr').hidden=!hist.length;
  $('hist').innerHTML=hist.length?hist.map(r=>`<div><span>${new Date(r.at).toLocaleDateString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</span><b>${fmt(r.e/d)}</b></div>`).join('')+(hist.length>1?`<div class="avg"><span>Average at ${d} DPI</span><b>${fmt(Math.exp(mean(hist.map(r=>Math.log(r.e))))/d)}</b></div>`:''):'<p>The fastest point from each test is saved here, in this browser, so you can average a few days.</p>'}
function scaleNote(){$('scale').textContent=scale===1?'':`Turn correction in use: ×${scale.toFixed(3)}. Press X in practice to reset it.`}

// drawing
function size(){const r=cv.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;g.setTransform(d,0,0,d,0,0)}
function poly(ps,col){let o=[];const N=.1;for(let i=0;i<ps.length;i++){const a=ps[i],b=ps[(i+1)%ps.length];if(a[2]>N)o.push(a);if((a[2]>N)!==(b[2]>N)){const t=(N-a[2])/(b[2]-a[2]);o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,N])}}
  if(o.length<3)return;const f=H/2/Math.tan(VF/2*R);g.beginPath();for(const[x,y,z]of o)g.lineTo(W/2+x/z*f,H/2-y/z*f);g.closePath();g.fillStyle=col;g.fill()}
const FL=-1.65,SEG=24;
function room(){
  g.fillStyle='#0c0d10';g.fillRect(0,0,W,H);
  for(let i=0;i<SEG;i++){const a=i/SEG*2*Math.PI,b=(i+1)/SEG*2*Math.PI,m=(a+b)/2,P=(t,r,y)=>cam(Math.sin(t)*r,y,Math.cos(t)*r);
    poly([P(a,1e-3,FL),P(a,30,FL),P(b,30,FL)],i%2?'#1c1e24':'#1f2128');
    poly([P(a,30,FL),P(b,30,FL),P(b,30,3.4),P(a,30,3.4)],i%2?'#15161b':'#121318');
    poly([P(a,30,3.4),P(b,30,3.4),P(b,30,3.9),P(a,30,3.9)],'#343b78');
    poly([P(a,30,3.9),P(b,30,3.9),P(b,30,9),P(a,30,9)],i%2?'#101116':'#0e0f13');
    poly([P(m-.03,29,FL),P(m+.03,29,FL),P(m+.03,29,7),P(m-.03,29,7)],'#1d1f27')}
  for(const r of[10,20])for(let i=0;i<48;i++){const a=i/48*2*Math.PI,b=a+2*Math.PI/48,P=(t,q)=>cam(Math.sin(t)*q,FL,Math.cos(t)*q);poly([P(a,r),P(b,r),P(b,r+.18),P(a,r+.18)],'#353846')}}
function dummy(b,al=1){const x=Math.sin(b.a)*b.d,z=Math.cos(b.a)*b.d,ux=Math.cos(b.a),uz=-Math.sin(b.a),P=(u,v)=>cam(x+ux*u,b.h+v,z+uz*u),q=(l,r,t,o,c)=>poly([P(-l,t),P(l,t),P(r,o),P(-r,o)],c);
  g.globalAlpha=al;const foot=-1.62;
  if(b.h+foot>FL)poly([P(-.6,foot),P(.6,foot),P(.6,FL-b.h),P(-.6,FL-b.h)],'#30333f');
  poly([P(-.2,-.8),P(-.02,-.8),P(-.05,foot),P(-.24,foot)],'#7d828e');poly([P(.02,-.8),P(.2,-.8),P(.24,foot),P(.05,foot)],'#7d828e');
  poly([P(-.3,-.24),P(-.2,-.24),P(-.28,-.88),P(-.38,-.88)],'#9a9fab');poly([P(.2,-.24),P(.3,-.24),P(.38,-.88),P(.28,-.88)],'#9a9fab');
  q(.28,.2,-.2,-.84,'#b9bdc7');q(.12,.09,-.32,-.6,'#3a3d49');q(.05,.05,-.1,-.21,'#7d828e');
  const h=P(0,0);if(h[2]>.1){const f=H/2/Math.tan(VF/2*R),X=W/2+h[0]/h[2]*f,Y=H/2-h[1]/h[2]*f,r=HEAD/h[2]*f;g.beginPath();g.arc(X,Y,r,0,7);g.fillStyle='#8b97ff';g.fill();g.fillStyle='#14173a';g.fillRect(X-r*.62,Y-r*.22,r*1.24,r*.36)}
  g.globalAlpha=1}
const SHOW=[{a:-.62,d:8,h:.1},{a:-.2,d:13,h:.25},{a:.24,d:6,h:0},{a:.72,d:10,h:.35}];
function frame(now){const dt=Math.max(1,now-prev);prev=now;
  if((mode==='test'||mode==='practice')&&locked()){
    if(!bot&&now>=spawnAt)spawn();
    if(bot){const p=prog(bot),v=(p-bot.pp)/dt;bot.pp=p;bot.peak=Math.max(bot.peak,v);if(bot.flick==null&&p>.4&&v<bot.peak*.15)bot.flick=p;
      if(mode==='test'&&performance.now()-bot.t0>CAP*1000)end(CAP)}}
  room();if(mode==='idle')SHOW.forEach(b=>dummy(b));
  if(shot&&now-shot.at<160)dummy(shot,1-Math.max(0,now-shot.at)/160);if(bot)dummy(bot);
  const c=now-flash<70?'#7c89f9':'#ffffff',gap=now-flash<70?5:3;g.fillStyle=c;if(mode!=='idle')for(const[x,y,w,h]of[[-gap-6,-1,6,2],[gap,-1,6,2],[-1,-gap-6,2,6],[-1,gap,2,6]])g.fillRect(W/2+x,H/2+y,w,h);
  $('hl').textContent=mode==='test'?`Round ${bi+1} of ${plan.length}`:mode==='practice'?`Practice at ${fmt(base.sens*mul)}, ${kills} headshots`:'';
  $('hr').textContent=mode==='practice'?`Turned ${Math.abs(turned/R).toFixed(0)}° (R reset, C set as 360°)`:mode==='test'?`${queue.length+(bot?1:0)} left`:'';
  requestAnimationFrame(frame)}

document.addEventListener('mousemove',e=>{if(!locked())return;const k=YAW*base.sens*mul*scale*R;yaw+=e.movementX*k;turned+=e.movementX*k;pitch=Math.max(-1.5,Math.min(1.5,pitch-e.movementY*k))});
document.addEventListener('mousedown',e=>{if(!locked()||e.button)return;if(mode==='ready')begin();else if(mode==='test'||mode==='practice')fire()});
document.addEventListener('keydown',e=>{if(mode!=='practice'||!locked())return;const k=e.key.toLowerCase(),d=Math.abs(turned/R);
  if(k==='r')turned=0;if(k==='x')scale=1;if(k==='c'&&d>90&&d<1440){scale*=360/d;turned=0}if(k==='x'||k==='c'){save('sf-scale',scale);scaleNote()}});
document.addEventListener('pointerlockchange',()=>{if(locked())return;if(mode==='test'||mode==='ready'){mode='paused';bot=null;card('Paused',`Round ${bi+1} will start over.`,'Resume','Quit test')}else if(mode==='practice'){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});idle()}});
$('go').onclick=async()=>{if(mode==='paused'||(mode!=='idle'&&plan.length)){if(await lock())ready()}else start()};
$('go2').onclick=()=>{if(mode==='paused'){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});idle()}else practice()};
$('tryit').onclick=()=>{$('dpi').value=last.b.dpi;$('stage').scrollIntoView();if(check())practice(last.pick/cfg().sens)};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(fmt(last.pick));$('copy').textContent='Copied'}catch{$('copy').textContent='Copy blocked, use '+fmt(last.pick)}setTimeout(()=>$('copy').textContent='Copy sens',1800)};
$('clr').onclick=()=>{hist=[];save('sf-hist',hist);runs()};
for(const i of['sens','dpi','len'])$(i).addEventListener('input',()=>{fields();runs()});
const ro=new ResizeObserver(size);ro.observe(cv);const rp=new ResizeObserver(()=>plot());rp.observe($('plot'));
function boot(){const c=load('sf-cfg',null);if(c)for(const k of['sens','dpi','len'])if(c[k])$(k).value=c[k];
  scale=+load('sf-scale',1)||1;hist=load('sf-hist',[]);fields();runs();scaleNote();size();idle();const l=load('sf-last',null);if(l)try{finish(l.tr,l.b,false)}catch{}requestAnimationFrame(frame)}
boot();
