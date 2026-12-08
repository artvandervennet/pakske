import { UPLOAD_MAX_BYTES } from './uploads'

const SMALL_BODY = 16 * 1024
const IMPORT_BODY = 256 * 1024

/** 411 for a body that doesn't say how large it is: it could be any size. */
export function bodyRefusal(method: string, path: string, contentLength: string | undefined, transferEncoding: string | undefined): 411 | 413 | null {
  if (contentLength === undefined) {
    return ['POST', 'PUT', 'PATCH'].includes(method) || transferEncoding !== undefined ? 411 : null
  }
  const limit = path.endsWith('/image') ? UPLOAD_MAX_BYTES + 64 * 1024 : path.endsWith('/wishes/import') ? IMPORT_BODY : SMALL_BODY
  const length = Number(contentLength)
  return !Number.isFinite(length) || length > limit ? 413 : null
}
