// A press outside a question answers it with "no", as Escape does. The sheets and the picture
// viewer close themselves: some of them wait for a request first.
export default defineNuxtPlugin(() => {
  // The dialog is also what a press on its own padding lands on, so the place decides.
  function outside(event: PointerEvent): HTMLDialogElement | null {
    const dialog = event.target
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open || !dialog.matches('.dialog:not(.sheet)')) return null
    const box = dialog.getBoundingClientRect()
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
    return inside ? null : dialog
  }

  // Both ends of the press are outside, so selecting text and letting go there closes nothing.
  let pressed: HTMLDialogElement | null = null
  document.addEventListener('pointerdown', event => (pressed = outside(event)))
  document.addEventListener('pointercancel', () => (pressed = null))
  // At the click, not when the finger lifts: the click would land on the page behind it.
  document.addEventListener('click', (event) => {
    const dialog = event instanceof PointerEvent ? outside(event) : null
    if (dialog && dialog === pressed) dialog.close('')
    pressed = null
  })
})
