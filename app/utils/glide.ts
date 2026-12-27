const GLIDE = 'glide'

/**
 * Moves the elements from where they stood to where `change` puts them, all in one motion. Only
 * `translate` is animated, so nothing is laid out again on the way. An element made anew by the
 * change counts as the same one when `keyOf` gives it the same key. Pressed again halfway, each
 * goes on from where it is on the screen.
 */
export async function glide(options: {
  elements: () => HTMLElement[]
  keyOf: (element: HTMLElement) => string
  change: () => Promise<void>
  /** The ones that travel over the others. */
  lifted: (key: string) => boolean
  /** For one that wasn't there: the key of what it comes out of. */
  cameFrom?: (key: string) => string | undefined
}) {
  const before = new Map(options.elements().map(element => [options.keyOf(element), element.getBoundingClientRect()]))
  // The browser would scroll to make up for a row that comes in above, against the motion.
  const root = document.documentElement
  root.style.overflowAnchor = 'none'
  await options.change()
  const elements = options.elements()
  for (const element of elements) {
    for (const animation of element.getAnimations()) if (animation.id === GLIDE) animation.cancel()
  }
  const moves = elements.flatMap((element) => {
    const key = options.keyOf(element)
    const from = before.get(key) ?? before.get(options.cameFrom?.(key) ?? '')
    const to = element.getBoundingClientRect()
    // Without a height it stands in a folded group, where there is nothing to see.
    if (!from?.height || !to.height) return []
    const y = from.top - to.top
    return Math.abs(y) < 1 ? [] : [{ element, y, lifted: options.lifted(key) }]
  })
  await Promise.all(moves.map(({ element, y, lifted }) => {
    if (lifted) element.dataset.gliding = ''
    return element.animate(
      [{ translate: `0 ${y}px` }, { translate: '0 0' }],
      { id: GLIDE, duration: 280, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    ).finished.catch(() => {}).then(() => {
      if (!element.getAnimations().some(animation => animation.id === GLIDE)) delete element.dataset.gliding
    })
  }))
  root.style.overflowAnchor = ''
}
