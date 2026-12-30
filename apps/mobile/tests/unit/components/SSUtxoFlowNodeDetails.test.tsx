import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSButton from '@/components/SSButton'
import SSUtxoFlowNodeDetails from '@/components/SSUtxoFlowNodeDetails'
import { PRIVACY_MASK } from '@/constants/privacy'
import { t } from '@/locales'
import type { Address } from '@/types/models/Address'
import { buildUtxoFlowGraph } from '@/utils/utxoFlow'

jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component,
  useAnimatedProps: () => ({}),
  useSharedValue: (value: unknown) => ({ value }),
  withDelay: (_delay: number, value: unknown) => value,
  withTiming: (value: unknown) => value
}))

const receiveAddress: Address = {
  address: 'recv',
  keychain: 'external',
  label: '',
  summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
  transactions: [],
  utxos: []
}

const graph = buildUtxoFlowGraph({
  addresses: [receiveAddress],
  labels: { 'a:0': { label: 'salary', ref: 'a:0', type: 'output' } },
  transactions: [
    {
      id: 'a',
      lockTimeEnabled: false,
      prices: {},
      received: 1000,
      sent: 0,
      type: 'receive',
      vin: [],
      vout: [{ address: 'recv', script: '', value: 1000 }]
    }
  ],
  utxos: []
})

const mounted: ReactTestRenderer[] = []

function renderDetails(nodeId: string, privacyMode = false) {
  const node = graph.nodeById.get(nodeId)
  if (!node) {
    throw new Error(`missing node ${nodeId}`)
  }
  const onClear = jest.fn()
  const onOpenDetails = jest.fn()
  const rendered: { current?: ReactTestRenderer } = {}
  act(() => {
    rendered.current = create(
      createElement(SSUtxoFlowNodeDetails, {
        currencyUnit: 'sats',
        node,
        onClear,
        onOpenDetails,
        privacyMode,
        useZeroPadding: false
      })
    )
  })
  if (!rendered.current) {
    throw new Error('render failed')
  }
  mounted.push(rendered.current)
  return { onClear, onOpenDetails, renderer: rendered.current }
}

function pressButton(renderer: ReactTestRenderer, label: string) {
  const button = renderer.root
    .findAllByType(SSButton)
    .find((item) => item.props.label === label)
  act(() => {
    button?.props.onPress()
  })
}

describe('utxo flow node details', () => {
  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('shows label + amount', () => {
    const { renderer } = renderDetails('a:0')
    const text = JSON.stringify(renderer.toJSON())
    expect(text).toContain('salary')
    expect(text).not.toContain(PRIVACY_MASK)
  })

  it('masks label in privacy mode', () => {
    const { renderer } = renderDetails('a:0', true)
    const text = JSON.stringify(renderer.toJSON())
    expect(text).not.toContain('salary')
    expect(text).toContain(PRIVACY_MASK)
  })

  it.each([
    ['tx', 'a', 'utxoFlow.details.openTx'],
    ['output', 'a:0', 'utxoFlow.details.openOutput']
  ])('opens details of %s', (_, nodeId, labelKey) => {
    const { onClear, onOpenDetails, renderer } = renderDetails(nodeId)
    pressButton(renderer, t(labelKey))
    expect(onOpenDetails).toHaveBeenCalledTimes(1)
    expect(onClear).not.toHaveBeenCalled()
  })

  it('clears selection', () => {
    const { onClear, onOpenDetails, renderer } = renderDetails('a:0')
    pressButton(renderer, t('utxoFlow.details.clear'))
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(onOpenDetails).not.toHaveBeenCalled()
  })
})
