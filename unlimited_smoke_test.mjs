// 无上限钓鱼 + 钓鱼协会九星认证可达性冒烟测试
// 直接驱动 src/api/localEngine.js 与 src/data/fishingOdds.js（Node 下运行）
import { localCall, resetLocalSave } from './src/api/localEngine.js'
import { calcFishingOdds } from './src/data/fishingOdds.js'
import { SHOP_ITEMS } from './src/data/items.js'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ✅', name, extra) }
  else { fail++; console.log('  ❌', name, extra) }
}
const call = (m, u, b) => localCall(m, u, b)

resetLocalSave()
console.log('\n=== 1) 顶级装备「深渊海神竿」为无上限哨兵 ===')
const topRod = SHOP_ITEMS.find((it) => it.id === 11)
ok('深渊海神竿 maxCatchWeight = -1', topRod && topRod.maxCatchWeight === -1, `maxCatchWeight=${topRod?.maxCatchWeight}`)
const shopItems = call('GET', '/api/shop/items').data
const localRod = Array.isArray(shopItems) ? shopItems.find((it) => it.id === 11) : shopItems?.list?.find((it) => it.id === 11)
ok('本地引擎商品目录同步 maxCatchWeight = -1', localRod && localRod.maxCatchWeight === -1, `maxCatchWeight=${localRod?.maxCatchWeight}`)

console.log('\n=== 2) 装备深海海神竿后档案 maxCatchWeight = -1（即使同时装备有限鱼线）===')
const u = 'unlimited_tester'
call('POST', '/api/auth/register', { username: u, password: '123456' })
const uid = call('GET', '/api/admin/users?keyword=unlimited_tester').data.list.find((x) => x.username === u).id
// 给足金币并买顶级竿 + 鱼线
call('POST', '/api/admin/users/update', { id: uid, shells: 10000000 })
let r = call('POST', '/api/shop/buy', { username: u, itemId: 11, quantity: 1 })
ok('购买深渊海神竿成功', r.code === 200)
r = call('POST', '/api/shop/buy', { username: u, itemId: 9, quantity: 1 })
ok('购买螺纹钢航母阻拦索成功', r.code === 200)
let me = call('GET', `/api/game/me?username=${u}`).data
const rodUi = me.inventory.find((i) => i.itemId === 11)
const lineUi = me.inventory.find((i) => i.itemId === 9)
call('POST', '/api/game/equip', { username: u, userItemId: rodUi.userItemId })
call('POST', '/api/game/equip', { username: u, userItemId: lineUi.userItemId })
me = call('GET', `/api/game/me?username=${u}`).data
ok('装备后 profile.maxCatchWeight = -1（无上限优先于鱼线 100 万斤）', me.maxCatchWeight === -1, `maxCatchWeight=${me.maxCatchWeight}`)
ok('装备后 lineStrength = 3000000', me.lineStrength === 3000000, `lineStrength=${me.lineStrength}`)

console.log('\n=== 3) 高力量 + 无上限：抛竿可超过 500 万斤 / 1000 万斤 ===')
// 通过后台把基础力量/修为调高（模拟玩家长期养成后的无上限力量）
call('POST', '/api/admin/users/update', { id: uid, power: 5000000, cultivation: 0 })
me = call('GET', `/api/game/me?username=${u}`).data
ok('后台可设置高力量', me.power >= 5000000, `power=${me.power}`)

const seenWeights = []
for (let i = 0; i < 60; i++) {
  call('POST', '/api/shop/buy', { username: u, itemId: 5, quantity: 5 })
  const c = call('POST', '/api/game/cast', { username: u })
  if (c.code === 200) seenWeights.push(c.data.weight)
}
const maxW = Math.max(...seenWeights)
ok('抛竿重量可突破 500 万斤硬上限', maxW > 5000000, `maxW=${maxW}`)
ok('抛竿重量可突破 1000 万斤（九星门槛）', maxW >= 10000000, `maxW=${maxW}`)
ok('cast 返回 maxCatchWeight = -1', call('POST', '/api/game/cast', { username: u }).data?.maxCatchWeight === -1)

console.log('\n=== 4) 结算单尾 ≥ 1000 万斤 → 达成 9 星认证 ===')
// 直接以一条 ≥1000万斤的遭遇结算，验证徽章链路（避免随机性）
let nineStarHit = false
for (let i = 0; i < 40; i++) {
  const c = call('POST', '/api/game/cast', { username: u })
  if (c.code !== 200) continue
  const enc = c.data
  const s = call('POST', '/api/game/settle', { username: u, encounterId: enc.encounterId, landed: true, breakType: 'NONE' })
  if (s.code === 200 && s.data.landed && enc.weight >= 10000000) { nineStarHit = true; break }
}
ok('成功上岸单尾 ≥ 1000 万斤', nineStarHit)
const assoc = call('GET', `/api/assoc/info?username=${u}`)
const info = assoc.data
ok('钓鱼协会徽章达到 9 星', info && info.badgeStar === 9, `badgeStar=${info?.badgeStar}, maxCaughtWeight=${info?.maxCaughtWeight}`)
ok('历史最重单尾 ≥ 1000 万斤', info && info.maxCaughtWeight >= 10000000, `maxCaughtWeight=${info?.maxCaughtWeight}`)

console.log('\n=== 5) 概率面板无上限模式 ===')
const odds = calcFishingOdds({ strength: 5000000, maxCatch: -1, rodPower: 9, exBaseRate: 0 })
ok('odds.unlimited = true', odds.unlimited === true)
ok('odds.maxCatch = -1', odds.maxCatch === -1)
ok('无上限不排除山海品级', odds.tiers.find((t) => t.code === 'SHANHAI').prob > 0)
ok('无上限各品级概率和 ≈ 1', Math.abs(odds.tiers.reduce((a, t) => a + t.prob, 0) - 1) < 1e-6)
const oddsFinite = calcFishingOdds({ strength: 100, maxCatch: 800, rodPower: 1, exBaseRate: 0 })
ok('有限上限模式不受影响（山海概率=0）', oddsFinite.unlimited === false && oddsFinite.tiers.find((t) => t.code === 'SHANHAI').prob === 0)

console.log(`\n=== 结果: ${pass} 通过, ${fail} 失败 ===`)
if (fail > 0) process.exit(1)
