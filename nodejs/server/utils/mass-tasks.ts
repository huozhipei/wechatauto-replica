import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { getBridgeState } from './bridge'
import { requireWeChat } from './wechat-status'

export type RecipientState = 'pending' | 'running' | 'sent' | 'failed'
export type Recipient = { username: string; name: string; status: RecipientState; updatedAt?: string; error?: string; uncertain?: boolean }
export type MassTask = {
  id: string; title: string; content: string; scheduledAt: string; intervalSeconds: number
  status: 'draft' | 'scheduled' | 'running' | 'paused' | 'completed' | 'failed'
  createdAt: string; updatedAt: string; recipients: Recipient[]; error?: string
}

const dataDir = resolve(process.cwd(), '.data')
const dataFile = resolve(dataDir, 'mass-tasks.json')
const globalKey = '__wechatautoMassTasks'
type Scheduler = { tasks: MassTask[]; loaded: boolean; timer?: NodeJS.Timeout; running: boolean; activeTaskId?: string; contactDirectory: Record<string, string> }
function scheduler(): Scheduler {
  const scope = globalThis as typeof globalThis & { [globalKey]?: Scheduler }
  return scope[globalKey] ||= { tasks: [], loaded: false, running: false, contactDirectory: {} }
}

async function persist() {
  const state = scheduler()
  await mkdir(dataDir, { recursive: true })
  const temp = `${dataFile}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(state.tasks, null, 2), 'utf8')
  await rename(temp, dataFile)
}

async function load() {
  const state = scheduler()
  if (state.loaded) return state.tasks
  state.loaded = true
  try { state.tasks = JSON.parse(await readFile(dataFile, 'utf8')) as MassTask[] }
  catch (error: any) { if (error.code !== 'ENOENT') throw error }
  let recovered = false
  for (const task of state.tasks) {
    if (task.intervalSeconds === undefined) { task.intervalSeconds = 5; recovered = true }
    if (task.status !== 'running') continue
    task.status = 'failed'
    task.error = 'Server restarted during execution; the interrupted recipient was marked failed.'
    for (const recipient of task.recipients) if (recipient.status === 'running') {
      recipient.status = 'failed'
      recipient.error = task.error
      recipient.updatedAt = new Date().toISOString()
    }
    recovered = true
  }
  if (recovered) await persist()
  return state.tasks
}

export async function listTasks() { return (await load()).map((task) => structuredClone(task)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }
export async function getTask(id: string) { return (await load()).find((task) => task.id === id) }

function targetDirectory() {
  const directory = new Map(
    Object.entries(scheduler().contactDirectory).filter(([username]) => isIndividualContact(username)),
  )
  for (const contact of getBridgeState().contacts || []) {
    if (!isIndividualContact(contact.username)) continue
    directory.set(contact.username, contact.name || contact.username)
  }
  return directory
}

function isIndividualContact(username: string) {
  return Boolean(username) && !username.endsWith('@chatroom')
}

export async function listContacts() {
  await requireWeChat()
  const root = resolve(process.cwd(), '..')
  const python = process.env.WECHAT_PYTHON || (existsSync(resolve(root, '.venv', 'Scripts', 'python.exe')) ? resolve(root, '.venv', 'Scripts', 'python.exe') : 'python')
  const script = resolve(process.cwd(), 'scripts', 'list_mass_contacts.py')
  return new Promise<any[]>((resolveResult, rejectResult) => {
    const child = spawn(python, [script], { cwd: root, env: { ...process.env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''; let stderr = ''; let settled = false
    const finish = (callback: () => void) => { if (settled) return; settled = true; callback() }
    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.on('error', (error) => finish(() => rejectResult(error)))
    child.on('close', (code) => finish(() => {
      if (code !== 0) {
        let message = stderr.trim() || '无法读取微信通讯录。'
        try { message = JSON.parse(stdout.trim()).error || message } catch { /* 保留进程错误 */ }
        return rejectResult(createError({ statusCode: 503, message }))
      }
      try {
        const contacts = JSON.parse(stdout.trim()) as Array<{ username: string; name: string }>
        const individualContacts = contacts.filter((contact) => isIndividualContact(contact.username))
        scheduler().contactDirectory = Object.fromEntries(individualContacts.map((contact) => [contact.username, contact.name]))
        resolveResult(individualContacts)
      } catch { rejectResult(createError({ statusCode: 500, statusMessage: 'Contact reader returned invalid data.' })) }
    }))
    const timeout = setTimeout(() => { child.kill(); finish(() => rejectResult(createError({ statusCode: 504, statusMessage: 'Reading contacts timed out.' }))) }, 30_000)
    child.once('close', () => clearTimeout(timeout))
  })
}

export function normalizeTargets(usernames: unknown) {
  if (!Array.isArray(usernames) || !usernames.length) throw createError({ statusCode: 400, statusMessage: 'Select at least one contact.' })
  const directory = targetDirectory()
  const unique = [...new Set(usernames.map((value) => String(value).trim()).filter(Boolean))]
  if (!unique.length || unique.some((username) => !isIndividualContact(username) || !directory.has(username))) throw createError({ statusCode: 400, statusMessage: 'A selected contact is not available in the local WeChat contact list.' })
  return unique.map((username) => ({ username, name: directory.get(username)!, status: 'pending' as const }))
}

function normalizeSchedule(value: unknown) {
  const timestamp = Date.parse(String(value || ''))
  if (!Number.isFinite(timestamp)) throw createError({ statusCode: 400, statusMessage: 'A valid scheduled time is required.' })
  return new Date(timestamp).toISOString()
}

function normalizeInterval(value: unknown) {
  if (value === undefined) return 5
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 3600) {
    throw createError({ statusCode: 400, statusMessage: 'Send interval must be an integer between 1 and 3600 seconds.' })
  }
  return value
}

export async function createTask(input: any) {
  input ||= {}
  const title = String(input.title || '').trim().slice(0, 80)
  const content = String(input.content || '').trim()
  const scheduledAt = normalizeSchedule(input.scheduledAt)
  const intervalSeconds = normalizeInterval(input.intervalSeconds)
  if (!title || !content) throw createError({ statusCode: 400, statusMessage: 'Task name and message content are required.' })
  if (content.length > 4000) throw createError({ statusCode: 400, statusMessage: 'Message content must be 4000 characters or fewer.' })
  const recipients = normalizeTargets(input.usernames)
  const now = new Date().toISOString()
  const task: MassTask = { id: randomUUID(), title, content, scheduledAt, intervalSeconds, status: 'draft', createdAt: now, updatedAt: now, recipients }
  const tasks = await load()
  tasks.push(task)
  await persist()
  return structuredClone(task)
}

export async function updateTask(id: string, input: any) {
  input ||= {}
  const task = await getTask(id)
  if (!task) throw createError({ statusCode: 404, statusMessage: 'Task not found.' })
  if (task.status === 'running' || scheduler().activeTaskId === id) throw createError({ statusCode: 409, statusMessage: 'Wait for the current recipient send to finish before editing this task.' })
  const title = String(input.title || '').trim().slice(0, 80)
  const content = String(input.content || '').trim()
  const scheduledAt = normalizeSchedule(input.scheduledAt)
  const intervalSeconds = normalizeInterval(input.intervalSeconds ?? task.intervalSeconds)
  if (!title || !content) throw createError({ statusCode: 400, statusMessage: 'Task name and message content are required.' })
  if (content.length > 4000) throw createError({ statusCode: 400, statusMessage: 'Message content must be 4000 characters or fewer.' })
  const recipients = normalizeTargets(input.usernames)
  task.title = title; task.content = content; task.scheduledAt = scheduledAt; task.intervalSeconds = intervalSeconds
  task.recipients = recipients
  task.status = 'draft'; task.error = undefined; task.updatedAt = new Date().toISOString()
  await persist()
  return structuredClone(task)
}

export async function deleteTask(id: string) {
  const state = scheduler()
  const tasks = await load()
  const index = tasks.findIndex((task) => task.id === id)
  if (index < 0) throw createError({ statusCode: 404, statusMessage: 'Task not found.' })
  if (tasks[index].status === 'running' || state.activeTaskId === id) throw createError({ statusCode: 409, statusMessage: 'Wait for the current recipient send to finish before deleting this task.' })
  tasks.splice(index, 1)
  await persist()
  return { ok: true }
}

export async function startTask(id: string) {
  const task = await getTask(id)
  if (!task) throw createError({ statusCode: 404, statusMessage: 'Task not found.' })
  if (task.status === 'running' || task.status === 'scheduled' || scheduler().activeTaskId === id) throw createError({ statusCode: 409, statusMessage: 'Task is already active.' })
  if (task.recipients.some((recipient) => !isIndividualContact(recipient.username))) {
    throw createError({ statusCode: 409, statusMessage: 'This task contains a group chat. Edit it and select individual contacts before starting.' })
  }
  if (!task.recipients.some((recipient) => recipient.status === 'pending' || recipient.status === 'failed')) throw createError({ statusCode: 409, statusMessage: 'Task has no recipients left to run.' })
  await requireWeChat()
  task.recipients = task.recipients.map((recipient) => recipient.status === 'failed' ? { ...recipient, status: 'pending', error: undefined, uncertain: undefined } : recipient)
  task.status = 'scheduled'; task.error = undefined; task.updatedAt = new Date().toISOString()
  await persist()
  startScheduler()
  return structuredClone(task)
}

export async function pauseTask(id: string) {
  const task = await getTask(id)
  if (!task) throw createError({ statusCode: 404, statusMessage: 'Task not found.' })
  if (task.status !== 'running' && task.status !== 'scheduled') throw createError({ statusCode: 409, statusMessage: 'Task is not active.' })
  task.status = 'paused'; task.updatedAt = new Date().toISOString()
  await persist()
  return structuredClone(task)
}

function sendTo(username: string, content: string) {
  return new Promise<{ ok: boolean; uncertain?: boolean; unavailable?: boolean; error?: string }>((resolveResult) => {
    const root = resolve(process.cwd(), '..')
    const python = process.env.WECHAT_PYTHON || (existsSync(resolve(root, '.venv', 'Scripts', 'python.exe')) ? resolve(root, '.venv', 'Scripts', 'python.exe') : 'python')
    const script = resolve(process.cwd(), 'scripts', 'send_task_message.py')
    const child = spawn(python, [script], { cwd: root, env: { ...process.env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''; let stderr = ''; let settled = false
    const finish = (result: { ok: boolean; uncertain?: boolean; unavailable?: boolean; error?: string }) => { if (settled) return; settled = true; resolveResult(result) }
    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.on('error', (error) => finish({ ok: false, error: error.message }))
    child.on('close', (code) => {
      try {
        const result = JSON.parse(stdout.trim())
        const ok = code === 0 && result.ok
        finish({ ok, unavailable: Boolean(result.unavailable), uncertain: !ok && Boolean(result.uncertain), error: ok ? undefined : result.error || stderr.trim() || undefined })
      } catch { finish({ ok: false, error: stderr.trim() || `Send helper exited with code ${code}.` }) }
    })
    child.stdin.end(JSON.stringify({ username, content }))
    const timeout = setTimeout(() => { child.kill(); finish({ ok: false, uncertain: true, error: 'Send timed out; the result is unconfirmed and will not be retried automatically.' }) }, 120_000)
    child.once('close', () => clearTimeout(timeout))
  })
}

// 从上一位目标执行结束计时；暂停期间保留剩余间隔，最后一位结束后无需等待。
async function waitForSendInterval(task: MassTask) {
  const lastFinishedAt = task.recipients.reduce((latest, recipient) => {
    if (!recipient.updatedAt || recipient.status === 'running') return latest
    const timestamp = Date.parse(recipient.updatedAt)
    return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest
  }, 0)
  const deadline = lastFinishedAt + (task.intervalSeconds ?? 5) * 1000
  while (task.status === 'running' && Date.now() < deadline) {
    await new Promise<void>((resolveWait) => setTimeout(resolveWait, Math.min(250, deadline - Date.now())))
  }
  return task.status === 'running'
}

async function runTask(taskId: string) {
  const state = scheduler()
  const task = await getTask(taskId)
  if (!task || task.status !== 'scheduled' || state.running) return
  state.running = true
  state.activeTaskId = taskId
  task.status = 'running'; task.updatedAt = new Date().toISOString(); await persist()
  try {
    for (const recipient of task.recipients) {
      const fresh = await getTask(taskId)
      if (!fresh || fresh.status !== 'running') break
      if (recipient.status !== 'pending') continue
      if (!await waitForSendInterval(task)) break
      try { await requireWeChat() }
      catch (error: any) {
        task.status = 'paused'; task.error = error.message; task.updatedAt = new Date().toISOString()
        await persist()
        break
      }
      if (task.status !== 'running') break
      recipient.status = 'running'; recipient.updatedAt = new Date().toISOString(); await persist()
      const content = task.content.replaceAll('{{昵称}}', recipient.name)
      const result = await sendTo(recipient.username, content)
      if (result.unavailable) {
        recipient.status = 'pending'; recipient.updatedAt = new Date().toISOString()
        task.status = 'paused'; task.error = result.error; task.updatedAt = recipient.updatedAt
        await persist()
        break
      }
      recipient.status = result.ok ? 'sent' : 'failed'; recipient.error = result.error
      recipient.uncertain = result.uncertain || undefined
      recipient.updatedAt = new Date().toISOString(); task.updatedAt = recipient.updatedAt
      await persist()
    }
    const fresh = await getTask(taskId)
    if (fresh?.status === 'running') {
      const waiting = fresh.recipients.some((recipient) => recipient.status === 'pending' || recipient.status === 'running')
      fresh.status = waiting ? 'paused' : (fresh.recipients.some((recipient) => recipient.status === 'failed') ? 'failed' : 'completed')
      fresh.updatedAt = new Date().toISOString(); await persist()
    }
  } catch (error: any) {
    task.status = 'failed'; task.error = error.message || String(error); task.updatedAt = new Date().toISOString(); await persist()
  } finally { state.running = false; state.activeTaskId = undefined }
}

export function startScheduler() {
  const state = scheduler()
  if (state.timer) return
  state.timer = setInterval(async () => {
    if (state.running) return
    try {
      const due = (await load()).find((task) => task.status === 'scheduled' && Date.parse(task.scheduledAt) <= Date.now())
      if (due) await runTask(due.id)
    } catch (error) { console.error('[mass-assistant]', error) }
  }, 1000)
  state.timer.unref?.()
}

export function taskCounts(task: MassTask) {
  return { total: task.recipients.length, sent: task.recipients.filter((item) => item.status === 'sent').length, pending: task.recipients.filter((item) => item.status === 'pending' || item.status === 'running').length, failed: task.recipients.filter((item) => item.status === 'failed').length }
}
