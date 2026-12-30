import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useArkWallet } from '@/hooks/useArkWallet'
import { useLND } from '@/hooks/useLND'
import { useManualServiceConnect } from '@/hooks/useManualServiceConnect'
import { useNostrFollowsFetch } from '@/hooks/useNostrFollowsFetch'
import { useArkStore } from '@/store/ark'
import { useBlockchainStore } from '@/store/blockchain'
import { useLightningStore } from '@/store/lightning'
import { isServiceAllowed, useServiceAccessStore } from '@/store/serviceAccess'
import type { Config, Network } from '@/types/settings/blockchain'
import { getManualServiceForPath } from '@/utils/manualService'

const mockOpenWallet = jest.fn(() => Promise.resolve(true))
const mockFetchNodeInfo = jest.fn(() => Promise.reject(new Error('offline')))
const mockFetchFollows = jest.fn(() => Promise.resolve([]))

jest.mock<Partial<typeof import('@/services/arkWallet')>>(
  '@/services/arkWallet',
  () => ({
    ensureArkWalletOpen: (() =>
      mockOpenWallet()) as unknown as typeof import('@/services/arkWallet').ensureArkWalletOpen
  })
)
jest.mock<Partial<typeof import('@/api/lndRestRequest')>>(
  '@/api/lndRestRequest',
  () => ({ fetchLndNodeInfo: () => mockFetchNodeInfo() })
)
jest.mock<Partial<typeof import('@/api/nostr')>>('@/api/nostr', () => ({
  NostrAPI: jest.fn(() => ({
    fetchKind3FollowingPubkeys: () => mockFetchFollows()
  })) as unknown as typeof import('@/api/nostr').NostrAPI
}))

const NETWORKS: Network[] = ['bitcoin', 'testnet', 'signet']
const ARK_ACCOUNT_ID = 'ark-1'
const ARK_BALANCE = {
  claimableLightningReceiveSats: 0,
  pendingBoardSats: 0,
  pendingExitSats: 0,
  pendingInRoundSats: 0,
  pendingLightningSendSats: 0,
  spendableSats: 5000
}
const LND_CONFIG = { cert: '', macaroon: '00', url: 'https://node.local' }
const mountedTrees: ReactTestRenderer[] = []

function setConnectionMode(
  connectionMode: Config['connectionMode'],
  networks = NETWORKS
) {
  const { configs, updateConfig } = useBlockchainStore.getState()
  for (const network of networks) {
    updateConfig(network, { ...configs[network].config, connectionMode })
  }
}

async function renderHook<T>(useHook: () => T) {
  const result: { current: T | null } = { current: null }
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } }
  })
  function Harness() {
    result.current = useHook()
    return null
  }
  await act(async () => {
    mountedTrees.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  await settle()
  return result
}

function settle() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
}

async function connect(service: 'ark' | 'lightning' | 'nostr') {
  await act(async () => {
    useServiceAccessStore.getState().connectService(service)
  })
  await settle()
}

function useTestArkWallet() {
  return useArkWallet(ARK_ACCOUNT_ID)
}

function useTestFollows() {
  return useNostrFollowsFetch({
    enabled: true,
    npub: 'npub1test',
    relays: ['wss://relay.local']
  })
}

function useTestArkConnect() {
  return useManualServiceConnect('/signer/ark')
}

describe('services in manual connection mode', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useServiceAccessStore.getState().disconnectAllServices()
    useBlockchainStore.setState({ selectedNetwork: 'bitcoin' })
    setConnectionMode('manual')
    useArkStore.setState({
      accounts: [
        {
          bitcoinAccountId: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          id: ARK_ACCOUNT_ID,
          name: 'ark',
          network: 'signet',
          serverId: 'second'
        }
      ],
      balances: { [ARK_ACCOUNT_ID]: ARK_BALANCE },
      onchainBalances: {}
    })
    useLightningStore.getState().setConfig(LND_CONFIG)
    useLightningStore.getState().setConnected(true)
  })

  afterEach(async () => {
    await act(async () => {
      for (const tree of mountedTrees.splice(0)) {
        tree.unmount()
      }
    })
    setConnectionMode('auto')
  })

  it('opens ark wallet only after connect', async () => {
    const result = await renderHook(useTestArkWallet)
    expect(mockOpenWallet).not.toHaveBeenCalled()

    await connect('ark')
    expect(mockOpenWallet).toHaveBeenCalledTimes(1)
    expect(result.current?.data).toBe(true)

    await act(async () => {
      useServiceAccessStore.getState().disconnectAllServices()
    })
    expect(result.current?.data).toBeUndefined()
  })

  it('opens ark wallet with unsettled funds', async () => {
    useArkStore.setState({
      balances: { [ARK_ACCOUNT_ID]: { ...ARK_BALANCE, pendingBoardSats: 1 } }
    })
    await renderHook(useTestArkWallet)
    expect(mockOpenWallet).toHaveBeenCalledTimes(1)
  })

  it('follows ark account network, not selected one', async () => {
    setConnectionMode('auto', ['signet'])
    await renderHook(useTestArkWallet)
    expect(mockOpenWallet).toHaveBeenCalledTimes(1)
  })

  it('contacts lightning node only after connect', async () => {
    const result = await renderHook(useLND)
    expect(mockFetchNodeInfo).not.toHaveBeenCalled()
    expect(result.current?.isConnected).toBe(false)

    await connect('lightning')
    expect(mockFetchNodeInfo.mock.calls.length).toBeGreaterThan(0)
  })

  it('contacts nostr relays only after connect', async () => {
    await renderHook(useTestFollows)
    expect(mockFetchFollows).not.toHaveBeenCalled()

    await connect('nostr')
    expect(mockFetchFollows).toHaveBeenCalledTimes(1)
  })

  it('offers connect until tapped', async () => {
    const result = await renderHook(useTestArkConnect)
    expect(result.current?.isWaiting).toBe(true)

    await act(async () => {
      result.current?.connect()
    })
    expect(result.current?.isWaiting).toBe(false)
    expect(isServiceAllowed('ark', 'signet')).toBe(true)
    expect(isServiceAllowed('nostr')).toBe(false)
  })

  it('hides connect in auto mode', async () => {
    setConnectionMode('auto')
    const result = await renderHook(useTestArkConnect)
    expect(result.current?.isWaiting).toBe(false)
  })

  it('maps screens to services', () => {
    expect(getManualServiceForPath('/signer/ark/account/1')).toBe('ark')
    expect(getManualServiceForPath('/signer/lightning')).toBe('lightning')
    expect(
      getManualServiceForPath('/signer/bitcoin/account/1/settings/nostr')
    ).toBe('nostr')
    expect(getManualServiceForPath('/signer/bitcoin')).toBeUndefined()
  })
})
