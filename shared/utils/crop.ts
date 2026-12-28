/** Which part of a picture is taken: its middle, as a share of the picture's width and height,
    and how far in. At zoom 1 the part is as large as the picture's short side. */
export interface CropView { x: number, y: number, zoom: number }
export interface CropBox { left: number, top: number, width: number, height: number }
interface Size { width: number, height: number }

export const CROP_ZOOM_MAX = 4
export const CROP_START: CropView = { x: 0.5, y: 0.5, zoom: 1 }

const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The size of the part, as shares of the picture. */
function share(size: Size, zoom: number) {
  const side = Math.min(size.width, size.height) / zoom
  return { width: side / size.width, height: side / size.height }
}

/** The part never goes past an edge, so there is picture in all of the circle. */
function inside(size: Size, view: CropView): CropView {
  const { width, height } = share(size, view.zoom)
  return { zoom: view.zoom, x: between(view.x, width / 2, 1 - width / 2), y: between(view.y, height / 2, 1 - height / 2) }
}

export function cropBox(size: Size, view: CropView): CropBox {
  const { width, height } = share(size, view.zoom)
  return { left: view.x - width / 2, top: view.y - height / 2, width, height }
}

/** Moves the picture under the circle. One is the width of the circle. */
export function moveCrop(size: Size, view: CropView, right: number, down: number): CropView {
  const { width, height } = share(size, view.zoom)
  return inside(size, { ...view, x: view.x - right * width, y: view.y - down * height })
}

/** Zooms around a point, counted from the middle of the circle: what is there stays there. */
export function zoomCrop(size: Size, view: CropView, zoom: number, at = { x: 0, y: 0 }): CropView {
  const next = between(zoom, 1, CROP_ZOOM_MAX)
  const from = share(size, view.zoom)
  const to = share(size, next)
  return inside(size, { zoom: next, x: view.x + at.x * (from.width - to.width), y: view.y + at.y * (from.height - to.height) })
}
