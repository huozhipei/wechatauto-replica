import { subscribe } from '../utils/bridge'

export default defineEventHandler(async (event) => {
  const response = event.node.res
  response.statusCode = 200
  response.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  response.setHeader('Cache-Control', 'no-cache, no-transform')
  response.setHeader('Connection', 'keep-alive')
  response.setHeader('X-Accel-Buffering', 'no')
  response.flushHeaders?.()
  const unsubscribe = subscribe(response)
  const heartbeat = setInterval(() => {
    if (!response.writableEnded) response.write(': heartbeat\n\n')
  }, 15000)
  event.node.req.on('close', () => {
    clearInterval(heartbeat)
    unsubscribe()
  })
  await new Promise<void>(() => {})
})
