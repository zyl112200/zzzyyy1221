<script setup>
import GameIcon from './GameIcon.vue'
import CaptchaImage from './CaptchaImage.vue'
import { ref, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { loginApi } from '../api/auth'
import { setSession, clearSession } from '../store/session'
import { checkLoginGate } from '../api/identityApi.js'

const emit = defineEmits(['toast'])
const router = useRouter()

const username = ref('')
const password = ref('')
const captchaInput = ref('')
const captchaRef = ref(null)
const remember = ref(true)
const loading = ref(false)

/** 登录成功后的仙门过场 */
const gateOpening = ref(false)
const gatePhase = ref(0)
let gateTimers = []

onBeforeUnmount(() => gateTimers.forEach(clearTimeout))

/** 未实名用户登录后直接送到认证页，其余情况进入主页 */
function openGate(username, needRealname = false) {
  gateOpening.value = true
  gatePhase.value = 0
  gateTimers.push(setTimeout(() => { gatePhase.value = 1 }, 420))
  gateTimers.push(setTimeout(() => { gatePhase.value = 2 }, 980))
  gateTimers.push(setTimeout(() => {
    router.push(needRealname ? '/identity' : '/home').catch(() => { gateOpening.value = false })
  }, 1500))
}

async function onSubmit() {
  if (!username.value.trim()) {
    emit('toast', '请先报上道号')
    return
  }
  if (!password.value.trim()) {
    emit('toast', '护道法印不可为空，仙尊会失望的')
    return
  }
  if (!captchaInput.value.trim()) {
    emit('toast', '请先填写仙符（验证码）')
    return
  }
  // 校验图形验证码（一次性，校验后自动刷新）
  if (!captchaRef.value || !captchaRef.value.verify(captchaInput.value)) {
    emit('toast', '仙符不对，看仔细再填一次')
    captchaInput.value = ''
    return
  }
  loading.value = true
  try {
    const res = await loginApi({ username: username.value.trim(), password: password.value, captchaOk: true })
    if (res.code !== 200) {
      emit('toast', res.message || '登录失败')
      return
    }
    // 先写入新会话，再校验门禁——否则 verifyToken 会依赖较旧的 session 误判
    setSession(res.data, remember.value)
    // 防沉迷门禁：未实名只引导认证、不拦截；未成年宵禁/时长用尽才真正拒绝
    const gate = await checkLoginGate()
    const gateCode = gate && gate.data && gate.data.code
    const needRealname = gateCode === 'NEED_REALNAME'
    const blocked = (gate && (gate.code === 403 || (gate.data && gate.data.allowed === false))) && !needRealname
    if (blocked) {
      clearSession()
      emit('toast', gate.message || '当前时段不可登录')
      return
    }
    captchaInput.value = ''
    if (needRealname) {
      emit('toast', '请先完成实名认证，已为你打开认证页')
    } else if (gate.data && gate.data.realname && !gate.data.realname.verified) {
      emit('toast', (res.message || '欢迎回来') + ' · 请前往实名认证完善仙籍')
    } else {
      emit('toast', res.message || ('欢迎回到仙钓大陆，' + username.value.trim() + '！'))
    }
    openGate(username.value.trim(), needRealname)
  } catch (e) {
    emit('toast', e.message || '连不上仙门中枢，请确认后端已开启')
  } finally {
    loading.value = false
  }
}

function forgot() {
  emit('toast', '忘却法印？速去寻仙盟执事重铸')
}
</script>

<template>
  <div class="card">
    <h1>仙门登录</h1>
    <p class="subtitle">道友请留步，入我仙钓大陆</p>

    <form @submit.prevent="onSubmit">
      <div class="field">
        <GameIcon class="icon" name="taiji" :size="20" />
        <input
          v-model="username"
          type="text"
          placeholder="道号（比如：青云子）"
          autocomplete="username"
        >
      </div>
      <div class="field">
        <GameIcon class="icon" name="key" :size="20" />
        <input
          v-model="password"
          type="password"
          placeholder="护道法印（密码）"
          autocomplete="current-password"
        >
      </div>

      <div class="field captcha-field">
        <GameIcon class="icon" name="taiji" :size="20" />
        <input
          v-model="captchaInput"
          type="text"
          maxlength="6"
          placeholder="仙符（验证码）"
          autocomplete="off"
        >
        <CaptchaImage ref="captchaRef" class="captcha-img" />
      </div>

      <div class="options">
        <label><input v-model="remember" type="checkbox"> 铭记此身</label>
        <a href="#" @click.prevent="forgot">忘却法印？</a>
      </div>

      <button type="submit" class="btn" :disabled="loading">{{ loading ? '凝神中…' : '登 仙' }}</button>
    </form>

    <p class="signup">尚无仙缘？<router-link to="/register">叩仙门入道</router-link></p>
  </div>

  <!-- 登录成功后的仙门过场：传送到 body，避免被卡片层叠上下文遮挡 -->
  <Teleport to="body">
    <Transition name="gate">
      <div v-if="gateOpening" class="gate-overlay" :class="`gate-phase-${gatePhase}`" role="status" aria-live="polite">
        <div class="gate-sky"></div>
        <div class="gate-doors">
          <div class="gate-door gate-door-left"></div>
          <div class="gate-door gate-door-right"></div>
        </div>
        <div class="gate-array">
          <div class="gate-array-ring"></div>
          <div class="gate-array-ring gate-array-ring-inner"></div>
          <div class="gate-array-core">仙</div>
        </div>
        <div class="gate-copy">
          <div class="gate-title">
            {{ gatePhase === 0 ? '凝神聚气' : gatePhase === 1 ? '仙门已开' : '踏入仙钓大陆' }}
          </div>
          <div class="gate-sub">
            {{ gatePhase === 0 ? '正在叩击仙门…' : gatePhase === 1 ? '灵光引路，请输入' : '灵湖已在眼前，道友请' }}
          </div>
          <div class="gate-progress"><i></i></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.card {
  position: relative;
  z-index: 5;
  width: 400px;
  max-width: 92vw;
  background: linear-gradient(165deg, rgba(24, 28, 36, .78), rgba(12, 16, 24, .86));
  border: 1px solid rgba(206, 190, 150, .32);
  border-radius: 22px;
  padding: 40px 38px 34px;
  box-shadow:
    0 30px 80px rgba(0, 0, 0, .55),
    inset 0 0 0 1px rgba(255, 248, 225, .08),
    inset 0 1px 0 rgba(255, 255, 255, .06);
  text-align: center;
  backdrop-filter: blur(14px) saturate(1.05);
  -webkit-backdrop-filter: blur(14px) saturate(1.05);
}

/* 顶部/底部鎏金装饰线 */
.card::before,
.card::after {
  content: '';
  position: absolute;
  left: 12%;
  right: 12%;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(212, 175, 55, .75), transparent);
}
.card::before { top: 12px; }
.card::after { bottom: 12px; }

h1 {
  color: #f6e2a8;
  font-size: 28px;
  letter-spacing: 6px;
  font-weight: 700;
  text-shadow: 0 2px 10px rgba(0, 0, 0, .6), 0 0 22px rgba(212, 175, 55, .35);
  margin: 4px 0 6px;
}

.subtitle {
  color: rgba(214, 224, 255, .78);
  font-size: 13px;
  letter-spacing: 1px;
  margin-bottom: 26px;
}

.field {
  position: relative;
  margin-bottom: 16px;
  text-align: left;
}
.field input {
  width: 100%;
  padding: 14px 14px 14px 46px;
  border: 1px solid rgba(206, 190, 150, .28);
  border-radius: 12px;
  font-size: 15px;
  outline: none;
  background: rgba(8, 10, 16, .62);
  color: #f0ece2;
  transition: border-color .25s, box-shadow .25s, background .25s;
}
.field input::placeholder { color: rgba(210, 205, 195, .45); }
.field input:focus {
  border-color: rgba(226, 205, 150, .7);
  background: rgba(10, 13, 20, .85);
  box-shadow: 0 0 0 3px rgba(212, 190, 130, .12);
}
.field .icon {
  position: absolute;
  left: 15px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 17px;
  opacity: .9;
}

/* 验证码：输入框留出右侧图片空间 */
.captcha-field input { padding-right: 128px; }
.captcha-img {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
}

.options {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  color: rgba(230, 220, 190, .9);
  margin: 6px 2px 22px;
}
.options label {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.options input[type="checkbox"] {
  accent-color: #d4af37;
  width: 15px;
  height: 15px;
}
.options a {
  color: #e8cf88;
  text-decoration: none;
}
.options a:hover { text-decoration: underline; }

.btn {
  width: 100%;
  padding: 14px;
  border: 1px solid rgba(226, 205, 150, .5);
  border-radius: 12px;
  font-size: 17px;
  font-weight: bold;
  letter-spacing: 8px;
  color: #2a1e08;
  cursor: pointer;
  background: linear-gradient(180deg, #dfc98f, #b89a52 60%, #8f7538);
  box-shadow: 0 6px 18px rgba(0, 0, 0, .35), inset 0 1px 0 rgba(255, 255, 255, .35);
  transition: transform .12s, box-shadow .12s, filter .12s;
}
.btn:hover {
  transform: translateY(-2px);
  filter: brightness(1.05);
  box-shadow: 0 10px 24px rgba(0, 0, 0, .4), inset 0 1px 0 rgba(255, 255, 255, .35);
}
.btn:active {
  transform: translateY(1px);
  box-shadow: 0 3px 12px rgba(0, 0, 0, .3);
}
.btn:disabled { opacity: .65; cursor: wait; }

.signup {
  margin-top: 20px;
  font-size: 13px;
  color: rgba(214, 224, 255, .72);
}
.signup a {
  color: #f0d68f;
  font-weight: bold;
  text-decoration: none;
}
.signup a:hover { text-decoration: underline; }

/* ============ 登录成功后的仙门过场 ============ */
.gate-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 50% 45%, rgba(120, 96, 200, .35), transparent 55%),
    linear-gradient(180deg, #050818 0%, #0a1028 60%, #101c38 100%);
  color: #f6e2a8;
  font-family: "PingFang SC", "Microsoft YaHei", serif;
}
.gate-enter-active { transition: opacity .35s ease; }
.gate-leave-active { transition: opacity .5s ease; }
.gate-enter-from, .gate-leave-to { opacity: 0; }

/* 门后的灵光：阶段 1 起逐渐变亮 */
.gate-sky {
  position: absolute;
  inset: -20%;
  background: radial-gradient(circle at 50% 50%, rgba(255, 244, 205, .95), rgba(212, 175, 55, .35) 28%, transparent 62%);
  opacity: 0;
  transform: scale(.6);
  transition: opacity .9s ease, transform 1.2s ease;
  pointer-events: none;
}
.gate-phase-1 .gate-sky { opacity: .45; transform: scale(.9); }
.gate-phase-2 .gate-sky { opacity: 1; transform: scale(1.25); }

/* 两扇仙门：初始闭合，阶段 1 向两侧滑开 */
.gate-doors { position: absolute; inset: 0; pointer-events: none; }
.gate-door {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  background:
    repeating-linear-gradient(90deg, rgba(212, 175, 55, .07) 0 2px, transparent 2px 26px),
    linear-gradient(180deg, #0c1128, #131a36 60%, #0a0e22);
  border: 1px solid rgba(212, 175, 55, .35);
  box-shadow: inset 0 0 80px rgba(0, 0, 0, .75);
  transition: transform .9s cubic-bezier(.65, .05, .36, 1);
}
.gate-door-left { left: 0; border-right: none; }
.gate-door-right { right: 0; border-left: none; }
.gate-phase-1 .gate-door-left { transform: translateX(-96%); }
.gate-phase-1 .gate-door-right { transform: translateX(96%); }
.gate-phase-2 .gate-door-left { transform: translateX(-102%); }
.gate-phase-2 .gate-door-right { transform: translateX(102%); }

/* 旋转法阵 */
.gate-array {
  position: relative;
  width: 132px;
  height: 132px;
  z-index: 2;
  transition: opacity .5s ease, transform .7s ease;
}
.gate-phase-2 .gate-array { opacity: 0; transform: scale(1.6); }
.gate-array-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid rgba(212, 175, 55, .55);
  border-top-color: #f6dfa0;
  border-right-color: transparent;
  box-shadow: 0 0 30px rgba(212, 175, 55, .3), inset 0 0 24px rgba(212, 175, 55, .12);
  animation: gate-spin 1.6s linear infinite;
}
.gate-array-ring-inner {
  inset: 16px;
  border-width: 2px;
  border-top-color: transparent;
  border-bottom-color: #fff0c0;
  animation-duration: 2.4s;
  animation-direction: reverse;
}
.gate-array-core {
  position: absolute;
  inset: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 28px;
  font-weight: 700;
  color: #2a1e08;
  background: radial-gradient(circle, #fff3cf, #d4af37 70%);
  box-shadow: 0 0 30px 8px rgba(255, 238, 180, .55);
  animation: gate-core 1s ease-in-out infinite alternate;
}

/* 文案与进度 */
.gate-copy {
  position: relative;
  z-index: 3;
  margin-top: 34px;
  text-align: center;
  text-shadow: 0 2px 12px rgba(0, 0, 0, .8), 0 0 20px rgba(212, 175, 55, .4);
}
.gate-title {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 8px;
}
.gate-sub {
  margin-top: 10px;
  font-size: 13px;
  letter-spacing: 2px;
  color: rgba(224, 230, 255, .85);
}
.gate-progress {
  width: min(260px, 66vw);
  height: 3px;
  margin: 22px auto 0;
  border-radius: 3px;
  overflow: hidden;
  background: rgba(255, 255, 255, .14);
}
.gate-progress i {
  display: block;
  width: 0;
  height: 100%;
  background: linear-gradient(90deg, #d4af37, #fff3cf);
  box-shadow: 0 0 12px rgba(255, 238, 180, .8);
  animation: gate-fill 1.5s ease-out forwards;
}

@keyframes gate-spin { to { transform: rotate(360deg); } }
@keyframes gate-core { from { transform: scale(.9); opacity: .85; } to { transform: scale(1.08); opacity: 1; } }
@keyframes gate-fill { from { width: 0; } to { width: 100%; } }

@media (prefers-reduced-motion: reduce) {
  .gate-array-ring, .gate-array-core, .gate-progress i { animation: none; }
  .gate-progress i { width: 100%; }
  .gate-door { transition-duration: .01s; }
}

@media (max-width: 420px) {
  .card { padding: 30px 24px 26px; }
  h1 { font-size: 23px; }
  .gate-title { font-size: 21px; letter-spacing: 5px; }
}
</style>
