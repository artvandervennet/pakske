<script setup lang="ts">
import type { SheetPerson } from './SheetPeople.vue'

const props = defineProps<{ token: string, title: string, text: string, owner: boolean }>()
const emit = defineEmits<{ refused: [sentence: string] }>()

const { t } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()

type Friend = SheetPerson & { shown: boolean, invited: boolean }
type Mode = 'share' | 'invite'

const sheet = useTemplateRef<{ open: (from?: HTMLElement | null) => void, isOpen: () => boolean }>('sheet')
const mode = ref<Mode>('share')
const friends = ref<Friend[]>([])
// The invitation link, once the server gave it. The buttons that hand it on wait for it:
// Safari only copies during the press itself, so it can't be fetched after one.
const invitePath = ref<string | null>(null)
const busy = reactive(new Set<number>())
const done = reactive(new Set<number>())
const error = ref('')
const status = ref('')
let opening = 0

const inviting = computed(() => mode.value === 'invite')
const path = computed(() => (inviting.value ? invitePath.value : localePath(`/l/${props.token}`)))
const people = computed(() => friends.value.filter(friend => done.has(friend.id) || !(inviting.value ? friend.invited : friend.shown)))

function open(how: Mode, from?: HTMLElement | null) {
  mode.value = how
  invitePath.value = null
  friends.value = []
  busy.clear()
  done.clear()
  error.value = ''
  status.value = ''
  const mine = ++opening
  sheet.value?.open(from)
  if (props.owner) {
    $fetch<{ friends: Friend[] }>(`/api/lists/${props.token}/friends`)
      .then((answer) => { if (mine === opening) friends.value = answer.friends })
      .catch(() => {})
  }
  if (how === 'invite') {
    $fetch<{ invite: string }>(`/api/lists/${props.token}/invites`, { method: 'POST', body: { kind: 'list' } })
      .then((made) => { if (mine === opening) invitePath.value = localePath(`/j/${made.invite}`) })
      .catch((failure) => { if (mine === opening) error.value = parse(failure).message })
  }
}

async function pick(person: SheetPerson) {
  const friend = friends.value.find(one => one.id === person.id)
  if (!friend || busy.has(friend.id) || done.has(friend.id)) return
  const invites = inviting.value
  const mine = opening
  busy.add(friend.id)
  error.value = ''
  const said = t(invites ? 'share.nowInvited' : 'share.nowShown', { name: friend.name })
  if (invites) friend.invited = true
  else friend.shown = true
  status.value = said
  done.add(friend.id)
  const shown = new Promise(resolve => setTimeout(resolve, 1200))
  try {
    await $fetch<unknown>(`/api/lists/${props.token}/friends/${friend.id}`, { method: 'PUT', body: invites ? { invited: true } : { shown: true } })
    await shown
    if (mine === opening) done.delete(friend.id)
  }
  catch (failure) {
    const reason = parse(failure).message
    if (mine !== opening || !sheet.value?.isOpen()) return emit('refused', t('list.shareRefused', { name: friend.name, reason }))
    if (invites) friend.invited = false
    else friend.shown = false
    done.delete(friend.id)
    if (status.value === said) status.value = ''
    error.value = reason
  }
  finally {
    if (mine === opening) busy.delete(friend.id)
  }
}

defineExpose({ open })
</script>

<template>
  <ShareSheet
    ref="sheet"
    :title="inviting ? t('share.inviteTitle') : t('share.open')"
    :note="inviting ? t('share.asOwnerNote') : undefined"
    :path="path"
    :feed="inviting ? null : `${localePath(`/l/${token}`)}/feed.xml`"
    :text="inviting ? t('list.inviteShareText', { title }) : text"
    :people="people"
    :people-label="inviting ? t('share.friendsInvite') : t('share.friends')"
    :busy="busy"
    :done="done"
    :error="error"
    :status="status"
    @pick="pick"
  />
</template>
