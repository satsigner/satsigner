import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSTimeAgoText from '@/components/SSTimeAgoText'
import { MS_PER_MINUTE } from '@/constants/time'

const NOW = new Date('2026-01-01T12:00:00Z').getTime()

describe('time ago text', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('uses the current time when a list row is reused for a newer date', () => {
    const rendered: { current: ReactTestRenderer | null } = { current: null }
    act(() => {
      rendered.current = create(
        createElement(SSTimeAgoText, {
          date: new Date(NOW - 5 * MS_PER_MINUTE)
        })
      )
    })
    expect(JSON.stringify(rendered.current?.toJSON())).toContain(
      '5 minutes ago'
    )

    jest.setSystemTime(NOW + 7 * MS_PER_MINUTE)
    act(() => {
      rendered.current?.update(
        createElement(SSTimeAgoText, {
          date: new Date(NOW + 5 * MS_PER_MINUTE)
        })
      )
    })

    const text = JSON.stringify(rendered.current?.toJSON())
    expect(text).toContain('2 minutes ago')
    expect(text).not.toContain('from now')
  })
})
