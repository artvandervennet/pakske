<script setup lang="ts">
import type { SheetPerson } from './SheetPeople.vue'

const props = defineProps<{ token: string, wishIds: number[] }>()
const emit = defineEmits<{ close: [made: boolean], failed: [], refused: [sentence: string] }>()

const { t } = useI18n()
const { parse } = useApiError()
const localePath = useLocalePath()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const heading = useTemplateRef<HTMLElement>('heading')
const linkBox = useTemplateRef<{ focus: () => void, share: () => Promise<boolean> }>('linkBox')

const ids = ref<number[]>([])
const shareWords = computed(() => ({
  title: t('site.name'),
  text: t(mode.value === 'copy' ? 'share.copyShareText' : 'share.linkedShareText', { n: ids.value.length }, ids.value.length),
}))
const mode = ref<'copy' | 'linked'>('copy')
const shown = ref(true)
const path = ref<string | null>(null)
const friends = ref<SheetPerson[]>([])
const sent = reactive(new Set<number>())
const busy = reactive(new Set<number>())
const done = reactive(new Set<number>())
const making = ref(false)
const error = ref('')
const status = ref('')
let opening = 0
const inFlight = new Set<Promise<boolean>>()
let delivered = 0

const people = computed(() => friends.value.filter(friend => done.has(friend.id) || !sent.has(friend.id)))

async function open() {
  if (!dialog.value || dialog.value.open || !props.wishIds.length) return
  ids.value = [...props.wishIds]
  mode.value = 'copy'
  shown.value = true
  path.value = null
  sent.clear()
  busy.clear()
  done.clear()
  error.value = ''
  status.value = ''
  delivered = 0
  const mine = ++opening
  friends.value = []
  $fetch<{ friends: SheetPerson[] }>(`/api/lists/${props.token}/friends`)
    .then((answer) => { if (mine === opening) friends.value = answer.friends })
    .catch(() => {})
  await nextTick()
  dialog.value.showModal()
  heading.value?.focus()
}

function refused(failure: unknown) {
  const parsed = parse(failure)
  error.value = parsed.fields.wishIds ? t('joint.tooMany') : parsed.message
  emit('failed')
}

const invitation = () => ({ kind: 'wishes', mode: mode.value, wishIds: ids.value, hidden: mode.value === 'linked' && !shown.value })

async function send(friend: SheetPerson) {
  if (busy.has(friend.id) || done.has(friend.id) || sent.has(friend.id)) return
  const mine = opening
  busy.add(friend.id)
  error.value = ''
  const said = t('share.nowSent', { name: friend.name })
  sent.add(friend.id)
  status.value = said
  done.add(friend.id)
  const shown = new Promise(resolve => setTimeout(resolve, 1200))
  // Read at the press: the person may switch between Kopie and Samen while it is on its way.
  const body = { ...invitation(), friends: [friend.id] }
  const request = $fetch<unknown>(`/api/lists/${props.token}/invites`, { method: 'POST', body })
  const answered = request.then(() => {
    if (mine === opening) delivered++
    return true
  }, () => false)
  inFlight.add(answered)
  try {
    await request
    await shown
    if (mine === opening) done.delete(friend.id)
  }
  catch (failure) {
    sent.delete(friend.id)
    if (mine !== opening || !dialog.value?.open) {
      const parsed = parse(failure)
      emit('refused', t('list.shareRefused', { name: friend.name, reason: parsed.fields.wishIds ? t('joint.tooMany') : parsed.message }))
      emit('failed')
      return
    }
    done.delete(friend.id)
    if (status.value === said) status.value = ''
    refused(failure)
  }
  finally {
    inFlight.delete(answered)
    if (mine === opening) busy.delete(friend.id)
  }
}

async function make() {
  if (making.value) return
  making.value = true
  error.value = ''
  try {
    const made = await $fetch<{ invite: string }>(`/api/lists/${props.token}/invites`, {
      method: 'POST',
      body: invitation(),
    })
    path.value = localePath(`/j/${made.invite}`)
    await nextTick()
    linkBox.value?.focus()
    void linkBox.value?.share()
  }
  catch (failure) {
    refused(failure)
  }
  finally {
    making.value = false
  }
}

function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close()
}

async function onClose() {
  // Escape sets no value, and browsers differ on whether it clears the last one: reset it.
  if (dialog.value) dialog.value.returnValue = ''
  const mine = opening
  const made = path.value !== null
  await Promise.all([...inFlight])
  if (mine === opening) emit('close', made || delivered > 0)
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="dialog sheet" :aria-labelledby="`${id}-title`" @click="onClick" @close="onClose">
    <div class="sheet-body">
      <div class="sheet-head">
        <h2 :id="`${id}-title`" ref="heading" tabindex="-1">
          {{ path ? t('share.readyTitle') : t('share.title', { n: ids.length }, ids.length) }}
        </h2>
        <button type="button" class="icon-button" :aria-label="t('share.close')" @click="dialog?.close()">
          <AppIcon name="close" />
        </button>
      </div>

      <template v-if="!path">
        <fieldset class="share-modes">
          <legend class="share-modes-legend">{{ t('share.how') }}</legend>
          <label class="share-mode">
            <input v-model="mode" type="radio" :name="`${id}-mode`" value="copy">
            <span class="share-mode-name">{{ t('share.modeCopy') }}</span>
            <span class="share-mode-hint">{{ t('share.modeCopyHint') }}</span>
          </label>
          <label class="share-mode">
            <input v-model="mode" type="radio" :name="`${id}-mode`" value="linked">
            <span class="share-mode-name">{{ t('share.modeLinked') }}</span>
            <span class="share-mode-hint">{{ t('share.modeLinkedHint', ids.length) }}</span>
          </label>
        </fieldset>
        <div v-if="mode === 'linked'" class="switch-field">
          <label class="switch">
            <input v-model="shown" type="checkbox" role="switch" :aria-describedby="`${id}-shown`">
            {{ t('share.show') }}
          </label>
          <p :id="`${id}-shown`" class="switch-hint">{{ t('share.showHint') }}</p>
        </div>

        <div v-if="people.length" class="share-people">
          <p :id="`${id}-people`" class="share-modes-legend">{{ t('share.toFriends') }}</p>
          <SheetPeople :people="people" :busy="busy" :done="done" :aria-labelledby="`${id}-people`" @pick="send" />
        </div>

        <div class="sheet-action">
          <artui-button>
            <button data-variant="secondary" type="button" :aria-disabled="making || undefined" @click="make">
              <AppIcon name="link" />{{ t('share.make') }}
            </button>
          </artui-button>
        </div>
      </template>
      <OneTimeLink v-else ref="linkBox" :path="path" :text="mode === 'copy' ? t('share.copyLinkText') : t('share.linkedLinkText')" :share="shareWords" />

      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </div>
  </dialog>
</template>
