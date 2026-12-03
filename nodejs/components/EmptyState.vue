<script setup lang="ts">
import type { IconName } from './AppIcon.vue'

withDefaults(defineProps<{
  icon?: IconName
  title: string
  description?: string
  compact?: boolean
}>(), {
  icon: 'info',
  description: '',
  compact: false
})
</script>

<template>
  <div class="empty-state" :class="{ 'is-compact': compact }">
    <div class="empty-state-icon" aria-hidden="true">
      <AppIcon :name="icon" :size="compact ? 18 : 22" />
    </div>
    <h3 class="empty-state-title">{{ title }}</h3>
    <p v-if="description" class="empty-state-desc">{{ description }}</p>
    <div v-if="$slots.action" class="empty-state-action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-8) var(--space-5);
  gap: var(--space-2);
}

.empty-state.is-compact {
  padding: var(--space-6) var(--space-4);
}

.empty-state-icon {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  margin-bottom: var(--space-1);
}

.empty-state.is-compact .empty-state-icon {
  width: 36px;
  height: 36px;
}

.empty-state-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.empty-state.is-compact .empty-state-title {
  font-size: var(--text-base);
}

.empty-state-desc {
  max-width: 360px;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  line-height: var(--leading-relaxed);
}

.empty-state-action {
  margin-top: var(--space-2);
}
</style>
