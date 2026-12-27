<script setup lang="ts">
import type { ReceivedGift } from '#shared/schemas/list'
import type { ReceivedPatchInput } from '#shared/schemas/input'

const props = defineProps<{ gift: ReceivedGift, names?: string[] }>()
const emit = defineEmits<{ save: [change: ReceivedPatchInput] }>()

const { t } = useI18n()
const id = useId()
const wrong = ref<'receivedOn' | 'useBy' | null>(null)

function saveFrom(event: Event) {
  const from = (event.target as HTMLInputElement).value.trim() || null
  if (from !== props.gift.from) emit('save', { from })
}

function saveDay(field: 'receivedOn' | 'useBy', day: string | null) {
  wrong.value = null
  emit('save', { [field]: day })
}
</script>

<template>
  <div class="got-fields">
    <div class="field">
      <label :for="`${id}-from`">{{ t('got.from') }}</label>
      <input :id="`${id}-from`" type="text" autocomplete="off" enterkeyhint="done" maxlength="60" :value="gift.from ?? ''" :list="names?.length ? `${id}-names` : undefined" @change="saveFrom">
      <datalist v-if="names?.length" :id="`${id}-names`">
        <option v-for="name in names" :key="name" :value="name" />
      </datalist>
    </div>
    <div v-for="field in (['receivedOn', 'useBy'] as const)" :key="field" class="field">
      <label :for="`${id}-${field}`">{{ t(`got.${field}`) }}</label>
      <DayField :id="`${id}-${field}`" :value="gift[field]" :described-by="wrong === field ? `${id}-wrong` : undefined" :invalid="wrong === field" @save="day => saveDay(field, day)" @wrong="wrong = field" />
      <span v-if="wrong === field" :id="`${id}-wrong`" class="error">{{ t('got.noDay') }}</span>
    </div>
  </div>
</template>
