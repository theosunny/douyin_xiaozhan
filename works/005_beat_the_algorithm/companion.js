const pi=Math.PI,turn=2*pi
const red='#ff694d',gold='#ffc365',white='#f4f3ef'
function gradient(g,colors){
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function vertical(c,y,h,...colors){return gradient(c.createLinearGradient(0,y,0,y+h),colors)}
function glow(c,r,...colors){return gradient(c.createRadialGradient(0,0,0,0,0,r),colors)}
function rect(c,x,y,w,h,r,fill){
  c.fillStyle=fill
  if(!r){c.fillRect(x,y,w,h);return}
  c.beginPath();c.moveTo(x+r,y)
  c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r)
  c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();c.fill()
}
function disc(c,x,y,r,col){
  c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,turn);c.fill()
}
function screw(c,x,y){
  c.save();c.translate(x,y)
  disc(c,0,.8,5,'#575a5d');disc(c,0,0,5,'#08090a')
  disc(c,0,0,3.7,vertical(c,-4,8,'#80858a','#262729'))
  c.rotate(Math.cos(x+y)*2);rect(c,-3,-.75,6,1.5,.5,'#131416');c.restore()
}
function bake(w,h,draw){
  const el=document.createElement('canvas')
  el.width=w*3;el.height=h*3
  const c=el.getContext('2d');c.scale(3,3)
  draw(c)
  return (ctx,x,y)=>ctx.drawImage(el,x,y,w,h)
}
const cyan='#81eaff',orange='#ff5233'
function oval(c,x,y,w,h,color){
  c.save();c.translate(x,y);c.scale(w,h);disc(c,0,0,1,color);c.restore()
}
function path(c,points,color,width=0){
  c.beginPath();c.moveTo(...points[0])
  for(const pt of points.slice(1)){
    if(pt.length===4)c.quadraticCurveTo(...pt)
    else c.lineTo(...pt)
  }
  if(width){c.strokeStyle=color;c.lineWidth=width;c.lineJoin=c.lineCap='round';c.stroke()}
  else {c.closePath();c.fillStyle=color;c.fill()}
}
function star(c,x,y,r,col){
  const p=[]
  for(let i=0;i<8;i++){
    const a=i*pi/4,b=i%2?r*.29:r
    p.push([x+b*Math.cos(a),y+b*1.18*Math.sin(a)])
  }
  path(c,p,col)
}
function enamel(c,x,y,w,h,r,style='dark',down=0){
  const light=style==='ivory',on=style==='red'
  const border=light?'#fffef7':on?'#ffb38c':'#788490'
  const face=light?['#f8f8f3','#e1e3e2','#c2c9cc']:on?['#ff7650','#fc4926','#df3017']:['#4a555f','#36404a','#2c353f']
  const depth=light?9:5
  rect(c,x,y+1,w,h,r,'#59616a')
  rect(c,x,y,w,h-1,r,'#080e14')
  rect(c,x+2,y+2,w-4,h-5,r-2,light?'#7d878e':on?'#8a2516':'#151c24')
  y+=2+down
  const fh=h-depth-4-down
  rect(c,x+2,y,w-4,fh,r-2,vertical(c,y,fh,border,face[2],face[0]))
  rect(c,x+3,y+1.4,w-6,fh-3,r-3,vertical(c,y,fh,...face))
}
function head(c){
  c.translate(160,113)
  const metal=(y,h)=>vertical(c,y,h,'#fcfdf9','#d2d7dc','#929da6','#606d77')
  for(const a of [-1,1]){
    c.save();c.scale(a,1)
    rect(c,86,-33,40,75,17,'#0b1015')
    rect(c,99,-29,30,64,14,metal(-29,64))
    rect(c,98,-23,28,54,12,vertical(c,-23,54,'#f8f8ee','#c3cbd2','#929da7'))
    rect(c,112,-16,10,39,5,'#424c55');rect(c,114,-14,6,34,3,vertical(c,-15,35,'#ffb083',orange,'#b62314'))
    rect(c,88,-38,21,81,10,vertical(c,-38,81,'#a4aeb7','#434e58','#151d24'))
    c.restore()
  }
  rect(c,-104,-72,208,151,63,'#070e15')
  rect(c,-102,-71,204,146,61,vertical(c,-71,146,'#f7faf7','#9ca8af','#36404a','#182029','#98a4ab'))
  rect(c,-100,-69,200,141,59,vertical(c,-69,141,'#87949e','#414c57','#1f252b','#141a21'))
  rect(c,-96,-65,192,135,57,vertical(c,-65,135,'#515d68','#252d37','#1f252b','#303944'))
  // Split brow, polished inner gasket and smoked curved visor.
  rect(c,-24,-67,48,6,3,'#202832')
  for(let j=-2;j<=2;j++)rect(c,j*8-2,-66,4,3,1,j===0?orange:'#62717c')
  rect(c,-94,-55,188,117,51,vertical(c,-55,117,'#080e12','#414c55','#818d96'))
  rect(c,-92,-54,184,113,49,'#06090e')
  rect(c,-88,-50,176,105,46,vertical(c,-50,105,'#273842','#060e17','#070e15','#13222b'))
  path(c,[[-80,-15],[-70,-48,-37,-47],[39,-47],[61,-47,75,-30],[35,-43,-40,-19],[-85,-3,-80,-15]],'rgba(171,220,242,.09)')
  path(c,[[-75,-27],[-62,-46,-37,-45]],'rgba(234,253,255,.43)',2.4)
  path(c,[[73,35],[60,51,36,50]],'#354957',1.8)
  for(const a of [-1,1]){
    for(let j=0;j<3;j++)path(c,[[a*(57+j*5),21],[a*(54+j*5),27]],'#ff816f',2.8)
    screw(c,70*a,57)
  }
}
function face(c,mode,t,gaze,blink){
  const hot=mode==='hot',caught=mode==='caught',shades=mode==='shades'
  const light=hot||caught||shades?red:cyan
  c.save();c.translate(0,-3)
  c.save();c.scale(1,.58);disc(c,0,0,83,glow(c,83,hot?'#a02b13':'#113849','rgba(0,0,0,0)'));c.restore()
  if(shades){
    for(const d of [-1,1]){
      c.save();c.scale(d,1)
      path(c,[[3,-18],[74,-24],[67,5],[62,15,34,14],[10,14,3,-18]],'#070a10')
      path(c,[[3,-18],[74,-24],[67,5],[62,15,34,14],[10,14,3,-18]],orange,5)
      path(c,[[23,7],[39,-15],[51,-16],[33,9]],'#52616d')
      path(c,[[40,8],[55,-15]],'#8297a9',3);c.restore()
    }
    rect(c,-7,-19,14,6,2,red);star(c,54,-22,12,'#ffed99');star(c,-53,7,6,white)
  }else if(caught){
    path(c,[[-39,8],[0,-55,39,8]],'#f54a30',14)
    path(c,[[-39,6],[0,-56,39,6]],'#ffdbbd',6)
    star(c,55,-18,10,gold)
  }else if(mode==='dizzy'||hot||mode==='shock'){
    for(const a of [-1,1]){
      c.save();c.translate(a*34,-3);if(mode==='dizzy') c.rotate(a*t*.008)
      if(hot){
        for(const k of [-1,1]){
          path(c,[[-14,-16*k],[14,16*k]],'#ff4628',10)
          path(c,[[-14,-16*k],[14,16*k]],'#ffe3ac',4)
        }
      }else if(mode==='shock'){
        disc(c,0,0,22,white);disc(c,a*-2,0,10,'#071420');disc(c,-4,-4,3,cyan)
      }else{
        const points=[]
        for(let i=0;i<94;i++){const a=i*.17;points.push([i*.245*Math.cos(a),i*.245*Math.sin(a)])}
        path(c,points,cyan,4.5)
      }
      c.restore()
    }
  }else{
    const scorn=mode==='scorn', tracking=mode==='tracking'
    c.save();c.translate(gaze*19,scorn?0:-5)
    c.scale(1,scorn?.83:blink)
    disc(c,0,0,37,'#17748b')
    disc(c,0,0,35,vertical(c,-34,68,'#fcfdf9','#f4fdff','#a4e2ec'))
    c.translate(gaze*6,3)
    disc(c,0,0,29,vertical(c,-28,56,'#194456','#21b8db','#a5f9ff'))
    disc(c,0,-1,24,'#071320');disc(c,-9,-12,8.3,white);disc(c,9,9,4.2,'#aff4ff')
    star(c,12,-10,4,cyan)
    if(tracking){
      path(c,[[-39,-44],[40,-44],[40,-25],[-40,-12]],'#0c1721')
      path(c,[[-32,-15],[31,-27]],gold,3)
    }
    if(scorn){
      path(c,[[-38,-41],[38,-41],[38,4],[-38,-9]],'#111e2a')
      path(c,[[-34,-9],[33,3]],cyan,3)
      star(c,38,7,6,gold)
    }
    c.restore()
  }
  if(caught||shades){
    path(c,[[-16,23],[0,32,19,20],[6,52,-16,23]],'#fff1dc')
    path(c,[[-10,30],[3,34,12,27]],red,2)
  }else if(mode==='shock')oval(c,0,27,6,8,cyan)
  else if(hot||mode==='dizzy')path(c,[[-14,31],[-8,21,0,29],[6,35,13,26]],light,3.6)
  else if(mode==='tracking')path(c,[[-11,34],[12,34]],gold,3)
  else if(mode==='scorn')path(c,[[-5,33],[14,38,23,23]],cyan,3)
  else path(c,[[-9,36],[0,45,9,36]],cyan,3)
  c.restore()
}
// Shared visual language with the WeChat edition. All times are milliseconds.
export function expression(s,t){
  const f=s.fx
  if(!s.m.n && s.taunt && t-s.taunt.start<s.taunt.duration) return 'scorn'
  if(!f || t-f.time>1600) return s.m.n>=4?'tracking':'idle'
  if(f.hit) return f.aiStreak>=3?'shades':'caught'
  return f.hot?'hot':s.m.combo===2?'dizzy':'shock'
}

function antenna(c,swing,extension,hot){
  c.save();c.translate(0,-69);c.rotate(swing)
  const h=32+extension
  rect(c,-3,-h,6,h+1,3,'#162330')
  rect(c,-1.8,-h,3.6,h+1,1.5,'#c0cbd1')
  for(let i=0;i<4;i++){
    const y=-6-i*(h-12)/4
    path(c,[[-5,y+2],[5,y-1]],'#3e4851',5)
    path(c,[[-5,y+1],[5,y-2]],'#b0c2cf',2.3)
  }
  c.translate(0,-h)
  if(hot){
    for(const sign of [-1,1]){
      path(c,[[sign*10,-9],[sign*17,-22],[sign*16,-12],[sign*24,-17],[sign*12,-4]],gold)
    }
  }
  disc(c,0,0,12,'#611e14')
  disc(c,0,-1,11,vertical(c,-12,22,'#ffb27b','#ff4723','#9f1d0a'))
  oval(c,-3,-6,4,2.5,'#fff3cb')
  c.restore()
}

function robot(c,x,y,scale,state,t){
  const mode=expression(state,t)
  const f=state.fx,age=f?Math.max(0,t-f.time):9999
  const hot=mode==='hot',snap=mode==='shock',proud=mode==='caught'||mode==='shades'
  const u=state.reduced?1700:Math.max(0,age-(proud?40:0)),clock=state.reduced?0:proud&&age<=40?f.time:t
  const gaze=mode==='scorn'?-.86:mode==='tracking'?state.look:Math.tanh(2.6*Math.cos(clock*.0019))*.8
  const blink=1-.95*Math.max(0,1-Math.abs(clock%3800-2900)/105)
  const bounce=Math.exp(-u/210)*Math.cos(u*.023)
  const damp=Math.exp(-u/360)*Math.sin(u*.036)
  const swing=hot?.55+damp*.55+.32*Math.sin(clock*.045):snap?-.62+damp*.55:mode==='dizzy'?-.4+.45*Math.cos(u*.017):proud?-.21+.32*damp+.17*Math.sin(clock*.024):
    mode==='scorn'?-.96:.24*gaze+.06*Math.sin(clock*.004)
  c.save();c.translate(x,y);c.scale(scale,scale)
  for(let i=1;i<=8;i++)oval(c,0,101,48+i*6,i*1.3,'rgba(0,0,0,.093)')
  c.translate(0,Math.sin(clock*.0036)*2.5+(proud?5:-9)*bounce)
  c.rotate(mode==='dizzy'?.12*Math.sin(u*.018):hot?.11+.06*damp:snap?-.12-bounce*.07:proud?-.063+.06*damp:gaze*.042)
  const punch=proud?.07+.115*bounce:hot||snap?-.07-.09*bounce:0
  c.scale(1+punch+.045*damp,1+punch-.06*damp)
  rect(c,-47,53,94,43,20,'#0a1016')
  rect(c,-44,55,88,38,17,vertical(c,66,28,'#343e47','#d8dddc','#89949c'))
  rect(c,-21,78,42,10,5,'#1f252b')
  for(let i=-1;i<=1;i++)rect(c,i*9-2.5,80,5,5,2,i===0?orange:'#848e94')
  antenna(c,swing,hot?8+4*Math.sin(clock*.04):8*damp,hot)
  rect(c,-15,-77,30,14,6,'#808c98')
  if(!robot.shell)robot.shell=bake(320,226,head)
  robot.shell(c,-160,-113)
  if(hot){
    c.save();c.globalCompositeOperation='lighter'
    c.globalAlpha=.52+.14*Math.cos(clock*.018)
    rect(c,-99,-68,198,140,60,vertical(c,-68,140,'#fa3315','#50170b','#ff370e'))
    c.restore()
  }
  face(c,mode,clock,gaze,blink)
  for(const d of [-1,1]){
    c.save();c.translate(d*(proud?87:81),proud?46+6*Math.sin(clock*.023):70)
    c.rotate(d*(proud?.46:-.23));c.scale(proud?1.19:1,proud?1.19:1)
    rect(c,-21,-16,42,36,15,'#10171e')
    rect(c,-19,-14,38,31,13,vertical(c,-14,31,'#fcfdf9','#d2d7dc','#7a8792'))
    for(let j=-1;j<=1;j++)rect(c,j*9-3,-10,6,12,3,vertical(c,-10,12,'#fcfdf9','#b2bec5'))
    rect(c,-9,8,18,4,2,orange);c.restore()
  }
  if(snap||mode==='dizzy'){
    c.translate(0,Math.sin(u*.015)*5)
    path(c,[[76,-64],[102,-34,80,-29],[57,-29,76,-64]],'#71d8ff')
    oval(c,73,-39,3,5,white)
  }
  if(hot){
    for(const d of [-1,1]){
      for(let i=0;i<6;i++){
        const k=((clock%850)/850+i/6)%1
        c.save();c.globalAlpha=.88*(1-k*.9)
        const px=(72+40*k+8*Math.sin(k*9))*d,py=-45-75*k
        for(let j=0;j<3;j++)disc(c,px+(j-1)*9,py-j%2*7,7+k*12,'#dde1df')
        c.restore()
      }
      for(let i=0;i<5;i++)star(c,d*(48+i*17),-77+35*Math.sin(i*5+clock*.006),3+i,gold)
      path(c,[[d*113,-39],[d*125,-56],[d*122,-41],[d*137,-48],[d*119,-24]],'#ffbb37')
    }
  }
  c.restore()
}

export {vertical,rect,screw,disc,enamel,path,star,robot,white,gold,orange,cyan}
