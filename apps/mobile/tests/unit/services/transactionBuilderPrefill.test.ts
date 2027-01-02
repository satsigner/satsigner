import {
  prefillSendFromAccount,
  startUtxoSpend
} from '@/services/transactionBuilderPrefill'
import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'
import { getUtxoOutpoint } from '@/utils/outpoint'

jest.mock<typeof import('@/utils/contentProcessor')>(
  '@/utils/contentProcessor',
  () => ({
    ...jest.requireActual<typeof import('@/utils/contentProcessor')>(
      '@/utils/contentProcessor'
    ),
    autoSelectUtxos: jest.fn()
  })
)

const ACCOUNT_ID = 'wallet-1'
const OTHER_ACCOUNT_ID = 'wallet-2'
const ADDRESS = 'tb1qzyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3t3jqk5'
const AMOUNT_SATS = 25_000
const NEXT_BLOCK_FEE = 7
const TAPPED_UTXO: Utxo = {
  keychain: 'external',
  txid: 'aa'.repeat(32),
  value: 152_628,
  vout: 0
}
const DRAFT_UTXO: Utxo = {
  keychain: 'internal',
  txid: 'bb'.repeat(32),
  value: 50_000,
  vout: 1
}

function signetAccount(overrides: Partial<Account> = {}): Account {
  return {
    addresses: [],
    createdAt: new Date(0),
    displayIndex: 0,
    id: ACCOUNT_ID,
    keyCount: 1,
    keys: [{ creationType: 'importExtendedPub', index: 0, iv: '', secret: '' }],
    keysRequired: 1,
    labels: {},
    name: 'Savings',
    network: 'signet',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(0),
      relays: [],
      syncStart: new Date(0),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: [],
    ...overrides
  }
}

function accountHolding(...utxos: Utxo[]): Account {
  return signetAccount({ utxos })
}

describe('prefillSendFromAccount', () => {
  beforeEach(() => {
    useBlockchainStore.getState().setSelectedNetwork('bitcoin')
    useTransactionBuilderStore.getState().clearTransaction()
  })

  it('switches the selected network to the funding account network', () => {
    prefillSendFromAccount({
      account: signetAccount(),
      address: ADDRESS,
      amountSats: AMOUNT_SATS,
      feeRateSatPerVb: 2,
      label: 'Board'
    })

    expect(useBlockchainStore.getState().selectedNetwork).toBe('signet')
    expect(useTransactionBuilderStore.getState().accountId).toBe(ACCOUNT_ID)
  })
})

describe('startUtxoSpend', () => {
  beforeEach(() => {
    useBlockchainStore.getState().setSelectedNetwork('signet')
    useBlockchainStore.setState({ nextBlockFee: null })
    useTransactionBuilderStore.getState().clearTransaction()
    useTransactionBuilderStore.setState({ drafts: {} })
  })

  it('starts the draft at the recommended fee rate', () => {
    useBlockchainStore.getState().setNextBlockFee(NEXT_BLOCK_FEE)

    startUtxoSpend(accountHolding(TAPPED_UTXO), TAPPED_UTXO)

    expect(useTransactionBuilderStore.getState().feeRate).toBe(NEXT_BLOCK_FEE)
  })

  it('falls back to 1 sat/vB when no fee estimate is available', () => {
    startUtxoSpend(accountHolding(TAPPED_UTXO), TAPPED_UTXO)

    expect(useTransactionBuilderStore.getState().feeRate).toBe(1)
  })

  it('never carries the fee rate of another network', () => {
    useBlockchainStore.getState().setSelectedNetwork('bitcoin')
    useBlockchainStore.getState().setNextBlockFee(NEXT_BLOCK_FEE)

    startUtxoSpend(accountHolding(TAPPED_UTXO), TAPPED_UTXO)

    expect(useTransactionBuilderStore.getState().feeRate).toBe(1)
  })

  it('keeps the UTXO when the send flow focuses after a discard', () => {
    const started = startUtxoSpend(accountHolding(TAPPED_UTXO), TAPPED_UTXO)
    // The signAndSend layout calls setAccountId when it gains focus.
    useTransactionBuilderStore.getState().setAccountId(ACCOUNT_ID)

    const state = useTransactionBuilderStore.getState()
    expect(started).toBe(true)
    expect(state.accountId).toBe(ACCOUNT_ID)
    expect(state.getInputs()).toStrictEqual([TAPPED_UTXO])
    expect(state.outputs).toHaveLength(0)
  })

  it('keeps the UTXO out of the draft of the account the builder held', () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(OTHER_ACCOUNT_ID)
    store.addInput(DRAFT_UTXO)

    startUtxoSpend(accountHolding(TAPPED_UTXO), TAPPED_UTXO)

    const state = useTransactionBuilderStore.getState()
    expect(state.accountId).toBe(ACCOUNT_ID)
    expect(state.getInputs()).toStrictEqual([TAPPED_UTXO])
    expect(
      Object.values(state.drafts[OTHER_ACCOUNT_ID]?.inputs ?? {})
    ).toStrictEqual([DRAFT_UTXO])
  })

  it('replaces the unfinished draft of the account with the UTXO alone', () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(ACCOUNT_ID)
    store.addInput(DRAFT_UTXO)
    store.addOutput({ amount: AMOUNT_SATS, to: ADDRESS })

    startUtxoSpend(accountHolding(TAPPED_UTXO, DRAFT_UTXO), TAPPED_UTXO)

    const state = useTransactionBuilderStore.getState()
    expect(state.getInputs()).toStrictEqual([TAPPED_UTXO])
    expect(state.outputs).toHaveLength(0)
    expect(Object.values(state.drafts[ACCOUNT_ID]?.inputs ?? {})).toStrictEqual(
      [TAPPED_UTXO]
    )
  })

  it('refuses a UTXO excluded from selection and keeps the draft', () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(ACCOUNT_ID)
    store.addInput(DRAFT_UTXO)
    const account = signetAccount({
      excludedUtxoOutpoints: [getUtxoOutpoint(TAPPED_UTXO)],
      utxos: [TAPPED_UTXO, DRAFT_UTXO]
    })

    expect(startUtxoSpend(account, TAPPED_UTXO)).toBe(false)
    expect(useTransactionBuilderStore.getState().getInputs()).toStrictEqual([
      DRAFT_UTXO
    ])
  })

  it('refuses an output the account no longer holds', () => {
    expect(startUtxoSpend(accountHolding(DRAFT_UTXO), TAPPED_UTXO)).toBe(false)
    expect(useTransactionBuilderStore.getState().accountId).toBeUndefined()
  })
})
