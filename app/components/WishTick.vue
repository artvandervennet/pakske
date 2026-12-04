<script setup lang="ts">
import type { WishView } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'

// "I'm giving this", at the start of a folded row, in a column as narrow as a box on every row.
// A wish asked for once has a box. One asked for more than once, or without a limit, has a
// count the size of that box: it shows this person's number, and pressing it gives one more.
// Lowering is done in the opened card, where the full stepper is (WishGive). When no more can
// be given the count looks and announces as unavailable, like the box.
// The state and the requests are the row's (useWishTick), shared with the card's control.
const props = defineProps<{ wish: WishView, tick: WishTickState }>()

const { t } = useI18n()
const countId = computed(() => `wish-${props.wish.id}-tick-count`)
// An owner ticks what they have themselves; anyone else what they give.
const own = computed(() => props.wish.role === 'owner')

// How the tick moves after this person's own press, once the server took it: 'on' when the box
// is ticked or the count leaves 0, 'off' when the box is unticked, 'up' when the count rises
// further. The element gets it as `data-tick` and the stylesheet does the rest ("A tick that
// lands" in app.css). Only a press that saved sets it: a refusal, a refresh, someone else's
// change and the page loading leave it empty, so nothing moves for them. It is ours, not the
// row's: the card's control (WishGive) shares the state while this one isn't on the page, and
// a mark left there would play when the card folds shut. `was` is the number the count leaves.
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
  // Nothing started (reduced motion, or a browser without the animations): no mark to leave.
  if (!moving()) motion.value = null
}

// For both `animationend` and `animationcancel`. The box and its check end at different times,
// and a second press cancels the first motion while the next one still needs the mark, so it
// goes only once nothing in the tick is moving any more.
function onAnimationDone() {
  if (!moving()) motion.value = null
}

// The box never toggles itself: it shows what the server has, and changes once that does.
async function onBox(event: Event) {
  event.preventDefault()
  const before = props.tick.mine
  if (await props.tick.flip()) mark(before)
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
      <!-- The check is drawn over the box rather than by the browser, so it can draw itself on. -->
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
        <!-- A new element for every number, so a press that lands while the last one still
             moves starts its own motion. -->
        <span class="tick-count-number" aria-hidden="true">
          <span :key="tick.mine" class="tick-count-figure" :data-was="motion ? was : undefined">{{ tick.mine }}</span>
        </span>
      </button>
      <span :id="countId" class="visually-hidden" aria-live="polite">{{ tick.countWords }}</span>
    </template>
  </div>
</template>
