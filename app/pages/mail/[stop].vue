<script setup lang="ts">
// Opening the page changes nothing: a mail program may open links to look at them.
const route = useRoute()
const { t } = useI18n()
const localePath = useLocalePath()

const stop = encodeURIComponent(String(route.params.stop))
const { data } = await useAsyncData('mail-stop', () => $fetch<{ kind: 'updates' | 'holiday' | 'changelog' }>(`/api/mail/${stop}`).catch((error) => {
  if (error?.statusCode === 404) return null
  throw error
}))

const done = ref(false)
const { form, pending, message, run } = useForm(async () => {
  await $fetch(`/mail/${stop}`, { method: 'POST' })
  done.value = true
})

const title = computed(() => t(data.value ? 'mailStop.title' : 'mailStop.goneTitle'))
useHead({ title })
</script>

<template>
  <div>
    <PageHead :title="title" :lead="data && !done ? t(`mailStop.${data.kind}`) : null" />
    <section class="band wide" data-paint="1">
      <div class="inner">
        <div class="form">
          <p class="form-message" role="status">{{ done && data ? t(`mailStop.${data.kind}Done`) : '' }}</p>
          <p v-if="!data" class="form-message">{{ t('mailStop.gone') }}</p>
          <form v-else-if="!done" ref="form" class="form" method="post" @submit.prevent="run">
            <p v-if="message" class="form-message" role="alert">{{ message }}</p>
            <div class="actions">
              <artui-button>
                <button type="submit" :aria-disabled="pending || undefined">{{ t('mailStop.confirm') }}</button>
              </artui-button>
            </div>
          </form>
          <p><NuxtLink :to="localePath('/settings')">{{ t('mailStop.settings') }}</NuxtLink></p>
        </div>
      </div>
    </section>
  </div>
</template>
