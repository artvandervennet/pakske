<script setup lang="ts">
import type { BudgetRange } from '#shared/utils/budget'

const props = defineProps<{ range: BudgetRange, stops: number[], currency: string }>()
const emit = defineEmits<{ change: [range: BudgetRange], clear: [] }>()

const { t, locale } = useI18n()

// The thumbs go from stop to stop, not from cent to cent: a list with one dear wish would
// otherwise have all its others in the first bit of the track.
const last = computed(() => props.stops.length - 1)
const at = (cents: number) => Math.max(0, props.stops.findLastIndex(stop => stop <= cents))
const low = computed(() => (props.range.from === null ? 0 : at(props.range.from)))
const high = computed(() => (props.range.to === null ? last.value : at(props.range.to)))

const amount = (cents: number) => formatPrice({ cents, currency: props.currency }, locale.value, { whole: true })
const shown = computed(() => {
  const { from, to } = props.range
  if (from === null) return to === null ? t('budget.any') : t('budget.upTo', { amount: amount(to) })
  return to === null ? t('budget.from', { amount: amount(from) }) : t('budget.between', { from: amount(from), to: amount(to) })
})

// An end of the track is no limit: the thumb on the right lets the dearest wish through.
function onChange(event: Event) {
  const [start, end] = (event as CustomEvent<{ value: number[] }>).detail.value as [number, number]
  emit('change', { from: start === 0 ? null : props.stops[start]!, to: end === last.value ? null : props.stops[end]! })
}

const highest = useTemplateRef<HTMLInputElement>('highest')
defineExpose({ focus: (visible: boolean) => handFocus(highest.value, visible) })
</script>

<template>
  <div class="budget-set" @keydown.escape="$emit('clear')">
    <div class="budget-line">
      <p id="budget-title" class="wish-label">{{ t('budget.label') }}</p>
      <p class="budget-shown">{{ shown }}</p>
      <button type="button" class="icon-button" :aria-label="t('budget.clear')" @click="$emit('clear')">
        <AppIcon name="close" />
      </button>
    </div>
    <artui-slider class="budget-slider" aria-labelledby="budget-title" large-step="3" @artui-change="onChange">
      <input type="range" min="0" :max="last" step="1" :value="low" :aria-label="t('budget.lowest')" :aria-valuetext="amount(stops[low]!)">
      <input ref="highest" type="range" min="0" :max="last" step="1" :value="high" :aria-label="t('budget.highest')" :aria-valuetext="range.to === null ? t('budget.noHighest') : amount(stops[high]!)">
    </artui-slider>
  </div>
</template>
