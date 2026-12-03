export type WeChatStatus = {
  status: 'not_running' | 'logged_out' | 'logged_in' | 'unknown'
  message: string
  pid: number | null
  account: string | null
  dbDir: string | null
  session: string | null
  checkedAt?: string
}

export type MonitorStatus = 'idle' | 'connecting' | 'connected' | 'error' | 'not_running' | 'logged_out' | 'unknown'

export const monitorStatusLabels: Record<MonitorStatus, string> = {
  idle: '检测中',
  connecting: '正在同步',
  connected: '已登录 · 监听中',
  error: '连接异常',
  not_running: '微信未启动',
  logged_out: '微信未登录',
  unknown: '登录状态待确认'
}

export type MonitorContact = {
  username: string
  name: string
  nickname?: string
  remark?: string
  summary?: string
  unread?: number
  last_time?: number
}

export type MessageSender = {
  username?: string
  name?: string
}

export type MonitorMessage = {
  local_id?: number
  sort_seq?: number
  type: string
  content: string
  create_time: number
  sender_username?: string
  sender?: MessageSender
  isMine?: boolean
}

export type RecipientStatus = 'pending' | 'running' | 'sent' | 'failed'

export type MassRecipient = {
  username: string
  name: string
  status: RecipientStatus
  error?: string
  updatedAt?: string
  uncertain?: boolean
}

export type MassTaskStatus = 'draft' | 'scheduled' | 'running' | 'paused' | 'completed' | 'failed'

export type MassTask = {
  id: string
  title: string
  content: string
  scheduledAt: string
  intervalSeconds: number
  status: MassTaskStatus
  createdAt: string
  updatedAt: string
  recipients: MassRecipient[]
  error?: string
}

export type DirectoryContact = {
  username: string
  name: string
}
