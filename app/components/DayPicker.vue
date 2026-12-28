<script setup lang="ts">
// artui's calendar around the date input in the slot. The input stays the field: it is typed in,
// and it hears `change` when a day is picked.
defineProps<{ filled: boolean }>()
const emit = defineEmits<{ clear: [], closed: [] }>()

const { t, locale } = useI18n()
const root = useTemplateRef<HTMLElement>('root')
const part = (name: string) => root.value?.shadowRoot?.querySelector<HTMLElement>(`[part="${name}"]`)

// The names artui gives these buttons are only in English.
onMounted(() => {
  part('trigger')?.setAttribute('aria-label', t('day.open'))
  part('close-button')?.setAttribute('aria-label', t('day.close'))
  part('dialog')?.addEventListener('close', () => emit('closed'))
})
// artui names the months' buttons right after it says which month it draws.
function onMonth() {
  queueMicrotask(() => {
    const [previous, next] = root.value?.shadowRoot?.querySelectorAll('[part="nav-button"]') ?? []
    previous?.setAttribute('aria-label', t('day.previous'))
    next?.setAttribute('aria-label', t('day.next'))
  })
}

// Escape in the calendar closes the calendar, and not also the form or the wish it stands in.
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && event.composedPath().includes(part('dialog') as EventTarget)) event.stopPropagation()
}

defineExpose({ open: () => part('trigger')?.click() })
</script>

<template>
  <div class="day-picker">
    <artui-datepicker ref="root" :locale="locale" week-start="monday" @artui-month-change="onMonth" @keydown="onKeydown">
      <slot />
    </artui-datepicker>
    <button v-if="filled" type="button" class="icon-button" :aria-label="t('day.clear')" :title="t('day.clear')" @click="emit('clear')">
      <AppIcon name="close" />
    </button>
  </div>
</template>
