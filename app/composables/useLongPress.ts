export function useLongPress(target: Ref<HTMLElement | null>, options: {
  enabled: () => boolean
  onPress: (wishId: number, event: PointerEvent) => void
  ms?: number
  slop?: number
}) {
  const ms = options.ms ?? 500
  const slop = options.slop ?? 8
  const controls = '.wish-tick, .wish-tags, .inline-edit, .wish-handle, a, input, textarea, select'

  let timer: ReturnType<typeof setTimeout> | undefined
  let start: PointerEvent | null = null
  let held: number | null = null

  function cancel() {
    clearTimeout(timer)
    timer = undefined
    start = null
  }

  function rowOf(element: Element | null): number | null {
    const head = element?.closest('.wish-head')
    if (!head || element!.closest(controls)) return null
    const id = Number(head.closest('li.wish-row')?.id.replace(/^wish-/, ''))
    return Number.isInteger(id) && id > 0 ? id : null
  }

  // The click that ends a long press must not open or tick the row. The next click is swallowed,
  // up to a moment after the press's pointer is up: a touch's click can come a little later.
  function swallowClick(pointerId: number) {
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
      window.removeEventListener('click', swallow, true)
    }
    const release = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 400)
    }
    window.addEventListener('click', swallow, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }

  function onDown(event: PointerEvent) {
    cancel()
    if (!options.enabled() || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const id = rowOf(event.target as Element)
    if (id === null) return
    start = event
    timer = setTimeout(() => {
      const pressed = start
      timer = undefined
      start = null
      if (!pressed) return
      navigator.vibrate?.(10)
      held = pressed.pointerId
      swallowClick(pressed.pointerId)
      options.onPress(id, pressed)
    }, ms)
  }

  function onMove(event: PointerEvent) {
    if (!start || event.pointerId !== start.pointerId) return
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > slop) cancel()
  }

  function onEnd(event: PointerEvent) {
    if (event.pointerId === held) held = null
    if (start && event.pointerId === start.pointerId) cancel()
  }

  function onContextMenu(event: Event) {
    if (!options.enabled() || rowOf(event.target as Element) === null) return
    // A name that is selected keeps its menu: that is where a mouse finds "Copy". A finger
    // can't select the name of a row it can move, so the menu of a long press still stays away.
    const title = (event.target as Element).closest('.wish-title')
    const selection = window.getSelection()
    if (title && selection && !selection.isCollapsed && selection.containsNode(title, true)) return
    event.preventDefault()
  }

  // The list can appear after the page mounts (its first wish), so its listeners follow the ref.
  watch(target, (list, old) => {
    old?.removeEventListener('pointerdown', onDown)
    old?.removeEventListener('contextmenu', onContextMenu)
    list?.addEventListener('pointerdown', onDown)
    list?.addEventListener('contextmenu', onContextMenu)
  }, { immediate: true, flush: 'post' })

  onMounted(() => {
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onEnd, { passive: true })
    window.addEventListener('pointercancel', onEnd, { passive: true })
    window.addEventListener('scroll', cancel, { passive: true })
  })

  onBeforeUnmount(() => {
    cancel()
    target.value?.removeEventListener('pointerdown', onDown)
    target.value?.removeEventListener('contextmenu', onContextMenu)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onEnd)
    window.removeEventListener('pointercancel', onEnd)
    window.removeEventListener('scroll', cancel)
  })

  return { isHeld: (pointerId: number) => held === pointerId }
}
