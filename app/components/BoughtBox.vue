<script setup lang="ts">
defineProps<{ title: string, checked: boolean }>()
defineEmits<{ mark: [inHand: boolean] }>()

const { t } = useI18n()
</script>

<template>
  <label class="bought-box">
    <span class="tick-box drawn">
      <input
        type="checkbox"
        :checked="checked"
        :aria-label="t('home.boughtOf', { title })"
        @change="$emit('mark', ($event.target as HTMLInputElement).checked)"
      >
      <AppIcon name="check" />
    </span>
    <!-- The box is named with the gift's name in it; these are the same words for the eye. -->
    <span class="bought-word" aria-hidden="true">{{ t('home.bought') }}</span>
  </label>
</template>
