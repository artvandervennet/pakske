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
// For someone who manages the list, outside edit mode, the name is edited where it stands, the
// way the list's title is: a button that turns into a field. The fold button is then a chevron
// of its own before the heading, so neither button is inside the other. Everyone else gets the
// whole heading as the fold button. In edit mode the heading is only text and the group is open.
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
    <div class="wish-group-head">
      <h3 v-if="editMode" :id="titleId" class="wish-group-title">
        <span class="wish-group-name">{{ section.title }}</span>
        <span class="wish-group-count">{{ countText }}</span>
      </h3>
      <template v-else-if="manage">
        <button
          type="button"
          class="icon-button wish-group-fold"
          :aria-expanded="folded ? 'false' : 'true'"
          :aria-controls="bodyId"
          :aria-labelledby="titleId"
          @click="emit('toggle')"
        >
          <AppIcon name="chevron" />
        </button>
        <h3 v-if="!renaming" :id="titleId" class="wish-group-title">
          <button ref="renameButton" type="button" class="title-edit wish-group-name" :aria-describedby="hintId" @click="startRenaming">{{ section.title }}</button>
          <span class="wish-group-count">{{ countText }}</span>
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
          <span class="wish-group-count">{{ countText }}</span>
        </template>
        <span :id="hintId" class="visually-hidden">{{ t('list.rename') }}</span>
      </template>
      <h3 v-else :id="titleId" class="wish-group-title">
        <button type="button" class="wish-group-fold" :aria-expanded="folded ? 'false' : 'true'" :aria-controls="bodyId" @click="emit('toggle')">
          <span class="wish-group-chevron"><AppIcon name="chevron" /></span>
          <span class="wish-group-name">{{ section.title }}</span>
          <span class="wish-group-count">{{ countText }}</span>
        </button>
      </h3>
    </div>
    <!-- No box of its own: hidden "until found" it is drawn as nothing, and a display, a border
         or a margin on it would undo that or show through. -->
    <div :id="bodyId" class="wish-group-body" :hidden="folded ? 'until-found' : false" @beforematch="emit('found')">
      <slot />
    </div>
  </section>
</template>
