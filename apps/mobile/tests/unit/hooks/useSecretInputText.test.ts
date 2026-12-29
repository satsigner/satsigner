import { createElement } from 'react'
import { Platform } from 'react-native'
import { act, create } from 'react-test-renderer'

import { useSecretInputText } from '@/hooks/useSecretInputText'

type RemoveCallback = (event: { repeat: () => void }) => void

const mockIsFocused = jest.fn(() => true)
const mockUsePreventRemove = jest.fn(
  (_isPrevented: boolean, _callback: RemoveCallback) => undefined
)

jest.mock<Record<string, unknown>>('expo-router', () => ({
  useNavigation: () => ({ isFocused: mockIsFocused }),
  usePreventRemove: (isPrevented: boolean, callback: RemoveCallback) =>
    mockUsePreventRemove(isPrevented, callback)
}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({
  useIsFocused: () => mockIsFocused()
}))

const originalOS = Platform.OS

function renderText(text: string) {
  const shown: { text?: string } = {}
  function Field() {
    shown.text = useSecretInputText(text)
    return null
  }
  const mounted: { renderer?: ReturnType<typeof create> } = {}
  act(() => {
    mounted.renderer = create(createElement(Field))
  })
  return {
    setFocused(isFocused: boolean) {
      mockIsFocused.mockReturnValue(isFocused)
      act(() => mounted.renderer?.update(createElement(Field)))
    },
    shown
  }
}

function lastPrevention() {
  const [isPrevented, callback] = mockUsePreventRemove.mock.lastCall ?? []
  return { callback, isPrevented }
}

function leaveScreen() {
  const repeat = jest.fn()
  act(() => lastPrevention().callback?.({ repeat }))
  return repeat
}

describe('useSecretInputText', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockIsFocused.mockReturnValue(true)
    Platform.OS = 'ios'
  })

  afterEach(() => {
    jest.useRealTimers()
    Platform.OS = originalOS
  })

  it('hides the text while another screen is on top and brings it back', () => {
    const { setFocused, shown } = renderText('secret')
    expect(shown.text).toBe('secret')

    setFocused(false)
    expect(shown.text).toBe('')

    setFocused(true)
    expect(shown.text).toBe('secret')
  })

  it('hides the text before it lets the screen go', () => {
    const { shown } = renderText('secret')
    expect(lastPrevention().isPrevented).toBe(true)

    const repeat = leaveScreen()
    expect(shown.text).toBe('')
    expect(lastPrevention().isPrevented).toBe(false)
    expect(repeat).not.toHaveBeenCalled()

    act(() => jest.runAllTimers())
    expect(repeat).toHaveBeenCalledTimes(1)
  })

  it('does not leave again when another field already left the screen', () => {
    renderText('secret')

    const repeat = leaveScreen()
    mockIsFocused.mockReturnValue(false)
    act(() => jest.runAllTimers())

    expect(repeat).not.toHaveBeenCalled()
  })

  it('does not hold the screen without a secret', () => {
    renderText('')

    expect(lastPrevention().isPrevented).toBe(false)
  })

  it('leaves the field alone on Android', () => {
    Platform.OS = 'android'
    const { setFocused, shown } = renderText('secret')
    expect(lastPrevention().isPrevented).toBe(false)

    setFocused(false)
    expect(shown.text).toBe('secret')
  })
})
