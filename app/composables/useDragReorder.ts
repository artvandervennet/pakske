/**
 * Dragging a row of a list, or a group with its rows, to another place, with a mouse or a finger.
 * What is dragged lifts and follows the pointer while the rest stays put; a line shows where it
 * will land, and it moves there once, on release. Near the top or bottom of the screen the page
 * scrolls. Escape, or the browser taking the touch over, puts it back. One thing is dragged at a
 * time: while a row or a group is held, nothing else can be picked up.
 * A row can land between the stops in `list`: every wish row and every group's heading, in the
 * order on screen, each marked with its key in `order` (`data-order-key`). Dropped just under a
 * heading it joins that group, an empty one too; dropped above the first heading it has none.
 * A group can land only before the first group, between two groups or after the last
 * (`sectionDrop`): the wishes without a group stay above every group, and a group never goes
 * inside another. While it is carried it is folded to its heading (`data-dragging`, the
 * stylesheet does that and the lift), so the places it can go are close together.
 * The listeners are on the document, so the drag goes on when the pointer leaves the row, and it
 * follows only the pointer that started it. `start` can take over a pointer that is already down,
 * such as the one that just held a row (useLongPress).
 * A pointer that goes down on a row's handle and up again without having moved was a press of the
 * handle, not a drag: `onTap` hears of it (the page then offers to move the row without dragging).
 * A group's handle keeps its own click for that: its group is only lifted once the pointer has
 * moved, and the click after a lifted group is let go is swallowed.
 */
export function useDragReorder(options: {
  list: Ref<HTMLElement | null>
  order: Ref<string[]>
  move: (id: number, to: number) => void
  onDrop: () => void
  onTap?: (id: number) => void
  /** A group was lifted: it is being dragged now. */
  liftSection?: (id: number) => void
  /**
   * A lifted group was let go, at place `to` among the other groups (`moveSection`), or put back
   * (null). True when it moved: it then glides from where it was let go.
   */
  dropSection?: (id: number, to: number | null) => boolean
}) {
  const dragging = ref<number | null>(null)
  // The group whose handle is held, and whether it is lifted yet, which it is once it has moved.
  let pressed: number | null = null
  const carrying = ref(false)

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

  /** Whether something follows the pointer now: a row, or a group that is lifted. */
  const moving = () => dragging.value !== null || carrying.value

  /** The stops other than the dragged row, in order on screen. */
  function others(): HTMLElement[] {
    return [...(options.list.value?.querySelectorAll<HTMLElement>('[data-order-key]') ?? [])].filter(stop => stop !== item)
  }

  /** The groups other than the dragged one, each by its heading's key, in order on screen. */
  function otherGroups(): { key: string, box: HTMLElement }[] {
    const heads = options.list.value?.querySelectorAll<HTMLElement>('[data-order-key^="section-"]') ?? []
    return [...heads].flatMap(head => (head.parentElement && head.parentElement !== item ? [{ key: head.dataset.orderKey!, box: head.parentElement }] : []))
  }

  /**
   * The dragged group's id, read from its heading: a group added at the press gets its real id
   * while it may be held, and its key changes with it.
   */
  function groupId(): number | null {
    const key = item?.querySelector<HTMLElement>(':scope > [data-order-key]')?.dataset.orderKey
    return key ? Number(key.slice('section-'.length)) : null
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

  /** Draws the drop line at `y` across the list, or takes it away (null). */
  function showLine(y: number | null) {
    const list = options.list.value
    if (!list) return
    if (y === null) {
      delete list.dataset.drop
      return
    }
    const listBox = list.getBoundingClientRect()
    list.dataset.drop = ''
    list.style.setProperty('--drop-y', `${y}px`)
    list.style.setProperty('--drop-x', `${listBox.left}px`)
    list.style.setProperty('--drop-w', `${listBox.width}px`)
  }

  function update() {
    if (carrying.value) return updateGroup()
    const list = options.list.value
    if (!item || !list || dragging.value === null) return
    item.style.translate = `0 ${lastY - startY + (window.scrollY - startScroll)}px`
    const stops = others()
    const spot = dropSpot(stops)
    to = spot.to
    // No line where the row already is: dropping there changes nothing.
    if (to === -1 || to === here() || !stops.length) return showLine(null)
    // The line goes under the stop before the spot: at the end of the block above a heading,
    // rather than in the space over it, and right under a heading for a row's first place in its
    // group. Only the very top has nothing before it.
    showLine(spot.stop > 0 ? stops[spot.stop - 1]!.getBoundingClientRect().bottom : stops[0]!.getBoundingClientRect().top)
  }

  function updateGroup() {
    const id = groupId()
    if (!item || id === null) return
    item.style.setProperty('--drag-y', `${lastY - startY + (window.scrollY - startScroll)}px`)
    const stops = otherGroups().map(({ key, box }) => {
      const { top, bottom } = box.getBoundingClientRect()
      return { key, top, bottom }
    })
    const spot = sectionDrop(options.order.value, id, stops, lastY)
    to = spot.to
    showLine(spot.line)
  }

  /** Scrolls while the pointer is near the top or bottom, faster the closer it gets. */
  function scrollStep(time: number) {
    if (!moving()) return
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

  /** Follows the pointer that went down, through its pointer events or, for a finger, its touch events. */
  function follow(event: PointerEvent) {
    pointerId = event.pointerId
    touched = event.pointerType === 'touch' ? event.target : null
    startY = lastY = event.clientY
    travelled = false
    startScroll = window.scrollY
    if (touched) {
      touched.addEventListener('touchmove', followTouch as EventListener, { passive: false })
      touched.addEventListener('touchend', drop)
      touched.addEventListener('touchcancel', abandon)
    }
    else {
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onCancel)
    }
  }

  /** Lifts what is held: it follows the pointer from now on, and Escape puts it back. */
  function lift() {
    document.documentElement.classList.add('dragging-row')
    // Before anything else hears it: Escape ends the drag, not edit mode.
    window.addEventListener('keydown', onKey, true)
    lastFrame = 0
    frame = requestAnimationFrame(scrollStep)
  }

  function start(wishId: number, event: PointerEvent, options_: { tap?: boolean } = {}) {
    if (dragging.value !== null || pressed !== null || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    item = options.list.value?.querySelector<HTMLElement>(`[data-order-key="wish-${wishId}"]`) ?? null
    if (!item) return
    tappable = options_.tap === true
    follow(event)
    dragging.value = wishId
    to = here()
    item.classList.add('dragging')
    lift()
  }

  /**
   * Holds a group by its handle. Nothing shows until the pointer moves: a press that doesn't is
   * the handle's click, which opens the group's menu.
   */
  function startSection(sectionId: number, event: PointerEvent) {
    if (dragging.value !== null || pressed !== null || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    item = options.list.value?.querySelector<HTMLElement>(`[data-order-key="section-${sectionId}"]`)?.parentElement ?? null
    if (!item) return
    tappable = false
    follow(event)
    pressed = sectionId
    to = -1
  }

  /** Where the pointer is now: a held group is lifted once it has moved as far as a row's tap allows. */
  function pointAt(y: number) {
    lastY = y
    if (Math.abs(lastY - startY) > 6) travelled = true
    if (pressed !== null && !carrying.value && travelled && item) {
      carrying.value = true
      item.dataset.dragging = ''
      lift()
      const id = groupId()
      if (id !== null) options.liftSection?.(id)
    }
    update()
  }

  function onMove(event: PointerEvent) {
    if (event.pointerId === pointerId) pointAt(event.clientY)
  }

  function onUp(event: PointerEvent) {
    if (event.pointerId === pointerId) drop()
  }

  function drop() {
    if (pressed !== null) return dropGroup()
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
    glide(`[data-order-key="wish-${id}"]`, before)
  }

  /** Lets a held group go: where the line is, or back where it was when there is none. */
  function dropGroup() {
    const lifted = carrying.value
    const id = groupId()
    const place = to
    const before = item?.getBoundingClientRect()
    finish()
    // Not lifted, it was a press: the click that follows opens the menu.
    if (!lifted || id === null) return
    swallowClick()
    const moved = options.dropSection?.(id, place === -1 ? null : place) ?? false
    if (moved) glide(`[data-order-key="section-${id}"]`, before, true)
  }

  /** Glides what was dropped from where it was let go (`before`) to where it is now. */
  function glide(selector: string, before: DOMRect | undefined, group = false) {
    nextTick(() => {
      const found = options.list.value?.querySelector<HTMLElement>(selector)
      const dropped = group ? found?.parentElement : found
      if (!dropped || !before || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const after = dropped.getBoundingClientRect()
      dropped.animate([{ translate: `0 ${before.top - after.top}px` }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' })
    })
  }

  /**
   * The click that comes after a lifted group is let go, on its handle when it ends where it
   * started, must not open the group's menu. Swallowed up to the next press; a click from the
   * keyboard (no pointer, `detail` 0) always goes through.
   */
  function swallowClick() {
    const swallow = (event: MouseEvent) => {
      if (event.detail === 0) return
      event.preventDefault()
      event.stopPropagation()
      stop()
    }
    const stop = () => {
      window.removeEventListener('click', swallow, true)
      window.removeEventListener('pointerdown', stop, true)
    }
    window.addEventListener('click', swallow, true)
    window.addEventListener('pointerdown', stop, true)
  }

  /** Ends the drag without a move: a lifted group is back where it was. */
  function abandon() {
    const id = carrying.value ? groupId() : null
    finish()
    if (id === null) return
    swallowClick()
    options.dropSection?.(id, null)
  }

  function onCancel(event: PointerEvent) {
    if (event.pointerId === pointerId) abandon()
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    abandon()
  }

  function finish() {
    cancelAnimationFrame(frame)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
    touched?.removeEventListener('touchmove', followTouch as EventListener)
    touched?.removeEventListener('touchend', drop)
    touched?.removeEventListener('touchcancel', abandon)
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
      delete item.dataset.dragging
      item.style.removeProperty('--drag-y')
    }
    item = null
    pointerId = -1
    dragging.value = null
    pressed = null
    carrying.value = false
  }

  function followTouch(event: TouchEvent) {
    if (event.cancelable && moving()) event.preventDefault()
    const touch = event.touches[0]
    if (!touch || (dragging.value === null && pressed === null)) return
    pointAt(touch.clientY)
  }

  // A finger dragging a row or a group must not scroll the page under it. The listener has to be
  // there before the touch moves and must not be passive; it only acts while a drag is on.
  function holdTouch(event: TouchEvent) {
    if (moving() && event.cancelable) event.preventDefault()
  }
  onMounted(() => document.addEventListener('touchmove', holdTouch, { passive: false }))
  onBeforeUnmount(() => {
    document.removeEventListener('touchmove', holdTouch)
    if (dragging.value !== null || pressed !== null) finish()
  })

  return { start, startSection, dragging, carrying }
}
