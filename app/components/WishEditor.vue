<script setup lang="ts">
import type { OwnerWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useSaving'
import type { WishTickState } from '~/composables/useWishTick'

const props = defineProps<{ wish: OwnerWish, saving: WishSave, tick: WishTickState, token: string, ownsList: boolean }>()
const emit = defineEmits<{ changed: [], link: [], delete: [clearForBuyers: boolean] }>()

const { t } = useI18n()
const { parse } = useApiError()
const localePath = useLocalePath()
const changes = injectListChanges()
const id = useId()

const saveDescription = (text: string, saved: string) => props.saving.save(fieldChange('description', text, saved))

const actionError = computed(() => changes.cardErrors.get(props.wish.id) ?? '')
const root = useTemplateRef<HTMLElement>('root')

const unlinkDialog = useTemplateRef<HTMLDialogElement>('unlinkDialog')
const unlinking = ref<{ id: number, name: string } | null>(null)

async function askToUnlink(owner: { id: number, name: string }) {
  unlinking.value = owner
  await nextTick()
  unlinkDialog.value?.showModal()
}

async function onUnlinkClose() {
  const owner = unlinking.value
  const dialog = unlinkDialog.value
  // Escape sets no answer, and browsers differ on whether it clears the last one: reset it.
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  if (choice !== 'unlink' || !owner) return
  const wishId = props.wish.id
  changes.cardErrors.delete(wishId)
  const failed = changes.unlinkOwner(wishId, owner.id, owner.name)
  const row = root.value?.closest('.wish-row')
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) row?.querySelector<HTMLElement>('.wish-fold')?.focus()
  const failure = await failed
  if (failure !== null) changes.cardErrors.set(wishId, parse(failure).message)
}

const gotError = ref('')
async function send(url: string, options: { method: 'PATCH' | 'DELETE', body?: object }) {
  gotError.value = ''
  try {
    await changes.track($fetch(url, options))
  }
  catch (error) {
    gotError.value = parse(error).message
  }
  emit('changed')
}
const withdraw = () => send(`/api/lists/${props.token}/wishes/${props.wish.id}/purchase`, { method: 'DELETE' })

async function setShown(kind: 'showOwners' | 'showLists', event: Event) {
  const input = event.target as HTMLInputElement
  const wishId = props.wish.id
  changes.cardErrors.delete(wishId)
  const failure = await changes[kind](wishId, input.checked)
  if (failure === null) return
  changes.cardErrors.set(wishId, parse(failure).message)
  await nextTick()
  input.checked = kind === 'showOwners' ? !props.wish.hideOwners : props.wish.listsShown
}

const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const clearForBuyers = ref(false)

function askToDelete() {
  clearForBuyers.value = false
  deleteDialog.value?.showModal()
}

function onDeleteClose() {
  const dialog = deleteDialog.value
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  if (choice !== 'delete') return
  emit('delete', clearForBuyers.value)
}
</script>

<template>
  <div ref="root" class="wish-card-body owner">
    <WishPictureEdit :wish="wish" :saving="saving" />
    <div class="wish-card-column">
      <EditableText
        class="wish-text-edit"
        kind="text"
        show-label
        :value="savedText(wish, 'description')"
        :label="t('edit.description')"
        :placeholder="t('edit.descriptionEmpty')"
        :save="saveDescription"
        :maxlength="2000"
      />
      <WishAmountEdit :wish="wish" :saving="saving" />
      <WishPriceEdit :wish="wish" :saving="saving" />
    </div>
    <div class="wish-card-column">
      <WishLinkEdit :wish="wish" :saving="saving" />
    </div>
  </div>

  <div class="wish-card-foot">
    <WishGive :wish="wish" :tick="tick" />
    <p class="wish-saved" role="status">{{ saving.saved.value ? t('edit.saved') : '' }}</p>
    <artui-button v-if="ownsList" class="wish-delete danger">
      <button data-variant="quiet" data-size="s" type="button" @click="askToDelete">{{ t('listEdit.delete') }}</button>
    </artui-button>
  </div>

  <div v-if="wish.got.length || wish.gives || gotError" class="wish-card-got">
    <p v-if="gotError" class="form-message" role="alert">{{ gotError }}</p>
    <div v-for="gift in wish.got" :key="gift.id" class="got-one">
      <GotFields :gift="gift" @save="change => send(`/api/received/${gift.id}`, { method: 'PATCH', body: change })" />
    </div>
    <p v-if="wish.gives" class="got-gives">
      {{ t('got.gives', wish.gives) }}
      <artui-button><button data-variant="quiet" data-size="s" type="button" @click="withdraw">{{ t('got.withdraw') }}</button></artui-button>
    </p>
  </div>

  <div v-if="ownsList || wish.coOwners.length" class="wish-card-links">
    <section v-if="ownsList && wish.otherLists.length" class="wish-joint" :aria-labelledby="`${id}-lists`">
      <div class="wish-joint-head">
        <h4 :id="`${id}-lists`" class="wish-label">{{ t('joint.alsoOn') }}</h4>
        <label class="switch">
          <input type="checkbox" role="switch" :checked="wish.listsShown" :aria-describedby="`${id}-lists`" @change="event => setShown('showLists', event)">
          {{ t('joint.othersSee') }}
        </label>
      </div>
      <ul class="wish-joint-rows">
        <li v-for="other in wish.otherLists" :key="other.token">
          <NuxtLink class="co-owner-name" :to="localePath(`/l/${other.token}`)">{{ other.title }}</NuxtLink>
        </li>
      </ul>
    </section>
    <section v-if="wish.coOwners.length" class="wish-joint" :aria-labelledby="`${id}-owners`">
      <div class="wish-joint-head">
        <h4 :id="`${id}-owners`" class="wish-label">{{ t('joint.sharedWith') }}</h4>
        <label v-if="wish.sharedWith.length" class="switch">
          <input type="checkbox" role="switch" :checked="!wish.hideOwners" :aria-describedby="`${id}-owners`" @change="event => setShown('showOwners', event)">
          {{ t('joint.othersSee') }}
        </label>
      </div>
      <ul class="wish-joint-rows">
        <li v-for="owner in wish.coOwners" :key="owner.id">
          <span :id="`${id}-owner-${owner.id}`" class="co-owner-name">{{ owner.name }}</span>
          <artui-button v-if="owner.canUnlink">
            <button data-variant="quiet" data-size="s" type="button" :aria-describedby="`${id}-owner-${owner.id}`" @click="askToUnlink(owner)">{{ t('unlink.action') }}</button>
          </artui-button>
        </li>
      </ul>
    </section>
    <artui-button v-if="ownsList" class="wish-link-open">
      <button data-variant="secondary" data-size="s" type="button" @click="emit('link')"><AppIcon name="link" />{{ t('place.open') }}</button>
    </artui-button>
  </div>
  <p v-if="actionError" class="form-message wish-card-error" role="alert">{{ actionError }}</p>

  <dialog v-if="wish.coOwners.length" ref="unlinkDialog" class="dialog" :aria-labelledby="`${id}-unlink-title`" :aria-describedby="`${id}-unlink-text`" @close="onUnlinkClose">
    <h2 :id="`${id}-unlink-title`">{{ t('unlink.title', { name: unlinking?.name ?? '', title: wish.title }) }}</h2>
    <p :id="`${id}-unlink-text`">{{ t('unlink.body', { name: unlinking?.name ?? '' }) }}</p>
    <form method="dialog" class="actions">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('unlink.cancel') }}</button>
      </artui-button>
      <artui-button>
        <button type="submit" value="unlink">{{ t('unlink.confirm') }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>

  <dialog v-if="ownsList" ref="deleteDialog" class="dialog" :aria-labelledby="`${id}-delete-title`" :aria-describedby="`${id}-delete-text`" @close="onDeleteClose">
    <h2 :id="`${id}-delete-title`">{{ t(wish.alsoElsewhere ? 'wish.deleteTitleElsewhere' : 'wish.deleteTitle', { title: wish.title }) }}</h2>
    <p :id="`${id}-delete-text`">{{ t(wish.alsoElsewhere ? 'wish.deleteBodyElsewhere' : 'wish.deleteBody') }}</p>
    <KeptForBuyers v-model="clearForBuyers" />
    <form method="dialog" class="actions">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
      </artui-button>
      <artui-button class="danger">
        <button type="submit" value="delete">{{ t(wish.alsoElsewhere ? 'wish.deleteConfirmElsewhere' : 'wish.deleteConfirm') }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>
</template>
