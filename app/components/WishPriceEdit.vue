<script setup lang="ts">
import type { OwnerWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useWishSave'

// What the wish costs, under the label "Prijs": a field that saves by itself, like the
// description. The first link's page fills it in where the shop says a price, and the line under
// it then names that shop. What an owner types replaces it and stays, whatever the links do;
// emptying a typed price brings the link's price back with the next list. The amount is typed
// without its currency, which the label names: the wish's own, or euro on a wish without a price.
const props = defineProps<{ wish: OwnerWish, saving: WishSave }>()

const { t, locale } = useI18n()

const currency = computed(() => props.wish.price?.currency ?? DEFAULT_CURRENCY)
const shown = computed(() => (props.wish.price ? priceText(props.wish.price, locale.value) : ''))
// The shop the price was read from: the first link's, while the price is the link's own.
const source = computed(() => (props.wish.price?.fromLink && props.wish.urls[0] ? linkNames(props.wish.urls)[0] : null))

function save(text: string, saved: string): Promise<string | null> {
  const change = priceChange(text, saved, currency.value)
  return change === 'invalid' ? Promise.resolve(t('fields.invalid_price')) : props.saving.save(change)
}
</script>

<template>
  <div class="price-edit">
    <EditableText
      show-label
      :value="shown"
      :label="t('edit.price', { sign: currencySign(currency, locale) })"
      :placeholder="t('edit.priceEmpty')"
      :save="save"
      :maxlength="20"
      inputmode="decimal"
    />
    <p v-if="source" class="price-edit-source">{{ t('edit.priceFromLink', { host: source }) }}</p>
  </div>
</template>
