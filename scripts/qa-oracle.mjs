import assert from 'node:assert/strict'
import {initial,predict,observe} from '../works/005_beat_the_algorithm/oracle.js'
import {emptyDNA,levelAt,learn} from '../works/005_beat_the_algorithm/memory.js'

let seed=130902
const sample=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32)
const pct=xs=>+(100*xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(2)
let games=0
const latency=[]
function replay(pattern,dna){
  const m=initial(dna),hits=[]
  for(const side of pattern){
    const delta=sample()<.27?1250:380
    const t=performance.now()
    const lock=predict(m,30)
    const row=observe(m,lock,side,delta)
    latency.push(performance.now()-t)
    assert(Object.isFrozen(lock) && Object.isFrozen(lock.votes))
    assert.equal(lock.votes.length,11)
    assert(lock.confidence>=.5 && lock.confidence<=.99)
    hits.push(+row.hit)
  }
  games++
  return {memory:learn(m.dna,m),hits}
}
for(const [i,n] of [0,30,80,160,300].entries()) assert.equal(levelAt(n),i+1)
const cycle={3:[],4:[],5:[]},early=[[],[],[]],mixed=[],pivot=[]
for(let i=0;i<240;i++){
  const bias=.2+.6*sample(),repeat=sample()*.7
  let normal=''
  for(let j=0;j<30;j++) normal+=j && sample()<repeat?normal.at(-1):sample()<bias?'L':'R'
  const base=replay(normal)
  mixed.push(...base.hits)
  let trained=base.memory
  const training=[]
  for(let j=2;j<=10;j++){
    trained=replay(normal.slice(j)+normal.slice(0,j),trained).memory
    training[trained.steps]=trained
  }
  for(const size of [3,4,5]){
    let word
    do word=Array.from({length:size},()=>sample()<.5?'L':'R').join('')
    while(!word.includes('L') || !word.includes('R') || word==='LRLR' || word==='RLRL')
    cycle[size].push(...replay(word.repeat(10).slice(0,30),training[i%2?180:300]).hits)
  }
  const left=i%2?'L':'R',right=i%2?'R':'L'
  const before=i%4<2?left.repeat(7):(left+right).repeat(3)+left
  const after=i%4<2 ? i%8<4?right.repeat(23):(right+left).repeat(12).slice(0,23) : left.repeat(23)
  const h=replay(before+after,training[90]).hits
  pivot.push(+h.slice(9,12).every(Boolean))
  let dna=emptyDNA()
  const habit=['LR','LLRR','RRL','RRLLR','LLRRL','RLLL'][i%6]
  for(let j=0;j<3;j++){
    const seq=[...habit.repeat(15).slice(0,30)].map(s=>sample()<.04?(s==='L'?'R':'L'):s).join('')
    const game=replay(seq,dna)
    early[j].push(...game.hits.slice(0,10))
    dna=game.memory
  }
}
latency.sort((a,b)=>a-b)
console.log({games,steps:latency.length,mixed:pct(mixed),early:early.map(pct),period:Object.values(cycle).map(pct),pivot3:pct(pivot),meanMs:latency.reduce((a,b)=>a+b)/latency.length,p99Ms:latency[Math.floor(latency.length*.99)],maxMs:latency.at(-1)})
assert(early.slice(1).every(a=>pct(a)>pct(early[0])+5))
assert(Object.values(cycle).every(a=>pct(a)>70))
assert(pct(pivot)>90)
assert(latency[Math.floor(latency.length*.99)]<1)

// Validate threshold edges, real per-round maxima and history compaction.
const {createProfile,finish}=await import('../works/005_beat_the_algorithm/profile.js')
for(const [j,bound] of [30,80,160,300].entries()) assert.equal(levelAt(bound-1),j+1)
const profile=createProfile('QA')
const seen=new Set()
for(let i=0;i<32;i++){
  const m=initial(profile.dna),rows=[]
  seen.add(m.level)
  for(let j=0;j<10;j++){
    const lock=predict(m,10)
    const row=observe(m,lock,j<6?'L':'R',j%2?1200:380)
    row.aiStreak=row.hit?(rows.at(-1)?.aiStreak||0)+1:0
    row.hot=m.combo>=3
    rows.push(row)
  }
  finish(profile,m,rows,i)
}
assert.equal(profile.stats[10].top.length,5)
assert.equal(profile.stats[10].steps,320)
assert.equal(profile.stats[30].games,0)
assert.deepEqual([...seen],[1,2,3,4,5])
assert(Buffer.byteLength(JSON.stringify(profile))<10000)
console.log('PASS personal records, all five levels, per-mode isolation and bounded profile')

// A V5 profile gains a fresh ladder without resetting its identity or learned habits.
const old=structuredClone(profile)
delete old.stats[20]
delete old.surrenders
assert.deepEqual(createProfile(old.id,old),profile)
assert(profile.stats[10].maxDodges>=profile.stats[10].maxCombo)
const short=initial()
for(let step=1;step<=11;step++){
  const lock=predict(short,20)
  const alternate=structuredClone(short)
  alternate.counts.slow=[50,50]
  alternate.counts.fast=[50,50]
  const changed=predict(alternate,20)
  const influenced=changed.prediction!==lock.prediction || Math.abs(changed.confidence-lock.confidence)>1e-10
  assert.equal(influenced,step===11)
  observe(short,lock,step%2?'L':'R',1200)
}
console.log('PASS V5 profile migration and 20-step timing threshold')
