<script setup lang="ts">
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

withDefaults(defineProps<{
  tone?: StatusTone
  label: string
  dot?: boolean
  pulse?: boolean
  size?: 'sm' | 'md'
}>(), {
  tone: 'neutral',
  dot: true,
  pulse: false,
  size: 'md'
})
</script>

<template>
  <span class="status-badge" :class="[`tone-${tone}`, `size-${size}`]">
    <span v-if="dot" class="status-badge-dot" :class="{ 'is-pulsing': pulse }" aria-hidden="true" />
    <span class="status-badge-label">{{ label }}</span>
  </span>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  border-radius: var(--radius-full);
  border: 1px solid transparent;
}

.size-sm {
  height: 22px;
  padding: 0 8px;
  font-size: var(--text-xs);
}

.size-md {
  height: 26px;
  padding: 0 10px;
  font-size: var(--text-xs);
}

.status-badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.tone-success {
  color: var(--color-success);
  background: var(--color-success-bg);
  border-color: var(--color-success-border);
}

.tone-success .status-badge-dot {
  background: var(--color-success);
}

.tone-warning {
  color: var(--color-warning);
  background: var(--color-warning-bg);
  border-color: var(--color-warning-border);
}

.tone-warning .status-badge-dot {
  background: var(--color-warning-dot);
}

.tone-danger {
  color: var(--color-danger);
  background: var(--color-danger-bg);
  border-color: var(--color-danger-border);
}

.tone-danger .status-badge-dot {
  background: var(--color-danger);
}

.tone-info {
  color: var(--color-info);
  background: var(--color-info-bg);
  border-color: var(--color-info-border);
}

.tone-info .status-badge-dot {
  background: var(--color-info);
}

.tone-neutral {
  color: var(--color-neutral);
  background: var(--color-neutral-bg);
  border-color: var(--color-neutral-border);
}

.tone-neutral .status-badge-dot {
  background: #87948c;
}

.status-badge-dot.is-pulsing {
  animation: status-pulse 2s var(--ease-standard) infinite;
}

@keyframes status-pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-badge-dot.is-pulsing {
    animation: none;
  }
}
</style>
