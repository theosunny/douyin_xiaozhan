import {lines,aiBadge,callout} from './lines.js'
import {MODES,limits,direction,initial,observe,predict} from './oracle.js'
import {vertical,rect as box,screw,disc,enamel,path,star,robot,white,gold as amber,orange,cyan} from './companion.js'

const ink='#09111a', red='#ff6347', sin=Math.sin,cos=Math.cos
const clamp=x=>Math.max(0,Math.min(1,x))
const keyX=side=>side==='L'?75:225
const feedLens={y:211,scale:.935}, detailLens={y:223,scale:.83}
export const lensGeometry=view=>view?detailLens:feedLens
const line=(c,x,y,a,b,col,w=1)=>path(c,[[x,y],[a,b]],col,w)
const print=(c,text,x,y,size,col=white)=>caption(c,text,x,y,size,col,75,800)
function caption(c,text,x,y,size,col=white,width=274,weight=750){
  c.fillStyle=col
  c.font=weight+' '+size+'px "PingFang SC",system-ui,sans-serif'
  c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y,width)
}
function plate(w,h,d,paint){
  const el=document.createElement('canvas')
  el.width=w*d;el.height=h*d
  const g=el.getContext('2d')
  g.scale(d,d);paint(g)
  return c=>c.drawImage(el,0,0,w,h)
}

export function cabinet(canvas,x,y,scale,d){
  const w=innerWidth,h=innerHeight
  canvas.width=w*d;canvas.height=h*d
  const c=canvas.getContext('2d')
  c.scale(d,d)
  box(c,0,0,w,h,0,vertical(c,0,h,'#16212a','#0c141d','#1b252f'))
  c.translate(x,y);c.scale(scale,scale)
  const shell=(pad,dy,col)=>box(c,-6-pad,-13-pad+dy,312+2*pad,668+2*pad,39+pad,col)
  shell(7,12,'#080f17')
  shell(5,7,vertical(c,0,638,'#657382','#1a232c','#303e49'))
  shell(3,1,'#101821')
  shell(2,0,vertical(c,-18,673,'#8796a1','#485763','#131c24','#596772'))
  shell(0,0,vertical(c,-17,674,'#384550','#232f3b','#1b252e','#2b3741'))
  let seed=232
  const grain=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let i=0;i<6500;i++){
    c.fillStyle=grain()>.5?'#f8fcff07':'#050a120a'
    c.fillRect(grain()*290,grain()*638,grain()*13,.55)
  }
  for(const px of [13,287]) screw(c,px,639)
  for(let j=-6;j<=6;j++){
    box(c,148+j*9,635,4,11,2,'#495863')
    box(c,148+j*9,634,4,10,2,'#0d151f')
  }
  for(let j=-5;j<=5;j++)box(c,337,309+11*j,24,5,2.5,'#070f16')
}
function viewport(c){
  box(c,0,79,300,292,31,'#63727e')
  box(c,0,77,300,292,31,'#080e16')
  box(c,3,81,294,285,29,vertical(c,81,285,'#101821','#263746','#101922'))
  for(let i=0;i<34;i++)for(let j=0;j<31;j++)disc(c,18+i*8,103+j*8,.83,'#a1dfff17')
  for(const x of [21,279]){
    screw(c,x,102);screw(c,x,344)
    for(let j=-2;j<=2;j++){
      box(c,x-5,214+j*7,10,4,2,'#4e6070')
      box(c,x-5,213+j*7,10,3.5,1.7,ink)
    }
  }
}
export function wordmark(c,x,y,scale=1){
  c.save();c.translate(x,y);c.scale(scale,scale)
  for(const d of [-1,1]){
    for(let i=0;i<2;i++){
      const X=d*(55+i*6)
      box(c,X-2,-7+i*2,4,16-i*4,2,ink)
      box(c,X-2,-9+i*2,4,16-i*4,2,i?'#788793':orange)
    }
  }
  caption(c,'看你了',0,3,30,ink,100,900)
  caption(c,'看你了',0,0,30,white,100,900)
  c.restore()
}

function header(c,s){
  const {m,rows,view,report,endless,lock}=s
  wordmark(c,endless?109:129,26,endless?.81:1)
  if(report) return
  const pitch=217/s.limit
  box(c,4,57,221,11,5,'#495663')
  box(c,4,56,221,11,5,ink)
  for(let i=0;i<s.limit;i++){
    const row=rows[i]
    box(c,6.5+i*pitch,58,pitch-1,7,1.4,row?row.hit?red:amber:i===m.n?white:'#414e5a')
  }
  const count=endless?m.n+'/∞':String(m.n).padStart(2,'0')+'/'+s.limit
  caption(c,count,263,62,17,white,70,800)
  if(view && (m.n<s.limit || endless)){
    box(c,32,86,236,23,10,ink)
    caption(c,'下步猜'+direction(lock.prediction)+'   '+Math.round(lock.confidence*100)+'%  ·  '+lock.expert,150,98,13,cyan,222)
  }
}
function nameplate(c,s,now){
  const {m,fx}=s,active=!!m.n
  const lamp=!fx?cyan:fx.hit?red:amber
  const x=active?13:57,w=active?191:186
  box(c,x,329,w,30,15,'#3d4a55')
  box(c,x,327,w,31,15,ink)
  disc(c,x+16,342,3.5,lamp)
  caption(c,'读心之眼 · Lv.'+m.level,active?95:156,342,15,white,117,800)
  if(active){
    caption(c,fx.hot?'过热':fx.hit?'锁定':'失焦',177,342,13,lamp,41)
    enamel(c,211,321,82,45,16,'red')
    line(c,226,330,226,349,white,2)
    path(c,[[227,331],[232,328,240,332],[237,337],[240,342],[233,339,227,342]],white)
    caption(c,'投降',264,340,16,white,38,850)
  }
  if(fx?.tie || (!active && now<s.evolvingUntil)){
    box(c,20,285,260,32,12,ink)
    caption(c,active?'追平个人纪录！再骗 1 次破纪录！':'AI Lv.'+m.level+' 进化升级 · 已记住你的套路',150,301,16,amber,251,850)
  }
}
function selector(c,selected,y){
  const pitch=288/limits.length
  box(c,2,y-25,296,53,18,'#52616d')
  box(c,2,y-26,296,53,18,ink)
  limits.forEach((n,i)=>{
    const x=6+pitch*(i+.5),active=n===selected
    enamel(c,x-pitch/2,y-24,pitch,49,15,active?'red':'dark',active?2:0)
    caption(c,n+'步',x,y-9+Number(active),16,white,49,850)
    caption(c,MODES[n].name,x,y+8+Number(active),11.5,active?'#fff3dd':'#d0d9e0',48)
  })
}
function duel(c,fx,m,rate) {
  const {hit,prediction,side,voice}=fx
  const accent=hit?'#ff7062':amber
  caption(c,'它猜'+direction(prediction)+'  ·  你选'+direction(side),93,398,19)
  caption(c,hit?'被看穿！':'骗过了！',241,398,19,accent)
  caption(c,'「'+lines[voice]+'」',150,432,17,accent,272,650)
  line(c,17,451,283,451,'#404549')
  const miss={'反演镜像':'反着猜也没用，你又变招了','跨局记忆':'上把的习惯，这次不灵了','周期口诀':'你打乱了原来的节拍'}
  const reason=(!hit && miss[fx.expert]) || fx.reason || '校准中'
  caption(c,reason,107,470,14.5,'#dde0e0',186,550)
  line(c,206,459,206,480,'#45494a')
  caption(c,'AI命中',230,470,12,'#caced0',43)
  print(c,rate+'%',269,470,14,accent)
}
function readout(c,s,now){
  const {fx,m,taunt}=s
  if(m.n){
    box(c,2,377,296,115,19,'#4e5d69')
    box(c,2,375,296,115,19,'#0b141d')
    box(c,5,378,290,109,16,vertical(c,378,109,'#15202b','#101921'))
    duel(c,fx,m,Math.round(m.hits*100/m.n))
  }else{
    if(taunt && now-taunt.start<taunt.duration){
      caption(c,'「'+lines[taunt.voice]+'」',150,393,16,'#ff8872',284)
      caption(c,'重新选步数，随时再战',150,421,16)
    }else{
      caption(c,'每轮按左或右，它提前猜你的选择。',150,391,16)
      caption(c,'别被看穿！',150,422,22,amber,260,900)
    }
    selector(c,s.next,468)
  }
}
function impact(c,message,x,y,age,hot,reduced){
  const k=reduced?1:1+.13*Math.exp(-age*6)*sin(age*34)
  c.save();c.translate(x,y);c.rotate(hot?-.045:.045);c.scale(k,k)
  c.font='900 21px "PingFang SC",system-ui,sans-serif'
  c.lineJoin='round';c.textBaseline='middle';c.textAlign='center'
  const width=message.length>9?244:158
  for(const [depth,col,w] of [[4,hot?'#632112':'#102431',10],[1,hot?'#f33813':'#13637b',8]]){
    c.lineWidth=w;c.strokeStyle=col;c.strokeText(message,0,depth,width)
  }
  c.fillStyle=hot?'#fff8e3':'#ffda74'
  c.fillText(message,0,0,width)
  c.restore()
}
function beam(c,s,u){
  if(!s.fx?.hit || u>.6)return
  const d=s.fx.side==='L'?-1:1
  const pts=[[150+d*98,lensGeometry(s.view).y+41],[150+d*147,298],[150+d*152,462],[150+d*88,523]]
  c.save();c.globalAlpha=clamp((.6-u)/.3)
  for(const [col,w] of [['#ff412125',13],['#fa301780',7],['#ff4925',4],['#fff7b4',1.5]])path(c,pts,col,w)
  star(c,...pts[0],12,'#fff2a7')
  c.restore()
}
function jaws(c,u,reduced){
  const gap=reduced?0:5*Math.exp(-u*15)*cos(u*56)
  for(const dx of [-1,1])for(const dy of [-1,1]){
    c.save();c.scale(dx,dy);c.translate(59+gap,42+gap*.45)
    const p=[[-24,0],[-9,0],[0,-10],[0,-24]]
    path(c,p,'#791507',12);path(c,p,'#ff391b',9);path(c,p,'#fff2ba',3)
    disc(c,-6,-6,4,'#c92714');disc(c,-6,-6,2,'#ffde96')
    if(!reduced && u<.31){
      const a=8+u*65
      c.globalAlpha=clamp(1-u*3.3)
      for(let i=0;i<3;i++){
        const p=.25+i*.54
        line(c,cos(p)*a,sin(p)*a,cos(p)*(a+10),sin(p)*(a+10),i===1?white:amber,2.4)
      }
    }
    c.restore()
  }
}
function target(c,x,y,label){
  c.save();c.translate(x,y)
  for(const a of [-1,1])for(const b of [-1,1]){
    path(c,[[a*36,b*21],[a*48,b*21],[a*48,b*10]],'#c4321c',2.2)
  }
  box(c,-26,22,52,19,7,'#b52b16')
  caption(c,label,0,31,13,white,49,850)
  c.restore()
}
export function keyPair(c,s,t,u){
  const {fx,m}=s,age=fx?Math.max(0,t-fx.time)/1000:100
  for(const side of ['L','R']){
    const x=keyX(side),d=side==='L'?-1:1
    const selected=fx?.side===side,hit=selected && fx.hit
    const a=hit?u:age
    const press=!selected?0:s.held||a<.045?8:8*Math.exp(-(a-.045)*27)*cos((a-.045)*45)
    c.save();c.translate(x,563)
    enamel(c,-71,-61,142,120,26,'ivory',Math.max(0,press))
    c.translate(0,press*.6)
    if(selected){
      c.globalAlpha=.18+.82*clamp(1-a/1.1)
      box(c,-67,-57,134,103,21,vertical(c,-56,103,hit?'#ff614829':'#fff9c04a',hit?'#ff4528ab':'#ffb229cb'))
      c.globalAlpha=1
    }
    for(let j=-2;j<=2;j++)box(c,j*7-1.5,17,3,9,1.5,'#909ca3')
    caption(c,'按'+direction(side),-12,-8,23,hit?'#721700':'#1b2834',49,900)
    path(c,[[30-d*8,-18],[30+d*9,-8],[30-d*8,2]],hit?'#9f190b':'#354250')
    if(hit && a<.95)jaws(c,a,s.reduced)
    if(selected){
      box(c,-27,15,54,19,7,hit?'#b12112':'#593410')
      caption(c,(hit?'AI猜':'你选')+direction(side),0,24,13,white,49)
    }
    c.restore()
  }
  if(!fx){
    const scan=s.reduced?1:Math.tanh(2.6*cos(t*.0019))/Math.tanh(2.6)
    c.save();c.globalAlpha=clamp((Math.abs(scan)-.48)*2)
    target(c,150+75*scan,555,'AI');c.restore()
    return
  }
  if(!fx.hit) target(c,keyX(fx.prediction),555,'AI猜'+direction(fx.prediction))
  const ai=fx.hit
  const message=fx.record?'NEW RECORD！刷新纪录':ai?aiBadge(fx.aiStreak)||'抓到了！':
    m.combo>1?'COMBO ×'+m.combo+(m.combo>=5?' 绝世！':m.combo>=3?' 决胜！':''):'反杀！'
  const long=fx.record || m.combo>1 || fx.aiStreak>=3
  if(long || age<1.35)impact(c,message,long?150:keyX(fx.side),509,u,ai,s.reduced)
}

export function renderer(canvas,d){
  const c=canvas.getContext('2d')
  canvas.width=384*d;canvas.height=686*d
  const screen=plate(300,373,d,viewport)
  // Bake both impact frames on idle frames, one per tick. Simulate on an
  // isolated model. The live model only ever observes the actual input.
  let opener
  return function draw(s,now) {
    const {m,fx,lock}=s
    if(!m.n && !s.endless) {
      paint(c,s,now)
      if(opener?.lock!==lock || opener.view!==s.view) {
        opener={lock,view:s.view}
        return
      }
      if(opener.R) return
      const side=opener.L?'R':'L'
      const copy=initial(m.dna)
      const row=observe(copy,lock,side,0)
      row.aiStreak=Number(row.hit)
      row.voice=callout([],row.hit,copy.combo,row.aiStreak)
      row.time=now
      const frame=document.createElement('canvas')
      frame.width=canvas.width; frame.height=canvas.height
      paint(frame.getContext('2d'),{...s,m:copy,rows:[row],fx:row,held:true,lock:predict(copy,s.limit)},now)
      opener[side]=frame
      return
    }
    const frame=m.n===1 && fx && !fx.record && opener?.[fx.side]
    opener=null
    if(frame && now===fx.time) {
      c.setTransform(1,0,0,1,0,0)
      c.clearRect(0,0,canvas.width,canvas.height)
      c.drawImage(frame,0,0)
      fx.heldFrame=true
      return
    }
    paint(c,s,now)
  }
  function paint(c,s,now) {
    const {fx,pressure,report,view}=s
    const hit=fx?.hit
    const age=fx?Math.max(0,(now-fx.time)/1000):50
    const a=hit?Math.max(0,age-.04):age
    if(hit && age<.04 && fx.heldFrame && !report) return
    if(hit && age<.04) fx.heldFrame=true
    c.setTransform(d,0,0,d,42*d,24*d)
    c.clearRect(-42,-24,384,686)
    if(report){
      header(c,s)
      box(c,1,85,298,12,6,'#080e16')
      caption(c,'「'+lines[s.ending]+'」',150,68,15,white,288)
      selector(c,s.next,529)
      return
    }
    screen(c)
    const lens=lensGeometry(view)
    if(hit && a<.38 && !s.reduced){
      c.save()
      c.globalAlpha=clamp(1-a/.38)
      for(const dx of [-1,1]) for(const dy of [-1,1]){
        for(let j=0;j<3;j++){
          const x=150+dx*(129-j*15),y=lens.y+dy*(65+j*19)
          path(c,[[x,y],[x-dx*7,y+dy*3],[150+dx*63,lens.y+dy*28]],j===1?'#ffde93':'#ff5a33')
        }
      }
      c.restore()
    }
    const zoom=lens.scale*(hit && age<1.6?.93:1)
    robot(c,150,lens.y,zoom,s,now)
    if(pressure>0){
      for(const side of [-1,1])for(let i=0;i<pressure*10;i++){
        box(c,148+side*(135-i*6),314,4,5,2,pressure>.7?red:amber)
      }
    }
    header(c,s)
    beam(c,s,a)
    nameplate(c,s,now)
    readout(c,s,now)
    keyPair(c,s,now,a)
  }
}
