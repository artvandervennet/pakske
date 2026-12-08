export function useNames() {
  const { locale } = useI18n()
  return (names: string[]): string =>
    new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(names)
}
