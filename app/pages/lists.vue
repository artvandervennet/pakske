<script setup lang="ts">
import type { ListsView } from '#shared/schemas/list'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const { loggedIn } = useUserSession()
const { parse } = useApiError()
const names = useNames()

useHead({ title: () => t('lists.title') })

const { data, error, refresh } = await useFetch<ListsView>('/api/lists')
const loadError = computed(() => (error.value ? parse(error.value).message : ''))
const changes = useChanges(refresh)
const leaving = useLeaving()
onBeforeUnmount(leaving.seen)
const owned = computed(() => (data.value?.owned ?? []).filter(list => !changes.gone(`list:${list.token}`) && !leaving.hides(`list:${list.token}`)))
const opened = computed(() => (data.value?.opened ?? []).filter(list => !changes.gone(`list:${list.token}`)))

// The field is the source; the address only follows it, so a slow navigation can never overwrite
// what is being typed.
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const searching = computed(() => query.value.trim() !== '')
const mine = computed(() => searchLists(owned.value, query.value))
const visited = computed(() => searchLists(opened.value, query.value))
const found = computed(() => (loggedIn.value ? mine.value.length : 0) + visited.value.length)

watch(query, (words) => {
  router.replace({ query: { ...route.query, q: words.trim() ? words : undefined } })
})

type Tab = 'mine' | 'visited'
const tab = computed<Tab>(() => (route.query.tab === 'visited' ? 'visited' : 'mine'))
const tabs = computed(() => [
  { id: 'mine' as const, label: t('lists.mine'), count: mine.value.length },
  { id: 'visited' as const, label: t('lists.visited'), count: visited.value.length },
])
const tabButtons = useTemplateRef<HTMLButtonElement[]>('tabButton')

function show(next: Tab) {
  router.replace({ query: { ...route.query, tab: next === 'visited' ? 'visited' : undefined } })
}

function onTabKey(event: KeyboardEvent) {
  const last = tabs.value.length - 1
  const at = tabs.value.findIndex(({ id }) => id === tab.value)
  const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key]
  if (to === undefined) return
  event.preventDefault()
  show(tabs.value[to]!.id)
  tabButtons.value?.[to]?.focus()
}

// The panel that isn't shown is hidden "until found": the browser's own search (Ctrl+F) still
// finds a list in it, and `beforematch` then shows its tab. Vue only knows `hidden` as on or
// off, so the value is set here, after Vue has hidden a panel. A browser that doesn't know the
// value simply hides the panel.
const minePanel = useTemplateRef<HTMLElement>('minePanel')
const visitedPanel = useTemplateRef<HTMLElement>('visitedPanel')
function keepFindable() {
  for (const panel of [minePanel.value, visitedPanel.value]) {
    if (panel?.hidden) panel.setAttribute('hidden', 'until-found')
  }
}
onMounted(keepFindable)
watch(tab, keepFindable, { flush: 'post' })

const { creating, createError, createList } = useNewList()

const visitedTitle = useTemplateRef<HTMLElement>('visitedTitle')
const { removeError, forget } = useForgetList(changes, () => (loggedIn.value ? tabButtons.value?.[1] : visitedTitle.value))

const edit = useListsEdit({ changes })
const { editing, selected } = edit
const hasLists = computed(() => owned.value.length + opened.value.length > 0)
const shown = computed<Tab>(() => (loggedIn.value ? tab.value : 'visited'))
const chosenMine = computed(() => owned.value.filter(list => selected.has(list.token)))
const chosenVisited = computed(() => opened.value.filter(list => selected.has(list.token)))
const chosen = computed(() => (shown.value === 'mine' ? chosenMine.value : chosenVisited.value))
watch(shown, () => edit.clear())

const editButton = useTemplateRef<HTMLButtonElement>('editButton')
const editCount = useTemplateRef<HTMLElement>('editCount')
const editBar = useTemplateRef<HTMLElement>('editBar')
useEditBarHeight(editBar)

async function startEditing() {
  edit.enter()
  await nextTick()
  editCount.value?.focus()
}

async function stopEditing() {
  edit.leave()
  await nextTick()
  editButton.value?.focus({ preventScroll: true })
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !editing.value || document.querySelector('dialog[open]')) return
  stopEditing()
}
onMounted(() => document.addEventListener('keydown', onEscape))
onBeforeUnmount(() => document.removeEventListener('keydown', onEscape))

async function afterRemoving() {
  await nextTick()
  editCount.value?.focus()
}

const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const forgetDialog = useTemplateRef('forgetDialog')
const clearForBuyers = ref(false)
const deletesSome = computed(() => chosenMine.value.some(list => !list.sharedWith.length))

async function removeChosen() {
  if (!chosen.value.length) return
  if (shown.value === 'mine') {
    clearForBuyers.value = false
    return deleteDialog.value?.showModal()
  }
  if (!await forgetDialog.value?.ask(document.activeElement as HTMLElement | null)) return
  const tokens = chosenVisited.value.map(list => list.token)
  const done = edit.each(tokens, t('undo.forgot', { n: tokens.length }, tokens.length), token => $fetch<unknown>(`/api/home/opened/${token}`, { method: 'DELETE', keepalive: true }))
  await afterRemoving()
  await done
}

const deleteWords = computed(() => {
  const lists = chosenMine.value
  const n = lists.length
  const left = lists.filter(list => list.sharedWith.length).length
  const only = n === 1 ? lists[0]! : null
  if (only && left) return { title: t('list.leaveTitle', { title: only.title }), body: t('list.leaveBody', { names: names(only.sharedWith) }), confirm: t('list.leaveConfirm'), danger: false }
  if (only) return { title: t('list.deleteTitle', { title: only.title }), body: t('list.deleteBody'), confirm: t('list.deleteConfirm'), danger: true }
  if (n && left === n) return { title: t('lists.leaveTitle', { n }), body: t('lists.leaveBody'), confirm: t('lists.leaveConfirm'), danger: false }
  return { title: t('lists.deleteTitle', { n }), body: left ? `${t('lists.deleteBody')} ${t('lists.deleteBodyShared')}` : t('lists.deleteBody'), confirm: t('lists.deleteConfirm'), danger: true }
})

async function onDeleteClose() {
  const dialog = deleteDialog.value
  // Escape sets no answer, and browsers differ on whether it clears the last one: reset it.
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  if (choice !== 'delete') return
  const lists = chosenMine.value
  const leaving = new Set(lists.filter(list => list.sharedWith.length).map(list => list.token))
  const clear = clearForBuyers.value
  const n = lists.length
  const message = n === 1
    ? t(leaving.size ? 'undo.listLeft' : 'undo.listDeleted', { title: lists[0]!.title })
    : t(leaving.size === n ? 'undo.listsLeft' : 'undo.listsDeleted', { n })
  const done = edit.each(lists.map(list => list.token), message, token => leaving.has(token)
    ? $fetch<unknown>(`/api/lists/${token}/leave`, { method: 'POST', keepalive: true })
    : $fetch<unknown>(`/api/lists/${token}`, { method: 'DELETE', body: { clearForBuyers: clear }, keepalive: true }))
  await afterRemoving()
  await done
}
</script>

<template>
  <div>
    <PageHead :title="t('lists.title')">
      <template v-if="hasLists && !editing" #actions>
        <artui-button>
          <button data-variant="secondary" ref="editButton" type="button" @click="startEditing"><AppIcon name="pencil" />{{ t('listEdit.start') }}</button>
        </artui-button>
      </template>
    </PageHead>

    <div class="band wide" data-paint="1">
      <div class="inner">
        <div class="lists-search" role="search">
          <svg class="lists-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.5 15.5 5 5" />
          </svg>
          <input
            id="lists-search"
            v-model="query"
            type="search"
            :aria-label="t('lists.search')"
            :placeholder="t('lists.searchPlaceholder')"
            autocomplete="off"
            enterkeyhint="search"
            spellcheck="false"
          >
          <p class="visually-hidden" role="status">{{ searching ? t('lists.found', found) : '' }}</p>
        </div>

        <div class="lists-body">
          <div v-if="editing" ref="editBar" class="joint-bar" role="group" :aria-label="t('lists.editLabel')">
            <p ref="editCount" class="joint-bar-count" role="status" tabindex="-1">
              {{ t(shown === 'mine' ? 'lists.pickedMine' : 'lists.pickedVisited', { n: chosen.length }, chosen.length) }}
            </p>
            <artui-button>
              <button data-size="s" type="button" @click="stopEditing">{{ t('listEdit.done') }}</button>
            </artui-button>
            <div class="joint-bar-actions">
              <artui-button>
                <button data-variant="secondary" data-size="s" type="button" :aria-disabled="!chosen.length || undefined" @click="removeChosen">
                  {{ shown === 'mine' ? t('listEdit.delete') : t('lists.remove') }}
                </button>
              </artui-button>
            </div>
            <p v-if="edit.error.value" class="form-message" role="alert">{{ edit.error.value }}</p>
          </div>
          <p v-else-if="edit.error.value" class="form-message" role="alert">{{ edit.error.value }}</p>
          <p v-if="leaving.refused('list')" class="form-message" role="alert">{{ leaving.refused('list') }}</p>

          <div v-if="loggedIn" class="tabs" role="tablist" :aria-label="t('lists.title')" @keydown="onTabKey">
            <button
              v-for="item in tabs"
              :id="`tab-${item.id}`"
              :key="item.id"
              ref="tabButton"
              type="button"
              role="tab"
              :aria-selected="item.id === tab"
              :tabindex="item.id === tab ? 0 : -1"
              @click="show(item.id)"
            >
              {{ item.label }} ({{ item.count }})
            </button>
          </div>

          <div v-if="loggedIn" id="panel-mine" ref="minePanel" role="tabpanel" aria-labelledby="tab-mine" :hidden="tab !== 'mine'" @beforematch="show('mine')">
            <div class="lists-panel">
              <p v-if="loadError" class="form-message">{{ loadError }}</p>
              <p v-else-if="!mine.length" class="lists-none">{{ searching ? t('lists.mineNone', { query: query.trim() }) : t('lists.mineEmpty') }}</p>
              <ul v-if="mine.length || !editing" class="rows">
                <OwnedListRow
                  v-for="list in mine"
                  :key="list.token"
                  :list="list"
                  :picking="editing"
                  :picked="selected.has(list.token)"
                  @pick="on => edit.toggle(list.token, on)"
                />
                <li v-if="!editing">
                  <QuickAdd :label="t('lists.newList')" :field-label="t('lists.newListName')" :pending="creating" :error="createError" @add="createList" />
                </li>
              </ul>
            </div>
          </div>

          <h2 v-if="!loggedIn" id="visited-title" ref="visitedTitle" class="section-title" tabindex="-1">{{ t('lists.visited') }}</h2>
          <div
            ref="visitedPanel"
            v-bind="loggedIn ? { 'id': 'panel-visited', 'role': 'tabpanel', 'aria-labelledby': 'tab-visited' } : {}"
            :hidden="loggedIn && tab !== 'visited'"
            :tabindex="loggedIn && tab === 'visited' && !visited.length ? 0 : undefined"
            @beforematch="show('visited')"
          >
            <div class="lists-panel">
              <p v-if="removeError" class="form-message" role="alert">{{ removeError }}</p>
              <ul v-if="visited.length" class="rows">
                <VisitedListRow
                  v-for="list in visited"
                  :key="list.token"
                  :list="list"
                  :picking="editing"
                  :picked="selected.has(list.token)"
                  @forget="forget"
                  @pick="on => edit.toggle(list.token, on)"
                />
              </ul>
              <p v-else-if="loadError" class="form-message">{{ loadError }}</p>
              <p v-else-if="searching" class="lists-none">{{ t('lists.visitedNone', { query: query.trim() }) }}</p>
              <div v-else class="empty">
                <span class="splatter" data-pigment="complement"></span>
                <p>{{ t('lists.visitedEmpty') }}</p>
              </div>
              <p v-if="!loggedIn" class="lists-login">
                <NuxtLink :to="{ path: localePath('/login'), query: { next: localePath('/lists') } }">{{ t('lists.login') }}</NuxtLink>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      ref="forgetDialog"
      :title="t('lists.removeSeveralTitle', { n: chosenVisited.length }, chosenVisited.length)"
      :body="t('lists.removeBody', chosenVisited.length)"
      :confirm="t('lists.remove')"
    />
    <dialog v-if="loggedIn" ref="deleteDialog" class="dialog" aria-labelledby="lists-delete-title" aria-describedby="lists-delete-text" @close="onDeleteClose">
      <h2 id="lists-delete-title">{{ deleteWords.title }}</h2>
      <p id="lists-delete-text">{{ deleteWords.body }}</p>
      <ul v-if="chosenMine.length > 1" class="dialog-lists">
        <li v-for="list in chosenMine" :key="list.token">
          {{ list.title }}<span v-if="list.sharedWith.length" class="row-meta"> · {{ t('wish.with', { names: names(list.sharedWith) }) }}</span>
        </li>
      </ul>
      <KeptForBuyers v-if="deletesSome" v-model="clearForBuyers" several />
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button :class="{ danger: deleteWords.danger }">
          <button type="submit" value="delete">{{ deleteWords.confirm }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>
  </div>
</template>
