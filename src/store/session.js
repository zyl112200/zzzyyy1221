/**
 * 登录会话：把当前玩家存到 localStorage，用于前端路由守卫与展示。
 * 说明：本项目后端未做鉴权，这里仅做前端状态的轻量持久化。
 */
const KEY = 'bikini_session'

export function getSession() {
  try {
    const saved = localStorage.getItem(KEY) || sessionStorage.getItem(KEY)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}

/** @param remember 是否长期记住登录；false 时仅在当前标签页会话内保留 */
export function setSession(user, remember = true) {
  try {
    if (remember) {
      localStorage.setItem(KEY, JSON.stringify(user))
      sessionStorage.removeItem(KEY)
    } else {
      sessionStorage.setItem(KEY, JSON.stringify(user))
      localStorage.removeItem(KEY)
    }
  } catch {
    /* 隐私模式 / 存储配额满时忽略，会话仅保留在内存中 */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY)
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
