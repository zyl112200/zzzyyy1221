/**
 * 钓鱼功法（钓道修仙设定）
 * ---------------------------------------------------------------
 * 内容取材自网上真实钓鱼口诀与「钓道修仙」类小说设定：
 *   · 静心诀 / 卸力诀 —— 对应搏鱼时控线、借力的实战心法
 *   · 观水诀 —— 对应「阴缓草坎湾汇」等选位辨鱼经验
 *   · 四季钓经 —— 对应「春钓滩、夏钓潭、秋钓荫、冬钓阳」节气口诀
 *   · 潮汐真诀 —— 对应「涨潮满潮鱼来钓」的潮汐规律
 *   · 引灵诀 —— 将钓鱼收益「灵气化」的修仙演绎
 *   · 无钩钓法 —— 姜太公「直钩钓天下」的典故
 *   · 钓道真解 —— 整合「钓形·钓气·钓心」三层次（钓友留步等作品设定）
 *
 * 成长体系（熟练度 + 突破）：
 *   · 每部功法由「一重天·入门」(lv=1) 逐小境界修炼至 99999 重天·圆满。
 *   · 熟练度（prof）只能通过「成功钓起鱼」积累，其它任何途径都不增长；
 *     鱼品级越高，熟练度增长越多，满 PROF_MAX 后封锁在满值，等待突破。
 *   · 熟练度满后，可消耗「大量金币」突破到下一小境界（lv+1，熟练度清零）。
 *     突破消耗随境界递增，越往后越是巨额资源；无钩钓法可降低突破消耗。
 *   · 功法被动效果随境界提升：每部功法的 base 恰为旧版固定加成（一重天入门
 *     与旧平衡完全一致），max 为九重天圆满的强度，其后按对数曲线缓增至约
 *     2 × max - base，保证减益类上限 < 100%、永不溢出。
 *
 * 存档格式（向后兼容）：
 *   user.skills 为逗号分隔的功法进度串，每段为 id:lv:prof，如
 *   "jingxin:3:45,xieli:1:100"。旧版纯 id 串（如 "jingxin,xieli"）
 *   解析为 lv=1、prof=0，无需迁移即可无缝升级。
 *
 * 前端用它渲染「功法阁」并据此计算被动加成；本地引擎(localEngine.js)
 * 用它校验消耗与生效逻辑；后端(GameService)用同名字段做同构实现。
 */

// ---------------- 境界常量 ----------------
export const SUB_REALMS = ['入门', '前期', '中期', '后期', '巅峰', '圆满']
export const SUB_PER_HEAVEN = SUB_REALMS.length
export const HEAVEN_MAX = 99999
/** 单部功法满级等级（99999 × 6 = 599994） */
export const SKILL_LEVEL_MAX = HEAVEN_MAX * SUB_PER_HEAVEN

/** 九重天·圆满对应的等级（前 54 级为线性成长段） */
export const LINEAR_LEVEL_MAX = 9 * SUB_PER_HEAVEN

/** 熟练度上限：满值后方可花资源突破 */
export const PROF_MAX = 100

/** 钓起不同品级鱼时，每部已参悟功法获得的熟练度（仅此一途） */
export const PROF_GAIN_BY_TIER = {
  COMMON: 3,
  RARE: 6,
  LEGENDARY: 12,
  MYTHIC: 22,
  SHANHAI: 40
}

const HEAVEN_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

const round1 = (v) => Math.round(v * 10) / 10

/**
 * 功法定义：
 *   cost  —— 参悟定价基准（金币）
 *   base  —— 一重天·入门（1 级）的效果强度，与旧版固定加成一致
 *   max   —— 九重天·圆满（54 级）的效果强度（其后按对数曲线缓增至约 2 × max - base）
 *   fmt   —— 效果展示文案（界面用），引擎按 skillId 自行解释数值语义
 */
export const SKILLS = [
  {
    id: 'jingxin',
    name: '静心诀',
    icon: 'lotus',
    cost: 30,
    desc: '心如止水，波澜不惊。搏鱼时鱼线张力上升减缓，更易将张力稳在绿色安全区。',
    effect: '张力上升减缓',
    base: 15,
    max: 45,
    fmt: (v) => `张力上升 -${round1(v)}%`
  },
  {
    id: 'xieli',
    name: '卸力诀',
    icon: 'shell',
    cost: 50,
    desc: '借力打力，四两拨千斤。收线速度提升，巨物也拉得动。',
    effect: '收线速度提升',
    base: 18,
    max: 54,
    fmt: (v) => `收线速度 +${round1(v)}%`
  },
  {
    id: 'guanshui',
    name: '观水诀',
    icon: 'search',
    cost: 40,
    desc: '察水色、辨鱼踪，于无声处听惊雷。稀有及以上灵鱼现身概率显著提升。',
    effect: '稀有概率提升',
    base: 1.6,
    max: 2.6,
    fmt: (v) => `稀有概率提升 +${round1((v - 1) * 100)}%`
  },
  {
    id: 'siji',
    name: '四季钓经',
    icon: 'leaf',
    cost: 35,
    desc: '春钓滩、夏钓潭、秋钓荫、冬钓阳。顺应天时，咬钩等待时间显著缩短。',
    effect: '等待时间缩短',
    base: 25,
    max: 60,
    fmt: (v) => `等待时间 -${round1(v)}%`
  },
  {
    id: 'yinling',
    name: '引灵诀',
    icon: 'star',
    cost: 80,
    desc: '引动天地灵气入竿。钓鱼收益（金币 / 金币）提升，钓一尾抵往日数尾。',
    effect: '钓鱼收益提升',
    base: 20,
    max: 60,
    fmt: (v) => `钓鱼收益 +${round1(v)}%`
  },
  {
    id: 'chaoxi',
    name: '潮汐真诀',
    icon: 'moon',
    cost: 45,
    desc: '涨潮满潮鱼来钓，落潮潮平去睡觉。浮漂信号更清晰，提竿命中窗口大幅延长。',
    effect: '命中窗口延长',
    base: 600,
    max: 2000,
    fmt: (v) => `命中窗口 +${round1(v / 1000)}s`
  },
  {
    id: 'wugou',
    name: '无钩钓法',
    icon: 'hook',
    cost: 60,
    desc: '姜太公直钩钓天下，愿者上钩。钓道境界与功法突破所需金币降低。',
    effect: '突破消耗降低',
    base: 15,
    max: 40,
    fmt: (v) => `突破消耗 -${round1(v)}%`
  },
  {
    id: 'diaodao',
    name: '钓道真解',
    icon: 'scroll',
    cost: 120,
    desc: '钓形·钓气·钓心三合一，直指钓道本源。钓鱼收益额外提升。',
    effect: '钓鱼收益提升',
    base: 8,
    max: 24,
    fmt: (v) => `钓鱼收益 +${round1(v)}%`
  }
]

export const SKILL_MAP = new Map(SKILLS.map((s) => [s.id, s]))

// ---------------- 存档编解码（兼容旧纯 id 串） ----------------

/**
 * 解析 user.skills 为功法进度表 { [id]: { lv, prof } }。
 * 兼容 ① "id:lv:prof,..."（新） ② "id,id"（旧，视为 lv1/prof0） ③ 数组。
 */
export function parseSkillState(raw) {
  const state = {}
  if (!raw) return state
  const parts = Array.isArray(raw) ? raw : String(raw).split(',')
  for (const part of parts) {
    if (!part) continue
    const seg = String(part).trim().split(':')
    const id = seg[0]
    if (!id || !SKILL_MAP.has(id)) continue
    let lv = Number(seg[1])
    let prof = Number(seg[2])
    if (!Number.isFinite(lv) || lv < 1) lv = 1
    if (!Number.isFinite(prof) || prof < 0) prof = 0
    state[id] = {
      lv: Math.min(Math.floor(lv), SKILL_LEVEL_MAX),
      prof: Math.min(Math.floor(prof), PROF_MAX)
    }
  }
  return state
}

/** 序列化功法进度表为存档串 "id:lv:prof,..."（按 SKILLS 顺序稳定输出） */
export function serializeSkillState(state) {
  return SKILLS.filter((s) => state && state[s.id]).map((s) => {
    const e = state[s.id]
    return `${s.id}:${e.lv}:${e.prof}`
  }).join(',')
}

/** 由存档串取出已参悟功法 id 列表（供列表展示 / 统计等沿用） */
export function skillIdsOf(raw) {
  return Object.keys(parseSkillState(raw))
}

// ---------------- 境界计算 ----------------

/**
 * 功法在指定等级的效果强度：
 *   1 ~ 54 级（一重天·入门 → 九重天·圆满）：base 与 max 间线性成长；
 *   54 级之后：对数曲线缓慢成长，满级 599994 ≈ 2 × max - base（永不溢出 100%）。
 * level 传 0 或非法值时返回 0（未修炼，无效果）。
 */
export function skillPower(def, level) {
  if (!def || !Number.isFinite(level) || level < 1) return 0
  const lv = Math.min(Math.floor(level), SKILL_LEVEL_MAX)
  if (lv <= LINEAR_LEVEL_MAX) {
    const t = (lv - 1) / (LINEAR_LEVEL_MAX - 1)
    return def.base + (def.max - def.base) * t
  }
  const t =
    1 +
    Math.log((lv - 1) / (LINEAR_LEVEL_MAX - 1)) /
      Math.log((SKILL_LEVEL_MAX - 1) / (LINEAR_LEVEL_MAX - 1))
  return def.base + (def.max - def.base) * t
}

/** level 所属重天（1..99999；未修炼返回 0） */
export function heavenOf(level) {
  if (!Number.isFinite(level) || level < 1) return 0
  return Math.min(Math.ceil(level / SUB_PER_HEAVEN), HEAVEN_MAX)
}

/** 境界名：如「三重天·中期」「100重天·圆满」；level 为 0 时返回「未入门」 */
export function realmLabel(level) {
  if (!Number.isFinite(level) || level < 1) return '未入门'
  const heaven = heavenOf(level)
  const sub = SUB_REALMS[(Math.min(level, SKILL_LEVEL_MAX) - 1) % SUB_PER_HEAVEN]
  const heavenText = heaven <= HEAVEN_CN.length ? HEAVEN_CN[heaven - 1] : String(heaven)
  return `${heavenText}重天·${sub}`
}

/** 首次参悟某部功法的金币消耗（与旧版一致） */
export function learnCost(def) {
  return def ? def.cost : null
}

/**
 * 从当前 level 突破到 level+1 所需金币（熟练度须先满 PROF_MAX）。
 * 需「大量资源」：以参悟价为基准，随境界快速递增。
 * 满级返回 null。
 */
export function breakthroughCost(def, level, wugouDiscount = 1) {
  if (!def) return null
  const lv = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1
  if (lv >= SKILL_LEVEL_MAX) return null
  const raw = def.cost * (10 + 8 * (lv - 1)) * Math.pow(1.25, lv - 1)
  return Math.max(1, Math.round(raw * wugouDiscount))
}

/** 效果文案：未修炼时展示一重天·入门的效果预览 */
export function effectText(def, level) {
  if (!def) return ''
  return def.fmt(skillPower(def, level >= 1 ? level : 1))
}

/** 钓起指定品级鱼时，每部已参悟功法获得的熟练度（可叠加重量微补） */
export function proficiencyGain(tier, weight = 0) {
  const base = PROF_GAIN_BY_TIER[tier] || PROF_GAIN_BY_TIER.COMMON
  const bonus = Math.min(10, Math.floor(Math.log10(Math.max(1, weight)) * 2))
  return base + bonus
}

/**
 * 由功法进度表计算全部被动加成（本地引擎 / 前端 HomeView / 后端同构的语义基准）。
 * 未参悟的功法不贡献加成；已参悟功法按境界用 skillPower 计算。
 */
export function skillBonusOf(state) {
  const val = (id) => (state && state[id] ? skillPower(SKILL_MAP.get(id), state[id].lv) : 0)
  const has = (id) => !!(state && state[id])
  return {
    reelMul: has('xieli') ? 1 + val('xieli') / 100 : 1,
    tensionMul: has('jingxin') ? 1 - val('jingxin') / 100 : 1,
    waitMul: has('siji') ? 1 - val('siji') / 100 : 1,
    biteAdd: has('chaoxi') ? Math.round(val('chaoxi')) : 0,
    guanshuiBoost: has('guanshui') ? val('guanshui') : 1,
    wugouDiscount: has('wugou') ? 1 - val('wugou') / 100 : 1,
    yieldMul:
      (has('yinling') ? 1 + val('yinling') / 100 : 1) *
      (has('diaodao') ? 1 + val('diaodao') / 100 : 1)
  }
}
