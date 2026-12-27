<script setup lang="ts">
const props = defineProps<{ names: string[], reload: () => Promise<unknown> }>()
const emit = defineEmits<{ done: [], cancel: [] }>()

const { t } = useI18n()
const id = useId()
const today = useToday()
const title = ref('')
const from = ref('')
const receivedOn = ref(today.value)
const useBy = ref('')
const titleField = useTemplateRef<HTMLInputElement>('titleField')

const { form, pending, message, errors, run } = useForm(async () => {
  await $fetch('/api/received', {
    method: 'POST',
    body: { title: title.value, from: from.value, receivedOn: receivedOn.value || null, useBy: useBy.value || null },
  })
  await props.reload()
  emit('done')
})

onMounted(() => titleField.value?.focus())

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
    <div class="got-fields">
      <FormField :id="`${id}-from`" v-slot="field" :label="t('got.from')" :error="errors.from">
        <input :id="`${id}-from`" v-model="from" name="from" type="text" autocomplete="off" maxlength="60" :list="`${id}-names`" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
        <datalist :id="`${id}-names`">
          <option v-for="name in names" :key="name" :value="name" />
        </datalist>
      </FormField>
      <FormField :id="`${id}-on`" v-slot="field" :label="t('got.receivedOn')" :error="errors.receivedOn">
        <input :id="`${id}-on`" v-model="receivedOn" class="day-input" name="receivedOn" type="date" max="2999-12-31" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
      </FormField>
      <FormField :id="`${id}-by`" v-slot="field" :label="t('got.useBy')" :error="errors.useBy">
        <input :id="`${id}-by`" v-model="useBy" class="day-input" name="useBy" type="date" max="2999-12-31" :aria-describedby="field.describedBy" :aria-invalid="field.invalid">
      </FormField>
    </div>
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
