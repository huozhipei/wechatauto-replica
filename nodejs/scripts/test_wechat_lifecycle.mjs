// 用内存中的进程和定时器验证状态转换，不访问微信、不发送消息、不修改任务文件。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const stopped = { status: 'not_running', message: '微信未启动', session: null }
const loggedIn = { status: 'logged_in', message: '已登录', session: 'session-1', pid: 1, account: 'account-1', dbDir: 'C:/WeChat' }
const flush = () => new Promise(resolve => setImmediate(resolve))
function load(file, dependencies) {
  const timers = []
  const context = {
    exports: {}, console, structuredClone, Buffer,
    useRuntimeConfig: () => ({}),
    createError: (input) => Object.assign(new Error(input.message || input.statusMessage), input),
    process: { cwd: () => process.cwd(), env: {}, once: () => {} },
    setInterval: (callback) => { timers.push(callback); return { unref() {} } },
    clearInterval() {}, setTimeout, clearTimeout,
    require: (name) => name in dependencies ? dependencies[name] : require(name)
  }
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context)
  return { api: context.exports, context, timers }
}
let state = stopped
const children = []
const bridge = load('../server/utils/bridge.ts', {
  './wechat-status': { checkWeChat: async () => state, pythonExecutable: () => 'python' },
  'node:child_process': { spawn() {
    const child = new EventEmitter()
    child.stdout = new PassThrough(); child.stderr = new PassThrough()
    child.kill = () => { child.killed = true }
    children.push(child)
    return child
  } }
})
bridge.api.startBridge()
await flush()
assert.equal(bridge.api.getBridgeState().status, 'not_running')
assert.equal(children.length, 0)
state = { ...stopped, status: 'logged_out' }
await bridge.timers[0](); await flush()
assert.equal(bridge.api.getBridgeState().status, 'logged_out')
state = loggedIn
await bridge.timers[0](); await flush()
assert.equal(children.length, 1)
children[0].stdout.write(JSON.stringify({ event: 'snapshot', data: { self: { username: 'test' }, contacts: [{ username: 'contact' }], messages: {} } }) + '\n')
assert.equal(bridge.api.getBridgeState().status, 'connected')
state = stopped
await bridge.timers[0](); await flush()
assert.equal(children[0].killed, true)
assert.equal(bridge.api.getBridgeState().self, null)
assert.equal(bridge.api.getBridgeState().contacts.length, 0)
children[0].stdout.write(JSON.stringify({ event: 'status', data: { status: 'connected' } }) + '\n')
assert.equal(bridge.api.getBridgeState().status, 'not_running')
state = { ...loggedIn, session: 'session-2' }
await bridge.timers[0](); await flush()
assert.equal(children.length, 2)
children[1].emit('close', 0)
assert.equal(bridge.api.getBridgeState().status, 'error')
assert.equal(bridge.context.__wechatautoMonitorBridge.process, undefined)
bridge.context.__wechatautoMonitorBridge.retryAt = 0
await bridge.timers[0](); await flush()
assert.equal(children.length, 3)
console.log('PASS bridge: stopped / logged out / logged in / exit / reconnect / clean child exit')
let spawnCount = 0
const tasks = load('../server/utils/mass-tasks.ts', {
  './bridge': { getBridgeState: () => ({ contacts: [] }) },
  './wechat-status': { requireWeChat: async () => { throw new Error('微信未登录') } },
  'node:fs/promises': { mkdir: async () => {}, writeFile: async () => {}, rename: async () => {} },
  'node:child_process': { spawn() { spawnCount++; throw new Error('不应执行发送') } }
})
const task = { id: 'test', status: 'draft', content: 'test', scheduledAt: '2000-01-01', intervalSeconds: 1, recipients: [{ username: 'wxid_test', status: 'pending' }] }
tasks.context.__wechatautoMassTasks = { tasks: [task], loaded: true, running: false, contactDirectory: {} }
await assert.rejects(() => tasks.api.startTask('test'), /微信未登录/)
assert.equal(task.status, 'draft')
await assert.rejects(() => tasks.api.listContacts(), /微信未登录/)
task.status = 'scheduled'
tasks.api.startScheduler()
await tasks.timers[0]()
assert.equal(task.status, 'paused')
assert.equal(task.recipients[0].status, 'pending')
assert.equal(spawnCount, 0)
console.log('PASS mass tasks: unavailable start/contact guard; due task pauses without sending')
