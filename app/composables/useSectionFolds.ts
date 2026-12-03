import type { ListSection } from '#shared/schemas/list'
import type { ListBlock } from '#shared/utils/list-layout'

/**
 * Which groups of a list are folded on this screen. A group starts the way its owners chose
 * (`folded`), on the server too; anyone can open or close it here, and that is not saved. In
 * edit mode every group is open, and afterwards each is as it was. `reveal` opens the group a
 * wish is in before something scrolls to that wish or puts the focus in it: neither reaches a
 * row in a folded group.
 */
export function useSectionFolds(options: { blocks: () => ListBlock[], editing: () => boolean }) {
  const chosen = reactive(new Map<number, boolean>())

  const isFolded = (section: ListSection) => !options.editing() && (chosen.get(section.id) ?? section.folded)

  function toggle(section: ListSection) {
    chosen.set(section.id, !isFolded(section))
  }

  function unfold(section: ListSection) {
    chosen.set(section.id, false)
  }

  /** Opens the group the wish is in when it is folded, and resolves once the page shows it. */
  async function reveal(wishId: number) {
    const section = options.blocks().find(block => block.wishes.some(wish => wish.id === wishId))?.section
    if (!section || !isFolded(section)) return
    unfold(section)
    await nextTick()
  }

  return { isFolded, toggle, unfold, reveal }
}
