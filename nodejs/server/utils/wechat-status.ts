import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { WeChatStatus } from '../../types/wechat'

const globalKey = '__wechatautoClientStatus'
type Probe = { pending?: Promise<WeChatStatus>; value?: WeChatStatus; expiresAt: number }
function probeState(): Probe {
  const scope = globalThis as typeof globalThis & { [globalKey]?: Probe }
  return scope[globalKey] ||= { expiresAt: 0 }
}

export function pythonExecutable() {
  const config = useRuntimeConfig()
  const candidate = resolve(process.cwd(), '..', '.venv', 'Scripts', 'python.exe')
  return config.pythonExecutable || (existsSync(candidate) ? candidate : 'python')
}

export function checkWeChat(force = false): Promise<WeChatStatus> {
  const probe = probeState()
  if (probe.pending) return probe.pending
  if (!force && probe.value && Date.now() < probe.expiresAt) return Promise.resolve(probe.value)
  probe.pending = new Promise<WeChatStatus>((resolveResult) => {
    execFile(pythonExecutable(), [resolve(process.cwd(), 'scripts', 'wechat_status.py')], {
      cwd: process.cwd(), env: { ...process.env }, windowsHide: true, timeout: 10_000, encoding: 'utf8'
    }, (error, stdout) => {
      const unknown = (message: string): WeChatStatus => ({ status: 'unknown', message, pid: null, account: null, dbDir: null, session: null })
      let value: WeChatStatus
      if (error) value = unknown(`微信状态检测失败：${error.killed ? '检测超时' : error.message}`)
      else {
        try {
          value = JSON.parse(stdout.trim())
          if (!['not_running', 'logged_out', 'logged_in', 'unknown'].includes(value.status) || typeof value.message !== 'string') throw new Error('invalid status')
          if (value.status === 'logged_in' && (!value.session || !value.account || !value.dbDir || !value.pid)) throw new Error('invalid session')
        } catch { value = unknown('微信状态检测返回了无效数据。') }
      }
      value.checkedAt = new Date().toISOString()
      probe.value = value
      probe.expiresAt = Date.now() + 2000
      resolveResult(value)
    })
  }).finally(() => { probe.pending = undefined })
  return probe.pending
}

export async function requireWeChat() {
  const state = await checkWeChat(true)
  if (state.status !== 'logged_in') throw createError({ statusCode: 503, message: state.message, data: { wechat: state } })
  return state
}
