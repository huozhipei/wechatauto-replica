<script setup lang="ts">
import type { IconName } from './AppIcon.vue'

const route = useRoute()
const monitor = reactive(useMonitorStore())
const mobileNavOpen = ref(false)

const navItems: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/realtime-messages', label: '实时消息', icon: 'message' },
  { to: '/mass-assistant', label: '群发助手', icon: 'send' }
]

const totalUnread = computed(() =>
  monitor.contacts.reduce((sum, item) => sum + (Number(item.unread) || 0), 0)
)

const statusTone = computed(() => monitorStatusTone(monitor.status))
const isLive = computed(() => monitor.status === 'connected' || monitor.status === 'connecting')

const accountName = computed(() => monitor.self?.nick_name || monitor.self?.username || '本地微信')
const accountSub = computed(() => {
  if (monitor.wechat?.status === 'logged_in') {
    return monitor.wechat.account || '桌面客户端已连接'
  }
  return '微信桌面客户端'
})

watch(() => route.path, () => {
  mobileNavOpen.value = false
})
</script>

<template>
  <!-- Mobile / Tablet Sticky Topbar -->
  <header class="mobile-topbar">
    <div class="mobile-topbar-left">
      <button
        type="button"
        class="icon-menu-btn"
        aria-label="打开导航菜单"
        @click="mobileNavOpen = true"
      >
        <AppIcon name="menu" :size="18" />
      </button>
      <NuxtLink class="mobile-brand" to="/realtime-messages">
        <span class="brand-mark brand-mark-sm" aria-hidden="true">
          <AppIcon name="message" :size="15" />
        </span>
        <span class="mobile-brand-name">WeChat 工作台</span>
      </NuxtLink>
    </div>

    <div class="mobile-topbar-right">
      <StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" size="sm" />
    </div>
  </header>

  <!-- Desktop Left Sidebar -->
  <aside class="app-sidebar" aria-label="侧边导航栏">
    <NuxtLink class="sidebar-brand" to="/realtime-messages">
      <span class="brand-mark" aria-hidden="true">
        <AppIcon name="message" :size="18" />
      </span>
      <span class="brand-copy">
        <strong class="brand-title">WeChat Monitor</strong>
        <span class="brand-subtitle">本地消息工作台</span>
      </span>
    </NuxtLink>

    <div class="sidebar-section">
      <div class="sidebar-section-label">工作区</div>
      <nav class="sidebar-nav" aria-label="主导航">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ 'is-active': route.path === item.to }"
          :aria-current="route.path === item.to ? 'page' : undefined"
        >
          <AppIcon :name="item.icon" :size="17" class="nav-link-icon" />
          <span class="nav-link-label">{{ item.label }}</span>
          <span
            v-if="item.to === '/realtime-messages' && totalUnread > 0"
            class="nav-badge tabular-nums"
          >
            {{ totalUnread > 99 ? '99+' : totalUnread }}
          </span>
        </NuxtLink>
      </nav>
    </div>

    <div class="sidebar-footer">
      <div class="sidebar-status-box">
        <div class="sidebar-status-row">
          <span class="sidebar-status-title">客户端状态</span>
          <StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" size="sm" />
        </div>
        <p v-if="monitor.wechat?.pid" class="sidebar-status-meta tabular-nums">
          进程 PID {{ monitor.wechat.pid }}
        </p>
      </div>

      <div class="sidebar-account">
        <UserAvatar :name="accountName" :seed="monitor.self?.username || accountName" size="sm" />
        <div class="account-copy">
          <strong class="account-name">{{ accountName }}</strong>
          <span class="account-sub">{{ accountSub }}</span>
        </div>
      </div>
    </div>
  </aside>

  <!-- Mobile Navigation Drawer -->
  <el-drawer
    v-model="mobileNavOpen"
    direction="ltr"
    size="272px"
    :with-header="false"
    class="mobile-nav-drawer"
  >
    <div class="drawer-shell">
      <div class="drawer-header">
        <NuxtLink class="sidebar-brand sidebar-brand-compact" to="/realtime-messages">
          <span class="brand-mark" aria-hidden="true">
            <AppIcon name="message" :size="17" />
          </span>
          <span class="brand-copy">
            <strong class="brand-title">WeChat Monitor</strong>
            <span class="brand-subtitle">本地消息工作台</span>
          </span>
        </NuxtLink>
        <button
          type="button"
          class="icon-menu-btn"
          aria-label="关闭导航菜单"
          @click="mobileNavOpen = false"
        >
          <AppIcon name="close" :size="18" />
        </button>
      </div>

      <div class="sidebar-section">
        <div class="sidebar-section-label">工作区</div>
        <nav class="sidebar-nav" aria-label="移动端主导航">
          <NuxtLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="nav-link"
            :class="{ 'is-active': route.path === item.to }"
            :aria-current="route.path === item.to ? 'page' : undefined"
          >
            <AppIcon :name="item.icon" :size="17" class="nav-link-icon" />
            <span class="nav-link-label">{{ item.label }}</span>
            <span
              v-if="item.to === '/realtime-messages' && totalUnread > 0"
              class="nav-badge tabular-nums"
            >
              {{ totalUnread > 99 ? '99+' : totalUnread }}
            </span>
          </NuxtLink>
        </nav>
      </div>

      <div class="sidebar-footer">
        <div class="sidebar-status-box">
          <div class="sidebar-status-row">
            <span class="sidebar-status-title">客户端状态</span>
            <StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" size="sm" />
          </div>
          <p v-if="monitor.wechat?.pid" class="sidebar-status-meta tabular-nums">
            进程 PID {{ monitor.wechat.pid }}
          </p>
        </div>

        <div class="sidebar-account">
          <UserAvatar :name="accountName" :seed="monitor.self?.username || accountName" size="sm" />
          <div class="account-copy">
            <strong class="account-name">{{ accountName }}</strong>
            <span class="account-sub">{{ accountSub }}</span>
          </div>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
/* Desktop Sidebar */
.app-sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: var(--space-4) var(--space-3);
  background: var(--color-bg-sidebar);
  border-right: 1px solid var(--color-border);
  z-index: 20;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: var(--space-2) var(--space-2) var(--space-5);
  text-decoration: none;
  border-radius: var(--radius-md);
}

.sidebar-brand-compact {
  padding: 0;
}

.brand-mark {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: var(--radius-md);
  color: var(--color-text-inverse);
  background: var(--color-primary);
}

.brand-mark-sm {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
}

.brand-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.brand-title {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
  line-height: 1.25;
}

.brand-subtitle {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.25;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.sidebar-section-label {
  padding: 0 var(--space-2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--color-text-tertiary);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 38px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-secondary);
  text-decoration: none;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.nav-link:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.nav-link.is-active {
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}

.nav-link-icon {
  color: var(--color-text-tertiary);
  transition: color var(--duration-fast) var(--ease-standard);
}

.nav-link:hover .nav-link-icon {
  color: var(--color-text-secondary);
}

.nav-link.is-active .nav-link-icon {
  color: var(--color-primary);
}

.nav-link-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-badge {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  background: var(--color-danger);
  color: var(--color-text-inverse);
  font-size: 11px;
  font-weight: 600;
}

.sidebar-footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-4);
}

.sidebar-status-box {
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
  border: 1px solid var(--color-border-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sidebar-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sidebar-status-title {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-tertiary);
}

.sidebar-status-meta {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.sidebar-account {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: var(--space-3) var(--space-2) var(--space-1);
  border-top: 1px solid var(--color-border-subtle);
}

.account-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.account-name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-sub {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Mobile / Tablet Topbar */
.mobile-topbar {
  display: none;
  position: sticky;
  top: 0;
  z-index: 30;
  height: var(--topbar-height);
  padding: 0 var(--space-3);
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  background: var(--color-bg-surface);
  border-bottom: 1px solid var(--color-border);
}

.mobile-topbar-left,
.mobile-topbar-right {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.icon-menu-btn {
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard);
}

.icon-menu-btn:hover {
  background: var(--color-bg-hover);
  color: var(--color-text-primary);
}

.mobile-brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  text-decoration: none;
  min-width: 0;
}

.mobile-brand-name {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.drawer-shell {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: var(--space-4) var(--space-3);
  background: var(--color-bg-sidebar);
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-bottom: var(--space-5);
}

@media (max-width: 960px) {
  .app-sidebar {
    display: none;
  }

  .mobile-topbar {
    display: flex;
  }
}
</style>
