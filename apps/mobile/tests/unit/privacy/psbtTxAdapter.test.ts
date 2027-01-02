import * as bitcoinjs from 'bitcoinjs-lib'

import { toAnalysisPsbtTx } from '@/utils/privacy/adapters/psbtTxAdapter'
import { checkPayjoinProposalPrivacy } from '@/utils/privacy/payjoinProposal'

const SENDER_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
const RECIPIENT_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const RECEIVER_ADDRESS = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const SENDER_TXID =
  '1111111111111111111111111111111111111111111111111111111111111111'

function outputScript(address: string) {
  return Buffer.from(bitcoinjs.address.toOutputScript(address))
}

function makeProposalBase64(options: { receiverInput: boolean } = {}) {
  const psbt = new bitcoinjs.Psbt()

  psbt.addInput({
    hash: SENDER_TXID,
    index: 0,
    sequence: 0xff_ff_ff_fd,
    witnessUtxo: {
      script: outputScript(SENDER_ADDRESS),
      value: 100_000n
    }
  })

  if (options.receiverInput) {
    psbt.addInput({
      hash: '2'.repeat(64),
      index: 0,
      sequence: 0xff_ff_ff_fd,
      witnessUtxo: {
        script: outputScript(RECEIVER_ADDRESS),
        value: 50_000n
      }
    })
  }

  psbt.addOutput({ address: RECIPIENT_ADDRESS, value: 60_000n })
  psbt.addOutput({ address: SENDER_ADDRESS, value: 38_000n })

  return psbt.toBase64()
}

describe('toAnalysisPsbtTx', () => {
  it('maps the proposal inputs and outputs', () => {
    const tx = toAnalysisPsbtTx(makeProposalBase64({ receiverInput: true }))

    expect(tx).not.toBeNull()
    expect(tx?.vin).toHaveLength(2)
    expect(tx?.vout).toHaveLength(2)
    expect(tx?.vin[0].txid).toBe(SENDER_TXID)
    expect(tx?.vin[0].prevout?.value).toBe(100_000)
    expect(tx?.vin[0].prevout?.scriptpubkey_address).toBe(SENDER_ADDRESS)
    expect(tx?.vout[0].scriptpubkey_address).toBe(RECIPIENT_ADDRESS)
    expect(tx?.vout[0].scriptpubkey_type).toBe('v0_p2wpkh')
  })

  it('derives the fee from the known prevouts', () => {
    const tx = toAnalysisPsbtTx(makeProposalBase64({ receiverInput: false }))

    expect(tx?.fee).toBe(2000)
  })

  it('marks the input sequence it signals', () => {
    const tx = toAnalysisPsbtTx(makeProposalBase64())

    expect(tx?.vin[0].sequence).toBe(0xff_ff_ff_fd)
  })

  it('returns null for data that is not a PSBT', () => {
    expect(toAnalysisPsbtTx('not-a-psbt')).toBeNull()
  })
})

describe('checkPayjoinProposalPrivacy', () => {
  it('scores the proposal and reports what it reveals', () => {
    const result = checkPayjoinProposalPrivacy({
      psbtBase64: makeProposalBase64({ receiverInput: true })
    })

    expect(result).not.toBeNull()
    expect(result?.score).toBeGreaterThanOrEqual(0)
    expect(result?.score).toBeLessThanOrEqual(100)
    expect(result?.findings.length).toBeGreaterThan(0)
  })

  it('returns null when the proposal cannot be read', () => {
    expect(checkPayjoinProposalPrivacy({ psbtBase64: 'not-a-psbt' })).toBeNull()
  })
})
