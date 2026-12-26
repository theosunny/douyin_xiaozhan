import {limits} from './oracle.js'
import {levelAt,stages} from './memory.js'
const $=id=>document.getElementById(id)
const nameKey=id=>'beat_alias_'+id
function alias(id){
  try{return localStorage.getItem(nameKey(id))||'受试者 '+id.slice(0,5)}
  catch{return '受试者 '+id.slice(0,5)}
}
const date=t=>new Date(t).toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'})
export function archive(s,{pause,resume,reset,shift}){
  const panel=$('archive')
  let limit
  const modes=limits.map((n,i)=>{
    const button=document.createElement('button')
    button.textContent=n+'步'
    button.id='rank'+n
    button.onclick=()=>{limit=n;shift(i);render()}
    $('limits').append(button)
    return button
  })
  function row(parent,values,cls=''){
    const line=document.createElement('div')
    line.className='entry '+cls
    for(const value of values){
      const span=document.createElement('span')
      span.textContent=value
      line.append(span)
    }
    $(parent).append(line)
  }
  function render(){
    const {id,dna,stats}=s.profile
    const a=stats[limit],level=levelAt(dna.steps)
    $('identity').textContent='ID #'+id
    $('rename').textContent=alias(id)+'  ✎'
    $('editor').hidden=true
    $('rename').hidden=false
    $('resetAI').textContent='重置 AI 记忆'
    $('resetAI').disabled=!!s.m.n && !s.report
    if($('resetAI').disabled) $('resetAI').textContent='结算后可重置'
    modes.forEach((t,i)=>t.setAttribute('aria-pressed',limits[i]===limit))
    $('evolution').value=Math.min(300,dna.steps)
    $('level').textContent='AI Lv.'+level+' '+stages[level]+' · 已学 '+dna.steps+' 步'
    $('totals').textContent=a.games+' 局   /   '+a.steps+' 步   /   过热 '+a.overloads+' 次'
    $('maxima').replaceChildren()
    row('maxima',['最高得分','最长连击','最多反杀','最惨连败'])
    row('maxima',a.games?[a.bestScore+'%',a.maxCombo,a.maxDodges??'—',a.maxAiStreak]:['—','—','—','—'],'numbers')
    $('history').replaceChildren()
    if(!a.games) $('history').textContent='完成 '+limit+' 步挑战，留下第一条战绩'
    a.top.forEach((r,i)=>row('history',[i+1,r.title,r.score+'%','×'+r.peak,'Lv.'+r.level,date(r.time)]))
  }
  $('trophy').onclick=()=>{
    if(!pause()) return
    limit=s.limit
    panel.hidden=false
    for(const child of panel.parentElement.children) if(child!==panel) child.inert=true
    render()
    $('close').focus({preventScroll:true})
  }
  $('close').onclick=()=>{
    panel.hidden=true
    for(const child of panel.parentElement.children) child.inert=false
    resume()
    $('trophy').focus({preventScroll:true})
  }
  panel.onkeydown=e=>{if(e.key==='Escape') $('close').click()}
  $('rename').onclick=()=>{
    $('rename').hidden=true
    $('editor').hidden=false
    $('alias').value=alias(s.profile.id)
    $('alias').focus();$('alias').select()
  }
  $('confirm').onclick=()=>{
    const name=$('alias').value.trim()
    if([...name].length<2 || [...name].length>8){
      $('alias').value='';$('alias').placeholder='请填 2–8 字';return
    }
    try{ localStorage.setItem(nameKey(s.profile.id),name) }
    catch{ $('confirm').textContent='不可用';return }
    render()
  }
  $('alias').onkeydown=e=>{if(e.key==='Enter' && !e.isComposing) $('confirm').click()}
  $('resetAI').onclick=()=>{
    if($('resetAI').textContent==='重置 AI 记忆'){
      $('resetAI').textContent='确认清零？';return
    }
    reset();render()
  }
}
