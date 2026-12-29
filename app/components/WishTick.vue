<script setup lang="ts">
import type { WishView } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'
import { toast } from '~/components/ui/toast-element'
import type { ToastHandle } from '~/components/ui/toast-element'

// `worded`: with its word beside it, for an owner on a list of their own.
const props = defineProps<{ wish: WishView, tick: WishTickState, worded?: boolean }>()

const { t } = useI18n()
const countId = computed(() => `wish-${props.wish.id}-tick-count`)
const own = computed(() => props.wish.role === 'owner')

// Only for what is now all there. A visitor with reduced motion never has the mark, nor the paint.
const splash = computed(() => own.value && (motion.value === 'on' || motion.value === 'up')
  && isCheckedOff({ ...props.wish, mine: props.tick.mine } as WishView))

// An owner's own wish that more is wanted of has a plus and no box: a box would be ticked and
// then empty again. Each one that is in is a row under "Gekregen".
const full = computed(() => !props.tick.raisable && props.tick.mine > 0)

const root = useTemplateRef<HTMLElement>('root')
const { motion, was, mark: move, still, onAnimationDone } = useTickMotion(() => root.value)
const mark = (before: number) => move(before, props.tick.mine)

let said: ToastHandle | null = null
watch(() => props.tick.rollbacks, () => {
  still()
  said?.dismiss()
})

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
  if (!(await props.tick.more())) return
  mark(before)
  if (!own.value) return
  said?.dismiss()
  said = toast.show({
    type: 'success',
    title: t('tick.ownAdded', { title: props.wish.title }),
    description: t('tick.ownAddedHint', { n: props.tick.mine }),
    // The last one takes the row along to "Gekregen", where unchecking it does the same.
    ...(props.tick.raisable ? { action: { label: t('undo.action'), onAction: () => void props.tick.less() } } : {}),
  })
}
</script>

<template>
  <div
    ref="root"
    class="wish-tick"
    :class="{ worded }"
    :data-tick="motion ?? undefined"
    @animationend="onAnimationDone"
    @animationcancel="onAnimationDone"
  >
    <span v-if="splash" class="splatter tick-splash" aria-hidden="true" />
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
      <span v-if="worded" class="tick-word" aria-hidden="true">{{ t('tick.ownWord') }}</span>
    </label>
    <template v-else>
      <button
        type="button"
        :class="own ? ['tick-more', { on: full }] : ['tick-count', { on: tick.mine > 0 }]"
        :aria-label="t(own ? 'tick.ownMore' : 'tick.more', { title: wish.title })"
        :aria-disabled="!tick.raisable || tick.blocked || undefined"
        :aria-describedby="tick.describedBy ? `${countId} ${tick.describedBy}` : countId"
        @click="onCount"
      >
        <span v-if="own" class="tick-more-box" aria-hidden="true"><AppIcon name="plus" /><AppIcon name="check" /></span>
        <span v-if="worded" class="tick-word" aria-hidden="true">{{ t('tick.ownWord') }}</span>
        <span v-else class="tick-count-number" aria-hidden="true">
          <span :key="tick.mine" class="tick-count-figure" :data-was="motion ? was : undefined">{{ tick.mine }}</span>
        </span>
      </button>
      <span :id="countId" class="visually-hidden" aria-live="polite">{{ tick.countWords }}</span>
    </template>
  </div>
</template>
