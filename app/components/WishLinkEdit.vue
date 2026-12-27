<script setup lang="ts">
import type { EditableWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useSaving'

const props = defineProps<{ wish: EditableWish, saving: WishSave }>()

const { t } = useI18n()
const id = useId()
const saved = computed(() => props.wish.urls)
const names = computed(() => linkNames(saved.value))
const editing = ref<number | null>(null)
const lines = computed(() => editing.value === saved.value.length ? [...saved.value, ''] : saved.value)
const root = useTemplateRef<HTMLElement>('root')
const error = ref('')
const failure = ref<{ index: number, text: string, reason: string } | null>(null)

const saverAt = (index: number) => async (text: string): Promise<string | null> => {
  const change = linkChange(saved.value, index, text)
  if (!change) return null
  if (failure.value?.index === index) failure.value = null
  const before = saved.value[index]
  const reason = await props.saving.save(change)
  if (!reason) return null
  await nextTick()
  const found = before === undefined ? -1 : saved.value.indexOf(before)
  const at = found === -1 ? saved.value.length : found
  if (editing.value !== null && editing.value !== at) {
    error.value = reason
    failure.value = { index: at, text, reason }
    return reason
  }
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
  const field = root.value?.querySelector<HTMLInputElement>('input')
  field?.focus()
  field?.select()
}

function focusButton(index: number) {
  const button = root.value?.querySelector<HTMLButtonElement>(`[data-link-change="${index}"]`)
    ?? root.value?.querySelector<HTMLButtonElement>('[data-link-add]')
  button?.focus()
}

async function onDone(index: number, how: 'enter' | 'escape' | 'blur') {
  const waiting = failure.value && failure.value.index !== index ? failure.value : null
  if (!waiting) failure.value = null
  editing.value = waiting?.index ?? null
  if (how === 'blur') return
  await nextTick()
  if (waiting) root.value?.querySelector<HTMLInputElement>('input')?.focus()
  else focusButton(index)
}

async function remove(index: number) {
  if (saved.value[index] === undefined) return
  error.value = ''
  const change = linkRemoval(saved.value, index)
  if (!change) return
  const done = props.saving.remove(change, t('undo.link', { host: names.value[index] }))
  await nextTick()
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
