import type { CropBox } from '#shared/utils/crop'

/** Re-encoding also drops the metadata a camera adds, such as the location. */
export async function resizeImage(file: Blob, max = 1600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  // JPEG has no transparency: put white behind a see-through PNG.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  return encode(canvas, quality)
}

/** Cuts a part out of a picture that went through `resizeImage`: that one has its right side up
    already, so what is cut is what was shown. */
export async function cropImage(picture: Blob, box: CropBox, max = 512, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(picture)
  const width = box.width * bitmap.width
  const height = box.height * bitmap.height
  const side = Math.max(1, Math.min(max, Math.round(width)))

  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, box.left * bitmap.width, box.top * bitmap.height, width, height, 0, 0, side, side)
  bitmap.close()
  return encode(canvas, quality)
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded.'))), 'image/jpeg', quality)
  })
}
