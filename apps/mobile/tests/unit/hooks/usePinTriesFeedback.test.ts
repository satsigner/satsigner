import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import { usePinTriesFeedback } from '@/hooks/usePinTriesFeedback'
import { t } from '@/locales'
import { useAuthStore } from '@/store/auth'

type TriesFeedback = ReturnType<typeof usePinTriesFeedback>

const MAX_TRIES = 5

const mounted: ReturnType<typeof create>[] = []

function renderTriesFeedback() {
  const result: { current: TriesFeedback | null } = { current: null }
  function Harness() {
    result.current = usePinTriesFeedback()
    return null
  }
  act(() => {
    mounted.push(create(createElement(Harness)))
  })
  return result
}

function failTries(count: number) {
  act(() => {
    for (const _ of Array.from({ length: count })) {
      useAuthStore.getState().incrementPinTries()
    }
  })
}

describe('usePinTriesFeedback', () => {
  beforeEach(() => {
    useAuthStore.setState({
      pinLockedUntil: 0,
      pinMaxTries: MAX_TRIES,
      pinTries: 0,
      pinTriesPolicy: 'wipe'
    })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('says nothing before a wrong try', () => {
    const result = renderTriesFeedback()

    expect(result.current?.feedbackText).toBe('')
  })

  it('counts down the shared tries left after a wrong try', () => {
    const result = renderTriesFeedback()
    failTries(1)

    expect(result.current?.feedbackText).toBe(
      t('auth.triesLeft', { count: MAX_TRIES - 1 })
    )
    expect(result.current?.feedbackBold).toBe(false)
  })

  it('normalizes an invalid stored limit so zero failures show no warning', () => {
    useAuthStore.setState({ pinMaxTries: 0, pinTries: 0 })
    const result = renderTriesFeedback()

    expect(result.current?.feedbackText).toBe('')
  })

  it('warns that the keys will be erased before the last tries', () => {
    const result = renderTriesFeedback()
    failTries(MAX_TRIES - 1)

    expect(result.current?.feedbackText).toBe(
      `${t('auth.triesLeft', { count: 1 })}\n${t('auth.warningKeysErase')}`
    )
    expect(result.current?.feedbackBold).toBe(true)
  })

  it('never warns about erasing under the unlimited policy', () => {
    useAuthStore.setState({ pinTriesPolicy: 'unlimited' })
    const result = renderTriesFeedback()
    failTries(MAX_TRIES - 1)

    expect(result.current?.feedbackText).toBe('')
    expect(result.current?.disabled).toBe(false)
  })

  it('shows the countdown and disables the pad while locked', () => {
    useAuthStore.setState({
      pinLockedUntil: Date.now() + 90_000,
      pinTriesPolicy: 'unlimited'
    })
    const result = renderTriesFeedback()

    expect(result.current?.feedbackText).toBe(
      t('auth.pinLockedFor', { time: '1:30' })
    )
    expect(result.current?.disabled).toBe(true)
  })
})
