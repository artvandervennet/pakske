<script setup lang="ts">
const props = defineProps<{ token: string, following: boolean }>()

const { t, locale } = useI18n()
const { parse } = useApiError()

const on = ref(props.following)
const busy = ref(false)
const said = ref('')
const problem = ref('')
watch(() => props.following, following => (on.value = busy.value ? on.value : following))

async function toggle() {
  if (busy.value) return
  busy.value = true
  said.value = ''
  problem.value = ''
  const url = `/api/lists/${props.token}/follow`
  try {
    if (on.value) {
      await $fetch(url, { method: 'DELETE' })
      on.value = false
      said.value = t('follow.stopped')
    }
    else {
      const { confirmed } = await $fetch<{ confirmed: boolean }>(url, { method: 'PUT', body: { locale: locale.value } })
      on.value = true
      said.value = t(confirmed ? 'follow.started' : 'follow.confirmFirst')
    }
  }
  catch (error) {
    problem.value = parse(error).message
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <artui-button>
    <button data-variant="secondary" type="button" :aria-disabled="busy || undefined" @click="toggle"><AppIcon name="bell" />{{ t(on ? 'follow.stop' : 'follow.start') }}</button>
  </artui-button>
  <p v-if="problem" class="form-message" role="alert">{{ problem }}</p>
  <p class="form-message" role="status">{{ said }}</p>
</template>
