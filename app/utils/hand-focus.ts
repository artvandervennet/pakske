// Safari shows the keyboard's outline on every focus given by script, and doesn't give a
// button the focus on a tap or a click, so a button that was only tapped got the outline
// once its sheet closed.
// Ask whether the focus shows it before a sheet opens, not when it closes: a phone gives a tap's focus to
// the nearest thing that can hold it, and the browser hands that back with the outline on.

export function keyboardFocus(): boolean {
  return !!document.activeElement?.matches(':focus-visible')
}

/** An element that has the focus already keeps the outline it has, so it lets go first. */
export function handFocus(element: HTMLElement | null | undefined, visible = keyboardFocus()): void {
  if (!element) return
  if (document.activeElement === element && element.matches(':focus-visible') !== visible) element.blur()
  element.focus({ focusVisible: visible } as FocusOptions)
}
