<script setup lang="ts">
import { ElMessage } from 'element-plus'
import type { MonitorContact, MonitorMessage } from '~/types/wechat'

useHead({ title: '实时消息' })

type ContactFilter = 'all' | 'unread' | 'direct' | 'group'

const monitor = reactive(useMonitorStore())
const query = ref('')
const contactFilter = ref<ContactFilter>('all')
const selectedUsername = ref('')
const mobileView = ref<'list' | 'chat'>('list')
const detailsDrawerOpen = ref(false)
const messageScroller = ref<HTMLElement | null>(null)
const isAtBottom = ref(true)

const contacts = computed<MonitorContact[]>(() => monitor.contacts as MonitorContact[])
const statusTone = computed(() => monitorStatusTone(monitor.status))
const isLive = computed(() => monitor.status === 'connected' || monitor.status === 'connecting')
const isLoadingContacts = computed(
  () => (monitor.status === 'idle' || monitor.status === 'connecting') && contacts.value.length === 0
)

const unreadContactsCount = computed(() => contacts.value.filter((item) => (item.unread || 0) > 0).length)
const groupContactsCount = computed(() => contacts.value.filter((item) => item.username.endsWith('@chatroom')).length)

const filterTabs = computed<Array<{ value: ContactFilter; label: string; count?: number }>>(() => [
  { value: 'all', label: '全部', count: contacts.value.length },
  { value: 'unread', label: '未读', count: unreadContactsCount.value },
  { value: 'direct', label: '私聊' },
  { value: 'group', label: '群聊', count: groupContactsCount.value }
])

const filteredContacts = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return contacts.value.filter((contact) => {
    const isGroup = contact.username.endsWith('@chatroom')
    if (contactFilter.value === 'unread' && !(contact.unread && contact.unread > 0)) return false
    if (contactFilter.value === 'direct' && isGroup) return false
    if (contactFilter.value === 'group' && !isGroup) return false
    if (!keyword) return true
    return `${contact.name} ${contact.username} ${contact.summary || ''}`.toLowerCase().includes(keyword)
  })
})

const selectedContact = computed(() =>
  contacts.value.find((contact) => contact.username === selectedUsername.value) || null
)

const selectedMessages = computed<MonitorMessage[]>(() =>
  selectedUsername.value ? ((monitor.messages[selectedUsername.value] as MonitorMessage[]) || []) : []
)

const groupedMessages = computed(() => {
  let prevDay = ''
  return selectedMessages.value.map((message, index) => {
    const dayLabel = formatDateGroup(message.create_time)
    const showDateDivider = Boolean(dayLabel) && dayLabel !== prevDay
    if (dayLabel) prevDay = dayLabel
    const key = message.sort_seq || message.local_id
      ? `${message.sort_seq || 0}-${message.local_id || index}`
      : `msg-${index}-${message.create_time || 0}`
    return { key, message, dayLabel, showDateDivider }
  })
})

const contactEmptyState = computed(() => {
  if (query.value.trim() || contactFilter.value !== 'all') {
    return {
      title: '没有匹配的会话',
      description: '尝试更换关键词或切换回“全部”筛选查看。',
      showReset: true
    }
  }
  if (monitor.status === 'not_running') {
    return {
      title: '微信桌面端未启动',
      description: '启动并登录本机微信后，会话列表会自动同步。',
      showReset: false
    }
  }
  if (monitor.status === 'logged_out' || monitor.status === 'unknown') {
    return {
      title: '等待微信登录',
      description: monitor.wechat?.message || '请在本机微信客户端完成登录。',
      showReset: false
    }
  }
  if (monitor.status === 'error') {
    return {
      title: '暂无法获取会话',
      description: monitor.error || '与监控服务的连接异常，正在尝试恢复。',
      showReset: false
    }
  }
  return {
    title: '暂无同步会话',
    description: '收到新消息或完成历史同步后，联系人将显示在这里。',
    showReset: false
  }
})

function selectContact(username: string) {
  selectedUsername.value = username
  mobileView.value = 'chat'
  isAtBottom.value = true
  void scrollToBottom(true)
}

function resetContactFilters() {
  query.value = ''
  contactFilter.value = 'all'
}

function handleMessageScroll() {
  const el = messageScroller.value
  if (!el) return
  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  isAtBottom.value = distanceFromBottom < 80
}

async function scrollToBottom(force = false) {
  await nextTick()
  const el = messageScroller.value
  if (!el) return
  if (force || isAtBottom.value) {
    el.scrollTop = el.scrollHeight
    isAtBottom.value = true
  }
}

async function copyUsername(username: string) {
  if (!import.meta.client || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(username)
    ElMessage.success('已复制微信号')
  } catch {
    // 忽略无剪贴板权限时的错误
  }
}

function isGroupContact(contact: MonitorContact) {
  return contact.username.endsWith('@chatroom')
}

watch(
  contacts,
  (list) => {
    if (!list.some((contact) => contact.username === selectedUsername.value)) {
      selectedUsername.value = list[0]?.username || ''
      if (!selectedUsername.value) mobileView.value = 'list'
    }
  },
  { deep: true, immediate: true }
)

watch(
  () => selectedMessages.value.length,
  () => {
    void scrollToBottom(false)
  }
)
</script>

<template>
  <div class="realtime-page">
    <PageHeader title="实时消息" description="实时同步本机微信会话与新增消息">
      <template #badge>
        <StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" />
      </template>
      <template #actions>
        <el-button class="details-trigger-btn" @click="detailsDrawerOpen = true">
          <AppIcon name="activity" :size="15" />
          <span class="btn-label">监听状态</span>
        </el-button>
      </template>
    </PageHeader>

    <div class="realtime-workspace" :class="`mobile-${mobileView}`">
      <!-- Left: Contacts List -->
      <aside class="contacts-pane" aria-label="会话列表">
        <div class="pane-head">
          <div class="pane-head-row">
            <h2 class="pane-title">会话</h2>
            <span class="pane-count tabular-nums">{{ filteredContacts.length }}</span>
          </div>

          <el-input
            v-model="query"
            placeholder="搜索联系人、微信号或内容"
            clearable
            aria-label="搜索联系人"
          >
            <template #prefix>
              <AppIcon name="search" :size="15" />
            </template>
          </el-input>

          <div class="filter-tabs" role="tablist" aria-label="会话筛选">
            <button
              v-for="tab in filterTabs"
              :key="tab.value"
              type="button"
              role="tab"
              class="filter-tab"
              :class="{ 'is-active': contactFilter === tab.value }"
              :aria-selected="contactFilter === tab.value"
              @click="contactFilter = tab.value"
            >
              <span>{{ tab.label }}</span>
              <span v-if="tab.count !== undefined && tab.count > 0" class="filter-tab-count tabular-nums">
                {{ tab.count }}
              </span>
            </button>
          </div>
        </div>

        <div class="contacts-scroll">
          <div v-if="isLoadingContacts" class="contacts-skeleton">
            <el-skeleton :rows="6" animated />
          </div>

          <div v-else-if="filteredContacts.length" class="contact-list" role="listbox" aria-label="联系人列表">
            <button
              v-for="contact in filteredContacts"
              :key="contact.username"
              type="button"
              role="option"
              class="contact-row"
              :class="{ 'is-active': selectedUsername === contact.username }"
              :aria-selected="selectedUsername === contact.username"
              @click="selectContact(contact.username)"
            >
              <UserAvatar :name="contact.name" :seed="contact.username" size="md" />
              <div class="contact-main">
                <div class="contact-top-line">
                  <strong class="contact-name">{{ contact.name }}</strong>
                  <span v-if="contact.last_time" class="contact-time tabular-nums">
                    {{ formatShortTime(contact.last_time) }}
                  </span>
                </div>
                <div class="contact-bottom-line">
                  <span class="contact-summary">
                    <span v-if="isGroupContact(contact)" class="group-tag">群</span>
                    {{ contact.summary || contact.username }}
                  </span>
                  <span v-if="contact.unread" class="unread-pill tabular-nums">
                    {{ contact.unread > 99 ? '99+' : contact.unread }}
                  </span>
                </div>
              </div>
            </button>
          </div>

          <EmptyState
            v-else
            icon="message"
            :title="contactEmptyState.title"
            :description="contactEmptyState.description"
            compact
          >
            <template v-if="contactEmptyState.showReset" #action>
              <el-button size="small" @click="resetContactFilters">重置筛选</el-button>
            </template>
          </EmptyState>
        </div>
      </aside>

      <!-- Center: Active Conversation -->
      <section class="conversation-pane" aria-label="消息记录">
        <template v-if="selectedContact">
          <header class="conversation-head">
            <div class="conversation-identity">
              <button
                type="button"
                class="mobile-back-btn"
                aria-label="返回会话列表"
                @click="mobileView = 'list'"
              >
                <AppIcon name="chevron-left" :size="18" />
              </button>
              <UserAvatar :name="selectedContact.name" :seed="selectedContact.username" size="md" />
              <div class="conversation-title-group">
                <div class="conversation-name-row">
                  <h2 class="conversation-name">{{ selectedContact.name }}</h2>
                  <span v-if="isGroupContact(selectedContact)" class="inline-chip">群聊</span>
                </div>
                <button
                  type="button"
                  class="username-copy-btn mono-text"
                  title="点击复制微信号"
                  @click="copyUsername(selectedContact.username)"
                >
                  <span>{{ selectedContact.username }}</span>
                  <AppIcon name="copy" :size="12" />
                </button>
              </div>
            </div>

            <div class="conversation-head-meta">
              <span class="message-count-chip tabular-nums">{{ selectedMessages.length }} 条消息</span>
            </div>
          </header>

          <div class="conversation-body-wrap">
            <div ref="messageScroller" class="message-scroller" @scroll.passive="handleMessageScroll">
              <div v-if="!groupedMessages.length" class="conversation-empty-wrap">
                <EmptyState
                  icon="message"
                  title="暂无消息记录"
                  description="该会话目前没有可展示的历史或实时消息。"
                />
              </div>

              <div v-else class="message-stream">
                <template v-for="entry in groupedMessages" :key="entry.key">
                  <div v-if="entry.showDateDivider" class="date-divider">
                    <span>{{ entry.dayLabel }}</span>
                  </div>

                  <article class="message-row" :class="{ 'is-mine': entry.message.isMine }">
                    <UserAvatar
                      :name="entry.message.sender?.name || (entry.message.isMine ? '我' : '?')"
                      :seed="entry.message.sender?.username || entry.message.sender_username || 'wechat'"
                      size="sm"
                      class="message-avatar"
                    />
                    <div class="message-stack">
                      <div class="message-meta">
                        <strong class="message-sender">
                          {{ entry.message.sender?.name || entry.message.sender_username || '未知联系人' }}
                        </strong>
                        <time class="message-time tabular-nums">{{ formatTimeOnly(entry.message.create_time) }}</time>
                        <span
                          v-if="entry.message.type && entry.message.type !== 'text'"
                          class="message-type-tag"
                        >
                          {{ messageTypeLabel(entry.message.type) }}
                        </span>
                      </div>
                      <div class="message-bubble">
                        {{ entry.message.content || `[${messageTypeLabel(entry.message.type)}]` }}
                      </div>
                    </div>
                  </article>
                </template>
              </div>
            </div>

            <button
              v-if="!isAtBottom && groupedMessages.length > 0"
              type="button"
              class="jump-bottom-btn"
              @click="scrollToBottom(true)"
            >
              <AppIcon name="arrow-down" :size="14" />
              <span>回到底部</span>
            </button>
          </div>
        </template>

        <div v-else class="conversation-empty-wrap">
          <EmptyState
            icon="message"
            title="选择一个会话开始查看"
            description="从左侧列表选择联系人或群聊后，这里将实时呈现消息流。"
          />
        </div>
      </section>

      <!-- Right: Monitor Details Panel (Desktop) -->
      <aside class="details-pane" aria-label="监听状态详情">
        <div class="details-section">
          <h2 class="details-heading">运行概览</h2>
          <dl class="metrics-list">
            <div class="metric-item">
              <dt>已同步会话</dt>
              <dd class="tabular-nums">{{ contacts.length }}</dd>
            </div>
            <div class="metric-item">
              <dt>累计接收消息</dt>
              <dd class="tabular-nums">{{ monitor.totalMessages }}</dd>
            </div>
            <div v-if="selectedContact" class="metric-item">
              <dt>当前会话消息</dt>
              <dd class="tabular-nums">{{ selectedMessages.length }}</dd>
            </div>
          </dl>
        </div>

        <div class="details-section">
          <h2 class="details-heading">当前客户端</h2>
          <dl class="info-dl">
            <div class="info-dl-row">
              <dt>连接状态</dt>
              <dd><StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" size="sm" /></dd>
            </div>
            <div class="info-dl-row">
              <dt>当前账号</dt>
              <dd>{{ monitor.self?.nick_name || monitor.self?.username || '未识别' }}</dd>
            </div>
            <div v-if="monitor.wechat?.account" class="info-dl-row">
              <dt>账号标识</dt>
              <dd class="mono-text">{{ monitor.wechat.account }}</dd>
            </div>
            <div v-if="monitor.wechat?.pid" class="info-dl-row">
              <dt>进程 PID</dt>
              <dd class="tabular-nums mono-text">{{ monitor.wechat.pid }}</dd>
            </div>
          </dl>
        </div>

        <div class="privacy-note">
          <AppIcon name="shield" :size="15" class="privacy-note-icon" />
          <div class="privacy-note-copy">
            <strong>本地只读同步</strong>
            <p>{{ monitor.error || '数据直接读取自本机微信数据库，消息内容不会离开当前设备。' }}</p>
          </div>
        </div>
      </aside>
    </div>

    <!-- Tablet / Mobile Details Drawer -->
    <el-drawer
      v-model="detailsDrawerOpen"
      title="监听状态详情"
      direction="rtl"
      size="300px"
    >
      <div class="drawer-details-body">
        <div class="details-section">
          <h2 class="details-heading">运行概览</h2>
          <dl class="metrics-list">
            <div class="metric-item">
              <dt>已同步会话</dt>
              <dd class="tabular-nums">{{ contacts.length }}</dd>
            </div>
            <div class="metric-item">
              <dt>累计接收消息</dt>
              <dd class="tabular-nums">{{ monitor.totalMessages }}</dd>
            </div>
            <div v-if="selectedContact" class="metric-item">
              <dt>当前会话消息</dt>
              <dd class="tabular-nums">{{ selectedMessages.length }}</dd>
            </div>
          </dl>
        </div>

        <div class="details-section">
          <h2 class="details-heading">当前客户端</h2>
          <dl class="info-dl">
            <div class="info-dl-row">
              <dt>连接状态</dt>
              <dd><StatusBadge :tone="statusTone" :label="monitor.statusLabel" :pulse="isLive" size="sm" /></dd>
            </div>
            <div class="info-dl-row">
              <dt>当前账号</dt>
              <dd>{{ monitor.self?.nick_name || monitor.self?.username || '未识别' }}</dd>
            </div>
            <div v-if="monitor.wechat?.account" class="info-dl-row">
              <dt>账号标识</dt>
              <dd class="mono-text">{{ monitor.wechat.account }}</dd>
            </div>
            <div v-if="monitor.wechat?.pid" class="info-dl-row">
              <dt>进程 PID</dt>
              <dd class="tabular-nums mono-text">{{ monitor.wechat.pid }}</dd>
            </div>
          </dl>
        </div>

        <div class="privacy-note">
          <AppIcon name="shield" :size="15" class="privacy-note-icon" />
          <div class="privacy-note-copy">
            <strong>本地只读同步</strong>
            <p>{{ monitor.error || '数据直接读取自本机微信数据库，消息内容不会离开当前设备。' }}</p>
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.realtime-page {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-surface);
  overflow: hidden;
}

.details-trigger-btn {
  display: none;
}

.btn-label {
  margin-left: 6px;
}

.realtime-workspace {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 296px minmax(0, 1fr) 264px;
  overflow: hidden;
}

/* Contacts Pane */
.contacts-pane {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border);
  background: var(--color-bg-surface);
}

.pane-head {
  padding: var(--space-4) var(--space-4) var(--space-3);
  border-bottom: 1px solid var(--color-border-subtle);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex-shrink: 0;
}

.pane-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.pane-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
}

.pane-count {
  min-width: 24px;
  height: 22px;
  padding: 0 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.filter-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
}

.filter-tab {
  height: 28px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.filter-tab:hover {
  color: var(--color-text-primary);
}

.filter-tab.is-active {
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}

.filter-tab-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.filter-tab.is-active .filter-tab-count {
  color: var(--color-primary);
}

.contacts-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2);
}

.contacts-skeleton {
  padding: var(--space-3);
}

.contact-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.contact-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.contact-row:hover {
  background: var(--color-bg-subtle);
}

.contact-row.is-active {
  background: var(--color-primary-soft);
}

.contact-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.contact-top-line,
.contact-bottom-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.contact-name {
  min-width: 0;
  flex: 1;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contact-row.is-active .contact-name {
  color: var(--color-primary);
}

.contact-time {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.contact-summary {
  min-width: 0;
  flex: 1;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-tag {
  display: inline-block;
  padding: 0 4px;
  margin-right: 4px;
  border-radius: 3px;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 10px;
  font-weight: 600;
  vertical-align: 1px;
}

.unread-pill {
  flex-shrink: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--radius-full);
  background: var(--color-danger);
  color: var(--color-text-inverse);
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* Conversation Pane */
.conversation-pane {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border);
  background: var(--color-bg-subtle);
}

.conversation-head {
  min-height: 64px;
  padding: var(--space-3) var(--space-5);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  background: var(--color-bg-surface);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.conversation-identity {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.mobile-back-btn {
  display: none;
  width: 32px;
  height: 32px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.mobile-back-btn:hover {
  background: var(--color-bg-subtle);
  color: var(--color-text-primary);
}

.conversation-title-group {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.conversation-name-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.conversation-name {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inline-chip {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 500;
}

.username-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  cursor: pointer;
  text-align: left;
  transition: color var(--duration-fast) var(--ease-standard);
}

.username-copy-btn span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.username-copy-btn:hover {
  color: var(--color-primary);
}

.conversation-head-meta {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.message-count-chip {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  padding: 4px 10px;
  border-radius: var(--radius-full);
  background: var(--color-bg-subtle);
  border: 1px solid var(--color-border-subtle);
}

.conversation-body-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.message-scroller {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-5) var(--space-6);
}

.conversation-empty-wrap {
  height: 100%;
  display: grid;
  place-items: center;
}

.message-stream {
  max-width: 780px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.date-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  margin: var(--space-2) 0;
}

.date-divider span {
  padding: 2px 10px;
  border-radius: var(--radius-full);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  font-weight: 500;
}

.message-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-width: 82%;
}

.message-row.is-mine {
  margin-left: auto;
  flex-direction: row-reverse;
}

.message-avatar {
  margin-top: 2px;
}

.message-stack {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.message-row.is-mine .message-stack {
  align-items: flex-end;
}

.message-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.message-row.is-mine .message-meta {
  flex-direction: row-reverse;
}

.message-sender {
  font-weight: 500;
  color: var(--color-text-secondary);
}

.message-type-tag {
  padding: 1px 5px;
  border-radius: var(--radius-xs);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 11px;
}

.message-bubble {
  max-width: 560px;
  padding: 10px 14px;
  border-radius: var(--radius-xs) var(--radius-lg) var(--radius-lg) var(--radius-lg);
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  font-size: var(--text-base);
  line-height: var(--leading-relaxed);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  box-shadow: var(--shadow-xs);
}

.message-row.is-mine .message-bubble {
  border-radius: var(--radius-lg) var(--radius-xs) var(--radius-lg) var(--radius-lg);
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-text-inverse);
  box-shadow: none;
}

.jump-bottom-btn {
  position: absolute;
  right: var(--space-5);
  bottom: var(--space-4);
  height: 34px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: var(--radius-full);
  border: 1px solid var(--color-border);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: 500;
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard), border-color var(--duration-fast) var(--ease-standard);
}

.jump-bottom-btn:hover {
  background: var(--color-bg-subtle);
  border-color: var(--color-border-strong);
}

/* Right Details Pane */
.details-pane {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-5);
  background: var(--color-bg-surface);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.drawer-details-body {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.details-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.details-heading {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--color-text-tertiary);
}

.metrics-list {
  display: flex;
  flex-direction: column;
}

.metric-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border-subtle);
}

.metric-item:last-child {
  border-bottom: 0;
}

.metric-item dt {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.metric-item dd {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.info-dl {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.info-dl-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-dl-row dt {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.info-dl-row dd {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.privacy-note {
  margin-top: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-primary-soft);
  border: 1px solid var(--color-primary-border);
  color: var(--color-primary);
}

.privacy-note-icon {
  margin-top: 2px;
}

.privacy-note-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.privacy-note-copy strong {
  font-size: var(--text-xs);
  font-weight: 600;
}

.privacy-note-copy p {
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

/* Responsive Breakpoints */
@media (max-width: 1180px) {
  .details-trigger-btn {
    display: inline-flex;
  }

  .realtime-workspace {
    grid-template-columns: 276px minmax(0, 1fr);
  }

  .conversation-pane {
    border-right: 0;
  }

  .details-pane {
    display: none;
  }
}

@media (max-width: 720px) {
  .realtime-workspace {
    grid-template-columns: 1fr;
  }

  .contacts-pane {
    border-right: 0;
  }

  .realtime-workspace.mobile-list .conversation-pane {
    display: none;
  }

  .realtime-workspace.mobile-chat .contacts-pane {
    display: none;
  }

  .mobile-back-btn {
    display: inline-grid;
  }

  .conversation-head {
    padding: var(--space-3) var(--space-4);
  }

  .message-scroller {
    padding: var(--space-4);
  }

  .message-row {
    max-width: 92%;
  }
}
</style>
