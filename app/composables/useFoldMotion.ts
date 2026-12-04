/**
 * How something that folds open and shut moves: a group of wishes (WishGroup.vue) and a wish
 * (WishRow.vue). Only the person's own press moves it: `press` wraps what the press does, and the
 * change it brings to `shown` gets `motion`, 'opening' or 'closing', which the component puts on
 * the element as `data-fold` for the stylesheet. Every other change (a link, a focus, the
 * browser's search, edit mode, a refresh) leaves `motion` empty, and the thing is open or shut at
 * once, as someone on their way to a wish needs.
 *
 * While it closes, `motion` is 'closing': the component keeps the part that folds on the page,
 * inert, until it has shrunk, and only then hides it. `part` is the element whose transition
 * does that. `motion` goes when its transition ends, at once when none runs (reduced motion, a
 * browser without the feature), and as soon as `stop` turns true.
 */
export function useFoldMotion(options: { shown: () => boolean, part: () => HTMLElement | null | undefined, stop: () => boolean }) {
  const motion = ref<'opening' | 'closing' | null>(null)
  let pressed = false

  function press(act: () => void) {
    pressed = true
    act()
    // Queued after the change the press made, so a press that changed nothing leaves no mark for
    // a later change that isn't one.
    nextTick(() => (pressed = false))
  }

  watch(options.shown, async (shown) => {
    motion.value = pressed && !options.stop() ? (shown ? 'opening' : 'closing') : null
    pressed = false
    if (!motion.value) return
    await nextTick()
    if (!options.part()?.getAnimations().some(animation => animation instanceof CSSTransition)) motion.value = null
  })

  watch(options.stop, (stop) => {
    if (stop) motion.value = null
  })

  function onTransitionEnd(event: TransitionEvent) {
    if (event.target === options.part() && event.propertyName === 'grid-template-rows') motion.value = null
  }

  return { motion, press, onTransitionEnd }
}
