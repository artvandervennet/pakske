<script setup lang="ts">
// The gift is for the person whose line it is written in, so the form asks for no name.
const props = defineProps<{ forName: string, reload: () => Promise<unknown> }>()
const emit = defineEmits<{ done: [], cancel: [] }>()

const { t } = useI18n()
const id = useId()
const title = ref('')
const inHand = ref(true)
const titleField = useTemplateRef<HTMLInputElement>('titleField')

const { form, pending, message, errors, run } = useForm(async () => {
  await $fetch('/api/home/gifts', {
    method: 'POST',
    body: { title: title.value, forName: props.forName, inHand: inHand.value },
  })
  // The page's answer comes first: what gets the focus next is then what stays.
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
  <form ref="form" class="form gift-note" method="post" novalidate :aria-label="t('home.noteFor', { name: forName })" @submit.prevent="run" @keydown="onKeydown">
    <p v-if="message" class="form-message" role="alert">{{ message }}</p>
    <FormField :id="`${id}-what`" v-slot="field" :label="t('home.ownTitle')" :error="errors.title">
      <input
        :id="`${id}-what`"
        ref="titleField"
        v-model="title"
        type="text"
        autocomplete="off"
        enterkeyhint="done"
        :maxlength="WISH_TITLE_MAX"
        required
        :aria-describedby="field.describedBy"
        :aria-invalid="field.invalid"
      >
    </FormField>
    <label class="switch">
      <input v-model="inHand" type="checkbox" role="switch">
      <span>{{ t('home.ownBought') }}</span>
    </label>
    <div class="actions">
      <artui-button>
        <button data-size="s" type="submit" :aria-disabled="pending || undefined">{{ pending ? t('auth.busy') : t('home.ownSave') }}</button>
      </artui-button>
      <artui-button>
        <button data-size="s" data-variant="secondary" type="button" :aria-disabled="pending || undefined" @click="pending || $emit('cancel')">{{ t('list.deleteCancel') }}</button>
      </artui-button>
    </div>
  </form>
</template>
