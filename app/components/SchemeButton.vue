<script setup lang="ts">
const { t } = useI18n()
const { current, choose } = useScheme()

const next = computed(() => SCHEMES[(SCHEMES.indexOf(current.value ?? 'auto') + 1) % SCHEMES.length]!)
const name = computed(() => (current.value ? t(SCHEME_LABEL[current.value]) : t('settings.appearanceTitle')))
const label = computed(() => current.value
  ? t('settings.schemeNext', { now: t(SCHEME_LABEL[current.value]), next: t(SCHEME_LABEL[next.value]) })
  : undefined)
</script>

<template>
  <button type="button" class="scheme-button" :data-scheme="current ?? undefined" :disabled="current === null" :aria-label="label" @click="choose(next)">
    <span class="scheme-dab" aria-hidden="true" />
    <span>{{ name }}</span>
  </button>
</template>
