import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as bitcoinjs from 'bitcoinjs-lib'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useNostrSignFlow } from '@/hooks/useNostrSignFlow'
import { useAccountsStore } from '@/store/accounts'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'

const mockReplace = jest.fn()

jest.mock<Record<string, unknown>>('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace })
}))

const ACCOUNT_ID = 'acc-1'
const FINGERPRINT = 'aaaaaaaa'
const INPUT_VALUE = 100_000
const OUTPUT_VALUE = 90_000
const PUBKEY = Buffer.from(
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
  'hex'
)

function buildSharedPsbt() {
  const script =
    bitcoinjs.payments.p2wpkh({ pubkey: PUBKEY }).output ?? Buffer.alloc(0)
  const psbt = new bitcoinjs.Psbt()
  psbt.addInput({
    bip32Derivation: [
      {
        masterFingerprint: Buffer.from(FINGERPRINT, 'hex'),
        path: "m/84'/0'/0'/0/0",
        pubkey: PUBKEY
      }
    ],
    hash: Buffer.alloc(32, 0x11),
    index: 0,
    witnessUtxo: { script, value: BigInt(INPUT_VALUE) }
  })
  psbt.addOutput({ script, value: BigInt(OUTPUT_VALUE) })
  return psbt.toBase64()
}

const account = {
  addresses: [],
  id: ACCOUNT_ID,
  keys: [{ fingerprint: FINGERPRINT, index: 0, iv: '', secret: '' }],
  keysRequired: 1,
  labels: {},
  name: 'Test',
  network: 'bitcoin',
  policyType: 'singlesig',
  transactions: [],
  utxos: []
} as unknown as Account

const mounted: ReactTestRenderer[] = []

function renderSignFlow() {
  const hook: { current: ReturnType<typeof useNostrSignFlow> | null } = {
    current: null
  }
  function Harness() {
    hook.current = useNostrSignFlow()
    return null
  }
  // No garbage collection timer that keeps Jest from exiting.
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } }
  })
  act(() => {
    mounted.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  return hook
}

describe('useNostrSignFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useTransactionBuilderStore.getState().clearAllData()
    useAccountsStore.setState({ accounts: [account] })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('keeps the shared transaction when the sign flow opens the account', async () => {
    const hook = renderSignFlow()

    await act(async () => {
      hook.current?.openMessageSignFlow(buildSharedPsbt())
      await new Promise(setImmediate)
    })

    expect(mockReplace).toHaveBeenCalledWith(
      `/signer/bitcoin/account/${ACCOUNT_ID}/signAndSend/previewTransaction`
    )
    // The sign flow's layout does this when it mounts.
    useTransactionBuilderStore.getState().setAccountId(ACCOUNT_ID)

    const { accountId, inputs, isPsbtPrebuilt, outputs, psbt } =
      useTransactionBuilderStore.getState()
    expect(accountId).toBe(ACCOUNT_ID)
    expect(inputs.size).toBe(1)
    expect(outputs.map((output) => output.amount)).toStrictEqual([OUTPUT_VALUE])
    expect(psbt).toBeDefined()
    // The preview builds a new transaction unless the PSBT is marked prebuilt.
    expect(isPsbtPrebuilt).toBe(true)
  })

  it("leaves another account's draft alone", async () => {
    const builder = useTransactionBuilderStore.getState()
    builder.setAccountId('acc-2')
    builder.addOutput({ amount: 5000, label: '', to: 'bc1qother' })
    const hook = renderSignFlow()

    await act(async () => {
      hook.current?.openMessageSignFlow(buildSharedPsbt())
      await new Promise(setImmediate)
    })
    useTransactionBuilderStore.getState().setAccountId('acc-2')

    const { outputs } = useTransactionBuilderStore.getState()
    expect(outputs.map((output) => output.amount)).toStrictEqual([5000])
  })
})
