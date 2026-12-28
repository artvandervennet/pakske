<script setup lang="ts">
const props = defineProps<{ id: string, value: string | null, min?: string, describedBy?: string, invalid?: boolean }>()
const emit = defineEmits<{ save: [day: string | null], wrong: [], closed: [] }>()

// A date typed by hand passes through dates nobody means, such as the year 2: only a whole day
// is saved, and only what is left in the field when they are done with it is called wrong.
const usable = (day: string) => isDay(day) && day >= (props.min ?? '1900-01-01')

function onChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (usable(input.value) && input.value !== props.value) emit('save', input.value)
}

function onBlur(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.value === (props.value ?? '') && !input.validity.badInput) return
  if (input.value === '' && !input.validity.badInput) return emit('save', null)
  if (!usable(input.value)) emit('wrong')
}
const picker = useTemplateRef('picker')
async function clear() {
  emit('save', null)
  await nextTick()
  document.getElementById(props.id)?.focus()
}
defineExpose({ open: () => picker.value?.open() })
</script>

<template>
  <DayPicker ref="picker" :filled="!!value" @clear="clear" @closed="emit('closed')">
    <input
      :id="id"
      class="day-input"
      type="date"
      :value="value ?? ''"
      :min="min ?? '1900-01-01'"
      max="2999-12-31"
      :aria-describedby="describedBy"
      :aria-invalid="invalid ? 'true' : undefined"
      @change="onChange"
      @blur="onBlur"
    >
  </DayPicker>
</template>
