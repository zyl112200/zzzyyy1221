<script setup>
import GameIcon from '../components/GameIcon.vue'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAdminSession, clearAdminSession } from '../admin/store.js'

const route = useRoute()
const router = useRouter()
const admin = getAdminSession()
const adminName = admin ? admin.username : '管理员'

// 侧边栏折叠（宽屏）与抽屉（窄屏）
const collapsed = ref(false)
const isNarrow = ref(false)
const drawerOpen = ref(false)

function updateViewport() {
  isNarrow.value = window.innerWidth < 900
  if (!isNarrow.value) drawerOpen.value = false
}
onMounted(() => {
  updateViewport()
  window.addEventListener('resize', updateViewport)
})
onUnmounted(() => window.removeEventListener('resize', updateViewport))

function toggleSidebar() {
  if (isNarrow.value) drawerOpen.value = !drawerOpen.value
  else collapsed.value = !collapsed.value
}
function closeDrawer() {
  if (isNarrow.value) drawerOpen.value = false
}

// 菜单定义
const menu = [
  { path: '/admin/home', label: '控制台', icon: 'target', group: '工作台' },
  { path: '/admin/users', label: '用户管理', icon: 'user', group: '工作台' }
]
const groups = computed(() => {
  const set = []
  menu.forEach((m) => {
    if (!set.includes(m.group)) set.push(m.group)
  })
  return set.map((g) => ({ name: g, items: menu.filter((m) => m.group === g) }))
})

const currentTitle = computed(() => {
  const m = menu.find((item) => item.path === route.path)
  return m ? m.label : '后台管理'
})

function logout() {
  clearAdminSession()
  router.push('/admin')
}
</script>

<template>
  <div class="admin-shell" :class="{ 'is-collapsed': collapsed && !isNarrow, 'is-narrow': isNarrow }">
    <!-- 窄屏抽屉遮罩 -->
    <div class="mask" v-if="isNarrow && drawerOpen" @click="closeDrawer"></div>

    <!-- 左侧导航栏 -->
    <aside class="sidebar" :class="{ 'drawer-open': drawerOpen }">
      <div class="brand">
        <div class="brand-icon"><GameIcon name="tools" :size="22" /></div>
        <div class="brand-text">
          <div class="brand-title">仙盟管理后台</div>
          <div class="brand-sub">仙钓大陆 · 数据控制台</div>
        </div>
      </div>

      <nav class="menu">
        <div class="menu-group" v-for="g in groups" :key="g.name">
          <div class="group-title">{{ g.name }}</div>
          <router-link
            v-for="item in g.items"
            :key="item.path"
            :to="item.path"
            class="menu-item"
            :class="{ active: route.path === item.path }"
            :title="item.label"
            @click="closeDrawer"
          >
            <GameIcon :name="item.icon" :size="19" />
            <span class="menu-label">{{ item.label }}</span>
          </router-link>
        </div>

        <div class="menu-group">
          <div class="group-title">快捷入口</div>
          <router-link to="/home" class="menu-item" title="前往游戏首页" @click="closeDrawer">
            <GameIcon name="signpost" :size="19" />
            <span class="menu-label">前往游戏首页</span>
          </router-link>
        </div>
      </nav>

      <div class="sidebar-bottom">
        <div class="admin-card">
          <div class="avatar"><GameIcon name="user" :size="20" /></div>
          <div class="admin-meta">
            <div class="admin-name">{{ adminName }}</div>
            <div class="admin-role">超级管理员</div>
          </div>
        </div>
        <button class="logout" @click="logout" title="退出登录">
          <span class="logout-icon">⏻</span>
          <span class="logout-text">退出登录</span>
        </button>
      </div>
    </aside>

    <!-- 右侧主区域 -->
    <div class="main">
      <header class="main-header">
        <div class="header-left">
          <button class="toggle-btn" @click="toggleSidebar" title="折叠 / 展开导航">☰</button>
          <div class="breadcrumb">
            <span>后台管理</span>
            <span class="sep">/</span>
            <b>{{ currentTitle }}</b>
          </div>
        </div>
        <div class="header-right">
          <router-link to="/home" class="go-home">前往游戏首页 →</router-link>
          <span class="who"><GameIcon name="user" :size="16" /> {{ adminName }}</span>
        </div>
      </header>

      <main class="main-content">
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.admin-shell {
  min-height: 100vh;
  background: #eef3f8;
  color: #263238;
}
.admin-shell.is-narrow {
  padding-left: 0;
}

/* ---------- 左侧侧边栏 ---------- */
.sidebar {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: 232px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #072c4f 0%, #04203c 55%, #031525 100%);
  color: #eaf6ff;
  box-shadow: 4px 0 24px rgba(0, 0, 0, 0.28);
  transition: width 0.22s ease, transform 0.22s ease;
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  min-height: 78px;
}
.brand-icon {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 13px;
  background: linear-gradient(160deg, #ffd54f, #ffb300);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(255, 179, 0, 0.35);
}
.brand-text {
  overflow: hidden;
  white-space: nowrap;
}
.brand-title {
  font-size: 17px;
  font-weight: bold;
  color: #ffd54f;
  letter-spacing: 0.5px;
}
.brand-sub {
  font-size: 11px;
  color: #8fb8d6;
  margin-top: 2px;
}

.menu {
  flex: 1;
  overflow-y: auto;
  padding: 14px 12px;
}
.menu-group + .menu-group {
  margin-top: 18px;
}
.group-title {
  font-size: 11px;
  letter-spacing: 1px;
  color: #6f9bc0;
  padding: 0 12px 8px;
  white-space: nowrap;
}
.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  margin-bottom: 4px;
  border-radius: 11px;
  color: #cdeffd;
  text-decoration: none;
  font-size: 14px;
  position: relative;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}
.menu-item:hover {
  background: rgba(41, 182, 246, 0.16);
  color: #fff;
}
.menu-item.active {
  background: linear-gradient(90deg, #ffd54f, #ffc107);
  color: #043a2a;
  font-weight: bold;
  box-shadow: 0 6px 16px rgba(255, 193, 7, 0.28);
}
.menu-item.active::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: #ffd54f;
}
.menu-label {
  overflow: hidden;
}

.sidebar-bottom {
  padding: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.admin-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  margin-bottom: 10px;
}
.avatar {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 50%;
  background: rgba(41, 182, 246, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}
.admin-meta {
  overflow: hidden;
  white-space: nowrap;
}
.admin-name {
  font-size: 14px;
  font-weight: bold;
  color: #fff;
}
.admin-role {
  font-size: 11px;
  color: #8fb8d6;
  margin-top: 2px;
}
.logout {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px;
  border: 1px solid rgba(255, 107, 107, 0.45);
  border-radius: 11px;
  background: rgba(255, 107, 107, 0.14);
  color: #ffcdd2;
  font-size: 14px;
  font-weight: bold;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s;
}
.logout:hover {
  background: rgba(255, 107, 107, 0.28);
  color: #fff;
}
.logout-icon {
  font-size: 16px;
}

/* ---------- 折叠态 ---------- */
.is-collapsed .sidebar {
  width: 72px;
}
.is-collapsed .brand {
  justify-content: center;
  padding: 20px 8px;
}
.is-collapsed .brand-text,
.is-collapsed .group-title,
.is-collapsed .menu-label,
.is-collapsed .admin-meta,
.is-collapsed .logout-text {
  display: none;
}
.is-collapsed .menu {
  padding: 14px 10px;
}
.is-collapsed .menu-item {
  justify-content: center;
  padding: 12px 0;
}
.is-collapsed .menu-item.active::before {
  left: -10px;
}
.is-collapsed .admin-card {
  justify-content: center;
  padding: 8px;
}
.is-collapsed .logout {
  padding: 10px 0;
}

/* ---------- 右侧主区域 ---------- */
.main {
  margin-left: 232px;
  min-height: 100vh;
  transition: margin-left 0.22s ease;
  display: flex;
  flex-direction: column;
}
.is-collapsed .main {
  margin-left: 72px;
}
.main-header {
  position: sticky;
  top: 0;
  z-index: 20;
  height: 62px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 26px;
  background: #fff;
  border-bottom: 1px solid #e3eaf1;
  box-shadow: 0 2px 10px rgba(13, 59, 102, 0.05);
}
.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
}
.toggle-btn {
  border: none;
  background: transparent;
  color: #546e7a;
  font-size: 20px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 8px;
}
.toggle-btn:hover {
  background: #f0f5fa;
}
.breadcrumb {
  font-size: 14px;
  color: #78909c;
}
.breadcrumb .sep {
  margin: 0 8px;
  color: #b0bec5;
}
.breadcrumb b {
  color: #0d3b66;
}
.header-right {
  font-size: 13px;
}
.go-home {
  color: #1565c0;
  text-decoration: none;
  font-weight: bold;
}
.go-home:hover {
  text-decoration: underline;
}
.who {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #546e7a;
  padding-left: 14px;
  border-left: 1px solid #e3eaf1;
  font-weight: bold;
}
.main-content {
  flex: 1;
  padding: 24px 26px 56px;
}

/* ---------- 窄屏抽屉 ---------- */
.mask {
  position: fixed;
  inset: 0;
  background: rgba(2, 20, 40, 0.55);
  z-index: 35;
}
.is-narrow .sidebar {
  transform: translateX(-100%);
  width: 232px;
}
.is-narrow .sidebar.drawer-open {
  transform: translateX(0);
}
.is-narrow .main {
  margin-left: 0;
}
.is-narrow .main-header {
  padding: 0 16px;
}
.is-narrow .go-home {
  display: none;
}
.is-narrow .main-content {
  padding: 18px 14px 48px;
}
</style>
