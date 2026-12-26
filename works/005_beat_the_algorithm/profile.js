import {limits,diagnose} from './oracle.js'
import {emptyDNA,learn,levelAt} from './memory.js'

export function createProfile(id,saved){
  const profile=saved || {id,stats:{},dna:emptyDNA()}
  profile.surrenders??=0
  // Existing four-mode saves retain every score and gain an empty 20-step ladder.
  for(const limit of limits) profile.stats[limit]??={bestScore:0,maxCombo:0,maxAiStreak:0,games:0,steps:0,overloads:0,top:[]}
  return profile
}
export function records(rows){
  let combo=0,peak=0,overloads=0,worst=0,hot=false
  for(const r of rows){
    combo=r.hit?0:combo+1
    peak=Math.max(peak,combo)
    worst=Math.max(worst,r.aiStreak)
    if(r.hot && !hot) overloads++
    hot=r.hot
  }
  return {peak,worst,overloads}
}
// Commit at receipt time. The last impact can still be interrupted by surrender.
// A reprint, reload or detour into endless mode never commits a second time.
export function finish(profile,m,rows,time){
  const {score,title}=diagnose(rows)
  const {peak,worst,overloads}=records(rows)
  const stats=profile.stats[rows.length]
  const best=stats.games>0 && score>stats.bestScore
  const combo=stats.games>0 && peak>stats.maxCombo
  stats.games++
  stats.steps+=rows.length
  stats.overloads+=overloads
  stats.maxDodges=Math.max(stats.maxDodges??0,m.n-m.hits)
  stats.bestScore=Math.max(stats.bestScore,score)
  stats.maxCombo=Math.max(stats.maxCombo,peak)
  stats.maxAiStreak=Math.max(stats.maxAiStreak,worst)
  stats.top.push({score,peak,level:m.level,title,time})
  stats.top.sort((a,b)=>b.score-a.score || b.peak-a.peak || b.time-a.time)
  stats.top.length=Math.min(5,stats.top.length)
  profile.dna=learn(profile.dna,m)
  return {best,combo,worst,peak,level:m.level,upgrade:levelAt(profile.dna.steps)>m.level}
}
