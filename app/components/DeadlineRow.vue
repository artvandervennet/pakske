<script setup lang="ts">
import type { ReceivedGift } from '#shared/schemas/list'

const props = defineProps<{ gift: ReceivedGift }>()
defineEmits<{ used: [used: boolean] }>()

const { t, locale } = useI18n()
const today = useToday()
const useBy = computed(() => props.gift.useBy ?? today.value)
const urgency = computed(() => urgencyOf(useBy.value, today.value))
const left = computed(() => {
  const days = daysUntil(useBy.value, today.value)
  if (days === 0) return t('got.today')
  return days > 0 ? t('got.daysLeft', days) : t('got.expired', -days)
})
const part = (format: Intl.DateTimeFormatOptions) => dayWords(useBy.value, locale.value, format)
</script>

<template>
  <li :id="`gift-${gift.id}`" class="row deadline-row" :class="{ bought: gift.used }" :data-urgency="gift.used ? undefined : urgency">
    <time class="day-leaf" :datetime="useBy">
      <span class="visually-hidden">{{ part({ day: 'numeric', month: 'long', year: 'numeric' }) }}</span>
      <span class="day-leaf-month" aria-hidden="true">{{ part({ month: 'short' }) }}</span>
      <span class="day-leaf-day" aria-hidden="true">{{ part({ day: 'numeric' }) }}</span>
      <span v-if="useBy.slice(0, 4) !== today.slice(0, 4)" class="day-leaf-year" aria-hidden="true">{{ useBy.slice(0, 4) }}</span>
    </time>
    <div class="row-text">
      <span class="row-title">{{ gift.title }}</span>
      <span class="row-meta"><strong class="deadline-left">{{ left }}</strong><template v-if="gift.from"> · {{ t('got.fromName', { name: gift.from }) }}</template></span>
    </div>
    <BoughtBox used :title="gift.title" :checked="gift.used" @mark="used => $emit('used', used)" />
  </li>
</template>
