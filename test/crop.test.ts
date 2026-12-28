import { describe, expect, it } from 'vitest'
import { CROP_START, CROP_ZOOM_MAX, cropBox, moveCrop, zoomCrop } from '../shared/utils/crop'

const wide = { width: 400, height: 200 }
const tall = { width: 200, height: 400 }

describe('the part of a picture that is taken', () => {
  it('starts as the largest square in the middle', () => {
    expect(cropBox(wide, CROP_START)).toEqual({ left: 0.25, top: 0, width: 0.5, height: 1 })
    expect(cropBox(tall, CROP_START)).toEqual({ left: 0, top: 0.25, width: 1, height: 0.5 })
  })

  it('goes the other way than the picture', () => {
    expect(cropBox(wide, moveCrop(wide, CROP_START, 0.25, 0)).left).toBeCloseTo(0.125)
  })

  it('stops at the edges', () => {
    expect(cropBox(wide, moveCrop(wide, CROP_START, 9, 9))).toEqual({ left: 0, top: 0, width: 0.5, height: 1 })
    expect(cropBox(wide, moveCrop(wide, CROP_START, -9, -9))).toEqual({ left: 0.5, top: 0, width: 0.5, height: 1 })
  })

  it('stays a square of the picture however far in', () => {
    const box = cropBox(wide, zoomCrop(wide, CROP_START, 2.5))
    expect(box.width * wide.width).toBeCloseTo(box.height * wide.height)
  })

  it('keeps what is under the fingers in its place', () => {
    const at = { x: 0.2, y: -0.3 }
    const under = (view: typeof CROP_START) => {
      const box = cropBox(wide, view)
      return [box.left + (at.x + 0.5) * box.width, box.top + (at.y + 0.5) * box.height]
    }
    const [x, y] = under(CROP_START)
    const [nextX, nextY] = under(zoomCrop(wide, CROP_START, 3, at))
    expect(nextX).toBeCloseTo(x!)
    expect(nextY).toBeCloseTo(y!)
  })

  it('zooms no further than it may, and out of a corner stays on the picture', () => {
    expect(zoomCrop(wide, CROP_START, 99).zoom).toBe(CROP_ZOOM_MAX)
    const corner = moveCrop(wide, zoomCrop(wide, CROP_START, 4), 99, 99)
    expect(cropBox(wide, zoomCrop(wide, corner, 0))).toEqual({ left: 0, top: 0, width: 0.5, height: 1 })
  })
})
