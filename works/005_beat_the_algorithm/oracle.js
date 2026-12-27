import { emptyDNA, levelAt, recall, cycle } from './memory.js'
// Every expert votes in P(right). A context unseen so far abstains at 0.5.
// Small Jeffreys-style pseudocounts keep early evidence reversible.
export const MODES = {
  10: { name: '速测', timing: 6, columns: 10 },
  20: { name: '短局', timing: 11, columns: 10 },
  30: { name: '标准', timing: 17, columns: 15 },
  40: { name: '进阶', timing: 21, columns: 10 },
  50: { name: '地狱', timing: 25, columns: 10 }
}
export const limits = Object.keys(MODES).map(Number)
export const DEFAULT_LIMIT = 30
export const direction = side => side === 'L' ? '左' : '右'
const experts = ['一阶转移', '二阶转移', '三阶转移', '四阶转移', '输赢反射', '惯用手', '近窗反转', '反应时间', '跨局记忆', '反演镜像', '周期口诀']
const rate = ([yes, n] = [0, 0]) => (yes + 0.35) / (n + 0.7)
const record = (table, key, yes) => {
  const pair = table[key] ??= [0, 0]
  pair[0] += Number(yes)
  pair[1]++
}
export const initial = (dna=emptyDNA()) => ({
  dna, level:levelAt(dna.steps), recent:'', flips:0,
  counts: {}, logW: [0, 0, 0, 0, -0.15, -0.2, -0.5, -0.25, 0, 0, 0],
  tail: '', wasHit: false, slow: false, hits: 0, n: 0, combo: 0
})

// Describe only the data available before this press. A prior is not a habit.
function evidence(m, index, prediction, pSlow) {
  const { counts, tail, wasHit, n } = m
  const next = direction(prediction)
  const same = tail.endsWith(prediction)
  const action = same ? '连按' : '换边'
  const ratio = ([yes, total], positive) => (positive ? yes : total - yes) + '/' + total
  if (!n) return '第一步没记录，先猜一边'
  if (index < 0) return '左右票数打平，暂时靠猜'
  if (index < 4) {
    const seq = tail.slice(-index - 1)
    const pattern = [...seq].map(direction).join('')
    const pair = counts[seq]
    if (index >= 2) return pattern + '之后，' + ratio(pair, prediction === 'R') + ' 次选' + next
    if (index === 0 && !same && /^(LRLRL|RLRLR)$/.test(tail)) {
      return '又换边！按' + pattern + '后 ' + ratio(pair, prediction === 'R') + ' 次换边'
    }
    return '按' + pattern + '后，' + ratio(pair, prediction === 'R') + ' 次' + action
  }
  if (index === 4) {
    const pair = counts['hit' + wasHit]
    const outcome = wasHit ? '被看穿' : '躲开我'
    if (!pair) return '先赌你' + outcome + '后会' + action
    return outcome + '后，' + ratio(pair, same) + ' 次' + action
  }
  if (index === 5) return '之前 ' + ratio(counts.bias, prediction === 'R') + ' 次选' + next + '，这次还押' + next
  if (index === 6) {
    const other = prediction === 'R' ? 'L' : 'R'
    const count = [...tail].filter(v => v === other).length
    return '近 ' + tail.length + ' 次有 ' + count + ' 次' + direction(other) + '，赌你补' + next
  }
  // Pick the timing bucket that contributed most in the predicted direction.
  const support = pair => (rate(pair) - .5) * (same ? 1 : -1)
  const slow = pSlow * support(counts.slow) > (1 - pSlow) * support(counts.fast)
  const pair = slow ? counts.slow : counts.fast
  return (slow ? '停顿超' : '间隔≤') + '0.9秒，' + ratio(pair, same) + ' 次' + action
}

export function predict(m, limit=DEFAULT_LIMIT) {
  const { counts, tail, wasHit, slow, n } = m
  const after = tail.endsWith('R') ? 1 : -1
  const stay = p => 0.5 + after * (p - 0.5)
  const votes = [1, 2, 3, 4].map(k => tail.length >= k ? rate(counts[tail.slice(-k)]) : 0.5)
  const reflex = counts['hit' + wasHit] || [0, 0]
  // Prior: stay after a win, switch after a loss. Learn both responses separately.
  votes.push(n ? stay((reflex[0] + (wasHit ? 0.28 : 0.72)) / (reflex[1] + 1)) : 0.5)
  votes.push(rate(counts.bias))
  votes.push(tail.length < 3 ? 0.5 : 0.5 - 0.32 * ([...tail].filter(s => s === 'R').length * 2 / tail.length - 1))

  // Marginalize over the NEXT interval using past tempo transitions.
  // Neither current elapsed time nor pointer position enters this prediction.
  const pSlow = rate(counts['tempo' + slow])
  votes.push(stay(pSlow * rate(counts.slow) + (1 - pSlow) * rate(counts.fast)))
  const level=m.level
  const period=level>=4?cycle(m.recent):0
  const weights = m.logW.map(Math.exp)
  weights[8]=level>=2?weights[8]*(n<10?9:level===5?4:2):0
  weights[9]=weights[10]=0
  const timed=n+1>=MODES[limit].timing
  weights[7] *= timed?2:0
  votes.push(level>=2?recall(m,timed):.5)
  const margin=votes.reduce((v,x,i)=>v+(x-.5)*weights[i],0)
  // Predict the inverse of the base committee. Two consecutive misses
  // open a short, reversible window. An observed cycle takes precedence.
  // A run turning into a switch, or alternation turning into a hold,
  // inverts the previous transition rule rather than just the last key.
  const last=tail.at(-1)
  const inverse=margin>0?'L':'R'
  const counter=m.mirrorRule==='stay'?last:m.mirrorRule==='switch'?(last==='L'?'R':'L'):inverse
  const mirror=counter==='R'?.975:.025
  votes.push(mirror,period?(m.recent.at(-period)==='R'?.995:.005):.5)
  if(m.flips && !period) weights[9]=(level===5?4:3)*Math.abs(margin)+3
  if(period) weights[10]=weights.reduce((a,b)=>a+b)+3
  const sum = weights.reduce((a, b) => a + b)
  const p = votes.reduce((v, x, i) => v + x * weights[i], 0) / sum
  const prediction = p === 0.5 ? (n % 2 ? 'L' : 'R') : p > 0.5 ? 'R' : 'L'
  const influence = votes.map((x, i) => weights[i] * (x - 0.5) * (prediction === 'R' ? 1 : -1))
  const leader = Math.abs(p - .5) < 1e-12 ? -1 : influence.indexOf(Math.max(...influence))
  const expert = experts[leader] ?? '校准中'
  const reason = leader===8?'还记得你上把！老毛病又犯了':
    leader===9?'想反着演我？预判了你的预判！':
    leader===10?'抓到循环口诀：'+period+'步节拍暴露了！':evidence(m, leader, prediction, pSlow)
  return Object.freeze({ prediction, confidence: Math.min(0.99, 0.5 + Math.abs(p - 0.5)), expert, reason, votes: Object.freeze(votes) })
}

export function observe(m, lock, side, deltaMs) {
  const { tail, counts, wasHit, slow, n } = m
  const right = side === 'R'
  const hit = side === lock.prediction
  // Hedge with squared probability loss. Subtracting the best log weight
  // preserves ratios, discount old evidence to track changes of strategy.
  const pivot=m.level>=3 && !hit && m.combo===1
  const brokeRun=m.level>=3 && n>=6 && !hit && /LLLL$|RRRR$/.test(tail)
  if(pivot || brokeRun) {
    const prior=m.recent.slice(0,pivot?-1:undefined).slice(-5)
    if(pivot && side===tail.at(-1)) m.mirrorRule='stay'
    else if(/LLLL$|RRRR$/.test(prior)) m.mirrorRule='switch'
    else m.mirrorRule='invert'
    m.flips=pivot?3:4
  } else m.flips=Math.max(0,m.flips-1)
  const decay=pivot?.18:m.level===5?.86:.96
  const active=m.level>=2?9:8
  let best=-Infinity
  for(let i=0;i<active;i++){
    m.logW[i]=decay*m.logW[i]-2.7*(lock.votes[i]-Number(right))**2
    best=Math.max(best,m.logW[i])
  }
  // Mirror and cycle gate their own weights on direct evidence.
  for(let i=0;i<active;i++) m.logW[i]=Math.max(-7,m.logW[i]-best)
  m.recent=(m.recent+side).slice(-15)
  for (let k = 1; k <= Math.min(4, tail.length); k++) record(counts, tail.slice(-k), right)
  record(counts, 'bias', right)
  if (n) {
    const same = tail.endsWith(side)
    record(counts, 'hit' + wasHit, same)
    record(counts, deltaMs > 900 ? 'slow' : 'fast', same)
    if (n > 1) record(counts, 'tempo' + slow, deltaMs > 900)
  }
  m.slow = deltaMs > 900
  m.tail = (tail + side).slice(-5)
  m.wasHit = hit
  m.n++
  m.hits += Number(hit)
  m.combo = hit ? 0 : m.combo + 1
  return { side, deltaMs, prediction: lock.prediction, confidence: lock.confidence, expert: lock.expert, reason: lock.reason, hit }
}

const titles = ['算法透明人', '人形复读机', '条件反射样本', '半自动人类', '惯性逃兵', '逻辑越狱者', '反直觉幽灵', '把 AI 逼冒烟的混沌体']
const entropy = p => p > 0 && p < 1 ? -p * Math.log2(p) - (1 - p) * Math.log2(1 - p) : 0
const pct = x => Math.round(100 * x) + '%'
export function diagnose(rows) {
  const n = rows.length
  const hits = rows.filter(r => r.hit).length
  const left = rows.filter(r => r.side === 'L').length / n
  const change = rows.slice(1).map((r, i) => r.side !== rows[i].side)
  const afterHit = change.filter((_, i) => rows[i].hit)
  // Conditional entropy penalizes predictable strings even at a 50/50 split.
  let surprise = 0
  for (const k of [1, 2]) {
    const table = {}
    const s = rows.map(r => r.side).join('')
    for (let i = k; i < n; i++) record(table, s.slice(i-k, i), s[i] === 'R')
    for (const [r, count] of Object.values(table)) surprise += count * entropy(r / count) / (n-k) / 2
  }
  const score = Math.round(100 * (0.6 * (1 - hits / n) + 0.15 * entropy(left) + 0.25 * surprise))
  const first = rows.findIndex(r => r.hit)
  const delay = Math.max(...rows.slice(1).map(r => r.deltaMs))
  return {
    score, title: titles[[18, 33, 46, 56, 65, 73, 82].filter(t => score >= t).length],
    facts: [
      [first < 0 ? '算法全程交白卷' : '第一次露馅', first < 0 ? '0 / ' + n : '第 ' + (first + 1) + ' 步'],
      afterHit.length ? ['被抓包就换边', pct(afterHit.filter(Boolean).length / afterHit.length)] : ['忍不住换边', pct(change.filter(Boolean).length / change.length)],
      [left === 0.5 ? '左右端水大师' : (left > 0.5 ? '左' : '右') + '键依赖度', pct(Math.max(left, 1-left))],
      ['最长一次纠结', (delay / 1000).toFixed(2) + ' s']
    ]
  }
}
