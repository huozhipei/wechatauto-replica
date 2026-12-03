import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import type { ServerResponse } from 'node:http'
import type { Readable } from 'node:stream'
import { checkWeChat, pythonExecutable } from './wechat-status'
import type { MonitorStatus, WeChatStatus } from '../../types/wechat'

export type MonitorEvent = { event: string; data: any }

type Client = ServerResponse
type BridgeState = {
  status: MonitorStatus
  wechat: WeChatStatus | null
  error: string
  self: Record<string, any> | null
  contacts: any[]
  messages: Record<string, any[]>
  totalMessages: number
}

const projectRoot = process.cwd()
const defaultBridge = resolve(projectRoot, 'scripts', 'wechat_bridge.py')
const globalKey = '__wechatautoMonitorBridge'

type GlobalBridge = {
  state: BridgeState
  process?: ChildProcessByStdio<null, Readable, Readable>
  clients: Set<Client>
  started: boolean
  timer?: NodeJS.Timeout
  checking?: boolean
  session?: string | null
  retryAt?: number
}

function getBridge(): GlobalBridge {
  const scope = globalThis as typeof globalThis & { [globalKey]?: GlobalBridge }
  if (!scope[globalKey]) {
    scope[globalKey] = {
      state: { wechat: null, status: 'idle', error: '', self: null, contacts: [], messages: {}, totalMessages: 0 },
      clients: new Set(),
      started: false
    }
  }
  return scope[globalKey]
}

function writeEvent(client: Client, event: MonitorEvent) {
  if (client.writableEnded) return
  client.write(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`)
}

function broadcast(bridge: GlobalBridge, event: MonitorEvent) {
  for (const client of bridge.clients) {
    try { writeEvent(client, event) } catch { bridge.clients.delete(client) }
  }
}

function handleEvent(bridge: GlobalBridge, incoming: MonitorEvent) {
  if (incoming.event === 'snapshot') {
    bridge.state = { ...bridge.state, status: 'connected', error: '', ...incoming.data, totalMessages: Object.values(incoming.data.messages || {}).reduce((sum: number, rows: any) => sum + rows.length, 0) }
  } else if (incoming.event === 'contacts') {
    bridge.state.contacts = incoming.data.contacts || []
  } else if (incoming.event === 'message') {
    const username = incoming.data.username
    const message = incoming.data.message
    const rows = bridge.state.messages[username] || []
    const key = `${message.sort_seq}-${message.local_id}`
    if (!rows.some((item: any) => `${item.sort_seq}-${item.local_id}` === key)) {
      bridge.state.messages[username] = [...rows, message].slice(-200)
      bridge.state.totalMessages += 1
    }
    const existing = bridge.state.contacts.find((item: any) => item.username === username)
    if (!existing) bridge.state.contacts = [...bridge.state.contacts, { username, name: username, summary: message.content, unread: 0, last_time: message.create_time }]
    else existing.summary = message.content
  } else if (incoming.event === 'status') {
    bridge.state.status = incoming.data.status || 'connected'
    bridge.state.error = ''
    bridge.state.self = incoming.data.account || bridge.state.self
  } else if (incoming.event === 'bridge-error') {
    bridge.state.status = 'error'
    bridge.state.error = incoming.data.message || '微信数据桥接失败'
  }
  broadcast(bridge, incoming)
}

function stopReader(bridge: GlobalBridge) {
  const child = bridge.process
  bridge.process = undefined
  child?.kill()
}

function resetSnapshot(bridge: GlobalBridge) {
  bridge.state.self = null
  bridge.state.contacts = []
  bridge.state.messages = {}
  bridge.state.totalMessages = 0
}

function startReader(bridge: GlobalBridge, wechat: WeChatStatus) {
  bridge.state.status = 'connecting'
  bridge.state.error = ''
  broadcast(bridge, { event: 'snapshot', data: bridge.state })
  const config = useRuntimeConfig()
  const child = spawn(pythonExecutable(), [config.bridgeScript || defaultBridge], {
    cwd: projectRoot,
    env: { ...process.env, WECHAT_ACCOUNT: wechat.account!, WECHAT_DB_DIR: wechat.dbDir!, WECHAT_SESSION: wechat.session! },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  bridge.process = child
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    if (bridge.process !== child) return
    try { handleEvent(bridge, JSON.parse(line)) } catch { /* 忽略桥接进程的非协议输出 */ }
  })
  child.stderr.on('data', (chunk) => {
    const text = String(chunk).trim()
    if (text) console.warn(`[wechat-bridge] ${text}`)
  })
  const failed = (message: string) => {
    if (bridge.process !== child) return
    bridge.process = undefined
    bridge.retryAt = Date.now() + 5000
    bridge.state.status = 'error'
    bridge.state.error = message
    broadcast(bridge, { event: 'bridge-error', data: { message } })
  }
  child.on('error', (error) => failed(error.message))
  child.on('close', (code) => failed(bridge.state.error || `微信监听进程已退出（代码 ${code ?? '未知'}），正在重试。`))
}

async function refreshWeChat(bridge: GlobalBridge) {
  if (bridge.checking) return
  bridge.checking = true
  try {
    const wechat = await checkWeChat(true)
    const previous = bridge.state.wechat
    const changed = previous?.status !== wechat.status || previous?.session !== wechat.session || previous?.message !== wechat.message
    bridge.state.wechat = wechat
    if (wechat.status !== 'logged_in') {
      stopReader(bridge)
      bridge.session = null
      bridge.state.status = wechat.status
      bridge.state.error = ''
      resetSnapshot(bridge)
      if (changed) broadcast(bridge, { event: 'snapshot', data: bridge.state })
    } else {
      if (bridge.session !== wechat.session) {
        stopReader(bridge)
        resetSnapshot(bridge)
        bridge.session = wechat.session
        bridge.retryAt = 0
      }
      if (!bridge.process && Date.now() >= (bridge.retryAt || 0)) startReader(bridge, wechat)
    }
    broadcast(bridge, { event: 'wechat-status', data: wechat })
  } catch (error: any) {
    stopReader(bridge)
    bridge.session = null
    bridge.state.wechat = null
    resetSnapshot(bridge)
    bridge.state.status = 'error'
    bridge.state.error = error.message || '微信状态检测失败'
    broadcast(bridge, { event: 'snapshot', data: bridge.state })
  } finally { bridge.checking = false }
}

export function startBridge() {
  const bridge = getBridge()
  if (bridge.started) return bridge
  bridge.started = true
  bridge.state.status = 'connecting'
  void refreshWeChat(bridge)
  bridge.timer = setInterval(() => { void refreshWeChat(bridge) }, 3000)
  bridge.timer.unref?.()
  return bridge
}

export function getBridgeState() { return getBridge().state }

export function subscribe(client: Client) {
  const bridge = startBridge()
  bridge.clients.add(client)
  writeEvent(client, { event: 'snapshot', data: bridge.state })
  return () => bridge.clients.delete(client)
}

process.once('exit', () => {
  const bridge = getBridge()
  if (bridge.timer) clearInterval(bridge.timer)
  bridge.process?.kill()
})




