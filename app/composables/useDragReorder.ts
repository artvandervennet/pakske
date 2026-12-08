import type { Span } from '#shared/utils/drag-gap'

export function useDragReorder(options: {
  list: Ref<HTMLElement | null>
  order: Ref<string[]>
  move: (id: number, to: number) => void
  onDrop: () => void
  onTap?: (id: number) => void
  liftSection?: (id: number) => void
  dropSection?: (id: number, to: number | null) => boolean
}) {
  const dragging = ref<number | null>(null)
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
  let tappable = false
  let travelled = false
  let frame = 0
  let lastFrame = 0
  let dirty = false

  interface Movable extends Span { box: HTMLElement, key: string | null }
  let movables: Movable[] = []
  let stopsAt: number[] = []
  let from = 0
  let slot = 0
  let shifts: number[] = []
  let offset = 0
  let header = 0

  const moving = () => dragging.value !== null || carrying.value
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  function groupId(): number | null {
    const key = item?.querySelector<HTMLElement>(':scope > [data-order-key]')?.dataset.orderKey
    return key ? Number(key.slice('section-'.length)) : null
  }

  const here = () => options.order.value.indexOf(`wish-${dragging.value}`)

  function measure() {
    const list = options.list.value
    if (!list || !item) return
    list.dataset.measuring = ''
    list.dataset.still = ''
    const scroll = window.scrollY
    const span = (box: HTMLElement): Span => {
      const { top, bottom } = box.getBoundingClientRect()
      return { top: top + scroll, bottom: bottom + scroll }
    }
    const boxes = pressed !== null
      ? [...list.querySelectorAll<HTMLElement>('[data-order-key^="section-"]')].flatMap(head => head.parentElement ?? [])
      : [...list.querySelectorAll<HTMLElement>('[data-order-key], .wish-group-empty')]
    const own = span(item)
    movables = boxes.filter(box => box !== item && !item!.contains(box)).map(box => ({
      box,
      key: pressed !== null ? box.querySelector<HTMLElement>(':scope > [data-order-key]')?.dataset.orderKey ?? null : box.dataset.orderKey ?? null,
      ...span(box),
    }))
    stopsAt = movables.flatMap((movable, index) => (movable.key ? [index] : []))
    from = movables.filter(movable => movable.box.compareDocumentPosition(item!) & Node.DOCUMENT_POSITION_FOLLOWING).length
    const beside = (movable: Movable | undefined) => (movable && movable.box.parentElement === item!.parentElement ? movable : null)
    slot = slotOf(own, beside(movables[from]), beside(movables[from - 1]))
    shifts = shifts.length === movables.length ? shifts : movables.map(() => 0)
    header = Math.max(0, document.querySelector('art-header, body > #__nuxt > header')?.getBoundingClientRect().bottom ?? 0)
    delete list.dataset.measuring
    void list.offsetHeight
    delete list.dataset.still
  }

  function update() {
    dirty = false
    if (!item || !moving()) return
    const y = lastY + window.scrollY
    offset = y - (startY + startScroll)
    item.style.setProperty('--drag-y', `${offset}px`)
    let gap = from
    if (carrying.value) {
      const id = groupId()
      const stops = movables.map(({ key, top, bottom }) => ({ key: key ?? '', top, bottom }))
      const spot = id === null ? null : sectionDrop(options.order.value, id, stops, y)
      to = spot?.to ?? -1
      if (spot && to !== -1) gap = spot.stop
    }
    else {
      const stops = stopsAt.map(index => movables[index]!)
      const stop = gapBefore(stops, y)
      const rest = options.order.value.filter(key => key !== `wish-${dragging.value}`)
      to = stop === stops.length ? rest.length : rest.indexOf(stops[stop]!.key!)
      if (to !== -1) gap = stop > 0 ? stopsAt[stop - 1]! + 1 : (stopsAt[0] ?? 0)
    }
    const next = shiftsFor(movables.length, from, gap, slot)
    next.forEach((shift, index) => {
      if (shift === shifts[index]) return
      const box = movables[index]!.box
      if (shift) box.style.setProperty('--shift', `${shift}px`)
      else box.style.removeProperty('--shift')
    })
    shifts = next
  }

  function step(time: number) {
    if (!moving()) return
    const elapsed = lastFrame ? Math.min(time - lastFrame, 50) : 16
    lastFrame = time
    const zone = 64
    const top = header + zone
    const bottom = window.innerHeight - zone
    let speed = 0
    if (lastY < top) speed = -Math.min(1, (top - lastY) / zone)
    else if (lastY > bottom) speed = Math.min(1, (lastY - bottom) / zone)
    if (speed) {
      window.scrollBy({ top: speed * elapsed * 0.8, behavior: 'instant' })
      dirty = true
    }
    if (dirty) update()
    frame = requestAnimationFrame(step)
  }

  function onResize() {
    measure()
    dirty = true
  }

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

  function lift() {
    const list = options.list.value
    if (!list || !item) return
    settleNow()
    measure()
    list.dataset.sorting = ''
    item.dataset.dragging = ''
    document.documentElement.classList.add('dragging-row')
    // Before anything else hears it: Escape ends the drag, not edit mode.
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    lastFrame = 0
    dirty = true
    frame = requestAnimationFrame(step)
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
    lift()
  }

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

  function pointAt(y: number) {
    lastY = y
    dirty = true
    if (Math.abs(lastY - startY) > 6) travelled = true
    if (pressed !== null && !carrying.value && travelled && item) {
      carrying.value = true
      // Folded to its heading first, so the others are measured as they stand around it.
      item.dataset.dragging = ''
      lift()
      const id = groupId()
      if (id !== null) options.liftSection?.(id)
    }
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
    update()
    const moved = to !== -1 && to !== here()
    if (!moved) {
      if (tappable && !travelled) {
        finish()
        options.onTap?.(id)
      }
      else {
        putBack()
      }
      return
    }
    const before = snapshot()
    options.move(id, to)
    options.onDrop()
    finish()
    settleAfter(before)
  }

  function dropGroup() {
    if (!carrying.value) return finish()
    update()
    const id = groupId()
    if (id === null) return finish()
    swallowClick()
    const before = snapshot()
    const moved = options.dropSection?.(id, to === -1 ? null : to) ?? false
    if (!moved) return putBack()
    finish()
    settleAfter(before)
  }

  function snapshot(): { key: string, group: boolean, top: number }[] {
    const group = pressed !== null
    const all = [...movables.map(movable => ({ key: movable.key, box: movable.box })), { key: group ? `section-${groupId()}` : `wish-${dragging.value}`, box: item! }]
    return all.flatMap(({ key, box }) => (key ? [{ key, group, top: box.getBoundingClientRect().top }] : []))
  }

  function settleAfter(before: ReturnType<typeof snapshot>) {
    if (reduced()) return
    nextTick(() => {
      // Every box is read first and then written to, so the page is laid out once.
      const moves = before.flatMap(({ key, group, top }) => {
        const found = options.list.value?.querySelector<HTMLElement>(`[data-order-key="${key}"]`)
        const box = group ? found?.parentElement : found
        const by = box ? top - box.getBoundingClientRect().top : 0
        return box && Math.abs(by) > 0.5 ? [{ box, by }] : []
      })
      for (const { box, by } of moves) settle(box, by)
    })
  }

  const settling = new Set<HTMLElement>()

  function settle(box: HTMLElement, by: number, then?: () => void) {
    const done = (event?: Event) => {
      if (event && event.target !== box) return
      box.removeEventListener('animationend', done)
      box.removeEventListener('animationcancel', done)
      delete box.dataset.settling
      box.style.removeProperty('--settle-y')
      settling.delete(box)
      then?.()
    }
    box.style.setProperty('--settle-y', `${by}px`)
    box.dataset.settling = ''
    settling.add(box)
    box.addEventListener('animationend', done)
    box.addEventListener('animationcancel', done)
  }

  function settleNow() {
    for (const box of settling) box.dispatchEvent(new AnimationEvent('animationend'))
    const list = options.list.value
    if (list && !moving()) delete list.dataset.sorting
  }

  function putBack() {
    const box = item
    const list = options.list.value
    const by = offset
    if (!box || !list || reduced() || !by) return finish()
    stopFollowing()
    for (const movable of movables) movable.box.style.removeProperty('--shift')
    delete box.dataset.dragging
    box.style.removeProperty('--drag-y')
    forget()
    settle(box, by, () => {
      if (!moving()) delete list.dataset.sorting
    })
  }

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

  function abandon() {
    if (dragging.value !== null) return putBack()
    if (!carrying.value) return finish()
    const id = groupId()
    swallowClick()
    putBack()
    if (id !== null) options.dropSection?.(id, null)
  }

  function onCancel(event: PointerEvent) {
    if (event.pointerId === pointerId) abandon()
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    abandon()
  }

  function stopFollowing() {
    cancelAnimationFrame(frame)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
    touched?.removeEventListener('touchmove', followTouch as EventListener)
    touched?.removeEventListener('touchend', drop)
    touched?.removeEventListener('touchcancel', abandon)
    touched = null
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('resize', onResize)
    document.documentElement.classList.remove('dragging-row')
  }

  function forget() {
    movables = []
    stopsAt = []
    shifts = []
    offset = 0
    item = null
    pointerId = -1
    dragging.value = null
    pressed = null
    carrying.value = false
  }

  function finish() {
    stopFollowing()
    const list = options.list.value
    if (list) {
      for (const name of ['sorting', 'measuring', 'still'] as const) delete list.dataset[name]
    }
    for (const movable of movables) movable.box.style.removeProperty('--shift')
    if (item) {
      delete item.dataset.dragging
      item.style.removeProperty('--drag-y')
    }
    forget()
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
