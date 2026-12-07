import { ratesIn, type Rates } from '../../shared/utils/budget'

// The exchange rates a budget compares prices with: the reference rates the European Central
// Bank publishes each working day around 16:00, for about thirty currencies against the euro.
// The server asks for the file itself, a few times a day at most, and nothing of a visitor goes
// along: no address, no cookie, no word of which list is open.

const SOURCE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
const HOUR = 60 * 60 * 1000
/** How long the rates are used before the bank is asked again. */
const FRESH_MS = 6 * HOUR
/** How long the bank is left alone after it gave nothing. */
const RETRY_MS = HOUR
const TIMEOUT_MS = 5000

/** Asks the bank for its file. */
async function ecbFile(): Promise<string> {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return response.text()
}

/**
 * Keeps the last rates that came in. The first time, the answer waits for the bank; after that
 * the rates in hand are given at once and renewed behind them when they are old. Counted from
 * when they were fetched, since the file of a Friday is the newest there is all weekend. A
 * fetch that fails leaves the rates as they are, or null when there were none yet.
 */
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

/** The rates as the server has them now, or null when the bank never answered. */
export const useRates = ratesKeeper()
