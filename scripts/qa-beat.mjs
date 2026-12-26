// Standalone CDP playthrough. Each round is a native touch or keyboard event.
// Only read the prior saved prediction, never write a score or game state.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import http from 'node:http'
import path from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { lines, callout } from '../works/005_beat_the_algorithm/lines.js'
import { execFileSync } from 'node:child_process'
import { DEFAULT_LIMIT as ROUNDS, MODES, initial, predict, observe, diagnose } from '../works/005_beat_the_algorithm/oracle.js'

const id='005_beat_the_algorithm'
const root=path.resolve(import.meta.dirname,'..')
const dir=path.join(root,'dist',id)
const out=path.join(root,'dist','qa-screenshots',id)
fs.mkdirSync(out,{recursive:true})
const archive=dir+'.zip'
const packed=execFileSync('unzip',['-Z1',archive],{encoding:'utf8'}).split('\n')
const clips=Object.keys(lines)
assert(fs.statSync(archive).size<400*1024)
assert.equal(clips.length,21)
assert.equal(packed.filter(f=>f.endsWith('.mp3')).length,21)
assert(!packed.some(f=>/leaderboard|calibration/.test(f)))
assert(!Object.values(lines).some(t=>t.includes('猜中')))
const clipSizes={}
for(const name of clips){
  const file='voice/'+name+'.mp3'
  assert(packed.includes(file),file)
  const bytes=fs.readFileSync(path.join(dir,file))
  assert.deepEqual(execFileSync('unzip',['-p',archive,file]),bytes)
  clipSizes[name]=bytes.length
}
console.log('Packaged MP3s',clips.length,'bytes',Object.values(clipSizes).reduce((a,b)=>a+b,0))
const voiceRequests=new Set()

const chrome=[process.env.CHROME_PATH,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p && fs.existsSync(p))
assert(chrome,'Set CHROME_PATH')
const server=http.createServer((req,res)=>{
  const file=path.resolve(dir,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]))
  if(!file.startsWith(dir+'/') || !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end()
  res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.mp3':'audio/mpeg'})[path.extname(file)]||'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const url='http://127.0.0.1:'+server.address().port+'/'
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qa-beat-'))
const proc=spawn(chrome,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-dev-shm-usage','--no-sandbox','--user-data-dir='+tmp,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']})
let seq=0,sessionId,chunk=''
const errors=[],pending=new Map()
proc.stdio[4].setEncoding('utf8').on('data',data=>{
  const list=(chunk+data).split('\0')
  chunk=list.pop()
  for(const line of list){
    const {id,result,error,method,params}=JSON.parse(line)
    if(id) { pending.get(id)?.(result,error); pending.delete(id) }
    if(method==='Network.loadingFailed' && !params.canceled) errors.push(params.errorText)
    if(method==='Network.responseReceived'){
      if(params.response.status>=400) errors.push(params.response.url)
      if(params.response.url.includes('/voice/')){
        voiceRequests.add(params.response.url)
        if(params.response.mimeType!=='audio/mpeg') errors.push(params.response.mimeType)
      }
    }
    if(method==='Runtime.exceptionThrown' || (method==='Runtime.consoleAPICalled' && params.type==='error')) errors.push(params)
    if(method==='Network.requestWillBeSent' && /^http/.test(params.request.url) && !params.request.url.startsWith(url)) errors.push(params.request.url)
  }
})
function send(method,params={}){
  return new Promise((resolve,reject)=>{
    const id=++seq
    const timeout=setTimeout(()=>reject(Error('Timeout '+method)),12000)
    pending.set(id,(r,e)=>{clearTimeout(timeout); e?reject(Error(e.message)):resolve(r)})
    proc.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
async function read(expression){
  const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
  if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text)
  return r.result.value
}
const state=()=>read("JSON.parse(localStorage.getItem('dy_xz_"+id+"_v1'))")
const network=offline=>send('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1})
const viewport=(width,height,mobile=true)=>send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:2})
const metrics=async()=> (await send('Performance.getMetrics')).metrics.find(m=>m.name==='LayoutCount').value
const rect=key=>read("document.getElementById('"+key+"').getBoundingClientRect().toJSON()")
async function safe(right,bottom){
  const r=await rect('rack')
  assert(r.top>=49.99 && r.right<=390-right+.01 && r.bottom<=844-bottom+.01,JSON.stringify(r))
  console.log('Rack [top, right edge, bottom edge]',[r.top,r.right,r.bottom])
}
async function until(expr){
  for(let i=0;i<100;i++){ if(await read(expr)) return; await wait(50) }
  throw Error('Timeout '+expr+' '+JSON.stringify(errors))
}
async function load(){
  await send('Page.navigate',{url})
  await wait(150)
  await until('window.__DY_QA__ && document.title==="《看你了》"')
}
// Explicit export only. Normal QA never rewrites submission assets.
async function renderCover(){
  const {wordmark,keyPair}=await import('./optics.js')
  const {robot,vertical,rect,disc,screw}=await import('./companion.js')
  const canvas=document.createElement('canvas')
  canvas.width=900;canvas.height=1600
  const c=canvas.getContext('2d')
  c.scale(3,3)
  rect(c,0,0,300,534,0,vertical(c,0,534,'#425363','#253340','#17222d','#31404c'))
  wordmark(c,150,53,2)
  rect(c,10,108,280,279,34,'#677683')
  rect(c,10,106,280,279,34,'#060e16')
  rect(c,13,110,274,271,31,vertical(c,110,271,'#0f1b25','#294252','#101922'))
  for(let i=0;i<31;i++)for(let j=0;j<29;j++)disc(c,30+i*8,131+j*8,.85,'#a1dfff19')
  for(const x of [32,268])for(const y of [131,360])screw(c,x,y)
  const state={m:{n:0},look:0}
  robot(c,150,232,.99,state,350)
  c.font='900 21px "PingFang SC",system-ui,sans-serif'
  c.textAlign='center';c.textBaseline='middle';c.fillStyle='#9cecff'
  c.fillText('读心之眼',150,353)
  c.translate(21,-24);c.scale(.86,.86)
  keyPair(c,state,0,0)
  return canvas.toDataURL('image/jpeg',.96).split(',')[1]
}
async function shot(name){
  const {data}=await send('Page.captureScreenshot',{format:'png',optimizeForSpeed:true})
  const png=Buffer.from(data,'base64')
  assert.equal(png.readUInt32BE(16),780); assert.equal(png.readUInt32BE(20),1688)
  fs.writeFileSync(path.join(out,name+'_390x844.png'),png)
}
const up=()=>send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
async function down(key){
  const r=await rect(key)
  assert(r.width>0 && r.height>0,key)
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2,id:1}]})
}
async function tap(key){await down(key);await up()}
async function keypress(code){
  for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,code,key:code.startsWith('Key')?code.at(-1).toLowerCase():code})
}
function verifyLock(actual,expected) {
  const {confidence:a,...r}=actual, {confidence:b,...e}=expected
  assert(Math.abs(a-b)<1e-12,'cross-engine confidence drift')
  assert.deepEqual(r,e)
}
async function receipt(count,history){
  await until('!document.querySelector("#report").hidden')
  await wait(435)
  assert.equal(await read("document.querySelector('#report h1 span').textContent"),'看你了')
  const label={10:'速测',20:'短局',30:'标准',40:'进阶',50:'地狱'}[count]
  assert.equal(await read("document.getElementById('edition').textContent"),count+' 步'+label)
  assert.equal(await read("document.getElementById('again').textContent"),'再来 '+count+' 步')
  const cols=count===30?15:10
  const paper=await read(`(() => {
    const strip=document.getElementById('strip')
    const ctx=strip.getContext('2d')
    const cols=${cols},rows=${count}/cols
    const h=Math.min(rows===1?76:58,Math.floor(168/rows)),w=480/cols
    const y=Math.floor((168-h*rows)/2)
    return Array.from({length:${count}},(_,i)=>ctx.getImageData(i%cols*w+3,y+Math.floor(i/cols)*h+3,1,1).data[0])
  })()`)
  assert.deepEqual(paper,history.map(r=>r.hit?189:32))
  const footer=await rect('escaped'),panel=await rect('report'),gears=await rect('gears')
  assert(footer.bottom<gears.top && panel.bottom>gears.bottom)
  await shot(count===30?'frame4_report':'report_'+count)
  console.log('Receipt',count,label,count/cols+'x'+cols,'all colors correct')
}
async function play(){
  const {targetInfos}=await send('Target.getTargets')
  const targetId=targetInfos.find(t=>t.type==='page').targetId
  sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId
  for(const domain of ['Runtime','Page','Network','Performance']) await send(domain+'.enable')
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.timings=[]
    window.lastBadge=''
    window.caption=''
    window.counter=''
    const paint=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.id==='unit'){
        if(text==='看你了') window.hasBrand=true
        if(text.startsWith('读心之眼 · Lv.')) window.nameplate=text
        if(text.startsWith('AI ')) window.lastBadge=text
        if(text.startsWith('「')) window.caption=text
        if(args[1]===62) window.counter=text
      }
      return paint.call(this,text,...args)
    }
    window.voices=[]
    window.decoded=new Set()
    window.live=new Set()
    window.overlaps=0
    const names=new WeakMap()
    const realData=Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer=async function(){
      const data=await realData.call(this)
      names.set(data,this.url.split('/').pop().split('.')[0])
      return data
    }
    const Real=AudioContext
    window.AudioContext=class extends Real {
      async decodeAudioData(data) {
        const buffer=await super.decodeAudioData(data)
        const name=names.get(data)
        if(buffer.duration>.5 && buffer.numberOfChannels===1) decoded.add(name)
        names.set(buffer,name)
        return buffer
      }
      createBufferSource(){
        const node=super.createBufferSource()
        const start=node.start.bind(node),stop=node.stop.bind(node)
        node.start=(...args)=>{
          const name=names.get(node.buffer)
          start(...args)
          if(!name) return
          if(live.size) overlaps++
          live.add(node)
          voices.push(name)
          node.addEventListener('ended',()=>live.delete(node))
        }
        node.stop=(...args)=>{stop(...args);live.delete(node)}
        return node
      }
      constructor(opts) {
        const t=performance.now()
        super(opts)
        window.audioCost=performance.now()-t
        window.soundContext=this
        window.meter=this.createAnalyser()
        meter.fftSize=8192
        const gain=this.createGain.bind(this)
        this.createGain=()=>{
          const master=gain()
          master.connect(meter)
          this.createGain=gain
          return master
        }
      }
    }
    let started
    window.addEventListener('pointerdown',()=>{started=performance.now()},true)
    window.addEventListener('pointerdown',()=>timings.push(performance.now()-started))
  `})
  await viewport(390,844)
  await send('Emulation.setTouchEmulationEnabled',{enabled:true})
  await load()
  assert(await read('window.hasBrand && window.nameplate==="读心之眼 · Lv.1"'))
  if(process.argv.includes('--cover')){
    const data=await read('('+renderCover.toString()+')()')
    fs.writeFileSync(path.join(root,'works',path.basename(dir),'cover_9x16.jpg'),Buffer.from(data,'base64'))
    return
  }
  await safe(78,158)
  assert.equal(ROUNDS,30)
  assert.deepEqual(Object.values(MODES).map(m=>m.timing),[6,11,17,21,25])
  assert.equal(await read("document.querySelector('#gears [aria-pressed=true]').id"),'steps30')
  assert.match(await read('document.querySelector("main").ariaLabel'),/每轮按左或右/)
  await until('decoded.size===21')
  assert.deepEqual(await read('[...decoded].sort()'),[...clips].sort())
  assert.equal(voiceRequests.size,21)
  await shot('frame1_idle')
  async function surrender(clip,screen){
    const prior=await state()
    assert(prior.m.n>=1)
    assert(await read('!document.getElementById("surrender").disabled'))
    const layout=await metrics()
    await tap('surrender')
    const saved=await state()
    assert.equal(saved.m.n,0)
    assert.equal(saved.rows.length,0)
    assert.equal(saved.endless,false)
    assert.equal(saved.normal,null)
    assert.equal(saved.result,null)
    assert.deepEqual(saved.profile,{...prior.profile,surrenders:prior.profile.surrenders+1})
    assert.deepEqual(saved.m.dna,prior.profile.dna)
    assert.equal(await read('voices.at(-1)'),clip)
    assert.equal(await read('caption'),'「'+lines[clip]+'」')
    assert.equal(await read('overlaps'),0)
    assert(await read('document.getElementById("surrender").disabled && document.querySelectorAll("#gears button:enabled").length===5'))
    await until('counter==="00/'+saved.limit+'"')
    if(screen) await shot(screen)
    assert.equal(await metrics()-layout,0)
    console.log('Surrender',prior.endless?'endless':prior.m.n,clip,'layout delta 0, previous scores and DNA retained')
  }
  const layout=await metrics()
  const m=initial(),history=[],began=Date.now()
  const amplitude=()=>read("(()=>{const a=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))})()")
  let ai=0
  await network(true)
  for(let n=1;n<=ROUNDS;n++){
    const lock=predict(m)
    if(n!==1) verifyLock((await state()).lock,lock)
    const side=n<=12?'LR'[(n-1)%2]:n<=15?'LLR'[n-13]:n===16?lock.prediction:
      n<=21?(lock.prediction==='R'?'L':'R'):'RLLRLRRLL'[n-22]
    if(n===10) await wait(610)
    if(n===1) await until("soundContext.sinkId==='' || !('sinkId' in soundContext)")
    await down(side)
    if(n===1) await shot('firstL')
    if(n===2) await shot('dizzy')
    if(n===3) await shot('caught')
    if(n===4) {await wait(1670);await shot('tracking')}
    if(n===5) await shot('streak_ai')
    if(n===7) await shot('ai_five')
    if(n===8) await shot('ai_six')
    if(n===9) await shot('ai_seven')
    if(n===21) await shot('streak_five')
    if(n===11) {
      assert.equal(lock.prediction,side)
      assert.equal(lock.reason,'又换边！按右后 4/4 次换边')
      await shot('frame2_locked')
    }
    if(n===19) {await wait(155);await shot('frame3_overload')}
    await up()
    const saved=await state()
    assert.equal(saved.m.n,n)
    const row=saved.rows.at(-1)
    const {voice,aiStreak,hot,...decision}=row
    verifyLock(decision,observe(m,lock,side,row.deltaMs))
    ai=row.hit?ai+1:0
    assert.equal(aiStreak,ai)
    assert.equal(voice,callout(history,row.hit,m.combo,ai))
    assert.equal(hot,!row.hit && (m.combo>=3 || (n>=17 && m.hits/n<=.35)))
    assert.equal(await read('voices.at(-1)'),voice)
    if(n===1) assert.equal(voice,'dodge_1')
    if(n>=5 && n<=11) {
      const names=['ai_streak_3','taunt_3','ai_streak_5','ai_over_1','ai_over_2','ai_over_3','ai_streak_5']
      const titles=['看穿','看穿','绝杀','碾压','碾压','透明人','碾压']
      assert.equal(voice,names[n-5])
      assert.equal(await read('lastBadge'),'AI '+(n-2)+'连'+titles[n-5]+'！')
      assert.equal(await read('caption'),'「'+lines[voice]+'」')
    }
    if(n===19) assert.equal(voice,'combo_3')
    if(n===21) assert.equal(voice,'combo_5')
    assert.deepEqual(saved.m,m)
    assert.equal(row.reason,lock.reason)
    assert.equal(row.expert,lock.expert)
    assert.equal(row.hit,row.side===row.prediction)
    assert.equal(saved.rows.length,n)
    if(n<ROUNDS) assert(await read('document.getElementById("report").hidden'))
    history.push(row)
    if(n===19) assert.equal(m.combo,3)
    if(n<=2) {
      assert.equal(await read('window.__DY_QA__.getLastPan()'),side==='L'?-.78:.78)
      await wait(50)
      await until('soundContext.state==="running"')
      const peak=await read("(()=>{const a=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(a);return Math.max(...a)})()")
      console.log('Output peak',side,peak)
      assert(peak>0)
      if(n===1) {
        // The longest first-contact effect ends after 264ms. Even the oldest
        // sample in this analyser window now belongs to the voice alone.
        await wait(490)
        // Span the pause between the interjection and the rest of the line.
        let speech=await amplitude()
        for(let i=0;i<4;i++){
          await wait(80)
          speech=Math.max(speech,await amplitude())
        }
        console.log('First voice-only peak',speech)
        assert(speech>.01)
      }
    }
    if(n===3) {
      const delta=await metrics()-layout
      console.log('Physical key layout delta',delta);assert.equal(delta,0)
      const times=await read("timings")
      console.log('First touch ms, AudioContext setup ms, first paint ms',times[0],await read("audioCost"),await read("performance.getEntriesByType('paint')[0].startTime"))
      if(process.argv.includes('--latency')) return
    }
    if(n<ROUNDS) await wait(process.argv.includes('--paced')?(n%4===0?760:1340):105)
  }
  await receipt(30,history)
  const times=await read('timings')
  assert.equal(times.length,ROUNDS)
  console.log('Round duration seconds',(Date.now()-began)/1000)
  console.log('Pointerdown handler ms (includes state save and audio scheduling)',times.map(t=>t.toFixed(2)).join(' '))
  console.log('First paint',await read("performance.getEntriesByType('paint').map(e=>[e.name,e.startTime])"))
  const report=diagnose(history)
  assert.equal(await read("document.querySelector('strong').textContent"),report.score+'%')
  assert.deepEqual(await read("[...document.querySelectorAll('dd')].map(d=>d.textContent)"),report.facts.map(f=>f[1]))
  console.log('30 steps',history.map(r=>r.side).join(''),m.hits,'hits',report)
  const played=await read('voices')
  assert.equal(played.length,31)
  assert.equal(played.at(-1),report.score>=55?'end_high':'end_low')
  assert.equal(await read('overlaps'),0)
  console.log('Decoded',voiceRequests.size,'offline starts',played.length,'overlaps 0',played.join(' '))
  await until('live.size===0')
  await wait(260)
  const peak=await amplitude()
  assert.equal(peak,0)
  console.log('Idle peak after speech',peak)
  await tap('trophy')
  await tap('rank10')
  assert.equal(await read('document.querySelectorAll("#history .entry").length'),0)
  assert.equal(await read('document.querySelector("#maxima .numbers").textContent'),'————')
  await shot('empty_archive')
  await tap('close')
  await tap('more')
  await safe(60,32)
  await tap('R')
  assert.equal((await state()).m.n,ROUNDS+1)
  await tap('stop')
  assert.equal((await state()).m.n,ROUNDS)
  // Reload the same finished game in Feed after leaving Detail.
  await network(false);await load()
  await until('decoded.size===21')
  await network(true)
  await safe(78,158)
  const standardClips=new Set(played)
  // Pick the next length on the receipt, preserving the completed round.
  for(const count of [10,20,40,50]) {
    const completed=await state()
    await tap('steps'+count)
    const selected=await state()
    assert.equal(selected.next,count)
    assert.equal(selected.limit,completed.limit)
    assert.deepEqual(selected.rows,completed.rows)
    assert.equal(await read("document.getElementById('again').textContent"),'再来 '+count+' 步')
    await tap('again')
    assert.equal((await state()).m.n,0)
    assert.equal((await state()).limit,count)
    await until('counter==="00/'+count+'"')
    if(count===20){
      const layout=await metrics()
      for(const side of 'LRL') await tap(side)
      await shot('surrender_active')
      await surrender('surrender_1','surrender_taunt')
      assert.equal(await metrics()-layout,0)
      await until('live.size===0')
      await wait(260)
      assert.equal(await amplitude(),0)
      await tap('steps10')
      for(const side of 'RLR') await tap(side)
      await surrender('surrender_2','surrender_second')
      // The impact after the final tap is still cancellable until the receipt prints.
      for(const side of 'LLRRLRLLRR') await tap(side)
      await surrender('surrender_1')
      await wait(3350)
      assert(await read('document.getElementById("report").hidden'))
      assert.equal(await amplitude(),0)
      assert.equal((await state()).profile.stats[10].games,1)
    }
    const before=await metrics()
    for(const length of [30,10,20,40,50,count]){
      await tap('steps'+length)
      await until('counter==="00/'+length+'"')
      assert.equal(await read("document.querySelector('#gears [aria-pressed=true]').id"),'steps'+length)
    }
    assert.equal(await metrics()-before,0)
    const model=initial(completed.profile.dna), savedRows=[]
    for(let i=1;i<=count;i++) {
      const locked=predict(model,count)
      verifyLock((await state()).lock,locked)
      const side=count===10?locked.prediction:(i%5<2?'L':'R')
      if(i===1 && count===10) {
        await down(side); await shot('firstR'); await up()
      } else await tap(side)
      const saved=await state()
      assert.equal(saved.m.n,i)
      assert.equal(saved.limit,count)
      if(i===1) {
        assert(await read("Array.from(document.querySelectorAll('#gears button')).every(b=>b.disabled)"))
        await read("document.querySelector('#steps30').click()")
        assert.equal((await state()).limit,count)
      }
      const row=saved.rows.at(-1)
      const {voice,aiStreak,hot,...decision}=row
      verifyLock(decision,observe(model,locked,side,row.deltaMs))
      assert.equal(await read('voices.at(-1)'),voice)
      if(count===10 && i>=3) {
        const ids=['ai_streak_3','taunt_3','ai_streak_5','ai_over_1','ai_over_2','ai_over_3','ai_streak_5','ai_over_1']
        assert.equal(aiStreak,i)
        assert.equal(voice,ids[i-3])
        assert.equal(await read('caption'),'「'+lines[voice]+'」')
      }
      savedRows.push(row)
      if(i<count) assert(await read("document.querySelector('#report').hidden"))
    }
    await receipt(count,savedRows)
    assert.equal(await read('overlaps'),0)
    await safe(78,158)
    if(count===10) assert.equal(await read('voices.at(-1)'),'end_low')
    assert.equal(await read('overlaps'),0)
  }
  await tap('trophy')
  await tap('rank20')
  assert.equal(await read('document.querySelectorAll("#history .entry").length'),1)
  await shot('personal_20')
  assert.equal(await read('document.querySelectorAll("#maxima .numbers span").length'),4)
  assert.equal(await read('document.querySelector("#maxima .numbers span:nth-child(3)").textContent'),String((await state()).profile.stats[20].maxDodges))
  assert(!await read('document.querySelector("#world, #global")'))
  await tap('close')
  const final=await state(),id=final.profile.id
  assert.equal(final.profile.dna.steps,150)
  for(const count of [10,20,30,40,50]) assert.equal(final.profile.stats[count].games,1)
  await tap('steps10')
  await tap('again')
  assert.equal((await state()).m.level,3)
  for(let j=0;j<6;j++){
    if(j) await tap('again')
    for(let i=0;i<10;i++){
      const before=await state()
      const correct=before.lock.prediction
      const dodge=correct==='R'?'L':'R'
      await tap(i<(j===0?3:j===1?10:4)?dodge:correct)
      const current=await state()
      if(j===1 && i===2){
        assert(current.rows.at(-1).tie)
        await shot('record_tie')
      }
      if(j===1 && i===3){
        assert.equal(await read('voices.at(-1)'),'new_record')
        await shot('new_record')
      }
    }
    await until('!document.getElementById("report").hidden')
    await wait(435)
    if(!j){
      assert(await read('!document.getElementById("gold").hidden && !document.getElementById("red").hidden'))
      await shot('double_stamp')
    }
    if(j===1) await shot('challenge')
  }
  const tallied=await state()
  assert.equal(tallied.profile.stats[10].games,7)
  assert.equal(tallied.profile.stats[10].maxCombo,10)
  assert.equal(tallied.profile.stats[10].maxAiStreak,10)
  assert.equal(tallied.profile.stats[10].top.length,5)
  assert.equal(tallied.profile.stats[10].bestScore,tallied.profile.stats[10].top[0].score)
  await tap('trophy')
  await tap('rename')
  await send('Input.insertText',{text:'逆向玩家'})
  await tap('confirm')
  assert.equal(await read('document.getElementById("rename").textContent.trim().startsWith("逆向玩家")'),true)
  await shot('personal')
  assert.equal(tallied.profile.stats[10].maxDodges,10)
  assert.equal(await read('document.querySelectorAll("#history .entry").length'),5)
  await tap('rank30')
  assert.equal(await read('document.querySelectorAll("#history .entry").length'),1)
  await tap('close')
  assert.deepEqual((await state()).profile,tallied.profile)
  await tap('steps50')
  await tap('again')
  await wait(150)
  await shot('level_idle')
  let captured=false
  for(const side of 'LLRLLRLLRLLRLLR'){
    const prev=await state()
    await tap(side)
    if(prev.lock.expert==='周期口诀' && prev.lock.prediction===side && !captured){
      await shot('counter')
      captured=true
    }
  }
  assert(captured)
  for(let i=15;i<50;i++) await tap(i%2?'R':'L')
  await until('!document.getElementById("report").hidden')
  await tap('trophy')
  await tap('resetAI'); await tap('resetAI')
  const cleared=await state()
  assert.equal(cleared.profile.dna.steps,0)
  assert.equal(cleared.profile.stats[10].games,7)
  assert.equal(cleared.profile.id,id)
  await tap('close')
  assert.equal(await read('overlaps'),0)
  const all=new Set([...standardClips,...await read('voices')])
  assert.deepEqual([...all].sort(),[...clips].sort())
  console.log('All 21 voices played, ID',id,'profile bytes',Buffer.byteLength(JSON.stringify(tallied.profile)), 'archive and record checks passed')
  await tap('more')
  await tap('R')
  await shot('surrender_endless')
  await surrender('surrender_2')
  await network(false);await load()
  assert.equal(await read("document.querySelector('#gears [aria-pressed=true]').id"),'steps50')
  assert.equal(await read('counter'),'00/50')
  assert.equal((await state()).profile.id,id)
  await tap('trophy')
  assert(await read('document.getElementById("rename").textContent.startsWith("逆向玩家")'))
  await tap('close')
  for(const key of ['L','R','R','L','R']) await tap(key)
  const feed=await state()
  assert.equal(feed.m.n,5)
  await until('decoded.size===21 && live.size===1')
  await read("dispatchEvent(new PageTransitionEvent('pagehide'))")
  assert.equal(await read('live.size'),0)
  await until('soundContext.state==="suspended"')
  await read("dispatchEvent(new PageTransitionEvent('pageshow'))")
  await until('soundContext.state==="running"')
  await load()
  assert.deepEqual((await state()).rows,feed.rows)
  await until('decoded.size===21')
  await network(true)
  await tap('expand')
  assert.equal(await read("document.querySelector('main').dataset.mode"),'detail')
  assert.deepEqual((await state()).m,feed.m)
  await tap('expand')
  assert.equal(await read("document.getElementById('expand').dataset.view"),'off')
  await tap('sound')
  assert.equal((await state()).muted,true)
  await tap('L')
  assert.equal(await read('voices.length'),0)
  await until('soundContext.state==="suspended"')
  await tap('sound')
  assert.equal((await state()).muted,false)
  await until('soundContext.state==="running"')
  await viewport(1280,900,false)
  await wait(250)
  for(const code of ['KeyA','ArrowRight','ArrowLeft','KeyD']) await keypress(code)
  assert.equal((await state()).rows.slice(6).map(r=>r.side).join(''),'LRLR')
  assert.equal(await read('voices.length'),4)
  assert.equal(await read('overlaps'),0)
  await until('live.size===0')
  await wait(260)
  assert.equal(await amplitude(),0)
  console.log('In-game idle peak 0')
  assert.deepEqual(errors,[])
  console.log('PASS offline, reload, receipt, endless, restart, detail, sound, keyboard, console')
}
try { await play() } finally {
  proc.kill();server.close()
  await wait(400)
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})
}
