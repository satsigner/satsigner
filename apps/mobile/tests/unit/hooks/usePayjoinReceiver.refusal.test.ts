import { createElement } from 'react'
import { __resetPayjoinMock } from 'react-native-payjoin'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { finalizeReceiverPayjoin, pollReceiverSession } from '@/api/payjoin'
import { usePayjoinReceiver } from '@/hooks/usePayjoinReceiver'
import { usePayjoinSessionsStore } from '@/store/payjoinSessions'
import type { Account } from '@/types/models/Account'
import type { Utxo } from '@/types/models/Utxo'

jest.mock<typeof import('@/api/ark')>('@/api/ark', () => ({
  boardArkPsbt: jest.fn(),
  getArkBoardFundingAddress: jest.fn()
}))

jest.mock<typeof import('@/api/payjoin')>('@/api/payjoin', () => ({
  ...jest.requireActual<typeof import('@/api/payjoin')>('@/api/payjoin'),
  finalizeReceiverPayjoin: jest.fn(),
  pollReceiverSession: jest.fn()
}))

const REFUSAL =
  'ReceiverPersistedError.Storage: Protocol error: The receiver rejected the original PSBT.'
const ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
const TXID = 'aa'.repeat(32)
const MAX_SETTLE_ROUNDS = 20

const utxo: Utxo = {
  keychain: 'external',
  txid: TXID,
  value: 50_000,
  vout: 0
}

const account: Account = {
  addresses: [],
  createdAt: new Date(0),
  id: 'account1',
  keyCount: 1,
  keys: [],
  keysRequired: 1,
  labels: {},
  name: 'account1',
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
  syncStatus: 'unsynced',
  transactions: [
    {
      blockHeight: 1,
      id: TXID,
      lockTimeEnabled: false,
      prices: {},
      received: 50_000,
      sent: 0,
      type: 'receive',
      vin: [],
      vout: []
    }
  ],
  utxos: [utxo]
}

type Receiver = ReturnType<typeof usePayjoinReceiver>

async function settleUntil(
  done: () => boolean,
  roundsLeft = MAX_SETTLE_ROUNDS
): Promise<void> {
  if (done() || roundsLeft === 0) {
    return
  }
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  })
  return settleUntil(done, roundsLeft - 1)
}

const mounted: ReactTestRenderer[] = []

describe('usePayjoinReceiver', () => {
  afterEach(async () => {
    await act(async () => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('ends a receive whose proposal the library refuses', async () => {
    __resetPayjoinMock()
    usePayjoinSessionsStore.getState().clearAll()
    // A second attempt never settles, so a retry fails the test and cannot loop.
    jest
      .mocked(finalizeReceiverPayjoin)
      .mockRejectedValueOnce(new Error(REFUSAL))
      .mockReturnValue(Promise.race([]))
    jest
      .mocked(pollReceiverSession)
      .mockImplementation(({ session }) =>
        Promise.resolve({
          session: { ...session, status: 'proposal_received' }
        })
      )
    const receiver: { current: Receiver | null } = { current: null }
    function Harness() {
      receiver.current = usePayjoinReceiver({
        account,
        accountId: account.id,
        address: ADDRESS,
        network: 'signet',
        utxos: [utxo]
      })
      return null
    }

    await act(async () => {
      mounted.push(create(createElement(Harness)))
    })
    await settleUntil(() => receiver.current?.session?.status === 'error')

    expect(receiver.current?.session).toMatchObject({
      error: REFUSAL,
      nativeState: undefined,
      status: 'error'
    })
    expect(receiver.current?.negotiating).toBe(false)
    expect(finalizeReceiverPayjoin).toHaveBeenCalledTimes(1)
  })
})
