<script setup lang="ts">
import type { OwnGift } from '#shared/schemas/list'

defineProps<{ names: string[] }>()
const emit = defineEmits<{ added: [gift: OwnGift] }>()

const { t } = useI18n()
const id = useId()
const open = ref(false)
const title = ref('')
const forName = ref('')
const inHand = ref(true)
const start = useTemplateRef<HTMLButtonElement>('start')
const titleField = useTemplateRef<HTMLInputElement>('titleField')

const { form, pending, message, errors, run } = useForm(async () => {
  const gift = await $fetch<OwnGift>('/api/home/gifts', {
    method: 'POST',
    body: { title: title.value, forName: forName.value, inHand: inHand.value },
  })
  emit('added', gift)
  // The name stays in its field: the next thing is often for the same person.
  title.value = ''
  titleField.value?.focus()
})

async function show() {
  open.value = true
  await nextTick()
  titleField.value?.focus()
}

async function close() {
  open.value = false
  title.value = ''
  forName.value = ''
  inHand.value = true
  message.value = ''
  errors.value = {}
  await nextTick()
  start.value?.focus()
}

function onKeydown(event: KeyboardEvent) {
  // With an input method, Escape acts on the characters being composed.
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || pending.value) return
  event.preventDefault()
  close()
}
</script>

<template>
  <div v-if="!open" class="quick-add">
    <button ref="start" type="button" class="quick-add-start" @click="show">
      <span class="quick-add-plus"><AppIcon name="plus" /></span>
      <span class="quick-add-label">{{ t('home.ownAdd') }}</span>
    </button>
  </div>
  <form v-else ref="form" class="form own-gift-add" method="post" novalidate :aria-labelledby="`${id}-title`" @submit.prevent="run" @keydown="onKeydown">
    <h3 :id="`${id}-title`" class="given-for">{{ t('home.ownAddTitle') }}</h3>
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
    <FormField :id="`${id}-for`" v-slot="field" :label="t('home.ownFor')" :hint="t('home.ownForHint')" :error="errors.forName">
      <input
        :id="`${id}-for`"
        v-model="forName"
        type="text"
        autocomplete="off"
        enterkeyhint="done"
        maxlength="60"
        required
        :list="`${id}-names`"
        :aria-describedby="field.describedBy"
        :aria-invalid="field.invalid"
      >
      <datalist :id="`${id}-names`">
        <option v-for="name in names" :key="name" :value="name" />
      </datalist>
    </FormField>
    <label class="switch">
      <input v-model="inHand" type="checkbox" role="switch">
      <span>{{ t('home.ownBought') }}</span>
    </label>
    <div class="actions">
      <art-button>
        <button type="submit" :aria-disabled="pending || undefined">{{ pending ? t('auth.busy') : t('home.ownSave') }}</button>
      </art-button>
      <art-button variant="secondary">
        <button type="button" @click="close">{{ t('list.deleteCancel') }}</button>
      </art-button>
    </div>
  </form>
</template>
