<script setup lang="ts">
import type { ListSection } from '#shared/schemas/list'
import type { Step } from '#shared/utils/list-layout'

const props = defineProps<{
  section: ListSection | null
  steps: Record<Step, boolean>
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

let source: HTMLElement | null = null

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
