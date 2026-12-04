<script setup lang="ts">
// The profile picture in Settings: the picture as friends see it, a button that opens the file
// chooser, and one that takes the picture away again. The chosen photo is made small in the
// browser and saved at once. Without a photo of their own a person has the study in two
// paints that is drawn from their account, here as everywhere.
const props = defineProps<{ person: { id: number, picture: string | null } }>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const { parse } = useApiError()
const id = useId()

const input = useTemplateRef<HTMLInputElement>('input')
const chooseButton = useTemplateRef<HTMLButtonElement>('chooseButton')
const busy = ref(false)
const error = ref('')
const status = ref('')
// The chosen picture, shown while it uploads and until the page has the saved one.
const preview = ref<string | null>(null)
// "Weghalen" takes the picture away at the press, until the page has the answer.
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
// A photo on its way keeps its preview: the page may get the saved removal before it (the photo
// waits for that removal), and the photo's own answer brings the page the photo.
watch(() => props.person.picture, () => {
  if (!busy.value) setPreview(null)
  removing.value = false
})
onBeforeUnmount(() => setPreview(null))

async function onFile() {
  const file = input.value?.files?.[0]
  if (!file || busy.value) return
  busy.value = true
  error.value = ''
  status.value = ''
  try {
    let small: Blob
    try {
      // A face in a circle of a few dozen pixels needs no more than this.
      small = await resizeImage(file, 512)
    }
    catch {
      error.value = t('errors.invalid_image')
      return
    }
    setPreview(small)
    const data = new FormData()
    data.append('image', small, 'image.jpg')
    await removal
    await $fetch<unknown>('/api/me/image', { method: 'PUT', body: data })
    // A removal refused meanwhile said why; the photo that is saved now replaces what it was about.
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
    // Choosing the same file again should still count as a choice.
    if (input.value) input.value.value = ''
  }
}

// The picture and its button go at the press, the focus goes to the button that stays, and the
// request follows. A refusal brings the picture back with the reason.
async function remove() {
  if (busy.value || removing.value) return
  removing.value = true
  error.value = ''
  status.value = t('settings.pictureRemoved')
  await nextTick()
  chooseButton.value?.focus()
  const request = $fetch<unknown>('/api/me/image', { method: 'DELETE' })
  removal = request.catch(() => {})
  try {
    await request
    emit('changed')
  }
  catch (failure) {
    removing.value = false
    status.value = ''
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
        <art-button variant="secondary" size="s">
          <button ref="chooseButton" type="button" :aria-describedby="`${id}-hint`" :aria-disabled="busy || undefined" @click="!busy && input?.click()">
            {{ picture ? t('settings.pictureChange') : t('settings.pictureAdd') }}
          </button>
        </art-button>
        <art-button v-if="picture" variant="quiet" size="s">
          <button type="button" :aria-disabled="busy || undefined" @click="remove">{{ t('settings.pictureRemove') }}</button>
        </art-button>
      </div>
      <!-- The button above is the control; the browser's own file field stays out of sight and out of the tab order. -->
      <input ref="input" type="file" accept="image/*" class="visually-hidden" tabindex="-1" aria-hidden="true" @change="onFile">
      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </div>
  </div>
</template>
