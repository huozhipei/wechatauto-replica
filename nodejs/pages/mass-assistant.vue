<script setup lang="ts">
type Recipient = { username: string; name: string; status: 'pending' | 'running' | 'sent' | 'failed'; error?: string; updatedAt?: string; uncertain?: boolean }
type Task = { id: string; title: string; content: string; scheduledAt: string; intervalSeconds: number; status: string; createdAt: string; updatedAt: string; recipients: Recipient[]; error?: string }
const monitor = reactive(useMonitorStore())
const tasks = ref<Task[]>([])
const contactDirectory = ref<Array<{ username: string; name: string }>>([])
const contactsLoading = ref(false)
const loading = ref(true)
const saving = ref(false)
const errorText = ref('')
const query = ref('')
const contactQuery = ref('')
const detailTaskId = ref('')
const detailTask = computed(() => tasks.value.find((task) => task.id === detailTaskId.value) || null)
function openTaskDetails(task: Task) { detailTaskId.value = task.id }
const editingId = ref('')
const modalOpen = ref(false)
const form = reactive({ title: '', content: '', scheduledAt: '', intervalSeconds: 5 })
const selectedUsernames = ref<string[]>([])
let poller: ReturnType<typeof setInterval> | undefined

const visibleContacts = computed(() => {
  const value = contactQuery.value.trim().toLocaleLowerCase()
  return contactDirectory.value.filter((item) => !value || `${item.name} ${item.username}`.toLocaleLowerCase().includes(value))
})
const selectedVisibleCount = computed(() => {
  const selected = new Set(selectedUsernames.value)
  return visibleContacts.value.filter((contact) => selected.has(contact.username)).length
})
const allVisibleSelected = computed(() => visibleContacts.value.length > 0 && selectedVisibleCount.value === visibleContacts.value.length)
function toggleAllVisible() {
  const visible = new Set(visibleContacts.value.map((contact) => contact.username))
  selectedUsernames.value = allVisibleSelected.value
    ? selectedUsernames.value.filter((username) => !visible.has(username))
    : [...new Set([...selectedUsernames.value, ...visible])]
}
const visibleTasks = computed(() => {
  const value = query.value.trim().toLocaleLowerCase()
  return tasks.value.filter((task) => !value || `${task.title} ${task.content}`.toLocaleLowerCase().includes(value))
})
async function refresh() {
  try { tasks.value = await $fetch<Task[]>('/api/mass-tasks'); errorText.value = '' }
  catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not load tasks.' }
  finally { loading.value = false }
}
async function loadContacts() {
  contactsLoading.value = true
  try { contactDirectory.value = await $fetch('/api/mass-contacts') }
  catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not read local contacts.' }
  finally { contactsLoading.value = false }
}
function localDateTime(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}
function openCreate() {
  editingId.value = ''; form.title = ''; form.content = ''; form.intervalSeconds = 5
  form.scheduledAt = localDateTime(new Date(Date.now() + 10 * 60000))
  selectedUsernames.value = []; contactQuery.value = ''; modalOpen.value = true
}
function openEdit(task: Task) {
  editingId.value = task.id; form.title = task.title; form.content = task.content
  form.scheduledAt = localDateTime(new Date(task.scheduledAt))
  form.intervalSeconds = task.intervalSeconds ?? 5
  selectedUsernames.value = task.recipients.map((item) => item.username)
  contactQuery.value = ''; modalOpen.value = true
}
function toggleContact(username: string) {
  selectedUsernames.value = selectedUsernames.value.includes(username)
    ? selectedUsernames.value.filter((value) => value !== username)
    : [...selectedUsernames.value, username]
}
async function saveTask() {
  if (!form.title.trim() || !form.content.trim() || !form.scheduledAt || !selectedUsernames.value.length) return
  saving.value = true; errorText.value = ''
  try {
    const body = { ...form, scheduledAt: new Date(form.scheduledAt).toISOString(), usernames: selectedUsernames.value }
    if (editingId.value) await $fetch(`/api/mass-tasks/${editingId.value}`, { method: 'PATCH', body })
    else await $fetch('/api/mass-tasks', { method: 'POST', body })
    modalOpen.value = false; await refresh()
  } catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not save task.' }
  finally { saving.value = false }
}
async function startTask(task: Task) {
  const when = new Date(task.scheduledAt).toLocaleString('zh-CN')
  const uncertain = task.recipients.some((recipient) => recipient.uncertain)
  const warning = uncertain ? '\n有收件人的发送结果尚未确认，继续可能造成重复发送。' : ''
  if (!window.confirm(`启动「${task.title}」？共 ${task.recipients.length} 位联系人，计划时间：${when}。每位发送结束后间隔 ${task.intervalSeconds ?? 5} 秒，再发送下一位。${warning}`)) return
  try { await $fetch(`/api/mass-tasks/${task.id}/start`, { method: 'POST' }); await refresh() }
  catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not start task.' }
}
async function pauseTask(task: Task) {
  try { await $fetch(`/api/mass-tasks/${task.id}/pause`, { method: 'POST' }); await refresh() }
  catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not pause task.' }
}
async function removeTask(task: Task) {
  if (!window.confirm(`删除任务「${task.title}」？此操作无法撤销。`)) return
  try { await $fetch(`/api/mass-tasks/${task.id}`, { method: 'DELETE' }); await refresh() }
  catch (error: any) { errorText.value = error.data?.statusMessage || error.message || 'Could not delete task.' }
}
function statusName(status: string) {
  return ({ draft: '\u8349\u7a3f', scheduled: '\u5f85\u53d1\u9001', running: '\u6267\u884c\u4e2d', paused: '\u5df2\u6682\u505c', completed: '\u5df2\u5b8c\u6210', failed: '\u6709\u5931\u8d25' } as Record<string, string>)[status] || status
}
function recipientName(status: string, uncertain = false) {
  if (uncertain) return '结果待核实'
  return ({ pending: '\u5f85\u53d1\u9001', running: '\u53d1\u9001\u4e2d', sent: '\u5df2\u53d1\u9001', failed: '\u5931\u8d25' } as Record<string, string>)[status] || status
}
function formatDate(value: string) { return new Date(value).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) }
function counts(task: Task) {
  return { sent: task.recipients.filter((item) => item.status === 'sent').length, pending: task.recipients.filter((item) => item.status === 'pending').length, running: task.recipients.filter((item) => item.status === 'running').length, failed: task.recipients.filter((item) => item.status === 'failed').length }
}
onMounted(() => { monitor.connect(); refresh(); loadContacts(); poller = setInterval(refresh, 2000) })
onBeforeUnmount(() => { monitor.disconnect(); if (poller) clearInterval(poller) })
</script>

<template>
  <div class="app-shell">
    <aside class="app-sidebar">
      <div class="app-brand"><span class="brand-mark">W</span><span class="brand-copy"><strong>WeChat</strong><span>本地消息工作台</span></span></div>
      <div class="nav-section-label">工作区</div>
      <nav class="app-nav" aria-label="主菜单">
        <NuxtLink class="nav-item" to="/realtime-messages"><span class="nav-icon">◷</span><span>实时消息</span><span class="nav-arrow">›</span></NuxtLink>
        <NuxtLink class="nav-item active" to="/mass-assistant" aria-current="page"><span class="nav-icon">⇧</span><span>群发助手</span><span class="nav-arrow">›</span></NuxtLink>
      </nav>
      <div class="sidebar-footer">
        <div class="connection-state" :class="`state-${monitor.status}`"><span class="status-dot" /><span>{{ ({ connected: '监听中', connecting: '连接中', error: '连接异常', idle: '未连接' } as Record<string, string>)[monitor.status] }}</span></div>
        <div class="local-account"><span class="account-avatar">{{ (monitor.self?.nick_name || '微').slice(0, 1) }}</span><span class="account-copy"><strong>{{ monitor.self?.nick_name || '本地微信' }}</strong><small>桌面客户端</small></span></div>
      </div>
    </aside>

    <main class="main-area task-page">
      <header class="page-header">
        <div><div class="eyebrow">CAMPAIGN MANAGEMENT</div><h1>群发助手</h1></div>
        <button class="primary-button" @click="openCreate"><span aria-hidden="true">+</span> 新建任务</button>
      </header>

      <section class="task-toolbar">
        <div class="task-summary"><strong>{{ tasks.length }}</strong><span>个任务</span></div>
        <label class="task-search"><span aria-hidden="true">⌕</span><input v-model="query" placeholder="搜索任务名称或内容" /></label>
      </section>

      <div v-if="errorText" class="task-alert" role="alert">{{ errorText }}</div>
      <div v-if="loading" class="task-empty">正在加载任务...</div>
      <div v-else-if="!visibleTasks.length" class="task-empty">
        <strong>{{ query ? '没有匹配的任务' : '还没有群发任务' }}</strong>
        <span>{{ query ? '调整搜索内容后重试。' : '创建草稿，选择联系人并设置发送时间。' }}</span>
        <button v-if="!query" class="secondary-button" @click="openCreate">新建任务</button>
      </div>

      <section v-else class="task-list" aria-label="群发任务列表">
        <article v-for="task in visibleTasks" :key="task.id" class="task-record">
          <div class="task-row">
            <div class="task-main-copy"><strong>{{ task.title }}</strong><span>{{ task.content }}</span></div>
            <div class="task-target-count"><strong>{{ task.recipients.length }}</strong><small>目标联系人</small></div>
            <div class="task-progress"><div class="progress-label"><span>{{ counts(task).sent }} 已执行</span><span>{{ counts(task).pending }} 待执行<span v-if="counts(task).running"> · {{ counts(task).running }} 发送中</span><span v-if="counts(task).failed"> · {{ counts(task).failed }} 失败</span><span v-if="task.recipients.some((recipient) => recipient.uncertain)"> · {{ task.recipients.filter((recipient) => recipient.uncertain).length }} 待核实</span></span></div><div class="progress-track"><span :style="{ width: `${task.recipients.length ? counts(task).sent / task.recipients.length * 100 : 0}%` }" /></div></div>
            <div class="task-time"><time>{{ formatDate(task.scheduledAt) }}</time><div>发送间隔 {{ task.intervalSeconds ?? 5 }} 秒</div></div>
            <span class="task-status" :class="`task-status-${task.status}`">{{ statusName(task.status) }}</span>
            <div class="task-actions">
              <button v-if="task.status === 'draft' || task.status === 'paused' || task.status === 'failed'" class="text-action action-green" @click="startTask(task)">{{ task.status === 'draft' ? '启动' : '继续' }}</button>
              <button v-if="task.status === 'scheduled' || task.status === 'running'" class="text-action" @click="pauseTask(task)">暂停</button>
              <button class="text-action action-detail" @click="openTaskDetails(task)">查看详情</button>
              <button v-if="task.status !== 'running'" class="text-action" @click="openEdit(task)">编辑</button>
              <button v-if="task.status !== 'running'" class="text-action action-danger" @click="removeTask(task)">删除</button>
            </div>
          </div>
        </article>
      </section>
    </main>

    <div v-if="detailTask" class="modal-backdrop" @click.self="detailTaskId = ''" @keydown.esc="detailTaskId = ''">
      <section class="task-modal detail-modal" role="dialog" aria-modal="true" :aria-label="detailTask.title">
        <header class="modal-header"><div><div class="eyebrow">TASK DETAILS</div><h2>{{ detailTask.title }}</h2></div><button class="icon-close" aria-label="&#20851;&#38381;" @click="detailTaskId = ''">&#215;</button></header>
        <div class="task-detail-body">
          <section class="task-detail-summary">
            <div class="task-detail-content"><strong>&#21457;&#36865;&#20869;&#23481;</strong><p>{{ detailTask.content }}</p></div>
            <dl class="task-detail-meta">
              <div><dt>&#20219;&#21153;&#29366;&#24577;</dt><dd><span class="task-status" :class="'task-status-' + detailTask.status">{{ statusName(detailTask.status) }}</span></dd></div>
              <div><dt>&#35745;&#21010;&#21457;&#36865;</dt><dd>{{ formatDate(detailTask.scheduledAt) }}</dd></div>
              <div><dt>&#21457;&#36865;&#38388;&#38548;</dt><dd>{{ detailTask.intervalSeconds ?? 5 }} &#31186;</dd></div>
              <div><dt>&#21019;&#24314;&#26102;&#38388;</dt><dd>{{ formatDate(detailTask.createdAt) }}</dd></div>
              <div><dt>&#26368;&#36817;&#26356;&#26032;</dt><dd>{{ formatDate(detailTask.updatedAt) }}</dd></div>
            </dl>
          </section>
          <section class="recipient-section">
            <div class="recipient-heading"><strong>&#30446;&#26631;&#29992;&#25143;&#21457;&#36865;&#29366;&#24577;</strong><span>{{ counts(detailTask).sent }} &#24050;&#21457;&#36865; / &#20849; {{ detailTask.recipients.length }} &#20301;</span></div>
            <div class="recipient-table">
              <div v-for="recipient in detailTask.recipients" :key="recipient.username" class="recipient-row">
                <span class="recipient-person"><strong>{{ recipient.name }}</strong><small>{{ recipient.username }}</small></span>
                <span class="recipient-state" :class="recipient.uncertain ? 'recipient-uncertain' : 'recipient-' + recipient.status">{{ recipientName(recipient.status, recipient.uncertain) }}</span>
                <span class="recipient-note">{{ recipient.status === 'failed' && recipient.error ? recipient.error : (recipient.updatedAt ? formatDate(recipient.updatedAt) : '&#8212;') }}<small v-if="recipient.status === 'failed' && recipient.error && recipient.updatedAt">{{ formatDate(recipient.updatedAt) }}</small></span>
              </div>
            </div>
          </section>
          <p v-if="detailTask.error" class="task-error-detail">{{ detailTask.error }}</p>
        </div>
      </section>
    </div>

    <div v-if="modalOpen" class="modal-backdrop" @click.self="modalOpen = false">
      <section class="task-modal" role="dialog" aria-modal="true" :aria-label="editingId ? '编辑群发任务' : '新建群发任务'">
        <header class="modal-header"><div><div class="eyebrow">TASK DETAILS</div><h2>{{ editingId ? '编辑任务' : '新建群发任务' }}</h2></div><button class="icon-close" aria-label="关闭" @click="modalOpen = false">×</button></header>
        <form class="task-form" @submit.prevent="saveTask">
          <label class="field-label">任务名称<input v-model="form.title" maxlength="80" required placeholder="例如：周末活动通知" /></label>
          <label class="field-label">群发内容<textarea v-model="form.content" maxlength="4000" required rows="5" placeholder="输入要发送的文本内容" /><small>{{ form.content.length }} / 4000 · 可使用 &#123;&#123;昵称&#125;&#125; 插入联系人名称</small></label>
          <label class="field-label">发送时间<input v-model="form.scheduledAt" type="datetime-local" required /></label>
          <label class="field-label">发送间隔（秒）
            <input v-model.number="form.intervalSeconds" type="number" min="1" max="3600" step="1" required />
            <small>每位联系人执行结束后等待此时长，再发送下一位；支持 1–3600 秒，默认 5 秒。</small>
          </label>
          <div class="field-label contact-field">
            <div class="contact-field-heading"><span>选择联系人</span><strong>{{ selectedUsernames.length }} 位已选</strong></div>
            <label class="task-search"><span aria-hidden="true">⌕</span><input v-model="contactQuery" placeholder="搜索昵称或微信号" /></label>
            <div class="contact-selection-actions">
              <label class="contact-select-all">
                <input type="checkbox" :checked="allVisibleSelected" :indeterminate="selectedVisibleCount > 0 && !allVisibleSelected" :disabled="contactsLoading || !visibleContacts.length" @change="toggleAllVisible" />
                <span>{{ contactQuery.trim() ? '全选搜索结果' : '全选联系人' }}（{{ visibleContacts.length }}）</span>
              </label>
              <button type="button" class="text-action" :disabled="!selectedUsernames.length" @click="selectedUsernames = []">清空选择</button>
            </div>
            <div class="task-contact-list">
              <label v-for="contact in visibleContacts" :key="contact.username" class="task-contact-option">
                <input type="checkbox" :checked="selectedUsernames.includes(contact.username)" @change="toggleContact(contact.username)" />
                <span class="avatar task-avatar">{{ (contact.name || '?').slice(0, 1) }}</span>
                <span class="task-contact-copy"><strong>{{ contact.name }}</strong><small>{{ contact.username }}</small></span>
              </label>
              <div v-if="!visibleContacts.length" class="task-contact-empty">{{ contactsLoading ? '正在读取微信通讯录...' : (contactDirectory.length ? '没有匹配联系人' : '通讯录为空或读取失败，请检查本机微信连接') }}</div>
            </div>
          </div>
          <div class="form-footer"><span class="form-hint">保存后为草稿，不会自动发送；启动任务后按设定时间执行。</span><button type="button" class="secondary-button" @click="modalOpen = false">取消</button><button type="submit" class="primary-button" :disabled="saving || !selectedUsernames.length">{{ saving ? '保存中...' : '保存为草稿' }}</button></div>
        </form>
      </section>
    </div>
  </div>
</template>
