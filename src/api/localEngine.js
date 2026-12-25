/**
 * 离线本地游戏引擎（纯浏览器端）
 * ---------------------------------------------------------------
 * 目的：让项目在「没有后端 / 没有网络」的情况下也能完整游玩。
 * 它按后端 GameService / UserService 的规则实现了同一套接口，
 * 数据持久化在浏览器 localStorage，接口返回结构与 Spring Boot 的
 * 统一返回体 { code, message, data } 完全一致，因此前端所有页面
 * 无需任何改动即可切换「本地模式 / 后端模式」。
 *
 * 与后端一一对应的接口：
 *   POST /api/auth/register   POST /api/auth/login
 *   GET  /api/game/me         POST /api/game/cast
 *   POST /api/game/settle     GET  /api/game/maps
 *   POST /api/game/equip      GET  /api/shop/items
 *   POST /api/shop/buy        POST /api/game/ai-dialogs
 *   POST /api/game/ai-chat
 */
import { SHOP_ITEMS, ITEM_MAP } from '../data/items.js'
import { getAdminConfig } from '../admin/store.js'
import { MAPS, MAP_MAP, DEFAULT_MAP, EXCLUSIVE_FISH } from '../data/maps.js'
import { skyAt, skyEffects } from '../data/sky.js'
import { rollFortune, fortuneBonusShells } from '../data/fortune.js'
import { forgeBonus, normalizeFeature } from '../data/feature.js'
import {
  SKILL_MAP, PROF_MAX,
  parseSkillState, serializeSkillState, skillBonusOf,
  proficiencyGain, breakthroughCost, skillIdsOf
} from '../data/skills.js'

const DB_KEY = 'bikini_local_db_v3'

/**
 * 读取后台配置的「安全壳」：后台管理配置存于独立的 localStorage 命名空间，
 * 即使读取失败也回退为 null，不影响游戏本身逻辑。
 */
function safeAdminConfig() {
  try {
    const res = getAdminConfig()
    return res && res.code === 200 ? res.data : null
  } catch {
    return null
  }
}

// ============================================================
//  存储层（localStorage 不可用时（隐私模式 / 严格 file://）退化为内存）
// ============================================================
let memoryDb = null

function readDb() {
  if (memoryDb) return memoryDb
  let raw = null
  try {
    raw = localStorage.getItem(DB_KEY)
  } catch {
    raw = null
  }
  if (raw) {
    try {
      memoryDb = JSON.parse(raw)
      // 迁移后立即写回，避免下次打开时把旧「金石」重复折算成金币
      if (migrateDb(memoryDb)) persist()
      return memoryDb
    } catch {
      /* 数据损坏则重建 */
    }
  }
  memoryDb = seedDb()
  persist()
  return memoryDb
}

/**
 * 旧存档迁移：
 *   v3 → v4：strength（根骨）→ power（力量），移除 powerRealm / skills（已取消功法）；
 *   v4 → v5：货币统一为金币——旧「金石」余额一次性折算进金币（shells），
 *            之后不再产出金石；goldStones 仅作为兼容字段保留，恒为 0。
 *   v5 → v6：新增「修为」系统——cultivation（修为百分比，初始 0），
 *            独立于基础力量 power；总力量 = power × (1 + cultivation/100)。
 *   v6 → v7：新增「每日签到」——lastSignDate / signStreak / signTotal。
 */
function migrateDb(db) {
  if (!db || db.version >= 7) return false
  if (db.version < 4) {
    db.version = 4
    for (const u of db.users || []) {
      if (u.power == null) u.power = u.strength != null ? u.strength : 100
      if (u.currentMap == null) u.currentMap = DEFAULT_MAP
      delete u.strength
      delete u.powerRealm
      delete u.skills
    }
  }
  for (const u of db.users || []) {
    const legacy = Number(u.goldStones) || 0
    if (legacy > 0) {
      u.shells = (Number(u.shells) || 0) + legacy
      u.goldStones = 0
    }
  }
  if (db.version < 6) {
    for (const u of db.users || []) {
      if (u.cultivation == null) u.cultivation = 0
    }
    db.version = 6
  }
  if (db.version < 7) {
    for (const u of db.users || []) {
      if (u.lastSignDate == null) u.lastSignDate = null
      if (u.signStreak == null) u.signStreak = 0
      if (u.signTotal == null) u.signTotal = 0
    }
    db.version = 7
  }
  return true
}

function persist() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(memoryDb))
  } catch {
    /* 写入失败就只在内存里玩，不影响游戏 */
  }
}

// 说明：按需求，用户密码采用明文存储，不做任何加密处理。

function seedDb() {
  const db = {
    version: 7,
    nextUserId: 4,
    nextUserItemId: 7,
    // permission: 0 = 管理员权限（可进后台）；1 = 默认权限（普通玩家，无后台权限）
    users: [
      { id:1, username:'admin', email:'admin@bikini.bottom', password:'admin123', permission:0, shells:0, power:100, cultivation:0, goldStones:0, currentMap:'linghu', lastSignDate:null, signStreak:0, signTotal:0, createTime:'2024-06-01T08:00:00.000Z' },
      { id:2, username:'spongebob', email:'spongebob@bikini.bottom', password:'123456', permission:1, shells:200200, power:100, cultivation:0, goldStones:0, currentMap:'linghu', lastSignDate:null, signStreak:0, signTotal:0, createTime:'2024-06-02T09:30:00.000Z' },
      { id:3, username:'patrick', email:'patrick@bikini.bottom', password:'123456', permission:1, shells:50, power:100, cultivation:0, goldStones:0, currentMap:'linghu', lastSignDate:null, signStreak:0, signTotal:0, createTime:'2024-06-03T10:15:00.000Z' }
    ],
    userItems: [
      { id: 1, userId: 1, itemId: 1, quantity: 1, equipped: 1 },
      { id: 2, userId: 1, itemId: 5, quantity: 5, equipped: 0 },
      { id: 3, userId: 2, itemId: 1, quantity: 1, equipped: 1 },
      { id: 4, userId: 2, itemId: 5, quantity: 5, equipped: 0 },
      { id: 5, userId: 3, itemId: 1, quantity: 1, equipped: 1 },
      { id: 6, userId: 3, itemId: 5, quantity: 5, equipped: 0 }
    ]
  }
  return db
}

/** 清空本地存档（前端「重置存档」按钮用） */
export function resetLocalSave() {
  memoryDb = seedDb()
  pending.clear()
  persist()
}

// ============================================================
//  工具
// ============================================================
const ok = (data, message = 'success') => ({ code: 200, message, data })
const err = (message) => ({ code: 400, message, data: null })

const rand = (n) => Math.floor(Math.random() * n)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const round2 = (v) => Math.round(v * 100) / 100
const round1 = (v) => Math.round(v * 10) / 10

function userByName(name) {
  const db = readDb()
  return db.users.find((u) => u.username === name) || null
}

/** 基础力量（根骨，初始 100；正常钓到的鱼约 = 力量 斤），不含修为加成 */
function basePowerOf(u) {
  return u && u.power != null ? u.power : 100
}

/** 修为百分比（初始 0，无上限）；单独计算在基础力量上，不并入基础力量本身 */
function cultivationOf(u) {
  return u && u.cultivation != null ? Number(u.cultivation) || 0 : 0
}

/**
 * 总力量 = 基础力量 × (1 + 修为%)，无上限。
 * 基础力量每次提升后，修为按「提升后的基础力量 × 同样百分比」自动重算——
 * 因此 login / profile / 战斗计算一律走这里，修为加成始终作用于最新基础力量。
 */
function powerOf(u) {
  return Math.round(basePowerOf(u) * (1 + cultivationOf(u) / 100))
}

/** 根据重量 / 力量 的倍数决定鱼品级（仅用于外观与奖励倍率） */
function tierByMul(m) {
  if (m < 1) return 'COMMON'
  if (m < 1.5) return 'RARE'
  if (m < 5) return 'LEGENDARY'
  if (m < 20) return 'MYTHIC'
  return 'SHANHAI'
}

/** 断线风险：随重量/力量 倍数上升，并受鱼线承重缓冲 */
function computeBreakRisk(weight, power, lineStrength, maxCatch) {
  const m = weight / power
  let base
  if (m <= 1) base = 0.03
  else if (m <= 1.5) base = 0.08 + (m - 1) * 0.25
  else base = 0.25 + Math.min(0.7, (m - 1.5) * 0.08)
  const factor = weight <= lineStrength ? 0.5 : 1 + ((weight - lineStrength) / Math.max(1, lineStrength)) * 0.4
  return clamp(base * factor, 0.02, 0.97)
}

function ownedOf(userId) {
  return readDb().userItems.filter((ui) => ui.userId === userId)
}

function findFirst(userId, itemId) {
  const list = ownedOf(userId).filter((ui) => ui.itemId === itemId)
  return list.length ? list[0] : null
}

// ============================================================
//  品级 / 鱼池（与后端 GameService 保持一致）
// ============================================================
const TIERS = {
  COMMON: { code: 'COMMON', label: '普通', minW: 0.5, maxW: 8, shellMul: 1.0, goldMul: 0.6, berserkBase: 0.05, baseWeight: 60 },
  RARE: { code: 'RARE', label: '稀有', minW: 15, maxW: 300, shellMul: 2.5, goldMul: 1.5, berserkBase: 0.22, baseWeight: 24 },
  LEGENDARY: { code: 'LEGENDARY', label: '传说', minW: 300, maxW: 8000, shellMul: 6, goldMul: 3.5, berserkBase: 0.42, baseWeight: 10 },
  MYTHIC: { code: 'MYTHIC', label: '神话', minW: 5000, maxW: 120000, shellMul: 15, goldMul: 8, berserkBase: 0.65, baseWeight: 4 },
  SHANHAI: { code: 'SHANHAI', label: '山海', minW: 20000, maxW: 1000000, shellMul: 30, goldMul: 15, berserkBase: 0.85, baseWeight: 1 }
}
const TIER_ORDER = ['COMMON', 'RARE', 'LEGENDARY', 'MYTHIC', 'SHANHAI']

const POOLS = {
  COMMON: [
    { name: '小丑鱼', icon: '小丑鱼', lore: '灵湖最常见的灵鱼，颜色鲜艳。' },
    { name: '热带鱼', icon: '热带鱼', lore: '礁石间穿梭的小精灵。' },
    { name: '河豚', icon: '河豚', lore: '一生气就鼓成一颗刺球。' },
    { name: '沙丁鱼', icon: '沙丁鱼', lore: '成群结队地游过码头。' },
    { name: '鲭鱼', icon: '鲭鱼', lore: '速度极快的洄游鱼。' },
    { name: '锦鲤', icon: '锦鲤', lore: '象征祥瑞的灵鱼，跃过龙门便化龙。' },
    { name: '鲫鱼', icon: '鲫鱼', lore: '灵湖最常见的家常灵鱼，肉质细嫩。' },
    { name: '鲈鱼', icon: '鲈鱼', lore: '秋江肥鲈，背鳍如刺，游速极快。' },
    { name: '草鱼', icon: '草鱼', lore: '水草丰茂处悠游的大鱼，力道绵长。' },
    { name: '鳜鱼', icon: '鳜鱼', lore: '桃花流水鳜鱼肥，背刺带毒。' },
    { name: '鲢鱼', icon: '鲢鱼', lore: '头大性跃，常结群翻浪。' },
    { name: '鳊鱼', icon: '鳊鱼', lore: '体扁如叶，银光流转。' },
    { name: '鲷鱼', icon: '鲷鱼', lore: '绯红锦鳞，礁石间的绅士。' }
  ],
  RARE: [
    { name: '章鱼', icon: '章鱼', lore: '八条腕足力大无穷，吸盘能拽住礁石。' },
    { name: '鱿鱼', icon: '鱿鱼', lore: '深海中的敏捷猎手，喷墨而逃。' },
    { name: '帝王蟹', icon: '帝王蟹', lore: '甲壳厚如铠甲，钳力惊人。' },
    { name: '巨型石斑', icon: '巨型石斑', lore: '礁石缝里的伏击者，体重惊人。' },
    { name: '电鳗', icon: '电鳗', lore: '一尾十万伏特，靠近就发麻。' },
    { name: '金枪鱼', icon: '金枪鱼', lore: '大洋疾驰的银蓝箭客，游速冠绝。' },
    { name: '旗鱼', icon: '旗鱼', lore: '高耸帆背、长吻如剑，破浪而来。' },
    { name: '剑鱼', icon: '剑鱼', lore: '修长剑吻可劈开惊涛。' },
    { name: '鳐鱼', icon: '鳐鱼', lore: '胸鳍如翼，贴着海底滑翔。' },
    { name: '龙胆石斑', icon: '龙胆石斑', lore: '礁谷深处的巨石斑，力大沉稳。' },
    { name: '大黄鱼', icon: '大黄鱼', lore: '金鳞耀目，鸣声如鼓。' },
    { name: '马鲛鱼', icon: '马鲛鱼', lore: '洄游如箭，银光掠影。' },
    { name: '鮟鱇鱼', icon: '鮟鱇鱼', lore: '深渊提灯者，额前悬一星幽光。' }
  ],
  LEGENDARY: [
    { name: '深海龙鱼', icon: '深海龙鱼', lore: '深渊尽头的一点幽光，传说是龙的幼崽。' },
    { name: '独角鲸', icon: '独角鲸', lore: '额前长角，传说能破开冰层。' },
    { name: '黄金海马', icon: '黄金海马', lore: '传闻渊主做梦都想收藏的稀世珍宝。' },
    { name: '大王乌贼', icon: '大王乌贼', lore: '能与巨鲸搏斗的深海巨兽。' },
    { name: '幽灵鲨', icon: '幽灵鲨', lore: '只在月圆之夜浮出水面。' },
    { name: '虎鲸', icon: '虎鲸', lore: '黑白雷霆，结群纵横大洋。' },
    { name: '大白鲨', icon: '大白鲨', lore: '血盆利齿，大洋霸主。' },
    { name: '鲸鲨', icon: '鲸鲨', lore: '星斑巨躯，温顺如山。' },
    { name: '翻车鱼', icon: '翻车鱼', lore: '圆盘巨身，随波逐浪。' },
    { name: '皇带鱼', icon: '皇带鱼', lore: '银带飘逸、红冠如焰，龙宫使者。' },
    { name: '蛟龙', icon: '蛟龙', lore: '《说文》：蛟，龙之属也，能兴云雨。' },
    { name: '螭吻', icon: '螭吻', lore: '龙生九子之一，鱼龙之形，好吞喜望。' },
    { name: '蒲牢', icon: '蒲牢', lore: '龙生九子之一，好鸣善吼，声震百里。' }
  ],
  MYTHIC: [
    { name: '鲲', icon: '鲲', lore: '《庄子·逍遥游》：北冥有鱼，其名为鲲，鲲之大，不知其几千里也。' },
    { name: '烛龙', icon: '烛龙', lore: '《山海经》：钟山之神，视为昼，瞑为夜，吹为冬，呼为夏。' },
    { name: '九尾狐', icon: '九尾狐', lore: '《山海经》：青丘之山，有兽焉，其状如狐而九尾。' },
    { name: '白泽', icon: '白泽', lore: '通晓万物之情的神兽，知天下鬼神之名。' },
    { name: '凤凰', icon: '凤凰', lore: '浴火重生的百鸟之王，见则天下安宁。' },
    { name: '麒麟', icon: '麒麟', lore: '祥瑞之兽，踏云而行，不履生虫。' },
    { name: '青鸾', icon: '青鸾', lore: '《山海经》：青鸾，瑞鸟，见则天下安宁。' },
    { name: '毕方', icon: '毕方', lore: '《山海经》：毕方，状如鹤，一足，衔火。' },
    { name: '重明鸟', icon: '重明鸟', lore: '《拾遗记》：双瞳神鸟，能辟邪魅。' },
    { name: '夔牛', icon: '夔牛', lore: '《山海经》：夔，一足，出入水则必风雨，声如雷。' },
    { name: '夫诸', icon: '夫诸', lore: '《山海经》：夫诸，状如白鹿而四角，见则大水。' },
    { name: '陆吾', icon: '陆吾', lore: '《山海经》：陆吾，昆仑之丘神，虎身九尾人面。' },
    { name: '英招', icon: '英招', lore: '《山海经》：英招，马身人面虎纹鸟翼，司平圃。' },
    { name: '讙', icon: '讙', lore: '《山海经》：讙，状如狸，一目三尾，能御凶。' }
  ],
  SHANHAI: [
    { name: '鲲鹏', icon: '鲲鹏', lore: '《逍遥游》：化而为鸟，其名为鹏，其翼若垂天之云。' },
    { name: '饕餮', icon: '饕餮', lore: '《山海经》：羊身人面，虎齿人爪，贪食无厌。' },
    { name: '穷奇', icon: '穷奇', lore: '《山海经》：状如虎而有翼，音如嗥狗。' },
    { name: '相柳', icon: '相柳', lore: '《山海经》：九首蛇身，所到之处化为沼泽。' },
    { name: '玄武', icon: '玄武', lore: '龟蛇合体，镇守北方之神。' },
    { name: '应龙', icon: '应龙', lore: '有翼之龙，助黄帝斩蚩尤，蓄水为雨。' },
    { name: '巴蛇', icon: '巴蛇', lore: '《山海经》：巴蛇食象，三年而出其骨。' },
    { name: '陵鱼', icon: '陵鱼', lore: '《山海经》：人面鱼身，居于海中。' },
    { name: '帝江', icon: '帝江', lore: '《山海经》：状如黄囊，赤如丹火，六足四翼。' },
    { name: '狰', icon: '狰', lore: '《山海经》：五尾一角，音如击石。' },
    { name: '混沌', icon: '混沌', lore: '四凶之一，浑敦无窍，元气未分。' },
    { name: '梼杌', icon: '梼杌', lore: '《神异经》：梼杌，人面虎身，四凶之一。' },
    { name: '猰貐', icon: '猰貐', lore: '《山海经》：猰貐，状如貙虎，食人凶兽。' },
    { name: '凿齿', icon: '凿齿', lore: '《山海经》：凿齿，兽首人身，齿如凿刃。' },
    { name: '九婴', icon: '九婴', lore: '《淮南子》：九婴，水火之怪，九头九口。' },
    { name: '修蛇', icon: '修蛇', lore: '《山海经》：修蛇，巴山巨蟒，吞象三年吐骨。' },
    { name: '大风', icon: '大风', lore: '《淮南子》：大风，风伯，能致狂飙。' },
    { name: '计蒙', icon: '计蒙', lore: '《山海经》：计蒙，龙首人身，出入必有飘风暴雨。' }
  ]
}

// ============================================================
//  钓鱼功法（与后端 GameService.SKILLS / src/data/skills.js 同构）
//  成长模型：参悟解锁 → 钓鱼积累熟练度 → 满熟练度花大量金币突破升境界；
//  被动效果随境界增强，稀有率 / 收益 / 手感 / 突破折扣等加成立即生效。
// ============================================================
const SKILL_CATALOG = [
  { id: 'jingxin', name: '静心诀', icon: 'lotus', cost: 30, desc: '心如止水，搏鱼时鱼线张力上升减缓，更易稳在安全区。', effect: '张力上升减缓' },
  { id: 'xieli', name: '卸力诀', icon: 'shell', cost: 50, desc: '借力打力，收线速度提升，巨物也拉得动。', effect: '收线速度提升' },
  { id: 'guanshui', name: '观水诀', icon: 'search', cost: 40, desc: '察水色、辨鱼踪，稀有及以上灵鱼现身概率提升。', effect: '稀有概率提升' },
  { id: 'siji', name: '四季钓经', icon: 'leaf', cost: 35, desc: '顺应天时，咬钩等待时间缩短。', effect: '等待时间缩短' },
  { id: 'yinling', name: '引灵诀', icon: 'star', cost: 80, desc: '引天地灵气入竿，钓鱼金币收益提升。', effect: '钓鱼收益提升' },
  { id: 'chaoxi', name: '潮汐真诀', icon: 'moon', cost: 45, desc: '浮漂信号更清晰，提竿命中窗口延长。', effect: '命中窗口延长' },
  { id: 'wugou', name: '无钩钓法', icon: 'hook', cost: 60, desc: '姜太公直钩钓天下，钓道境界与功法突破消耗降低。', effect: '突破消耗降低' },
  { id: 'diaodao', name: '钓道真解', icon: 'scroll', cost: 120, desc: '钓形·钓气·钓心三合一，钓鱼收益额外提升。', effect: '钓鱼收益提升' }
]
const SKILL_MAP_LOCAL = new Map(SKILL_CATALOG.map((s) => [s.id, s]))

/** 用户功法进度表 { [id]: { lv, prof } }（兼容旧 id 列表 / 逗号串） */
function skillStateOf(u) {
  return parseSkillState(u.skills)
}
/** 用户已修炼功法 id 列表（兼容数组 / 逗号串 / id:lv:prof 串） */
function skillsOf(u) {
  if (Array.isArray(u.skills)) return skillIdsOf(u.skills)
  return skillIdsOf(u.skills)
}

// ============================================================
//  档案构建
// ============================================================
function ensureStarterRod(userId) {
  const db = readDb()
  const owned = db.userItems.filter((ui) => ui.userId === userId)
  for (const ui of owned) {
    const it = ITEM_MAP.get(ui.itemId)
    if (it && it.type === 'ROD' && (ui.quantity || 0) > 0) return
  }
  const rod = findFirst(userId, 1)
  if (rod) {
    rod.quantity = 1
    rod.equipped = 1
  } else {
    db.userItems.push({ id: db.nextUserItemId++, userId, itemId: 1, quantity: 1, equipped: 1 })
  }
  persist()
}

function claimReliefBait(userId) {
  const db = readDb()
  const bait = findFirst(userId, 5)
  if (bait) bait.quantity = 3
  else db.userItems.push({ id: db.nextUserItemId++, userId, itemId: 5, quantity: 3, equipped: 0 })
  persist()
}

function buildProfile(u) {
  const owned = ownedOf(u.id)
  const inventory = []
  let totalBait = 0
  let luckOwned = false
  let equippedRod = null
  let equippedLine = null

  for (const ui of owned) {
    const it = ITEM_MAP.get(ui.itemId)
    if (!it) continue
    const qty = ui.quantity || 0
    if (it.type === 'BAIT') totalBait += qty
    if (it.type === 'LUCK' && qty > 0) luckOwned = true
    const equipped = ui.equipped === 1
    if (it.type === 'ROD' && equipped) equippedRod = it
    if (it.type === 'LINE' && equipped) equippedLine = it

    inventory.push({
      userItemId: ui.id,
      itemId: it.id,
      name: it.name,
      type: it.type,
      icon: it.icon,
      price: it.price,
      power: it.power,
      lineStrength: it.lineStrength,
      maxCatchWeight: it.maxCatchWeight,
      description: it.description,
      quantity: qty,
      equipped: ui.equipped || 0
    })
  }

  // 没有显式装备时自动选用最强的一件
  if (!equippedRod) {
    equippedRod =
      inventory
        .filter((d) => d.type === 'ROD' && d.quantity > 0)
        .sort((a, b) => (b.power || 0) - (a.power || 0))
        .map((d) => ITEM_MAP.get(d.itemId))[0] || null
  }
  if (!equippedLine) {
    equippedLine =
      inventory
        .filter((d) => d.type === 'LINE' && d.quantity > 0)
        .sort((a, b) => (b.lineStrength || 0) - (a.lineStrength || 0))
        .map((d) => ITEM_MAP.get(d.itemId))[0] || null
  }

  const rodLine = equippedRod ? equippedRod.lineStrength || 0 : 0
  const lineLine = equippedLine ? equippedLine.lineStrength || 0 : 0
  const rodMax = equippedRod ? equippedRod.maxCatchWeight || 0 : 0
  const lineMax = equippedLine ? equippedLine.maxCatchWeight || 0 : 0
  // 任一装备 maxCatchWeight < 0（深渊海神竿 = -1）即视为「无上限」，优先于鱼线有限上限
  const unlimitedCatch = rodMax < 0 || lineMax < 0

  return {
    username: u.username,
    shells: u.shells == null ? 0 : u.shells,
    goldStones: 0, // 兼容字段：货币统一为金币后恒为 0
    power: powerOf(u),            // 总力量（基础 × (1+修为%)），参与全部计算
    basePower: basePowerOf(u),    // 基础力量
    cultivation: cultivationOf(u),// 修为百分比（无上限，单独作用于基础力量）
    assocBadge: u.assocBadge || 0,
    maxCaughtWeight: u.maxCaughtWeight || 0,
    currentMap: u.currentMap || DEFAULT_MAP,
    equippedRodId: equippedRod ? equippedRod.id : null,
    equippedRodName: equippedRod ? equippedRod.name : '无',
    equippedRodPower: equippedRod ? equippedRod.power || 0 : 0,
    equippedLineName: equippedLine ? equippedLine.name : '无',
    lineStrength: Math.max(rodLine, lineLine),
    maxCatchWeight: unlimitedCatch ? -1 : (Math.max(rodMax, lineMax) || 800),
    totalBait,
    luckOwned,
    // 已解锁图鉴的鱼名列表（兼容数组与逗号分隔字符串两种存档格式）
    codex: Array.isArray(u.codex)
      ? u.codex
      : (typeof u.codex === 'string' && u.codex.trim()
          ? u.codex.split(',').map((s) => s.trim()).filter(Boolean)
          : []),
    skills: skillsOf(u), // 已修炼功法 id 列表（兼容旧字段）
    skillState: skillStateOf(u), // 每部功法的境界与熟练度（功法阁用）
    inventory
  }
}

// ============================================================
//  钓鱼：抛竿 / 结算
// ============================================================
const pending = new Map()
const ENCOUNTER_TTL = 10 * 60 * 1000

// 抛竿时根据「当前力量」与「地图」生成目标鱼（重量 / 品级 / 难度）。

function consumeBait(userId, baitId) {
  const db = readDb()
  let bait = null
  // 指定鱼饵优先：若指定且库存充足则用之
  if (baitId != null) {
    const target = findFirst(userId, Number(baitId))
    if (target && (target.quantity || 0) > 0) bait = target
  }
  // 未指定或指定鱼饵不足：沿用原逻辑（优先普通鱼饵，否则任意有库存鱼饵）
  if (!bait) {
    bait = findFirst(userId, 5)
    if (!bait || (bait.quantity || 0) <= 0) {
      const all = db.userItems.filter((ui) => ui.userId === userId)
      for (const ui of all) {
        const it = ITEM_MAP.get(ui.itemId)
        if (it && it.type === 'BAIT' && (ui.quantity || 0) > 0) {
          bait = ui
          break
        }
      }
    }
  }
  if (!bait) return null
  bait.quantity = (bait.quantity || 0) - 1
  persist()
  const it = ITEM_MAP.get(bait.itemId)
  return { itemId: bait.itemId, name: it ? it.name : '鱼饵', icon: it ? it.icon : '', power: it ? it.power || 0 : 0 }
}

const RARE_CHEERS = [
  ' 哇哦！你竟把「{fish}」这等灵物钓了上来，整个仙钓界都要为你轰动啦！',
  ' 不得了！「{fish}」成功上岸，这可是能写进钓道传奇的鱼！',
  ' 稀世珍宝「{fish}」被你收入囊中，仙人见了都惊叹！',
  ' 神话 / 山海级的「{fish}」！你这钓技，连钓圣都得拜你为师！'
]

function cast(username, baitId, mapId, blessing, bondFxRaw) {
  const u = userByName(username)
  if (!u) return err('仙门名录上没有此人')
  ensureStarterRod(u.id)

  let profile = buildProfile(u)
  if (!profile.equippedRodPower) return err('你还没有钓竿，先去商店看看')
  if (profile.totalBait <= 0) {
    const shells = u.shells == null ? 0 : u.shells
    if (shells < 10) {
      claimReliefBait(u.id)
      profile = buildProfile(u)
    }
    if (profile.totalBait <= 0) return err('没有鱼饵了，去商店买点')
  }

  const bait = consumeBait(u.id, baitId)
  if (!bait) return err('该鱼饵不足或不存在，换一种或去商店买')
  const premiumBait = bait.power > 0
  const rodPower = profile.equippedRodPower
  const luck = !!profile.luckOwned
  const maxCatch = profile.maxCatchWeight == null ? 800 : profile.maxCatchWeight
  const unlimited = maxCatch < 0 // -1 = 无上限（深渊海神竿），不再截断鱼重
  const lineStrength = profile.lineStrength || 300
  const power = powerOf(u)

  const map = MAP_MAP.get(mapId) || MAP_MAP.get(u.currentMap) || MAP_MAP.get(DEFAULT_MAP)
  // 指定地图时顺带更新「当前所在」，与后端 cast 行为一致
  if (mapId && MAP_MAP.get(String(mapId)) && u.currentMap !== String(mapId)) {
    u.currentMap = String(mapId)
    persist()
  }

  // 后台金币奖励倍率 × 功法收益加成（引灵诀 / 钓道真解，按境界动态计算）
  const admin = safeAdminConfig()
  const adminCoinMul = admin && admin.currency ? admin.currency.shellMultiplier : 1
  const sBonus = skillBonusOf(skillStateOf(u))
  const coinMulAdj = adminCoinMul * sBonus.yieldMul
  // 观水诀：稀有及以上更易现身——按境界把稀有提权系数折算成普通鱼重量上浮
  const guanshuiMul = (sBonus.guanshuiBoost - 1) / (1.6 - 1) // 一重天入门 = 1
  const guanshui = guanshuiMul > 0

  // ===== 新玩法：天时灵汐 / 仙缘奇遇 / 本命法宝，在抛竿瞬间合成三组倍率 =====
  // 天时按本地时间确定性计算（与后端 SkyUtil 同构）；奇遇约 22% 触发；
  // blessing 为洞天「本命法宝」淬炼等级 0~10，由前端传入、此处 clamp。
  const sky = skyAt(new Date())
  const skyFx = skyEffects(sky.weatherKey, sky.shichenIndex)
  const fortune = rollFortune()
  const fx = fortune || {}
  const lv = Math.max(0, Math.min(10, Number(blessing) || 0))
  const forgeFx = forgeBonus(lv)
  // 仙钓道途 · 灵契 + 图鉴大成加成（bondFx 由前端从 feature 状态计算后传入），
  // 与后端 GameService 同构 clamp，防止异常值破坏平衡。
  const bf = bondFxRaw && typeof bondFxRaw === 'object' ? bondFxRaw : {}
  const bondFx = {
    rareBoost: Math.max(0, Math.min(0.5, Number(bf.rareBoost) || 0)),
    weightMul: Math.max(1, Math.min(3, Number(bf.weightMul) || 1)),
    coinMul: Math.max(1, Math.min(5, Number(bf.coinMul) || 1)),
    tensionMul: Math.max(0.5, Math.min(1, Number(bf.tensionMul) || 1))
  }
  const rareAdd = skyFx.rareBoost + (fx.rareBoost || 0) + forgeFx.rareBoost + bondFx.rareBoost
  const weightMul = skyFx.weightMul * (fx.weightMul || 1) * forgeFx.weightMul * bondFx.weightMul
  const yieldMul = skyFx.coinMul * (fx.coinMul || 1) * forgeFx.coinMul * bondFx.coinMul
  const extraShells = fortuneBonusShells(fortune ? fortune.id : null)

  // 鱼饵 / 幸运草小幅提升专属鱼概率；天时 / 奇遇 / 法宝叠加后封顶 98%
  let exRate = map.exclusiveRate || 0
  if (premiumBait) exRate = Math.min(1, exRate + 0.05)
  if (luck) exRate = Math.min(1, exRate + 0.05)
  exRate = Math.min(0.98, exRate + rareAdd)

  let fish, weight, tier
  if (Math.random() < exRate) {
    // 专属鱼：重量 = 力量 × 地图系数（受钓竿承重上限限制）
    fish = EXCLUSIVE_FISH[rand(EXCLUSIVE_FISH.length)]
    const m = map.exMin + Math.random() * (map.exMax - map.exMin)
    weight = round1(power * m * weightMul)
    if (!unlimited && weight > maxCatch) weight = maxCatch
    tier = tierByMul(weight / power)
  } else {
    // 普通鱼：重量围绕力量分布（正常约 = 力量）
    let m
    const r = Math.random()
    if (r < 0.55) m = 0.4 + Math.random() * 0.6 // 0.4 ~ 1.0
    else if (r < 0.85) m = 1.0 + Math.random() * 0.5 // 1.0 ~ 1.5（自身极限）
    else m = 1.5 + Math.random() * 2.5 // 1.5 ~ 4.0（超极限）
    // 观水诀：把低倍数区间的鱼向上提，让稀有品级更易出现（与后端提权逻辑等效）
    if (guanshui && m < 1.5) m = Math.min(1.5, m * (1 + 0.35 * guanshuiMul))
    weight = round1(power * m * weightMul)
    if (!unlimited && weight > maxCatch) weight = maxCatch
    tier = tierByMul(weight / power)
    const pool = POOLS[tier]
    fish = pool[rand(pool.length)]
  }
  const td = TIERS[tier]

  // 货币统一为金币：原「贝壳口径奖励」与原「金石口径奖励」合并成一份金币
  const rewardShells = Math.round(
    (td.shellMul * (10 + 3 * Math.pow(weight, 0.75)) + td.goldMul * Math.pow(weight, 0.45))
    * (coinMulAdj || 1) * yieldMul
  ) + extraShells
  const rewardGold = 0 // 兼容字段：金石已取消，恒为 0

  const m = weight / power
  const breakRisk = computeBreakRisk(weight, power, lineStrength, maxCatch)
  const difficulty = clamp(0.3 + m * 0.45, 0.3, 4)
  const berserkChance = Math.min(0.95, td.berserkBase + Math.min(1, m / 4) * 0.15)

  // 清理过期遭遇
  const now = Date.now()
  for (const [k, v] of pending) if (now - v.createdAt > ENCOUNTER_TTL) pending.delete(k)

  const encounterId = 'e' + now.toString(36) + Math.random().toString(36).slice(2, 8)
  pending.set(encounterId, {
    encounterId,
    username,
    fishName: fish.name,
    fishIcon: fish.icon,
    tier,
    tierName: td.label,
    weight,
    rewardShells,
    rewardGold,
    lore: fish.lore,
    baitId: bait.itemId,
    baitName: bait.name,
    baitIcon: bait.icon,
    fortuneId: fortune ? fortune.id : null,
    skyKey: sky.weatherKey,
    shichenIndex: sky.shichenIndex,
    createdAt: now,
    settled: false
  })

  return ok({
    encounterId,
    fishName: fish.name,
    fishIcon: fish.icon,
    tier,
    tierName: td.label,
    weight,
    rewardShells,
    rewardGold,
    lore: fish.lore,
    baitId: bait.itemId,
    baitName: bait.name,
    baitIcon: bait.icon,
    mapId: map.id,
    mapName: map.name,
    rodPower,
    lineStrength,
    maxCatchWeight: maxCatch,
    power,
    difficulty: round2(difficulty),
    breakRisk: round2(breakRisk),
    berserkChance: round2(berserkChance),
    totalBait: profile.totalBait - 1,
    shells: profile.shells,
    goldStones: profile.goldStones,
    skyKey: sky.weatherKey,
    shichenIndex: sky.shichenIndex,
    fortuneId: fortune ? fortune.id : null,
    blessing: lv,
    message: `${fortune ? `【仙缘·${fortune.name}】` : ''}有东西咬钩了！这是${map.name}的${fish.name}，握紧鱼竿，开始收线！`
  })
}

function breakEquippedRod(u) {
  const db = readDb()
  const equipped = db.userItems.filter((ui) => ui.userId === u.id && ui.equipped === 1)
  const rod = equipped.find((ui) => {
    const it = ITEM_MAP.get(ui.itemId)
    return it && it.type === 'ROD'
  })
  if (!rod) return
  const q = rod.quantity == null ? 1 : rod.quantity
  if (q <= 1) db.userItems = db.userItems.filter((ui) => ui.id !== rod.id)
  else {
    rod.quantity = q - 1
    rod.equipped = 0
  }
  persist()
}

// ============================================================
//  每日签到（与后端 SignInService 同构）
// ============================================================
function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function signRewardForDay(day) {
  const base = 100 + Math.max(0, day - 1) * 50
  return day % 7 === 0 ? base + 500 : base
}
function signStateOf(u, signed, reward, message) {
  const streak = u.signStreak || 0
  // 固定第 1~7 天奖励预览（第 7 天里程碑），与面板「第 N 天」标签一致
  const weekRewards = []
  for (let day = 1; day <= 7; day++) weekRewards.push(signRewardForDay(day))
  return ok({
    signed,
    rewardShells: reward,
    message,
    streak,
    total: u.signTotal || 0,
    todaySigned: u.lastSignDate === todayStr(),
    weekRewards,
    shells: u.shells == null ? 0 : u.shells
  })
}
function signInInfo(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  return signStateOf(u, false, 0, '')
}
function signIn(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const today = todayStr()
  if (u.lastSignDate === today) {
    return ok(signStateOf(u, false, 0, '今日已签到，明日再来领奖吧～').data)
  }
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const yStr = todayStr(yesterday)
  let streak = u.signStreak || 0
  if (!u.lastSignDate || u.lastSignDate !== yStr) streak = 0
  streak += 1
  const reward = signRewardForDay(streak)
  u.signStreak = streak
  u.signTotal = (u.signTotal || 0) + 1
  u.lastSignDate = today
  u.shells = (u.shells == null ? 0 : u.shells) + reward
  persist()
  const milestone = streak % 7 === 0 ? ' · 连签 7 日里程碑！额外奖励已发放' : ''
  const msg = `签到成功！连签 ${streak} 天，获得 ${reward} 金币${milestone}`
  return ok(signStateOf(u, true, reward, msg).data)
}

// ============================================================
//  仙钓天榜（跨玩家排行榜，与后端 LeaderboardService 同构）
// ============================================================
function countOfStr(s) {
  if (typeof s !== 'string' || !s.trim()) return 0
  return s.split(',').filter((x) => x.trim()).length
}
function scoreOfUser(u) {
  const shells = Math.max(0, u.shells || 0)
  const weight = Math.max(0, u.maxCaughtWeight || 0)
  const codex = Array.isArray(u.codex) ? u.codex.length : countOfStr(u.codex)
  const skills = Array.isArray(u.skills) ? u.skills.length : countOfStr(u.skills)
  const cult = Math.max(0, u.cultivation || 0)
  const sign = Math.max(0, u.signTotal || 0)
  const badge = Math.max(0, u.assocBadge || 0)
  return Math.floor(shells / 1000) + Math.floor(weight / 100) + codex * 20 + skills * 30 + cult + sign * 5 + badge * 50
}
function leaderboardBoard(type, limit) {
  const db = readDb()
  const users = (db.users || []).filter((u) => u.username !== 'admin')
  let metric, label
  switch (type) {
    case 'wealth': metric = (u) => Math.max(0, u.shells || 0); label = '财富榜'; break
    case 'weight': metric = (u) => Math.max(0, u.maxCaughtWeight || 0); label = '巨物榜'; break
    case 'codex': metric = (u) => (Array.isArray(u.codex) ? u.codex.length : countOfStr(u.codex)); label = '图鉴榜'; break
    case 'signin': metric = (u) => Math.max(0, u.signTotal || 0); label = '勤修榜'; break
    case 'achievement':
    default: metric = scoreOfUser; label = type && type !== 'overall' ? '综合榜' : '综合榜'; break
  }
  const cap = Math.max(1, Math.min(100, Number(limit) || 20))
  const sorted = users.slice().sort((a, b) => metric(b) - metric(a) || String(a.username).localeCompare(String(b.username)))
  const rows = sorted.slice(0, cap).map((u, i) => ({ rank: i + 1, username: u.username, value: metric(u) }))
  return ok({ type: type || 'overall', label, rows, totalUsers: users.length })
}
function leaderboardOverview(username) {
  const data = {}
  for (const t of ['wealth', 'weight', 'codex', 'achievement', 'signin']) {
    data[t] = leaderboardBoard(t, 3).data
  }
  const overall = leaderboardBoard('achievement', 100).data
  let myRank = null, myScore = 0
  for (const r of overall.rows) {
    if (username && r.username === username) { myRank = r.rank; myScore = r.value; break }
  }
  if (myRank == null && username) {
    const u = userByName(String(username))
    if (u && u.username !== 'admin') { myRank = overall.totalUsers; myScore = scoreOfUser(u) }
  }
  data.myRank = myRank
  data.myScore = myScore
  return ok(data)
}

/** 功法目录（功法阁渲染用，无需登录） */
function skillCatalog() {
  return ok(SKILL_CATALOG)
}

/** 参悟功法：消耗金币解锁（一重天·入门，熟练度 0），与后端 cultivate 同构 */
function cultivate(username, skillId) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const def = SKILL_MAP_LOCAL.get(String(skillId || ''))
  if (!def) return err('功法不存在，无此传承')
  const state = skillStateOf(u)
  if (state[def.id]) return err('该功法已参悟，靠钓鱼积累熟练度后可突破')
  const shells = u.shells == null ? 0 : u.shells
  if (shells < def.cost) return err(`金币不足，参悟《${def.name}》需要 ${def.cost} 金币`)
  u.shells = shells - def.cost
  state[def.id] = { lv: 1, prof: 0 }
  u.skills = serializeSkillState(state)
  persist()
  return ok({ shells: u.shells, goldStones: 0, skills: skillsOf(u), skillState: state }, `成功参悟《${def.name}》！`)
}

/** 功法突破：熟练度满后消耗大量金币，境界 +1、熟练度清零 */
function breakthrough(username, skillId) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const def = SKILL_MAP_LOCAL.get(String(skillId || ''))
  if (!def) return err('功法不存在，无此传承')
  const state = skillStateOf(u)
  const cur = state[def.id]
  if (!cur) return err(`尚未参悟《${def.name}》，无法突破`)
  if (cur.prof < PROF_MAX) {
    return err(`《${def.name}》熟练度未满（${cur.prof}/${PROF_MAX}），只能钓鱼积累`)
  }
  const wugouDiscount = skillBonusOf(state).wugouDiscount
  const cost = breakthroughCost(def, cur.lv, wugouDiscount)
  if (cost == null) return err(`《${def.name}》已臻至最高境界`)
  const shells = u.shells == null ? 0 : u.shells
  if (shells < cost) return err(`金币不足，突破《${def.name}》需要 ${cost} 金币`)
  u.shells = shells - cost
  state[def.id] = { lv: cur.lv + 1, prof: 0 }
  u.skills = serializeSkillState(state)
  persist()
  return ok(
    { shells: u.shells, goldStones: 0, skills: skillsOf(u), skillState: state, cost },
    `《${def.name}》突破成功！境界提升至 ${cur.lv + 1} 级，消耗 ${cost} 金币`
  )
}

function settle({ username, encounterId, landed, breakType }) {
  if (!username || !encounterId) return err('结算参数不完整')
  const u = userByName(username)
  if (!u) return err('仙门名录上没有此人')
  const pe = pending.get(encounterId)
  if (!pe || pe.username !== username) return err('这次咬钩已经跑掉了')
  if (pe.settled) return err('这条鱼已经结算过了')
  pe.settled = true
  pending.delete(encounterId)

  const bt = breakType || 'NONE'
  const r = {
    fishName: pe.fishName,
    fishIcon: pe.fishIcon,
    tier: pe.tier,
    tierName: pe.tierName,
    weight: pe.weight,
    breakType: bt,
    landed: false,
    rodBroken: false,
    rewardShells: 0,
    rewardGold: 0
  }

  if (landed) {
    u.shells = (u.shells == null ? 0 : u.shells) + pe.rewardShells
    // 图鉴解锁：钓起的鱼写入 codex（去重）
    if (!Array.isArray(u.codex)) u.codex = []
    if (!u.codex.includes(pe.fishName)) {
      u.codex.push(pe.fishName)
      r.codexUnlocked = pe.fishName
    }
    // 功法熟练度：唯一来源 = 成功钓起鱼；按鱼品级与重量增长，满 PROF_MAX 封顶待突破
    const sState = skillStateOf(u)
    const gain = proficiencyGain(pe.tier, pe.weight)
    const profChanges = []
    for (const id of Object.keys(sState)) {
      const e = sState[id]
      if (e.prof >= PROF_MAX) continue
      const before = e.prof
      e.prof = Math.min(PROF_MAX, e.prof + gain)
      profChanges.push({ id, name: defNameOf(id), gain: e.prof - before, prof: e.prof, full: e.prof >= PROF_MAX })
    }
    if (profChanges.length) {
      u.skills = serializeSkillState(sState)
      r.skillProfGain = gain
      r.skillProfChanges = profChanges
    }
    r.landed = true
    r.rewardShells = pe.rewardShells
    r.rewardGold = pe.rewardGold
    r.message = `钓起来了！${pe.fishName} ${pe.weight} 斤，获得 ${pe.rewardShells} 金币`
    if (pe.tier === 'MYTHIC' || pe.tier === 'SHANHAI') {
      r.celebrateMessage = RARE_CHEERS[rand(RARE_CHEERS.length)].replace('{fish}', pe.fishName)
    }
    // 钓鱼协会挂钩：协会任务进度 / 100 人钓鱼比赛 / 认证徽章
    const assocMsgs = assocOnCatch(u, pe.fishName, pe.weight)
    if (assocMsgs.length) r.assocMessages = assocMsgs
    // 修为系统成长（唯一规则）：成功钓起「重量超过自身上限（当前总力量）10%」的鱼触发突破。
    // 突破时：① 基础力量按 1%~50% 随机波动增长；② 修为百分比独立按 1~50 个百分点增长。
    // 两者均无上限；修为单独存储，只作用于基础力量，基础力量提升后按同百分比重算总力量。
    const pw = powerOf(u) // 当前总力量（基础 × (1+修为%)），作为「自身上限」判定基准
    if (pe.weight > pw * 1.1) {
      const baseGainPct = 1 + rand(50)   // 基础力量增长：1~50%
      const cultGain = 1 + rand(50)      // 修为增长：1~50 个百分点（独立随机）
      const oldBase = basePowerOf(u)
      const oldCult = cultivationOf(u)
      const newBase = Math.round(oldBase * (1 + baseGainPct / 100))
      const newCult = oldCult + cultGain
      const newTotal = Math.round(newBase * (1 + newCult / 100))
      u.power = newBase
      u.cultivation = newCult
      r.powerGain = newBase - oldBase        // 基础力量净增
      r.powerGainPct = baseGainPct           // 基础力量增长百分比（1~50）
      r.cultivationGain = cultGain           // 修为净增百分点
      r.cultivation = newCult                // 最新修为百分比
      r.powerGainTotal = newTotal - pw       // 总力量净增（含修为放大）
      r.powerKind = 'over-limit'
      r.message += ` 突破极限！基础力量 +${r.powerGain}（+${baseGainPct}%），修为 +${cultGain}% → ${newCult}%，总力量 ${newTotal}`
    }
  } else {
    if (bt === 'ROD') {
      breakEquippedRod(u)
      r.rodBroken = true
      r.message = '啪！鱼竿被暴走的巨物生生拽断，鱼跑了…快去背包换一根'
    } else if (bt === 'LINE') {
      r.message = `啪！鱼线被 ${pe.weight} 斤的力道挣断，鱼跑了…换更结实的线吧`
    } else if (bt === 'ESCAPE') {
      r.message = '提竿太慢，鱼儿脱钩溜走了'
    } else if (bt === 'TIMEOUT') {
      r.message = '收线太久，鱼儿沉底逃走了…'
    } else {
      r.message = '这条鱼还是跑掉了…'
    }
  }
  persist()

  r.shells = u.shells == null ? 0 : u.shells
  r.goldStones = 0 // 兼容字段
  r.power = powerOf(u)          // 总力量（供前端展示与结算回写）
  r.basePower = basePowerOf(u)  // 基础力量
  r.cultivation = cultivationOf(u) // 修为百分比
  r.skillState = skillStateOf(u)   // 功法境界与熟练度（供结算面板展示）
  return ok(r)
}

function defNameOf(id) {
  const d = SKILL_MAP_LOCAL.get(id)
  return d ? d.name : id
}

// ============================================================
//  洞天福地：灵池 / 悬赏令 / 本命法宝（统一状态存档）
// ------------------------------------------------------------
// 状态惰性挂在 user.feature 上，不提升存档版本号，避免影响旧存档迁移用例。
// 金币发放按 earnedTotal 差额结算，与后端 FeatureService 同构：
// 重复提交同一状态不会重复入账，负数差额即扣费（扩建 / 淬炼）。
// ============================================================
function featureState(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  return ok({ state: u.feature || null, shells: u.shells == null ? 0 : u.shells })
}

function featureSave(username, state, earnedTotal) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  if (!state || typeof state !== 'object' || !('earnedTotal' in state)) return err('洞天存档格式不正确')
  const st = normalizeFeature(state)
  const next = Number(earnedTotal) || 0
  const prev = Number(u.feature && u.feature.earnedTotal) || 0
  const rawDelta = next - prev
  const delta = Math.max(-200000, Math.min(200000, rawDelta))
  const balance = (u.shells == null ? 0 : u.shells) + delta
  if (balance < 0) return err('金币不足，无法完成本次洞天操作')
  // 关键：存回 prev + delta（实际入账值），而非未截断的 next。
  // 否则单次收益超过 ±20万 时，存档净值与实际余额永久错位。
  st.earnedTotal = prev + delta
  u.shells = balance
  u.feature = st
  persist()
  return ok({ state: st, shells: u.shells, delta })
}

// ============================================================
//  商店：目录 / 购买 / 装备
// ============================================================
function shopItems() {
  return ok(SHOP_ITEMS.slice().sort((a, b) => a.sort - b.sort))
}

function buy(username, itemId, quantity) {
  let qty = Number(quantity)
  if (!qty || qty < 1) qty = 1
  const u = userByName(username)
  if (!u) return err('仙门名录上没有此人')
  const item = ITEM_MAP.get(Number(itemId))
  if (!item) return err('商店里没有这件商品')
  const cost = item.price * qty
  const shells = u.shells == null ? 0 : u.shells
  if (shells < cost) return err('金币不够啦，先去钓鱼赚点')

  u.shells = shells - cost
  const db = readDb()

  const hasEquipped = db.userItems.some((ui) => ui.userId === u.id && ui.equipped === 1)
  const existing = findFirst(u.id, item.id)
  if (existing) {
    existing.quantity = (existing.quantity || 0) + qty
  } else {
    const autoEquip = (item.type === 'ROD' || item.type === 'LINE') && !hasEquipped
    db.userItems.push({
      id: db.nextUserItemId++,
      userId: u.id,
      itemId: item.id,
      quantity: qty,
      equipped: autoEquip ? 1 : 0
    })
  }
  persist()
  return ok(buildProfile(u), '购买成功')
}

function equip(username, userItemId) {
  const u = userByName(username)
  if (!u) return err('仙门名录上没有此人')
  const db = readDb()
  const target = db.userItems.find((ui) => ui.id === Number(userItemId))
  if (!target || target.userId !== u.id) return err('背包里没有这件道具')
  const it = ITEM_MAP.get(target.itemId)
  if (!it || (it.type !== 'ROD' && it.type !== 'LINE')) return err('只有钓竿或鱼线工具才能装备')

  // 同类型装备全部卸下
  for (const ui of db.userItems.filter((x) => x.userId === u.id && x.equipped === 1)) {
    const other = ITEM_MAP.get(ui.itemId)
    if (other && other.type === it.type) ui.equipped = 0
  }
  target.equipped = 1
  persist()
  return ok(buildProfile(u), '已装备 ' + it.name)
}

// ============================================================
//  账号：注册 / 登录
// ============================================================
function register({ username, email, password }) {
  const name = String(username || '').trim()
  // 注册界面已取消邮箱：未填写时按道号自动生成占位邮箱，保持数据模型不变
  const mail = String(email || '').trim() || (name ? name + '@xiandao.world' : '')
  if (!name || !password) return err('注册信息填写不完整哦')
  const db = readDb()
  if (db.users.some((u) => u.username === name)) return err('此道号已被先人占用，另择一名号吧')
  if (email && email.trim() && db.users.some((u) => u.email === mail)) return err('该仙讯邮箱已注册过，直接回山门登录吧')

  const id = db.nextUserId++
  // 新玩家初始金币：后台可配置；旧「初始金石」配置一并折算进来，默认 50
  const admin = safeAdminConfig()
  const cur = admin && admin.currency ? admin.currency : null
  const starterCoins = cur
    ? (Number(cur.starterShells) || 0) + (Number(cur.starterGold) || 0)
    : 50
  db.users.push({
    id,
    username: name,
    email: mail,
    password: password, // 按需求：明文存储，不做加密
    permission: 1, // 注册用户默认权限：1 = 默认权限（普通玩家）
    shells: starterCoins,
    goldStones: 0,
    power: 100, // 初始基础力量 = 100
    cultivation: 0, // 初始修为 = 0%
    currentMap: DEFAULT_MAP, // 初始所在地图：灵湖
    createTime: new Date().toISOString()
  })
  // 新手礼包：1 把初级钓竿（已装备）+ 5 个普通鱼饵
  db.userItems.push({ id: db.nextUserItemId++, userId: id, itemId: 1, quantity: 1, equipped: 1 })
  db.userItems.push({ id: db.nextUserItemId++, userId: id, itemId: 5, quantity: 5, equipped: 0 })
  persist()
  const u = userByName(name)
  return ok(
    { id: u.id, username: u.username, email: u.email, permission: 1, shells: u.shells, goldStones: u.goldStones, power: powerOf(u), basePower: basePowerOf(u), cultivation: cultivationOf(u), currentMap: u.currentMap || DEFAULT_MAP },
    '入道成功，欢迎踏入仙钓大陆'
  )
}

function login({ username, password, captchaOk }) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('查无此道号，仙门名录上没有此人了')
  if (u.password !== password) return err('护道法印不对，心魔可趁机而入了')
  // 验证码校验：前端组件校验后传入 captchaOk=true；缺省时也允许（兼容测试/老存档）
  if (captchaOk === false) return err('仙符不对，请重新辨认')
  return ok(
    { id: u.id, username: u.username, email: u.email, permission: u.permission, shells: u.shells, goldStones: u.goldStones, power: powerOf(u), basePower: basePowerOf(u), cultivation: cultivationOf(u), currentMap: u.currentMap || DEFAULT_MAP },
    `登仙成功，欢迎回到仙钓大陆`
  )
}

// ============================================================
//  后台鉴权（基于用户表：permission 0 = 管理员，1 = 默认/普通）
// ============================================================
/** 后台登录：必须是权限为 0（管理员）的用户才能进入后台 */
export function adminLogin({ username, password }) {
  const u = userByName(String(username || '').trim())
  if (!u || u.password !== password) {
    return { code: 400, message: '账号或密码错误', data: null }
  }
  if (u.permission !== 0) {
    return { code: 403, message: '无权限访问后台系统（当前账号不是管理员）', data: null }
  }
  return {
    code: 200,
    message: '管理员登录成功',
    // 本地模式也签发一个会话 token：auto 模式下路由守卫要求会话带 token，
    // 否则本地登录成功后会被 /admin/home 守卫反复踢回登录页，表现为「点击登录没反应」。
    data: { username: u.username, permission: u.permission, token: 'local-admin-' + u.username, loginAt: Date.now() }
  }
}

/** 修改后台账号密码（明文，与用户表一致） */
export function changeUserPassword({ username, oldPassword, newPassword }) {
  const u = userByName(String(username || '').trim())
  if (!u) return { code: 400, message: '账号不存在' }
  if (u.password !== oldPassword) return { code: 400, message: '原密码不正确' }
  if (!newPassword || String(newPassword).length < 6) return { code: 400, message: '新密码至少 6 位' }
  u.password = newPassword
  persist()
  return { code: 200, message: '密码已修改，请重新登录' }
}

// ============================================================
//  后台用户管理（与后端 AdminUserController 接口契约保持一致）
// ============================================================
/** 脱敏：不返回明文密码 */
function sanitizeUser(u) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    permission: u.permission == null ? 1 : u.permission,
    shells: u.shells == null ? 0 : u.shells,
    goldStones: 0, // 兼容字段：货币统一为金币后恒为 0
    power: powerOf(u),
    basePower: basePowerOf(u),
    cultivation: cultivationOf(u),
    currentMap: u.currentMap || DEFAULT_MAP,
    createTime: u.createTime || null
  }
}

function countAdmins() {
  return readDb().users.filter((u) => u.permission === 0).length
}

/** 用户列表（关键词 / 角色 / 分页） */
function listUsers(params = {}) {
  const db = readDb()
  let list = db.users.slice()
  const kw = String(params.keyword || '').trim().toLowerCase()
  if (kw) {
    list = list.filter(
      (u) => u.username.toLowerCase().includes(kw) || String(u.email || '').toLowerCase().includes(kw)
    )
  }
  if (params.permission !== '' && params.permission != null) {
    list = list.filter((u) => String(u.permission) === String(params.permission))
  }
  list.sort((a, b) => a.id - b.id)
  const total = list.length
  const p = Number(params.page) > 0 ? Number(params.page) : 1
  const ps = Number(params.pageSize) > 0 ? Number(params.pageSize) : 10
  const from = Math.min((p - 1) * ps, Math.max(0, total))
  const to = Math.min(from + ps, total)
  return ok({
    list: list.slice(from, to).map(sanitizeUser),
    total,
    page: p,
    pageSize: ps
  })
}

function getUser(id) {
  const u = readDb().users.find((x) => x.id === Number(id))
  if (!u) return err('用户不存在')
  return ok(sanitizeUser(u))
}

function updateUser(b = {}) {
  const db = readDb()
  const u = db.users.find((x) => x.id === Number(b.id))
  if (!u) return err('用户不存在')
  if (b.email != null) {
    const mail = String(b.email).trim()
    if (!mail) return err('邮箱不能为空')
    if (db.users.some((x) => x.id !== u.id && x.email === mail)) return err('该邮箱已被其他用户使用')
    u.email = mail
  }
  if (b.shells != null) u.shells = clamp(Number(b.shells) || 0, 0, 1e12)
  if (b.power != null) u.power = clamp(Math.round(Number(b.power) || 0), 0, 1e12) // 基础力量，无实际上限
  if (b.cultivation != null) u.cultivation = clamp(Math.round(Number(b.cultivation) || 0), 0, 1e12) // 修为%，无上限
  if (b.currentMap != null) {
    if (MAP_MAP.get(String(b.currentMap))) u.currentMap = String(b.currentMap)
    else return err('未知地图：' + b.currentMap)
  }
  if (b.permission != null) {
    const perm = Number(b.permission) === 0 ? 0 : 1
    if (perm === 1 && u.permission === 0 && countAdmins() <= 1) {
      return err('至少需要保留一名管理员，无法降级最后一名管理员')
    }
    u.permission = perm
  }
  persist()
  return ok(sanitizeUser(u), '用户已更新')
}

function deleteUser(id) {
  const db = readDb()
  const u = db.users.find((x) => x.id === Number(id))
  if (!u) return err('用户不存在')
  if (u.permission === 0 && countAdmins() <= 1) {
    return err('至少需要保留一名管理员，无法删除最后一名管理员')
  }
  db.users = db.users.filter((x) => x.id !== u.id)
  persist()
  return ok(null, '用户已删除')
}

function resetUserPassword(id, newPassword) {
  const u = readDb().users.find((x) => x.id === Number(id))
  if (!u) return err('用户不存在')
  if (!newPassword || String(newPassword).length < 6) return err('新密码至少 6 位')
  u.password = String(newPassword) // 离线模式：明文存储，与既有约定一致
  persist()
  return ok(null, '密码已重置')
}

function createUser(b = {}) {
  const name = String(b.username || '').trim()
  const mail = String(b.email || '').trim()
  if (!name || !mail) return err('用户名和邮箱不能为空')
  if (!b.password || String(b.password).length < 6) return err('密码至少 6 位')
  const db = readDb()
  if (db.users.some((u) => u.username === name)) return err('该用户名已被占用')
  if (db.users.some((u) => u.email === mail)) return err('该邮箱已注册过')
  const id = db.nextUserId++
  const newUser = {
    id,
    username: name,
    email: mail,
    password: String(b.password), // 离线模式：明文存储
    permission: Number(b.permission) === 0 ? 0 : 1,
    shells: b.shells != null ? clamp(Number(b.shells), 0, 1e12) : 50,
    goldStones: 0,
    power: b.power != null ? clamp(Math.round(Number(b.power)), 0, 1e12) : 100,
    cultivation: b.cultivation != null ? clamp(Math.round(Number(b.cultivation)), 0, 1e12) : 0,
    currentMap: MAP_MAP.get(String(b.currentMap)) ? String(b.currentMap) : DEFAULT_MAP,
    createTime: new Date().toISOString()
  }
  db.users.push(newUser)
  persist()
  return ok(sanitizeUser(newUser), '创建成功')
}

// ============================================================
//  钓鱼协会：任务 / 100 人钓鱼比赛 / 1-9 星认证徽章
// ============================================================
//  - 协会不定时发布钓鱼任务，每波 10 条（≥1 山海 + ≥3 神话），完成后可领奖励；
//  - 钓鱼比赛：真人在线报名 → 1 分钟匹配 → 不足 100 人由人机补齐 → 比赛 1 小时比总重；
//  - 认证徽章：单独钓起一只 ≥ 门槛重量的灵鱼即可获得对应星级认证。
// ============================================================
const BADGE_THRESHOLDS = [1000, 5000, 20000, 100000, 500000, 1000000, 2000000, 5000000, 10000000]
const COMP_MATCH_DURATION = 60 * 1000        // 报名后匹配时长：1 分钟
const COMP_DURATION = 60 * 60 * 1000         // 比赛时长：1 个小时
const COMP_TOTAL = 100                       // 每场参赛人数：100 名（真人优先，不足用人机补齐）
// 真人榜名次奖励（金币）：冠军 1 亿 / 亚军 5000 万 / 季军 1000 万 /
// 4~10 名 500 万 / 11~30 名 300 万；其余真人拿保底 100 万。
const COMP_REWARDS = [
  { min: 1, max: 1, shells: 100000000, title: '冠军' },
  { min: 2, max: 2, shells: 50000000, title: '亚军' },
  { min: 3, max: 3, shells: 10000000, title: '季军' },
  { min: 4, max: 10, shells: 5000000, title: '四至十名' },
  { min: 11, max: 30, shells: 3000000, title: '十一至三十名' }
]
const COMP_BASE_REWARD = 1000000             // 参与保底：只要报名参赛就有 100 万金币
const COMP_BOT_NAMES = [
  '海棉宝宝', '派大星', '章鱼哥', '蟹老板', '珊迪', '痞老板', '小蜗', '珍珍',
  '云中子', '清风道人', '明月真人', '剑无痕', '灵溪子', '玄霄上人', '青丘散人', '白泽居士',
  '赤霄客', '金刀客', '木灵子', '水镜先生', '火云邪神', '土行孙', '天机子', '地藏客',
  '清虚道长', '紫霞仙子', '碧海潮生', '幽篁居士', '星河散人', '辰砂道人', '扶摇子', '沧溟客',
  '流光道人', '问天客', '忘机子', '惊鸿客', '照水真人', '横空道人', '青冥子', '白鹭上人',
  '赤练仙子', '金乌客', '木叶真人', '水月道人', '火德真君', '厚土道人', '天枢子', '地灵客',
  '玄真道人', '紫电青霜', '碧落散人', '幽谷客', '星辰子', '辰光道人'
]
const TASK_LIFETIME_MIN = 20 * 60 * 1000     // 任务有效期：20~40 分钟
const TASK_LIFETIME_MAX = 40 * 60 * 1000
const TASK_GAP_MIN = 5 * 60 * 1000           // 两波任务的发布间隔：5~15 分钟（不定时发布）
const TASK_GAP_MAX = 15 * 60 * 1000
const ASSOC_TASKS_PER_BATCH = 10             // 每波一次发布 10 条任务（≥1 山海 + ≥3 神话）
const ASSOC_TASK_KEEP = 40                   // 最多保留 4 波任务供展示

/** 协会任务鱼池：所有品级灵鱼合并（按品级权重抽样，普通鱼常见、山海鱼稀有） */
const ALL_ASSOC_FISH = TIER_ORDER.flatMap((code) =>
  POOLS[code].map((f) => ({ ...f, tier: code, tierName: TIERS[code].label, minW: TIERS[code].minW, maxW: TIERS[code].maxW, shellMul: TIERS[code].shellMul, goldMul: TIERS[code].goldMul }))
)

/** 协会数据惰性初始化（兼容旧存档） */
function ensureAssoc(db) {
  if (!db.assoc) db.assoc = { nextTaskId: 1, nextTaskAt: 0, tasks: [], competition: null, nextSignups: [], compRecords: [] }
  const a = db.assoc
  if (!Array.isArray(a.tasks)) a.tasks = []
  if (!Array.isArray(a.compRecords)) a.compRecords = []
  if (!Array.isArray(a.nextSignups)) a.nextSignups = []
  if (!a.nextTaskId) a.nextTaskId = 1
  if (a.nextTaskAt == null) a.nextTaskAt = 0
  // 兼容旧版比赛存档（无 phase 字段）：直接丢弃，避免旧结构干扰新流程
  if (a.competition && !a.competition.phase) a.competition = null
  return a
}

/** 不定时发布协会任务：到点后一次发布 10 条「钓指定鱼」任务
 *  · 其中至少 1 条山海鱼任务、3 条神话鱼任务，其余 6 条按品级权重随机
 *  · 这批任务打乱顺序后入列，避免山海/神话总排在前面
 */
function ensureAssocTasks(db, now) {
  const a = ensureAssoc(db)
  if (now < a.nextTaskAt) return
  const rollTier = () => {
    const roll = Math.random()
    // 普通鱼 60% / 稀有 22% / 传说 11% / 神话 5% / 山海 2%
    return roll < 0.6 ? 'COMMON' : roll < 0.82 ? 'RARE' : roll < 0.93 ? 'LEGENDARY' : roll < 0.98 ? 'MYTHIC' : 'SHANHAI'
  }
  const tiers = ['SHANHAI', 'MYTHIC', 'MYTHIC', 'MYTHIC']
  while (tiers.length < ASSOC_TASKS_PER_BATCH) tiers.push(rollTier())
  // Fisher-Yates 打乱，让高品级任务散落在列表各处
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    const tmp = tiers[i]; tiers[i] = tiers[j]; tiers[j] = tmp
  }
  for (const tierCode of tiers) {
    const pool = ALL_ASSOC_FISH.filter((f) => f.tier === tierCode)
    const fish = pool[rand(pool.length)]
    const rewardGold = Math.max(5, Math.round(fish.goldMul * Math.pow(fish.maxW, 0.45) * 4))
    const rewardShells = Math.round(fish.shellMul * (120 + 2 * Math.pow(fish.maxW, 0.6)) * 10) + rewardGold
    a.tasks.push({
      id: a.nextTaskId++,
      fishName: fish.name,
      fishIcon: fish.icon,
      tier: fish.tier,
      tierName: fish.tierName,
      minWeight: fish.minW,
      rewardShells,
      rewardGold,
      publishedAt: now,
      expiresAt: now + TASK_LIFETIME_MIN + rand(TASK_LIFETIME_MAX - TASK_LIFETIME_MIN),
      progress: {},   // { username: 该玩家已钓起该鱼的最大重量 }
      claimedBy: {}   // { username: true 已领奖 }
    })
  }
  // 只保留最近 4 波（40 条）任务供展示
  while (a.tasks.length > ASSOC_TASK_KEEP) a.tasks.splice(0, a.tasks.length - ASSOC_TASK_KEEP)
  a.nextTaskAt = now + TASK_LIFETIME_MAX + TASK_GAP_MIN + rand(TASK_GAP_MAX - TASK_GAP_MIN)
}

/** 协会比赛人机总重抽样：多数对手可以战胜，偶尔冒出钓鱼高手 */
function sampleNpcTotal() {
  const roll = Math.random()
  if (roll < 0.6) return Math.round(30 + Math.random() * 770)        // 30 ~ 800 斤
  if (roll < 0.85) return Math.round(800 + Math.random() * 7200)     // 800 ~ 8000 斤
  if (roll < 0.97) return Math.round(8000 + Math.random() * 92000)   // 8000 ~ 100000 斤
  return Math.round(100000 + Math.random() * 700000)                 // 100000 ~ 800000 斤
}

/** 生成不重复的人机名字（真人不够 100 人时补齐用） */
function compBotNames(count) {
  const names = []
  const used = new Set()
  for (let i = 0; i < count; i++) {
    let name = COMP_BOT_NAMES[i % COMP_BOT_NAMES.length]
    if (i >= COMP_BOT_NAMES.length) name = name + (Math.floor(i / COMP_BOT_NAMES.length) + 1)
    while (used.has(name)) name = name + '·' + (i + 1)
    used.add(name)
    names.push(name)
  }
  return names
}

/** 新建一场匹配（1 分钟），报名者来自「下一场预报名 + 当前报名人」 */
function openMatch(a, now, signups) {
  const uniq = Array.from(new Set(signups))
  a.nextSignups = []
  a.competition = {
    phase: 'MATCHING',
    matchEndsAt: now + COMP_MATCH_DURATION,
    startedAt: 0,
    endsAt: 0,
    signups: uniq,          // 本场报名的真人用户名（只有这些人才能进入参赛名单）
    entries: [],
    finalized: false,
    rank: null,
    reward: null
  }
  return uniq.length
}

/** 推进比赛状态：匹配到期 → 开赛；比赛到期 → 结算，并自动开启下一场匹配 */
function advanceComp(db, now) {
  const a = ensureAssoc(db)
  const c = a.competition
  if (!c) return
  if (c.phase === 'MATCHING' && now >= c.matchEndsAt) {
    startCompRace(a, now)
  } else if (c.phase === 'RUNNING' && now >= c.endsAt) {
    finalizeComp(db, now)
    if (a.nextSignups && a.nextSignups.length) openMatch(a, now, a.nextSignups)
  }
}

/** 匹配结束正式开赛：真人（已报名）全部入场，不足 100 人用人机补齐 */
function startCompRace(a, now) {
  const c = a.competition
  if (!c || c.phase !== 'MATCHING') return
  const entries = c.signups.map((name) => ({
    name, isPlayer: true, total: 0, planned: 0, reward: null, rank: null
  }))
  const botCount = Math.max(0, COMP_TOTAL - entries.length)
  const names = compBotNames(botCount)
  for (let i = 0; i < botCount; i++) {
    entries.push({ name: names[i], isPlayer: false, total: 0, planned: sampleNpcTotal(), reward: null, rank: null })
  }
  c.entries = entries
  c.phase = 'RUNNING'
  c.startedAt = now
  c.endsAt = now + COMP_DURATION
}

/** 比赛结算（双榜）：
 *  · 全场 100 人（真人 + 人机）按总重排「总重榜」rank，只用于榜单展示；
 *  · 高额奖励只在「在线报名的真人玩家」之间按真人榜 realRank 产生，
 *    人机只负责凑满人数，不领奖也不占领奖名额；
 *  · 真人榜前三拿 1 亿 / 5000 万 / 1000 万，4~10 名拿 500 万，11~30 名拿 300 万，
 *    其余真人拿保底 100 万。
 */
function finalizeComp(db, now) {
  const a = ensureAssoc(db)
  const c = a.competition
  if (!c || c.finalized || c.phase === 'FINALIZED') return
  if (c.phase === 'MATCHING') startCompRace(a, now) // 极端情况：匹配期被强制结算
  c.finalized = true
  c.phase = 'FINALIZED'
  // 人机成绩按计划总重定型（进行中已按时间展示部分进度）
  for (const e of c.entries) if (!e.isPlayer) e.total = e.planned
  // 1) 全场总重榜（含人机）
  const sorted = c.entries.slice().sort((x, y) => y.total - x.total)
  sorted.forEach((e, i) => { e.rank = i + 1 })
  // 2) 真人榜：人机不占领奖名次
  const humans = sorted.filter((e) => e.isPlayer)
  humans.forEach((e, i) => {
    e.realRank = i + 1
    const rw = COMP_REWARDS.find((x) => e.realRank >= x.min && e.realRank <= x.max)
    const shells = rw ? rw.shells : COMP_BASE_REWARD
    const u = db.users.find((x) => x.username === e.name)
    if (u) u.shells = (u.shells == null ? 0 : u.shells) + shells
    e.reward = { rank: e.realRank, title: rw ? rw.title : '参与奖', shells }
    a.compRecords.unshift({ username: e.name, rank: e.realRank, total: e.total, at: now })
  })
  if (a.compRecords.length > 100) a.compRecords.length = 100
  c.realPlayerCount = humans.length
  // 名次 / 奖励写在各参赛者 entry 上，assocInfo 按当前查询用户动态返回
  c.rank = null
  c.reward = null
}

/** 钓获挂钩：任务进度 / 比赛成绩 / 徽章认证。返回需要播报的消息数组 */
function assocOnCatch(u, fishName, weight) {
  const db = readDb()
  const now = Date.now()
  const a = ensureAssoc(db)
  ensureAssocTasks(db, now)
  const msgs = []

  // 1) 协会任务进度
  for (const t of a.tasks) {
    if (t.fishName !== fishName || now >= t.expiresAt) continue
    const best = t.progress[u.username] || 0
    if (weight > best) {
      const firstDone = !(u.username in t.progress)
      t.progress[u.username] = weight
      if (firstDone) msgs.push(` 协会任务达成：「钓起一条${t.fishIcon}${t.fishName}」完成！记得去协会领奖`)
    }
  }

  // 2) 钓鱼比赛：进行中则累计本次钓获重量（只有报名入场的真人参赛者才计入）
  advanceComp(db, now)
  const c = a.competition
  if (c && c.phase === 'RUNNING') {
    const me = c.entries.find((e) => e.isPlayer && e.name === u.username)
    if (me) {
      me.total = round1((me.total || 0) + weight)
      msgs.push(` 比赛中！你已累计 ${fmtW(me.total)} 斤`)
    }
  }

  // 3) 认证徽章：单独钓起一只 ≥ 门槛的灵鱼
  if (weight > (u.maxCaughtWeight || 0)) u.maxCaughtWeight = weight
  let star = 0
  for (let i = 0; i < BADGE_THRESHOLDS.length; i++) if (weight >= BADGE_THRESHOLDS[i]) star = i + 1
  if (star > (u.assocBadge || 0)) {
    u.assocBadge = star
    msgs.push(` 钓鱼协会认证：单尾 ${fmtW(weight)} 斤，授予 ${star} 星专属徽章！`)
  }
  persist()
  return msgs
}

function fmtW(n) {
  return n >= 1e8 ? round1(n / 1e8) + ' 亿' : n >= 1e4 ? round1(n / 1e4) + ' 万' : String(n)
}

/** 协会主页数据 */
function assocInfo(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const db = readDb()
  const now = Date.now()
  const a = ensureAssoc(db)
  ensureAssocTasks(db, now)
  advanceComp(db, now)
  persist()

  const tasks = a.tasks.slice().reverse().map((t) => ({
    id: t.id,
    fishName: t.fishName,
    fishIcon: t.fishIcon,
    tier: t.tier,
    tierName: t.tierName,
    minWeight: t.minWeight,
    rewardShells: t.rewardShells,
    rewardGold: 0, // 兼容字段：奖励已并入金币
    publishedAt: t.publishedAt,
    expiresAt: t.expiresAt,
    expired: now >= t.expiresAt,
    done: !!(t.progress && u.username in t.progress),
    claimed: !!(t.claimedBy && u.username in t.claimedBy),
    myWeight: (t.progress && t.progress[u.username]) || 0
  }))

  const star = u.assocBadge || 0
  let comp = null
  if (a.competition) {
    const c = a.competition
    const matching = c.phase === 'MATCHING'
    let entries
    if (matching) {
      // 匹配期：只展示已报名的真人，逐一确认「真人在线报名才会被匹配」
      entries = c.signups.map((name) => ({
        name, isPlayer: true, isMe: name === u.username, total: 0, rank: null, realRank: null, reward: null
      }))
    } else {
      const elapsed = Math.max(0, Math.min(COMP_DURATION, now - c.startedAt))
      // 人机成绩随时间推进逐步浮出（模拟对手同时在钓）
      entries = c.entries.map((e) => ({
        name: e.name,
        isPlayer: !!e.isPlayer,
        isMe: e.name === u.username,
        total: e.isPlayer ? e.total || 0 : Math.min(e.planned, Math.round(e.planned * elapsed / COMP_DURATION)),
        rank: c.phase === 'FINALIZED' ? e.rank : null,
        realRank: c.phase === 'FINALIZED' ? (e.realRank || null) : null,
        reward: c.phase === 'FINALIZED' ? e.reward : null
      }))
    }
    const mine = entries.find((e) => e.isMe)
    comp = {
      phase: c.phase,
      matchEndsAt: c.matchEndsAt || 0,
      signupCount: matching ? (c.signups || []).length : (c.entries || []).filter((e) => e.isPlayer).length,
      botCount: matching ? Math.max(0, COMP_TOTAL - (c.signups || []).length) : (c.entries || []).filter((e) => !e.isPlayer).length,
      totalPlayers: COMP_TOTAL,
      startedAt: c.startedAt,
      endsAt: c.endsAt,
      duration: COMP_DURATION,
      finalized: c.phase === 'FINALIZED',
      rank: mine ? (mine.realRank != null ? mine.realRank : mine.rank) : null, // 领奖名次：真人榜
      overallRank: mine ? mine.rank : null,                                    // 全场 100 人总重榜名次
      realPlayerCount: matching ? (c.signups || []).length
        : (c.realPlayerCount || (c.entries || []).filter((e) => e.isPlayer).length),
      reward: mine ? mine.reward : null,
      remaining: matching ? Math.max(0, c.matchEndsAt - now)
        : c.phase === 'RUNNING' ? Math.max(0, c.endsAt - now) : 0,
      total: mine ? mine.total : 0,
      entries: matching ? entries : entries.sort((x, y) => y.total - x.total)
    }
  }

  return ok({
    badgeStar: star,
    maxCaughtWeight: u.maxCaughtWeight || 0,
    badgeThresholds: BADGE_THRESHOLDS,
    nextBadgeTarget: star < BADGE_THRESHOLDS.length ? BADGE_THRESHOLDS[star] : null,
    tasks,
    nextTaskAt: a.nextTaskAt,
    competition: comp,
    compRecords: a.compRecords.filter((r) => !r.username || r.username === u.username).slice(0, 10)
  })
}

/** 领取协会任务奖励 */
function assocTaskClaim(username, taskId) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const db = readDb()
  const a = ensureAssoc(db)
  const t = a.tasks.find((x) => x.id === Number(taskId))
  if (!t) return err('任务不存在或已下架')
  if (Date.now() >= t.expiresAt) return err('任务已过期，奖励无法领取')
  if (!(u.username in (t.progress || {}))) return err(`还没钓起「${t.fishName}」，先去灵湖完成它吧`)
  if (u.username in (t.claimedBy || {})) return err('奖励已经领过啦，下一次任务加油')
  t.claimedBy = t.claimedBy || {}
  t.claimedBy[u.username] = true
  u.shells = (u.shells == null ? 0 : u.shells) + t.rewardShells
  persist()
  return ok(
    { shells: u.shells, goldStones: 0, taskId: t.id },
    `任务奖励到账：${t.rewardShells} 金币`
  )
}

/** 报名钓鱼比赛：匹配中加入本场；比赛进行中登记下一场；空闲则开启一场新匹配 */
function assocCompStart(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const db = readDb()
  const now = Date.now()
  const a = ensureAssoc(db)
  advanceComp(db, now)
  const c = a.competition
  if (c && c.phase === 'MATCHING') {
    if (c.signups.includes(u.username)) {
      persist()
      return ok(
        { phase: 'MATCHING', matchEndsAt: c.matchEndsAt, signupCount: c.signups.length, duration: COMP_MATCH_DURATION },
        '你已报名本场，等待匹配结束…'
      )
    }
    c.signups.push(u.username)
    persist()
    return ok(
      { phase: 'MATCHING', matchEndsAt: c.matchEndsAt, signupCount: c.signups.length, duration: COMP_MATCH_DURATION },
      ` 报名成功！匹配中…已有 ${c.signups.length} 名真人在线报名，1 分钟后开赛（不足 100 人由人机补齐）`
    )
  }
  if (c && c.phase === 'RUNNING') {
    if (!a.nextSignups.includes(u.username)) a.nextSignups.push(u.username)
    persist()
    return ok(
      { phase: 'RUNNING', endsAt: c.endsAt, remaining: Math.max(0, c.endsAt - now) },
      '比赛正在进行，已为你登记下一场：本场结束后自动进入 1 分钟匹配'
    )
  }
  // 空闲 / 上一场已结束：开新匹配
  const signups = openMatch(a, now, a.nextSignups.concat([u.username]))
  persist()
  return ok(
    { phase: 'MATCHING', matchEndsAt: a.competition.matchEndsAt, signupCount: signups, duration: COMP_MATCH_DURATION },
    ` 报名成功！1 分钟匹配中，已有 ${signups} 名真人在线报名；不足 100 人由人机补齐`
  )
}

/** 查询比赛实时战况（推进状态：匹配到期自动开赛、比赛到期自动结算） */
function assocCompState(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return err('仙门名录上没有此人')
  const db = readDb()
  const now = Date.now()
  const a = ensureAssoc(db)
  advanceComp(db, now)
  persist()
  return assocInfo(u.username)
}

// ============================================================
//  AI 助手：内置预设问答（完全离线）
// ============================================================
const AI_DIALOGS = [
  { id: 1, scene: '你好', reply: '嗨～我是仙钓大陆的小仙童！有什么想知道的尽管问，钓巨物的秘诀我最懂啦' },
  { id: 2, scene: '怎么玩', reply: '先抛竿 → 浮漂点头出现「咬钩了！」时 2.2 秒内提竿 → 按住空格收线、松开泄力，让张力停在绿色安全区，收满 100% 就上岸啦' },
  { id: 3, scene: '断线', reply: '张力冲到 100% 鱼线就断啦。松开空格泄力比一直按住更稳，暴走阶段（进度 78%）尤其要小心，鱼竿可能会被拽断' },
  { id: 4, scene: '根骨', reply: '根骨越高，收线越稳、能抗衡的灵鱼越重。用金币淬炼，每次 +5；金币还能买装备、突破钓道境界' },
  { id: 5, scene: '金币', reply: '金币是仙钓大陆唯一的货币：钓稀有鱼和巨物给得最多，买装备、淬炼根骨、突破境界全靠它' },
  { id: 6, scene: '巨物', reply: '想钓十万斤、百万斤的山海巨兽，需要「螺纹钢航母阻拦索」（十万斤内不挣断）+「深渊海神竿」，两件同时装备取最大承重' },
  { id: 7, scene: '鱼饵', reply: '每次抛竿消耗 1 个鱼饵。豪华鱼饵 / 深海秘饵能显著提升稀有鱼概率，配合幸运四叶草更香' },
  { id: 8, scene: '存档', reply: '现在是离线模式，存档就在你自己的浏览器里（localStorage），换浏览器或清缓存会丢，注意备份账号密码哦' },
  { id: 9, scene: '协会', reply: '钓鱼协会每波一次发布 10 条任务（至少 1 条山海鱼、3 条神话鱼）；比赛要先在线报名，1 分钟匹配后跟 100 名玩家比 1 小时总重，真人不足由人机补齐。凡参赛保底 100 万金币，前三名 1 亿 / 5000 万 / 1000 万！单尾 1000 斤以上还有 1~9 星认证徽章' },
  { id: 10, scene: '功法', reply: '功法阁有 8 部功法，先花金币参悟，再靠钓鱼积累熟练度，熟练度满了花大量金币突破升境，境界越高加成越强。静心诀、卸力诀、四季钓经、潮汐真诀改善搏鱼手感，引灵诀、钓道真解提收益，优先升这几部' },
  { id: 11, scene: '图鉴', reply: '集齐同一品级的全部灵鱼即可达成「图鉴大成」，永久提升稀有率、鱼重、收益或张力，共 6 个大成项。多钓齐各品级鱼种，慢慢解锁全部加成' },
  { id: 12, scene: '灵契', reply: '钓到的灵鱼可以结契、升星并上阵出战，缔结羁绊后提供永久属性加成。多升星、搭好阵容，挂机钓鱼也享加成' },
  { id: 13, scene: '洞天', reply: '洞天福地里可用本命钓竿淬炼（稀有/鱼重/收益/张力）、扩建聚灵池提升灵气凝聚，还有悬赏手札每日任务。每天记得收灵气、做悬赏' },
  { id: 14, scene: '天榜', reply: '天榜有综合、财富、巨物、图鉴、勤修 5 榜，多钓巨物、集图鉴、勤修炼都能涨名次。想冲榜就针对性补短板' },
  { id: 15, scene: '无尽塔', reply: '从「更多」进无尽塔，一层层挑战可得金币和道韵，层数越高奖励越厚。打不动就先修炼功法、升灵契，再来冲层' },
  { id: 16, scene: '灵脉', reply: '灵脉是挂机玩法，从「更多」进入，离线也持续产金币和灵气。记得常上线收取，别让产出溢出浪费' },
  { id: 17, scene: '轮回', reply: '轮回用道韵换道印，获得永久加成，越往后越强。道韵主要来自无尽塔与轮回，攒够就循环提升' },
  { id: 18, scene: '战令', reply: '战令在「更多」里，靠完成每日任务升等级领奖励，和悬赏手札、每日签到一起清收益最高' },
  { id: 19, scene: '签到', reply: '每天点每日签到领奖励，连续签到奖励更丰厚。顺手把战令和悬赏任务也清了，一天收益拉满' },
  { id: 20, scene: '性情', reply: '不同灵鱼搏鱼习性不同，留意鱼性提示：有的爱猛冲、有的爱耗力，见招拆招，该松就松空格泄力稳住张力' },
  { id: 21, scene: '打窝', reply: '等待咬钩时可以投窝料，花 20 点灵气就能让本竿鱼讯提前到来，每竿限一次。灵气来自洞天福地的每日聚灵，别忘了每天去收' }
]

function aiDialogs() {
  return ok(AI_DIALOGS.map((d) => ({ id: d.id, scene: d.scene, reply: d.reply, enabled: 1, sortOrder: d.id })))
}

function aiChat(message) {
  const msg = String(message || '')
  const hit = AI_DIALOGS.find((d) => msg.includes(d.scene))
  if (hit) return { reply: hit.reply, scene: hit.scene }
  const tips = [
    '唔…这个我还在学。不过我知道：张力别拉满，暴走要松开空格，稳住绿色区！',
    '试试问我「怎么玩」「打窝」「功法」「图鉴」「灵契」「天榜」「灵脉」这些关键词吧～',
    '功法、灵契、洞天、无尽塔、轮回都能问，老钓仙说钓大鱼最重要的是耐心～'
  ]
  return { reply: tips[rand(tips.length)], scene: '其他' }
}

// ============================================================
//  路由分发（供 http.js 调用）
// ============================================================
function parseUrl(url) {
  const [path, query] = String(url).split('?')
  const params = {}
  if (query) {
    for (const kv of query.split('&')) {
      const [k, v = ''] = kv.split('=')
      params[decodeURIComponent(k)] = decodeURIComponent(v)
    }
  }
  return { path, params }
}

/** 同步执行一次本地接口调用，返回统一返回体 */
export function localCall(method, url, body) {
  const { path, params } = parseUrl(url)
  const M = (method || 'GET').toUpperCase()
  const b = body || {}

  switch (path) {
    case '/api/auth/register':
      return register(b)
    case '/api/auth/login':
      return login(b)
    case '/api/game/me': {
      const u = userByName(params.username)
      if (!u) return err('仙门名录上没有此人')
      ensureStarterRod(u.id)
      return ok(buildProfile(u))
    }
    case '/api/game/cast':
      return cast(b.username, b.baitId, b.mapId, b.blessing, b.bondFx)
    case '/api/game/baits':
      return listBaits(b.username)
    case '/api/game/settle':
      return settle(b)
    case '/api/game/maps':
      return ok(MAPS)
    case '/api/game/set-map': {
      const u = userByName(b.username)
      if (!u) return err('仙门名录上没有此人')
      if (!MAP_MAP.get(String(b.mapId))) return err('未知地图：' + b.mapId)
      u.currentMap = String(b.mapId)
      persist()
      return ok(buildProfile(u), '已前往 ' + MAP_MAP.get(u.currentMap).name)
    }
    case '/api/game/equip':
      return equip(b.username, b.userItemId)
    case '/api/shop/items':
      return shopItems()
    case '/api/shop/buy':
      return buy(b.username, b.itemId, b.quantity)
    case '/api/leaderboard/overview':
      return leaderboardOverview(params.username)
    case '/api/leaderboard/board':
      return leaderboardBoard(params.type, params.limit)
    case '/api/signin/info':
      return signInInfo(params.username)
    case '/api/signin/do':
      return signIn(b.username)
    case '/api/game/skills':
      return skillCatalog()
    case '/api/game/cultivate':
      return cultivate(b.username, b.skillId)
    case '/api/game/breakthrough':
      return breakthrough(b.username, b.skillId)
    // ---- 洞天福地（灵池 / 悬赏 / 本命法宝）----
    case '/api/feature/state':
      return featureState(params.username)
    case '/api/feature/save':
      return featureSave(b.username, b.state, b.earnedTotal)
    case '/api/game/ai-dialogs':
      return aiDialogs()
    case '/api/game/ai-chat':
      return ok(aiChat(b.message))
    // ---- 钓鱼协会（任务 / 比赛 / 认证徽章）----
    case '/api/assoc/info':
      return assocInfo(params.username)
    case '/api/assoc/task-claim':
      return assocTaskClaim(b.username, b.taskId)
    case '/api/assoc/comp-start':
      return assocCompStart(b.username)
    case '/api/assoc/comp-state':
      return assocCompState(b.username)
    // ---- 后台鉴权与用户管理 ----
    case '/api/admin/login':
      if (M === 'POST') return adminLogin(b)
      return err('不支持的请求方法：' + M + ' ' + path)
    case '/api/admin/verify':
      return ok({ username: 'local-admin' })
    case '/api/admin/users':
      if (M === 'GET') return listUsers(params)
      if (M === 'POST') return createUser(b)
      return err('不支持的请求方法：' + M + ' ' + path)
    case '/api/admin/users/detail':
      if (M === 'GET') return getUser(params.id)
      return err('不支持的请求方法：' + M + ' ' + path)
    case '/api/admin/users/update':
      if (M === 'POST') return updateUser(b)
      return err('不支持的请求方法：' + M + ' ' + path)
    case '/api/admin/users/delete':
      if (M === 'POST') return deleteUser(b.id)
      return err('不支持的请求方法：' + M + ' ' + path)
    case '/api/admin/users/reset-password':
      if (M === 'POST') return resetUserPassword(b.id, b.newPassword)
      return err('不支持的请求方法：' + M + ' ' + path)
    default:
      return err('离线模式暂不支持该接口：' + M + ' ' + path)
  }
}

/** 列出当前玩家拥有的鱼饵（仅返回库存 > 0 的），供「切换鱼饵」功能使用 */
export function listBaits(username) {
  const u = userByName(String(username || '').trim())
  if (!u) return { code: 400, message: '仙门名录上没有此人', data: [] }
  const db = readDb()
  const owned = db.userItems.filter((ui) => ui.userId === u.id)
  const rows = []
  for (const it of SHOP_ITEMS) {
    if (it.type !== 'BAIT') continue
    const own = owned.find((ui) => ui.itemId === it.id)
    const qty = own ? own.quantity || 0 : 0
    if (qty > 0) {
      rows.push({ itemId: it.id, name: it.name, icon: it.icon, power: it.power || 0, quantity: qty })
    }
  }
  // 普通鱼饵(power 0)在前，高级鱼饵在后
  rows.sort((a, b) => a.power - b.power)
  return { code: 200, message: 'success', data: rows }
}

/** 是否存在本地存档（用于首页提示） */
export function hasLocalSave() {
  try {
    return !!localStorage.getItem(DB_KEY)
  } catch {
    return false
  }
}

export const LOCAL_DB_KEY = DB_KEY
