import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '../base.css';
import './app.css';
import { createScene } from './scene.js';

const $=i=>document.getElementById(i),cv=$('cv'),R=Math.PI/180,YAW=.07;
const MULT=[.64,.8,1,1.25,1.5625],HEAD=.13,PEN=.4,CAP=4;
const SET=[[6,14],[9,10],[11,18],[13,12],[15,16],[18,11],[21,15],[24,12],[27,17],[31,13]];
let yaw=0,pitch=0,mode='idle',mul=1,bot=null,plan=[],bi=0,queue=[],trials=[],turned=0,streak=0,muted=false,S=null,scale=1,hist=[],base=null,last=null,ac=null,prev=performance.now(),spawnAt=0,kills=0;
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const shuffle=a=>{a=[...a];for(let i=a.length;i-->1;){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const fmt=s=>s.toFixed(3).replace(/0$/,'');
const cfg=()=>({sens:+$('sens').value,dpi:+$('dpi').value,len:+$('len').value});
const cm=(s,d)=>360/(YAW*s*d)*2.54;
const ok=()=>{const c=cfg();return c.sens>=.02&&c.sens<=5&&c.dpi>=100&&c.dpi<=32000};
function fields(){const c=cfg();if(ok()){$('cm').textContent=cm(c.sens,c.dpi).toFixed(1)+' cm/360';$('edpi').textContent='eDPI '+Math.round(c.sens*c.dpi);save('sf-cfg',c);say('')}else{$('cm').textContent='–';$('edpi').textContent=''}}
function card(t,p,a,b){$('card').hidden=!t;if(!t)return;$('ct').textContent=t;$('cp').textContent=p;$('go').textContent=a||'';$('go').hidden=!a;$('go2').textContent=b||'';$('go2').hidden=!b}
function tone(f,d,vol=.12,type='triangle',to=f,wait=0){const t=ac.currentTime+wait,o=ac.createOscillator(),v=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+d);v.gain.setValueAtTime(vol,t);v.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(v).connect(ac.destination);o.start(t);o.stop(t+d)}
let noise=null;
function sound(kind){if(muted)return;try{ac??=new AudioContext();
  if(!noise){noise=ac.createBuffer(1,ac.sampleRate*.2,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*(1-i/d.length)**3}
  const n=ac.createBufferSource(),f=ac.createBiquadFilter(),v=ac.createGain();n.buffer=noise;f.type='lowpass';f.frequency.value=2600;v.gain.value=.2;n.connect(f).connect(v).connect(ac.destination);n.start();tone(170,.11,.24,'sine',48);
  if(kind==='head'){const b=880*2**(Math.min(streak-1,7)/12);tone(b,.16,.13,'triangle',b,.02);tone(b*1.5,.26,.1,'sine',b*1.5,.05)}
  if(kind==='body')tone(330,.07,.12,'square',200)}catch{}}

// pointer lock, raw input where the browser offers it
async function lock(){
  scrollTo(0,0);$('res').hidden=true;
  try{if(!document.fullscreenElement)await $('stage').requestFullscreen()}catch{}
  // Chrome refuses a new lock for about a second after Esc, so wait and ask again
  const ask=async()=>{try{await cv.requestPointerLock({unadjustedMovement:true})}catch{await cv.requestPointerLock()}};
  try{await ask()}
  catch{await new Promise(r=>setTimeout(r,1400));try{await ask()}catch{if(mode==='idle')say('The browser didn\u2019t release the mouse yet. Wait a second, then try again.');else card('The browser didn\u2019t release the mouse yet','Wait a second, then try again.','Try again');return false}}
  return true}
const locked=()=>document.pointerLockElement===cv;

const say=t=>{$('err').textContent=t;$('err').hidden=!t};
const fsOut=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})};
function screen(m){mode=m;$('stage').dataset.mode=m;$('lobby').hidden=m!=='idle';S?.lineup(m==='idle'?SHOW:null);if(m!=='test'&&m!=='practice'){bot=null;S?.bot(null)}}
function idle(){screen('idle');mul=1;yaw=pitch=streak=0;card()}
function check(){if(ok()){say('');return true}$('res').hidden=true;say('Enter a sens between 0.02 and 5 and a DPI between 100 and 32000.');$('sens').focus();return false}
async function start(){if(!check())return;base=cfg();trials=[];bi=0;plan=[];
  for(let r=0;r<base.len;r++){let o;do o=shuffle([0,1,2,3,4]);while(plan.length&&o[0]===plan.at(-1));plan.push(...o)}
  if(await lock())ready()}
async function practice(m=1){if(!check())return;base=cfg();if(await lock()){screen('practice');mul=m;turned=0;kills=streak=0;card();spawnAt=performance.now()+300;queue=[]}}
function ready(){screen('ready');mul=MULT[plan[bi]];streak=0;yaw=pitch=0;card(`Round ${bi+1} of ${plan.length}`,'Swipe around to feel the speed, then click to begin. The first two dummies are warm-up.')}
function begin(){screen('test');card();queue=[[14,12,1],[20,14,1],...shuffle(SET)];trials=trials.filter(t=>t.b!==bi);spawnAt=performance.now()+500}
function spawn(){
  if(!queue.length){if(mode==='practice')queue=shuffle(SET);else{bi++;if(bi<plan.length)ready();else done();return}}
  const [o,d,w]=queue.shift(),side=Math.random()<.5?-1:1,h=(Math.random()-.5)*1.1,a=yaw+side*o*R,tp=Math.atan2(h,d);
  bot={a,d,h,w,t0:performance.now(),miss:0,y0:yaw,p0:pitch,dy:a-yaw,dp:tp-pitch,peak:0,pp:0,flick:null};S.bot(bot)}
const cam=(x,y,z)=>{const c=Math.cos(yaw),s=Math.sin(yaw),X=x*c-z*s,Z=x*s+z*c,C=Math.cos(pitch),S=Math.sin(pitch);return[X,y*C-Z*S,y*S+Z*C]};
const headCam=b=>cam(Math.sin(b.a)*b.d,b.h,Math.cos(b.a)*b.d);
const prog=b=>((yaw-b.y0)*b.dy+(pitch-b.p0)*b.dp)/(b.dy**2+b.dp**2);
function fire(){
  if(!bot){S.shoot();sound();return}
  const [x,y,z]=headCam(bot),t=(performance.now()-bot.t0)/1000;
  if(z>0&&Math.hypot(x,y)<=HEAD){streak++;S.shoot(bot.d);sound('head');mark('head');pop(t);end(t)}
  else{const body=z>0&&Math.abs(x)<.28&&y>0&&y<1.55;bot.miss++;streak=0;S.shoot(body?bot.d:null,body);sound(body?'body':'');if(body)mark('body')}}
function mark(k){const m=$('hit');m.className=k;m.getAnimations().forEach(a=>a.cancel());m.animate([{opacity:1,transform:'scale(.7)'},{opacity:1,transform:'scale(1)',offset:.3},{opacity:0,transform:'scale(1.1)'}],{duration:240})}
function pop(t){const e=$('time');e.textContent=t.toFixed(2)+' s';e.getAnimations().forEach(a=>a.cancel());e.animate([{opacity:1},{opacity:1,offset:.6},{opacity:0}],{duration:800})}
function end(t){
  if(mode==='test'&&!bot.w)trials.push({b:bi,k:plan[bi],first:bot.miss===0&&t<CAP,eff:Math.min(CAP,t+PEN*bot.miss),flick:bot.flick});
  if(t<CAP){kills++;S.kill(bot)}else streak=0;bot=null;S.bot(null);spawnAt=performance.now()+260}
function done(){document.exitPointerLock();idle();finish(trials,base,true);$('res').hidden=false;$('res').scrollTop=0;$('again').focus({preventScroll:true})}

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
   :edge?`You kept getting faster towards ${peak>b.sens?'higher':'lower'} sens, up to the edge of the test. Set ${fmt(peak)} as your sens and run it again.`
   :`Headshots came about ${Math.round(gain*100)}% faster here than at ${fmt(b.sens)}. Your best sens is probably somewhere from ${rng}. Give it a week before judging it, since a new sens feels off at first.`;
  const mt=by.map(a=>mean(a.map(t=>t.eff))),bk=mt.indexOf(Math.min(...mt));
  $('rows').innerHTML=by.map((a,k)=>{const fl=a.map(t=>t.flick).filter(x=>x!=null).sort((p,q)=>p-q),m=fl.length?fl[fl.length>>1]:null,d=m==null?0:Math.round((m-1)*100);
    return `<tr${k===bk?' class="best"':''}><td>${fmt(b.sens*MULT[k])}${k===2?' (yours)':''}</td><td>${Math.round(mean(a.map(t=>+t.first))*100)}%</td><td>${mt[k].toFixed(2)} s</td><td>${m==null?'–':Math.abs(d)<4?'On target':Math.abs(d)+'% '+(d>0?'past':'short')}</td></tr>`}).join('');
  $('lastbtn').hidden=false;$('lastval').textContent=few?'':fmt(pick);plot=()=>drawPlot(b,mt,F,few?null:pick,X);plot();
  if(store&&!few){save('sf-last',{tr,b});hist.unshift({at:Date.now(),e:peak*b.dpi,dpi:b.dpi});hist=hist.slice(0,20);save('sf-hist',hist);runs()}}
let plot=()=>{};
function drawPlot(b,mt,F,pick,X){const s=$('plot'),w=s.clientWidth,h=300;if(!w)return;s.setAttribute('viewBox',`0 0 ${w} ${h}`);
  const cur=Array.from({length:41},(_,i)=>X[0]+(X[4]-X[0])*i/40),ys=[...mt,...cur.map(F.f)],a=Math.min(...ys),z=Math.max(...ys),q=(z-a||1);
  const px=x=>44+(x-X[0])/(X[4]-X[0])*(w-88),py=y=>50+(z-y)/q*(h-120),p=Math.log2((pick??b.sens)/b.sens),pxp=px(p);
  s.innerHTML=(pick==null?'':`<line x1="${pxp}" x2="${pxp}" y1="26" y2="${h-34}" stroke="#ffc83d" stroke-width="3"/><text x="${Math.max(40,Math.min(w-40,pxp))}" y="18" text-anchor="middle" class="u">Use ${fmt(pick)}</text>`)+`<path d="M${cur.map(x=>px(x).toFixed(1)+' '+py(F.f(x)).toFixed(1)).join('L')}" fill="none" stroke="#5c6066" stroke-width="3"/>`+
  mt.map((y,k)=>`<circle cx="${px(X[k])}" cy="${py(y)}" r="7" fill="#f7f8f8"/><text x="${px(X[k])}" y="${py(y)+(py(y)>h/2?26:-15)}" text-anchor="middle" class="v">${y.toFixed(2)}</text><text x="${px(X[k])}" y="${h-10}" text-anchor="middle">${fmt(b.sens*MULT[k])}</text>`).join('')}
function runs(){const d=cfg().dpi||800;$('clr').hidden=!hist.length;
  $('hist').innerHTML=hist.length?hist.map(r=>`<div><span>${new Date(r.at).toLocaleDateString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</span><b>${fmt(r.e/d)}</b></div>`).join('')+(hist.length>1?`<div class="avg"><span>Average at ${d} DPI</span><b>${fmt(Math.exp(mean(hist.map(r=>Math.log(r.e))))/d)}</b></div>`:''):'<p>The fastest point from each test is saved here, in this browser, so you can average a few days.</p>'}
function scaleNote(){$('scale').textContent=scale===1?'':`Turn correction in use: ×${scale.toFixed(3)}. Press X in practice to reset it.`}

const SHOW=[{a:.1,d:9.5,h:.3},{a:.3,d:5.2,h:.02},{a:.56,d:7.6,h:.18},{a:.47,d:14,h:.5}];
const put=(i,t)=>{const e=$(i);if(e.textContent!==t)e.textContent=t};
function frame(now){const dt=Math.max(1,now-prev);prev=now;
  if((mode==='test'||mode==='practice')&&locked()){
    if(!bot&&now>=spawnAt)spawn();
    if(bot){const p=prog(bot),v=(p-bot.pp)/dt;bot.pp=p;bot.peak=Math.max(bot.peak,v);if(bot.flick==null&&p>.4&&v<bot.peak*.15)bot.flick=p;
      if(mode==='test'&&performance.now()-bot.t0>CAP*1000)end(CAP)}}
  S.render(dt/1000,yaw,pitch,mode!=='idle',mode==='test'||mode==='practice',now);
  const t=mode==='test'||mode==='ready'||mode==='paused',p=mode==='practice';
  put('hl',t?`Round ${bi+1} of ${plan.length}`:p?`Practice at ${fmt(base.sens*mul)}`:'');
  put('hr',mode==='test'?`${queue.length+(bot?1:0)} left`:p?`Turned ${Math.abs(turned/R).toFixed(0)}°`:'');
  put('hs',p?'R resets the turn, C sets it as 360°':'');
  put('streak',(mode==='test'||p)&&streak>1?`${streak} in a row`:'');
  if(t){const left=mode==='test'?1-(queue.length+(bot?1:0))/(SET.length+2):0;$('fill').style.transform=`scaleX(${(bi+left)/plan.length})`}
  requestAnimationFrame(frame)}

document.addEventListener('mousemove',e=>{if(!locked())return;const k=YAW*base.sens*mul*scale*R;yaw+=e.movementX*k;turned+=e.movementX*k;pitch=Math.max(-1.5,Math.min(1.5,pitch-e.movementY*k))});
document.addEventListener('mousedown',e=>{if(!locked()||e.button)return;if(mode==='ready')begin();else if(mode==='test'||mode==='practice')fire()});
document.addEventListener('keydown',e=>{if(mode!=='practice'||!locked())return;const k=e.key.toLowerCase(),d=Math.abs(turned/R);
  if(k==='r')turned=0;if(k==='x')scale=1;if(k==='c'&&d>90&&d<1440){scale*=360/d;turned=0}if(k==='x'||k==='c'){save('sf-scale',scale);scaleNote()}});
document.addEventListener('pointerlockchange',()=>{if(locked())return;if(mode==='test'||mode==='ready'){screen('paused');card('Paused',`Round ${bi+1} will start over.`,'Resume','Quit test')}else if(mode==='practice')idle()});
$('go').onclick=async()=>{if(await lock())ready()};
$('go2').onclick=idle;
$('start').onclick=$('again').onclick=start;$('prac').onclick=()=>practice();
$('back').onclick=()=>{$('res').hidden=true;$('start').focus({preventScroll:true})};
$('lastbtn').onclick=()=>{$('res').hidden=false;$('res').scrollTop=0;$('back').focus({preventScroll:true})};
$('full').onclick=()=>document.fullscreenElement?fsOut():$('stage').requestFullscreen().catch(()=>{});
document.addEventListener('fullscreenchange',()=>{$('full').textContent=document.fullscreenElement?'Exit full screen':'Full screen'});
$('snd').onclick=()=>{muted=!muted;save('sf-mute',muted);sndLabel()};const sndLabel=()=>$('snd').textContent=muted?'Sound off':'Sound on';
$('tryit').onclick=()=>{$('dpi').value=last.b.dpi;fields();if(check())practice(last.pick/cfg().sens)};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(fmt(last.pick));$('copy').textContent='Copied'}catch{$('copy').textContent='Copy blocked, use '+fmt(last.pick)}setTimeout(()=>$('copy').textContent='Copy sens',1800)};
$('clr').onclick=()=>{hist=[];save('sf-hist',hist);runs()};
for(const i of['sens','dpi','len'])$(i).addEventListener('input',()=>{fields();runs()});
new ResizeObserver(()=>S?.resize()).observe(cv);const rp=new ResizeObserver(()=>plot());rp.observe($('plot'));
function boot(){const c=load('sf-cfg',null);if(c)for(const k of['sens','dpi','len'])if(c[k])$(k).value=c[k];
  scale=+load('sf-scale',1)||1;hist=load('sf-hist',[]);muted=load('sf-mute',false);sndLabel();fields();runs();scaleNote();
  if(!matchMedia('(any-pointer:fine)').matches){$('start').hidden=$('prac').hidden=true;$('touch').hidden=false}
  const l=load('sf-last',null);if(l)try{finish(l.tr,l.b,false)}catch{}
  try{S=createScene(cv,HEAD)}catch{idle();$('start').disabled=$('prac').disabled=true;say('The range needs WebGL. Turn on hardware acceleration in your browser settings, then reload.');return}
  S.resize();idle();requestAnimationFrame(frame)}
// the wall and floor markings are painted once, so wait for their font first
Promise.race([document.fonts.load('600 62px "Barlow Condensed"'),new Promise(r=>setTimeout(r,1500))]).finally(boot);
if(import.meta.env.DEV)window.__hs={get s(){return{mode,bot,bi,plan,trials,locked:locked()}},aim(){yaw=bot.a;pitch=Math.atan2(bot.h,bot.d)},look(y,p){yaw=y;pitch=p}};
