import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ServerResponse } from 'node:http'
import type { Readable } from 'node:stream'

export type MonitorEvent = { event: string; data: any }

type Client = ServerResponse
type BridgeState = {
  status: 'idle' | 'connecting' | 'connected' | 'error'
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
}

function getBridge(): GlobalBridge {
  const scope = globalThis as typeof globalThis & { [globalKey]?: GlobalBridge }
  if (!scope[globalKey]) {
    scope[globalKey] = {
      state: { status: 'idle', error: '', self: null, contacts: [], messages: {}, totalMessages: 0 },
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

function executable(config: any) {
  if (config.pythonExecutable) return config.pythonExecutable
  const candidate = resolve(projectRoot, '..', '.venv', 'Scripts', 'python.exe')
  return existsSync(candidate) ? candidate : 'python'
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
    bridge.state.self = incoming.data.account || bridge.state.self
  } else if (incoming.event === 'bridge-error') {
    bridge.state.status = 'error'
    bridge.state.error = incoming.data.message || '微信数据桥接失败'
  }
  broadcast(bridge, incoming)
}

export function startBridge() {
  const bridge = getBridge()
  if (bridge.started) return bridge
  bridge.started = true
  bridge.state.status = 'connecting'
  const config = useRuntimeConfig()
  const script = config.bridgeScript || defaultBridge
  const child = spawn(executable(config), [script], {
    cwd: projectRoot,
    env: { ...process.env },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  bridge.process = child
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    try { handleEvent(bridge, JSON.parse(line)) } catch { /* 忽略桥接进程的非协议输出 */ }
  })
  child.stderr.on('data', (chunk) => {
    const text = String(chunk).trim()
    if (text) console.warn(`[wechat-bridge] ${text}`)
  })
  child.on('error', (error) => {
    bridge.state.status = 'error'
    bridge.state.error = error.message
    broadcast(bridge, { event: 'bridge-error', data: { message: error.message } })
  })
  child.on('exit', (code) => {
    if (bridge.state.status !== 'error' && code !== 0) {
      bridge.state.status = 'error'
      bridge.state.error = `微信桥接进程已退出（代码 ${code ?? '未知'}）`
      broadcast(bridge, { event: 'bridge-error', data: { message: bridge.state.error } })
    }
    bridge.started = false
  })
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
  bridge.process?.kill()
})




