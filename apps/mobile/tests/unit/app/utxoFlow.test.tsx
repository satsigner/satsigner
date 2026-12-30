import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import UtxoFlowPage from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/[id]/utxoFlow'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSModal from '@/components/SSModal'
import SSUtxoFlowChart from '@/components/SSUtxoFlowChart'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { required } from '@/tests/utils/required'
import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { Transaction } from '@/types/models/Transaction'

const mockNavigate = jest.fn()

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'acc' }),
  useRouter: () => ({ navigate: mockNavigate })
}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({}))
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component,
  useAnimatedProps: () => ({}),
  useSharedValue: (value: unknown) => ({ value }),
  withDelay: (_delay: number, value: unknown) => value,
  withTiming: (value: unknown) => value
}))
jest.mock<Record<string, unknown>>('@/components/SSModalToaster', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSUtxoFlowChart', () => ({
  __esModule: true,
  default: () => null
}))

// each receive adds a tx node + an output node
const SMALL_RECEIVE_COUNT = 1

// 202 nodes: past the labels limit only
const LARGE_RECEIVE_COUNT = 101

const receiveAddress: Address = {
  address: 'recv',
  keychain: 'external',
  label: '',
  summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
  transactions: [],
  utxos: []
}

function makeReceives(count: number): Transaction[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `tx${index}`,
    lockTimeEnabled: false,
    prices: {},
    received: 1000,
    sent: 0,
    type: 'receive',
    vin: [],
    vout: [{ address: 'recv', script: '', value: 1000 }]
  }))
}

function makeAccount(receiveCount: number): Account {
  return {
    addresses: [receiveAddress],
    createdAt: new Date('2026-01-01'),
    displayIndex: 0,
    id: 'acc',
    keyCount: 1,
    keys: [],
    keysRequired: 1,
    labels: {},
    name: 'Test',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date('2026-01-01'),
      relays: [],
      syncStart: new Date('2026-01-01'),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: receiveCount,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: makeReceives(receiveCount),
    utxos: []
  }
}

const mounted: ReactTestRenderer[] = []

function setReceiveCount(receiveCount: number) {
  useAccountsStore.setState({ accounts: [makeAccount(receiveCount)] })
}

function renderPage(receiveCount: number) {
  setReceiveCount(receiveCount)
  const rendered: { current?: ReactTestRenderer } = {}
  act(() => {
    rendered.current = create(createElement(UtxoFlowPage))
  })
  const renderer = required(rendered.current)
  mounted.push(renderer)
  return renderer
}

function chartProps(renderer: ReactTestRenderer) {
  return renderer.root.findByType(SSUtxoFlowChart).props
}

function isWarningShown(renderer: ReactTestRenderer) {
  return renderer.root.findByType(SSModal).props.visible
}

function toggleLabels(renderer: ReactTestRenderer) {
  const checkbox = required(
    renderer.root
      .findAllByType(SSCheckbox)
      .find((item) => item.props.label === t('utxoFlow.filter.showLabels'))
  )
  act(() => {
    checkbox.props.onPress()
  })
}

function pressButton(renderer: ReactTestRenderer, label: string) {
  const button = required(
    renderer.root
      .findAllByType(SSButton)
      .find((item) => item.props.label === label)
  )
  act(() => {
    button.props.onPress()
  })
}

describe('utxo flow page', () => {
  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    mockNavigate.mockClear()
  })

  it('toggles filter without warning on small graph', () => {
    const renderer = renderPage(SMALL_RECEIVE_COUNT)
    toggleLabels(renderer)
    expect(chartProps(renderer).showLabels).toBe(false)
    toggleLabels(renderer)
    expect(chartProps(renderer).showLabels).toBe(true)
    expect(isWarningShown(renderer)).toBe(false)
  })

  it('warns before heavy filter turns on', () => {
    const renderer = renderPage(LARGE_RECEIVE_COUNT)
    expect(chartProps(renderer).showLabels).toBe(false)
    toggleLabels(renderer)
    expect(isWarningShown(renderer)).toBe(true)
    expect(chartProps(renderer).showLabels).toBe(false)
  })

  it('turns heavy filter on after confirm', () => {
    const renderer = renderPage(LARGE_RECEIVE_COUNT)
    toggleLabels(renderer)
    pressButton(renderer, t('utxoFlow.heavy.confirm'))
    expect(chartProps(renderer).showLabels).toBe(true)
    expect(isWarningShown(renderer)).toBe(false)
  })

  it('keeps heavy filter off after cancel', () => {
    const renderer = renderPage(LARGE_RECEIVE_COUNT)
    toggleLabels(renderer)
    pressButton(renderer, t('common.cancel'))
    expect(chartProps(renderer).showLabels).toBe(false)
    expect(isWarningShown(renderer)).toBe(false)
  })

  it('turns re-enabled filter off when graph grows', () => {
    const renderer = renderPage(SMALL_RECEIVE_COUNT)
    toggleLabels(renderer)
    toggleLabels(renderer)
    act(() => {
      setReceiveCount(LARGE_RECEIVE_COUNT)
    })
    expect(chartProps(renderer).showLabels).toBe(false)
  })

  it.each([
    ['tx', 'tx0', 'openTx', 'transaction/tx0'],
    ['output', 'tx0:0', 'openOutput', 'transaction/tx0/utxo/0']
  ])('navigates to %s details', (_, nodeId, labelKey, path) => {
    const renderer = renderPage(SMALL_RECEIVE_COUNT)
    act(() => {
      chartProps(renderer).onSelectNode(nodeId)
    })
    pressButton(renderer, t(`utxoFlow.details.${labelKey}`))
    expect(mockNavigate).toHaveBeenCalledWith(
      `/signer/bitcoin/account/acc/${path}`
    )
  })
})
