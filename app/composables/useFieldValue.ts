/**
 * The browser (or a password manager, or a fast typist) may fill a field before Vue takes over,
 * and Vue would then put its own empty value back.
 */
export function useFieldValue(id: string, initial = '') {
  const filled = import.meta.client && useNuxtApp().isHydrating
    ? (document.getElementById(id) as HTMLInputElement | null)?.value
    : undefined
  return ref(filled || initial)
}
