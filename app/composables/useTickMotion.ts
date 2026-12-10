/**
 * The motion of a tick: `on` when it lands, `off` when it lifts, `up` and `down` when its
 * number changes. The root carries it as `data-tick`, which the styles draw from, until
 * nothing in it moves. A higher number drops in from above, a lower one comes up from below.
 */
export function useTickMotion(root: () => HTMLElement | null | undefined) {
  const motion = ref<'on' | 'off' | 'up' | 'down' | null>(null)
  const was = ref(0)

  const moving = () => root()?.getAnimations({ subtree: true })
    .some(animation => animation instanceof CSSAnimation && animation.playState === 'running') ?? false

  async function mark(before: number, after: number) {
    if (after === before) return
    was.value = before
    motion.value = after === 0 ? 'off' : before === 0 ? 'on' : after > before ? 'up' : 'down'
    await nextTick()
    if (!moving()) motion.value = null
  }

  function still() {
    motion.value = null
  }

  // For both `animationend` and `animationcancel`. The box and its check end at different times,
  // and a second press cancels the first motion while the next one still needs the mark, so it
  // goes only once nothing in the tick is moving any more.
  function onAnimationDone() {
    if (!moving()) motion.value = null
  }

  return { motion, was, mark, still, onAnimationDone }
}
