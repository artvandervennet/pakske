import { ratesIn, type Rates } from '../../shared/utils/budget'

const SOURCE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
const HOUR = 60 * 60 * 1000
const FRESH_MS = 6 * HOUR
const RETRY_MS = HOUR
const TIMEOUT_MS = 5000

async function ecbFile(): Promise<string> {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return response.text()
}

/** Counted from when the rates were fetched, since the file of a Friday is the newest there is all weekend. */
export function ratesKeeper(load: () => Promise<string> = ecbFile, clock: () => number = Date.now) {
  let kept: Rates | null = null
  let nextAt = 0
  let asking: Promise<void> | undefined

  const renew = () => (asking ??= load()
    .then((xml) => {
      const read = ratesIn(xml)
      if (!read) throw new Error('not the rates file')
      kept = read
      nextAt = clock() + FRESH_MS
    })
    .catch((error) => {
      nextAt = clock() + RETRY_MS
      console.error('[pakske] exchange rates not fetched:', error instanceof Error ? error.message : 'unknown error')
    })
    .finally(() => (asking = undefined)))

  return async (): Promise<Rates | null> => {
    if (clock() >= nextAt) {
      const renewed = renew()
      if (!kept) await renewed
    }
    return kept
  }
}

export const useRates = ratesKeeper()
