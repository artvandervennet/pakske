<script setup lang="ts">
defineProps<{ title: string, checked: boolean, used?: boolean }>()
const emit = defineEmits<{ mark: [inHand: boolean] }>()

const { t } = useI18n()

// The same landing and lifting as the tick on a wish.
const root = useTemplateRef<HTMLElement>('root')
const { motion, mark, onAnimationDone } = useTickMotion(() => root.value)

function onChange(event: Event) {
  const inHand = (event.target as HTMLInputElement).checked
  emit('mark', inHand)
  mark(inHand ? 0 : 1, inHand ? 1 : 0)
}
</script>

<template>
  <label
    ref="root"
    class="bought-box"
    :data-tick="motion ?? undefined"
    @animationend="onAnimationDone"
    @animationcancel="onAnimationDone"
  >
    <span class="tick-box drawn">
      <input
        type="checkbox"
        :checked="checked"
        :aria-label="t(used ? 'got.usedOf' : 'home.boughtOf', { title })"
        @change="onChange"
      >
      <AppIcon name="check" />
    </span>
    <!-- The box is named with the gift's name in it; these are the same words for the eye. -->
    <span class="bought-word" aria-hidden="true">{{ t(used ? 'got.used' : 'home.bought') }}</span>
  </label>
</template>
