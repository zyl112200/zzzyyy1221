import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/main.css'

createApp(App).use(router).mount('#app')

/**
 * 首屏启动动画退场
 * ---------------------------------------------------------------
 * index.html 里的 #boot-loader 是纯 HTML/CSS，先于 Vue 显示。
 * 这里在 Vue 挂载后再让它淡出，并保证至少展示 900ms，避免一闪而过。
 * 同时设 2.5s 兜底：即使某些资源加载失败，也不会把用户卡在启动页。
 */
const boot = document.getElementById('boot-loader')
if (boot) {
  const startedAt = performance.now()
  let dismissed = false
  const dismiss = () => {
    if (dismissed) return
    dismissed = true
    const elapsed = performance.now() - startedAt
    setTimeout(() => {
      boot.classList.add('boot-out')
      setTimeout(() => boot.remove(), 650)
    }, Math.max(0, 900 - elapsed))
  }
  if (document.readyState === 'complete') dismiss()
  else {
    window.addEventListener('load', dismiss, { once: true })
    setTimeout(dismiss, 2500)
  }
}
