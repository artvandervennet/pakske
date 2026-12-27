import { randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { H3Event } from 'h3'

export const UPLOAD_MAX_BYTES = 3 * 1024 * 1024
export const UPLOAD_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/

export const UPLOAD_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const
export type UploadExt = keyof typeof UPLOAD_TYPES

export function uploadsDir(): string {
  return join(useRuntimeConfig().dataDir, 'uploads')
}

/** The name and the browser's claim are ignored. */
export function sniffImage(data: Buffer): UploadExt | null {
  if (data.length >= 3 && data[0] === 0xFF && data[1] === 0xD8 && data[2] === 0xFF) return 'jpg'
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png'
  if (data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

export async function saveUpload(data: Buffer, ext: UploadExt): Promise<string> {
  const name = `${randomBytes(16).toString('hex')}.${ext}`
  await mkdir(uploadsDir(), { recursive: true })
  await writeFile(join(uploadsDir(), name), data, { flag: 'wx' })
  return name
}

export async function removeUpload(name: string | null): Promise<void> {
  if (name && UPLOAD_NAME.test(name)) await rm(join(uploadsDir(), name), { force: true })
}

/** Without `cache` the answer keeps the `Cache-Control` it has. */
export async function sendUpload(event: H3Event, name: string, cache?: string) {
  const match = UPLOAD_NAME.exec(name)
  if (!match) fail(404, 'not_found')
  const path = join(uploadsDir(), name)
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) fail(404, 'not_found')

  setResponseHeader(event, 'Content-Type', UPLOAD_TYPES[match[1] as UploadExt])
  setResponseHeader(event, 'Content-Length', info.size)
  if (cache) setResponseHeader(event, 'Cache-Control', cache)
  setResponseHeader(event, 'Content-Security-Policy', "default-src 'none'")
  return sendStream(event, createReadStream(path))
}

/** Never throws: the change that freed them is already saved, and a file left behind costs only disk space. */
export async function removeUploads(names: string[]): Promise<void> {
  await Promise.all(names.map(name => removeUpload(name).catch(() => {})))
}

/** One just uploaded has no row yet. */
const SWEEP_AFTER_MS = 24 * 60 * 60 * 1000

export async function sweepUploads(inUse: Set<string>, dir = uploadsDir(), now = Date.now()): Promise<number> {
  let removed = 0
  for (const name of await readdir(dir).catch(() => [])) {
    if (!UPLOAD_NAME.test(name) || inUse.has(name)) continue
    const info = await stat(join(dir, name)).catch(() => null)
    if (!info?.isFile() || now - info.mtimeMs < SWEEP_AFTER_MS) continue
    await rm(join(dir, name), { force: true })
    removed++
  }
  return removed
}
