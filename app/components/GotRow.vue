<script setup lang="ts">
import type { GotGift } from '#shared/utils/list-layout'
import type { ReceivedPatchInput } from '#shared/schemas/input'

// A gift of a wish that was asked for more than once: the wish itself stays on the list for as
// long as something of it is still wanted.
const props = defineProps<{ got: GotGift, refresh: () => Promise<unknown> }>()

const { t, locale } = useI18n()
const { parse } = useApiError()
const changes = injectListChanges()
const askWarning = useTickWarning()
const today = useToday()
const id = useId()
const open = ref(false)
const gone = ref(false)
const error = ref('')
const busy = ref(false)
const hydrated = ref(false)
onMounted(() => (hydrated.value = true))

const gift = computed(() => props.got.gift)
const line = computed(() => [giftLine(gift.value, today.value, locale.value, t), gift.value.note].filter(Boolean).join(' · '))

async function send(options: { method: 'PATCH' | 'DELETE', body?: object }, query = ''): Promise<boolean> {
  error.value = ''
  let done = true
  try {
    await changes.track($fetch<unknown>(`/api/received/${gift.value.id}${query}`, options).catch(options.method === 'DELETE' ? notFoundIsDone : (failure) => { throw failure }))
  }
  catch (failure) {
    done = false
    error.value = parse(failure).message
  }
  await props.refresh()
  return done
}
const save = (change: ReceivedPatchInput) => send({ method: 'PATCH', body: change })

let asking = false
async function takeOne() {
  if (busy.value) return
  busy.value = true
  await send({ method: 'DELETE' }, '?one').finally(() => (busy.value = false))
}
async function takeOff() {
  if (asking || gone.value) return
  if (gift.value.detailed) {
    asking = true
    const sure = await askWarning(gift.value.title, 'forget').finally(() => (asking = false))
    if (!sure) return
  }
  gone.value = true
  if (!(await send({ method: 'DELETE' }))) gone.value = false
}
// The box follows `gone`, not the browser's own toggle, which would show before the question.
function onBox(event: Event) {
  event.preventDefault()
  void takeOff()
}
</script>

<template>
  <li :id="`got-${gift.id}`" class="wish-row got got-row" :class="{ done: !gone, open }" :data-order-key="`got-${gift.id}`">
    <div class="wish-head">
      <div class="wish-tick">
        <!-- Unchecking a gift of several would take them all off at once. -->
        <button
          v-if="gift.quantity > 1"
          type="button"
          class="tick-more less"
          :aria-label="t('got.takeOne', { title: gift.title })"
          :aria-disabled="!hydrated || busy || undefined"
          @click="takeOne"
        >
          <span class="tick-more-box" aria-hidden="true"><AppIcon name="minus" /></span>
        </button>
        <label v-else class="tick-box drawn">
          <input type="checkbox" :checked="!gone" :disabled="!hydrated || undefined" @click="onBox">
          <AppIcon name="check" />
          <span class="visually-hidden">{{ t('got.box', { title: gift.title }) }}</span>
        </label>
      </div>
      <WishThumb :wish="got.wish" />
      <button type="button" class="wish-toggle" :aria-expanded="open ? 'true' : 'false'" :aria-controls="`${id}-more`" @click="open = !open">
        <span class="wish-title"><span class="wish-title-words">{{ gift.title }}</span></span>
        <span v-if="!open" class="wish-line">{{ line }}</span>
      </button>
      <div v-if="gift.useBy && !open" class="wish-tags">
        <span class="tape">{{ gift.used ? t('got.used') : t('got.before', { day: shortDay(gift.useBy, today, locale) }) }}</span>
      </div>
      <span class="wish-chevron" :class="{ open }"><AppIcon name="chevron" /></span>
    </div>
    <p v-if="error" class="form-message got-row-error" role="alert">{{ error }}</p>
    <div :id="`${id}-more`" class="got-row-more" :hidden="!open">
      <GotFields v-if="open" :gift="gift" @save="save" />
    </div>
  </li>
</template>
