<script setup lang="ts">
import { toast } from '~/components/ui/toast-element'
import type { ToastHandle, ToastOptions } from '~/components/ui/toast-element'

const props = defineProps<{ url: string, following: boolean, words: { started: string, startedHint: string, stopped: string } }>()
const waits = defineModel<boolean>('waits', { required: true })

const { t, locale } = useI18n()
const { parse } = useApiError()

const on = ref(props.following)
const busy = ref(false)
watch(() => props.following, following => (on.value = busy.value ? on.value : following))

// One at a time: “you follow” above “you no longer follow” says nothing.
let said: ToastHandle | null = null
function say(options: ToastOptions) {
  said?.dismiss()
  said = toast.show(options)
}

// The button shows the new state right away, and goes back when the server refuses.
async function onPress(event: Event) {
  event.preventDefault()
  if (busy.value) return
  const wanted = !on.value
  on.value = wanted
  busy.value = true
  said?.dismiss()
  try {
    if (wanted) {
      const { confirmed } = await $fetch<{ confirmed: boolean }>(props.url, { method: 'PUT', body: { locale: locale.value } })
      waits.value = !confirmed
      // Whoever has to confirm first reads that under the button, where it stays.
      if (confirmed) say({ type: 'success', title: props.words.started, description: props.words.startedHint })
    }
    else {
      await $fetch(props.url, { method: 'DELETE' })
      waits.value = false
      say({ title: props.words.stopped })
    }
  }
  catch (error) {
    on.value = !wanted
    say({ type: 'error', title: parse(error).message })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <artui-button class="follow-button" :pressed="on || undefined" :pending="busy || undefined" @artui-pressed-change="onPress">
    <button type="button" :aria-pressed="on ? 'true' : 'false'"><AppIcon name="mail" data-artui-icon="unpressed" /><AppIcon name="check" data-artui-icon="pressed" /><span class="follow-words">{{ t('follow.button') }}</span></button>
  </artui-button>
</template>
