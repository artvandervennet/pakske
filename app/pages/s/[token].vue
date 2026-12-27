<script setup lang="ts">
import { SANTA_MIN_MEMBERS, type SantaMember, type SantaView } from '#shared/schemas/santa'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const { t } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()
const undo = useUndo()

const token = String(route.params.token)
const api = `/api/santa/${encodeURIComponent(token)}`
const { data, refresh } = await useFetch<SantaView>(api)
const changes = useChanges(refresh)
const group = computed(() => (data.value?.role === 'member' ? {
  ...data.value,
  title: changes.shown('title', data.value.title),
  members: data.value.members.filter(member => !changes.gone(`member:${member.id}`)),
} : null))
const guest = computed(() => (data.value?.role === 'guest' ? data.value : null))

const guestTitle = computed(() => {
  if (!guest.value) return t('santa.goneTitle')
  return guest.value.state === 'full' ? t('santa.fullTitle') : t('santa.joinTitle', { name: guest.value.organiser, title: guest.value.title })
})
const guestLead = computed(() => {
  if (!guest.value) return t('santa.goneLead')
  return {
    open: t('santa.joinLead'),
    drawn: t('santa.joinLateLead', { name: guest.value.organiser }),
    full: t('santa.fullLead', { title: guest.value.title }),
  }[guest.value.state]
})

useHead({ title: () => group.value?.title ?? guestTitle.value })

const joinList = ref(startingList(guest.value?.mine))
const joining = ref(false)
const joinError = ref('')
const membersTitle = useTemplateRef<HTMLElement>('membersTitle')

async function join() {
  if (joining.value) return
  joining.value = true
  joinError.value = ''
  try {
    await $fetch<unknown>(`${api}/join`, { method: 'POST', body: { list: joinList.value } })
    await refresh()
    await nextTick()
    membersTitle.value?.focus()
  }
  catch (error) {
    joinError.value = parse(error).message
    await refresh()
  }
  finally {
    joining.value = false
  }
}

const organiserName = computed(() => group.value?.members.find(member => member.organiser)?.name ?? '')
const enough = computed(() => (group.value?.members.length ?? 0) >= SANTA_MIN_MEMBERS)
const names = useNames()
const waiting = computed(() => group.value?.members.filter(member => member.waiting) ?? [])
const standing = computed(() => !!group.value?.drawn && !group.value.lapsed)
const toDraw = computed(() => !standing.value || waiting.value.length > 0)
const canDraw = computed(() => !!group.value?.organiser && enough.value && toDraw.value)
const lead = computed(() => {
  if (!group.value) return ''
  const { drawn, lapsed, organiser, waits } = group.value
  if (standing.value && !waiting.value.length) return t('santa.secret')
  if (!drawn && !organiser) return t('santa.drawWaits', { name: organiserName.value })
  if (lapsed && !enough.value) return t('santa.leadLapsedFew', { n: SANTA_MIN_MEMBERS })
  if (lapsed) return organiser ? t('santa.leadLapsed') : t('santa.leadLapsedMember', { organiser: organiserName.value })
  if (!enough.value) return t('santa.drawNeeds', { n: SANTA_MIN_MEMBERS })
  // Before the draw the organiser's buttons say what there is to do.
  if (!drawn) return ''
  if (waits) return organiser ? t('santa.leadYouWaitOrganiser') : t('santa.leadYouWait', { organiser: organiserName.value })
  const who = { names: names(waiting.value.map(member => member.name)), organiser: organiserName.value }
  return t(organiser ? 'santa.leadWaiting' : 'santa.leadWaitingMember', who, waiting.value.length)
})
const hasName = (member: SantaMember) => standing.value && !member.waiting
const me = computed(() => group.value?.members.find(member => member.you))
const nextOrganiser = computed(() => group.value?.members.find(member => !member.organiser)?.name ?? '')

const memberMeta = (member: SantaMember) =>
  [member.organiser ? t('santa.organiser') : '', member.waiting ? t('santa.waiting') : '', member.list ? '' : t('santa.noListYet')].filter(Boolean).join(' · ')

const busy = ref(false)
const status = ref('')
const actionError = ref('')

async function act(request: () => Promise<unknown>, done: string): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  status.value = ''
  actionError.value = ''
  try {
    // A draw goes by who is in the group on the server: someone just taken out leaves it first.
    await changes.settled()
    await request()
    status.value = done
    return true
  }
  catch (error) {
    actionError.value = parse(error).message
    return false
  }
  finally {
    await refresh()
    busy.value = false
  }
}

/** The dialog's answer. Escape sets none, and browsers differ on whether it clears the last one. */
function answer(dialog: HTMLDialogElement | null): string {
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  return choice
}

const inviteSheet = useTemplateRef<{ open: (from?: HTMLElement | null) => void }>('inviteSheet')

const renaming = ref(false)
const renameField = useTemplateRef<{ focus: (select?: boolean) => void }>('renameField')
const renameButton = useTemplateRef<HTMLButtonElement>('renameButton')

async function startRenaming() {
  renaming.value = true
  await nextTick()
  renameField.value?.focus(true)
}
const renameFailure = ref<{ text: string, reason: string } | null>(null)

async function rename(text: string, saved: string): Promise<string | null> {
  const title = cleanText(text, 'line')
  if (title === saved) return null
  renameFailure.value = null
  const failure = await changes.change('title', title, value => $fetch<unknown>(api, { method: 'PATCH', body: { title: value } }))
  if (failure === null) return null
  const parsed = parse(failure)
  const reason = parsed.fields.title ?? parsed.message
  const onTitle = !document.activeElement || document.activeElement === document.body || document.activeElement === renameButton.value
  renameFailure.value = { text, reason }
  renaming.value = true
  await nextTick()
  if (onTitle) renameField.value?.focus()
  return reason
}
async function onRenameDone(how: 'enter' | 'escape' | 'blur') {
  renaming.value = false
  if (how === 'blur') return
  await nextTick()
  renameButton.value?.focus()
}

const drawDialog = useTemplateRef<HTMLDialogElement>('drawDialog')
const pickTitle = useTemplateRef<HTMLElement>('pickTitle')

async function onDrawClose() {
  if (answer(drawDialog.value) !== 'draw') return
  const again = !!group.value?.drawn
  if (!await act(() => $fetch<unknown>(`${api}/draw`, { method: 'POST' }), t(again ? 'santa.redrawDone' : 'santa.drawDone'))) return
  shown.value = false
  await nextTick()
  pickTitle.value?.focus()
}

const shown = ref(false)
const pickName = useTemplateRef<HTMLElement>('pickName')
// The names that roll by before the drawn one shows: everyone in the group but you. Who joined
// after the draw can't be the name, but rolls by all the same.
const reelPeople = computed(() => group.value?.members.filter(member => !member.you) ?? [])
const withReel = ref(false)
const landed = ref(false)
// The reel runs once for a drawn name. Shown again after Hide, which is for when someone looks
// along, the name is there at once; a new draw gives a new name, and a new reel.
let reelFor: number | null = null
async function reveal() {
  const pick = group.value?.pick
  withReel.value = !!pick && pick.id !== reelFor && reelPeople.value.length > 1 && matchMedia('(prefers-reduced-motion: no-preference)').matches
  reelFor = pick?.id ?? null
  landed.value = false
  shown.value = true
  // At the press, not at the landing: a screen reader reads the name at once, and the reel is
  // only for the eye.
  await nextTick()
  pickName.value?.focus()
}

const chosen = ref(group.value?.list ?? null)
const savingList = ref(false)
const listStatus = ref('')
const listError = ref('')
watch(() => group.value?.list, (list) => {
  if (!savingList.value) chosen.value = list ?? null
})

async function saveList(list: string | null) {
  if (savingList.value) return
  savingList.value = true
  chosen.value = list
  listStatus.value = ''
  listError.value = ''
  try {
    await $fetch<unknown>(`${api}/list`, { method: 'PUT', body: { list } })
    listStatus.value = t('santa.listSaved')
  }
  catch (error) {
    listError.value = parse(error).message
  }
  finally {
    await refresh()
    savingList.value = false
    chosen.value = group.value?.list ?? null
  }
}

const removeDialog = useTemplateRef<HTMLDialogElement>('removeDialog')
const leaving = ref<SantaMember | null>(null)

async function askToRemove(member: SantaMember) {
  if (busy.value) return
  leaving.value = member
  await nextTick()
  removeDialog.value?.showModal()
}
async function onRemoveClose() {
  const member = leaving.value
  if (answer(removeDialog.value) !== 'remove' || !member) return
  const done = t(hasName(member) ? 'santa.removedDrawn' : 'santa.removed', { name: member.name })
  status.value = ''
  actionError.value = ''
  const removed = changes.change(`member:${member.id}`, true, () => undo.hold(done, () => $fetch<unknown>(`${api}/members/${member.id}`, { method: 'DELETE', keepalive: true })))
  await nextTick()
  membersTitle.value?.focus()
  const failure = await removed
  if (failure !== null) actionError.value = parse(failure).message
}

const endDialog = useTemplateRef<HTMLDialogElement>('endDialog')
const ending = ref<'leave' | 'delete'>('leave')

async function askToEnd(how: 'leave' | 'delete') {
  if (busy.value) return
  ending.value = how
  await nextTick()
  endDialog.value?.showModal()
}

const goAway = useLeaving()

function onEndClose() {
  const how = answer(endDialog.value)
  if ((how !== 'leave' && how !== 'delete') || busy.value || !group.value) return
  busy.value = true
  actionError.value = ''
  void goAway.leave(`santa:${token}`, { title: group.value.title, how }, localePath('/santa'), () => changes.settled(), () => how === 'delete'
    ? $fetch<unknown>(api, { method: 'DELETE', keepalive: true })
    : $fetch<unknown>(`${api}/leave`, { method: 'POST', keepalive: true }))
}
</script>

<template>
  <div v-if="group">
    <PageHead :title="group.title" :lead="lead">
      <template v-if="group.organiser" #title>
        <h1 v-if="!renaming">
          <button ref="renameButton" type="button" class="title-edit" aria-describedby="santa-rename-hint" @click="startRenaming">{{ group.title }}</button>
        </h1>
        <template v-else>
          <h1 class="visually-hidden">{{ group.title }}</h1>
          <EditableText
            ref="renameField"
            class="title-edit-field"
            :value="group.title"
            :label="t('santa.name')"
            :save="rename"
            :maxlength="80"
            instant
            :failure="renameFailure"
            @done="onRenameDone"
          />
        </template>
        <span id="santa-rename-hint" class="visually-hidden">{{ t('santa.rename') }}</span>
      </template>
      <template #actions>
        <artui-button v-if="group.organiser && toDraw">
          <button type="button" :aria-disabled="!canDraw || busy || undefined" @click="canDraw && !busy && drawDialog?.showModal()">{{ t(group.drawn ? 'santa.redraw' : 'santa.draw') }}</button>
        </artui-button>
        <artui-button>
          <button data-variant="secondary" type="button" @click="inviteSheet?.open($event.currentTarget as HTMLElement)"><AppIcon name="share" />{{ t('santa.invite') }}</button>
        </artui-button>
      </template>
    </PageHead>

    <section v-if="group.drawn" class="band section" data-paint="1" aria-labelledby="santa-pick-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-pick-title" ref="pickTitle" class="section-title" tabindex="-1">{{ t('santa.pickTitle') }}</h2>
        </div>
        <div class="section-body">
          <div class="santa-pick">
            <p v-if="!group.pick">{{ t(group.waits === 'lapsed' ? 'santa.pickLapsed' : group.waits === 'late' ? 'santa.pickLate' : 'santa.pickGone') }}</p>
            <template v-else-if="!shown">
              <p class="santa-pick-note">{{ t('santa.pickHidden') }}</p>
              <artui-button>
                <button type="button" @click="reveal">{{ t('santa.reveal') }}</button>
              </artui-button>
            </template>
            <template v-else>
              <div class="santa-pick-stage">
                <!-- A splash of paint behind the card when the reel lands, outside it so that it
                     stays behind the card's own paint. -->
                <span v-if="landed" class="splatter santa-pick-splash" data-pigment="complement"></span>
                <div ref="pickName" class="santa-pick-card" :data-landed="landed || undefined" tabindex="-1">
                  <SantaReel v-if="withReel" :people="reelPeople" :pick="group.pick" @landed="landed = true" />
                  <template v-else>
                    <PersonPicture :person="group.pick" />
                    <p class="santa-pick-who">
                      <span class="santa-pick-for">{{ t('santa.pickFor') }}</span>
                      <!-- No white space inside the stroke: it would show beside the name. -->
                      <strong class="santa-pick-name"><span class="stroke" data-pigment="stroke">{{ group.pick.name }}</span></strong>
                    </p>
                  </template>
                </div>
              </div>
              <!-- The list's title can give the name away, so it waits for the reel. -->
              <template v-if="!withReel || landed">
                <NuxtLink v-if="group.pick.list" class="button" :to="localePath(`/l/${group.pick.list.token}`)">{{ t('santa.pickList', { title: group.pick.list.title }) }}</NuxtLink>
                <p v-else>{{ t('santa.pickNoList', { name: group.pick.name }) }}</p>
                <p class="santa-pick-note">{{ t('santa.pickAnonymous', { name: group.pick.name }) }}</p>
              </template>
              <button type="button" class="word-button" @click="shown = false">{{ t('santa.hide') }}</button>
            </template>
          </div>
        </div>
      </div>
    </section>

    <section class="band section" :data-paint="group.drawn ? 2 : 1" aria-labelledby="santa-members-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-members-title" ref="membersTitle" class="section-title" tabindex="-1">{{ t('santa.members') }}</h2>
        </div>
        <div class="section-body">
          <!-- Always there, so the words are announced when they appear. -->
          <p class="form-message" role="status">{{ status }}</p>
          <p v-if="actionError" class="form-message" role="alert">{{ actionError }}</p>
          <ul class="rows santa-members">
            <li v-for="member in group.members" :key="member.id" class="row">
              <PersonPicture :person="member" />
              <div :id="`santa-member-${member.id}`" class="row-text">
                <span class="row-title">{{ member.name }}<template v-if="member.you"> ({{ t('santa.you') }})</template></span>
                <NuxtLink v-if="member.list" class="santa-member-list" :to="localePath(`/l/${member.list.token}`)" :aria-label="t('santa.memberList', { name: member.name, title: member.list.title })">{{ member.list.title }}</NuxtLink>
                <span v-if="memberMeta(member)" class="row-meta">{{ memberMeta(member) }}</span>
              </div>
              <artui-button v-if="group.organiser && !member.you">
                <button data-variant="quiet" data-size="s" type="button" :aria-describedby="`santa-member-${member.id}`" :aria-disabled="busy || undefined" @click="askToRemove(member)">{{ t('santa.remove') }}</button>
              </artui-button>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section class="band section" :data-paint="group.drawn ? 3 : 2" aria-labelledby="santa-list-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-list-title" class="section-title">{{ t('santa.yourList') }}</h2>
        </div>
        <div class="section-body">
          <SantaListChoice :model-value="chosen" :lists="group.lists" :legend="t('santa.listLegend')" :hint="t('santa.listHint')" @update:model-value="saveList" />
          <p class="form-message" role="status">{{ listStatus }}</p>
          <p v-if="listError" class="form-message" role="alert">{{ listError }}</p>
          <div class="list-actions">
            <artui-button v-if="group.members.length > 1">
              <button data-variant="quiet" data-size="s" type="button" :aria-disabled="busy || undefined" @click="askToEnd('leave')">{{ t('santa.leave') }}</button>
            </artui-button>
            <artui-button v-if="group.organiser">
              <button data-variant="quiet" data-size="s" type="button" :aria-disabled="busy || undefined" @click="askToEnd('delete')">{{ t('santa.delete') }}</button>
            </artui-button>
          </div>
        </div>
      </div>
    </section>

    <ShareSheet ref="inviteSheet" :title="t('santa.invite')" :note="standing ? t('santa.inviteNoteDrawn') : undefined" :path="route.path" :text="t('santa.inviteShareText', { title: group.title })" />

    <dialog v-if="group.organiser && toDraw" ref="drawDialog" class="dialog" aria-labelledby="santa-draw-title" aria-describedby="santa-draw-text" @close="onDrawClose">
      <h2 id="santa-draw-title">{{ t(group.drawn ? 'santa.redrawTitle' : 'santa.drawTitle', { title: group.title }) }}</h2>
      <p id="santa-draw-text">
        {{ t(group.lapsed ? 'santa.redrawBodyLapsed' : group.drawn ? 'santa.redrawBody' : 'santa.drawBody', { n: group.members.length }) }}
        <template v-if="group.members.length === SANTA_MIN_MEMBERS">{{ ' ' + t('santa.drawBodyThree') }}</template>
      </p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('santa.cancel') }}</button>
        </artui-button>
        <artui-button>
          <button type="submit" value="draw">{{ t(group.drawn ? 'santa.redraw' : 'santa.drawConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog v-if="group.organiser" ref="removeDialog" class="dialog" aria-labelledby="santa-remove-title" aria-describedby="santa-remove-text" @close="onRemoveClose">
      <h2 id="santa-remove-title">{{ t('santa.removeTitle', { name: leaving?.name ?? '' }) }}</h2>
      <p id="santa-remove-text">{{ t(leaving && hasName(leaving) ? 'santa.removeBodyDrawn' : 'santa.removeBody', { name: leaving?.name ?? '' }) }}</p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('santa.cancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="remove">{{ t('santa.removeConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog ref="endDialog" class="dialog" aria-labelledby="santa-end-title" aria-describedby="santa-end-text" @close="onEndClose">
      <h2 id="santa-end-title">{{ t(ending === 'delete' ? 'santa.deleteTitle' : 'santa.leaveTitle', { title: group.title }) }}</h2>
      <p id="santa-end-text">
        <template v-if="ending === 'delete'">
          {{ t('santa.deleteBody') }}
          <template v-if="standing">{{ ' ' + t('santa.deleteBodyDrawn') }}</template>
        </template>
        <template v-else-if="me && hasName(me)">
          {{ t('santa.leaveBodyDrawn', { name: group.organiser ? nextOrganiser : organiserName }) }}
          <template v-if="group.organiser">{{ ' ' + t('santa.leaveBodyOrganiser', { name: nextOrganiser }) }}</template>
          <template v-if="group.members.length - 1 < SANTA_MIN_MEMBERS">{{ ' ' + t('santa.tooFewAfter', { n: group.members.length - 1, min: SANTA_MIN_MEMBERS }, group.members.length - 1) }}</template>
        </template>
        <template v-else>
          {{ t('santa.leaveBody') }}
          <template v-if="group.organiser">{{ ' ' + t('santa.leaveBodyOrganiser', { name: nextOrganiser }) }}</template>
        </template>
      </p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('santa.cancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" :value="ending">{{ t(ending === 'delete' ? 'santa.deleteConfirm' : 'santa.leaveConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>
  </div>

  <div v-else>
    <PageHead :title="guestTitle" :lead="guestLead">
      <template #actions>
        <NuxtLink v-if="!guest || guest.state === 'full'" class="button" data-variant="secondary" :to="localePath('/santa')">{{ t('santa.all') }}</NuxtLink>
      </template>
    </PageHead>

    <section v-if="guest && guest.state !== 'full'" class="band section" data-paint="1" aria-labelledby="santa-join-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-join-title" class="section-title">{{ t('santa.join') }}</h2>
        </div>
        <div class="section-body">
          <form class="form" method="post" novalidate aria-labelledby="santa-join-title" @submit.prevent="join">
            <p>{{ t('santa.joinCount', { n: guest.members }, guest.members) }}</p>
            <SantaListChoice v-model="joinList" :lists="guest.mine.lists" :legend="t('santa.listLegend')" :hint="t('santa.listHint')" />
            <p v-if="joinError" class="form-message" role="alert">{{ joinError }}</p>
            <div class="actions">
              <artui-button>
                <button type="submit" :aria-disabled="joining || undefined">{{ joining ? t('auth.busy') : t('santa.join') }}</button>
              </artui-button>
              <NuxtLink class="button" data-variant="quiet" :to="localePath('/')">{{ t('santa.later') }}</NuxtLink>
            </div>
          </form>
        </div>
      </div>
    </section>

    <section v-if="guest && guest.state !== 'full'" class="band section" data-paint="2" aria-labelledby="santa-how-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-how-title" class="section-title">{{ t('santa.howTitle') }}</h2>
        </div>
        <div class="section-body">
          <ul class="rows">
            <li v-for="n in 3" :key="n" class="row">{{ t(`santa.how${n}`) }}</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
