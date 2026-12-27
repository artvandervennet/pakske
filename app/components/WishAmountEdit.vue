<script setup lang="ts">
import type { EditableWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useSaving'

// `giving`: the amount is what someone plans to give, not what they ask for. It has an end then,
// so there is no "no limit".
const props = defineProps<{ wish: EditableWish, saving: WishSave, giving?: boolean }>()

const { t } = useI18n()
const id = useId()

const draft = computed(() => props.wish.quantity)
const lastNumber = ref(props.wish.quantity ?? 1)
watch(draft, (quantity) => {
  if (quantity !== null) lastNumber.value = quantity
})
const error = ref('')
let steps = 0

async function set(quantity: number | null) {
  error.value = ''
  if (quantity !== null) lastNumber.value = quantity
  const turn = ++steps
  const reason = await props.saving.save(amountChange(draft.value, quantity))
  if (reason && turn === steps) error.value = reason
}

function step(by: 1 | -1) {
  if (draft.value === null) return
  set(stepAmount(draft.value, by))
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !error.value) return
  event.preventDefault()
  error.value = ''
}
</script>

<template>
  <div
    class="amount-edit"
    role="group"
    :aria-labelledby="`${id}-label`"
    :aria-invalid="error ? 'true' : undefined"
    @keydown="onKeydown"
  >
    <span :id="`${id}-label`" class="wish-label">{{ t('edit.amount') }}</span>
    <div v-if="draft !== null" class="stepper">
      <button
        type="button"
        :aria-label="giving ? t('tick.less', { title: wish.title }) : t('edit.amountLess')"
        :aria-disabled="draft <= 1 || undefined"
        :aria-describedby="error ? `${id}-error` : undefined"
        @click="step(-1)"
      >
        <AppIcon name="minus" />
      </button>
      <span class="stepper-count" aria-hidden="true">{{ draft }}</span>
      <span class="visually-hidden" aria-live="polite">{{ t(giving ? 'ideas.amount' : 'wish.wanted', { n: draft }) }}</span>
      <button
        type="button"
        :aria-label="giving ? t('tick.more', { title: wish.title }) : t('edit.amountMore')"
        :aria-disabled="draft >= 999 || undefined"
        :aria-describedby="error ? `${id}-error` : undefined"
        @click="step(1)"
      >
        <AppIcon name="plus" />
      </button>
    </div>
    <label v-if="!giving" class="switch">
      <input
        type="checkbox"
        role="switch"
        :checked="draft === null"
        :aria-describedby="error ? `${id}-error` : undefined"
        @change="set(($event.target as HTMLInputElement).checked ? null : lastNumber)"
      >
      {{ t('edit.unlimited') }}
    </label>
    <p v-if="error" :id="`${id}-error`" class="inline-field-error" role="alert">{{ error }}</p>
  </div>
</template>
