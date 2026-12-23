import * as bitcoinjs from 'bitcoinjs-lib'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useBitcoinContentHandler } from '@/hooks/useBitcoinContentHandler'
import { t } from '@/locales'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWifSweepDraftStore } from '@/store/wifSweepDraft'
import type { Account } from '@/types/models/Account'
import type { DetectedContent } from '@/utils/contentDetector'

const mockNavigate = jest.fn()
jest.mock<Partial<typeof import('expo-router')>>('expo-router', () => ({
  useRouter: () => ({
    back: jest.fn(),
    canDismiss: jest.fn(),
    canGoBack: jest.fn(),
    dismiss: jest.fn(),
    dismissAll: jest.fn(),
    dismissTo: jest.fn(),
    navigate: mockNavigate,
    prefetch: jest.fn(),
    push: jest.fn(),
    reload: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn()
  })
}))
jest.mock<Partial<typeof import('@/hooks/useAccountKeyFingerprints')>>(
  '@/hooks/useAccountKeyFingerprints',
  () => ({ useAccountKeyFingerprintsLoader: () => jest.fn() })
)

const ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'

function makeAccount(balance: number): Account {
  return {
    addresses: [],
    createdAt: new Date('2024-01-01'),
    displayIndex: 0,
    id: 'acc-1',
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
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }
}

function uriContent(uri: string): DetectedContent {
  return { cleaned: uri, isValid: true, raw: uri, type: 'bitcoin_uri' }
}

function rawTransactionContent(witness: Uint8Array[]): DetectedContent {
  const transaction = new bitcoinjs.Transaction()
  transaction.addInput(new Uint8Array(32), 0)
  transaction.setWitness(0, witness)
  transaction.addOutput(bitcoinjs.address.toOutputScript(ADDRESS), 500n)
  const cleaned = transaction.toHex()
  return { cleaned, isValid: true, raw: cleaned, type: 'bitcoin_transaction' }
}

const mounted: ReactTestRenderer[] = []

type BitcoinContentHandler = ReturnType<typeof useBitcoinContentHandler>

function renderHandler(account: Account) {
  const onError = jest.fn()
  const onInfo = jest.fn()
  const onSuccess = jest.fn()
  const hook: { current: BitcoinContentHandler | null } = { current: null }
  function Harness() {
    hook.current = useBitcoinContentHandler({
      account,
      accountId: account.id,
      onError,
      onInfo,
      onSuccess
    })
    return null
  }
  act(() => {
    mounted.push(create(createElement(Harness)))
  })
  return { hook, onError, onSuccess }
}

describe('useBitcoinContentHandler', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useTransactionBuilderStore.getState().clearAllData()
    useWifSweepDraftStore.getState().clearDraft()
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it.each(['%ZZ', '50%25%20off', '%E0%A4%A'])(
    'sends to the uri address when the label is %s',
    async (label) => {
      const { hook, onError } = renderHandler(makeAccount(1_000_000))
      await act(async () => {
        await hook.current?.handleContentScanned(
          uriContent(`${ADDRESS}?amount=0.001&label=${label}`)
        )
      })
      const { outputs } = useTransactionBuilderStore.getState()
      expect(onError).not.toHaveBeenCalled()
      expect(outputs).toHaveLength(1)
      expect(outputs[0]).toMatchObject({ amount: 100_000, to: ADDRESS })
    }
  )

  it('opens a signed transaction ready to broadcast', async () => {
    const { hook, onError } = renderHandler(makeAccount(1_000_000))
    const content = rawTransactionContent([new Uint8Array(64)])
    await act(async () => {
      await hook.current?.handleContentScanned(content)
    })
    expect(onError).not.toHaveBeenCalled()
    expect(useTransactionBuilderStore.getState()).toMatchObject({
      accountId: 'acc-1',
      signedTx: content.cleaned
    })
    expect(mockNavigate).toHaveBeenCalledWith({
      params: { id: 'acc-1' },
      pathname: '/signer/bitcoin/account/[id]/signAndSend/signTransaction'
    })
  })

  it('drops the old draft of the account and keeps the one of another', async () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId('acc-1')
    store.addOutput({ amount: 7000, label: 'old', to: ADDRESS })
    store.setSignedTx('old-tx', 'old-psbt')
    store.setAccountId('acc-2')
    store.addOutput({ amount: 9000, label: 'other', to: ADDRESS })

    const { hook } = renderHandler(makeAccount(1_000_000))
    const content = rawTransactionContent([new Uint8Array(64)])
    await act(async () => {
      await hook.current?.handleContentScanned(content)
    })

    const { drafts, outputs, signedPsbtBase64, signedTx } =
      useTransactionBuilderStore.getState()
    expect(signedTx).toBe(content.cleaned)
    expect(signedPsbtBase64).toBeUndefined()
    expect(outputs).toHaveLength(0)
    expect(drafts['acc-2'].outputs).toHaveLength(1)
  })

  it('refuses a raw transaction without signatures', async () => {
    const { hook, onError } = renderHandler(makeAccount(1_000_000))
    await act(async () => {
      await hook.current?.handleContentScanned(rawTransactionContent([]))
    })
    expect(onError).toHaveBeenCalledWith(t('transaction.preview.unsignedPsbt'))
    expect(useTransactionBuilderStore.getState().signedTx).toBeUndefined()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('tells the user when a bitcoin uri holds no usable address', async () => {
    const { hook, onError } = renderHandler(makeAccount(1_000_000))
    await act(async () => {
      await hook.current?.handleContentScanned(
        uriContent('bitcoin:notanaddress?amount=0.001')
      )
    })
    expect(onError).toHaveBeenCalledWith(
      t('transaction.error.noValidAddressFound')
    )
    expect(useTransactionBuilderStore.getState().outputs).toHaveLength(0)
  })

  describe('a payjoin uri asking for more than the balance', () => {
    const PAYJOIN_URI = `${ADDRESS}?amount=0.001&pj=https://payjo.in/mb`

    async function answerBalancePrompt(choice: 'cancel' | 'without_amount') {
      const { hook, onSuccess } = renderHandler(makeAccount(1000))
      const pendingScans: Promise<void>[] = []
      await act(async () => {
        const scan = hook.current?.handleContentScanned(uriContent(PAYJOIN_URI))
        if (scan) {
          pendingScans.push(scan)
        }
      })
      expect(hook.current?.uriExceedsBalanceModal).toMatchObject({
        requestedAmountSats: 100_000
      })
      await act(async () => {
        hook.current?.resolveUriExceedsBalancePrompt(choice)
        await Promise.all(pendingScans)
      })
      return { onSuccess }
    }

    it('says nothing about payjoin when the user cancels', async () => {
      const { onSuccess } = await answerBalancePrompt('cancel')
      const { outputs, payjoinUri } = useTransactionBuilderStore.getState()
      expect(onSuccess).not.toHaveBeenCalled()
      expect(outputs).toHaveLength(0)
      expect(payjoinUri).toBeUndefined()
    })

    it('announces the payjoin when the user goes on without the amount', async () => {
      const { onSuccess } = await answerBalancePrompt('without_amount')
      expect(onSuccess).toHaveBeenCalledWith(
        t('transaction.build.payjoin.uriDetected')
      )
      expect(useTransactionBuilderStore.getState().payjoinUri).toBe(
        `bitcoin:${PAYJOIN_URI}`
      )
    })
  })

  describe('scanned private keys (WIF and BIP38)', () => {
    const WIF = 'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617'
    const BIP38 = '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg'

    it('opens the prompt and routes to sweep with active account when chosen', async () => {
      const { hook } = renderHandler(makeAccount(100_000))
      await act(async () => {
        await hook.current?.handleContentScanned({
          cleaned: WIF,
          isValid: true,
          raw: WIF,
          type: 'bitcoin_wif'
        })
      })
      expect(hook.current?.scannedPrivateKeyModalVisible).toBe(true)

      act(() => {
        hook.current?.resolveScannedPrivateKeyPrompt('sweep')
      })
      expect(hook.current?.scannedPrivateKeyModalVisible).toBe(false)
      expect(useWifSweepDraftStore.getState()).toMatchObject({
        destinationAccountId: 'acc-1',
        rawKey: WIF
      })
      expect(mockNavigate).toHaveBeenCalledWith('/signer/bitcoin/sweep')
    })

    it('routes BIP38 to new WIF account import without destination when import is chosen', async () => {
      const { hook } = renderHandler(makeAccount(100_000))
      await act(async () => {
        await hook.current?.handleContentScanned({
          cleaned: BIP38,
          isValid: true,
          raw: BIP38,
          type: 'bitcoin_bip38'
        })
      })
      expect(hook.current?.scannedPrivateKeyModalVisible).toBe(true)

      act(() => {
        hook.current?.resolveScannedPrivateKeyPrompt('import')
      })
      expect(useWifSweepDraftStore.getState()).toMatchObject({
        destinationAccountId: null,
        rawKey: BIP38
      })
      expect(mockNavigate).toHaveBeenCalledWith(
        '/signer/bitcoin/account/add/import/wif/0'
      )
    })
  })
})
