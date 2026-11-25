import { updateTask } from '../../utils/mass-tasks'

export default defineEventHandler(async (event) => updateTask(getRouterParam(event, 'id')!, await readBody(event)))
