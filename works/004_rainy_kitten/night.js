import { createDouyinBridge } from '../../core/bridge-adapter.js';
import { rig } from './kitten.js';
import { Foley, rate } from './foley.js';
import { Scene, clamp, ease } from './scene.js';

const $=s=>document.querySelector(s);
const bridge=createDouyinBridge('004_rainy_kitten');
const sound=new Foley();
const fresh=()=>({act:'feed',dry:[0,0,0,0,0],elapsed:0,water:0,stamp:0,age:0});
const [data,...images]=await Promise.all([bridge.loadState(fresh()),...['door','kitten','cloth'].map(async name=>{
  const img=new Image();
  img.src='./art/'+name+'.webp';
  await img.decode();
  return img;
})]);

const s={...data,t:0,fear:0,calm:0,rub:0,flow:0,leanX:0,leanY:0,
  towelX:81,towelY:459,hold:0,lift:0,tilt:0,retreat:0,mean:0,lookX:0,lookY:0,
  pose:0,breath:0,lap:0,blink:0,quiet:0};
const scene=new Scene(images);
const cat=$('#cat');
cat.width=680;
cat.height=600;
let paintCat=rig(cat,images[1]);
cat.addEventListener('webglcontextlost',e=>e.preventDefault());
cat.addEventListener('webglcontextrestored',()=>{paintCat=rig(cat,images[1])});
const hand=$('#hands'), record=$('article');
const zones=[[143,312],[131,378],[243,332],[193,413],[259,396]];
const dist=(x,y,a,b)=>Math.hypot(x-a,y-b);
let pointer=null, lastDown=-1, lastSave=0, lastPulse=0, lastLap=-1;
let frame, prev=0, dismissed=false, tick=0;
const detail=()=>bridge.getMode()==='detail';
function snapshot(){
  return Object.fromEntries([...Object.keys(fresh()),'muted'].map(k=>[k,s[k]]));
}
function save(){
  lastSave=s.t;
  bridge.saveState(snapshot());
}
function act(name){
  s.act=name;
  s.age=0;
  pointer=null;
  s.quiet=0;
  save();
}
function enter(){
  sound.start();
  if(!detail()){
    if(s.act==='feed') { s.act='wipe'; s.age=0; }
    bridge.setMode('detail',snapshot());
  } else if(s.act==='feed') act('wipe');
  sound.hit(970,260,.28,.4,-.4);
}
function note(){
  const open=detail() && s.act==='sleep' && s.age>4.2 && !dismissed;
  if(open===!record.hidden) return;
  if(open){
    const d=new Date(s.stamp);
    $('time').textContent=d.toTimeString().slice(0,5);
    $('#duration').textContent='陪伴 '+Math.round(s.elapsed)+' 秒';
  }
  record.hidden=!open;
}
function mute(value){
  s.muted=!!value;
  sound.mute(s.muted);
  $('#volume').setAttribute('aria-pressed',String(s.muted));
  $('#volume').ariaLabel=s.muted?'开启声音':'静音';
}
mute(s.muted);
$('#volume').onclick=()=>{sound.start();mute(!s.muted);save()};
$('#enter').onclick=enter;
$('#stay').onclick=()=>{dismissed=true;note();sound.start()};
$('#again').onclick=()=>{
  Object.assign(s,fresh(),{mean:0,calm:0,lift:0,tilt:0,hold:0,retreat:0,fear:0});
  dismissed=false;
  lastDown=-1;
  lastLap=-1;
  scene.reset();
  bridge.setMode('feed',snapshot());
  note();
};
function release(){
  if(pointer && s.act==='cover' && s.lift>.66) settle();
  pointer=null;
  s.rub=0;
  s.quiet=0;
}
function settle(){
  s.stamp=Date.now();
  s.lift=1;
  sound.hit(610,180,.35,.92);
  act('sleep');
}
function startle(splash=false){
  if(s.retreat>.63) return;
  s.retreat=1.09;
  s.quiet=0;
  sound.hiss();
  if(splash){
    s.water=Math.max(0,s.water-.06);
    sound.hit(1490,610,.27,.26);
  } else {
    s.dry=s.dry.map(d=>Math.max(0,d-.014));
  }
  scene.spray(splash?135:161,splash?475:341,splash?10:9);
  bridge.triggerHaptic('light');
}
function inCat(x,y){
  return zones.some(([a,b])=>dist(x,y,a,b)<64);
}
function touching(){
  return pointer && pointer.kind==='wipe' && inCat(pointer.x,pointer.y);
}
hand.onpointerdown=e=>{
  if(pointer || !e.isPrimary || e.button!==0) return;
  const [x,y]=scene.local(e);
  const kind=detail()?s.act:'feed';
  if(kind==='wipe' && !inCat(x,y) && dist(x,y,80,466)>80) return;
  if(kind==='pour' && dist(x,y,239,560)>116) return;
  if(kind==='cover' && (y<560 || x<35 || x>312)) return;
  if(kind==='sleep'){
    sound.start();
    if(dismissed) {dismissed=false;note()}
    else if(inCat(x,y)) {s.pat=s.t;bridge.triggerHaptic('light')}
    return;
  }
  if(kind==='drink') return;
  if(kind!=='feed'){
    sound.start();
    hand.setPointerCapture(e.pointerId);
  }
  pointer={id:e.pointerId,kind,x,y,x0:x,y0:y,time:e.timeStamp,start:e.timeStamp,
    vx:0,vy:0,speed:0,moved:0,reversals:0,peak:0};
  sound.pan=clamp(e.clientX/innerWidth*2-1,-1,1);
  if(kind==='wipe' && s.t-lastDown<.29 && lastDown>=0) startle();
  if(kind==='wipe') lastDown=s.t;
  s.quiet=0;
};
hand.onpointermove=e=>{
  const p=pointer;
  if(!p || p.id!==e.pointerId) return;
  const [x,y]=scene.local(e);
  p.moved=Math.max(p.moved,dist(x,y,p.x0,p.y0)*scene.scale);
  const dt=Math.max(.008,(e.timeStamp-p.time)*.001);
  const vx=(x-p.x)*scene.scale/dt, vy=(y-p.y)*scene.scale/dt;
  const v=Math.hypot(vx,vy);
  const accel=Math.hypot(vx-p.vx,vy-p.vy)/dt;
  if(vx*p.vx+vy*p.vy < -32000 && dt<.15) p.reversals++;
  p.speed+=(v-p.speed)*(1-Math.exp(-dt*25));
  Object.assign(p,{vx,vy,time:e.timeStamp,x,y});
  sound.pan=clamp(e.clientX/innerWidth*2-1,-1,1);
  if(p.kind==='feed') return;
  if(e.clientX<0 || e.clientX>innerWidth-60 || e.clientY<50){ pointer=null;return }
  const rough=p.speed>420 || (v>630 && accel>4700 && v*dt>11) || p.reversals>=2;
  if(rough && (touching() || (p.kind==='pour' && x<p.x0-16))){
    startle(p.kind==='pour');
    p.reversals=0;
  }
};
hand.onpointerup=e=>{
  if(pointer?.id!==e.pointerId) return;
  if(pointer.kind==='feed' && pointer.moved<=9 && e.timeStamp-pointer.start<450 &&
    dist(...scene.local(e),pointer.x0,pointer.y0)*scene.scale<=9) enter();
  release();
};
hand.onpointercancel=()=>{pointer=null};
hand.onlostpointercapture=e=>{if(pointer?.id===e.pointerId) pointer=null};

function wipe(dt){
  const p=pointer;
  const speed=p?.speed||0;
  const gentle=touching() && speed<=260 && !s.retreat;
  s.quiet=gentle?s.quiet+dt:0;
  s.rub=gentle ? .16+speed/350 : 0;
  if(s.quiet<.14) return;
  // Cotton dries the contact patch first. As it saturates, the surrounding
  // pile wicks moisture more slowly, including under a stationary hand.
  const weights=zones.map(([a,b],i)=>{
    const r=dist(p.x,p.y,a+s.leanX*.34,b+s.leanY*.34);
    return (1-s.dry[i])**.65 * Math.exp(-(r*r)/(2*56*56));
  });
  const sum=weights.reduce((a,b)=>a+b,0);
  s.dry=s.dry.map((d,i)=>clamp(d+dt*(speed<35 ? .17 : .21)*weights[i]/Math.max(sum,1e-10)));
  if(s.mean>.932){
    sound.hit(630,280,.16,.4);
    act('pour');
  }
}
function pour(dt){
  const p=pointer;
  const goal=p && !s.retreat ? clamp(.78+(p.x0-p.x)/158,.25,1) : 0;
  s.tilt=ease(s.tilt,goal,goal?2.1:6,dt);
  s.flow=clamp((s.tilt-.48)*2.65);
  if(s.flow>0){
    s.water=clamp(s.water+s.flow*dt*.105,0,.75);
    if(s.water>=.75) {s.flow=0;lastLap=-1;act('drink')}
  }
}
function animate(dt){
  s.t+=dt;
  if(!detail()){
    s.quiet=s.calm=s.fear=0;
    s.pose=0;
    s.dilate=.11;
    s.twitch=.025*Math.sin(14*s.t);
    s.leanX=Math.sin(60*s.t)*2;
    s.leanY=Math.sin(71*s.t)*2.8+Math.max(0,1-s.t*2)*21;
    s.blink=0;
    return;
  }
  s.age+=dt;
  if(s.act!=='sleep') s.elapsed+=dt;
  if(pointer && performance.now()-pointer.time>65) pointer.speed*=Math.exp(-dt*26);
  s.retreat=Math.max(0,s.retreat-dt);
  s.fear=ease(s.fear,s.retreat>.38?1:0,s.retreat>.38?26:7,dt);
  s.mean=s.dry.reduce((a,b)=>a+b,0)/5;
  s.rub=0;
  if(s.act==='wipe') wipe(dt);
  if(s.act==='pour') pour(dt);
  else s.tilt=ease(s.tilt,0,7,dt);
  if(s.act==='drink'){
    const cycle=(s.age-.75)*2.7;
    s.lap=cycle<0?0:Math.max(0,Math.sin(cycle*Math.PI*2));
    if(s.lap>.5 && Math.floor(cycle)!==lastLap){
      lastLap=Math.floor(cycle);
      s.water-=.031;
      sound.lick();
      scene.ripple();
    }
    if(s.age>4.85) act('cover');
  }
  const sleep=s.act==='sleep';
  if(s.act==='cover'){
    s.lift=ease(s.lift,pointer?clamp((pointer.y0-pointer.y)/202):0,10,dt);
    s.rub=pointer?clamp(pointer.speed/440):0;
    if(s.lift>.93) settle();
  } else if(sleep) s.lift=ease(s.lift,1,6,dt);
  const gentle=s.quiet>.15;
  const calm=s.retreat?0:gentle?1:sleep?1:s.mean*.7;
  s.calm=ease(s.calm,calm,s.retreat?14:1.65,dt);
  const phase=Math.PI*2*rate*s.t;
  const pat=sleep && s.pat ? clamp(1-(s.t-s.pat)/1.3) : 0;
  s.breath=Math.cos(phase)*s.calm+pat*Math.sin((s.t-(s.pat||0))*5);
  if(s.calm>.53 && gentle && s.t-lastPulse>1.05 && Math.abs(Math.sin(phase))>.92){
    bridge.triggerHaptic('light');
    lastPulse=s.t;
  }
  const reach=gentle && s.mean>.45;
  const px=pointer?.x??147, py=pointer?.y??365;
  const nuzzle=reach?1+.26*Math.sin(s.quiet*4):0;
  s.leanX=ease(s.leanX,clamp(px-143,-56,56)*.64*nuzzle,4,dt);
  s.leanY=ease(s.leanY,(clamp(py-365,-49,26)*.49-14)*nuzzle,4,dt);
  s.lookX=clamp((px-146)*.043,-3,3);
  s.lookY=s.act==='pour'?3:clamp((py-368)*.034,-2,2);
  s.twitch=.085*Math.pow(Math.max(0,Math.sin(s.t*2.6)),12)*Math.sin(s.t*23);
  s.pose=s.act==='drink' && s.age>.34?1:sleep && s.age>1.12?2:0;
  if(s.act==='drink'){
    const bow=clamp(s.age/.34);
    s.leanY=s.pose===0?bow*69:-72*clamp(1-(s.age-.34)/.41);
    s.leanY-=clamp((s.age-4.55)/.3)*55;
  }
  if(sleep && !s.pose) s.leanY=clamp(s.age/1.12)*70;
  s.knead=sleep && s.age<2.15?Math.sin(6*s.age):0;
  s.curl=sleep?clamp((s.age-1.1)/1.45):0;
  s.dilate=s.fear*.41+.12-.55*s.mean;
  const slow=clamp((s.mean-.31)*3);
  const blink=Math.max(0,Math.cos(s.t*1.8))**10;
  s.blink=(1-s.fear)*Math.max(sleep?clamp(s.age*2):0,slow*(.57+.41*blink),reach ? .78 : 0);
  s.hold=ease(s.hold,pointer && s.act==='wipe'?1:0,13,dt);
  s.towelX=ease(s.towelX,px,17,dt);
  s.towelY=ease(s.towelY,py,17,dt);
  if(s.t-lastSave>1.6 && !sleep) save();
}
function draw(now){
  const dt=prev?clamp((now-prev)/1000,0,.1):0;
  prev=now;
  animate(dt);
  if(!detail()) paintCat({...s,dry:[0,0,0,0,0],breath:0,knead:0,curl:0,lap:0,lookX:0,lookY:0});
  else paintCat(s);
  scene.draw(s,detail(),pointer);
  note();
  if(now-tick>32) {sound.update(s);tick=now}
  frame=requestAnimationFrame(draw);
}
bridge.onPause(()=>{
  pointer=null;
  cancelAnimationFrame(frame);
  save();
  sound.pause();
});
bridge.onResume(()=>{
  prev=0;
  sound.resume();
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(draw);
});
bridge.onModeChange(mode=>{
  pointer=null;
  if(mode==='detail' && s.act==='feed') act('wipe');
  if(mode==='feed') {s.flow=s.rub=0;record.hidden=true}
});
bridge.init($('.dy-stage'));
if(detail() && s.act==='feed') act('wipe');
window.__DY_QA__={
  getLastPan:()=>sound.pan,
  isWebGL2:()=>!!cat.getContext('webgl2'),
  read:()=>({...snapshot(),pose:s.pose,fear:s.fear,calm:s.calm,pan:sound.pan,
    finger:pointer && [pointer.x,pointer.y],towel:scene.contact,
    drops:scene.drops.length,flow:s.flow,paused:bridge.isPaused(),audio:sound.ctx?.state})
};
frame=requestAnimationFrame(draw);
