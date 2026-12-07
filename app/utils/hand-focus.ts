// Giving the focus to something by script: back to the button that opened a sheet, or on to
// what took a control's place. Safari shows the keyboard's outline on every such focus, and
// doesn't give a button the focus on a tap or a click, so a button that was only tapped got the
// outline, and Gesso's fill with it, once its sheet closed. The outline is for someone who finds
// their way with the keyboard: only then does a focus handed on by script show it.
// Ask whether they are before a sheet opens, not when it closes: a phone gives a tap's focus to
// the nearest thing that can hold it, and the browser hands that back with the outline on.

/** Whether what has the focus now shows the keyboard's outline. */
export function keyboardFocus(): boolean {
  return !!document.activeElement?.matches(':focus-visible')
}

/**
 * Gives `element` the focus, with the outline only when `visible`: by default, when what had the
 * focus until now showed it. A browser that doesn't know the option decides for itself, as before.
 * An element that has the focus already keeps the outline it has, so it lets go first: a dialog
 * that opens gives its first control the focus itself, with the outline in Safari.
 */
export function handFocus(element: HTMLElement | null | undefined, visible = keyboardFocus()): void {
  if (!element) return
  if (document.activeElement === element && element.matches(':focus-visible') !== visible) element.blur()
  element.focus({ focusVisible: visible } as FocusOptions)
}
