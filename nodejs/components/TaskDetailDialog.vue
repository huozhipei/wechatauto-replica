<script setup lang="ts">
import type { MassRecipient, MassTask } from '~/types/wechat'

type RecipientFilter = 'all' | 'sent' | 'pending' | 'failed'

const props = defineProps<{
  modelValue: boolean
  task: MassTask | null
  canStart: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  start: [task: MassTask]
  pause: [task: MassTask]
  edit: [task: MassTask]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const recipientQuery = ref('')
const recipientFilter = ref<RecipientFilter>('all')
const currentPage = ref(1)
const pageSize = 20

const summary = computed(() => (props.task ? getTaskCounts(props.task) : null))

const progressPercent = computed(() => {
  if (!summary.value || !summary.value.total) return 0
  return Math.round((summary.value.sent / summary.value.total) * 100)
})

const recipientTabs = computed<Array<{ value: RecipientFilter; label: string; count: number }>>(() => {
  const counts = summary.value
  if (!counts) return []
  return [
    { value: 'all', label: '全部', count: counts.total },
    { value: 'sent', label: '已发送', count: counts.sent },
    { value: 'pending', label: '待发送', count: counts.pending + counts.running },
    { value: 'failed', label: '失败/待核实', count: counts.failed }
  ]
})

const filteredRecipients = computed<MassRecipient[]>(() => {
  if (!props.task) return []
  const keyword = recipientQuery.value.trim().toLowerCase()
  return props.task.recipients.filter((item) => {
    if (recipientFilter.value === 'sent' && item.status !== 'sent') return false
    if (recipientFilter.value === 'pending' && item.status !== 'pending' && item.status !== 'running') return false
    if (recipientFilter.value === 'failed' && item.status !== 'failed') return false
    if (!keyword) return true
    return `${item.name} ${item.username} ${item.error || ''}`.toLowerCase().includes(keyword)
  })
})

const pagedRecipients = computed(() => {
  const start = (currentPage.value - 1) * pageSize
  return filteredRecipients.value.slice(start, start + pageSize)
})

const showStartAction = computed(() =>
  Boolean(props.task && (props.task.status === 'draft' || props.task.status === 'paused' || props.task.status === 'failed'))
)

const showPauseAction = computed(() =>
  Boolean(props.task && (props.task.status === 'scheduled' || props.task.status === 'running'))
)

const showEditAction = computed(() => Boolean(props.task && props.task.status !== 'running'))

function recipientResultText(row: MassRecipient) {
  if (row.status === 'failed' && row.error) return row.error
  if (row.updatedAt) return formatDateTime(row.updatedAt)
  return '—'
}

watch([recipientQuery, recipientFilter, () => props.task?.id], () => {
  currentPage.value = 1
})

watch(visible, (open) => {
  if (!open) {
    recipientQuery.value = ''
    recipientFilter.value = 'all'
    currentPage.value = 1
  }
})
</script>

<template>
  <el-dialog
    v-model="visible"
    width="min(880px, calc(100vw - 24px))"
    top="5vh"
    destroy-on-close
    class="task-detail-dialog"
  >
    <template #header>
      <div class="detail-dialog-header">
        <div class="detail-title-wrap">
          <h2 class="detail-dialog-title">{{ task?.title || '任务详情' }}</h2>
          <StatusBadge
            v-if="task"
            :tone="taskStatusTone(task.status)"
            :label="taskStatusLabel(task.status)"
            :pulse="task.status === 'running'"
            size="sm"
          />
        </div>
        <div v-if="task" class="detail-header-actions">
          <el-tooltip
            v-if="showStartAction"
            :disabled="canStart"
            content="请先在本机登录微信客户端"
            placement="bottom"
          >
            <span>
              <el-button
                size="small"
                type="primary"
                :disabled="!canStart"
                @click="emit('start', task)"
              >
                <AppIcon name="play" :size="13" />
                <span class="btn-gap">{{ task.status === 'draft' ? '启动任务' : '继续发送' }}</span>
              </el-button>
            </span>
          </el-tooltip>
          <el-button
            v-if="showPauseAction"
            size="small"
            type="warning"
            plain
            @click="emit('pause', task)"
          >
            <AppIcon name="pause" :size="13" />
            <span class="btn-gap">暂停</span>
          </el-button>
          <el-button
            v-if="showEditAction"
            size="small"
            @click="emit('edit', task)"
          >
            <AppIcon name="edit" :size="13" />
            <span class="btn-gap">编辑</span>
          </el-button>
        </div>
      </div>
    </template>

    <div v-if="task && summary" class="detail-body">
      <el-alert
        v-if="task.error"
        :title="task.error"
        type="error"
        show-icon
        :closable="false"
      />

      <!-- Top Summary Grid -->
      <section class="detail-summary-grid">
        <div class="detail-content-box">
          <div class="section-caption">发送内容</div>
          <p class="detail-content-text">{{ task.content }}</p>
        </div>

        <div class="detail-meta-box">
          <div class="section-caption">执行信息</div>
          <div class="detail-progress-block">
            <div class="detail-progress-head">
              <span class="detail-progress-label">完成进度</span>
              <strong class="tabular-nums">{{ summary.sent }} / {{ summary.total }}（{{ progressPercent }}%）</strong>
            </div>
            <el-progress
              :percentage="progressPercent"
              :stroke-width="6"
              :show-text="false"
              :status="summary.failed > 0 && task.status === 'failed' ? 'exception' : progressPercent === 100 ? 'success' : undefined"
            />
            <div class="detail-progress-sub tabular-nums">
              <span>待发 {{ summary.pending + summary.running }}</span>
              <span v-if="summary.failed > 0" class="text-danger">失败 {{ summary.failed }}</span>
              <span v-if="summary.uncertain > 0" class="text-warning">结果待核实 {{ summary.uncertain }}</span>
            </div>
          </div>

          <dl class="detail-meta-grid">
            <div>
              <dt>计划发送</dt>
              <dd class="tabular-nums">{{ formatDateTime(task.scheduledAt) }}</dd>
            </div>
            <div>
              <dt>发送间隔</dt>
              <dd class="tabular-nums">{{ task.intervalSeconds ?? 5 }} 秒 / 位</dd>
            </div>
            <div>
              <dt>创建时间</dt>
              <dd class="tabular-nums">{{ formatDateTime(task.createdAt) }}</dd>
            </div>
            <div>
              <dt>最近更新</dt>
              <dd class="tabular-nums">{{ formatDateTime(task.updatedAt) }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- Recipients Section -->
      <section class="recipients-section">
        <div class="recipients-toolbar">
          <div class="recipients-tabs" role="tablist" aria-label="收件人状态筛选">
            <button
              v-for="tab in recipientTabs"
              :key="tab.value"
              type="button"
              role="tab"
              class="recipient-tab"
              :class="{ 'is-active': recipientFilter === tab.value }"
              :aria-selected="recipientFilter === tab.value"
              @click="recipientFilter = tab.value"
            >
              <span>{{ tab.label }}</span>
              <span class="recipient-tab-count tabular-nums">{{ tab.count }}</span>
            </button>
          </div>

          <el-input
            v-model="recipientQuery"
            placeholder="搜索联系人、微信号或错误原因"
            clearable
            size="small"
            class="recipient-search"
          >
            <template #prefix>
              <AppIcon name="search" :size="14" />
            </template>
          </el-input>
        </div>

        <div class="recipients-table-wrap">
          <el-table
            v-if="pagedRecipients.length"
            :data="pagedRecipients"
            row-key="username"
            max-height="360"
            class="recipients-table"
          >
            <el-table-column label="联系人" min-width="210">
              <template #default="{ row }">
                <div class="recipient-person-cell">
                  <UserAvatar :name="row.name" :seed="row.username" size="sm" />
                  <div class="recipient-person-copy">
                    <strong class="recipient-name">{{ row.name }}</strong>
                    <span class="recipient-username mono-text">{{ row.username }}</span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="状态" width="124">
              <template #default="{ row }">
                <StatusBadge
                  :tone="recipientStatusTone(row.status, row.uncertain)"
                  :label="recipientStatusLabel(row.status, row.uncertain)"
                  :pulse="row.status === 'running'"
                  size="sm"
                />
              </template>
            </el-table-column>

            <el-table-column label="结果与时间" min-width="220">
              <template #default="{ row }">
                <div class="recipient-result-cell">
                  <span :class="{ 'text-danger': row.status === 'failed' && !row.uncertain, 'text-warning': row.uncertain }">
                    {{ recipientResultText(row as MassRecipient) }}
                  </span>
                  <small v-if="row.status === 'failed' && row.error && row.updatedAt" class="recipient-time tabular-nums">
                    {{ formatDateTime(row.updatedAt) }}
                  </small>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <EmptyState
            v-else
            icon="users"
            title="没有匹配的收件人记录"
            description="尝试更换筛选状态或清空搜索关键词。"
            compact
          >
            <template #action>
              <el-button size="small" @click="recipientFilter = 'all'; recipientQuery = ''">
                查看全部收件人
              </el-button>
            </template>
          </EmptyState>
        </div>

        <div v-if="filteredRecipients.length > pageSize" class="recipients-pagination">
          <span class="pagination-summary tabular-nums">
            共 {{ filteredRecipients.length }} 位匹配收件人
          </span>
          <el-pagination
            v-model:current-page="currentPage"
            :page-size="pageSize"
            :total="filteredRecipients.length"
            layout="prev, pager, next"
            size="small"
            background
          />
        </div>
      </section>
    </div>
  </el-dialog>
</template>

<style scoped>
.detail-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-right: var(--space-6);
  flex-wrap: wrap;
}

.detail-title-wrap {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.detail-dialog-title {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.detail-header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.btn-gap {
  margin-left: 5px;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.detail-summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(260px, 1fr);
  gap: var(--space-4);
}

.detail-content-box,
.detail-meta-box {
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-bg-subtle);
  border: 1px solid var(--color-border-subtle);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.section-caption {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-tertiary);
}

.detail-content-text {
  font-size: var(--text-base);
  line-height: var(--leading-relaxed);
  color: var(--color-text-primary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 220px;
  overflow-y: auto;
}

.detail-progress-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border-subtle);
}

.detail-progress-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-xs);
}

.detail-progress-label {
  color: var(--color-text-secondary);
}

.detail-progress-sub {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.detail-meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.detail-meta-grid dt {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  margin-bottom: 2px;
}

.detail-meta-grid dd {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.recipients-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.recipients-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.recipients-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-muted);
  flex-wrap: wrap;
}

.recipient-tab {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard);
}

.recipient-tab:hover {
  color: var(--color-text-primary);
}

.recipient-tab.is-active {
  background: var(--color-bg-surface);
  color: var(--color-text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}

.recipient-tab-count {
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.recipient-tab.is-active .recipient-tab-count {
  color: var(--color-primary);
}

.recipient-search {
  width: 240px;
}

.recipients-table-wrap {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-bg-surface);
}

.recipient-person-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.recipient-person-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.recipient-name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recipient-username {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recipient-result-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  overflow-wrap: anywhere;
}

.recipient-time {
  color: var(--color-text-tertiary);
  font-size: 11px;
}

.text-danger {
  color: var(--color-danger);
}

.text-warning {
  color: var(--color-warning);
}

.recipients-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.pagination-summary {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

@media (max-width: 720px) {
  .detail-summary-grid {
    grid-template-columns: 1fr;
  }

  .recipient-search {
    width: 100%;
  }
}
</style>
