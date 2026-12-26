// The clip ID is also the subtitle key. All recordings use XiaoyiNeural.
export const lines = {
  taunt_1: '哼，抓到了！你也太好懂了吧？',
  dodge_1: '哎呀，居然让你躲过去啦！',
  taunt_2: '早就等着你按这边啦！',
  taunt_3: '哈哈，又被我看穿喽！',
  taunt_4: '别挣扎啦，你的手比脑子诚实！',
  ai_streak_3: '三连看穿！你已经无处可逃啦！',
  ai_streak_5: '五连绝杀！你确定自己不是机器人吗？',
  ai_over_1: '又中招啦！你大脑已经完全透明啦！',
  ai_over_2: '还在送？我都懒得算了，直接投降吧！',
  ai_over_3: '彻底拿捏！你的手已经归算法托管喽！',
  dodge_2: '漂亮！这波操作有点东西！',
  dodge_3: '不错嘛，差点把我都绕晕了！',
  combo_2: '二连反杀！干得漂亮！',
  combo_3: '三连决胜！算法要烧起来啦！',
  combo_5: '五连绝世！算法彻底算崩啦！',
  surrender_1: '哈哈，这就举白旗投降啦？算你识相！',
  surrender_2: '这就认输跑路啦？胆小鬼！',
  new_record: '漂亮！刷新你的最高纪录啦！',
  ai_evolve: '注意啦，算法已记住你的老套路，进化升级！',
  end_low: '测完啦！你简直是个算法透明人！',
  end_high: '服了服了！你是真正的逻辑越狱者！'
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
