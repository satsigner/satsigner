import { BdkWallet, KeychainKind, Network, Psbt } from 'react-native-bdk-sdk'

import { broadcastTransaction, syncWallet } from '@/api/bdk'
import { BDK_PROGRESS_THROTTLE_MS } from '@/constants/bdk'
import {
  BDK_ELECTRUM_TIMEOUT_SECS,
  BDK_ELECTRUM_TOR_TIMEOUT_SECS
} from '@/constants/sync'
import { getNetworkLogEntries, resetNetworkLog } from '@/tests/utils/networkLog'
import type { PartialSyncTarget } from '@/utils/quickCheck'

// Same module-graph stubs as bdkRpc.test.ts: @/utils/bip39 and @/api/electrum
// cannot load under Jest, and nothing here exercises them.
jest.mock<typeof import('@/utils/bip39')>('@/utils/bip39', () => ({
  detectElectrumSeed: jest.fn(() => null),
  getPrivateDescriptorFromElectrumMnemonic: jest.fn(),
  getPrivateDescriptorFromMnemonic: jest.fn(),
  mnemonicToSeed: jest.fn(() => new Uint8Array())
}))

jest.mock<typeof import('@/api/electrum')>('@/api/electrum', () => ({
  default: {} as unknown as typeof import('@/api/electrum').default
}))

jest.mock<typeof import('@/api/electrumReachability')>(
  '@/api/electrumReachability',
  () => ({
    ...jest.requireActual<typeof import('@/api/electrumReachability')>(
      '@/api/electrumReachability'
    ),
    assertElectrumReachable: jest.fn(() => Promise.resolve())
  })
)

const ESPLORA_URL = 'https://mempool.space/signet/api'
const ELECTRUM_URL = 'ssl://mempool.space:60602'
const ELECTRUM_ONION_URL = `tcp://${'a'.repeat(56)}.onion:50001`
const RPC_URL = 'http://127.0.0.1:38332'
const STOP_GAP = 20

function makeWallet() {
  return new BdkWallet('', undefined, Network.Signet, '')
}

function runSync(
  wallet: BdkWallet,
  backend: 'electrum' | 'esplora' | 'rpc',
  url: string,
  isFullScan: boolean,
  options: Parameters<typeof syncWallet>[10] = {}
) {
  return syncWallet(
    wallet,
    backend,
    url,
    STOP_GAP,
    isFullScan,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    options
  )
}

describe('syncWallet progress inspector', () => {
  it.each([
    ['esplora', ESPLORA_URL, true, 'fullScanWithEsplora'],
    ['esplora', ESPLORA_URL, false, 'syncWithEsplora'],
    ['electrum', ELECTRUM_URL, true, 'fullScanWithElectrum'],
    ['electrum', ELECTRUM_URL, false, 'syncWithElectrum']
  ] as const)(
    'scans %s (full scan: %s) with one and keeps the abort signal',
    async (backend, url, isFullScan, method) => {
      const wallet = makeWallet()
      const { signal } = new AbortController()

      await runSync(wallet, backend, url, isFullScan, {
        onProgress: jest.fn(),
        signal
      })

      expect(wallet[method]).toHaveBeenCalledWith(
        expect.anything(),
        STOP_GAP,
        { inspect: expect.any(Function) },
        { signal }
      )
      expect(wallet.persist).toHaveBeenCalledTimes(1)
    }
  )

  it('passes no inspector when nobody follows the progress', async () => {
    const wallet = makeWallet()

    await runSync(wallet, 'electrum', ELECTRUM_URL, false)

    expect(wallet.syncWithElectrum).toHaveBeenCalledWith(
      expect.anything(),
      STOP_GAP,
      undefined,
      undefined
    )
  })

  it.each([
    ['a clearnet server', ELECTRUM_URL, BDK_ELECTRUM_TIMEOUT_SECS],
    ['an onion server', ELECTRUM_ONION_URL, BDK_ELECTRUM_TOR_TIMEOUT_SECS]
  ])('limits how long it waits for %s', async (_name, url, timeoutSecs) => {
    const wallet = makeWallet()

    await runSync(wallet, 'electrum', url, false)

    expect(wallet.syncWithElectrum).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ timeoutSecs })
      }),
      STOP_GAP,
      undefined,
      undefined
    )
  })

  it('limits how long a broadcast waits for the server', async () => {
    const wallet = makeWallet()

    await broadcastTransaction(wallet, new Psbt(''), 'electrum', ELECTRUM_URL)

    expect(wallet.broadcastWithElectrum).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          timeoutSecs: BDK_ELECTRUM_TIMEOUT_SECS
        })
      }),
      expect.anything()
    )
  })

  it('reports how many scripts a sync has checked', async () => {
    const wallet = makeWallet()
    const onProgress = jest.fn()
    jest
      .mocked(wallet.syncWithEsplora)
      .mockImplementation((_client, _gap, inspector) => {
        inspector?.inspect(40, 40)
        return Promise.resolve()
      })

    await runSync(wallet, 'esplora', ESPLORA_URL, false, { onProgress })

    expect(onProgress).toHaveBeenCalledWith(40, 40)
  })

  it('reports full scan progress with no fixed total', async () => {
    const wallet = makeWallet()
    const onProgress = jest.fn()
    jest
      .mocked(wallet.fullScanWithElectrum)
      .mockImplementation((_client, _gap, inspector) => {
        inspector?.inspect(KeychainKind.External, 6, 7)
        return Promise.resolve()
      })

    await runSync(wallet, 'electrum', ELECTRUM_URL, true, { onProgress })

    expect(onProgress).toHaveBeenCalledWith(7, 0)
  })

  it('reports RPC sync progress by block height', async () => {
    const wallet = makeWallet()
    const onProgress = jest.fn()
    jest
      .mocked(wallet.syncWithRpc)
      .mockImplementation((_client, _start, opts) => {
        opts?.inspector?.inspect({
          currentHeight: 500,
          progress: 1,
          tipHeight: 500
        })
        return Promise.resolve()
      })

    await runSync(wallet, 'rpc', RPC_URL, false, { onProgress })

    expect(wallet.syncWithRpc).toHaveBeenCalledWith(expect.anything(), 0, {
      fetchMempool: true,
      inspector: { inspect: expect.any(Function) }
    })
    expect(onProgress).toHaveBeenCalledWith(500, 500)
  })
})

describe('syncWallet progress throttle', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('sends one update per window and drops one left when the scan ends', async () => {
    const wallet = makeWallet()
    const onProgress = jest.fn()
    jest
      .mocked(wallet.fullScanWithEsplora)
      .mockImplementation((_client, _gap, inspector) => {
        inspector?.inspect(KeychainKind.External, 0, 1)
        inspector?.inspect(KeychainKind.External, 1, 2)
        inspector?.inspect(KeychainKind.External, 2, 3)
        return Promise.resolve()
      })

    await runSync(wallet, 'esplora', ESPLORA_URL, true, { onProgress })
    await jest.advanceTimersByTimeAsync(BDK_PROGRESS_THROTTLE_MS)

    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith(1, 0)
  })

  it('always sends the final update of a sync', async () => {
    const wallet = makeWallet()
    const onProgress = jest.fn()
    jest
      .mocked(wallet.syncWithElectrum)
      .mockImplementation((_client, _gap, inspector) => {
        inspector?.inspect(1, 3)
        inspector?.inspect(2, 3)
        inspector?.inspect(3, 3)
        return Promise.resolve()
      })

    await runSync(wallet, 'electrum', ELECTRUM_URL, false, { onProgress })

    expect(onProgress.mock.calls).toStrictEqual([
      [1, 3],
      [3, 3]
    ])
  })
})

describe('syncWallet partial script sync (BDK SDK PR #24)', () => {
  const partialTarget: PartialSyncTarget = {
    outpoints: [{ txid: 'utxo-tx', vout: 1 }],
    scripts: [
      { index: 10, keychain: 'external' },
      { index: 2, keychain: 'internal' }
    ],
    txids: ['unconfirmed-tx']
  }

  it.each([
    ['electrum', ELECTRUM_URL, 'syncScriptsWithElectrum', 'syncWithElectrum'],
    ['esplora', ESPLORA_URL, 'syncScriptsWithEsplora', 'syncWithEsplora']
  ] as const)(
    'uses %s partial script sync when available',
    async (backend, url, partialMethod, fullMethod) => {
      const wallet = makeWallet()
      const partialFn = jest.fn(() => Promise.resolve())
      Object.assign(wallet, { [partialMethod]: partialFn })
      const { signal } = new AbortController()

      await runSync(wallet, backend, url, false, {
        onProgress: jest.fn(),
        partialTarget,
        signal
      })

      expect(partialFn).toHaveBeenCalledWith(
        expect.anything(),
        {
          outpoints: [{ txid: 'utxo-tx', vout: 1 }],
          scripts: [
            { index: 10, keychain: KeychainKind.External },
            { index: 2, keychain: KeychainKind.Internal }
          ],
          txids: ['unconfirmed-tx']
        },
        { inspect: expect.any(Function) },
        { signal }
      )
      expect(wallet[fullMethod]).not.toHaveBeenCalled()
      expect(wallet.persist).toHaveBeenCalledTimes(1)
    }
  )

  it('falls back to full syncWithElectrum when SDK does not expose syncScriptsWithElectrum yet', async () => {
    const wallet = makeWallet()

    await runSync(wallet, 'electrum', ELECTRUM_URL, false, { partialTarget })

    expect(wallet.syncWithElectrum).toHaveBeenCalledTimes(1)
  })

  it('ignores partialTarget when isFullScan is true', async () => {
    const wallet = makeWallet()
    const syncScriptsWithElectrum = jest.fn(() => Promise.resolve())
    Object.assign(wallet, { syncScriptsWithElectrum })

    await runSync(wallet, 'electrum', ELECTRUM_URL, true, { partialTarget })

    expect(syncScriptsWithElectrum).not.toHaveBeenCalled()
    expect(wallet.fullScanWithElectrum).toHaveBeenCalledTimes(1)
  })
})

describe('native network log', () => {
  beforeEach(() => {
    resetNetworkLog()
  })

  it('logs wallet sync as one native entry', async () => {
    const wallet = makeWallet()
    await runSync(wallet, 'esplora', ESPLORA_URL, false)
    expect(getNetworkLogEntries()).toMatchObject([
      {
        event: 'bitcoinWalletSync',
        source: 'native',
        status: 'success',
        url: ESPLORA_URL
      }
    ])
  })

  it('logs failed broadcast, rejects with same error', async () => {
    const wallet = makeWallet()
    const error = new Error('rejected')
    const broadcast = jest.fn(() => Promise.reject(error))
    Object.defineProperty(wallet, 'broadcastWithEsplora', { value: broadcast })
    await expect(
      broadcastTransaction(wallet, new Psbt(''), 'esplora', ESPLORA_URL)
    ).rejects.toBe(error)
    expect(getNetworkLogEntries()).toMatchObject([
      {
        error: 'rejected',
        event: 'bitcoinTransactionBroadcast',
        status: 'failed'
      }
    ])
  })
})
