// Node runs TypeScript by itself, but looks for `./lists` as written: this adds the `.ts`.

import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    }
    catch (error) {
      if (!specifier.startsWith('.') || error.code !== 'ERR_MODULE_NOT_FOUND') throw error
      return next(`${specifier}.ts`, context)
    }
  },
})
