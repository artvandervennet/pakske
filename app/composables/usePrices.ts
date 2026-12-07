import type { Rates } from '#shared/utils/budget'
import type { Price } from '#shared/utils/price'

// Prices as this person sees them: in the currency they chose in Settings, euro for someone who
// isn't logged in (shared/utils/budget.ts). The page that shows wishes asks for the exchange
// rates; every price on it is then written through `useShownPrice`.

const RATES = 'rates'

/** The currency this person sees prices in. From the login cookie, so the server knows it too. */
export function useCurrency() {
  const { user } = useUserSession()
  return computed(() => viewerCurrency(user.value?.currency))
}

/**
 * The exchange rates for a page with these wishes, asked for with the page so the server writes
 * the prices the browser will. Only when one of them is priced in another currency than the
 * person's; null otherwise, and while the server has no rates.
 */
export async function usePageRates(wishes: () => { price: Price | null }[]) {
  const currency = useCurrency()
  const wanted = computed(() => needsRates(wishes(), currency.value))
  const { data } = await useAsyncData(RATES, async () => (wanted.value ? (await $fetch('/api/rates')).rates : null), { watch: [wanted] })
  return computed<Rates | null>(() => data.value ?? null)
}

/**
 * Writes a price for this person: `text` in their currency, and `original` as the wish has it
 * when that is another. A price that can't be converted is written as it is.
 */
export function useShownPrice() {
  const { locale } = useI18n()
  const currency = useCurrency()
  const { data: rates } = useNuxtData<Rates | null>(RATES)
  return (price: Price) => {
    const shown = shownPrice(price, currency.value, rates.value ?? null)
    const text = formatPrice(shown.price, locale.value)
    return { text, original: shown.converted ? formatPrice(price, locale.value) : null }
  }
}
