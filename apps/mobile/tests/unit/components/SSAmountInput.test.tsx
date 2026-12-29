import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSAmountInput from '@/components/SSAmountInput'
import SSNumberGhostInput from '@/components/SSNumberGhostInput'

jest.mock<Record<string, unknown>>('@miblanchard/react-native-slider', () => ({
  Slider: 'Slider'
}))
jest.mock<Record<string, unknown>>('@/components/SSNumberGhostInput', () => ({
  __esModule: true,
  default: 'SSNumberGhostInput'
}))

const MAX_SATS = 100_000

function amountInputElement(value: number) {
  return createElement(SSAmountInput, {
    btcPrice: 0,
    fiatCurrency: 'USD',
    fiatEnabled: false,
    max: MAX_SATS,
    onValueChange: jest.fn(),
    privacyMode: false,
    value
  })
}

function renderAmountInput(value: number) {
  let renderer: ReturnType<typeof create> | undefined
  act(() => {
    renderer = create(amountInputElement(value))
  })
  if (!renderer) {
    throw new Error('render failed')
  }
  const { root, update } = renderer
  return {
    setValue: (nextValue: number) => {
      act(() => {
        update(amountInputElement(nextValue))
      })
    },
    shownAmount: () => root.findByType(SSNumberGhostInput).props.value,
    sliderValue: () => root.findByProps({ step: 1 }).props.value
  }
}

describe('amount input', () => {
  it('follows an amount set from outside, such as a pasted payment link', () => {
    const input = renderAmountInput(546)
    input.setValue(70_000)
    expect(input.shownAmount()).toBe('70000')
    expect(input.sliderValue()).toBe(70_000)
  })

  it('shows an amount above the maximum with the slider at its end', () => {
    const input = renderAmountInput(546)
    input.setValue(MAX_SATS + 1)
    expect(input.shownAmount()).toBe(String(MAX_SATS + 1))
    expect(input.sliderValue()).toBe(MAX_SATS)
  })
})
