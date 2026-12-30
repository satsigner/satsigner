import { required } from '@/tests/utils/required'
import type { Account } from '@/types/models/Account'
import type { Transaction } from '@/types/models/Transaction'
import {
  annotateTransactionsWithWalletOwnership,
  getTransactionRunningBalances,
  getWalletTransactionEffect,
  MAX_OWNERSHIP_ADDRESS_SCAN,
  ownershipScanLimit
} from '@/utils/walletOwnership'

function makeAddress(
  address: string,
  keychain: 'internal' | 'external' = 'internal'
): Account['addresses'][number] {
  return {
    address,
    keychain,
    label: '',
    summary: {
      balance: 0,
      satsInMempool: 0,
      transactions: 0,
      utxos: 0
    },
    transactions: [],
    utxos: []
  }
}

function makeTx(
  overrides: Partial<Transaction> & {
    id?: string
    vout: Transaction['vout']
  }
): Transaction {
  return {
    id: 'tx1',
    lockTimeEnabled: false,
    prices: {},
    received: 0,
    sent: 100_000,
    type: 'send',
    vin: [],
    ...overrides
  }
}

const OWN_ADDRESSES = [makeAddress('bc1qdecoy'), makeAddress('bc1qchange')]

describe('annotateTransactionsWithWalletOwnership', () => {
  it('tags internal outputs as change and fixes received for BDK-style sent', () => {
    const annotated = annotateTransactionsWithWalletOwnership(
      [
        makeTx({
          fee: 1000,
          received: 10_000,
          sent: 100_000,
          vout: [
            { address: 'bc1qpay', script: '', value: 40_000 },
            { address: 'bc1qdecoy', script: '', value: 40_000 },
            { address: 'bc1qchange', script: '', value: 19_000 }
          ]
        })
      ],
      OWN_ADDRESSES
    )

    expect(annotated[0]?.received).toBe(59_000)
    expect(annotated[0]?.sent).toBe(100_000)
    expect(annotated[0]?.vout[1]?.kind).toBe('change')
    expect(annotated[0]?.vout[2]?.kind).toBe('change')
    expect(annotated[0]?.vout[0]?.kind).toBeUndefined()
  })

  it('tolerates addressless OP_RETURN outputs without throwing', () => {
    const annotated = annotateTransactionsWithWalletOwnership(
      [
        makeTx({
          fee: 500,
          received: 9500,
          sent: 10_000,
          vout: [
            {
              address: undefined as unknown as string,
              script: '',
              value: 0
            },
            { address: 'bc1qchange', script: '', value: 9500 }
          ]
        })
      ],
      OWN_ADDRESSES
    )

    expect(annotated[0]?.vout[1]?.kind).toBe('change')
    expect(annotated[0]?.received).toBe(9500)
  })

  it('reconstructs Core-style net payment sent so delta is payment + fee', () => {
    const annotated = annotateTransactionsWithWalletOwnership(
      [
        makeTx({
          fee: 1000,
          // Core listtransactions: sent ≈ external payment only
          received: 19_000,
          sent: 40_000,
          vout: [
            { address: 'bc1qpay', script: '', value: 40_000 },
            { address: 'bc1qdecoy', script: '', value: 40_000 },
            { address: 'bc1qchange', script: '', value: 19_000 }
          ]
        })
      ],
      OWN_ADDRESSES
    )

    expect(annotated[0]?.received).toBe(59_000)
    expect(annotated[0]?.sent).toBe(100_000)
    // Card amount = sent - received = payment + fee
    expect(annotated[0].sent - annotated[0].received).toBe(41_000)
  })

  it('does not inflate sent for coinjoin-like txs with large external outputs', () => {
    const annotated = annotateTransactionsWithWalletOwnership(
      [
        makeTx({
          fee: 1000,
          received: 90_000,
          sent: 100_000,
          vout: [
            { address: 'bc1qother1', script: '', value: 500_000 },
            { address: 'bc1qother2', script: '', value: 409_000 },
            { address: 'bc1qchange', script: '', value: 90_000 }
          ]
        })
      ],
      [makeAddress('bc1qchange')]
    )

    expect(annotated[0]?.received).toBe(90_000)
    expect(annotated[0]?.sent).toBe(100_000)
  })

  it('treats receive Payjoin as net-positive from own inputs/outputs only', () => {
    const funding = makeTx({
      id: 'funding',
      received: 2500,
      sent: 0,
      type: 'receive',
      vout: [{ address: 'bc1qchange', script: '', value: 2500 }]
    })
    const payjoin = makeTx({
      fee: 868,
      id: 'payjoin',
      received: 4500,
      sent: 180_207,
      type: 'send',
      vin: [
        {
          previousOutput: { txid: 'funding', vout: 0 },
          value: 2500
        },
        {
          previousOutput: { txid: 'counterparty', vout: 1 },
          value: 177_707
        }
      ],
      vout: [
        { address: 'bc1qchange', script: '', value: 4500 },
        { address: 'bc1qpay', script: '', value: 174_839 }
      ]
    })

    const annotated = annotateTransactionsWithWalletOwnership(
      [funding, payjoin],
      [makeAddress('bc1qchange')]
    )
    const pj = annotated.find((tx) => tx.id === 'payjoin')

    expect(pj?.type).toBe('receive')
    expect(pj?.sent).toBe(2500)
    expect(pj?.received).toBe(4500)
    expect(getWalletTransactionEffect(required(pj)).amount).toBe(2000)
    expect(getWalletTransactionEffect(required(pj)).type).toBe('receive')
  })

  it('classifies receive Payjoin before vin values are hydrated from the network', () => {
    // BDK sync stores previousOutput refs but omits input.value until the
    // transaction detail screen calls getTransactionInputValues.
    const funding = makeTx({
      id: 'funding',
      received: 2500,
      sent: 0,
      type: 'receive',
      vout: [{ address: 'bc1qchange', script: '', value: 2500 }]
    })
    const payjoin = makeTx({
      fee: 868,
      id: 'payjoin',
      received: 4500,
      sent: 180_207,
      type: 'send',
      vin: [
        {
          previousOutput: { txid: 'funding', vout: 0 }
        },
        {
          previousOutput: { txid: 'counterparty', vout: 1 }
        }
      ],
      vout: [
        { address: 'bc1qchange', script: '', value: 4500 },
        { address: 'bc1qpay', script: '', value: 174_839 }
      ]
    })

    const annotated = annotateTransactionsWithWalletOwnership(
      [funding, payjoin],
      [makeAddress('bc1qchange')]
    )
    const pj = annotated.find((tx) => tx.id === 'payjoin')

    expect(pj?.type).toBe('receive')
    expect(pj?.sent).toBe(2500)
    expect(pj?.received).toBe(4500)
    expect(getWalletTransactionEffect(required(pj)).amount).toBe(2000)
    expect(getWalletTransactionEffect(required(pj)).type).toBe('receive')
  })
})

describe('getTransactionRunningBalances', () => {
  it('accumulates chronologically regardless of input order', () => {
    const receive = makeTx({
      id: 'recv',
      received: 100_000,
      sent: 0,
      timestamp: new Date('2024-01-01'),
      type: 'receive',
      vout: [{ address: 'bc1qchange', script: '', value: 100_000 }]
    })
    const send = makeTx({
      fee: 1000,
      id: 'send',
      received: 19_000,
      sent: 40_000,
      timestamp: new Date('2024-01-02'),
      vout: [
        { address: 'bc1qpay', script: '', value: 40_000 },
        { address: 'bc1qdecoy', script: '', value: 40_000 },
        { address: 'bc1qchange', script: '', value: 19_000 }
      ]
    })

    const annotated = annotateTransactionsWithWalletOwnership(
      [send, receive],
      OWN_ADDRESSES
    )
    const balances = getTransactionRunningBalances(annotated)

    expect(balances.get('recv')).toBe(100_000)
    // 100_000 - (100_000 - 59_000) = 59_000 after stonewall send
    expect(balances.get('send')).toBe(59_000)
  })

  it('accumulates a same-block spend after the transaction it spends', () => {
    const blockTime = new Date('2024-01-03')
    const parent = makeTx({
      id: 'fcdc',
      received: 0,
      sent: 868,
      timestamp: blockTime,
      vout: []
    })
    const child = makeTx({
      id: '5f2d',
      received: 0,
      sent: 868,
      timestamp: blockTime,
      vin: [
        {
          previousOutput: { txid: 'fcdc', vout: 1 },
          scriptSig: '',
          sequence: 0,
          witness: []
        }
      ],
      vout: []
    })
    const funding = makeTx({
      id: 'funding',
      received: 574_331,
      sent: 0,
      timestamp: new Date('2024-01-01'),
      vout: []
    })

    const balances = getTransactionRunningBalances([child, parent, funding])

    expect(balances.get('fcdc')).toBe(573_463)
    expect(balances.get('5f2d')).toBe(572_595)
  })
})

describe('ownershipScanLimit', () => {
  it('keeps the 999 peek when Core has no higher index', () => {
    expect(ownershipScanLimit(-1)).toBe(MAX_OWNERSHIP_ADDRESS_SCAN)
  })

  it('extends past 999 when Core range is higher', () => {
    expect(ownershipScanLimit(1500)).toBe(1501)
  })
})
