// The clip ID is also the subtitle key. zh-CN-XiaoyiNeural, rate +10%, pitch +2Hz.
export const lines = {
  taunt_1: '抓到啦！你也太好懂了吧？',
  dodge_1: '哎呀，居然让你躲过去啦！',
  taunt_2: '早就等着你按这边啦！',
  taunt_3: '哎呀，又被我看穿喽？',
  taunt_4: '别挣扎啦，你的手比脑子诚实！',
  ai_streak_3: '三连看穿！你已经无处可逃啦！',
  ai_streak_5: '五连绝杀！你确定自己不是机器人吗？',
  ai_over_1: '又中招啦！你大脑已经完全透明啦！',
  ai_over_2: '还在送呀？直接投降吧？',
  ai_over_3: '彻底拿捏！你的手归我管喽！',
  dodge_2: '漂亮！这波操作有点东西！',
  dodge_3: '不错嘛，差点把我都绕晕了！',
  combo_2: '二连反杀！干得漂亮！',
  combo_3: '三连决胜！读心之眼要烧起来啦！',
  combo_5: '五连绝世！系统彻底过热宕机啦！',
  surrender_1: '这就举白旗啦？算你识相哟！',
  surrender_2: '这就认输跑路啦？胆小鬼！',
  new_record: '漂亮！刷新你的最高纪录啦！',
  ai_evolve: '注意啦，读心之眼进化升级啦！',
  end_low: '测完啦！你已经被彻底看穿喽！',
  end_high: '服了服了！你才是真正的读心克星！'
}

const overkill = ['ai_over_1', 'ai_over_2', 'ai_over_3', 'ai_streak_5']
export function callout(rows, hit, combo, aiStreak) {
  if (hit && aiStreak > 5) return overkill[(aiStreak - 6) % overkill.length]
  if (hit && (aiStreak === 3 || aiStreak === 5)) return 'ai_streak_' + aiStreak
  if (!hit && [2,3,5].includes(combo)) return 'combo_' + combo
  const family = hit ? 'taunt_' : 'dodge_'
  const previous = rows.findLast(r => r.voice?.startsWith(family))
  const last = previous ? Number(previous.voice.slice(-1)) : 0
  return family + (last % (hit ? 4 : 3) + 1)
}

export function aiBadge(n) {
  if (n < 3) return ''
  const title = n < 5 ? '看穿' : n === 5 ? '绝杀' : n % 4 === 0 ? '透明人' : '碾压'
  return 'AI ' + n + '连' + title + '！'
}
