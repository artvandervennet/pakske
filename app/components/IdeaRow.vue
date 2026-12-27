<script setup lang="ts">
import type { Idea } from '#shared/schemas/list'
import type { PageChanges } from '~/composables/useChanges'

const props = defineProps<{ idea: Idea, token: string, open: boolean, changes: PageChanges }>()
const emit = defineEmits<{ toggle: [], delete: [] }>()

const { t } = useI18n()
const { parse } = useApiError()
const list = injectListChanges()

const saving = useIdeaSave(() => props.idea.id, () => props.token, props.changes)
const saveTitle = (text: string, saved: string) => saving.save(fieldChange('title', text, saved))
const saveDescription = (text: string, saved: string) => saving.save(fieldChange('description', text, saved))

const line = computed(() => props.idea.description?.replace(/\s+/g, ' ').trim().slice(0, 160) || hostOf(props.idea.urls[0]))
const shownPriceOf = useShownPrice()
const price = computed(() => (props.idea.price ? shownPriceOf(props.idea.price).text : null))
const amount = computed(() => (props.idea.quantity > 1 ? t('ideas.amount', { n: props.idea.quantity }) : null))

const row = useTemplateRef<HTMLElement>('row')
const details = useTemplateRef<HTMLElement>('details')
const detailsId = computed(() => `idea-${props.idea.id}-details`)
const { motion: folding, press, onTransitionDone } = useFoldMotion({ shown: () => props.open, part: () => details.value, stop: () => false })
const shown = computed(() => props.open || folding.value === 'closing')

const toggleButton = useTemplateRef<HTMLButtonElement>('toggleButton')
const foldButton = useTemplateRef<HTMLButtonElement>('foldButton')
watch(() => props.open, async (open) => {
  // Asked before the head is replaced: afterwards the focus has already dropped to the page.
  const inside = row.value?.contains(document.activeElement)
  await nextTick()
  if (inside) (open ? foldButton : toggleButton).value?.focus()
})

function toggle() {
  if (!props.open) return press(() => emit('toggle'))
  const unsaved = row.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  if (unsaved) return (unsaved.querySelector<HTMLElement>('button, input') ?? unsaved).focus()
  saving.whenSaved(() => press(() => emit('toggle')))
}

const tick = useTemplateRef<HTMLElement>('tick')
const { motion: ticking, mark, still, onAnimationDone } = useTickMotion(() => tick.value)
const tickError = ref('')
const tickErrorId = computed(() => `idea-${props.idea.id}-tick-error`)

async function give(giving: boolean) {
  tickError.value = ''
  const url = `${saving.url()}/giving`
  const answer = list.track(props.changes.change(`${props.idea.id}:giving`, giving, value => $fetch(url, { method: 'PUT', body: { giving: value } })))
  mark(giving ? 0 : 1, giving ? 1 : 0)
  const failure = await answer
  if (failure === null) return
  still()
  tickError.value = parse(failure).message
}

const confirm = useTemplateRef('confirm')
async function remove(from: HTMLElement) {
  if (await confirm.value?.ask(from)) emit('delete')
}
</script>

<template>
  <li
    :id="`idea-${idea.id}`"
    ref="row"
    class="wish-row"
    :class="{ open, mine: idea.giving }"
    :data-fold="folding ?? undefined"
    @transitionend="onTransitionDone"
    @transitioncancel="onTransitionDone"
  >
    <div v-if="!open" class="wish-head">
      <div
        ref="tick"
        class="wish-tick"
        :data-tick="ticking ?? undefined"
        @animationend="onAnimationDone"
        @animationcancel="onAnimationDone"
      >
        <label class="tick-box drawn">
          <input
            type="checkbox"
            :checked="idea.giving"
            :aria-describedby="tickError ? tickErrorId : undefined"
            @change="give(($event.target as HTMLInputElement).checked)"
          >
          <AppIcon name="check" />
          <span class="visually-hidden">{{ t('tick.box', { title: idea.title }) }}</span>
        </label>
      </div>
      <WishThumb :wish="idea" />
      <button ref="toggleButton" type="button" class="wish-toggle" aria-expanded="false" :aria-controls="detailsId" @click="toggle">
        <span class="wish-title">{{ idea.title }}</span>
        <span v-if="line" class="wish-line">{{ line }}</span>
      </button>
      <div v-if="amount || price" class="wish-tags">
        <span v-if="amount" class="tape">{{ amount }}</span>
        <span v-if="price" class="wish-price"><span class="visually-hidden">{{ t('wish.price') }}</span> {{ price }}</span>
      </div>
      <span class="wish-chevron"><AppIcon name="chevron" /></span>
      <p v-if="tickError" :id="tickErrorId" class="wish-tick-message" role="alert">{{ tickError }}</p>
    </div>

    <div v-else class="wish-card-head">
      <div class="wish-card-heading">
        <h3 class="visually-hidden">{{ idea.title }}</h3>
        <EditableText class="wish-title-edit" :value="idea.title" :label="t('edit.title')" :save="saveTitle" :maxlength="WISH_TITLE_MAX" :over-limit="t('fields.title_too_long')" instant />
      </div>
      <div class="wish-card-actions">
        <button
          ref="foldButton"
          type="button"
          class="icon-button wish-fold"
          aria-expanded="true"
          :aria-controls="detailsId"
          :aria-label="t('wish.close', { title: idea.title })"
          @click="toggle"
        >
          <span class="wish-fold-face"><AppIcon name="chevron" /></span>
        </button>
      </div>
    </div>

    <div :id="detailsId" ref="details" class="wish-details" :hidden="!shown" :inert="folding === 'closing' || undefined">
      <div v-if="shown" class="wish-details-content">
        <div class="wish-card-body owner">
          <WishPictureEdit :wish="idea" :saving="saving" :remove-body="t('ideas.pictureRemoveBody')" />
          <div class="wish-card-column">
            <EditableText
              class="wish-text-edit"
              kind="text"
              show-label
              :value="savedText(idea, 'description')"
              :label="t('edit.description')"
              :placeholder="t('edit.descriptionEmpty')"
              :save="saveDescription"
              :maxlength="2000"
            />
            <WishAmountEdit :wish="idea" :saving="saving" giving />
            <WishPriceEdit :wish="idea" :saving="saving" />
          </div>
          <div class="wish-card-column">
            <WishLinkEdit :wish="idea" :saving="saving" />
          </div>
        </div>
        <div class="wish-card-foot">
          <div class="wish-give own">
            <button type="button" class="give-own" :aria-pressed="idea.giving ? 'true' : 'false'" :aria-describedby="tickError ? tickErrorId : undefined" @click="give(!idea.giving)">
              <span class="give-box" aria-hidden="true"><AppIcon v-if="idea.giving" name="check" /></span>
              {{ t('tick.give') }}
            </button>
            <p v-if="tickError" :id="tickErrorId" class="wish-tick-message" role="alert">{{ tickError }}</p>
          </div>
          <p class="wish-saved" role="status">{{ saving.saved.value ? t('edit.saved') : '' }}</p>
          <artui-button class="wish-delete danger">
            <button data-variant="quiet" data-size="s" type="button" @click="remove($event.currentTarget as HTMLElement)">{{ t('listEdit.delete') }}</button>
          </artui-button>
        </div>
      </div>
    </div>
    <ConfirmDialog ref="confirm" :title="t('ideas.deleteTitle', { title: idea.title })" :body="t('ideas.deleteBody')" :confirm="t('listEdit.delete')" />
  </li>
</template>
