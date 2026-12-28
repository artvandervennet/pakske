<script setup lang="ts">
import type { ListTarget } from '#shared/schemas/input'
import type { BuyerWish, MyLists } from '#shared/schemas/list'

const props = defineProps<{ wish: BuyerWish, token: string, canLink: boolean }>()
const emit = defineEmits<{ added: [list: { token: string, title: string }], removed: [] }>()

const { t } = useI18n()
const { parse } = useApiError()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const heading = useTemplateRef<HTMLElement>('heading')
const mine = ref<MyLists | null>(null)
const target = ref<ListTarget | null>(null)
const mode = ref<'copy' | 'link'>('copy')
const modes = computed(() => [
  { value: 'copy', name: t('add.copy'), hint: t('add.copyHint') },
  { value: 'link', name: t('add.linked'), hint: t('add.linkedHint') },
])
const way = computed(() => (props.canLink ? mode.value : 'copy'))
const shown = ref(true)
const busy = ref(false)
const message = ref('')
const nameError = ref('')
const chooser = useTemplateRef<{ focus: () => void }>('chooser')
let opening = 0

async function open() {
  if (!dialog.value || dialog.value.open) return
  mine.value = null
  target.value = null
  mode.value = 'copy'
  shown.value = true
  message.value = ''
  nameError.value = ''
  const at = ++opening
  $fetch<MyLists>('/api/me/lists')
    .then((answer) => { if (at === opening) mine.value = answer })
    .catch((error) => { if (at === opening) message.value = parse(error).message })
  await nextTick()
  dialog.value.showModal()
  heading.value?.focus()
}

watch(target, () => (nameError.value = ''))

async function add() {
  if (busy.value || !mine.value) return
  if (!target.value) {
    nameError.value = t('fields.required')
    chooser.value?.focus()
    return
  }
  busy.value = true
  const at = opening
  message.value = ''
  try {
    const landed = await $fetch<{ token: string, title: string }>(
      `/api/lists/${props.token}/wishes/${props.wish.id}/${way.value}`,
      { method: 'POST', body: way.value === 'link' ? { ...target.value, hidden: !shown.value } : target.value },
    )
    if (at === opening) dialog.value?.close()
    emit('added', { token: landed.token, title: landed.title })
  }
  catch (error) {
    const parsed = parse(error)
    if (parsed.code === 'wish_removed') {
      dialog.value?.close()
      return emit('removed')
    }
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
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close()
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="dialog sheet" :aria-labelledby="`${id}-title`" @click="onClick">
    <div class="sheet-body">
      <div class="sheet-head">
        <h2 :id="`${id}-title`" ref="heading" tabindex="-1">{{ t('add.title', { title: wish.title }) }}</h2>
        <button type="button" class="icon-button" :aria-label="t('share.close')" @click="dialog?.close()">
          <AppIcon name="close" />
        </button>
      </div>

      <form class="sheet-form" novalidate @submit.prevent="add">
        <fieldset v-if="canLink" class="share-modes">
          <legend class="share-modes-legend">{{ t('add.how') }}</legend>
          <label v-for="one in modes" :key="one.value" class="share-mode">
            <input v-model="mode" type="radio" :name="`${id}-mode`" :value="one.value">
            <span class="share-mode-name">{{ one.name }}</span>
            <span class="share-mode-hint">{{ one.hint }}</span>
          </label>
        </fieldset>
        <p v-else class="switch-hint">{{ t('add.copyHint') }}</p>

        <ListChooser v-if="mine" ref="chooser" v-model="target" :lists="mine.lists" :last="mine.last" :legend="t('add.which')" :error="nameError" />

        <div v-if="way === 'link'" class="switch-field">
          <label class="switch">
            <input v-model="shown" type="checkbox" role="switch" :aria-describedby="`${id}-shown`">
            {{ t('share.show') }}
          </label>
          <p :id="`${id}-shown`" class="switch-hint">{{ t('share.showHint') }}</p>
        </div>

        <p v-if="message" class="form-message" role="alert">{{ message }}</p>
        <div class="sheet-action">
          <artui-button>
            <button type="submit" :aria-disabled="busy || !mine || undefined">{{ t('add.open') }}</button>
          </artui-button>
        </div>
      </form>
    </div>
  </dialog>
</template>
