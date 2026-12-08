import type { ShallowRef } from 'vue'

export function useEditBarHeight(bar: Readonly<ShallowRef<HTMLElement | null>>) {
  let observer: ResizeObserver | undefined
  watch(bar, (element) => {
    observer?.disconnect()
    const root = document.documentElement
    if (!element) return root.style.removeProperty('--edit-bar-height')
    observer = new ResizeObserver(() => root.style.setProperty('--edit-bar-height', `${element.offsetHeight}px`))
    observer.observe(element)
  }, { flush: 'post' })
  onBeforeUnmount(() => {
    observer?.disconnect()
    document.documentElement.style.removeProperty('--edit-bar-height')
  })
}
