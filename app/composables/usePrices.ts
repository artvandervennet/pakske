import type { Rates } from '#shared/utils/budget'
import type { Price } from '#shared/utils/price'

const RATES = 'rates'

export function useCurrency() {
  const { user } = useUserSession()
  return computed(() => viewerCurrency(user.value?.currency))
}

export async function usePageRates(wishes: () => { price: Price | null }[]) {
  const currency = useCurrency()
  const wanted = computed(() => needsRates(wishes(), currency.value))
  const { data } = await useAsyncData(RATES, async () => (wanted.value ? (await $fetch('/api/rates')).rates : null), { watch: [wanted] })
  return computed<Rates | null>(() => data.value ?? null)
}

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
