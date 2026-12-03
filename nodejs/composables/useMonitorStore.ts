import { monitorStatusLabels, type MonitorStatus, type WeChatStatus } from '~/types/wechat'

export function useMonitorStore() {
  const status = useState<MonitorStatus>('monitor-status', () => 'idle')
  const wechat = useState<WeChatStatus | null>('monitor-wechat', () => null)
  const statusLabel = computed(() => monitorStatusLabels[status.value])
  const error = useState('monitor-error', () => '')
  const self = useState<Record<string, any> | null>('monitor-self', () => null)
  const contacts = useState<any[]>('monitor-contacts', () => [])
  const messages = useState<Record<string, any[]>>('monitor-messages', () => ({}))
  const totalMessages = useState('monitor-total-messages', () => 0)
  let source: EventSource | undefined

  function applySnapshot(data: any) {
    status.value = data.status || 'connected'
    error.value = data.error || ''
    if ('wechat' in data) wechat.value = data.wechat
    self.value = data.self || null
    contacts.value = data.contacts || []
    messages.value = data.messages || {}
    totalMessages.value = data.totalMessages || Object.values(messages.value).reduce((sum, rows) => sum + rows.length, 0)
  }
  function connect() {
    if (source) return
    status.value = 'connecting'
    source = new EventSource('/api/events')
    source.addEventListener('snapshot', (event) => applySnapshot(JSON.parse((event as MessageEvent).data)))
    source.addEventListener('contacts', (event) => { contacts.value = JSON.parse((event as MessageEvent).data).contacts || [] })
    source.addEventListener('message', (event) => {
      const data = JSON.parse((event as MessageEvent).data)
      const rows = messages.value[data.username] || []
      const key = `${data.message.sort_seq}-${data.message.local_id}`
      if (!rows.some((item) => `${item.sort_seq}-${item.local_id}` === key)) {
        messages.value = { ...messages.value, [data.username]: [...rows, data.message].slice(-200) }
        totalMessages.value += 1
      }
      const index = contacts.value.findIndex((item) => item.username === data.username)
      if (index >= 0) {
        const next = [...contacts.value]
        next[index] = { ...next[index], summary: data.message.content, last_time: data.message.create_time }
        contacts.value = next
      } else {
        contacts.value = [...contacts.value, { username: data.username, name: data.username, summary: data.message.content, last_time: data.message.create_time, unread: 0 }]
      }
    })
    source.addEventListener('wechat-status', (event) => { wechat.value = JSON.parse((event as MessageEvent).data) })
    source.addEventListener('status', (event) => {
      const data = JSON.parse((event as MessageEvent).data)
      status.value = data.status || 'connected'
      self.value = data.account || self.value
      error.value = ''
    })
    source.addEventListener('bridge-error', (event) => {
      const data = JSON.parse((event as MessageEvent).data || '{}')
      status.value = 'error'
      error.value = data.message || '无法连接到微信监听服务'
    })
    source.onerror = () => {
      status.value = 'error'
      error.value = '与监控服务的连接已中断，正在重连；微信状态暂不可用。'
      wechat.value = null
    }
  }
  function disconnect() { source?.close(); source = undefined }
  return { status, statusLabel, wechat, error, self, contacts, messages, totalMessages, connect, disconnect }
}




