/**
 * Dragging a row of a list to another place, with a mouse or a finger. The row lifts and follows
 * the pointer while the others stay put; a line shows where it will land, and it moves there once,
 * on release. Near the top or bottom of the screen the page scrolls. Escape, or the browser taking
 * the touch over, puts it back.
 * The places it can land are between the stops in `list`: every wish row and every group's
 * heading, in the order on screen, each marked with its key in `order` (`data-order-key`). Only a
 * row is dragged. Dropped just under a heading it joins that group, an empty one too; dropped
 * above the first heading it has none.
 * The listeners are on the document, so the drag goes on when the pointer leaves the row, and it
 * follows only the pointer that started it. `start` can take over a pointer that is already down,
 * such as the one that just held a row (useLongPress).
 * A pointer that goes down on the handle and up again without having moved was a press of the
 * handle, not a drag: `onTap` hears of it (the page then offers to move the row without dragging).
 */
export function useDragReorder(options: {
  list: Ref<HTMLElement | null>
  order: Ref<string[]>
  move: (id: number, to: number) => void
  onDrop: () => void
  onTap?: (id: number) => void
}) {
  const dragging = ref<number | null>(null)

  let pointerId = -1
  // A finger is followed through its touch events: the browser may cancel its pointer events
  // (pointercancel) as soon as the finger moves, when it starts on a row that scrolls the page.
  // Touch events keep going to the element the finger first touched, even after edit mode has
  // swapped it out of the page, so they are heard there rather than on the document.
  let touched: EventTarget | null = null
  let item: HTMLElement | null = null
  let startY = 0
  let startScroll = 0
  let lastY = 0
  let to = -1
  // Whether this drag may end as a tap, and whether the pointer has left the spot it went down on.
  let tappable = false
  let travelled = false
  let frame = 0
  let lastFrame = 0

  /** The stops other than the dragged row, in order on screen. */
  function others(): HTMLElement[] {
    return [...(options.list.value?.querySelectorAll<HTMLElement>('[data-order-key]') ?? [])].filter(stop => stop !== item)
  }

  /** Where the dragged wish is now in `order`, which is also where it lands when it stays put. */
  const here = () => options.order.value.indexOf(`wish-${dragging.value}`)

  /**
   * Where the row would land, as a place in `order` without the dragged wish: before the first
   * other stop whose middle is below the pointer. Counted by the stop's key, so it holds also if
   * the page shows something `order` doesn't have.
   */
  function dropSpot(stops: HTMLElement[]): { to: number, stop: number } {
    const stop = stops.findIndex((other) => {
      const box = other.getBoundingClientRect()
      return box.top + box.height / 2 > lastY
    })
    const rest = options.order.value.filter(key => key !== `wish-${dragging.value}`)
    const to = stop === -1 ? rest.length : rest.indexOf(stops[stop]!.dataset.orderKey!)
    return { to, stop: stop === -1 ? stops.length : stop }
  }

  function update() {
    const list = options.list.value
    if (!item || !list || dragging.value === null) return
    item.style.translate = `0 ${lastY - startY + (window.scrollY - startScroll)}px`
    const stops = others()
    const spot = dropSpot(stops)
    to = spot.to
    // No line where the row already is: dropping there changes nothing.
    if (to === -1 || to === here() || !stops.length) {
      delete list.dataset.drop
      return
    }
    // The line goes under the stop before the spot: at the end of the block above a heading,
    // rather than in the space over it, and right under a heading for a row's first place in its
    // group. Only the very top has nothing before it.
    const listBox = list.getBoundingClientRect()
    const y = spot.stop > 0 ? stops[spot.stop - 1]!.getBoundingClientRect().bottom : stops[0]!.getBoundingClientRect().top
    list.dataset.drop = ''
    list.style.setProperty('--drop-y', `${y}px`)
    list.style.setProperty('--drop-x', `${listBox.left}px`)
    list.style.setProperty('--drop-w', `${listBox.width}px`)
  }

  /** Scrolls while the pointer is near the top or bottom, faster the closer it gets. */
  function scrollStep(time: number) {
    if (dragging.value === null) return
    const elapsed = lastFrame ? Math.min(time - lastFrame, 50) : 16
    lastFrame = time
    // The sticky header covers the top of the screen; the zone starts under it.
    const header = Math.max(0, document.querySelector('art-header, body > #__nuxt > header')?.getBoundingClientRect().bottom ?? 0)
    const zone = 64
    const top = header + zone
    const bottom = window.innerHeight - zone
    let speed = 0
    if (lastY < top) speed = -Math.min(1, (top - lastY) / zone)
    else if (lastY > bottom) speed = Math.min(1, (lastY - bottom) / zone)
    if (speed) {
      window.scrollBy({ top: speed * elapsed * 0.8, behavior: 'instant' })
      update()
    }
    frame = requestAnimationFrame(scrollStep)
  }

  function start(wishId: number, event: PointerEvent, options_: { tap?: boolean } = {}) {
    if (dragging.value !== null || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    item = options.list.value?.querySelector<HTMLElement>(`[data-order-key="wish-${wishId}"]`) ?? null
    if (!item) return
    pointerId = event.pointerId
    touched = event.pointerType === 'touch' ? event.target : null
    startY = lastY = event.clientY
    tappable = options_.tap === true
    travelled = false
    startScroll = window.scrollY
    dragging.value = wishId
    to = here()
    item.classList.add('dragging')
    document.documentElement.classList.add('dragging-row')
    if (touched) {
      touched.addEventListener('touchmove', followTouch as EventListener, { passive: false })
      touched.addEventListener('touchend', drop)
      touched.addEventListener('touchcancel', finish)
    }
    else {
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onCancel)
    }
    // Before anything else hears it: Escape ends the drag, not edit mode.
    window.addEventListener('keydown', onKey, true)
    lastFrame = 0
    frame = requestAnimationFrame(scrollStep)
  }

  function onMove(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    lastY = event.clientY
    if (Math.abs(lastY - startY) > 6) travelled = true
    update()
  }

  function onUp(event: PointerEvent) {
    if (event.pointerId === pointerId) drop()
  }

  function drop() {
    if (dragging.value === null) return
    const id = dragging.value
    const moved = to !== -1 && to !== here()
    const before = item?.getBoundingClientRect()
    const tapped = tappable && !travelled
    finish()
    if (!moved) {
      if (tapped) options.onTap?.(id)
      return
    }
    options.move(id, to)
    options.onDrop()
    // Glide from where it was let go to its new place. A row that changed groups is a new
    // element in another list by then, so it is looked up again.
    nextTick(() => {
      const dropped = options.list.value?.querySelector<HTMLElement>(`[data-order-key="wish-${id}"]`)
      if (!dropped || !before || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const after = dropped.getBoundingClientRect()
      dropped.animate([{ translate: `0 ${before.top - after.top}px` }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' })
    })
  }

  function onCancel(event: PointerEvent) {
    if (event.pointerId === pointerId) finish()
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    finish()
  }

  function finish() {
    cancelAnimationFrame(frame)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
    touched?.removeEventListener('touchmove', followTouch as EventListener)
    touched?.removeEventListener('touchend', drop)
    touched?.removeEventListener('touchcancel', finish)
    touched = null
    window.removeEventListener('keydown', onKey, true)
    document.documentElement.classList.remove('dragging-row')
    const list = options.list.value
    if (list) {
      delete list.dataset.drop
      for (const name of ['--drop-y', '--drop-x', '--drop-w']) list.style.removeProperty(name)
    }
    if (item) {
      item.classList.remove('dragging')
      item.style.translate = ''
    }
    item = null
    pointerId = -1
    dragging.value = null
  }

  function followTouch(event: TouchEvent) {
    if (event.cancelable) event.preventDefault()
    const touch = event.touches[0]
    if (!touch || dragging.value === null) return
    lastY = touch.clientY
    if (Math.abs(lastY - startY) > 6) travelled = true
    update()
  }

  // A finger dragging a row must not scroll the page under it. The listener has to be there before
  // the touch moves and must not be passive; it only acts while a drag is on.
  function holdTouch(event: TouchEvent) {
    if (dragging.value !== null && event.cancelable) event.preventDefault()
  }
  onMounted(() => document.addEventListener('touchmove', holdTouch, { passive: false }))
  onBeforeUnmount(() => {
    document.removeEventListener('touchmove', holdTouch)
    if (dragging.value !== null) finish()
  })

  return { start, dragging }
}
