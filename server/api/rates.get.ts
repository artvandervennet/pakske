import { useRates } from '../utils/rates'

export default defineEventHandler(async () => ({ rates: await useRates() }))
