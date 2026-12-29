<script setup lang="ts">
import type { ListTarget } from '#shared/schemas/input'
import type { MyLists } from '#shared/schemas/list'
import type { SheetPerson } from './SheetPeople.vue'

export interface PlacedWishes { token: string, title: string, placed: number }
export interface SharePurpose {
  /** `link` ties the wishes to another list or person; `share` hands them to someone, also as a copy;
   *  `both` offers every way at once, for the wishes ticked in edit mode. */
  to: 'share' | 'link' | 'both'
  /** Lists that hold the wish already, so they aren't offered again. */
  there?: string[]
  listsHidden?: boolean
  ownersHidden?: boolean
}

const props = defineProps<{ token: string, wishIds: number[] }>()
const emit = defineEmits<{ placed: [wishIds: number[], landed: PlacedWishes], close: [made: boolean], failed: [], refused: [sentence: string] }>()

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
const purpose = ref<SharePurpose['to']>('share')
const mode = ref<'copy' | 'list' | 'linked'>('copy')
const modes = computed(() => purpose.value === 'link'
  ? [
      { value: 'list', name: t('place.modeList'), hint: t('place.modeListHint', ids.value.length) },
      { value: 'linked', name: t('place.modePerson'), hint: t('share.modeLinkedHint', ids.value.length) },
    ]
  : [
      { value: 'copy', name: t('share.modeCopy'), hint: t('share.modeCopyHint') },
      { value: 'linked', name: t('share.modeLinked'), hint: t('share.modeLinkedHint', ids.value.length) },
      ...(purpose.value === 'both' ? [{ value: 'list', name: t('place.modeList'), hint: t('place.modeListHint', ids.value.length) }] : []),
    ])
const chooser = useTemplateRef<{ focus: () => void }>('chooser')
const mine = ref<MyLists | null>(null)
const target = ref<ListTarget | null>(null)
const nameError = ref('')
const listsShown = ref(true)
const placing = ref(false)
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

watch(target, () => {
  nameError.value = ''
})
watch(mode, () => {
  error.value = ''
})

async function open({ to, there = [], listsHidden = false, ownersHidden = false }: SharePurpose = { to: 'share' }) {
  if (!dialog.value || dialog.value.open || !props.wishIds.length) return
  ids.value = [...props.wishIds]
  purpose.value = to
  mode.value = to === 'link' ? 'list' : 'copy'
  shown.value = !ownersHidden
  listsShown.value = !listsHidden
  mine.value = null
  target.value = null
  nameError.value = ''
  path.value = null
  sent.clear()
  busy.clear()
  done.clear()
  error.value = ''
  status.value = ''
  delivered = 0
  const at = ++opening
  friends.value = []
  $fetch<{ friends: SheetPerson[] }>(`/api/lists/${props.token}/friends`)
    .then((answer) => { if (at === opening) friends.value = answer.friends })
    .catch(() => {})
  if (to !== 'share') {
    $fetch<MyLists>('/api/me/lists')
      .then((answer) => {
        if (at !== opening) return
        mine.value = { lists: answer.lists.filter(list => list.token !== props.token && !there.includes(list.token)), last: answer.last }
      })
      .catch((failure) => { if (at === opening) error.value = parse(failure).message })
  }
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

async function place() {
  if (placing.value || !mine.value) return
  if (!target.value) {
    nameError.value = t('fields.required')
    chooser.value?.focus()
    return
  }
  placing.value = true
  error.value = ''
  const at = opening
  const placed = ids.value
  try {
    const landed = await $fetch<PlacedWishes>(`/api/lists/${props.token}/wishes/place`, {
      method: 'POST',
      body: { ...target.value, wishIds: placed, shown: listsShown.value },
    })
    if (at === opening) dialog.value?.close()
    emit('placed', placed, landed)
  }
  catch (failure) {
    const parsed = parse(failure)
    if (parsed.fields.newList) {
      nameError.value = parsed.fields.newList
      chooser.value?.focus()
    }
    else refused(failure)
  }
  finally {
    placing.value = false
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
          {{ path ? t('share.readyTitle') : t(purpose === 'link' ? 'place.title' : 'share.title', { n: ids.length }, ids.length) }}
        </h2>
        <button type="button" class="icon-button" :aria-label="t('share.close')" @click="dialog?.close()">
          <AppIcon name="close" />
        </button>
      </div>

      <template v-if="!path">
        <fieldset class="share-modes">
          <legend class="share-modes-legend">{{ t(purpose === 'link' ? 'place.how' : 'share.how') }}</legend>
          <label v-for="way in modes" :key="way.value" class="share-mode">
            <input v-model="mode" type="radio" :name="`${id}-mode`" :value="way.value">
            <span class="share-mode-name">{{ way.name }}</span>
            <span class="share-mode-hint">{{ way.hint }}</span>
          </label>
        </fieldset>

        <form v-if="purpose !== 'share'" v-show="mode === 'list'" class="sheet-form" novalidate @submit.prevent="place">
          <ListChooser v-if="mine" ref="chooser" v-model="target" :lists="mine.lists" :last="mine.last" :legend="t('add.which')" :error="nameError" />
          <div class="switch-field">
            <label class="switch">
              <input v-model="listsShown" type="checkbox" role="switch" :aria-describedby="`${id}-lists-shown`">
              {{ t('place.show') }}
            </label>
            <p :id="`${id}-lists-shown`" class="switch-hint">{{ t('place.showHint') }}</p>
          </div>
          <div class="sheet-action">
            <artui-button>
              <button type="submit" :aria-disabled="placing || !mine || undefined">{{ t('place.confirm') }}</button>
            </artui-button>
          </div>
        </form>

        <div v-if="mode === 'linked'" class="switch-field">
          <label class="switch">
            <input v-model="shown" type="checkbox" role="switch" :aria-describedby="`${id}-shown`">
            {{ t('share.show') }}
          </label>
          <p :id="`${id}-shown`" class="switch-hint">{{ t('share.showHint') }}</p>
        </div>

        <div v-if="mode !== 'list' && people.length" class="share-people">
          <p :id="`${id}-people`" class="share-modes-legend">{{ t('share.toFriends') }}</p>
          <SheetPeople :people="people" :busy="busy" :done="done" :aria-labelledby="`${id}-people`" @pick="send" />
        </div>

        <div v-if="mode !== 'list'" class="sheet-action">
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
