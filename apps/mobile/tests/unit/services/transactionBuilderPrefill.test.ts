import {
  prefillSendFromAccount,
  startUtxoSpend
} from '@/services/transactionBuilderPrefill'
import { useBlockchainStore } from '@/store/blockchain'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'

jest.mock<typeof import('@/utils/contentProcessor')>(
  '@/utils/contentProcessor',
  () => ({
    autoSelectUtxos: jest.fn()
  })
)

const ACCOUNT_ID = 'wallet-1'
const OTHER_ACCOUNT_ID = 'wallet-2'
const ADDRESS = 'tb1qzyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3t3jqk5'
const AMOUNT_SATS = 25_000
const SPENT_UTXO: Utxo = {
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

function signetAccount(): Account {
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
    utxos: []
  }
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
    useTransactionBuilderStore.getState().clearTransaction()
    useTransactionBuilderStore.setState({ drafts: {} })
  })

  it('spends the UTXO after the builder was cleared by a discard', () => {
    startUtxoSpend(signetAccount(), SPENT_UTXO)

    const state = useTransactionBuilderStore.getState()
    expect(state.accountId).toBe(ACCOUNT_ID)
    expect(state.getInputs()).toStrictEqual([SPENT_UTXO])
    expect(state.outputs).toHaveLength(0)
  })

  it('keeps the UTXO out of the draft of the account the builder held', () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(OTHER_ACCOUNT_ID)
    store.addInput(DRAFT_UTXO)

    startUtxoSpend(signetAccount(), SPENT_UTXO)

    const state = useTransactionBuilderStore.getState()
    expect(state.accountId).toBe(ACCOUNT_ID)
    expect(state.getInputs()).toStrictEqual([SPENT_UTXO])
    expect(
      Object.values(state.drafts[OTHER_ACCOUNT_ID]?.inputs ?? {})
    ).toStrictEqual([DRAFT_UTXO])
  })

  it('replaces the unfinished draft of the account with the UTXO alone', () => {
    const store = useTransactionBuilderStore.getState()
    store.setAccountId(ACCOUNT_ID)
    store.addInput(DRAFT_UTXO)
    store.addOutput({ amount: AMOUNT_SATS, to: ADDRESS })

    startUtxoSpend(signetAccount(), SPENT_UTXO)

    const state = useTransactionBuilderStore.getState()
    expect(state.getInputs()).toStrictEqual([SPENT_UTXO])
    expect(state.outputs).toHaveLength(0)
    expect(Object.values(state.drafts[ACCOUNT_ID]?.inputs ?? {})).toStrictEqual(
      [SPENT_UTXO]
    )
  })
})
