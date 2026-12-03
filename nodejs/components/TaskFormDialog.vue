<script setup lang="ts">
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import type { DirectoryContact, MassTask } from '~/types/wechat'

const props = defineProps<{
  modelValue: boolean
  editingTask: MassTask | null
  contacts: DirectoryContact[]
  contactsLoading: boolean
  contactsError: string
  wechatLoggedIn: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
  'reload-contacts': []
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const formRef = ref<FormInstance>()
const saving = ref(false)
const submitError = ref('')
const contactQuery = ref('')
const recipientTouched = ref(false)

const form = reactive({
  title: '',
  content: '',
  scheduledAt: '',
  intervalSeconds: 5
})

const selectedUsernames = ref<string[]>([])

const isEditing = computed(() => Boolean(props.editingTask))

const rules: FormRules = {
  title: [
    { required: true, message: '请填写任务名称', trigger: 'blur' },
    { max: 80, message: '任务名称不超过 80 个字符', trigger: 'blur' }
  ],
  content: [
    { required: true, message: '请填写要发送的消息内容', trigger: 'blur' },
    { max: 4000, message: '消息内容不超过 4000 个字符', trigger: 'blur' }
  ],
  scheduledAt: [
    { required: true, message: '请选择计划发送时间', trigger: 'change' }
  ],
  intervalSeconds: [
    { required: true, message: '请设置发送间隔', trigger: 'change' },
    { type: 'number', min: 1, max: 3600, message: '间隔需在 1 至 3600 秒之间', trigger: 'change' }
  ]
}

const visibleContacts = computed(() => {
  const keyword = contactQuery.value.trim().toLocaleLowerCase()
  return props.contacts.filter(
    (item) =>
      !item.username.endsWith('@chatroom') &&
      (!keyword || `${item.name} ${item.username}`.toLocaleLowerCase().includes(keyword))
  )
})

const selectedVisibleCount = computed(() => {
  const selected = new Set(selectedUsernames.value)
  return visibleContacts.value.filter((contact) => selected.has(contact.username)).length
})

const allVisibleSelected = computed(
  () => visibleContacts.value.length > 0 && selectedVisibleCount.value === visibleContacts.value.length
)

const recipientError = computed(() =>
  recipientTouched.value && selectedUsernames.value.length === 0 ? '请至少选择 1 位发送联系人' : ''
)

const previewSample = computed(() => {
  if (!form.content.includes('{{昵称}}')) return ''
  const firstSelected = selectedUsernames.value[0]
  const contact = props.contacts.find((item) => item.username === firstSelected)
  const sampleName = contact?.name || '张三'
  return form.content.replaceAll('{{昵称}}', sampleName)
})

function localDateTime(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function setQuickSchedule(offsetMinutes: number) {
  form.scheduledAt = localDateTime(new Date(Date.now() + offsetMinutes * 60000))
}

function insertNicknamePlaceholder() {
  form.content = `${form.content}{{昵称}}`
}

function toggleAllVisible() {
  const visibleSet = new Set(visibleContacts.value.map((contact) => contact.username))
  selectedUsernames.value = allVisibleSelected.value
    ? selectedUsernames.value.filter((username) => !visibleSet.has(username))
    : [...new Set([...selectedUsernames.value, ...visibleSet])]
  recipientTouched.value = true
}

function resetForm() {
  submitError.value = ''
  contactQuery.value = ''
  recipientTouched.value = false
  if (props.editingTask) {
    form.title = props.editingTask.title
    form.content = props.editingTask.content
    form.scheduledAt = localDateTime(new Date(props.editingTask.scheduledAt))
    form.intervalSeconds = props.editingTask.intervalSeconds ?? 5
    selectedUsernames.value = props.editingTask.recipients
      .map((item) => item.username)
      .filter((username) => !username.endsWith('@chatroom'))
  } else {
    form.title = ''
    form.content = ''
    form.scheduledAt = localDateTime(new Date(Date.now() + 10 * 60000))
    form.intervalSeconds = 5
    selectedUsernames.value = []
  }
  nextTick(() => formRef.value?.clearValidate())
}

async function handleSubmit() {
  recipientTouched.value = true
  submitError.value = ''

  let valid = true
  try {
    await formRef.value?.validate()
  } catch {
    valid = false
  }
  if (!valid || !selectedUsernames.value.length) return

  saving.value = true
  try {
    const body = {
      title: form.title.trim(),
      content: form.content.trim(),
      scheduledAt: new Date(form.scheduledAt).toISOString(),
      intervalSeconds: Number(form.intervalSeconds),
      usernames: selectedUsernames.value
    }
    if (props.editingTask) {
      await $fetch(`/api/mass-tasks/${props.editingTask.id}`, { method: 'PATCH', body })
      ElMessage.success('任务修改已保存为草稿')
    } else {
      await $fetch('/api/mass-tasks', { method: 'POST', body })
      ElMessage.success('群发任务已保存为草稿')
    }
    visible.value = false
    emit('saved')
  } catch (error: any) {
    submitError.value = extractErrorMessage(error, '无法保存任务，请检查填写内容与微信登录状态')
  } finally {
    saving.value = false
  }
}

watch(visible, (open) => {
  if (open) resetForm()
})
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="isEditing ? '编辑群发任务' : '新建群发任务'"
    width="min(680px, calc(100vw - 24px))"
    top="4vh"
    destroy-on-close
    class="task-form-dialog"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="task-form"
      @submit.prevent="handleSubmit"
    >
      <el-form-item label="任务名称" prop="title">
        <el-input
          v-model="form.title"
          maxlength="80"
          show-word-limit
          placeholder="例如：周末活动通知"
        />
      </el-form-item>

      <el-form-item prop="content">
        <template #label>
          <div class="label-with-action">
            <span>群发内容</span>
            <el-button link type="primary" size="small" @click="insertNicknamePlaceholder">
              + 插入 &#123;&#123;昵称&#125;&#125;
            </el-button>
          </div>
        </template>
        <el-input
          v-model="form.content"
          type="textarea"
          maxlength="4000"
          show-word-limit
          :rows="4"
          placeholder="输入要发送的文本内容，可使用 {{昵称}} 自动替换为对应联系人名称"
        />
        <div v-if="previewSample" class="content-preview">
          <span class="content-preview-label">效果预览：</span>
          <span class="content-preview-text">{{ previewSample }}</span>
        </div>
      </el-form-item>

      <div class="form-row-two">
        <el-form-item prop="scheduledAt" class="form-col">
          <template #label>
            <div class="label-with-action">
              <span>计划发送时间</span>
              <div class="quick-presets">
                <button type="button" class="preset-btn" @click="setQuickSchedule(10)">10分钟后</button>
                <button type="button" class="preset-btn" @click="setQuickSchedule(30)">30分钟后</button>
                <button type="button" class="preset-btn" @click="setQuickSchedule(60)">1小时后</button>
              </div>
            </div>
          </template>
          <el-date-picker
            v-model="form.scheduledAt"
            type="datetime"
            format="YYYY-MM-DD HH:mm"
            value-format="YYYY-MM-DDTHH:mm"
            placeholder="选择发送时间"
            style="width: 100%"
          />
        </el-form-item>

        <el-form-item label="发送间隔（秒）" prop="intervalSeconds" class="form-col">
          <el-input-number
            v-model="form.intervalSeconds"
            :min="1"
            :max="3600"
            :step="1"
            controls-position="right"
            style="width: 100%"
          />
          <p class="field-help">每位发送结束后等待此时长，再发送下一位（1–3600 秒）。</p>
        </el-form-item>
      </div>

      <!-- Contact Picker Section -->
      <div class="contact-picker-block" :class="{ 'has-error': Boolean(recipientError) }">
        <div class="contact-picker-head">
          <div class="contact-picker-title">
            <span class="required-star" aria-hidden="true">*</span>
            <span>选择联系人</span>
            <span class="selected-counter tabular-nums">已选 {{ selectedUsernames.length }} 位</span>
          </div>
          <el-button
            link
            type="primary"
            size="small"
            :loading="contactsLoading"
            :disabled="!wechatLoggedIn"
            @click="emit('reload-contacts')"
          >
            <AppIcon v-if="!contactsLoading" name="refresh" :size="13" />
            <span class="btn-gap">刷新通讯录</span>
          </el-button>
        </div>

        <el-alert
          v-if="!wechatLoggedIn"
          title="微信桌面端未登录，暂无法加载本机通讯录。登录后可点击“刷新通讯录”。"
          type="warning"
          show-icon
          :closable="false"
          class="contact-picker-alert"
        />
        <el-alert
          v-else-if="contactsError"
          :title="contactsError"
          type="error"
          show-icon
          :closable="false"
          class="contact-picker-alert"
        />

        <div class="contact-picker-controls">
          <el-input
            v-model="contactQuery"
            placeholder="搜索联系人昵称或微信号（仅限个人联系人）"
            clearable
            size="small"
          >
            <template #prefix>
              <AppIcon name="search" :size="14" />
            </template>
          </el-input>

          <div class="contact-batch-bar">
            <el-checkbox
              :model-value="allVisibleSelected"
              :indeterminate="selectedVisibleCount > 0 && !allVisibleSelected"
              :disabled="contactsLoading || !visibleContacts.length"
              @change="toggleAllVisible"
            >
              {{ contactQuery.trim() ? '全选搜索结果' : '全选个人联系人' }}（{{ visibleContacts.length }}）
            </el-checkbox>
            <el-button
              link
              size="small"
              :disabled="!selectedUsernames.length"
              @click="selectedUsernames = []; recipientTouched = true"
            >
              清空已选
            </el-button>
          </div>
        </div>

        <div v-loading="contactsLoading" class="contact-list-box">
          <el-checkbox-group v-if="visibleContacts.length" v-model="selectedUsernames" class="contact-checkbox-list">
            <label
              v-for="contact in visibleContacts"
              :key="contact.username"
              class="contact-option"
              :class="{ 'is-checked': selectedUsernames.includes(contact.username) }"
            >
              <el-checkbox :value="contact.username" @change="recipientTouched = true" />
              <UserAvatar :name="contact.name" :seed="contact.username" size="sm" />
              <span class="contact-option-copy">
                <strong>{{ contact.name }}</strong>
                <small class="mono-text">{{ contact.username }}</small>
              </span>
            </label>
          </el-checkbox-group>

          <EmptyState
            v-else-if="!contactsLoading"
            icon="users"
            :title="contacts.length ? '没有匹配的联系人' : '暂无可选联系人'"
            :description="contacts.length ? '尝试清空或更换搜索关键词。' : '确认本机微信已登录后，点击上方“刷新通讯录”。'"
            compact
          />
        </div>

        <p v-if="recipientError" class="inline-error-text">{{ recipientError }}</p>
      </div>

      <el-alert
        v-if="submitError"
        :title="submitError"
        type="error"
        show-icon
        :closable="false"
      />
    </el-form>

    <template #footer>
      <div class="dialog-footer-bar">
        <span class="dialog-footer-hint">保存后默认为草稿，需在列表中手动启动才会按计划时间执行。</span>
        <div class="dialog-footer-actions">
          <el-button @click="visible = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="handleSubmit">
            {{ isEditing ? '保存修改' : '保存为草稿' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.task-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.task-form :deep(.el-form-item) {
  margin-bottom: var(--space-4);
}

.task-form :deep(.el-form-item__label) {
  width: 100%;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 6px;
  line-height: 1.4;
}

.label-with-action {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.quick-presets {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.preset-btn {
  padding: 2px 7px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xs);
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard), border-color var(--duration-fast) var(--ease-standard);
}

.preset-btn:hover {
  background: var(--color-primary-soft);
  border-color: var(--color-primary-border);
  color: var(--color-primary);
}

.content-preview {
  width: 100%;
  margin-top: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-bg-subtle);
  border: 1px solid var(--color-border-subtle);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  color: var(--color-text-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.content-preview-label {
  font-weight: 600;
  color: var(--color-primary);
}

.form-row-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.form-col {
  min-width: 0;
}

.field-help {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  line-height: 1.4;
}

.contact-picker-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.contact-picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.contact-picker-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.required-star {
  color: var(--color-danger);
}

.selected-counter {
  padding: 1px 8px;
  border-radius: var(--radius-full);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 600;
}

.btn-gap {
  margin-left: 4px;
}

.contact-picker-alert {
  margin-bottom: 2px;
}

.contact-picker-controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.contact-batch-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0 2px;
}

.contact-list-box {
  min-height: 120px;
  max-height: 232px;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-surface);
  transition: border-color var(--duration-fast) var(--ease-standard);
}

.contact-picker-block.has-error .contact-list-box {
  border-color: var(--color-danger);
}

.contact-checkbox-list {
  display: flex;
  flex-direction: column;
  width: 100%;
}

.contact-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-subtle);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.contact-option:last-child {
  border-bottom: 0;
}

.contact-option:hover {
  background: var(--color-bg-subtle);
}

.contact-option.is-checked {
  background: var(--color-primary-soft);
}

.contact-option :deep(.el-checkbox__label) {
  display: none;
}

.contact-option-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.contact-option-copy strong {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contact-option-copy small {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inline-error-text {
  font-size: var(--text-xs);
  color: var(--color-danger);
  line-height: 1.4;
}

.dialog-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.dialog-footer-hint {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  text-align: left;
  line-height: 1.45;
}

.dialog-footer-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

@media (max-width: 640px) {
  .form-row-two {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .dialog-footer-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
