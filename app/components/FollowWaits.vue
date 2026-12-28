<script setup lang="ts">
import { toast } from '~/components/ui/toast-element'

defineProps<{ hint: string }>()
const waits = defineModel<boolean>({ required: true })

const { t, locale } = useI18n()
const { parse } = useApiError()
const busy = ref(false)

async function again() {
  if (busy.value) return
  busy.value = true
  try {
    const { confirmed } = await $fetch<{ confirmed: boolean }>('/api/me/confirm-mail', { method: 'POST', body: { locale: locale.value } })
    if (confirmed) waits.value = false
    toast.show({ type: 'success', title: t(confirmed ? 'settings.mailConfirmed' : 'follow.sentAgain') })
  }
  catch (error) {
    toast.show({ type: 'error', title: parse(error).message })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <!-- Always there, so that a screen reader hears it when its words arrive. -->
  <div class="follow-waits" role="status">
    <template v-if="waits">
      <AppIcon name="mail" />
      <p>
        <strong>{{ t('follow.waits') }}</strong>
        {{ hint }}
        <button type="button" class="follow-again" :aria-disabled="busy || undefined" @click="again">{{ t('follow.again') }}</button>
      </p>
    </template>
  </div>
</template>
