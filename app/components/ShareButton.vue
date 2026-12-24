<script setup lang="ts">
defineProps<{ path: string, share?: { title: string, text: string } }>()
const { t } = useI18n()

const element = useTemplateRef<HTMLElement & { share?: () => Promise<boolean> }>('element')

const openSheet = () => element.value?.share?.() ?? Promise.resolve(false)

defineExpose({ share: openSheet })
</script>

<template>
  <artui-share
    ref="element"
    :url="path"
    :text="share?.text"
    :share-title="share?.title"
    :copy-only="share ? undefined : ''"
    :copied-label="t('share.copied')"
    :manual-label="t('share.manual')"
  >
    <artui-button>
      <button data-variant="secondary" type="button">
        <span class="wordings">
          <span v-if="share" data-artui-wording="share"><AppIcon name="share" />{{ t('share.open') }}</span>
          <span data-artui-wording="copy"><AppIcon name="share" />{{ t('share.copy') }}</span>
          <span data-artui-wording="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
        </span>
      </button>
    </artui-button>
  </artui-share>
</template>
