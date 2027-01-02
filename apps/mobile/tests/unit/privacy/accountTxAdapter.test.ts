import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import { toAnalysisTx } from '@/utils/privacy/adapters/accountTxAdapter'
import { analyzeTransaction } from '@/utils/privacy/analyzeTransaction'

const PARENT_TXID =
  '1111111111111111111111111111111111111111111111111111111111111111'
const SEND_TXID =
  '2222222222222222222222222222222222222222222222222222222222222222'

const OWN_CHANGE_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const RECIPIENT_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'

function makeUtxo(overrides: Partial<Utxo> = {}): Utxo {
  return {
    addressTo: OWN_CHANGE_ADDRESS,
    keychain: 'internal',
    txid: PARENT_TXID,
    value: 100_000,
    vout: 0,
    ...overrides
  }
}

function makeParentTransaction(): Transaction {
  return {
    id: PARENT_TXID,
    lockTimeEnabled: false,
    prices: {},
    received: 100_000,
    sent: 0,
    timestamp: new Date('2024-01-01T00:00:00.000Z'),
    type: 'receive',
    vin: [],
    vout: [
      {
        address: OWN_CHANGE_ADDRESS,
        label: '',
        script: '',
        value: 100_000
      }
    ]
  }
}

function makeSendTransaction(): Transaction {
  return {
    blockHeight: 800_000,
    fee: 1500,
    id: SEND_TXID,
    lockTime: 0,
    lockTimeEnabled: false,
    prices: {},
    received: 0,
    sent: 40_000,
    size: 200,
    timestamp: new Date('2024-01-02T00:00:00.000Z'),
    type: 'send',
    version: 2,
    vin: [
      {
        label: '',
        previousOutput: { txid: PARENT_TXID, vout: 0 },
        scriptSig: '',
        sequence: 0xff_ff_ff_fd,
        witness: []
      }
    ],
    vout: [
      {
        address: RECIPIENT_ADDRESS,
        label: '',
        script: '',
        value: 58_500
      }
    ],
    vsize: 200,
    weight: 800
  }
}

describe('toAnalysisTx', () => {
  it('maps the Satsigner transaction fields', () => {
    const analysisTx = toAnalysisTx(makeSendTransaction())

    expect(analysisTx.txid).toBe(SEND_TXID)
    expect(analysisTx.fee).toBe(1500)
    expect(analysisTx.weight).toBe(800)
    expect(analysisTx.locktime).toBe(0)
    expect(analysisTx.status.confirmed).toBe(true)
    expect(analysisTx.status.block_height).toBe(800_000)
    expect(analysisTx.status.block_time).toBe(1_704_153_600)
    expect(analysisTx.vout[0].scriptpubkey_address).toBe(RECIPIENT_ADDRESS)
    expect(analysisTx.vout[0].scriptpubkey_type).toBe('v0_p2wpkh')
  })

  it('resolves input prevouts from the account transactions', () => {
    const analysisTx = toAnalysisTx(makeSendTransaction(), {
      transactions: [makeParentTransaction(), makeSendTransaction()]
    })

    expect(analysisTx.vin[0].prevout?.value).toBe(100_000)
    expect(analysisTx.vin[0].prevout?.scriptpubkey_address).toBe(
      OWN_CHANGE_ADDRESS
    )
  })

  it('falls back to the account utxos when the parent tx is unknown', () => {
    const analysisTx = toAnalysisTx(makeSendTransaction(), {
      utxos: [makeUtxo()]
    })

    expect(analysisTx.vin[0].prevout?.value).toBe(100_000)
  })

  it('marks an unresolvable prevout as unknown', () => {
    const analysisTx = toAnalysisTx(makeSendTransaction())

    expect(analysisTx.vin[0].prevout).toBeNull()
  })

  it('marks the locktime as absent when it is disabled', () => {
    const transaction = {
      ...makeSendTransaction(),
      lockTime: 700_000,
      lockTimeEnabled: false
    }

    expect(toAnalysisTx(transaction).locktime).toBe(0)
  })

  it('keeps an enabled locktime', () => {
    const transaction = {
      ...makeSendTransaction(),
      lockTime: 700_000,
      lockTimeEnabled: true
    }

    expect(toAnalysisTx(transaction).locktime).toBe(700_000)
  })

  it('detects an OP_RETURN output script', () => {
    const transaction = makeSendTransaction()
    transaction.vout[0].address = ''
    transaction.vout[0].script = [0x6a, 0x04, 0xde, 0xad, 0xbe, 0xef]

    const analysisTx = toAnalysisTx(transaction)

    expect(analysisTx.vout[0].scriptpubkey_type).toBe('op_return')
    expect(analysisTx.vout[0].scriptpubkey_address).toBeUndefined()
  })
})

describe('analyzeTransaction on an account transaction', () => {
  it('scores a plain send with a single input and a change-less output', () => {
    const analysisTx = toAnalysisTx(makeSendTransaction(), {
      transactions: [makeParentTransaction(), makeSendTransaction()]
    })

    const result = analyzeTransaction(analysisTx)

    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.findings.length).toBeGreaterThan(0)
  })
})
