<script setup lang="ts">
import type { OwnerWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useWishSave'

// What the wish costs, under the label "Prijs": a field that saves by itself, like the
// description, and beside it the currency the amount is in. The first link's page fills both in
// where the shop says a price, and the line under it then names that shop. What an owner types
// replaces it and stays, whatever the links do; emptying a typed price brings the link's price
// back with the next list. Another currency keeps the amount as it is: nothing is converted. On
// a wish without a price the currency is euro until another is chosen, and waits for an amount.
const props = defineProps<{ wish: OwnerWish, saving: WishSave }>()

const { t, locale } = useI18n()
const id = useId()

const savedCurrency = () => props.wish.price?.currency ?? DEFAULT_CURRENCY
const currency = ref(savedCurrency())
// A price that arrives or changes (the link's, or one saved elsewhere) brings its currency.
watch(() => props.wish.price?.currency, (now) => {
  if (now) currency.value = now
})
const choices = computed(() => currencyChoices(currency.value).map((code) => {
  const sign = currencySign(code, locale.value)
  return { code, name: sign === code ? code : `${code} (${sign})` }
}))
const shown = computed(() => (props.wish.price ? priceText(props.wish.price, locale.value) : ''))
// The shop the price was read from: the first link's, while the price is the link's own.
const source = computed(() => (props.wish.price?.fromLink && props.wish.urls[0] ? linkNames(props.wish.urls)[0] : null))
// Why the last choice of a currency wasn't saved.
const error = ref('')

function save(text: string, saved: string): Promise<string | null> {
  const change = priceChange(text, saved, currency.value)
  return change === 'invalid' ? Promise.resolve(t('fields.invalid_price')) : props.saving.save(change)
}

async function choose(event: Event) {
  const code = (event.target as HTMLSelectElement).value
  error.value = ''
  const change = currencyChange(props.wish.price, code)
  currency.value = code
  if (change === null) return
  const reason = change === 'invalid' ? t('fields.invalid_price') : await props.saving.save(change)
  if (!reason) return
  error.value = reason
  currency.value = savedCurrency()
}
</script>

<template>
  <div class="price-edit">
    <div class="price-edit-line">
      <EditableText
        show-label
        :value="shown"
        :label="t('edit.price')"
        :placeholder="t('edit.priceEmpty')"
        :save="save"
        :maxlength="20"
        inputmode="decimal"
      />
      <label :for="id" class="visually-hidden">{{ t('edit.currency') }}</label>
      <select :id="id" class="price-edit-currency" :value="currency" :aria-invalid="error ? 'true' : undefined" @change="choose">
        <option v-for="choice in choices" :key="choice.code" :value="choice.code">{{ choice.name }}</option>
      </select>
    </div>
    <p v-if="error" class="inline-field-error" role="alert">{{ error }}</p>
    <p v-if="source" class="price-edit-source">{{ t('edit.priceFromLink', { host: source }) }}</p>
  </div>
</template>
