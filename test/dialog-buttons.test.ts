import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// artui-button gives a button without a type `type="button"`, and then a dialog's form never closes it.
describe('the buttons in the pages and components', () => {
  const files = globSync('app/**/*.vue').filter(file => !file.replaceAll('\\', '/').startsWith('app/components/ui/'))

  it.each(files)('%s gives each button a type', (file) => {
    const buttons = readFileSync(file, 'utf8').match(/<button\b(?:[^>"]|"[^"]*")*>/g) ?? []
    expect(buttons.filter(button => !/\s(?::?type|v-bind)=/.test(button))).toEqual([])
  })
})
