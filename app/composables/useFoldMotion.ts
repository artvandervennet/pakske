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

  function onTransitionDone(event: TransitionEvent) {
    if (event.target !== options.part() || event.propertyName !== 'grid-template-rows') return
    // A second press halfway turns the fold around: the browser cancels the first transition and
    // starts the way back, which still needs the mark.
    if (event.type === 'transitioncancel' && moving()) return
    motion.value = null
  }

  return { motion, press, onTransitionDone }
}
