import type { StatusTone } from '~/components/StatusBadge.vue'
import type { MassRecipient, MassTask, MonitorStatus } from '~/types/wechat'

export function monitorStatusTone(status: MonitorStatus): StatusTone {
  switch (status) {
    case 'connected':
      return 'success'
    case 'connecting':
      return 'info'
    case 'error':
      return 'danger'
    case 'not_running':
    case 'logged_out':
    case 'unknown':
      return 'warning'
    default:
      return 'neutral'
  }
}

export function taskStatusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: '草稿',
    scheduled: '待发送',
    running: '执行中',
    paused: '已暂停',
    completed: '已完成',
    failed: '有失败'
  }
  return map[status] || status
}

export function taskStatusTone(status: string): StatusTone {
  const map: Record<string, StatusTone> = {
    draft: 'neutral',
    scheduled: 'warning',
    running: 'info',
    paused: 'warning',
    completed: 'success',
    failed: 'danger'
  }
  return map[status] || 'neutral'
}

export function recipientStatusLabel(status: string, uncertain = false): string {
  if (uncertain) return '结果待核实'
  const map: Record<string, string> = {
    pending: '待发送',
    running: '发送中',
    sent: '已发送',
    failed: '失败'
  }
  return map[status] || status
}

export function recipientStatusTone(status: string, uncertain = false): StatusTone {
  if (uncertain) return 'warning'
  const map: Record<string, StatusTone> = {
    pending: 'neutral',
    running: 'info',
    sent: 'success',
    failed: 'danger'
  }
  return map[status] || 'neutral'
}

export function messageTypeLabel(type?: string): string {
  const map: Record<string, string> = {
    text: '文本',
    image: '图片',
    voice: '语音',
    video: '视频',
    emoji: '表情',
    file: '文件',
    link: '链接',
    system: '系统消息',
    revoke: '撤回消息'
  }
  return (type && map[type]) || type || '消息'
}

export function formatDateTime(value?: string | number): string {
  if (!value) return '—'
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function formatShortTime(timestamp?: number): string {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  if (isSameDay) {
    return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(date)
  }
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date)
}

export function formatDateGroup(timestamp?: number): string {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diffDays = Math.round((today - target) / 86400000)
  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'
  const showYear = date.getFullYear() !== now.getFullYear()
  return new Intl.DateTimeFormat('zh-CN', {
    ...(showYear ? { year: 'numeric' } : {}),
    month: 'long',
    day: 'numeric'
  }).format(date)
}

export function formatTimeOnly(timestamp?: number): string {
  if (!timestamp) return ''
  const date = new Date(timestamp * 1000)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(date)
}

export function getTaskCounts(task: Pick<MassTask, 'recipients'>) {
  let sent = 0
  let pending = 0
  let running = 0
  let failed = 0
  let uncertain = 0
  for (const item of task.recipients) {
    if (item.status === 'sent') sent += 1
    else if (item.status === 'pending') pending += 1
    else if (item.status === 'running') running += 1
    else if (item.status === 'failed') failed += 1
    if (item.uncertain) uncertain += 1
  }
  return { total: task.recipients.length, sent, pending, running, failed, uncertain }
}

export function extractErrorMessage(error: any, fallback: string): string {
  return (
    error?.data?.data?.wechat?.message ||
    error?.data?.message ||
    error?.data?.statusMessage ||
    error?.message ||
    fallback
  )
}

export function isUncertainRecipient(recipient: MassRecipient): boolean {
  return Boolean(recipient.uncertain)
}
