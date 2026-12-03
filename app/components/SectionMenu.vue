<script setup lang="ts">
import type { ListSection } from '#shared/schemas/list'
import type { Step } from '#shared/utils/list-layout'

// What a group's handle opens in an owner's edit mode: move the group to the top, one up, one
// down or to the bottom, whether it opens folded for everyone, and deleting it. One menu serves
// every group; it hangs from the handle that opened it (Gesso's .menu.anchored, the page names
// that handle --section-handle). The page does what is chosen.
//
// Unlike the wish's move menu, which is a few buttons, this is a menu in ARIA's sense, because
// "Dichtgevouwen tonen" is a checkbox among its items and only a menu can hold one: the arrow
// keys, Home and End walk the items, Tab leaves and closes it, Escape closes it and the focus
// goes back to the handle. The focus going elsewhere closes it too. Enter on the checkbox changes it and closes the menu; Space and a
// pointer change it and leave the menu open, so the new state shows.
const props = defineProps<{
  section: ListSection | null
  /** The steps that move the group somewhere: the others are dimmed. */
  steps: Record<Step, boolean>
  /** Whether the group opens folded, as it is about to be saved. */
  folded: boolean
}>()
const emit = defineEmits<{
  step: [step: Step, event: MouseEvent]
  fold: [close: boolean]
  delete: []
  toggle: [open: boolean]
}>()

const { t } = useI18n()
const STEPS = ['top', 'up', 'down', 'bottom'] as const
const LABELS = { top: 'moveTop', up: 'moveUp', down: 'moveDown', bottom: 'moveBottom' } as const

const menu = useTemplateRef<HTMLElement>('menu')
const items = () => [...(menu.value?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])]

// The handle that opened the menu: the focus may go back to it while the menu is open.
let source: HTMLElement | null = null

/** Opens the menu under `from`; a keyboard goes into it, a pointer stays where it is. */
function open(from: HTMLElement, byKeyboard: boolean) {
  source = from
  menu.value?.showPopover({ source: from })
  document.addEventListener('focusin', onFocusIn)
  if (byKeyboard) items()[0]?.focus()
}

function hide() {
  if (menu.value?.matches(':popover-open')) menu.value.hidePopover()
}

const isOpen = () => menu.value?.matches(':popover-open') ?? false

function onKey(event: KeyboardEvent) {
  const all = items()
  const at = all.indexOf(document.activeElement as HTMLElement)
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key]
  if (next === undefined || !all.length) return
  event.preventDefault()
  all[(next + all.length) % all.length]?.focus()
}

// The focus going anywhere but the menu and its handle, by Tab or by a click, closes the menu.
function onFocusIn(event: FocusEvent) {
  const target = event.target as Node
  if (!menu.value?.contains(target) && target !== source) hide()
}

function onToggle(event: Event) {
  const open = (event as ToggleEvent).newState === 'open'
  if (!open) document.removeEventListener('focusin', onFocusIn)
  emit('toggle', open)
}
onBeforeUnmount(() => document.removeEventListener('focusin', onFocusIn))

function onFoldKey(event: KeyboardEvent) {
  if (event.key !== 'Enter') return
  event.preventDefault()
  emit('fold', true)
}

defineExpose({ open, hide, isOpen })
</script>

<template>
  <div
    id="section-menu"
    ref="menu"
    class="menu anchored end"
    popover
    role="menu"
    :aria-label="props.section ? t('listEdit.moveSection', { title: props.section.title }) : undefined"
    style="position-anchor: --section-handle"
    @keydown="onKey"
    @toggle="onToggle"
  >
    <button
      v-for="step in STEPS"
      :key="step"
      type="button"
      role="menuitem"
      tabindex="-1"
      :aria-disabled="!props.steps[step] || undefined"
      @click="event => props.steps[step] && emit('step', step, event)"
    >
      {{ t(`listEdit.${LABELS[step]}`) }}
    </button>
    <hr>
    <button
      type="button"
      role="menuitemcheckbox"
      tabindex="-1"
      class="menu-check"
      :aria-checked="props.folded ? 'true' : 'false'"
      @click="emit('fold', false)"
      @keydown="onFoldKey"
    >
      {{ t('listEdit.showFolded') }}
      <span class="menu-check-box" aria-hidden="true"><AppIcon name="check" /></span>
    </button>
    <button type="button" role="menuitem" tabindex="-1" @click="emit('delete')">
      {{ t('listEdit.deleteSection') }}
    </button>
  </div>
</template>
