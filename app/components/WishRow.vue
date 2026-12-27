<script setup lang="ts">
import type { WishView } from '#shared/schemas/list'

const props = defineProps<{
  wish: WishView
  token: string
  open: boolean
  owners: string[]
  viewerOwnsList: boolean
  refresh: () => Promise<unknown>
  editMode?: boolean
  bare?: boolean
  /** It stands in the group of what the owner got, which says so already. */
  filed?: boolean
}>()
const emit = defineEmits<{
  toggle: []
  changed: []
  ticked: [reason?: 'gone']
  added: [list: { token: string, title: string }]
  removed: []
  share: []
  link: []
  delete: [clearForBuyers: boolean]
}>()

const { t, locale } = useI18n()
const { line: lineOf, amountTag } = useWishStatus()
const names = useNames()

const listChanges = injectListChanges()
const tick = useWishTick(() => props.wish, () => props.token, reason => emit('ticked', reason), () => listChanges.servedAt.value, listChanges)

const { user } = useUserSession()
const { isAnonymous } = useBuyAnonymously()
const shownWish = computed(() => withMine(props.wish, tick.mine, { name: user.value?.displayName ?? null, anonymous: isAnonymous(props.wish) }))

const detailsId = computed(() => `wish-${props.wish.id}-details`)
const addId = computed(() => `wish-${props.wish.id}-add`)
const line = computed(() => lineOf(shownWish.value))
const amount = computed(() => amountTag(props.wish))
const shownPriceOf = useShownPrice()
const price = computed(() => (props.wish.price ? shownPriceOf(props.wish.price).text : null))
const removed = computed(() => props.wish.role === 'buyer' && props.wish.removed && !props.bare)
const mine = computed(() => givenByMe(shownWish.value))
const crossedOut = computed(() => isCrossedOut(shownWish.value))
const got = computed(() => props.wish.role === 'owner' && crossedOut.value)
const today = useToday()
const giveDay = computed(() => {
  const wish = shownWish.value
  if (wish.role !== 'buyer' || !wish.mine || !wish.giveOn) return null
  return t(wish.given ? 'giveDay.given' : 'giveDay.on', { day: shortDay(wish.giveOn, today.value, locale.value) })
})
// The question comes with a tick made here and now, not on every row that was ticked before.
const justTicked = ref(false)
watch(() => tick.mine, (mine, before) => {
  if (mine === 0) justTicked.value = false
  else if (before === 0) justTicked.value = true
})
const askDay = computed(() => justTicked.value && !props.bare && !props.editMode)
const ownerTag = computed(() => {
  const tag = wishOwnerTag(props.wish, props.viewerOwnsList)
  if (!tag) return null
  return 'names' in tag ? t(tag.key, { names: names(tag.names) }) : t(tag.key)
})
const listsTag = computed(() => (props.wish.alsoOn.length && !removed.value ? t('wish.alsoOn', { names: names(props.wish.alsoOn) }) : null))

const ownWish = computed(() => (props.wish.role === 'owner' ? props.wish : null))
const editing = computed(() => props.open && ownWish.value !== null)
const cardOwnerTag = computed(() => (ownWish.value && props.wish.sharedWith.length ? null : ownerTag.value))
const cardListsTag = computed(() => (ownWish.value && props.viewerOwnsList ? null : listsTag.value))
const cardAmount = computed(() => (ownWish.value ? null : amount.value))

const saving = useWishSave(() => props.wish.id, () => props.token, () => props.refresh())
const saveTitle = (text: string, saved: string) => saving.save(fieldChange('title', text, saved))

const row = useTemplateRef<HTMLElement>('row')

const details = useTemplateRef<HTMLElement>('details')
const { motion, press, onTransitionDone } = useFoldMotion({ shown: () => props.open, part: () => details.value, stop: () => !!props.editMode })
const shown = computed(() => props.open || motion.value === 'closing')

// A drag that selects the name ends in a click too. The row stays as it is then: opening it
// would replace the head, and the selection with it. Only the press that began on the name
// counts, so a selection that is still there doesn't keep the rest of the row from opening,
// and a key press always opens.
let pressedOnTitle = false
function onTogglePress(event: PointerEvent) {
  pressedOnTitle = (event.target as Element).closest('.wish-title') !== null
}
function onToggleClick(event: MouseEvent) {
  const selecting = pressedOnTitle && event.detail > 0
  pressedOnTitle = false
  const selection = window.getSelection()
  const title = toggleButton.value?.querySelector('.wish-title')
  if (selecting && title && selection && !selection.isCollapsed && selection.containsNode(title, true)) return
  toggle()
}

async function toggle() {
  if (isTemp(props.wish.id)) {
    if ((await listChanges.real(props.wish.id)) === null) return
    await nextTick()
  }
  if (!editing.value) return press(() => emit('toggle'))
  const unsaved = row.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (unsaved) return (unsaved.querySelector<HTMLElement>('button, input') ?? unsaved).focus()
  saving.whenSaved(() => press(() => emit('toggle')))
}

const canAdd = computed(() => props.wish.role === 'buyer' && !props.wish.removed)
const hasOwners = computed(() => props.owners.length > 0 || props.wish.sharedWith.length > 0)
const adding = ref(false)
const addButton = useTemplateRef<HTMLButtonElement>('addButton')

async function onAdded(list: { token: string, title: string }) {
  adding.value = false
  await nextTick()
  addButton.value?.focus()
  emit('added', list)
}

const toggleButton = useTemplateRef<HTMLButtonElement>('toggleButton')
const foldButton = useTemplateRef<HTMLButtonElement>('foldButton')
watch(() => props.open, async (open) => {
  // Asked before the head is replaced: afterwards the focus has already dropped to the page.
  const inside = row.value?.contains(document.activeElement)
  if (!open) adding.value = false
  await nextTick()
  if (inside) (open ? foldButton : toggleButton).value?.focus()
})

async function settle(): Promise<boolean> {
  if (saving.busy.value) {
    await new Promise<void>((resolve) => {
      const stop = watch(saving.busy, (busy) => {
        if (busy) return
        stop()
        resolve()
      })
    })
  }
  await nextTick()
  const unsaved = row.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (!unsaved) return true
  ;(unsaved.querySelector<HTMLElement>('button, input') ?? unsaved).focus()
  return false
}

defineExpose({ settle })
</script>

<template>
  <li
    :id="`wish-${wish.id}`"
    ref="row"
    class="wish-row"
    :class="{ open, removed, mine, 'edit-mode': editMode, done: crossedOut, got }"
    :data-fold="motion ?? undefined"
    @transitionend="onTransitionDone"
    @transitioncancel="onTransitionDone"
  >
    <div v-if="!open" class="wish-head">
      <slot name="tick">
        <WishTick v-if="wish.role !== 'anon'" :wish="wish" :tick="tick" />
      </slot>
      <WishThumb :wish="wish" />
      <label v-if="editMode" class="wish-toggle" :for="`pick-${wish.id}`">
        <span class="wish-title">{{ wish.title }}</span>
        <span v-if="line" class="wish-line">{{ line }}</span>
      </label>
      <button
        v-else
        ref="toggleButton"
        type="button"
        class="wish-toggle"
        aria-expanded="false"
        :aria-controls="detailsId"
        @pointerdown="onTogglePress"
        @click="onToggleClick"
      >
        <span class="wish-title"><span class="wish-title-words">{{ wish.title }}</span></span>
        <span v-if="line" class="wish-line">{{ line }}</span>
        <span v-if="giveDay && !askDay" class="wish-line">{{ giveDay }}</span>
      </button>
      <div v-if="amount || removed || ownerTag || listsTag || price || (got && !filed)" class="wish-tags">
        <span v-if="got && !filed" class="tape got-stamp">{{ t('got.stamp') }}</span>
        <span v-if="removed" class="tape" data-pigment="complement">{{ t('wish.removed') }}</span>
        <span v-if="ownerTag" class="tape wish-owner-tag">{{ ownerTag }}</span>
        <span v-if="listsTag" class="tape wish-owner-tag">{{ listsTag }}</span>
        <span v-if="amount" class="tape">{{ amount }}</span>
        <span v-if="price" class="wish-price"><span class="visually-hidden">{{ t('wish.price') }}</span> {{ price }}</span>
      </div>
      <span v-if="!editMode" class="wish-chevron"><AppIcon name="chevron" /></span>
      <slot name="end" />
      <GiveDay v-if="askDay && shownWish.role === 'buyer'" class="wish-give-day" :wish="shownWish" :tick="tick" :owners="owners" />
      <p v-if="tick.message" :id="tick.messageId" class="wish-tick-message" role="alert">{{ tick.message }}</p>
    </div>

    <div v-else class="wish-card-head">
      <div class="wish-card-heading">
        <template v-if="ownWish">
          <h3 class="visually-hidden">{{ wish.title }}</h3>
          <EditableText class="wish-title-edit" :value="wish.title" :label="t('edit.title')" :save="saveTitle" :maxlength="WISH_TITLE_MAX" :over-limit="t('fields.title_too_long')" instant />
        </template>
        <h3 v-else class="wish-card-title">{{ wish.title }}</h3>
        <div v-if="cardAmount || removed || cardOwnerTag || cardListsTag" class="wish-tags">
          <span v-if="removed" class="tape" data-pigment="complement">{{ t('wish.removed') }}</span>
          <span v-if="cardOwnerTag" class="tape wish-owner-tag">{{ cardOwnerTag }}</span>
          <span v-if="cardListsTag" class="tape wish-owner-tag">{{ cardListsTag }}</span>
          <span v-if="cardAmount" class="tape">{{ cardAmount }}</span>
        </div>
      </div>
      <div class="wish-card-actions">
        <button v-if="ownWish && viewerOwnsList" type="button" class="icon-button worded" @click="emit('share')">
          <AppIcon name="share" />
          <span class="icon-button-words">{{ t('joint.make') }}</span>
        </button>
        <button
          v-if="canAdd"
          ref="addButton"
          type="button"
          class="icon-button worded"
          :aria-expanded="adding ? 'true' : 'false'"
          :aria-controls="addId"
          @click="adding = !adding"
        >
          <AppIcon name="add-to-list" />
          <span class="icon-button-words">{{ t('add.open') }}</span>
        </button>
        <button
          ref="foldButton"
          type="button"
          class="icon-button wish-fold"
          aria-expanded="true"
          :aria-controls="detailsId"
          :aria-label="t('wish.close', { title: wish.title })"
          @click="toggle"
        >
          <span class="wish-fold-face"><AppIcon name="chevron" /></span>
        </button>
      </div>
    </div>

    <div :id="detailsId" ref="details" class="wish-details" :hidden="!shown" :inert="motion === 'closing' || undefined">
      <div v-if="shown" class="wish-details-content">
        <slot name="message" />
        <div v-if="canAdd" :id="addId" class="wish-card-add" :hidden="!adding">
          <AddToMyList v-if="adding && wish.role === 'buyer'" :wish="wish" :token="token" :can-link="hasOwners" @added="onAdded" @removed="emit('removed')" />
        </div>
        <WishEditor v-if="ownWish" :wish="ownWish" :saving="saving" :tick="tick" :token="token" :owns-list="viewerOwnsList" @changed="emit('changed')" @link="emit('link')" @delete="clear => emit('delete', clear)" />
        <WishBuyerDetails v-else :wish="shownWish" :token="token" :owners="owners" :tick="tick" :bare="bare" @changed="emit('changed')" />
      </div>
    </div>
  </li>
</template>
