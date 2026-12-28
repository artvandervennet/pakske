<script setup lang="ts">
const props = defineProps<{ person: { id: number, picture: string | null } }>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const { parse } = useApiError()
const undo = useUndo()
const id = useId()

const input = useTemplateRef<HTMLInputElement>('input')
const chooseButton = useTemplateRef<HTMLButtonElement>('chooseButton')
const busy = ref(false)
const error = ref('')
const status = ref('')
const preview = ref<string | null>(null)
const removing = ref(false)
// The removal on its way: a photo chosen meanwhile is sent after it, so the server gets the two
// in the order they were made and keeps the new photo.
let removal: Promise<unknown> = Promise.resolve()
const picture = computed(() => preview.value ?? (removing.value ? null : props.person.picture))
const shown = computed(() => ({ id: props.person.id, picture: picture.value }))

function setPreview(blob: Blob | null) {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = blob ? URL.createObjectURL(blob) : null
}
watch(() => props.person.picture, () => {
  if (!busy.value) setPreview(null)
  removing.value = false
})
onBeforeUnmount(() => setPreview(null))

const crop = useTemplateRef('crop')
async function onFile() {
  const file = input.value?.files?.[0]
  if (!file || busy.value) return
  busy.value = true
  error.value = ''
  status.value = ''
  try {
    let small: Blob
    try {
      const whole = await resizeImage(file, 2048, 0.92)
      const box = await crop.value?.ask(whole, chooseButton.value)
      if (!box) return
      small = await cropImage(whole, box)
    }
    catch {
      error.value = t('errors.invalid_image')
      return
    }
    setPreview(small)
    const data = new FormData()
    data.append('image', small, 'image.jpg')
    void undo.commit()
    await removal
    await $fetch<unknown>('/api/me/image', { method: 'PUT', body: data })
    error.value = ''
    status.value = t('settings.pictureSaved')
    emit('changed')
  }
  catch (failure) {
    setPreview(null)
    error.value = parse(failure).message
  }
  finally {
    busy.value = false
    if (input.value) input.value.value = ''
  }
}

const confirm = useTemplateRef('confirm')
async function remove(from: HTMLElement) {
  if (busy.value || removing.value) return
  if (!await confirm.value?.ask(from)) return
  removing.value = true
  error.value = ''
  status.value = ''
  await nextTick()
  chooseButton.value?.focus()
  const request = undo.hold(t('settings.pictureRemoved'), () => $fetch<unknown>('/api/me/image', { method: 'DELETE', keepalive: true }))
  removal = request.catch(() => {})
  try {
    await request
    emit('changed')
  }
  catch (failure) {
    removing.value = false
    error.value = parse(failure).message
  }
}
</script>

<template>
  <div class="profile-picture" role="group" :aria-labelledby="`${id}-label`">
    <PersonPicture :person="shown" />
    <div class="profile-picture-text">
      <p :id="`${id}-label`" class="wish-label">{{ t('settings.picture') }}</p>
      <p :id="`${id}-hint`" class="switch-hint">{{ t('settings.pictureHint') }}</p>
      <div class="actions">
        <artui-button>
          <button data-variant="secondary" data-size="s" ref="chooseButton" type="button" :aria-describedby="`${id}-hint`" :aria-disabled="busy || undefined" @click="!busy && input?.click()">
            {{ picture ? t('settings.pictureChange') : t('settings.pictureAdd') }}
          </button>
        </artui-button>
        <artui-button v-if="picture">
          <button data-variant="quiet" data-size="s" type="button" :aria-disabled="busy || undefined" @click="remove($event.currentTarget as HTMLElement)">{{ t('settings.pictureRemove') }}</button>
        </artui-button>
      </div>
      <input ref="input" type="file" accept="image/*" class="visually-hidden" tabindex="-1" aria-hidden="true" @change="onFile">
      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </div>
    <PictureCrop ref="crop" />
    <ConfirmDialog ref="confirm" :title="t('settings.pictureRemoveTitle')" :body="t('settings.pictureRemoveBody')" :confirm="t('settings.pictureRemove')" />
  </div>
</template>
