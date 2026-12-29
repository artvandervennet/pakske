<script setup lang="ts">
import type { ListSection } from '#shared/schemas/list'

const props = defineProps<{
  section: ListSection | null
  count: number
  countWords?: string
  folded: boolean
  token: string
  refresh: () => Promise<unknown>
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
const countText = computed(() => props.countWords ?? t('list.sectionCount', { n: props.count }, props.count))

const renaming = ref(false)
const field = useTemplateRef<{ focus: (select?: boolean) => void }>('field')
const renameButton = useTemplateRef<HTMLButtonElement>('renameButton')

async function startRenaming() {
  renameFailure.value = null
  renaming.value = true
  await nextTick()
  field.value?.focus(true)
}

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
  if (props.editMode) return reason
  const onName = !document.activeElement || document.activeElement === document.body || document.activeElement === renameButton.value
  renaming.value = true
  await nextTick()
  if (onName) field.value?.focus()
  return reason
}

watch(() => props.editMode, (on) => {
  if (on) renaming.value = false
  else if (renameFailure.value) renaming.value = true
})

const body = useTemplateRef<HTMLElement>('body')
const { motion, press: moving, onTransitionDone } = useFoldMotion({ shown: () => !props.folded, part: () => body.value, stop: () => props.editMode })
const closing = computed(() => motion.value === 'closing')

function press() {
  moving(() => emit('toggle'))
}

async function onRenameDone(how: 'enter' | 'escape' | 'blur') {
  renaming.value = false
  renameFailure.value = null
  if (how === 'blur') return
  await nextTick()
  renameButton.value?.focus()
}

defineExpose({ rename: startRenaming })
</script>

<template>
  <slot v-if="!section" />
  <section v-else class="wish-group" :aria-labelledby="titleId">
    <div class="wish-group-head" :data-order-key="`section-${section.id}`">
      <template v-if="editMode">
        <!-- Only a group that was just added: it is made here, and needs its name. -->
        <template v-if="renaming">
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
        </template>
        <h3 v-else :id="titleId" class="wish-group-title">
          <span class="wish-group-name">{{ section.title }}</span>
          <span class="wish-group-count">{{ countText }}</span>
        </h3>
        <slot name="handle" />
      </template>
      <template v-else-if="manage">
        <h3 v-if="!renaming" :id="titleId" class="wish-group-title">
          <button ref="renameButton" type="button" class="title-edit wish-group-name" :aria-describedby="hintId" @click="startRenaming">{{ section.title }}</button>
          <button type="button" class="wish-group-fold" :aria-expanded="folded ? 'false' : 'true'" :aria-controls="bodyId" @click="press">
            <span class="wish-group-count">{{ countText }}</span>
            <span class="wish-group-chevron"><AppIcon name="chevron" /></span>
          </button>
        </h3>
        <template v-else>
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
