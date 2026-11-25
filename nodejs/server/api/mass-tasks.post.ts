import { createTask } from '../utils/mass-tasks'

export default defineEventHandler(async (event) => createTask(await readBody(event)))
