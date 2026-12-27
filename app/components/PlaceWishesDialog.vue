<script setup lang="ts">
import type { ListTarget } from '#shared/schemas/input'
import type { MyLists } from '#shared/schemas/list'

export interface PlacedWishes { token: string, title: string, placed: number }

const props = defineProps<{ token: string }>()
const emit = defineEmits<{ placed: [wishIds: number[], landed: PlacedWishes] }>()

const { t } = useI18n()
const { parse } = useApiError()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const chooser = useTemplateRef<{ focus: () => void }>('chooser')
const ids = ref<number[]>([])
const mine = ref<MyLists | null>(null)
const target = ref<ListTarget | null>(null)
const shown = ref(true)
const busy = ref(false)
const message = ref('')
const nameError = ref('')
let opening = 0

watch(target, () => {
  nameError.value = ''
  message.value = ''
})

/** `there` are lists that hold the wish already, `named` whether its lists may name each other now. */
async function open(wishIds: number[], there: string[], named: boolean) {
  if (!dialog.value || dialog.value.open || !wishIds.length) return
  const at = ++opening
  ids.value = wishIds
  shown.value = named
  mine.value = null
  target.value = null
  message.value = ''
  nameError.value = ''
  await nextTick()
  dialog.value.showModal()
  try {
    const answer = await $fetch<MyLists>('/api/me/lists')
    if (at !== opening) return
    const left = answer.lists.filter(list => list.token !== props.token && !there.includes(list.token))
    mine.value = { lists: left, last: answer.last }
    await nextTick()
    chooser.value?.focus()
  }
  catch (failure) {
    if (at === opening) message.value = parse(failure).message
  }
}

async function put() {
  if (busy.value || !mine.value) return
  if (!target.value) {
    nameError.value = t('fields.required')
    chooser.value?.focus()
    return
  }
  busy.value = true
  message.value = ''
  try {
    const landed = await $fetch<PlacedWishes>(`/api/lists/${props.token}/wishes/place`, {
      method: 'POST',
      body: { ...target.value, wishIds: ids.value, shown: shown.value },
    })
    dialog.value?.close()
    emit('placed', ids.value, landed)
  }
  catch (failure) {
    const parsed = parse(failure)
    if (parsed.fields.newList) {
      nameError.value = parsed.fields.newList
      chooser.value?.focus()
    }
    else message.value = parsed.message
  }
  finally {
    busy.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="dialog" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-lead`">
    <h2 :id="`${id}-title`">{{ t('place.title', { n: ids.length }, ids.length) }}</h2>
    <p :id="`${id}-lead`">{{ t('place.lead', ids.length) }}</p>
    <form class="place-form" novalidate @submit.prevent="put">
      <template v-if="mine">
        <ListChooser ref="chooser" v-model="target" :lists="mine.lists" :last="mine.last" :legend="t('add.which')" :error="nameError" />
        <div class="switch-field">
          <label class="switch">
            <input v-model="shown" type="checkbox" role="switch" :aria-describedby="`${id}-shown`">
            {{ t('place.show', ids.length) }}
          </label>
          <p :id="`${id}-shown`" class="switch-hint">{{ t('place.showHint') }}</p>
        </div>
      </template>
      <p v-if="message" class="form-message" role="alert">{{ message }}</p>
      <div class="actions">
        <artui-button>
          <button data-variant="secondary" type="button" @click="dialog?.close()">{{ t('listEdit.deleteCancel') }}</button>
        </artui-button>
        <artui-button>
          <button type="submit" :aria-disabled="busy || !mine || undefined">{{ t('place.confirm') }}</button>
        </artui-button>
      </div>
    </form>
  </dialog>
</template>
