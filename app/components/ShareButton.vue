<script setup lang="ts">
defineProps<{ path: string, share?: { title: string, text: string } }>()
const { t } = useI18n()

const element = useTemplateRef<HTMLElement & { share?: () => Promise<boolean> }>('element')

const openSheet = () => element.value?.share?.() ?? Promise.resolve(false)

defineExpose({ share: openSheet })
</script>

<template>
  <art-share
    ref="element"
    :url="path"
    :text="share?.text"
    :heading="share?.title"
    :nosheet="share ? undefined : ''"
    :copied-label="t('share.copied')"
    :manual-label="t('share.manual')"
  >
    <art-button variant="secondary">
      <button type="button">
        <span class="wordings">
          <span v-if="share" data-when="share"><AppIcon name="share" />{{ t('share.open') }}</span>
          <span data-when="copy"><AppIcon name="share" />{{ t('share.copy') }}</span>
          <span data-when="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
        </span>
      </button>
    </art-button>
  </art-share>
</template>
