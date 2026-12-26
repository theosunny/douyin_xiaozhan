import { lines } from './lines.js'

// No free-running sources. Every effect has a stop time and speech is monophonic.
export function foley() {
  const Context=window.AudioContext || window.webkitAudioContext
  let ctx,master,noise,muted=false,lastPan=0,voice,request=0
  const primed=[]
  const effects=new Set(), buffers=new Map(), loads=new Map(), cues=new Map()

  function cue(id,buffer) {
    const node=ctx.createBufferSource()
    node.buffer=buffer
    node.connect(master)
    cues.set(id,node)
  }

  function warm() {
    if(!Context || ctx) return
    try {
      const asyncOutput=typeof Context.prototype.setSinkId==='function'
      const options={latencyHint:'interactive',sampleRate:48000}
      if(asyncOutput) options.sinkId={type:'none'}
      ctx=new Context(options)
      if(asyncOutput) ctx.setSinkId('').catch(()=>{})
      master=ctx.createGain()
      master.gain.value=muted?0:.8
      master.connect(ctx.destination)
      noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.32),ctx.sampleRate)
      const samples=noise.getChannelData(0)
      let seed=237
      for(let i=0;i<samples.length;i++) {
        seed=Math.imul(48271,seed)>>>0
        samples[i]=seed/2147483648-1
      }
      // Prepare the two mechanical transients without starting either source.
      primed.push(prepareBurst('noise'),prepareBurst('triangle'))
    } catch {
      ctx=null
      return
    }
    // Fetch the two possible opening lines first. No fetch or decode on input.
    for(const id of Object.keys(lines)) {
      const load=fetch('./voice/'+id+'.mp3')
        .then(response=>{
          if(!response.ok) throw Error('Missing clip '+id)
          return response.arrayBuffer()
        })
        .then(bytes=>ctx.decodeAudioData(bytes))
        .then(buffer=>{
          buffers.set(id,buffer)
          cue(id,buffer)
        })
        .catch(()=>null) // Subtitles and effects still work if a file is damaged.
      loads.set(id,load)
    }
  }
  function arm(){
    if(muted || !ctx) return
    if(ctx.state!=='running') ctx.resume().catch(()=>{})
  }
  function cut(){
    request++
    if(voice) {
      voice.stop()
      voice.disconnect()
      voice=null
    }
  }
  function speak(id){
    cut()
    if(!ctx || muted || !id) return
    const token=request
    function play(){
      const buffer=buffers.get(id)
      if(token!==request || !buffer || muted || document.hidden) return
      if(!cues.has(id)) cue(id,buffer)
      const source=cues.get(id)
      cues.delete(id)
      source.onended=()=>{
        source.disconnect()
        if(voice===source) voice=null
        if(!cues.has(id)) cue(id,buffer)
      }
      voice=source
      source.start()
    }
    if(buffers.has(id)) play()
    else loads.get(id)?.then(play)
  }
  function pause(){
    cut()
    for(const node of effects) { node.stop(); node.disconnect() }
    effects.clear()
    ctx?.suspend().catch(()=>{})
  }
  function prepareBurst(type){
    const gain=ctx.createGain()
    const stereo=ctx.createStereoPanner?.()
    if(stereo) gain.connect(stereo).connect(master)
    else gain.connect(master)
    const hiss=type==='noise'
    const source=hiss?ctx.createBufferSource():ctx.createOscillator()
    const f=hiss?ctx.createBiquadFilter():source
    if(hiss) {
      source.buffer=noise; f.type='bandpass'; f.Q.value=.9
      source.connect(f)
    } else source.type=type
    f.connect(gain)
    source.onended=()=>effects.delete(source)
    return {type,source,gain,stereo,f}
  }
  function burst(type,hz,end,duration,volume,pan=0,delay=0){
    if(muted || !ctx) return
    const t=ctx.currentTime+delay
    const {source,gain,stereo,f}=primed[0]?.type===type?primed.shift():prepareBurst(type)
    if(stereo) stereo.pan.value=pan
    f.frequency.setValueAtTime(hz,t)
    f.frequency.exponentialRampToValueAtTime(end,t+duration)
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.linearRampToValueAtTime(volume,t+.002)
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
    effects.add(source)
    source.start(t); source.stop(t+duration+.004)
  }
  function celebrate(){
    for(const [i,hz] of [523.25,659.25,784,1046.5].entries()) burst('sine',hz,hz,.22,.115,0,i*.038)
  }
  return {
    evolve(){arm();speak('ai_evolve')},
    surrender(id){
      arm()
      for(const node of effects) { node.stop(); node.disconnect() }
      effects.clear()
      speak(id)
    },
    warm, arm, cut, pause, getPan:()=>lastPan,
    duration:id=>(buffers.get(id)?.duration || 0)*1000,
    mute(value) {
      muted=value
      if(master) master.gain.value=muted?0:.8
      if(muted) pause()
      else arm()
    },
    shift(index) {
      arm()
      const pan=(index-2)*.28
      burst('noise',5400,1600,.034,.33,pan)
      burst('triangle',950+index*130,440,.048,.2,pan)
      burst('noise',2300,800,.047,.22,pan,.035)
    },
    press({side,hit,hot,voice},combo) {
      arm()
      const p=lastPan=side==='L'?-.78:.78
      burst('noise',7000,2800,.029,.38,p)
      burst('triangle',1330,510,.033,.2,p)
      if(hit) {
        burst('noise',3500,580,.09,.34,p*.3,.012)
        burst('sine',210,55,.135,.41,0,.012)
        burst('triangle',630,410,.065,.095,p,.024)
      } else {
        const pitch=660*2**(Math.min(10,combo-1)/12)
        burst('sine',pitch,pitch,.13,.19,p,.012)
        burst('sine',pitch*1.5,pitch*1.5,.19,.14,-p,.07)
        if(hot) {
          for(let i=0;i<7;i++) burst('noise',7300,1800,.036,.31,Math.sin(7*i),.014+i*.019)
          for(let i=0;i<2;i++) burst('triangle',1210,710,.078,.11,0,.035+i*.105)
        }
      }
      if(voice==='new_record') celebrate()
      speak(voice)
    },
    release(side) {
      const p=side==='L'?-.78:.78
      burst('triangle',354,110,.058,.19,p)
      burst('noise',1900,680,.048,.17,p)
    },
    print(id){
      burst('noise',1050,4700,.28,.24)
      burst('noise',5800,1200,.08,.25,0,.21)
      if(id==='new_record') celebrate()
      speak(id)
    }
  }
}
