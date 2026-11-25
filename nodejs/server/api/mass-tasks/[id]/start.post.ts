import { startTask } from '../../../utils/mass-tasks'

export default defineEventHandler(async (event) => startTask(getRouterParam(event, 'id')!))
