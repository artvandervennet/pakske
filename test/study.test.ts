import { describe, expect, it } from 'vitest'
import { studyOf } from '../shared/utils/study'

describe('the study a row without a picture shows', () => {
  it('takes two of the eight paints and one of four angles from the id', () => {
    expect(studyOf(0)).toEqual({ first: 1, second: 4, angle: 45 })
    expect(studyOf(13)).toEqual({ first: 6, second: 1, angle: 90 })
  })

  it('has paints and an angle for a row that was just added, whose id is below zero', () => {
    for (const id of [-1, -7, -8, -9, -100]) {
      const study = studyOf(id)
      expect(study.first).toBeGreaterThanOrEqual(1)
      expect(study.first).toBeLessThanOrEqual(8)
      expect(study.second).toBeGreaterThanOrEqual(1)
      expect(study.second).toBeLessThanOrEqual(8)
      expect([45, 90, 135, 180]).toContain(study.angle)
    }
  })
})
