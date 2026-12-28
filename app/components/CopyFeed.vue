<script setup lang="ts">
defineProps<{ url: string }>()
const { t } = useI18n()
</script>

<template>
  <!-- It copies the address, which is what a feed reader asks for: a browser shows the feed as code. -->
  <artui-share copy-only :url="url" :copied-label="t('share.feedCopied')" :manual-label="t('share.feedManual')">
    <artui-button>
      <button data-variant="secondary" type="button">
        <span class="wordings">
          <span data-artui-wording="copy"><AppIcon name="feed" />{{ t('share.feedButton') }}</span>
          <span data-artui-wording="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
        </span>
      </button>
    </artui-button>
  </artui-share>
</template>
