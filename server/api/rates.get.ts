import { useRates } from '../utils/rates'

// The exchange rates a budget on a list compares prices with. The same for everyone; `rates`
// is null while the server has none.
export default defineEventHandler(async () => ({ rates: await useRates() }))
