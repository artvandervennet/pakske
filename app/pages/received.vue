<script setup lang="ts">
import type { ReceivedPatchInput } from '#shared/schemas/input'
import type { ReceivedGift, ReceivedView } from '#shared/schemas/list'

definePageMeta({ middleware: 'auth' })

const { t } = useI18n()
const { parse } = useApiError()
useHead({ title: () => t('got.title') })

const { data, error, refresh } = await useFetch<ReceivedView>('/api/received')
const changes = useChanges(refresh)
const undo = useUndo()
const today = useToday()
const loadError = computed(() => (error.value ? parse(error.value).message : ''))
provideGiverNames(() => data.value?.names ?? [])

const FIELDS = ['quantity', 'from', 'receivedOn', 'useBy', 'used', 'note'] as const
const gifts = computed(() => (data.value?.gifts ?? [])
  .filter(gift => !changes.gone(`gone:${gift.id}`))
  .map((gift): ReceivedGift => ({ ...gift, ...Object.fromEntries(FIELDS.map(field => [field, changes.shown<unknown>(`${field}:${gift.id}`, gift[field])])) })))

// What is marked as used here keeps its place among the deadlines until the page is opened
// again, so a wrong press can be taken back where it was made.
const usedHere = reactive(new Set<string>())
const deadlines = computed(() => {
  const used = new Set(gifts.value.filter(gift => gift.used).map(gift => gift.id))
  return deadlinesOf(gifts.value.map(gift => (usedHere.has(gift.id) ? { ...gift, used: false } : gift)), today.value)
    .map(gift => ({ ...gift, used: used.has(gift.id) }))
})
const years = computed(() => byYear(gifts.value))

const actionError = ref('')
async function save(id: string, change: ReceivedPatchInput) {
  actionError.value = ''
  if (change.used) usedHere.add(id)
  for (const [field, value] of Object.entries(change)) {
    const failure = await changes.change<unknown>(`${field}:${id}`, value, now => $fetch<unknown>(`/api/received/${id}`, { method: 'PATCH', body: { [field]: now } }))
    if (failure !== null) actionError.value = parse(failure).message
  }
}

const title = useTemplateRef<HTMLElement>('title')
async function remove(id: string) {
  actionError.value = ''
  const name = gifts.value.find(gift => gift.id === id)?.title ?? ''
  const done = changes.change(`gone:${id}`, true, () => undo.hold(t('undo.gone', { title: name }),
    () => $fetch<unknown>(`/api/received/${id}`, { method: 'DELETE', keepalive: true }).catch(notFoundIsDone)))
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) title.value?.focus()
  const failure = await done
  if (failure !== null) actionError.value = parse(failure).message
}

const adding = ref(false)
const addButton = useTemplateRef<HTMLButtonElement>('addButton')
async function closeAdd() {
  adding.value = false
  await nextTick()
  addButton.value?.focus()
}
</script>

<template>
  <div>
    <PageHead :title="t('got.title')" :lead="t('got.lead')" />

    <section v-if="deadlines.length" class="band section" data-paint="1" aria-labelledby="deadlines-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="deadlines-title" class="section-title">{{ t('got.deadlines') }}</h2>
        </div>
        <div class="section-body">
          <ul class="rows">
            <DeadlineRow v-for="gift in deadlines" :key="gift.id" :gift="gift" @used="used => save(gift.id, { used })" />
          </ul>
        </div>
      </div>
    </section>

    <section class="band section" :data-paint="deadlines.length ? 2 : 1" aria-labelledby="got-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="got-title" ref="title" class="section-title" tabindex="-1">{{ t('got.everything') }}</h2>
        </div>
        <div class="section-body">
          <p v-if="actionError" class="form-message" role="alert">{{ actionError }}</p>
          <p v-if="loadError" class="form-message">{{ loadError }}</p>
          <ReceivedAdd v-if="adding" :reload="changes.reload" @done="closeAdd" @cancel="closeAdd" />
          <artui-button v-else>
            <button ref="addButton" type="button" data-variant="secondary" @click="adding = true"><AppIcon name="plus" />{{ t('got.add') }}</button>
          </artui-button>
          <p v-if="!gifts.length && !loadError" class="lists-none">{{ t('got.none') }}</p>
          <section v-for="{ year, gifts: got } in years" :key="year ?? 'none'" class="received-year" :aria-labelledby="`year-${year ?? 'none'}`">
            <h3 :id="`year-${year ?? 'none'}`" class="received-year-title">{{ year ?? t('got.noYear') }}</h3>
            <ul class="rows">
              <ReceivedRow v-for="gift in got" :key="gift.id" :gift="gift" @save="change => save(gift.id, change)" @delete="remove(gift.id)" />
            </ul>
          </section>
        </div>
      </div>
    </section>
  </div>
</template>
