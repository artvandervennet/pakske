<script setup lang="ts">
const props = defineProps<{ reload: () => Promise<unknown> }>()
const emit = defineEmits<{ done: [], cancel: [] }>()

const { t } = useI18n()
const id = useId()
const { names } = useGiverNames()
const today = useToday()
const title = ref('')
const from = ref('')
const receivedOn = ref(today.value)
const useBy = ref('')
const note = ref('')
const titleField = useTemplateRef<HTMLInputElement>('titleField')

const { form, pending, message, errors, run } = useForm(async () => {
  await $fetch('/api/received', {
    method: 'POST',
    body: { title: title.value, from: from.value, receivedOn: receivedOn.value || null, useBy: useBy.value || null, note: note.value },
  })
  await props.reload()
  emit('done')
})

onMounted(() => titleField.value?.focus())

function clearDay(field: 'receivedOn' | 'useBy') {
  if (field === 'receivedOn') receivedOn.value = ''
  else useBy.value = ''
  document.getElementById(`${id}-${field === 'receivedOn' ? 'on' : 'by'}`)?.focus()
}

function onKeydown(event: KeyboardEvent) {
  // With an input method, Escape acts on the characters being composed.
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || pending.value) return
  event.preventDefault()
  emit('cancel')
}
</script>

<template>
  <form ref="form" class="form received-add" method="post" novalidate :aria-label="t('got.add')" @submit.prevent="run" @keydown="onKeydown">
    <p v-if="message" class="form-message" role="alert">{{ message }}</p>
    <FormField :id="`${id}-what`" v-slot="field" :label="t('got.what')" :error="errors.title">
      <input :id="`${id}-what`" ref="titleField" v-model="title" name="title" type="text" autocomplete="off" :maxlength="WISH_TITLE_MAX" required :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
    </FormField>
    <div class="got-add-fields">
      <FormField :id="`${id}-from`" v-slot="field" :label="t('got.from')" :error="errors.from">
        <input :id="`${id}-from`" v-model="from" name="from" type="text" autocomplete="off" maxlength="60" :placeholder="t('got.namePlaceholder')" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
        <GiverChips :names="names" :typed="from" @pick="name => (from = name)" />
      </FormField>
      <FormField :id="`${id}-on`" v-slot="field" :label="t('got.receivedOn')" :error="errors.receivedOn">
        <DayPicker :filled="!!receivedOn" @clear="clearDay('receivedOn')">
          <input :id="`${id}-on`" v-model="receivedOn" class="day-input" name="receivedOn" type="date" max="2999-12-31" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
        </DayPicker>
      </FormField>
      <FormField :id="`${id}-by`" v-slot="field" :label="t('got.useBy')" :error="errors.useBy">
        <DayPicker :filled="!!useBy" @clear="clearDay('useBy')">
          <input :id="`${id}-by`" v-model="useBy" class="day-input" name="useBy" type="date" max="2999-12-31" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
        </DayPicker>
      </FormField>
    </div>
    <FormField :id="`${id}-note`" v-slot="field" :label="t('got.note')" :error="errors.note">
      <textarea :id="`${id}-note`" v-model="note" class="gift-note" name="note" rows="2" :maxlength="GIFT_NOTE_MAX" :placeholder="t('got.notePlaceholder')" :aria-describedby="field.describedBy" :aria-invalid="field.invalid" />
    </FormField>
    <div class="actions">
      <artui-button>
        <button data-size="s" type="submit" :aria-disabled="pending || undefined">{{ pending ? t('auth.busy') : t('got.save') }}</button>
      </artui-button>
      <artui-button>
        <button data-size="s" data-variant="secondary" type="button" :aria-disabled="pending || undefined" @click="pending || $emit('cancel')">{{ t('list.deleteCancel') }}</button>
      </artui-button>
    </div>
  </form>
</template>
