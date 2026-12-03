<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import type { DirectoryContact, MassTask } from '~/types/wechat'

useHead({ title: '群发助手' })

type TaskFilter = 'all' | 'active' | 'draft' | 'paused' | 'completed' | 'failed'
type TaskSort = 'created_desc' | 'scheduled_desc' | 'updated_desc'

const monitor = reactive(useMonitorStore())
const tasks = ref<MassTask[]>([])
const contactDirectory = ref<DirectoryContact[]>([])
const contactsLoading = ref(false)
const contactsError = ref('')
const loading = ref(true)
const refreshing = ref(false)
const errorText = ref('')
const busyTaskId = ref('')

const query = ref('')
const statusFilter = ref<TaskFilter>('all')
const sortBy = ref<TaskSort>('created_desc')
const currentPage = ref(1)
const pageSize = ref(10)

const detailTaskId = ref('')
const detailDialogOpen = ref(false)
const formDialogOpen = ref(false)
const editingTask = ref<MassTask | null>(null)

let contactGeneration = 0
let poller: ReturnType<typeof setInterval> | undefined

const wechatLoggedIn = computed(() => monitor.wechat?.status === 'logged_in')
const detailTask = computed(() => tasks.value.find((task) => task.id === detailTaskId.value) || null)

const statusCounts = computed(() => {
  const counts = { all: tasks.value.length, active: 0, draft: 0, paused: 0, completed: 0, failed: 0 }
  for (const task of tasks.value) {
    if (task.status === 'running' || task.status === 'scheduled') counts.active += 1
    else if (task.status === 'draft') counts.draft += 1
    else if (task.status === 'paused') counts.paused += 1
    else if (task.status === 'completed') counts.completed += 1
    else if (task.status === 'failed') counts.failed += 1
  }
  return counts
})

const filterTabs = computed<Array<{ value: TaskFilter; label: string; count: number }>>(() => [
  { value: 'all', label: '全部', count: statusCounts.value.all },
  { value: 'active', label: '待发/执行中', count: statusCounts.value.active },
  { value: 'draft', label: '草稿', count: statusCounts.value.draft },
  { value: 'paused', label: '已暂停', count: statusCounts.value.paused },
  { value: 'completed', label: '已完成', count: statusCounts.value.completed },
  { value: 'failed', label: '有失败', count: statusCounts.value.failed }
])

const filteredTasks = computed(() => {
  const keyword = query.value.trim().toLocaleLowerCase()
  const matched = tasks.value.filter((task) => {
    if (statusFilter.value === 'active' && task.status !== 'scheduled' && task.status !== 'running') return false
    if (statusFilter.value === 'draft' && task.status !== 'draft') return false
    if (statusFilter.value === 'paused' && task.status !== 'paused') return false
    if (statusFilter.value === 'completed' && task.status !== 'completed') return false
    if (statusFilter.value === 'failed' && task.status !== 'failed') return false
    if (!keyword) return true
    return `${task.title} ${task.content}`.toLocaleLowerCase().includes(keyword)
  })

  return [...matched].sort((a, b) => {
    if (sortBy.value === 'scheduled_desc') return b.scheduledAt.localeCompare(a.scheduledAt)
    if (sortBy.value === 'updated_desc') return b.updatedAt.localeCompare(a.updatedAt)
    return b.createdAt.localeCompare(a.createdAt)
  })
})

const pagedTasks = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredTasks.value.slice(start, start + pageSize.value)
})

const hasActiveFilter = computed(() => Boolean(query.value.trim()) || statusFilter.value !== 'all')

function progressPercent(task: MassTask) {
  if (!task.recipients.length) return 0
  return Math.round((getTaskCounts(task).sent / task.recipients.length) * 100)
}

function canStartTask(task: MassTask) {
  return task.status === 'draft' || task.status === 'paused' || task.status === 'failed'
}

function canPauseTask(task: MassTask) {
  return task.status === 'scheduled' || task.status === 'running'
}

async function refresh(manual = false) {
  if (manual) refreshing.value = true
  try {
    tasks.value = await $fetch<MassTask[]>('/api/mass-tasks')
    errorText.value = ''
  } catch (error: any) {
    errorText.value = extractErrorMessage(error, '无法加载群发任务列表')
  } finally {
    loading.value = false
    if (manual) refreshing.value = false
  }
}

async function loadContacts() {
  const generation = ++contactGeneration
  contactsLoading.value = true
  contactsError.value = ''
  try {
    const contacts = await $fetch<DirectoryContact[]>('/api/mass-contacts')
    if (generation === contactGeneration) {
      contactDirectory.value = contacts
    }
  } catch (error: any) {
    if (generation === contactGeneration) {
      contactsError.value = extractErrorMessage(error, '无法读取本机微信通讯录')
    }
  } finally {
    if (generation === contactGeneration) contactsLoading.value = false
  }
}

function openCreate() {
  editingTask.value = null
  formDialogOpen.value = true
  if (wechatLoggedIn.value && !contactDirectory.value.length && !contactsLoading.value) {
    void loadContacts()
  }
}

function openEdit(task: MassTask) {
  detailDialogOpen.value = false
  editingTask.value = task
  formDialogOpen.value = true
  if (wechatLoggedIn.value && !contactDirectory.value.length && !contactsLoading.value) {
    void loadContacts()
  }
}

function openTaskDetails(task: MassTask) {
  detailTaskId.value = task.id
  detailDialogOpen.value = true
}

function resetFilters() {
  query.value = ''
  statusFilter.value = 'all'
}

async function startTask(task: MassTask) {
  const when = formatDateTime(task.scheduledAt)
  const uncertain = task.recipients.some((recipient) => recipient.uncertain)
  const warning = uncertain ? '\n注意：有收件人的发送结果尚未确认，继续可能造成重复发送。' : ''
  try {
    await ElMessageBox.confirm(
      `确认启动「${task.title}」？共 ${task.recipients.length} 位联系人，计划时间 ${when}，每位发送结束后间隔 ${task.intervalSeconds ?? 5} 秒。${warning}`,
      task.status === 'draft' ? '确认启动任务' : '确认继续任务',
      {
        confirmButtonText: task.status === 'draft' ? '启动任务' : '继续发送',
        cancelButtonText: '取消',
        type: uncertain ? 'warning' : 'info'
      }
    )
  } catch {
    return
  }

  busyTaskId.value = task.id
  try {
    await $fetch(`/api/mass-tasks/${task.id}/start`, { method: 'POST' })
    ElMessage.success(task.status === 'draft' ? '任务已加入计划队列' : '任务已恢复发送')
    await refresh()
  } catch (error: any) {
    errorText.value = extractErrorMessage(error, '无法启动任务')
  } finally {
    busyTaskId.value = ''
  }
}

async function pauseTask(task: MassTask) {
  busyTaskId.value = task.id
  try {
    await $fetch(`/api/mass-tasks/${task.id}/pause`, { method: 'POST' })
    ElMessage.info('任务已暂停，剩余目标已保留')
    await refresh()
  } catch (error: any) {
    errorText.value = extractErrorMessage(error, '无法暂停任务')
  } finally {
    busyTaskId.value = ''
  }
}

async function removeTask(task: MassTask) {
  try {
    await ElMessageBox.confirm(
      `确定删除任务「${task.title}」？删除后发送记录将一并移除，此操作无法撤销。`,
      '确认删除任务',
      {
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    )
  } catch {
    return
  }

  busyTaskId.value = task.id
  try {
    await $fetch(`/api/mass-tasks/${task.id}`, { method: 'DELETE' })
    if (detailTaskId.value === task.id) detailDialogOpen.value = false
    ElMessage.success('任务已删除')
    await refresh()
  } catch (error: any) {
    errorText.value = extractErrorMessage(error, '无法删除任务')
  } finally {
    busyTaskId.value = ''
  }
}

watch([query, statusFilter, sortBy], () => {
  currentPage.value = 1
})

watch(
  () => filteredTasks.value.length,
  (total) => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize.value))
    if (currentPage.value > maxPage) currentPage.value = maxPage
  }
)

watch(
  () => monitor.wechat?.session,
  (session) => {
    contactGeneration += 1
    contactDirectory.value = []
    contactsLoading.value = false
    contactsError.value = ''
    if (session) void loadContacts()
  },
  { immediate: true }
)

onMounted(() => {
  void refresh()
  poller = setInterval(() => {
    void refresh()
  }, 2000)
})

onBeforeUnmount(() => {
  if (poller) clearInterval(poller)
})
</script>

<template>
  <div class="mass-page">
    <PageHeader
      title="群发助手"
      description="创建并管理微信定时群发任务，支持按间隔逐位发送与暂停续传"
    >
      <template #badge>
        <span class="header-count-pill tabular-nums">{{ tasks.length }} 个任务</span>
      </template>
      <template #actions>
        <el-button :loading="refreshing" @click="refresh(true)">
          <AppIcon v-if="!refreshing" name="refresh" :size="15" />
          <span class="btn-gap">刷新</span>
        </el-button>
        <el-button type="primary" @click="openCreate">
          <AppIcon name="plus" :size="15" />
          <span class="btn-gap">新建任务</span>
        </el-button>
      </template>
    </PageHeader>

    <div class="mass-content">
      <!-- Filter & Search Bar -->
      <section class="toolbar-bar" aria-label="筛选与搜索">
        <div class="status-filter-tabs" role="tablist" aria-label="按任务状态筛选">
          <button
            v-for="tab in filterTabs"
            :key="tab.value"
            type="button"
            role="tab"
            class="status-tab"
            :class="{ 'is-active': statusFilter === tab.value }"
            :aria-selected="statusFilter === tab.value"
            @click="statusFilter = tab.value"
          >
            <span>{{ tab.label }}</span>
            <span class="status-tab-count tabular-nums">{{ tab.count }}</span>
          </button>
        </div>

        <div class="toolbar-controls">
          <el-input
            v-model="query"
            placeholder="搜索任务名称或内容"
            clearable
            class="search-input"
            aria-label="搜索任务"
          >
            <template #prefix>
              <AppIcon name="search" :size="15" />
            </template>
          </el-input>

          <el-select v-model="sortBy" class="sort-select" aria-label="排序方式">
            <el-option value="created_desc" label="按创建时间" />
            <el-option value="scheduled_desc" label="按计划时间" />
            <el-option value="updated_desc" label="按最近更新" />
          </el-select>
        </div>
      </section>

      <el-alert
        v-if="errorText"
        :title="errorText"
        type="error"
        show-icon
        closable
        @close="errorText = ''"
      />

      <!-- Loading State -->
      <section v-if="loading" class="surface-box skeleton-box">
        <el-skeleton :rows="6" animated />
      </section>

      <!-- Empty State -->
      <section v-else-if="!filteredTasks.length" class="surface-box">
        <EmptyState
          icon="send"
          :title="hasActiveFilter ? '没有匹配的群发任务' : '还没有群发任务'"
          :description="
            hasActiveFilter
              ? '当前筛选条件下没有结果，可以清空搜索词或切回全部状态。'
              : '创建任务后会先保存为草稿，核对目标和内容后再手动启动发送。'
          "
        >
          <template #action>
            <el-button v-if="hasActiveFilter" @click="resetFilters">重置筛选</el-button>
            <el-button v-else type="primary" @click="openCreate">
              <AppIcon name="plus" :size="15" />
              <span class="btn-gap">新建任务</span>
            </el-button>
          </template>
        </EmptyState>
      </section>

      <!-- Data Area: Desktop Table + Mobile Cards -->
      <section v-else class="surface-box data-surface">
        <!-- Desktop Table -->
        <div class="desktop-table-wrap">
          <el-table :data="pagedTasks" row-key="id" class="tasks-table">
            <el-table-column label="任务内容" min-width="260">
              <template #default="{ row }">
                <div class="task-info-cell">
                  <button
                    type="button"
                    class="task-title-link"
                    @click="openTaskDetails(row as MassTask)"
                  >
                    {{ row.title }}
                  </button>
                  <p class="task-preview">{{ row.content }}</p>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="发送进度" min-width="210">
              <template #default="{ row }">
                <div class="progress-cell">
                  <div class="progress-bar-row">
                    <el-progress
                      :percentage="progressPercent(row as MassTask)"
                      :stroke-width="6"
                      :show-text="false"
                      :status="
                        getTaskCounts(row as MassTask).failed > 0 && row.status === 'failed'
                          ? 'exception'
                          : progressPercent(row as MassTask) === 100
                            ? 'success'
                            : undefined
                      "
                      class="progress-bar"
                    />
                    <span class="progress-percent tabular-nums">{{ progressPercent(row as MassTask) }}%</span>
                  </div>
                  <div class="progress-meta tabular-nums">
                    <span>{{ getTaskCounts(row as MassTask).sent }} / {{ row.recipients.length }} 位</span>
                    <span v-if="getTaskCounts(row as MassTask).failed > 0" class="meta-danger">
                      · {{ getTaskCounts(row as MassTask).failed }} 失败
                    </span>
                    <span v-if="getTaskCounts(row as MassTask).uncertain > 0" class="meta-warning">
                      · {{ getTaskCounts(row as MassTask).uncertain }} 待核实
                    </span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="计划时间" min-width="168">
              <template #default="{ row }">
                <div class="schedule-cell tabular-nums">
                  <span class="schedule-date">{{ formatDateTime(row.scheduledAt) }}</span>
                  <span class="schedule-interval">间隔 {{ row.intervalSeconds ?? 5 }} 秒 / 位</span>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="状态" width="114">
              <template #default="{ row }">
                <StatusBadge
                  :tone="taskStatusTone(row.status)"
                  :label="taskStatusLabel(row.status)"
                  :pulse="row.status === 'running'"
                  size="sm"
                />
              </template>
            </el-table-column>

            <el-table-column label="操作" width="240" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-tooltip
                    v-if="canStartTask(row as MassTask)"
                    :disabled="wechatLoggedIn"
                    content="请先在本机登录微信客户端"
                    placement="top"
                  >
                    <span>
                      <el-button
                        link
                        type="primary"
                        :disabled="!wechatLoggedIn || busyTaskId === row.id"
                        @click="startTask(row as MassTask)"
                      >
                        {{ row.status === 'draft' ? '启动' : '继续' }}
                      </el-button>
                    </span>
                  </el-tooltip>

                  <el-button
                    v-if="canPauseTask(row as MassTask)"
                    link
                    type="warning"
                    :disabled="busyTaskId === row.id"
                    @click="pauseTask(row as MassTask)"
                  >
                    暂停
                  </el-button>

                  <el-button link @click="openTaskDetails(row as MassTask)">详情</el-button>

                  <el-button
                    v-if="row.status !== 'running'"
                    link
                    @click="openEdit(row as MassTask)"
                  >
                    编辑
                  </el-button>

                  <el-button
                    v-if="row.status !== 'running'"
                    link
                    type="danger"
                    :disabled="busyTaskId === row.id"
                    @click="removeTask(row as MassTask)"
                  >
                    删除
                  </el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- Mobile Card List -->
        <div class="mobile-cards-wrap">
          <article v-for="task in pagedTasks" :key="task.id" class="mobile-task-card">
            <div class="mobile-card-head">
              <button type="button" class="task-title-link" @click="openTaskDetails(task)">
                {{ task.title }}
              </button>
              <StatusBadge
                :tone="taskStatusTone(task.status)"
                :label="taskStatusLabel(task.status)"
                :pulse="task.status === 'running'"
                size="sm"
              />
            </div>

            <p class="mobile-card-preview">{{ task.content }}</p>

            <div class="mobile-card-progress">
              <div class="progress-bar-row">
                <el-progress
                  :percentage="progressPercent(task)"
                  :stroke-width="6"
                  :show-text="false"
                  :status="
                    getTaskCounts(task).failed > 0 && task.status === 'failed'
                      ? 'exception'
                      : progressPercent(task) === 100
                        ? 'success'
                        : undefined
                  "
                  class="progress-bar"
                />
                <span class="progress-percent tabular-nums">{{ progressPercent(task) }}%</span>
              </div>
              <div class="progress-meta tabular-nums">
                <span>{{ getTaskCounts(task).sent }} / {{ task.recipients.length }} 位</span>
                <span v-if="getTaskCounts(task).failed > 0" class="meta-danger">
                  · {{ getTaskCounts(task).failed }} 失败
                </span>
                <span v-if="getTaskCounts(task).uncertain > 0" class="meta-warning">
                  · {{ getTaskCounts(task).uncertain }} 待核实
                </span>
              </div>
            </div>

            <div class="mobile-card-meta tabular-nums">
              <span>计划：{{ formatDateTime(task.scheduledAt) }}</span>
              <span>间隔：{{ task.intervalSeconds ?? 5 }} 秒</span>
            </div>

            <div class="mobile-card-actions">
              <el-button
                v-if="canStartTask(task)"
                size="small"
                type="primary"
                plain
                :disabled="!wechatLoggedIn || busyTaskId === task.id"
                @click="startTask(task)"
              >
                {{ task.status === 'draft' ? '启动' : '继续' }}
              </el-button>
              <el-button
                v-if="canPauseTask(task)"
                size="small"
                type="warning"
                plain
                :disabled="busyTaskId === task.id"
                @click="pauseTask(task)"
              >
                暂停
              </el-button>
              <el-button size="small" @click="openTaskDetails(task)">详情</el-button>
              <el-button v-if="task.status !== 'running'" size="small" @click="openEdit(task)">编辑</el-button>
              <el-button
                v-if="task.status !== 'running'"
                size="small"
                type="danger"
                plain
                :disabled="busyTaskId === task.id"
                @click="removeTask(task)"
              >
                删除
              </el-button>
            </div>
          </article>
        </div>

        <!-- Pagination Footer -->
        <div v-if="filteredTasks.length > pageSize" class="table-footer">
          <span class="table-footer-summary tabular-nums">
            共 {{ filteredTasks.length }} 个任务
          </span>
          <el-pagination
            v-model:current-page="currentPage"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50]"
            :total="filteredTasks.length"
            layout="sizes, prev, pager, next"
            size="small"
            background
          />
        </div>
      </section>
    </div>

    <TaskDetailDialog
      v-model="detailDialogOpen"
      :task="detailTask"
      :can-start="wechatLoggedIn"
      @start="startTask"
      @pause="pauseTask"
      @edit="openEdit"
    />

    <TaskFormDialog
      v-model="formDialogOpen"
      :editing-task="editingTask"
      :contacts="contactDirectory"
      :contacts-loading="contactsLoading"
      :contacts-error="contactsError"
      :wechat-logged-in="wechatLoggedIn"
      @saved="refresh()"
      @reload-contacts="loadContacts()"
    />
  </div>
</template>

<style scoped>
.mass-page {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.header-count-pill {
  height: 24px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-full);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.btn-gap {
  margin-left: 6px;
}

.mass-content {
  width: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  padding: var(--space-5) var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* Filter Toolbar */
.toolbar-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.status-filter-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border-subtle);
  overflow-x: auto;
  max-width: 100%;
}

.status-tab {
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 500;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard);
}

.status-tab:hover {
  color: var(--color-text-primary);
}

.status-tab.is-active {
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}

.status-tab-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.status-tab.is-active .status-tab-count {
  color: var(--color-primary);
}

.toolbar-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.search-input {
  width: 248px;
}

.sort-select {
  width: 136px;
}

/* Main Content Surface */
.surface-box {
  background: var(--color-bg-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-xs);
}

.skeleton-box {
  padding: var(--space-6);
}

/* Table Cells */
.task-info-cell {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.task-title-link {
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
  transition: color var(--duration-fast) var(--ease-standard);
}

.task-title-link:hover {
  color: var(--color-primary);
}

.task-preview {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.progress-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.progress-bar-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.progress-bar {
  flex: 1;
}

.progress-percent {
  width: 36px;
  text-align: right;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.progress-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.meta-danger {
  color: var(--color-danger);
  font-weight: 500;
}

.meta-warning {
  color: var(--color-warning);
  font-weight: 500;
}

.schedule-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.schedule-date {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
}

.schedule-interval {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* Mobile Card View (hidden on desktop) */
.mobile-cards-wrap {
  display: none;
}

.mobile-task-card {
  padding: var(--space-4);
  border-bottom: 1px solid var(--color-border-subtle);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.mobile-task-card:last-child {
  border-bottom: 0;
}

.mobile-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.mobile-card-preview {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: var(--leading-normal);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.mobile-card-progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mobile-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.mobile-card-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border-subtle);
}

.mobile-card-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* Pagination Footer */
.table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--color-border-subtle);
  background: var(--color-bg-subtle);
}

.table-footer-summary {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

@media (max-width: 760px) {
  .mass-content {
    padding: var(--space-4);
  }

  .toolbar-controls {
    width: 100%;
  }

  .search-input {
    flex: 1;
    min-width: 0;
    width: auto;
  }

  .sort-select {
    width: 124px;
  }

  .desktop-table-wrap {
    display: none;
  }

  .mobile-cards-wrap {
    display: flex;
    flex-direction: column;
  }
}
</style>
