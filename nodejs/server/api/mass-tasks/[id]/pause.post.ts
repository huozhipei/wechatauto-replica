import { pauseTask } from '../../../utils/mass-tasks'

export default defineEventHandler(async (event) => pauseTask(getRouterParam(event, 'id')!))
