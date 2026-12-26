// Pure, bounded profile of completed rounds. Never carry a suffix over a game boundary.
export const stages=['','初号机','记忆体','读心体','镜像体','终极体']
export const levelAt=steps=>1+[30,80,160,300].filter(t=>steps>=t).length
export const emptyDNA=()=>({steps:0,counts:{}})
export function learn(dna,m){
  const counts={}
  for(const [key,[x,n]] of Object.entries(dna.counts)) {
    if(n>.05) counts[key]=[x*.72,n*.72]
  }
  for(const [key,[x,n]] of Object.entries(m.counts)){
    const [a,b]=counts[key]||[0,0]
    counts[key]=[a+x,b+n]
  }
  return {steps:dna.steps+m.n,counts}
}
export function recall(m,timed){
  const {tail,dna:{counts:c}}=m
  let weight=0,total=0
  function add(pair,w,stay=false){
    if(!pair) return
    const [x,n]=pair
    const p=(x+.4)/(n+.8)
    const v=w*n/(n+2)
    total+=v*(stay && tail.endsWith('L')?1-p:p)
    weight+=v
  }
  add(c.bias,1)
  if(tail){
    add(c['hit'+m.wasHit],1,true)
    if(timed) add(c[m.slow?'slow':'fast'],.45,true)
    for(let k=1;k<=Math.min(4,tail.length);k++) add(c[tail.slice(-k)],2**k)
  }
  return weight?total/weight:.5
}
export function cycle(tail){
  for(const period of [3,4,5]){
    const sample=tail.slice(-period*3)
    if(sample.length<period*2 || !sample.includes('L') || !sample.includes('R')) continue
    if(sample.slice(period)===sample.slice(0,-period)) return period
  }
  return 0
}
