// The focus ring shows where the keyboard is. A browser also draws it on every text field that
// is pressed, and artui on a radio. So a press takes it off those (`[data-pressed]` in app.css),
// and the keys that move the focus bring it back.
const MOVES = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])

export default defineNuxtPlugin(() => {
  const root = document.documentElement
  const typing = (target: EventTarget | null) => target instanceof HTMLElement
    && (target.isContentEditable || target.matches('textarea, select, input:not([type="radio"], [type="checkbox"], [type="range"])'))
  document.addEventListener('pointerdown', () => root.setAttribute('data-pressed', ''), true)
  document.addEventListener('keydown', (event) => {
    // In a field the arrows move the caret, not the focus.
    if (event.key === 'Tab' || (MOVES.has(event.key) && !typing(event.target))) root.removeAttribute('data-pressed')
  }, true)
})
