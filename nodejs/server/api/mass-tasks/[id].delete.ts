import { deleteTask } from '../../utils/mass-tasks'

export default defineEventHandler(async (event) => deleteTask(getRouterParam(event, 'id')!))
