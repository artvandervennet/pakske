import { toast } from '~/components/ui/toast-element'
import type { ToastHandle } from '~/components/ui/toast-element'

export default defineNuxtPlugin((nuxtApp) => {
  const { message, inPanel, commit, undo } = useUndo()

  let shown: ToastHandle | null = null
  let focusInToast = false

  // The toast keeps the time: it stands still under the pointer and the focus, and when it goes,
  // for whatever reason, the removal is final.
  function show(title: string) {
    const mine = shown = toast.show({ title, duration: UNDO_MS, action: { label: nuxtApp.$i18n.t('undo.action'), onAction: undo } })
    void mine.done.then(() => {
      if (shown === mine) void commit()
      takeFocusBack()
    })
  }

  function hide() {
    const was = shown
    shown = null
    was?.dismiss()
  }

  // Synchronous, because the next removal replaces the message in one go, maybe with the same words.
  watch(message, (title) => {
    hide()
    if (title !== null) show(title)
  }, { flush: 'sync' })

  // The notices are a dialog, which shuts off what is outside it, so the toaster moves in and out
  // with them. A toast can't move along: the new toaster shows it again, with its full time.
  watch(inPanel, async () => {
    if (message.value === null) return
    hide()
    await nextTick()
    if (message.value !== null && !shown) show(message.value)
  }, { flush: 'sync' })

  // artui gives the focus back to what had it, but the button that removed something is often gone
  // with it. Then it goes to the heading of the open panel, or to the page.
  document.addEventListener('focusin', event => (focusInToast = event.target instanceof Element && event.target.matches('artui-toaster')))
  function takeFocusBack() {
    if (!focusInToast || (document.activeElement && document.activeElement !== document.body)) return
    focusInToast = false
    const panel = document.querySelector('artui-toaster')?.closest('dialog, [popover]')
    const target = panel?.querySelector<HTMLElement>('[tabindex="-1"]') ?? document.getElementById('main')
    target?.focus({ preventScroll: true })
  }

  // The next page is read from the server, so what was removed here has to go there first.
  useRouter().beforeEach((to, from) => {
    if (to.path !== from.path) void commit()
  })

  // A phone can end a page in the background without a word, so being hidden counts as leaving.
  window.addEventListener('pagehide', () => void commit())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void commit()
  })

  document.addEventListener('keydown', (event) => {
    if (message.value === null || event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    // In a field these keys take back typing.
    const at = event.target
    if (at instanceof HTMLElement && (at.isContentEditable || at.matches('textarea, select, input:not([type="checkbox"], [type="radio"])'))) return
    event.preventDefault()
    undo()
  })
})
