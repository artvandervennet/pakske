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
// (`data-order-key`, useDragReorder).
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
  renaming.value = true
  await nextTick()
  field.value?.focus(true)
}

async function rename(text: string, saved: string): Promise<string | null> {
  const title = cleanText(text, 'line')
  if (title === saved || !props.section) return null
  try {
    await $fetch(`/api/lists/${props.token}/sections/${props.section.id}`, { method: 'PATCH', body: { title } })
    await props.refresh()
    return null
  }
  catch (error) {
    const parsed = parse(error)
    return parsed.fields.title ?? parsed.message
  }
}

// Edit mode takes the field away; its save, if one is on its way, still goes through. Afterwards
// the name is the button again.
watch(() => props.editMode, (on) => {
  if (on) renaming.value = false
})

// A group someone opens by its heading has its rows painted on (`data-opened`, the stylesheet
// does the rest). Only that press does it: a link, a focus or the browser's search that opens a
// group is on its way to a wish, and the wish must be there at once. The mark goes when the last
// stroke has ended, or as soon as the group folds or edit mode starts, so it never paints a row
// that arrives later.
const opened = ref(false)
const body = useTemplateRef<HTMLElement>('body')
const isStroke = (animation: Animation) => animation instanceof CSSAnimation && animation.animationName === 'wish-stroke'

async function press() {
  opened.value = props.folded
  emit('toggle')
  if (!opened.value) return
  await nextTick()
  // With reduced motion, or without rows, no stroke runs and none will end to take the mark away.
  if (!body.value?.getAnimations({ subtree: true }).some(isStroke)) opened.value = false
}

function onStrokeEnd(event: AnimationEvent) {
  // The last row starts last, or with the rows before it once the delay stops growing.
  if (event.animationName === 'wish-stroke' && (event.target as Element).matches('.wish-list > li:last-child')) opened.value = false
}

watch(() => props.folded || props.editMode, (stop) => {
  if (stop) opened.value = false
})

async function onRenameDone(how: 'enter' | 'escape' | 'blur') {
  renaming.value = false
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
      :hidden="folded ? 'until-found' : false"
      :data-opened="opened || undefined"
      @beforematch="emit('found')"
      @animationend="onStrokeEnd"
    >
      <slot />
    </div>
  </section>
</template>
