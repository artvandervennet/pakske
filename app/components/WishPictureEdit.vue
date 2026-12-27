<script setup lang="ts">
import type { EditableWish } from '#shared/schemas/list'
import type { WishSave } from '~/composables/useSaving'

const props = defineProps<{ wish: EditableWish, saving: WishSave, removeBody?: string }>()

const { t } = useI18n()
const id = useId()
const errorId = `${id}-error`
const input = useTemplateRef<HTMLInputElement>('input')
const error = ref('')
const preview = ref<string | null>(null)
const busy = ref(false)
const shown = computed(() => preview.value ?? props.wish.image)
const imageUrl = (): string => `${props.saving.url()}/image`
const coverHost = computed(() => !preview.value && props.wish.image && props.wish.imageFromLink ? hostOf(props.wish.urls[0]) : null)

function setPreview(blob: Blob | null) {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = blob ? URL.createObjectURL(blob) : null
}

watch(() => props.wish.image, () => {
  if (!busy.value) setPreview(null)
})
onBeforeUnmount(() => setPreview(null))

function choose() {
  if (!busy.value) input.value?.click()
}

function onFile() {
  void changes.track(upload())
}

async function upload() {
  const file = input.value?.files?.[0]
  if (!file) return
  error.value = ''
  busy.value = true
  try {
    let resized: Blob
    try {
      resized = await resizeImage(file)
    }
    catch {
      error.value = t('errors.invalid_image')
      return
    }
    setPreview(resized)
    void undo.commit()
    await removing
    const data = new FormData()
    data.append('image', resized, 'image.jpg')
    const reason = await props.saving.run(() => $fetch<unknown>(imageUrl(), { method: 'PUT', body: data }))
    if (reason) {
      error.value = reason
      setPreview(null)
    }
    else {
      error.value = ''
      if (props.wish.image) setPreview(null)
    }
  }
  finally {
    busy.value = false
    if (input.value) input.value.value = ''
  }
}

const changes = injectListChanges()
const undo = useUndo()
let removing: Promise<unknown> = Promise.resolve()

const confirm = useTemplateRef('confirm')
async function remove(from: HTMLElement) {
  if (busy.value) return
  if (!await confirm.value?.ask(from)) return
  error.value = ''
  const done = props.saving.removeImage()
  removing = done
  await nextTick()
  picture.value?.focus()
  const reason = await done
  if (reason) error.value = reason
}

const picture = useTemplateRef<HTMLButtonElement>('picture')

const viewPicture = usePictureViewer()
function enlarge() {
  if (shown.value) viewPicture?.({ src: shown.value, title: props.wish.title }, picture.value?.querySelector('img'))
}
</script>

<template>
  <div class="picture-edit">
    <div class="picture-edit-frame">
      <button
        ref="picture"
        type="button"
        class="picture-edit-choose"
        :class="{ empty: !shown }"
        :aria-busy="busy || undefined"
        :aria-describedby="error ? errorId : undefined"
        @click="choose"
      >
        <template v-if="shown">
          <img :src="shown" alt="">
          <span class="visually-hidden">{{ t('edit.pictureChange') }}</span>
        </template>
        <template v-else>
          <AppIcon name="image" />
          <span class="picture-edit-label">{{ t('edit.pictureAdd') }}</span>
        </template>
      </button>
      <span v-if="coverHost" class="picture-edit-source">{{ t('edit.pictureFromLink', { host: coverHost }) }}</span>
      <button
        v-if="shown && !coverHost"
        type="button"
        class="icon-button picture-edit-remove"
        :aria-label="t('edit.pictureRemove')"
        :title="t('edit.pictureRemove')"
        :aria-disabled="busy || undefined"
        @click="remove($event.currentTarget as HTMLElement)"
      >
        <AppIcon name="close" />
      </button>
    </div>
    <button v-if="coverHost" type="button" class="word-button" :aria-disabled="busy || undefined" @click="choose">
      <AppIcon name="image" />
      {{ t('edit.pictureOwn') }}
    </button>
    <button v-if="shown && viewPicture" type="button" class="word-button" @click="enlarge">
      <AppIcon name="expand" />
      {{ t('edit.pictureEnlarge') }}
    </button>
    <input
      ref="input"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      hidden
      @change="onFile"
    >
    <p v-if="error" :id="errorId" class="inline-field-error" role="alert">{{ error }}</p>
    <ConfirmDialog ref="confirm" :title="t('edit.pictureRemoveTitle')" :body="removeBody ?? t('edit.pictureRemoveBody')" :confirm="t('edit.pictureRemove')" />
  </div>
</template>
