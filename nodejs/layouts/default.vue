<script setup lang="ts">
const monitor = reactive(useMonitorStore())

const notice = computed(() => {
  if (monitor.error) {
    return { type: 'error' as const, text: monitor.error }
  }
  if (monitor.wechat && monitor.wechat.status !== 'logged_in' && monitor.wechat.message) {
    return { type: 'warning' as const, text: monitor.wechat.message }
  }
  return null
})

onMounted(() => monitor.connect())
onBeforeUnmount(() => monitor.disconnect())
</script>

<template>
  <div class="app-shell">
    <AppSidebar />
    <main class="app-main">
      <div v-if="notice" class="global-notice" :class="`notice-${notice.type}`" role="status" aria-live="polite">
        <AppIcon name="alert" :size="16" class="global-notice-icon" />
        <span class="global-notice-text">{{ notice.text }}</span>
      </div>
      <div class="app-main-scroll">
        <slot />
      </div>
    </main>
  </div>
</template>

<style scoped>
.global-notice {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: 10px var(--space-6);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  border-bottom: 1px solid transparent;
  flex-shrink: 0;
}

.global-notice-icon {
  margin-top: 2px;
}

.global-notice-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.notice-warning {
  color: var(--color-warning);
  background: var(--color-warning-bg);
  border-bottom-color: var(--color-warning-border);
}

.notice-error {
  color: var(--color-danger);
  background: var(--color-danger-bg);
  border-bottom-color: var(--color-danger-border);
}

@media (max-width: 640px) {
  .global-notice {
    padding: 10px var(--space-4);
  }
}
</style>
