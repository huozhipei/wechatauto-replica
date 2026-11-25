import { listTasks, startScheduler } from '../utils/mass-tasks'

export default defineEventHandler(async () => {
  startScheduler()
  return listTasks()
})
