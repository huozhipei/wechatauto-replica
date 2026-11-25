import { getBridgeState, startBridge } from '../utils/bridge'

export default defineEventHandler(() => {
  startBridge()
  return getBridgeState()
})
