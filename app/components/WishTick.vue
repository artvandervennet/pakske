<script setup lang="ts">
import type { WishView } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'

const props = defineProps<{ wish: WishView, tick: WishTickState }>()

const { t } = useI18n()
const countId = computed(() => `wish-${props.wish.id}-tick-count`)
const own = computed(() => props.wish.role === 'owner')

const motion = ref<'on' | 'off' | 'up' | null>(null)
const was = ref(0)
const root = useTemplateRef<HTMLElement>('root')

const moving = () => root.value?.getAnimations({ subtree: true })
  .some(animation => animation instanceof CSSAnimation && animation.playState === 'running') ?? false

async function mark(before: number) {
  const after = props.tick.mine
  if (after === before) return
  was.value = before
  motion.value = after === 0 ? 'off' : before === 0 ? 'on' : 'up'
  await nextTick()
  if (!moving()) motion.value = null
}

watch(() => props.tick.rollbacks, () => {
  motion.value = null
})

// For both `animationend` and `animationcancel`. The box and its check end at different times,
// and a second press cancels the first motion while the next one still needs the mark, so it
// goes only once nothing in the tick is moving any more.
function onAnimationDone() {
  if (!moving()) motion.value = null
}

// The box shows the tick's number, which mostly changes at the press itself: then the browser's
// own toggle is that change. When it doesn't (before hydration, nothing left to take, or an
// owner who is asked first) the toggle is cancelled, and the box changes once the number does.
// Cancelling it in every case could undo the change: the browser puts a cancelled box back
// when the click is over, which can be after Vue has drawn the new number.
async function onBox(event: Event) {
  const before = props.tick.mine
  const shown = props.tick.flip()
  if (props.tick.mine === before) event.preventDefault()
  if (await shown) mark(before)
}

async function onCount() {
  const before = props.tick.mine
  if (await props.tick.more()) mark(before)
}
</script>

<template>
  <div
    ref="root"
    class="wish-tick"
    :data-tick="motion ?? undefined"
    @animationend="onAnimationDone"
    @animationcancel="onAnimationDone"
  >
    <label v-if="tick.once" class="tick-box drawn">
      <!-- aria-disabled instead of disabled: a control that turns disabled under the keyboard
           loses the focus, and the person pressing it would have to find their place again. -->
      <input
        type="checkbox"
        :checked="tick.mine > 0"
        :disabled="!tick.hydrated || undefined"
        :aria-disabled="tick.unavailable || tick.blocked || undefined"
        :aria-describedby="tick.describedBy"
        @click="onBox"
      >
      <AppIcon name="check" />
      <span class="visually-hidden">{{ t(own ? 'tick.ownBox' : 'tick.box', { title: wish.title }) }}</span>
    </label>
    <template v-else>
      <button
        type="button"
        class="tick-count"
        :class="{ on: tick.mine > 0 }"
        :aria-label="t('tick.more', { title: wish.title })"
        :aria-disabled="!tick.raisable || tick.blocked || undefined"
        :aria-describedby="tick.describedBy ? `${countId} ${tick.describedBy}` : countId"
        @click="onCount"
      >
        <span class="tick-count-number" aria-hidden="true">
          <span :key="tick.mine" class="tick-count-figure" :data-was="motion ? was : undefined">{{ tick.mine }}</span>
        </span>
      </button>
      <span :id="countId" class="visually-hidden" aria-live="polite">{{ tick.countWords }}</span>
    </template>
  </div>
</template>
