<template>
  <div class="app-shell">
    <aside class="app-sidebar">
      <div class="app-brand">
        <div class="brand-mark">W</div>
        <div class="brand-copy">
          <strong>WeChat</strong>
          <span>本地消息工作台</span>
        </div>
      </div>

      <div class="nav-section-label">工作区</div>
      <nav class="app-nav" aria-label="主菜单">
        <NuxtLink class="nav-item active" to="/realtime-messages" aria-current="page">
          <span class="nav-icon">◷</span>
          <span>实时消息</span>
          <span class="nav-arrow">›</span>
        </NuxtLink>
        <NuxtLink class="nav-item" to="/mass-assistant">
          <span class="nav-icon">⇧</span>
          <span>群发助手</span>
          <span class="nav-arrow">›</span>
        </NuxtLink>
      </nav>

      <div class="sidebar-footer">
        <div class="connection-state" :class="`state-${monitor.status}`">
          <span class="status-dot" />
          <span>{{ statusLabel }}</span>
        </div>
        <div class="local-account">
          <span class="account-avatar">{{ initials(monitor.self?.nick_name || '微') }}</span>
          <span class="account-copy">
            <strong>{{ monitor.self?.nick_name || '本地微信' }}</strong>
            <small>桌面客户端</small>
          </span>
          <span class="account-menu">···</span>
        </div>
      </div>
    </aside>

    <main id="realtime" class="main-area">
      <header class="page-header">
        <div>
          <div class="eyebrow">WECHAT LOCAL MONITOR</div>
          <h1>实时消息</h1>
        </div>
        <div class="page-header-status" :class="`state-${monitor.status}`">
          <span class="status-dot" />{{ statusLabel }}
        </div>
      </header>

      <div class="workspace">
      <aside class="contacts-panel">
        <div class="sidebar-heading">
          <div>
            <span class="section-label">CONVERSATIONS</span>
            <h2>联系人</h2>
          </div>
          <span class="count-pill">{{ filteredContacts.length }}</span>
        </div>
        <label class="search-box">
          <span>⌕</span>
          <input v-model="query" placeholder="搜索联系人或微信号" />
        </label>
        <div class="contact-list">
          <button
            v-for="contact in filteredContacts"
            :key="contact.username"
            class="contact-item"
            :class="{ active: selectedUsername === contact.username }"
            @click="selectContact(contact.username)"
          >
            <span class="avatar" :style="avatarStyle(contact)">{{ initials(contact.name) }}</span>
            <span class="contact-copy">
              <strong>{{ contact.name }}</strong>
              <small>{{ contact.summary || contact.username }}</small>
            </span>
            <span v-if="contact.unread" class="unread-badge">{{ contact.unread }}</span>
          </button>
          <div v-if="!filteredContacts.length" class="empty-list">暂无联系人</div>
        </div>
      </aside>

      <section class="conversation">
        <template v-if="selectedContact">
          <div class="conversation-head">
            <div class="conversation-person">
              <span class="avatar large" :style="avatarStyle(selectedContact)">{{ initials(selectedContact.name) }}</span>
              <div>
                <h2>{{ selectedContact.name }}</h2>
                <p>{{ selectedContact.username }}</p>
              </div>
            </div>
            <div class="conversation-meta">
              <span class="live-chip"><span class="status-dot" />实时同步</span>
              <span>{{ selectedMessages.length }} 条消息</span>
            </div>
          </div>
          <div ref="messageScroller" class="message-scroller">
            <div v-if="!selectedMessages.length" class="empty-conversation">
              <div class="empty-icon">◎</div>
              <h3>等待消息</h3>
              <p>这个会话暂时没有可展示的消息。</p>
            </div>
            <div v-else class="message-list">
              <div v-for="message in selectedMessages" :key="messageKey(message)" class="message-row" :class="{ mine: message.isMine }">
                <span class="avatar message-avatar" :style="avatarStyle(message.sender)">{{ initials(message.sender?.name || '我') }}</span>
                <div class="message-body">
                  <div class="message-meta">
                    <strong>{{ message.sender?.name || message.sender_username || '未知联系人' }}</strong>
                    <time>{{ formatTime(message.create_time) }}</time>
                  </div>
                  <div class="message-bubble">{{ message.content || `[${message.type}]` }}</div>
                </div>
              </div>
            </div>
          </div>
        </template>
        <div v-else class="empty-conversation welcome-state">
          <div class="welcome-orb">W</div>
          <h2>选择一个联系人</h2>
          <p>左侧选中会话后，这里会持续显示微信消息。</p>
        </div>
      </section>

      <aside class="details">
        <span class="section-label">ACTIVITY</span>
        <h2>监听状态</h2>
        <div class="metric-card">
          <span class="metric-label">已同步联系人</span>
          <strong>{{ monitor.contacts.length }}</strong>
        </div>
        <div class="metric-card">
          <span class="metric-label">已接收消息</span>
          <strong>{{ monitor.totalMessages }}</strong>
        </div>
        <div class="info-card">
          <span class="info-icon">↯</span>
          <div>
            <strong>{{ monitor.self?.nick_name || monitor.self?.username || '本地微信' }}</strong>
            <p>{{ monitor.error || '数据来自本机微信数据库，消息不会离开当前设备。' }}</p>
          </div>
        </div>
      </aside>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
type Contact = {
  username: string
  name: string
  nickname?: string
  remark?: string
  summary?: string
  unread?: number
  last_time?: number
}
type Sender = { username?: string; name?: string }
type Message = {
  local_id?: number
  sort_seq?: number
  type: string
  content: string
  create_time: number
  sender_username?: string
  sender?: Sender
  isMine?: boolean
}

const monitor = reactive(useMonitorStore())
const query = ref('')
const selectedUsername = ref('')
const messageScroller = ref<HTMLElement | null>(null)

const filteredContacts = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return monitor.contacts
  return monitor.contacts.filter((contact) => `${contact.name} ${contact.username} ${contact.summary || ''}`.toLowerCase().includes(keyword))
})
const selectedContact = computed(() => monitor.contacts.find((contact) => contact.username === selectedUsername.value))
const selectedMessages = computed(() => selectedUsername.value ? (monitor.messages[selectedUsername.value] || []) : [])
const statusLabel = computed(() => ({ connected: '监听中', connecting: '连接中', error: '连接异常', idle: '未连接' }[monitor.status] || '未连接'))

function selectContact(username: string) { selectedUsername.value = username }
function initials(name: string) { return (name || '?').trim().slice(0, 1).toUpperCase() }
function avatarStyle(item: { username?: string }) {
  const value = item.username || 'wechat'
  let hash = 0
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return { background: `linear-gradient(135deg, hsl(${Math.abs(hash) % 360} 70% 68%), hsl(${(Math.abs(hash) + 48) % 360} 70% 48%))` }
}
function messageKey(message: Message) { return `${message.sort_seq || 0}-${message.local_id || Math.random()}` }
function formatTime(timestamp: number) {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp * 1000))
}
watch(() => monitor.contacts, (contacts) => {
  if (!selectedUsername.value && contacts.length) selectedUsername.value = contacts[0].username
}, { deep: true, immediate: true })
watch(selectedMessages, async () => {
  await nextTick()
  if (messageScroller.value) messageScroller.value.scrollTop = messageScroller.value.scrollHeight
})
onMounted(() => monitor.connect())
onBeforeUnmount(() => monitor.disconnect())
</script>
