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
 * does that. `motion` goes when its transition ends or is cancelled, at once when none runs
 * (reduced motion, a browser without the feature), and as soon as `stop` turns true. A cancelled
 * transition that left no other running, such as when the part is taken off the page halfway,
 * would otherwise leave the mark behind.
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

  const moving = () => options.part()?.getAnimations().some(animation => animation instanceof CSSTransition) ?? false

  watch(options.shown, async (shown) => {
    motion.value = pressed && !options.stop() ? (shown ? 'opening' : 'closing') : null
    pressed = false
    if (!motion.value) return
    await nextTick()
    if (!moving()) motion.value = null
  })

  watch(options.stop, (stop) => {
    if (stop) motion.value = null
  })

  /** For both `transitionend` and `transitioncancel` on the element that holds the part. */
  function onTransitionDone(event: TransitionEvent) {
    if (event.target !== options.part() || event.propertyName !== 'grid-template-rows') return
    // A second press halfway turns the fold around: the browser cancels the first transition and
    // starts the way back, which still needs the mark.
    if (event.type === 'transitioncancel' && moving()) return
    motion.value = null
  }

  return { motion, press, onTransitionDone }
}
