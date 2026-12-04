<script setup>
import { ref, onMounted } from 'vue'
import ImmortalBackground from '../components/ImmortalBackground.vue'
import Cultivator from '../components/Cultivator.vue'
import LoginCard from '../components/LoginCard.vue'
import ToastMessage from '../components/ToastMessage.vue'

const toastVisible = ref(false)
const toastMessage = ref('')
const entered = ref(false)
let timer = null

onMounted(() => {
  // 等首屏启动层退场后，再逐层淡入登录场景
  requestAnimationFrame(() => requestAnimationFrame(() => { entered.value = true }))
})

function showToast(msg) {
  toastMessage.value = msg
  toastVisible.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { toastVisible.value = false }, 2600)
}
</script>

<template>
  <div class="page" :class="{ 'is-entered': entered }">
    <ImmortalBackground />
    <div class="stage">
      <Cultivator variant="jade" class="hero-slot" />
      <LoginCard @toast="showToast" />
    </div>
    <ToastMessage :message="toastMessage" :visible="toastVisible" />
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 32px;
  position: relative;
}
.stage {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(10px, 4vw, 70px);
  width: 100%;
  max-width: 1080px;
}
.hero-slot {
  flex: 0 1 auto;
  min-width: 0;
}

/* 进场：背景先亮，人物自左、卡片自右依次浮入 */
.hero-slot,
.stage > :last-child {
  opacity: 0;
  transition: opacity .75s ease, transform .75s cubic-bezier(.2, .7, .25, 1);
}
.hero-slot { transform: translateX(-30px) scale(.96); }
.stage > :last-child { transform: translateX(30px) scale(.96); transition-delay: .14s; }
.is-entered .hero-slot,
.is-entered .stage > :last-child {
  opacity: 1;
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .hero-slot,
  .stage > :last-child { transition: none; opacity: 1; transform: none; }
}

/* 窄屏：改为上下布局，人物在上、卡片在下，均完整可见 */
@media (max-width: 760px) {
  .page { padding: 16px 14px 24px; align-items: flex-start; }
  .stage { flex-direction: column; gap: 4px; }
  .hero-slot { align-self: center; }
}
</style>
