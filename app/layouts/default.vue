<script setup lang="ts">
const { t } = useI18n()
const { inPanel } = useUndo()
</script>

<template>
  <a class="skip-link" href="#main">{{ t('site.skip') }}</a>
  <AppHeader />
  <main id="main" tabindex="-1">
    <slot />
  </main>
  <!-- The notices are a dialog, which shuts off what is outside it: they have the toaster themselves. -->
  <UndoToaster v-if="!inPanel" />
  <AppFooter />
</template>
