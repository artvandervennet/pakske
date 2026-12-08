import type { ListSection } from '#shared/schemas/list'
import type { ListBlock } from '#shared/utils/list-layout'
import type { RowId } from '#shared/utils/temp-ids'

export function useSectionFolds(options: { blocks: () => ListBlock[], editing: () => boolean, keyOf: (id: number) => RowId }) {
  const chosen = reactive(new Map<RowId, boolean>())
  const keyOf = (section: ListSection) => options.keyOf(section.id)

  const isFolded = (section: ListSection) => !options.editing() && (chosen.get(keyOf(section)) ?? section.folded)

  function toggle(section: ListSection) {
    chosen.set(keyOf(section), !isFolded(section))
  }

  function unfold(section: ListSection) {
    chosen.set(keyOf(section), false)
  }

  async function reveal(wishId: number) {
    const section = options.blocks().find(block => block.wishes.some(wish => wish.id === wishId))?.section
    if (!section || !isFolded(section)) return
    unfold(section)
    await nextTick()
  }

  return { isFolded, toggle, unfold, reveal }
}
