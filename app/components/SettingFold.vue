<script setup lang="ts">
// A setting that shows what it is now, and unfolds into its form when someone wants another.
const props = defineProps<{ label: string, value?: string, open?: boolean }>()

const { t } = useI18n()
const fold = useTemplateRef<HTMLDetailsElement>('fold')
const summary = useTemplateRef<HTMLElement>('summary')
// Vue would put `open` back at every change of the page: it only says how the row starts.
const starts = props.open

/** After a change that is done. The focus was in the form, which is gone from view. */
function close() {
  if (!fold.value?.open) return
  fold.value.open = false
  summary.value?.focus()
}
defineExpose({ close })
</script>

<template>
  <li class="setting">
    <details ref="fold" class="setting-fold" :open="starts || undefined">
      <summary ref="summary">
        <span class="setting-text">
          <span class="setting-name">{{ label }}</span>
          <span v-if="value" class="setting-value">{{ value }}</span>
        </span>
        <span class="setting-change when-shut">{{ t('settings.change') }}</span>
        <span class="setting-change when-open">{{ t('share.close') }}</span>
      </summary>
      <div class="setting-body"><slot /></div>
    </details>
  </li>
</template>
