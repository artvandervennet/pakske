<script setup lang="ts">
const props = defineProps<{ path: string, text: string, share?: { title: string, text: string } }>()
const { t } = useI18n()

const id = useId()
const origin = useRequestURL().origin
const address = computed(() => origin + props.path)
const field = useTemplateRef<HTMLInputElement>('field')
const button = useTemplateRef<{ share: () => Promise<boolean> }>('button')

function focus() {
  field.value?.focus()
  field.value?.select()
}
const openSheet = () => button.value?.share() ?? Promise.resolve(false)

defineExpose({ focus, share: openSheet })
</script>

<template>
  <div class="one-time-link" role="group" :aria-labelledby="`${id}-text`">
    <p :id="`${id}-text`" class="one-time-link-text">{{ text }}</p>
    <input
      ref="field"
      type="text"
      class="one-time-link-address"
      readonly
      :value="address"
      :aria-label="t('share.manual')"
      @focus="field?.select()"
    >
    <ShareButton ref="button" :path="path" :share="props.share" />
  </div>
</template>
