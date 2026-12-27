<script setup lang="ts">
import Toaster from '~/components/ui/vue/toaster.vue'

const props = defineProps<{ inPanel?: boolean }>()

const { t } = useI18n()
const { message, undone } = useUndo()

// While the footer is in view the toast sits above it, not on its links. Not on a phone: there
// the footer fills most of the screen, and the toast stays at the bottom, by the thumb.
const lift = ref(0)
function measure() {
  const footer = matchMedia('(min-width: 40rem)').matches ? document.querySelector('.page-footer') : null
  lift.value = footer ? Math.max(0, Math.round(innerHeight - footer.getBoundingClientRect().top)) : 0
}

if (!props.inPanel) {
  watch(message, (now, _before, onCleanup) => {
    if (now === null) return
    measure()
    // The page also gets shorter or longer without scrolling, as the removed row goes.
    const resized = new ResizeObserver(measure)
    resized.observe(document.body)
    addEventListener('scroll', measure, { passive: true })
    addEventListener('resize', measure)
    onCleanup(() => {
      resized.disconnect()
      removeEventListener('scroll', measure)
      removeEventListener('resize', measure)
    })
  }, { flush: 'post' })
  onMounted(() => message.value !== null && measure())
}
</script>

<template>
  <!-- Always there, so the words are announced when they appear. The toast says the removal itself. -->
  <p class="visually-hidden" role="status">{{ undone ? t('undo.done') : '' }}</p>
  <Toaster position="bottom-center" :style="{ '--lift': `${lift}px` }" />
</template>
