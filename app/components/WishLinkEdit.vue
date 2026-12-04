<script setup lang="ts">
import type { OwnerWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useWishSave'

// The shop links in an owner's card, under the label "Links": each a line with the shop's name
// as the link it is, and two small buttons after it, a pencil to change it and a cross to take
// it off. "Link toevoegen" is under them while there is room for one more. Changing or adding
// turns that one line into a field in place; saving or Escape turns it back. The links save
// together, as one list, so every change sends them all. A change shows at the press (the
// list's changes): the field turns back into the link at once, and a cross takes its link off
// at once. A refused change puts the links back as the server has them and opens the field
// again with what was typed and why; a refused removal says why under the links.
const props = defineProps<{ wish: OwnerWish, saving: WishSave }>()

const { t } = useI18n()
const id = useId()
// The links as the page shows them, with a change on its way already in.
const saved = computed(() => props.wish.urls)
const names = computed(() => linkNames(saved.value))
// The place of the link being typed: one of the list's, or the list's length for a new one.
const editing = ref<number | null>(null)
// One line per link, and one more for a link being added. A line is known by its place, not by
// its link, so the field stays the same field while it is typed in.
const lines = computed(() => editing.value === saved.value.length ? [...saved.value, ''] : saved.value)
const root = useTemplateRef<HTMLElement>('root')
const error = ref('')
// A refused change, for the field that opens again at its place.
const failure = ref<{ index: number, text: string, reason: string } | null>(null)

/** What the field of the link at `index` calls to save what it holds. */
const saverAt = (index: number) => async (text: string): Promise<string | null> => {
  const change = linkChange(saved.value, index, text)
  if (!change) return null
  if (failure.value?.index === index) failure.value = null
  // The link this field changes; undefined for a new one.
  const before = saved.value[index]
  const reason = await props.saving.save(change)
  if (!reason) return null
  // The links are back as the server has them, which can put the changed one at another place
  // than when it was typed (a removal before it was refused with it): find it again by its link,
  // else it opens as a new one.
  await nextTick()
  const found = before === undefined ? -1 : saved.value.indexOf(before)
  const at = found === -1 ? saved.value.length : found
  // Another link being typed keeps its field; the reason is said under the links, and this
  // link's field opens with the text once that one is done.
  if (editing.value !== null && editing.value !== at) {
    error.value = reason
    failure.value = { index: at, text, reason }
    return reason
  }
  // The focus goes into the field only from where the field's own Enter left it.
  const focus = document.activeElement
  const here = !focus || focus === document.body || !!root.value?.contains(focus)
  failure.value = { index: at, text, reason }
  editing.value = at
  await nextTick()
  if (here) root.value?.querySelector<HTMLInputElement>('input')?.focus()
  return reason
}

async function change(index: number) {
  error.value = ''
  editing.value = index
  await nextTick()
  // Only one link is a field at a time, so the one field in here is the one just opened.
  const field = root.value?.querySelector<HTMLInputElement>('input')
  field?.focus()
  field?.select()
}

/** Puts the focus on a link's pencil, or on "Link toevoegen" when that link isn't there. */
function focusButton(index: number) {
  const button = root.value?.querySelector<HTMLButtonElement>(`[data-link-change="${index}"]`)
    ?? root.value?.querySelector<HTMLButtonElement>('[data-link-add]')
  button?.focus()
}

async function onDone(index: number, how: 'enter' | 'escape' | 'blur') {
  // A link refused while this field was open gets its field back now, with what was typed.
  const waiting = failure.value && failure.value.index !== index ? failure.value : null
  if (!waiting) failure.value = null
  editing.value = waiting?.index ?? null
  // After leaving the field by clicking elsewhere, the focus is where that click put it.
  if (how === 'blur') return
  await nextTick()
  if (waiting) root.value?.querySelector<HTMLInputElement>('input')?.focus()
  else focusButton(index)
}

// A field left with a change by this very click shows that change already, so the links this
// takes one off have it, and the two go out one after the other.
async function remove(index: number) {
  if (saved.value[index] === undefined) return
  error.value = ''
  const done = props.saving.save(linkRemoval(saved.value, index))
  await nextTick()
  // The button went with its link. "Add link" is always there after one was taken off.
  focusButton(-1)
  const reason = await done
  if (reason) error.value = reason
}
</script>

<template>
  <div ref="root" class="wish-link-edit" role="group" :aria-labelledby="`${id}-label`">
    <span :id="`${id}-label`" class="wish-label">{{ t('edit.links') }}</span>
    <ul v-if="lines.length" class="wish-link-rows">
      <li v-for="(url, index) in lines" :key="index">
        <template v-if="editing !== index">
          <AppIcon name="link" />
          <a class="wish-link-name" :href="url" target="_blank" rel="noopener noreferrer">{{ names[index] }}<span class="visually-hidden"> {{ t('wish.newTab') }}</span></a>
          <button
            type="button"
            class="icon-button"
            :data-link-change="index"
            :aria-label="t('edit.linkChange', { host: names[index] })"
            :title="t('edit.linkChange', { host: names[index] })"
            @click="change(index)"
          >
            <AppIcon name="pencil" />
          </button>
          <button
            type="button"
            class="icon-button"
            :aria-label="t('edit.linkRemove', { host: names[index] })"
            :title="t('edit.linkRemove', { host: names[index] })"
            @click="remove(index)"
          >
            <AppIcon name="close" />
          </button>
        </template>
        <EditableText
          v-else
          kind="url"
          :value="url"
          :label="t('edit.link')"
          placeholder="https://"
          :save="saverAt(index)"
          :maxlength="2000"
          instant
          :failure="failure?.index === index ? failure : null"
          @done="onDone(index, $event)"
        />
      </li>
    </ul>
    <button v-if="editing !== saved.length && saved.length < MAX_LINKS" type="button" class="word-button" data-link-add @click="change(saved.length)">
      <AppIcon name="plus" />
      {{ t('edit.linkAdd') }}
    </button>
    <p v-if="error" class="inline-field-error" role="alert">{{ error }}</p>
  </div>
</template>
