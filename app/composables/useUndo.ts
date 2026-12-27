// Outside any page: leaving a list goes to another page, and can be undone there. Only presses
// in the browser hold anything, so on the server this stays empty and nobody shares it.
const message = shallowRef<string | null>(null)
const inPanel = ref(false)
const undone = ref(false)
const held = createHeldRemovals((next) => {
  message.value = next
  if (next !== null) undone.value = false
})

function undo() {
  held.undo()
  undone.value = true
}

export function useUndo() {
  return { message: readonly(message), undone, inPanel, hold: held.hold, commit: held.commit, undo }
}
