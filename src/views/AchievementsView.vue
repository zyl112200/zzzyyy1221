<script setup>
import { ref, computed, onMounted } from 'vue'
import TopBar from '../components/TopBar.vue'
import GameIcon from '../components/GameIcon.vue'
import ToastMessage from '../components/ToastMessage.vue'
import { getSession } from '../store/session'
import { meApi, assocInfoApi } from '../api/game.js'
import { loadFeature, saveFeature } from '../api/featureApi.js'
import { normalizeFeature, HONOR_REWARDS, claimHonorReward as claimHonorRewardData } from '../data/feature.js'

const session = getSession()
const username = session ? session.username : ''
const shells = ref(0)
const profile = ref({})
const assoc = ref({})
const loading = ref(true)
const featureState = ref(null)
const honorClaimed = ref([])
const busy = ref('')
const toastVisible = ref(false)
const toastMessage = ref('')
let toastTimer = null

function showToast(msg) {
  toastMessage.value = msg
  toastVisible.value = true
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastVisible.value = false }, 2600)
}

async function load() {
  loading.value = true
  try {
    const me = await meApi(username)
    if (me && me.code === 200) {
      profile.value = me.data
      shells.value = me.data.shells || 0
    }
  } catch (e) { /* 忽略 */ }
  try {
    const res = await assocInfoApi(username)
    if (res && res.code === 200 && res.data) assoc.value = res.data
  } catch (e) { /* 忽略 */ }
  try {
    const st = await loadFeature(username)
    featureState.value = st
    honorClaimed.value = (st && st.honorExchange && st.honorExchange.claimed) || []
  } catch (e) { /* 忽略 */ }
  loading.value = false
}

const num = (v) => Math.max(0, Number(v) || 0)

/** 14 条钓道成就：进度实时从玩家档案派生 */
const achievements = computed(() => {
  const p = profile.value
  const a = assoc.value
  const codexCount = Array.isArray(p.codex) ? p.codex.length : 0
  const maxWeight = num(p.maxCaughtWeight || p.maxWeight)
  const skills = Array.isArray(p.skills) ? p.skills.length : 0
  const cultivation = num(p.cultivation)
  const power = num(p.power)
  const sign = num(p.signTotal)
  const shellsNow = num(p.shells)
  const badge = num(p.assocBadge || (a && a.badge))
  const items = Array.isArray(p.inventory) ? p.inventory.length : 0

  const defs = [
    { id: 'c1', name: '初窥门径', icon: 'hook', desc: '钓起第一条灵鱼', cur: num(p.stats && p.stats.landed) || (codexCount > 0 ? 1 : 0), need: 1 },
    { id: 'c2', name: '博闻强识', icon: 'book', desc: '图鉴收录 10 种灵鱼', cur: codexCount, need: 10 },
    { id: 'c3', name: '水族大家', icon: 'scroll', desc: '图鉴收录 40 种灵鱼', cur: codexCount, need: 40 },
    { id: 'w1', name: '百斤巨物', icon: 'power', desc: '钓起单尾 100 斤', cur: maxWeight, need: 100 },
    { id: 'w2', name: '千斤龙王', icon: 'hook', desc: '钓起单尾 1 万斤', cur: maxWeight, need: 10000 },
    { id: 'w3', name: '山海传说', icon: 'star', desc: '钓起单尾 100 万斤', cur: maxWeight, need: 1000000 },
    { id: 's1', name: '潜心修道', icon: 'taiji', desc: '修炼 4 部钓鱼功法', cur: skills, need: 4 },
    { id: 's2', name: '功法大成', icon: 'lotus', desc: '修炼全部 8 部功法', cur: skills, need: 8 },
    { id: 'r1', name: '道行精进', icon: 'cultivation', desc: '修为达到 100%', cur: cultivation, need: 100 },
    { id: 'r2', name: '力量惊人', icon: 'power', desc: '基础力量达到 1000', cur: power, need: 1000 },
    { id: 'g1', name: '日积月累', icon: 'coin', desc: '累计签到 7 日', cur: sign, need: 7 },
    { id: 'g2', name: '富甲一方', icon: 'gem', desc: '持有金币 100 万', cur: shellsNow, need: 1000000 },
    { id: 'm1', name: '钓坛新秀', icon: 'medals', desc: '获得 1 星认证徽章', cur: badge, need: 1 },
    { id: 'm2', name: '钓鱼圣人', icon: 'trophy', desc: '获得 9 星认证徽章', cur: badge, need: 9 }
  ]
  return defs.map((d) => {
    const cur = Math.min(d.cur, d.need)
    return { ...d, cur, done: cur >= d.need, pct: Math.round((cur / d.need) * 100) }
  })
})

const doneCount = computed(() => achievements.value.filter((a) => a.done).length)
const honor = computed(() => achievements.value.reduce((s, a) => s + (a.done ? 10 + Math.min(20, Math.floor(a.need / 100)) : 0), 0))

// 荣誉嘉赏：荣誉值达到里程碑可一次性领取金币（每人每项限领一次）
const honorRewards = computed(() => HONOR_REWARDS.map((r) => ({
  ...r,
  reached: honor.value >= r.need,
  claimed: honorClaimed.value.includes(r.id)
})))
const honorClaimedCount = computed(() => honorRewards.value.filter((r) => r.claimed).length)
const honorPct = (r) => Math.min(100, Math.round((honor.value / r.need) * 100))
const honorCur = (r) => Math.min(honor.value, r.need)

async function doClaimHonorReward(id) {
  if (busy.value) return
  const reward = HONOR_REWARDS.find((r) => r.id === id)
  if (!reward || honor.value < reward.need) return
  busy.value = id
  try {
    const next = claimHonorRewardData(featureState.value, honor.value, id)
    if (!next) throw new Error('领取条件未满足')
    const res = await saveFeature(username, next)
    featureState.value = normalizeFeature((res && res.state) || next)
    const st = featureState.value
    honorClaimed.value = (st.honorExchange && st.honorExchange.claimed) || []
    if (res && res.shells != null) shells.value = res.shells
    else shells.value = shells.value + reward.coins
    showToast(`🏅 已领取「${reward.name}」· ${reward.coins.toLocaleString('zh-CN')} 金币`)
  } catch (e) {
    showToast(e.message || '领取失败')
  } finally {
    busy.value = ''
  }
}

onMounted(load)
</script>

<template>
  <div class="ach-page">
    <TopBar :shells="shells" />
    <div class="wrap">
      <header class="head">
        <div>
          <h1><GameIcon name="medals" :size="22" /> 钓道成就</h1>
          <p>十四道里程碑，见证你的钓道修行。进度实时派生，荣誉值自动累计，达标可兑换嘉赏。</p>
        </div>
        <div class="honor">
          <span>已完成 {{ doneCount }}/{{ achievements.length }}</span>
          <b>荣誉值 {{ honor }}</b>
        </div>
      </header>

      <div v-if="loading" class="loading">正在查阅功勋簿…</div>
      <template v-else>
        <div class="grid">
          <div class="card" v-for="a in achievements" :key="a.id" :class="{ done: a.done }">
            <div class="ico"><GameIcon :name="a.icon" :size="26" /></div>
            <div class="body">
              <div class="top">
                <b>{{ a.name }}</b>
                <span class="state">{{ a.done ? '已达成' : a.pct + '%' }}</span>
              </div>
              <p>{{ a.desc }}</p>
              <div class="bar"><div class="fill" :style="{ width: a.pct + '%' }"></div></div>
              <div class="num">{{ a.cur >= a.need ? a.need : a.cur }} / {{ a.need }}</div>
            </div>
          </div>
        </div>

        <section class="honor-section">
          <div class="section-head">
            <div>
              <h2>荣誉嘉赏</h2>
              <p>荣誉值达标即可兑换金币，每项限领一次 · 已领 {{ honorClaimedCount }}/{{ honorRewards.length }}</p>
            </div>
            <span class="honor-now">当前荣誉 {{ honor }}</span>
          </div>
          <div class="honor-grid">
            <div class="honor-card" v-for="r in honorRewards" :key="r.id" :class="{ reached: r.reached, claimed: r.claimed }">
              <div class="medal">🏅</div>
              <div class="hbody">
                <div class="htop">
                  <b>{{ r.name }}</b>
                  <span>{{ r.need }} 荣誉</span>
                </div>
                <p>{{ r.desc }} · 赏 {{ r.coins.toLocaleString('zh-CN') }} 金币</p>
                <div class="bar"><div class="fill" :style="{ width: honorPct(r) + '%' }"></div></div>
                <div class="hfoot">
                  <span>{{ honorCur(r) }} / {{ r.need }}</span>
                  <button
                    class="claim-btn"
                    :disabled="r.claimed || !r.reached || !!busy"
                    :class="{ done: r.claimed }"
                    @click="doClaimHonorReward(r.id)"
                  >{{ r.claimed ? '已领取' : (r.reached ? '领取' : '荣誉不足') }}</button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>
    </div>
    <ToastMessage :message="toastMessage" :visible="toastVisible" />
  </div>
</template>

<style scoped>
.ach-page { min-height: 100vh; background: linear-gradient(180deg, rgba(7,15,30,.52), rgba(5,11,24,.74)), url('../assets/scene_bg.png') center center / cover fixed no-repeat; padding-bottom: 40px; }
.wrap { max-width: 1000px; margin: 0 auto; padding: 20px 16px; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin: 12px 0 24px; }
.head h1 { margin: 0 0 6px; font-size: 26px; color: #1b5e20; }
.head p { margin: 0; color: #6a8a72; font-size: 13px; max-width: 640px; }
.honor { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; color: #2e7d32; font-size: 13px; white-space: nowrap; }
.honor b { font-size: 18px; color: #e65100; }
.loading { text-align: center; color: #888; padding: 60px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
.card { display: flex; gap: 12px; background: #fff; border: 2px solid #dcefe0; border-radius: 14px; padding: 14px; }
.card.done { border-color: #66bb6a; background: linear-gradient(180deg, #fff, #eaf7ec); }
.ico { width: 44px; height: 44px; flex: 0 0 44px; display: grid; place-items: center; background: #eaf7ec; border-radius: 12px; }
.body { flex: 1; min-width: 0; }
.top { display: flex; justify-content: space-between; align-items: center; }
.top b { color: #1b5e20; font-size: 15px; }
.state { font-size: 11px; color: #999; }
.card.done .state { color: #2e7d32; font-weight: bold; }
.body p { margin: 4px 0 8px; font-size: 12px; color: #6a7a6d; }
.bar { height: 7px; background: #eef2ee; border-radius: 4px; overflow: hidden; }
.fill { height: 100%; background: linear-gradient(90deg, #81c784, #43a047); }
.num { margin-top: 4px; font-size: 11px; color: #9aa; text-align: right; }

/* 荣誉嘉赏：成就荣誉值兑换金币 */
.honor-section { margin-top: 26px; background: #fff; border: 2px solid #dcefe0; border-radius: 14px; padding: 18px; }
.section-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px dashed #dcefe0; }
.section-head h2 { margin: 0 0 5px; font-size: 18px; color: #e65100; }
.section-head p { margin: 0; font-size: 12px; color: #6a8a72; }
.honor-now { font-size: 13px; color: #e65100; font-weight: bold; white-space: nowrap; }
.honor-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.honor-card { display: flex; gap: 10px; padding: 12px; background: #f7fbf7; border: 2px solid #e6f0e7; border-radius: 12px; }
.honor-card.reached { border-color: #ffb74d; background: linear-gradient(180deg, #fff, #fff8e7); }
.honor-card.claimed { border-color: #a5d6a7; background: #f2f8f2; opacity: .85; }
.medal { width: 38px; height: 38px; flex: 0 0 38px; display: grid; place-items: center; font-size: 22px; background: #fff3e0; border-radius: 10px; }
.honor-card.claimed .medal { background: #e8f5e9; filter: grayscale(.4); }
.hbody { flex: 1; min-width: 0; }
.htop { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.htop b { color: #e65100; font-size: 14px; }
.htop span { font-size: 11px; color: #999; white-space: nowrap; }
.hbody p { margin: 4px 0 8px; font-size: 11px; color: #6a7a6d; }
.hfoot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 7px; }
.hfoot > span { font-size: 11px; color: #9aa; }
.claim-btn { border: 0; border-radius: 8px; padding: 5px 14px; font-size: 12px; font-weight: bold; color: #fff; cursor: pointer; background: linear-gradient(90deg, #ffb300, #ef6c00); }
.claim-btn:hover:not(:disabled) { filter: brightness(1.08); }
.claim-btn:disabled { background: #d7ddd7; color: #9aa; cursor: not-allowed; }
.claim-btn.done { background: #a5d6a7; color: #2e7d32; }
</style>
