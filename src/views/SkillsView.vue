<script setup>
import { ref, computed, onMounted } from 'vue'
import TopBar from '../components/TopBar.vue'
import ToastMessage from '../components/ToastMessage.vue'
import GameIcon from '../components/GameIcon.vue'
import { getSession } from '../store/session'
import { skillCatalogApi, cultivateApi, breakthroughApi, meApi } from '../api/game.js'
import {
  SKILLS, SKILL_MAP, SKILL_LEVEL_MAX, PROF_MAX, PROF_GAIN_BY_TIER,
  realmLabel, effectText, breakthroughCost, parseSkillState, skillBonusOf
} from '../data/skills.js'

const session = getSession()
const username = session ? session.username : ''
const shells = ref(0)
const state = ref({})
const catalog = ref([])
const loading = ref(true)
const busy = ref('')
const toastVisible = ref(false)
const toastMessage = ref('')
let timer = null

function showToast(msg) {
  toastMessage.value = msg
  toastVisible.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { toastVisible.value = false }, 2800)
}

const isOwned = (id) => !!state.value[id]
const entryOf = (id) => state.value[id] || { lv: 0, prof: 0 }
const overallBonus = computed(() => skillBonusOf(state.value))

async function load() {
  loading.value = true
  try {
    const [cat, me] = await Promise.all([
      skillCatalogApi(),
      meApi(username)
    ])
    if (cat && cat.code === 200 && Array.isArray(cat.data)) catalog.value = cat.data
    if (me && me.code === 200) {
      shells.value = me.data.shells || 0
      // 优先用后端返回的 skillState，旧后端回退为解析 skills 串
      state.value = me.data.skillState && typeof me.data.skillState === 'object'
        ? me.data.skillState
        : parseSkillState(me.data.skills)
    }
  } catch (e) {
    showToast(e.message || '功法阁暂时无法连接')
  } finally {
    loading.value = false
  }
}

function applyResult(res, okMsg) {
  if (res && res.code === 200) {
    if (res.data && res.data.shells != null) shells.value = res.data.shells
    if (res.data && res.data.skillState && typeof res.data.skillState === 'object') {
      state.value = res.data.skillState
    } else if (res.data && res.data.skills) {
      state.value = parseSkillState(res.data.skills)
    }
    showToast(res.message || okMsg)
    return true
  }
  showToast((res && res.message) || '操作失败')
  return false
}

async function cultivate(def) {
  if (!def || isOwned(def.id) || busy.value) return
  const cost = def.cost != null ? def.cost : 0
  if (shells.value < cost) {
    showToast(`金币不足，参悟《${def.name}》需要 ${cost} 金币`)
    return
  }
  busy.value = def.id
  try {
    applyResult(await cultivateApi(username, def.id), `📜 成功参悟《${def.name}》！`)
  } catch (e) {
    showToast(e.message || '参悟失败')
  } finally {
    busy.value = ''
  }
}

async function breakthrough(def) {
  if (!def || busy.value) return
  const e = entryOf(def.id)
  if (!e.lv) return
  if (e.prof < PROF_MAX) {
    showToast(`《${def.name}》熟练度未满，只能钓鱼积累`)
    return
  }
  const cost = breakCost(def)
  if (cost == null) return
  if (shells.value < cost) {
    showToast(`金币不足，突破《${def.name}》需要 ${cost} 金币`)
    return
  }
  busy.value = def.id
  try {
    applyResult(await breakthroughApi(username, def.id), `✨ 《${def.name}》突破成功！`)
  } catch (e) {
    showToast(e.message || '突破失败')
  } finally {
    busy.value = ''
  }
}

function breakCost(def) {
  const e = entryOf(def.id)
  if (!e.lv) return null
  return breakthroughCost(defOf(def.id) || def, e.lv, overallBonus.value.wugouDiscount)
}

function effectOf(def, level) {
  // 接口 catalog 为纯数据 DTO（无 fmt 函数），效果文案统一用前端完整定义渲染
  const full = def ? (defOf(def.id) || def) : null
  return full ? effectText(full, level) : ''
}

function defOf(id) {
  return SKILL_MAP.get(id)
}

onMounted(load)
</script>

<template>
  <div class="skills-page">
    <TopBar :shells="shells" />
    <div class="wrap">
      <header class="head">
        <div>
          <h1><GameIcon name="taiji" :size="22" /> 钓道功法阁</h1>
          <p>以金币参悟功法，<b>钓鱼积累熟练度</b>，熟练度满后耗大量金币突破升境。境界越高，被动加成越强，在线 / 离线皆生效。</p>
          <div class="rules">
            <span>① 熟练度<b>只能钓鱼</b>提升</span>
            <span>② 满 {{ PROF_MAX }} 可突破</span>
            <span>③ 突破耗大量金币</span>
          </div>
        </div>
        <div class="purse">🪙 {{ shells }}</div>
      </header>

      <div class="summary" v-if="!loading">
        当前总加成：
        <span v-if="overallBonus.yieldMul > 1">收益 +{{ Math.round((overallBonus.yieldMul - 1) * 100) }}%</span>
        <span v-if="overallBonus.reelMul > 1">收线 +{{ Math.round((overallBonus.reelMul - 1) * 100) }}%</span>
        <span v-if="overallBonus.tensionMul < 1">张力 -{{ Math.round((1 - overallBonus.tensionMul) * 100) }}%</span>
        <span v-if="overallBonus.waitMul < 1">等待 -{{ Math.round((1 - overallBonus.waitMul) * 100) }}%</span>
        <span v-if="overallBonus.biteAdd > 0">命中窗口 +{{ (overallBonus.biteAdd / 1000).toFixed(1) }}s</span>
        <span v-if="overallBonus.wugouDiscount < 1">突破消耗 -{{ Math.round((1 - overallBonus.wugouDiscount) * 100) }}%</span>
        <span v-if="overallBonus.yieldMul === 1 && overallBonus.reelMul === 1 && overallBonus.tensionMul === 1 && overallBonus.waitMul === 1 && overallBonus.biteAdd === 0 && overallBonus.wugouDiscount === 1">尚未参悟任何功法</span>
      </div>

      <div v-if="loading" class="loading">正在翻阅功法秘籍…</div>

      <div v-else class="grid">
        <div
          class="card"
          v-for="def in catalog.length ? catalog : SKILLS"
          :key="def.id"
          :class="{ owned: isOwned(def.id), ready: isOwned(def.id) && entryOf(def.id).prof >= PROF_MAX }"
        >
          <div class="card-top">
            <span class="ico"><GameIcon :name="def.icon || 'taiji'" :size="30" /></span>
            <div class="title">
              <b>{{ def.name }}</b>
              <span class="realm">{{ isOwned(def.id) ? realmLabel(entryOf(def.id).lv) : '未参悟' }}</span>
            </div>
            <span class="badge" :class="{ yes: isOwned(def.id), full: isOwned(def.id) && entryOf(def.id).prof >= PROF_MAX }">
              {{ !isOwned(def.id) ? '未参悟' : entryOf(def.id).prof >= PROF_MAX ? '可突破' : '修炼中' }}
            </span>
          </div>

          <p class="desc">{{ def.desc }}</p>

          <div class="effect">✨ {{ effectOf(def, isOwned(def.id) ? entryOf(def.id).lv : 1) }}</div>

          <template v-if="isOwned(def.id)">
            <div class="prof-head">
              <span>熟练度</span>
              <span class="prof-num">{{ entryOf(def.id).prof }} / {{ PROF_MAX }}</span>
            </div>
            <div class="prof-bar">
              <div class="prof-fill" :style="{ width: Math.min(100, entryOf(def.id).prof / PROF_MAX * 100) + '%' }"></div>
            </div>
            <div class="prof-tip" v-if="entryOf(def.id).prof < PROF_MAX">
              钓起鱼即可积累（稀有以上更快）· 满值可突破
            </div>
            <div class="prof-tip next" v-else>
              下一境界：{{ effectOf(def, entryOf(def.id).lv + 1) }}
            </div>

            <button
              class="btn break"
              :disabled="entryOf(def.id).prof < PROF_MAX || busy === def.id || entryOf(def.id).lv >= SKILL_LEVEL_MAX"
              @click="breakthrough(def)"
            >
              <template v-if="entryOf(def.id).lv >= SKILL_LEVEL_MAX">已臻圆满</template>
              <template v-else-if="entryOf(def.id).prof < PROF_MAX">钓鱼积累熟练度</template>
              <template v-else-if="busy === def.id">突破中…</template>
              <template v-else>突破升境 · 🪙{{ breakCost(def) }}</template>
            </button>
          </template>

          <button
            v-else
            class="btn"
            :disabled="busy === def.id"
            @click="cultivate(def)"
          >
            {{ busy === def.id ? '参悟中…' : `参悟 · 🪙${def.cost}` }}
          </button>
        </div>
      </div>

      <p class="footnote">熟练度仅通过成功钓起鱼获得：普通 +{{ PROF_GAIN_BY_TIER.COMMON }}、稀有 +{{ PROF_GAIN_BY_TIER.RARE }}、传说 +{{ PROF_GAIN_BY_TIER.LEGENDARY }}、神话 +{{ PROF_GAIN_BY_TIER.MYTHIC }}、山海 +{{ PROF_GAIN_BY_TIER.SHANHAI }}（另按鱼重略有加成）。</p>
    </div>
    <ToastMessage :message="toastMessage" :visible="toastVisible" />
  </div>
</template>

<style scoped>
.skills-page { min-height: 100vh; background: linear-gradient(180deg, rgba(7,15,30,.52), rgba(5,11,24,.74)), url('../assets/login_bg.jpg') center center / cover fixed no-repeat; padding-bottom: 40px; }
.wrap { max-width: 1140px; margin: 0 auto; padding: 20px 16px; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin: 12px 0 12px; }
.head h1 { margin: 0 0 6px; font-size: 26px; color: #f3eaff; text-shadow: 0 2px 10px rgba(0,0,0,.55); }
.head p { margin: 0; color: #d7cbe8; font-size: 13px; max-width: 720px; line-height: 1.6; text-shadow: 0 1px 6px rgba(0,0,0,.5); }
.head p b { color: #ffd54f; }
.rules { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.rules span { font-size: 12px; color: #f3eaff; background: rgba(94,53,177,.72); border: 1px solid rgba(179,157,219,.55); border-radius: 10px; padding: 4px 10px; }
.rules b { color: #ffd54f; }
.purse { background: #fff; border: 2px solid #ffb300; border-radius: 20px; padding: 8px 16px; font-weight: bold; color: #a16a00; white-space: nowrap; }
.summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; background: rgba(255,255,255,.9); border: 1px solid #e5d9f7; border-radius: 12px; padding: 10px 14px; margin-bottom: 18px; font-size: 13px; color: #6b5b7b; }
.summary span { background: #e8f5e9; color: #2e7d32; border-radius: 8px; padding: 3px 9px; font-weight: bold; }
.loading { text-align: center; color: #888; padding: 60px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
.card { background: #fff; border: 2px solid #e5d9f7; border-radius: 16px; padding: 16px; box-shadow: 0 6px 18px rgba(80,50,120,.08); transition: transform .15s; display: flex; flex-direction: column; }
.card:hover { transform: translateY(-3px); }
.card.owned { border-color: #7e57c2; background: linear-gradient(180deg, #fff, #f7f2ff); }
.card.ready { border-color: #ff9800; box-shadow: 0 6px 20px rgba(255,152,0,.22); }
.card-top { display: flex; align-items: center; gap: 10px; }
.ico { width: 46px; height: 46px; display: grid; place-items: center; background: #f3eaff; border-radius: 12px; }
.title { flex: 1; }
.title b { display: block; font-size: 17px; color: #4a2e7a; }
.realm { font-size: 11px; color: #8e7aa8; }
.badge { font-size: 11px; padding: 3px 8px; border-radius: 10px; background: #eee; color: #888; }
.badge.yes { background: #ede7f6; color: #5e35b1; }
.badge.full { background: #fff3e0; color: #e65100; font-weight: bold; }
.desc { font-size: 12.5px; color: #6b5b7b; line-height: 1.55; min-height: 58px; margin: 10px 0; }
.effect { font-size: 12.5px; color: #2e7d32; background: #e8f5e9; border-radius: 8px; padding: 7px 10px; margin-bottom: 12px; }
.prof-head { display: flex; justify-content: space-between; font-size: 12px; color: #6b5b7b; margin-bottom: 5px; }
.prof-num { font-weight: bold; color: #5e35b1; }
.prof-bar { height: 9px; background: #e9e2f3; border-radius: 6px; overflow: hidden; margin-bottom: 7px; }
.prof-fill { height: 100%; background: linear-gradient(90deg, #9575cd, #ffb300); border-radius: 6px; transition: width .25s; }
.prof-tip { font-size: 11px; color: #9b8aaa; min-height: 30px; line-height: 1.45; }
.prof-tip.next { color: #e65100; font-weight: bold; }
.btn { width: 100%; padding: 10px; margin-top: auto; border: none; border-radius: 10px; background: linear-gradient(145deg, #7e57c2, #5e35b1); color: #fff; font-weight: bold; cursor: pointer; }
.btn:disabled { background: #d7ccc8; cursor: default; }
.btn.break:not(:disabled) { background: linear-gradient(145deg, #ffb74d, #f57c00); box-shadow: 0 4px 12px rgba(245,124,0,.3); }
.footnote { text-align: center; font-size: 12px; color: #b7a9c9; margin-top: 20px; line-height: 1.6; }
</style>
