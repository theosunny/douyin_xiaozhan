import { archive } from './archive.js'
import { createProfile,finish } from './profile.js'
import { emptyDNA } from './memory.js'
import { createDouyinBridge } from '../../core/bridge-adapter.js'
import { MODES, limits, DEFAULT_LIMIT, initial, predict, observe, diagnose } from './oracle.js'
import { cabinet, renderer, lensGeometry } from './optics.js'
import { callout, lines } from './lines.js'
import { foley } from './foley.js'

const $=id=>document.getElementById(id)
const workId='005_beat_the_algorithm'
const bridge=createDouyinBridge(workId)
const audio=foley(), rack=$('rack'), stage=document.querySelector('main')
const s={ limit:DEFAULT_LIMIT, next:DEFAULT_LIMIT, m:initial(), rows:[], look:0, pressure:0, held:false, report:false, endless:false, view:false, muted:false }
let draw, x, y, scale, last, pausedAt, raf, deadline=0, syncing=true, changed=false
s.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const snapshot=()=>({profile:s.profile,result:s.result,limit:s.limit,next:s.next,m:s.m,rows:s.rows,muted:s.muted,endless:s.endless,normal:s.normal,lock:s.lock})
function save() {
  changed=true
  if(!syncing) return bridge.saveState(snapshot())
  // Preserve immediate play even while the native cloud read is in flight.
  try { localStorage.setItem(storageKey,JSON.stringify({...snapshot(),updatedAt:Date.now()})) } catch {}
}
function resize(){
  const feed=bridge.getMode()==='feed'
  const css=getComputedStyle(stage)
  const px=k=>parseFloat(css.getPropertyValue(k))||0
  const probe=$('rack').style
  // Resolve CSS max()/env() safe insets through the computed padding of the stage.
  const top=Math.max(50,parseFloat(css.paddingTop))
  const bottom=Math.max(feed?px('--dy-feed-bottom-bar'):32,parseFloat(css.paddingBottom))
  const right=5+Math.max(px(feed?'--dy-feed-right-rail':'--dy-detail-right-guard'),parseFloat(css.paddingRight))
  const left=Math.max(10,parseFloat(css.paddingLeft))
  scale=Math.min((innerWidth-left-right)/300,(innerHeight-top-bottom)/638,1.46)
  x=left+(innerWidth-left-right-scale*300)/2
  y=top+(innerHeight-top-bottom-scale*638)/2
  probe.transform='translate('+x+'px,'+y+'px) scale('+scale+')'
  const d=Math.min(3,devicePixelRatio)
  cabinet($('steel'),x,y,scale,Math.min(2,d))
  draw=renderer($('unit'),Math.max(2,Math.min(3,Math.ceil(d*scale))))
  if(s.fx) s.fx.heldFrame=false
  if(s.lock) draw(s,performance.now())
}
const gears=$('gears')
const choices=limits.map((limit,i)=>{
  const button=document.createElement('button')
  button.id='steps'+limit
  button.setAttribute('aria-label',limit+'步'+MODES[limit].name)
  button.onclick=()=>{
    if((s.m.n && !s.report) || bridge.isPaused()) return
    audio.shift(i)
    s.next=limit
    if(!s.report){
      s.limit=limit
      s.lock=predict(s.m,s.limit)
      last=performance.now()
    }
    syncGears()
    draw(s,performance.now())
    save()
  }
  gears.append(button)
  return button
})
function syncGears(){
  const locked=!!s.m.n && !s.report
  $('surrender').disabled=!locked
  gears.classList.toggle('locked',locked)
  gears.classList.toggle('receipt',s.report)
  choices.forEach((button,i)=>{
    button.disabled=locked
    button.setAttribute('aria-pressed',limits[i]===s.next)
  })
  if(s.report) $('again').textContent='再来 '+s.next+' 步'
}
function showReport(playSound) {
  if(!s.result){
    s.result=finish(s.profile,s.m,s.rows,Date.now())
    save()
  }
  deadline=0; s.report=true; s.held=false
  const {score,title,facts}=diagnose(s.rows)
  const stats=s.profile.stats[s.limit]
  const {best,combo,worst,level}=s.result
  $('player').textContent='ID #'+s.profile.id
  $('versus').textContent='读心之眼 Lv.'+level
  $('roundStats').textContent='个人最佳 '+stats.bestScore+'%  ·  本局 '+s.result.peak+' 连  ·  最高 '+stats.maxCombo+' 连'
  $('gold').hidden=!(best||combo)
  $('red').hidden=worst<5
  $('red').textContent='今日透明人 · 被AI '+worst+'连绝杀'
  $('stamps').hidden=!(best||combo||worst>=5)
  $('dare').textContent=s.limit===10 && score>=65?'10 步只是热身，敢切 50 步地狱局吗？':''
  const paper=$('report')
  paper.querySelector('strong').textContent=score+'%'
  paper.querySelector('h2').textContent=title
  const dl=paper.querySelector('dl')
  dl.replaceChildren()
  for(const [name,value] of facts) {
    const dt=document.createElement('dt'),dd=document.createElement('dd')
    dt.textContent=name; dd.textContent=value; dl.append(dt,dd)
  }
  $('edition').textContent=s.limit+' 步'+MODES[s.limit].name
  const c=$('strip').getContext('2d')
  const cols=MODES[s.limit].columns
  const rowCount=s.limit/cols
  const cellH=Math.min(rowCount===1?76:58,Math.floor(168/rowCount))
  const cellW=480/cols
  const startY=Math.floor((168-cellH*rowCount)/2)
  c.canvas.width=480
  c.canvas.height=168
  c.clearRect(0,0,c.canvas.width,c.canvas.height)
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='bold '+Math.min(33,cellH-9,cellW-6)+'px Menlo,monospace'
  s.rows.forEach((row,i)=>{
    c.fillStyle=row.hit?'#bd2b1c':'#202325'
    const x=(i%cols)*cellW, y=startY+Math.floor(i/cols)*cellH
    c.fillRect(x+2,y+2,cellW-4,cellH-4)
    c.fillStyle='#e4e4de'
    c.fillText(row.side,x+cellW/2,y+cellH/2+1)
  })
  $('caught').textContent='读穿 '+s.m.hits+' 次'
  $('escaped').textContent='反杀 '+(s.limit-s.m.hits)+' 次'
  s.ending=best?'new_record':score>=55?'end_high':'end_low'
  $('play').hidden=true; paper.hidden=false
  syncGears()
  if(playSound) audio.print(s.ending)
}
function ui(){
  syncGears()
  $('sound').setAttribute('aria-pressed',s.muted)
  $('sound').setAttribute('aria-label',s.muted?'开声音':'静音')
  $('expand').dataset.view=s.view?'on':'off'
  $('expand').setAttribute('aria-label',bridge.getMode()==='feed'?'进入详情，透视算法':s.view?'关闭透视':'开启透视')
  $('stop').disabled=!s.endless
}
function tick(now) {
  if(bridge.isPaused()) return
  if(s.archived){raf=requestAnimationFrame(tick);return}
  if(deadline && now>=deadline) showReport(true)
  s.pressure=s.m.n+1>=MODES[s.limit].timing && !s.report ? Math.max(0,Math.min(1,(now-last)/2600)) : 0
  draw(s,now)
  raf=requestAnimationFrame(tick)
}
// Shake only the rendered surface. Pointer coordinates and layout stay fixed.
let recoil
function impact(hit){
  recoil?.cancel()
  if(!hit || s.reduced || !stage.animate) return
  recoil=stage.animate([
    {transform:'translate3d(0px,0px,0)',offset:0},
    {transform:'translate3d(0px,0px,0)',offset:.16},
    {transform:'translate3d(-3px,3px,0)',offset:.23},
    {transform:'translate3d(3px,-2px,0)',offset:.36},
    {transform:'translate3d(-2px,1px,0)',offset:.53},
    {transform:'translate3d(1px,0px,0)',offset:.73},
    {transform:'translate3d(0px,0px,0)',offset:1}
  ],{duration:250})
}
function press(side,now) {
  if(s.archived || s.report || deadline || bridge.isPaused()) return
  const row=observe(s.m,s.lock,side,Math.max(0,Math.round(now-last)))
  row.aiStreak=row.hit?(s.rows.at(-1)?.aiStreak||0)+1:0
  row.voice=callout(s.rows,row.hit,s.m.combo,row.aiStreak)
  row.hot=!row.hit && (s.m.combo>=3 || (s.m.n>=MODES[s.limit].timing && s.m.hits/s.m.n<=.35))
  const stats=s.profile.stats[s.limit]
  if(!s.endless && stats.games && !row.hit){
    if(stats.maxCombo>=2 && s.m.combo===stats.maxCombo && !s.rows.some(r=>r.record)) row.tie=true
    if(s.m.combo===stats.maxCombo+1 && !s.rows.some(r=>r.record)){
      row.record=true
      row.voice='new_record'
    }
  }
  s.rows.push(row)
  if(s.m.n===1) {
    s.taunt=null
    $('surrender').disabled=false
    gears.classList.add('locked')
    for(const button of choices) button.disabled=true
  }
  if(s.rows.length>s.limit) s.rows.shift()
  s.lock=predict(s.m,s.limit)
  s.fx={...row,time:now}
  s.held=true; s.pressure=0
  last=now
  if(!s.endless && s.m.n===s.limit) {
    deadline=now+Math.max(1150,audio.duration(row.voice)+60)
  }
  draw(s,now)
  impact(row.hit)
  audio.press(row,s.m.combo)
  bridge.triggerHaptic(row.hot || row.aiStreak>=5?'heavy':row.hit?'medium':'light')
  save()
}
function release(side){
  if(!side || !s.m.n || s.report || bridge.isPaused()) return
  if(s.fx?.side===side) s.held=false
  audio.release(side)
}
const pointers=new Map()
rack.addEventListener('pointerdown',e=>{
  if(s.archived || e.target.closest("button:not(.key)") || e.button!==0 || s.report || deadline || gears.contains(e.target)) return
  let side=e.target.closest('.key')?.id
  const lens=lensGeometry(s.view)
  const dx=(e.clientX-x)/scale-150,dy=(e.clientY-y)/scale-lens.y
  if(!side && Math.hypot(dx,dy)<149*lens.scale) side=dx<0?'L':'R'
  if(!side) return
  e.preventDefault()
  pointers.set(e.pointerId,side)
  rack.setPointerCapture(e.pointerId)
  press(side,performance.now())
})
for(const event of ['pointerup','pointercancel','lostpointercapture']) {
  rack.addEventListener(event,e=>{release(pointers.get(e.pointerId)); pointers.delete(e.pointerId)})
}
window.addEventListener('pointermove',e=>{
  if(s.archived || s.m.n<4 || s.report) return
  const target=Math.max(-1,Math.min(1,((e.clientX-x)/scale-150)/77))
  s.look=target
})
document.addEventListener('pointerleave',()=>{s.look=0})
const keys={ArrowLeft:'L',KeyA:'L',ArrowRight:'R',KeyD:'R'}
window.addEventListener('keydown',e=>{
  if(s.archived || !keys[e.code] || e.ctrlKey || e.altKey || e.metaKey) return
  e.preventDefault()
  if(!e.repeat) press(keys[e.code],performance.now())
})
window.addEventListener('keyup',e=>{if(!s.archived) release(keys[e.code])})
for(const side of ['L','R']) $(side).onclick=e=>{
  if(!e.detail) { press(side,performance.now()); release(side) }
}
$('sound').onclick=()=>{
  s.muted=!s.muted; audio.mute(s.muted); ui(); save()
}
function details(){
  if(bridge.getMode()==='feed') bridge.setMode('detail',snapshot())
  else { s.view=!s.view; ui() }
}
$('expand').onclick=details
function resumeGame() {
  audio.cut()
  s.report=false; s.fx=s.rows.length?{...s.rows.at(-1),time:-5000}:null; s.held=false; s.look=0; s.pressure=0
  $('play').hidden=false; $('report').hidden=true
  last=performance.now()
  s.lock=predict(s.m,s.limit)
  ui(); save(); draw(s,last)
}
function resetRound(){
  recoil?.cancel()
  deadline=0
  pointers.clear()
  s.evolvingUntil=0
  s.result=null; s.limit=s.next; s.m=initial(s.profile.dna); s.rows=[]; s.endless=false; s.normal=null
  resumeGame()
}
$('surrender').onclick=()=>{
  if(!s.m.n || s.report || s.archived || bridge.isPaused()) return
  const voice='surrender_'+(1+s.profile.surrenders%2)
  s.profile.surrenders++
  s.taunt={voice,start:performance.now(),duration:Math.max(2600,audio.duration(voice)+320)}
  resetRound()
  audio.surrender(voice)
  bridge.triggerHaptic('light')
}
$('again').onclick=()=>{
  const upgrade=s.result.upgrade
  resetRound()
  if(upgrade){
    s.evolvingUntil=performance.now()+3200
    audio.evolve()
  }
}
$('more').onclick=()=>{
  s.normal={m:structuredClone(s.m),rows:s.rows.slice()}
  s.endless=true; s.view=true
  resumeGame()
  if(bridge.getMode()==='feed') details()
}
$('stop').onclick=()=>{
  audio.cut()
  s.endless=false; s.m=s.normal.m; s.rows=s.normal.rows; s.normal=null
  s.lock=predict(s.m,s.limit); s.fx=null; showReport(false); ui(); save()
}
bridge.onModeChange(mode=>{s.view=mode==='detail'; ui(); resize()})
bridge.onPause(()=>{
  cancelAnimationFrame(raf); pausedAt=performance.now()
  s.held=false; pointers.clear(); audio.pause()
})
bridge.onResume(()=>{
  const now=performance.now(),dt=now-pausedAt
  last+=dt
  if(deadline) deadline+=dt
  if(s.fx) s.fx.time+=dt
  if(s.archived) opened+=dt
  if(s.m.n) audio.arm()
  tick(now)
})
function restore(data) {
  const id=data.profile?.id || Array.from(crypto.getRandomValues(new Uint8Array(5)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()
  s.profile=createProfile(id,data.profile)
  s.result=data.result||null
  const limit=limits.includes(data.limit)?data.limit:DEFAULT_LIMIT
  const valid=({m,rows}={})=>m && Number.isSafeInteger(m.n) && m.n>=0 &&
    [8,11].includes(m.logW?.length) && typeof m.tail==='string' && m.counts &&
    Array.isArray(rows) && rows.length===Math.min(m.n,limit) &&
    rows.every(r=>r && ['L','R'].includes(r.side) && Number.isFinite(r.deltaMs))
  // Legacy endless snapshots retained only 20 moves. Resume their saved
  // standard round without inventing the missing moves.
  if(!data.limit && data.endless && data.normal?.m?.n===20 && valid(data.normal)) {
    data={...data.normal,muted:data.muted,endless:false,normal:null}
  }
  if(valid(data) && (data.endless ? valid(data.normal) && data.normal.m.n===limit : data.m.n<=limit)) {
    s.limit=limit
    s.next=limits.includes(data.next)?data.next:limit
    for(const key of ['m','rows','normal','muted','endless']) s[key]=data[key]
  }
  for(const state of [s,s.normal]){
    if(state?.m.logW.length===8){
      state.m={...initial(),...state.m,logW:[...state.m.logW,0,0,0],recent:state.rows.slice(-15).map(r=>r.side).join('')}
    }
  }
  // Reconstruct subtitles for rounds saved before speech was added.
  let hits=0,combo=0
  for(const [i,row] of s.rows.entries()) {
    hits=row.hit?hits+1:0
    combo=row.hit?0:combo+1
    row.aiStreak??=hits
    if(!lines[row.voice]) row.voice=callout(s.rows.slice(0,i),row.hit,combo,hits)
  }
  s.view=bridge.getMode()==='detail'
  s.lock=predict(s.m,s.limit)
  s.fx=s.rows.length?{...s.rows.at(-1),time:-5000}:null
  if(s.muted) audio.mute(true)
  s.report=false; $('report').hidden=true; $('play').hidden=false
  const completed=s.endless?s.normal:s
  if(completed.m.n===s.limit && !s.result){
    s.result=finish(s.profile,completed.m,completed.rows,data.updatedAt||Date.now())
  }
  if(!s.endless && s.m.n===s.limit) showReport(false)
  ui()
}
let opened
archive(s,{
  pause(){
    if(deadline || s.archived || bridge.isPaused()) return false
    opened=performance.now()
    s.archived=true; s.held=false; audio.cut()
    return true
  },
  resume(){
    s.archived=false
    last+=performance.now()-opened
    draw(s,performance.now())
  },
  shift:audio.shift,
  reset(){
    if(s.m.n && !s.report) return
    s.profile.dna=emptyDNA()
    s.evolvingUntil=0
    if(s.report) {
      s.result.upgrade=false
      s.m.dna=s.profile.dna
      s.m.level=1
      s.m.flips=0
      s.lock=predict(s.m,s.limit)
    }
    else {s.m=initial();s.lock=predict(s.m,s.limit)}
    save()
  }
})
const storageKey='dy_xz_'+workId+'_v1'
let local
try { local=JSON.parse(localStorage.getItem(storageKey)) } catch {}
bridge.init(stage)
audio.warm()
const cloud=bridge.loadState({})
restore(local || {})
resize()
window.addEventListener('resize',resize)
last=performance.now()
tick(last)
window.__DY_QA__={getLastPan:audio.getPan}
cloud.then(data=>{
  syncing=false
  if(!changed && data.updatedAt>(local?.updatedAt || 0)) restore(data)
  if(changed || !data.profile?.stats?.[20] || !local?.profile || (s.result && !data.result)) save()
})
