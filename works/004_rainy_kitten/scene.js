export const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v));
export const ease=(a,b,rate,dt)=>a+(b-a)*(1-Math.exp(-dt*rate));
const mix=(a,b,f)=>a+(b-a)*f;
const tau=Math.PI*2;
const art={
  towel:[129,55,503,438], cup:[928,68,423,390],
  knit:[55,526,629,481], blanket:[739,550,781,471]
};
function ellipse(g,x,y,w,h,color,line=0){
  g.beginPath();
  g.ellipse(x,y,w,h,0,0,tau);
  if(line){g.strokeStyle=color;g.lineWidth=line;g.stroke()}
  else {g.fillStyle=color;g.fill()}
}
function glow(g,x,y,w,h,c){
  g.save();
  g.translate(x,y);g.scale(w,h);
  const grad=g.createRadialGradient(0,0,0,0,0,1);
  grad.addColorStop(0,c);grad.addColorStop(1,c.slice(0,7)+'00');
  g.fillStyle=grad;g.fillRect(-1,-1,2,2);
  g.restore();
}
function paper(){
  const g=document.querySelector('#paper').getContext('2d');
  g.beginPath();g.moveTo(6,2);g.lineTo(595,4);g.lineTo(598,328);
  for(let x=596;x>0;x-=5) g.lineTo(x,330+Math.random()*6);
  g.closePath();g.clip();
  g.fillStyle='#e4d9c9';g.fillRect(0,0,600,336);
  for(let i=0;i<20000;i++){
    g.fillStyle=i%2?'#714c2720':'#fff6e251';
    g.fillRect(Math.random()*600,Math.random()*336,Math.random()*3,1);
  }
  g.save();g.translate(513,72);g.rotate(.32);
  g.strokeStyle='#954235b3';g.lineWidth=3;g.strokeRect(-31,-31,62,62);
  g.font='bold 41px serif';g.fillStyle='#954235cf';g.fillText('宿',-20,14);
  g.restore();
}

// The ground and the front flaps use exactly the same projection.
export class Scene {
  constructor([door,,cloth]){
    this.door=door;this.cloth=cloth;
    this.bg=document.querySelector('#house');
    this.cat=document.querySelector('#cat');
    this.fg=document.querySelector('#rain');
    this.g=this.fg.getContext('2d');
    this.reset();
    this.rain=Array.from({length:70},()=>[Math.random()*460-10,Math.random()*844,Math.random()]);
    this.mesh=Array.from({length:25},()=>({y:0,v:0}));
    paper();
    this.resize();
    window.addEventListener('resize',()=>this.resize());
  }
  reset(){
    this.drops=[];
    this.waves=[];
    this.last=0;
    this.dish=0;this.warm=0;
  }
  resize(){
    const w=innerWidth,h=innerHeight,r=Math.min(2,devicePixelRatio);
    const scale=this.scale=Math.min((w-78)/312,(h-72)/772);
    const x=this.x=(w-78-scale*312)/2,y=this.y=(h-844*scale)/2;
    this.r=r;
    for(const cv of [this.bg,this.fg]){
      cv.width=w*r;cv.height=h*r;
      cv.getContext('2d').setTransform(r*scale,0,0,r*scale,x*r,y*r);
    }
    Object.assign(this.cat.style,{width:340*scale+'px',height:300*scale+'px',
      left:x+'px',top:y+230*scale+'px'});
    const g=this.bg.getContext('2d');
    g.fillStyle='#151d20';g.fillRect(-2000,-2000,4000,4000);
    // Preserve the perspective through the box. Extend wall and floor at the edges.
    const l=-x/scale, top=-y/scale, right=(w-x)/scale, bottom=(h-y)/scale;
    const tile=(sy,sh,dy,dh)=>{
      const src=[0,378,650,708,756], dest=[-12,171,294,312,right];
      if(l < -12) g.drawImage(this.door,0,sy,15,sh,l,dy,-11-l,dh);
      for(let i=0;i<4;i++) g.drawImage(this.door,src[i],sy,src[i+1]-src[i],sh,
        dest[i],dy,dest[i+1]-dest[i]+.45,dh);
    };
    tile(0,430,top,272-top);
    tile(430,690,271.9,365.7);
    tile(1120,224,637.5,bottom-637.5);
    // Lift the loose saucer out of the background into the action layer.
    const slate=document.createElement('canvas');
    slate.width=272;slate.height=204;
    const sg=slate.getContext('2d');
    sg.drawImage(this.door,13,1141,259,188,0,0,272,204);
    sg.globalCompositeOperation='destination-in';
    sg.scale(1,.75);
    const feather=sg.createRadialGradient(136,136,96,136,136,136);
    feather.addColorStop(0,'#151d20');feather.addColorStop(1,'#151d2000');
    sg.fillStyle=feather;sg.fillRect(0,0,272,272);
    g.save();
    g.beginPath();g.moveTo(-12,526);g.lineTo(51,538);g.lineTo(171,616);g.lineTo(156,670);
    g.lineTo(-12,670);g.clip();
    g.drawImage(slate,-3,542,136,102);
    g.restore();
    const shade=g.createLinearGradient(0,top,0,bottom);
    for(const [v,c] of [[0,'#0b141bed'],[.27,'#0a141b22'],[.52,'#151d2000'],[.78,'#10171f47'],[1,'#071118d9']]) shade.addColorStop(v,c);
    g.fillStyle=shade;g.fillRect(l,top,right-l,bottom-top);
    const edge=g.createLinearGradient(270,0,Math.max(350,right),0);
    edge.addColorStop(0,'#10182000');edge.addColorStop(.48,'#08131a88');edge.addColorStop(1,'#08131ae5');
    g.fillStyle=edge;g.fillRect(270,top,right-270,bottom-top);
    glow(g,183,435,158,65,'#100e0ce8');
    glow(g,178,458,82,17,'#190f0ad0');
    glow(g,192,444,72,17,'#170f0dd1');
  }
  local(e){return [(e.clientX-this.x)/this.scale,(e.clientY-this.y)/this.scale]}
  spray(x,y,n){
    for(let i=0;i<n;i++){
      const a=(i+.5)/n*Math.PI;
      this.drops.push({x:x+Math.cos(a)*56,y:y+Math.random()*23,
        vx:Math.cos(a)*(98+Math.random()*105),vy:-Math.sin(a)*(138+Math.random()*120),
        r:1.1+Math.random()*1.35,age:0});
    }
  }
  ripple(){this.waves.push(0)}
  weather(t,dt,calm){
    const g=this.g;
    g.lineWidth=.76;
    for(const [x0,y0,k] of this.rain){
      const y=(y0+t*(334+k*293))%890-30, x=x0-y*.09;
      if(x<277 && y<545 || (x<311 && y<622)) continue;
      g.strokeStyle='rgba(201,222,225,'+(.06+k*.34)*(1-calm*.64)+')';
      g.beginPath();g.moveTo(x,y);g.lineTo(x+2*k,y-10-28*k);g.stroke();
    }
    for(let i=0;i<12;i++){
      const v=(i*.61+t*.78)%1;
      const x=i<5?325+(i*37)%59:(i*91)%396;
      const y=i<5?329+(i*61)%304:690+(i*47)%175;
      g.globalAlpha=(1-v)*.48;
      ellipse(g,x,y,2+v*19,.6+v*5,'#b7ced1',.7);
    }
    g.globalAlpha=1;
    for(const d of this.drops){
      d.age+=dt;d.x+=dt*d.vx;d.vy+=dt*695;d.y+=dt*d.vy;
      g.save();g.translate(d.x,d.y);g.rotate(-Math.atan2(d.vx,d.vy));
      g.globalAlpha=clamp((.73-d.age)*5);
      ellipse(g,0,0,d.r,d.r*1.55,'#a8d0de90');
      ellipse(g,0,0,d.r,d.r*1.55,'#e4f3f1',.64);
      ellipse(g,-.6,1,d.r*.48,d.r*.61,'#fff8e2');
      g.restore();
    }
    this.drops=this.drops.filter(d=>d.age<.73 && d.y<585);
  }
  clothSprite(name,x,y,w,angle=0){
    const g=this.g,a=art[name], h=w*a[3]/a[2];
    g.save();g.translate(x,y);g.rotate(angle);
    g.drawImage(this.cloth,...a,-w/2,-h/2,w,h);
    g.restore();
  }
  towel(x,y,w,hold,p,t){
    const g=this.g;
    const [sx,sy,sw,sh]=art.towel;
    const h=w*sh/sw;
    const drag=clamp((p?.vx||0)/420,-1,1);
    g.save();
    g.translate(x,y);
    g.rotate(.12+hold*(.24+.09*Math.sin(t*7)+drag*.28));
    // The fingertip pins the near corner. Successive folds trail the hand.
    for(let i=0;i<16;i++){
      const u=i/16;
      const bend=hold*u*(drag*9+Math.sin(9*u+t*4)*2);
      g.drawImage(this.cloth,sx+u*sw,sy,sw/16,sh,
        w*(u-.5),-h/2+bend,w/16+.45,h-hold*4*Math.sin(u*3.14));
    }
    g.restore();
  }
  steam(x,y,t){
    const g=this.g;
    for(let i=0;i<3;i++){
      g.beginPath();
      for(let j=0;j<23;j++){
        const u=j/22;
        g.lineTo(x+(i-1)*9+Math.sin(u*7+i+t*2)*u*8, y-u*(34+9*Math.sin(t+i)));
      }
      g.strokeStyle='rgba(251,240,220,'+(.105+.058*Math.sin(t*3+i))+')';
      g.lineWidth=1.35+i*.6;g.stroke();
    }
  }
  water(s,dt){
    const g=this.g;
    const x=mix(62,135,this.dish),y=mix(599,480,this.dish);
    const k=1+this.dish*.35;
    glow(g,x,y+16,58*k,25*k,'#0b0c0fd9');
    g.save();
    g.translate(x,y);g.scale(k,k);
    g.beginPath();g.ellipse(0,0,42,30,-.22,0,tau);g.clip();
    g.drawImage(this.door,75,976,168,120,-45,-32,90,64);
    if(s.water){
      ellipse(g,0,-2,27+s.water*6,14+s.water*6,'#adcdca85');
      ellipse(g,0,-2,27+s.water*6,14+s.water*6,'#f8f3d7ac',.93);
      if(s.flow && (!this.waves.length || this.waves.at(-1)>.23)) this.ripple();
      this.waves=this.waves.map(a=>a+dt*1.35).filter(a=>a<1);
      for(const a of this.waves){
        g.globalAlpha=1-a;
        ellipse(g,0,-3,29*a,16*a,'#faf6df',1);
        ellipse(g,0,-2,29*a,16*a,'#476062',.64);
      }
    }
    g.restore();
    if(s.water && this.dish>.1) this.steam(x+20,y-9,s.t);
    // The muzzle reaches over the back rim, the front rim stays in front.
    if(s.act==='drink' && s.pose===1){
      g.save();
      g.beginPath();g.ellipse(131,441,46,43,0,0,tau);g.clip();
      g.drawImage(this.cat,0,230,340,300);
      g.restore();
    }
    if(s.act!=='pour' && s.tilt<.01) return;
    const v=s.tilt, cx=244-12*v,cy=563-222*v;
    if(s.flow){
      const lipX=cx-42*Math.cos(v)-19*Math.sin(v),lipY=cy-19*Math.cos(v)+42*Math.sin(v);
      g.beginPath();g.moveTo(lipX,lipY);
      g.quadraticCurveTo(143+Math.sin(s.t*12),lipY+4,135,476);
      g.strokeStyle='#a7d5d492';g.lineWidth=1+3*s.flow;g.stroke();
      g.strokeStyle='#fff5dfe3';g.lineWidth=.88;g.stroke();
      ellipse(g,135,476,4+Math.sin(31*s.t),1.8,'#eff6f2');
    }
    if(v<.05) glow(g,cx,cy+26,63,27,'#080c10d6');
    glow(g,cx,cy,80,82,'#f6d29848');
    this.clothSprite('cup',cx,cy,96,-v);
    this.steam(cx-10,cy-24,s.t);
    if(v<.05) this.hint(237,501,s.t,-.98);
  }
  hint(x,y,t,angle){
    const g=this.g;
    g.save();g.translate(x,y);g.rotate(angle);
    const a=(t*.48)%1;
    g.globalAlpha=Math.sin(a*Math.PI)*.86;
    g.strokeStyle='#faf4df';g.lineWidth=1.5;
    g.setLineDash([1.2,4.5]);g.beginPath();g.moveTo(0,0);g.lineTo(0,-34*a);g.stroke();
    g.setLineDash([]);ellipse(g,0,-34*a,4.5,4.5,'#fff5dc',1.65);
    g.restore();
  }
  sweater(s,dt,p){
    const g=this.g;
    const sleep=s.act==='sleep', v=s.lift;
    const x=mix(164,235,v),y=mix(690,399,v)-s.breath*3;
    if(v<.9){
      glow(g,x,y+27,99,42,'#090e16ec');
      glow(g,x,y,117,100,'#ffd19236');
      g.save();
      g.globalAlpha=clamp((.9-v)*3);
      this.clothSprite('knit',x,y,156,-.08+.13*v);
      g.restore();
    }
    if(v<.05) this.hint(165,620,s.t,0);
    if(v<.25) return;
    g.save();
    g.globalAlpha=clamp((v-.25)*1.7);
    const [sx,sy,sw,sh]=art.blanket;
    const left=x-63,w=134,h=124;
    glow(g,x-12,y+23,73,42,'#150e0cbf');
    const step=Math.min(.032,dt);
    for(let i=0;i<this.mesh.length;i++){
      const m=this.mesh[i],u=i/24;
      const pull=p?-27*Math.exp(-(((left+w*u-p.x)/50)**2)):0;
      const target=pull+Math.sin(u*3.7)*(-s.breath*2)+
        (sleep?9*Math.sin(s.age*8-u*3)*Math.exp(-s.age*2):0);
      const links=(this.mesh[i-1]?.y??m.y)+(this.mesh[i+1]?.y??m.y)-2*m.y;
      m.v+=((target-m.y)*115+links*180-m.v*16)*step;
      m.y+=m.v*step;
      g.drawImage(this.cloth,sx+i*sw/25,sy,sw/25,sh,left+w*i/25,y-h/2+m.y,w/25+.55,h);
    }
    g.restore();
  }
  draw(s,detail,p){
    const g=this.g,t=s.t,dt=clamp(t-this.last,0,.1);
    this.last=t;
    const feeding=detail && ['pour','drink'].includes(s.act);
    const sleep=detail && s.act==='sleep';
    this.dish=ease(this.dish,feeding?1:0,4,dt);
    this.warm=ease(this.warm,sleep?1:0,.66,dt);
    g.clearRect(-this.x/this.scale-1,-this.y/this.scale-1,innerWidth/this.scale+2,innerHeight/this.scale+2);
    if(sleep && s.lift>.8) this.sweater(s,dt,p);
    g.save();
    g.beginPath();g.moveTo(47,421);g.lineTo(171,493);g.lineTo(294,396);
    g.lineTo(354,503);g.lineTo(317,584);g.lineTo(-10,525);g.closePath();
    g.clip();
    g.drawImage(this.bg,-this.x/this.scale,-this.y/this.scale,innerWidth/this.scale,innerHeight/this.scale);
    g.restore();
    const hold=detail?s.hold:0, start=detail && s.act==='wipe'?clamp(1-s.age*1.7):0;
    // Keep the contacting corner over the fur even when coalesced input
    // traverses the entire head in one frame.
    const pin=(value,axis)=>p ? clamp(value,p[axis]-12,p[axis]+12) : value;
    const tx=mix(83+25*Math.sin(start*Math.PI)-11*this.dish,clamp(pin(s.towelX,'x')+19,82,276),hold);
    const ty=mix(471-46*Math.sin(start*Math.PI)+12*this.warm,clamp(pin(s.towelY,'y')+16,328,475),hold);
    this.contact=[tx,ty];
    const width=mix(97-13*this.warm,67,hold);
    glow(g,tx-4,ty+17,width*.65,43,'#23170dd4');
    if(hold>.01) this.towel(tx,ty,width,hold,p,t);
    else this.clothSprite('towel',tx,ty,width,.12);
    if(detail && s.mean) glow(g,tx-10,ty+13,width*.36,21,'#36566356');
    if(detail && s.act==='wipe' && !p && s.age>1.7 && !s.retreat)
      this.hint(219,378,t,.37);
    if(detail) this.water(s,dt);
    else this.water({...s,water:0,tilt:0,act:'feed'},dt);
    if(detail && (s.act==='cover' || (sleep && s.lift<=.8))) this.sweater(s,dt,p);
    if(this.warm){
      g.save();g.globalCompositeOperation='screen';g.globalAlpha=this.warm;
      glow(g,44,221,276,435,'#ffb45959');
      glow(g,142,409,210,155,'#ffca7a38');
      g.restore();
    }
    this.weather(t,dt,detail?s.calm:0);
  }
}
