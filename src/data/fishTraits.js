// 灵鱼「性情」系统：让不同鱼种在搏鱼时有可感知的行为差异
// -------------------------------------------------------------------
// 之前所有鱼共用同一套随机猛冲，鱼种只体现为难度/力量/暴走率的数值差异，
// 手感千篇一律。这里给鱼赋予 5 种性情，围绕原有节拍做「温和倍率」调节：
//   · 爆发型：冲刺间隔短、来势猛，但疲惫窗口也短——考验快速反应
//   · 耐力型：冲刺间隔长、持续久、抢线狠——考验持久战与泄力节奏
//   · 滑溜型：暴走概率高、换向频繁——考验临场读方向
//   · 暴躁型：张力涨得快、冲刺猛——考验克制收线、勤泄力
//   · 沉稳型：各项接近基准——新手友好的中庸手感
//
// 设计约束（重要）：
//   1. 所有倍率都在 1.0 附近温和波动，绝不改变「按住空格能上鱼」的核心手感；
//   2. 拉扯间隔倍率 >= 0.85，保持已调慢的低频节奏，不让鱼变得更烦人；
//   3. 纯数据 + 纯函数，Node / 浏览器通用，无 DOM / import.meta 依赖。

/** 5 种性情定义。倍率作用于 HomeView.loop() 里已调好的基准参数之上。 */
export const FISH_TRAITS = {
  BURST: {
    id: 'BURST',
    name: '爆发型',
    color: '#ff8a65',
    icon: '⚡',
    // 冲刺间隔倍率（越小越频繁）；保持 >= 0.85 不破坏低频节奏
    intervalMul: 0.88,
    // 单次冲刺持续时间倍率（越长抢线越久）
    surgeDurMul: 0.9,
    // 冲刺力度倍率（pullTarget）
    pullMul: 1.06,
    // 张力上升倍率（越大越易断线）
    tensionMul: 1.08,
    // 暴走触发概率倍率
    berserkMul: 1.05,
    // 暴走换向间隔倍率（越小换向越频繁）
    flipMul: 1.15,
    hint: '爆发型：来势猛、去得快，看到鱼冲立刻松空格泄力，冲完抓紧收线'
  },
  ENDURE: {
    id: 'ENDURE',
    name: '耐力型',
    color: '#4fc3f7',
    icon: '🐋',
    intervalMul: 1.12,
    surgeDurMul: 1.35,
    pullMul: 1.0,
    tensionMul: 0.96,
    berserkMul: 0.9,
    flipMul: 0.9,
    hint: '耐力型：冲刺久、抢线狠，别急着收，稳住张力打持久战'
  },
  SLIPPERY: {
    id: 'SLIPPERY',
    name: '滑溜型',
    color: '#ba68c8',
    icon: '🌀',
    intervalMul: 0.95,
    surgeDurMul: 0.95,
    pullMul: 0.96,
    tensionMul: 1.0,
    berserkMul: 1.45,
    flipMul: 0.72,
    hint: '滑溜型：极易暴走且频繁换向，盯紧箭头按对方向，宁可松线别硬拉'
  },
  FIERCE: {
    id: 'FIERCE',
    name: '暴躁型',
    color: '#e53935',
    icon: '🔥',
    intervalMul: 0.9,
    surgeDurMul: 1.1,
    pullMul: 1.1,
    tensionMul: 1.2,
    berserkMul: 1.3,
    flipMul: 1.0,
    hint: '暴躁型：张力飙升极快，宁可少收多松，把张力压在安全区'
  },
  STEADY: {
    id: 'STEADY',
    name: '沉稳型',
    color: '#81c784',
    icon: '🌿',
    intervalMul: 1.0,
    surgeDurMul: 1.0,
    pullMul: 1.0,
    tensionMul: 1.0,
    berserkMul: 1.0,
    flipMul: 1.0,
    hint: '沉稳型：力道平稳，按节奏收放即可，适合稳扎稳打'
  }
}

/** 品级 → 默认性情（未在具体鱼名表中命中时的兜底） */
const TIER_DEFAULT = {
  COMMON: 'STEADY',
  RARE: 'BURST',
  LEGENDARY: 'ENDURE',
  MYTHIC: 'SLIPPERY',
  SHANHAI: 'FIERCE',
  EXCLUSIVE: 'ENDURE'
}

// 具体鱼种性情映射：按鱼的生活习性 / 典故气质归类，未列出的鱼走品级兜底。
// 覆盖图鉴 71 种常规鱼 + 10 种地图专属鱼。
const FISH_TRAIT_MAP = {
  // 普通：小巧活跃、游速快 → 爆发型；伏击/带刺/毒性 → 沉稳或暴躁
  小丑鱼: 'BURST', 热带鱼: 'BURST', 沙丁鱼: 'BURST', 鲭鱼: 'BURST', 河豚: 'FIERCE',
  // 稀有：章鱼鱿鱼滑溜、蟹类石斑耐力、电鳗暴躁
  章鱼: 'SLIPPERY', 鱿鱼: 'SLIPPERY', 帝王蟹: 'ENDURE', 巨型石斑: 'ENDURE', 电鳗: 'FIERCE',
  // 传说：深海巨兽耐力、幽灵/海马滑溜、龙鱼暴躁
  深海龙鱼: 'FIERCE', 独角鲸: 'ENDURE', 黄金海马: 'SLIPPERY', 大王乌贼: 'ENDURE', 幽灵鲨: 'SLIPPERY',
  // 神话：鲲鹏巨物耐力、狐/白泽/凤凰滑溜、烛龙麒麟暴躁/耐力
  鲲: 'ENDURE', 烛龙: 'FIERCE', 九尾狐: 'SLIPPERY', 白泽: 'STEADY', 凤凰: 'SLIPPERY', 麒麟: 'ENDURE',
  // 山海：饕餮穷奇相柳暴躁、玄武巴蛇耐力、陵鱼帝江狰各异
  鲲鹏: 'ENDURE', 饕餮: 'FIERCE', 穷奇: 'FIERCE', 相柳: 'FIERCE', 玄武: 'ENDURE',
  应龙: 'FIERCE', 巴蛇: 'ENDURE', 陵鱼: 'SLIPPERY', 帝江: 'STEADY', 狰: 'BURST',
  // 地图专属：冰海巨影/寒域龙君耐力、血海猎手/冻电之鳗滑溜、祥瑞沉稳
  冰原王鲑: 'ENDURE', 玄冰巨鲲: 'ENDURE', 雪峰飞鲤: 'BURST', 幽冥龙王: 'FIERCE',
  九幽冥鲛: 'SLIPPERY', 蓬莱金鳌: 'ENDURE', 寒渊烛龙: 'FIERCE', 冰魄银鳗: 'SLIPPERY',
  霜甲巨蟹: 'ENDURE', 极光锦鲤: 'STEADY',
  锦鲤: 'STEADY',
  鲫鱼: 'STEADY',
  鲈鱼: 'BURST',
  草鱼: 'ENDURE',
  鳜鱼: 'FIERCE',
  鲢鱼: 'BURST',
  鳊鱼: 'STEADY',
  鲷鱼: 'BURST',
  金枪鱼: 'BURST',
  旗鱼: 'BURST',
  剑鱼: 'FIERCE',
  鳐鱼: 'SLIPPERY',
  龙胆石斑: 'ENDURE',
  大黄鱼: 'STEADY',
  马鲛鱼: 'BURST',
  鮟鱇鱼: 'SLIPPERY',
  虎鲸: 'FIERCE',
  大白鲨: 'FIERCE',
  鲸鲨: 'ENDURE',
  翻车鱼: 'STEADY',
  皇带鱼: 'SLIPPERY',
  蛟龙: 'FIERCE',
  螭吻: 'ENDURE',
  蒲牢: 'BURST',
  青鸾: 'SLIPPERY',
  毕方: 'FIERCE',
  重明鸟: 'SLIPPERY',
  夔牛: 'FIERCE',
  夫诸: 'STEADY',
  陆吾: 'ENDURE',
  英招: 'SLIPPERY',
  讙: 'BURST',
  混沌: 'STEADY',
  梼杌: 'FIERCE',
  猰貐: 'FIERCE',
  凿齿: 'FIERCE',
  九婴: 'FIERCE',
  修蛇: 'ENDURE',
  大风: 'BURST',
  计蒙: 'ENDURE'
}

/**
 * 取某尾鱼的性情。
 * @param {string} fishName 鱼名
 * @param {string} tier 品级 code（COMMON/RARE/.../EXCLUSIVE）
 * @returns {object} 性情定义（恒有返回，未知鱼按品级兜底，再兜底沉稳型）
 */
export function traitForFish(fishName, tier) {
  const id = FISH_TRAIT_MAP[fishName]
    || TIER_DEFAULT[String(tier || '').toUpperCase()]
    || 'STEADY'
  return FISH_TRAITS[id] || FISH_TRAITS.STEADY
}

/** 供图鉴/展示用：列出全部性情 */
export const ALL_TRAITS = Object.values(FISH_TRAITS)

export default { FISH_TRAITS, traitForFish, ALL_CODEX_TRAITS: ALL_TRAITS }
