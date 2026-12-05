<script setup lang="ts">
import type { ListSection } from '#shared/schemas/list'

// One block of a list's page: a group of wishes, with its heading over the page's own
// <ul class="wish-list"> (the default slot). The wishes without a group are a block too, without
// a heading or a frame: then this is only its slot, so the page draws every block the same way.
//
// The heading folds and unfolds the group on this screen alone; the page keeps which groups are
// folded (useSectionFolds), so a link or a focus that goes into a folded group opens it first.
// A folded group's wishes are hidden "until found": the browser's search in the page still
// finds them, and opens the group when it does (`found`). Where a browser doesn't know
// "until-found" (Safari) they are just hidden, and the heading still opens them.
//
// The heading holds the fold button, so whoever moves by heading finds it there: its count and a
// chevron at the end of the line, where a wish row has its own. For everyone else the whole
// heading is that button, the name included. For someone who manages the list, outside edit
// mode, the name is a button of its own before it, edited where it stands the way the list's
// title is: it turns into a field, with the fold button still beside it. Neither button is
// inside the other. In edit mode the heading is only text and the group is open; the page puts
// the group's handle beside it (the `handle` slot), outside the heading so that the heading's
// name stays the group's. The heading's box is where a dragged row can land under it
// (`data-order-key`, useDragReorder); the handle drags the whole <section>, which the drag finds
// as the heading's parent.
const props = defineProps<{
  section: ListSection | null
  /** How many wishes the viewer has in the group. */
  count: number
  folded: boolean
  token: string
  refresh: () => Promise<unknown>
  /** The viewer manages the list: the name is theirs to change. */
  manage: boolean
  editMode: boolean
}>()
const emit = defineEmits<{ toggle: [], found: [] }>()

const { t } = useI18n()
const { parse } = useApiError()

const base = computed(() => `section-${props.section?.id}`)
const titleId = computed(() => `${base.value}-title`)
const bodyId = computed(() => `${base.value}-wishes`)
const hintId = computed(() => `${base.value}-hint`)
const countText = computed(() => t('list.sectionCount', { n: props.count }, props.count))

const renaming = ref(false)
const field = useTemplateRef<{ focus: (select?: boolean) => void }>('field')
const renameButton = useTemplateRef<HTMLButtonElement>('renameButton')

async function startRenaming() {
  renameFailure.value = null
  renaming.value = true
  await nextTick()
  field.value?.focus(true)
}

// The new name shows at the press and the field turns back into the name (the list's changes).
// A refusal puts the old name back and opens the field again, with what was typed and why; the
// focus goes into it only from the name that took its place. Not in edit mode, which has no field.
const changes = injectListChanges()
const renameFailure = ref<{ text: string, reason: string } | null>(null)

async function rename(text: string, saved: string): Promise<string | null> {
  const title = cleanText(text, 'line')
  if (title === saved || !props.section) return null
  renameFailure.value = null
  const failure = await changes.renameSection(props.section.id, title)
  if (failure === null) return null
  const parsed = parse(failure)
  const reason = parsed.fields.title ?? parsed.message
  renameFailure.value = { text, reason }
  // Edit mode has no field: it opens with the text and its reason once edit mode ends.
  if (props.editMode) return reason
  const onName = !document.activeElement || document.activeElement === document.body || document.activeElement === renameButton.value
  renaming.value = true
  await nextTick()
  if (onName) field.value?.focus()
  return reason
}

// Edit mode takes the field away; its save, if one is on its way, still goes through. Afterwards
// the name is the button again.
watch(() => props.editMode, (on) => {
  if (on) renaming.value = false
  else if (renameFailure.value) renaming.value = true
})

// A group someone opens or folds by its heading grows to its height or shrinks away (`data-fold`,
// the stylesheet does the rest). Only that press moves it: a link, a focus or the browser's
// search that opens a group is on its way to a wish, and the wish must be in its place at once.
// The heading says folded at the press; the wishes stay, inert, until they have shrunk away, and
// only then are they hidden "until found".
const body = useTemplateRef<HTMLElement>('body')
const { motion, press: moving, onTransitionDone } = useFoldMotion({ shown: () => !props.folded, part: () => body.value, stop: () => props.editMode })
const closing = computed(() => motion.value === 'closing')

function press() {
  moving(() => emit('toggle'))
}

async function onRenameDone(how: 'enter' | 'escape' | 'blur') {
  renaming.value = false
  renameFailure.value = null
  // After leaving the field by clicking elsewhere, the focus is where that click put it.
  if (how === 'blur') return
  await nextTick()
  renameButton.value?.focus()
}

/** Puts the focus in the name's field, with the name selected: for a group that was just made. */
defineExpose({ rename: startRenaming })
</script>

<template>
  <slot v-if="!section" />
  <section v-else class="wish-group" :aria-labelledby="titleId">
    <div class="wish-group-head" :data-order-key="`section-${section.id}`">
      <template v-if="editMode">
        <h3 :id="titleId" class="wish-group-title">
          <span class="wish-group-name">{{ section.title }}</span>
          <span class="wish-group-count">{{ countText }}</span>
        </h3>
        <slot name="handle" />
      </template>
      <template v-else-if="manage">
        <!-- The fold button's name is its count: beside the name button the heading reads
             "Games 3 wensen", with nothing said twice. -->
        <h3 v-if="!renaming" :id="titleId" class="wish-group-title">
          <button ref="renameButton" type="button" class="title-edit wish-group-name" :aria-describedby="hintId" @click="startRenaming">{{ section.title }}</button>
          <button type="button" class="wish-group-fold" :aria-expanded="folded ? 'false' : 'true'" :aria-controls="bodyId" @click="press">
            <span class="wish-group-count">{{ countText }}</span>
            <span class="wish-group-chevron"><AppIcon name="chevron" /></span>
          </button>
        </h3>
        <template v-else>
          <!-- The group keeps its heading while the visible name is a field. -->
          <h3 :id="titleId" class="visually-hidden">{{ section.title }}</h3>
          <EditableText
            ref="field"
            class="wish-group-name-field"
            :value="section.title"
            :label="t('list.sectionName')"
            :save="rename"
            :maxlength="80"
            instant
            :failure="renameFailure"
            @done="onRenameDone"
          />
          <button type="button" class="wish-group-fold" :aria-expanded="folded ? 'false' : 'true'" :aria-controls="bodyId" @click="press">
            <span class="wish-group-count">{{ countText }}</span>
            <span class="wish-group-chevron"><AppIcon name="chevron" /></span>
          </button>
        </template>
        <span :id="hintId" class="visually-hidden">{{ t('list.rename') }}</span>
      </template>
      <h3 v-else :id="titleId" class="wish-group-title">
        <button type="button" class="wish-group-fold" :aria-expanded="folded ? 'false' : 'true'" :aria-controls="bodyId" @click="press">
          <span class="wish-group-name">{{ section.title }}</span>
          <span class="wish-group-count">{{ countText }}</span>
          <span class="wish-group-chevron"><AppIcon name="chevron" /></span>
        </button>
      </h3>
    </div>
    <!-- No box of its own: hidden "until found" it is drawn as nothing, and a display, a border
         or a margin on it would undo that or show through. -->
    <div
      :id="bodyId"
      ref="body"
      class="wish-group-body"
      :hidden="folded && !closing ? 'until-found' : false"
      :inert="closing || undefined"
      :data-fold="motion ?? undefined"
      @beforematch="emit('found')"
      @transitionend="onTransitionDone"
      @transitioncancel="onTransitionDone"
    >
      <slot />
    </div>
  </section>
</template>
