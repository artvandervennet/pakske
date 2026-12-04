import { describe, expect, it } from 'vitest'
import { unseenAfterRequests } from '../shared/utils/unseen'

describe('the bell’s count once the friend requests are seen', () => {
  it('takes away the requests that were new, and leaves the notices', () => {
    expect(unseenAfterRequests(5, [{ fresh: true }, { fresh: false }, { fresh: true }])).toBe(3)
  })

  it('stays as it is when no request was new', () => {
    expect(unseenAfterRequests(2, [{ fresh: false }])).toBe(2)
    expect(unseenAfterRequests(2, [])).toBe(2)
  })

  it('never goes below nothing, when the count is older than the requests', () => {
    expect(unseenAfterRequests(1, [{ fresh: true }, { fresh: true }])).toBe(0)
  })
})
