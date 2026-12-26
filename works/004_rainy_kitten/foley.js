export const rate = .38;
const tau = 2 * Math.PI;
const target = (param, value, now, decay=.06)=>param.setTargetAtTime(value,now,decay);

export class Foley {
  muted=false;
  pan=0;
  nextDrop=0;
  nextBubble=0;

  // Construct the graph on a user gesture, including after a saved-game reload.
  start(){
    if(this.ctx) return this.resume();
    const Context=window.AudioContext || window.webkitAudioContext;
    if(!Context) return;
    const c=this.ctx=new Context();
    this.out=c.createGain();
    this.out.gain.value=this.muted?0:.78;
    this.out.connect(c.destination);
    this.noise=c.createBuffer(1,c.sampleRate*4,c.sampleRate);
    const data=this.noise.getChannelData(0);
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    this.rain=this.layer('lowpass',3400,.45);
    this.rain.g.gain.value=.14;
    this.rub=this.layer('bandpass',1700,.84);
    this.flow=this.layer('bandpass',640,2);
    this.throat=this.layer('bandpass',168,1.1);
    // A loop of uneven glottal pulses with a noisy release. Exactly 104 cycles
    // per four seconds, so the wrap never resets the breath envelope.
    const vibration=c.createBuffer(1,data.length,c.sampleRate);
    const v=vibration.getChannelData(0);
    for(let i=0;i<v.length;i++){
      const t=i/c.sampleRate, a=tau*26*t+.18*Math.sin(t*tau*3.5)+.13*Math.sin(t*tau*7.25);
      const pulse=Math.pow((1+Math.cos(a))*.5,5);
      v[i]=.31*Math.sin(a)+.24*Math.sin(2*a+.3)+.16*Math.sin(3*a)
          +(.48+.15*data[i])*(pulse-.246)+.064*Math.sin(6*a);
    }
    this.purr=this.layer('lowpass',206,.58,vibration);
    this.resume();
  }
  layer(type,hz,q,buffer=this.noise){
    const c=this.ctx, src=c.createBufferSource(), filter=c.createBiquadFilter();
    const g=c.createGain(), pan=c.createStereoPanner();
    src.buffer=buffer;
    src.loop=true;
    filter.type=type;
    filter.frequency.value=hz;
    filter.Q.value=q;
    g.gain.value=0;
    src.connect(filter).connect(g).connect(pan).connect(this.out);
    src.start(0, buffer===this.noise ? Math.random()*3:0);
    return {src,filter,g,pan};
  }
  pause(){ this.ctx?.suspend().catch(()=>{}); }
  resume(){ if(this.ctx?.state==='suspended') this.ctx.resume().catch(()=>{}); }
  mute(value){
    this.muted=value;
    if(this.ctx) target(this.out.gain,value?0:.78,this.ctx.currentTime);
  }
  // Short filtered contact noise, or a damped cavity resonance.
  hit(from,to,amp,length,pan=0,tone=false,q=.9){
    const c=this.ctx;
    if(!c || this.muted) return;
    const n=c.currentTime, g=c.createGain(), p=c.createStereoPanner();
    p.pan.value=pan;
    const src=tone?c.createOscillator():c.createBufferSource();
    let f;
    if(tone){
      f=src.frequency;
      src.connect(g);
    } else {
      src.buffer=this.noise;
      const bp=c.createBiquadFilter();
      bp.type='bandpass';
      bp.Q.value=q;
      f=bp.frequency;
      src.connect(bp).connect(g);
    }
    f.setValueAtTime(from,n);
    f.exponentialRampToValueAtTime(to,n+length);
    g.gain.setValueAtTime(0,n);
    g.gain.linearRampToValueAtTime(amp,n+length*.12);
    g.gain.exponentialRampToValueAtTime(.0001,n+length);
    g.connect(p).connect(this.out);
    src.start(n,tone?0:Math.random()*2);
    src.stop(n+length);
  }
  hiss(){
    this.hit(3000,4700,.26,.42,this.pan,false,2.4);
    this.hit(460,140,.38,.51,-.12);
  }
  lick(){
    this.hit(740,1560,.041,.076,-.25,true);
    this.hit(3100,1200,.095,.12,-.25);
  }
  update(s){
    if(!this.ctx) return;
    const n=this.ctx.currentTime;
    const set=(param,v,d)=>target(param,v,n,d);
    set(this.rain.filter.frequency,3400-2550*s.calm,.32);
    set(this.rain.g.gain,.14-.07*s.calm,.32);
    if(s.t>this.nextDrop){
      this.nextDrop=s.t+.4+Math.random()*2.2;
      this.hit(1160+Math.random()*540,540,.024*(1-.72*s.calm),.105,Math.random()*2-1,true);
    }
    set(this.rub.pan.pan,this.pan,.024);
    set(this.rub.g.gain,s.rub*.18,.04);
    set(this.rub.filter.frequency,(s.act==='cover'?590:1210)+s.rub*980);
    const air=Math.sin(tau*rate*s.t);
    const envelope=(air>0?.84:1)*(.16+.84*Math.pow(Math.abs(air),.61));
    set(this.purr.src.playbackRate,1+.029*air+.007*Math.sin(23*s.t));
    set(this.purr.g.gain,.39*s.calm*envelope,.09);
    set(this.throat.g.gain,.33*s.calm*envelope);
    set(this.purr.filter.frequency,170+80*envelope);
    set(this.flow.g.gain,.31*s.flow);
    set(this.flow.filter.frequency,520+s.water*870);
    if(s.flow>.05 && s.t>this.nextBubble){
      this.nextBubble=s.t+.048+Math.random()*.078;
      const f=(330+Math.random()*140)*(1+s.water);
      this.hit(f,f*1.52,.035*s.flow,.103,-.22,true);
    }
  }
}
