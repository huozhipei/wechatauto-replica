<script setup lang="ts">
const props = withDefaults(defineProps<{
  name?: string
  seed?: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
}>(), {
  name: '',
  seed: '',
  size: 'md'
})

// 克制的柔和莫兰迪色板（浅底 + 深字，保证对比度与工具感）
const palette = [
  { bg: '#e3f1ea', fg: '#1d6847' },
  { bg: '#e5eff7', fg: '#265c87' },
  { bg: '#f5ece1', fg: '#8f5518' },
  { bg: '#edeaf6', fg: '#564787' },
  { bg: '#e4f2f2', fg: '#1d6969' },
  { bg: '#f6e8ec', fg: '#8d3b53' },
  { bg: '#eef1e4', fg: '#526527' },
  { bg: '#eaeef0', fg: '#435560' }
]

const initial = computed(() => {
  const cleaned = (props.name || '').trim()
  if (!cleaned) return '?'
  // 优先取首个非空白字符（支持 emoji / 中英文）
  const chars = Array.from(cleaned)
  const first = chars[0] || '?'
  return /[a-z]/i.test(first) ? first.toUpperCase() : first
})

const colorStyle = computed(() => {
  const key = props.seed || props.name || 'wechat'
  let hash = 0
  for (let i = 0; i < key.length; i += 1) {
    hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0
  }
  const item = palette[Math.abs(hash) % palette.length]
  return {
    backgroundColor: item.bg,
    color: item.fg
  }
})
</script>

<template>
  <span class="user-avatar" :class="`size-${size}`" :style="colorStyle" aria-hidden="true">
    {{ initial }}
  </span>
</template>

<style scoped>
.user-avatar {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  font-weight: 600;
  line-height: 1;
  user-select: none;
  border: 1px solid rgba(24, 34, 28, 0.06);
}

.size-xs {
  width: 26px;
  height: 26px;
  border-radius: var(--radius-xs);
  font-size: 11px;
}

.size-sm {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
}

.size-md {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
}

.size-lg {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  font-size: var(--text-md);
}
</style>
