/* eslint-disable jest/no-conditional-expect, jest/max-expects -- soft assertions when payjoin relay/fallback varies */
import * as bitcoinjs from 'bitcoinjs-lib'

import { preparePayjoinPsbtForWalletSign } from '@/utils/payjoinSign'

const RECEIVER_SCRIPT = Buffer.from(`0014${'44'.repeat(20)}`, 'hex')

function fundingTransaction() {
  const funding = new bitcoinjs.Transaction()
  funding.version = 2
  funding.addInput(Buffer.alloc(32), 0)
  funding.addOutput(RECEIVER_SCRIPT, 50_000n)
  return funding
}

function psbtWithFinalizedInput(txid: string) {
  const psbt = new bitcoinjs.Psbt({ network: bitcoinjs.networks.testnet })
  psbt.addInput({
    finalScriptWitness: Buffer.from('0101aa', 'hex'),
    hash: txid,
    index: 0,
    witnessUtxo: { script: RECEIVER_SCRIPT, value: 50_000n }
  })
  psbt.addOutput({
    script: Buffer.from(`0014${'22'.repeat(20)}`, 'hex'),
    value: 49_000n
  })
  return psbt.toBase64()
}

describe('preparePayjoinPsbtForWalletSign', () => {
  it('injects witness_utxo and non_witness_utxo for owned contribute inputs', async () => {
    const network = bitcoinjs.networks.testnet
    const funding = fundingTransaction()
    const fundingTxid = funding.getId()

    const psbt = new bitcoinjs.Psbt({ network })
    psbt.addInput({
      hash: fundingTxid,
      index: 0,
      sequence: 0xff_ff_ff_fd
    })
    psbt.addOutput({
      script: Buffer.from(`0014${'22'.repeat(20)}`, 'hex'),
      value: 49_000n
    })

    const fetchPrevTxHexes = jest.fn()
    const prepared = await preparePayjoinPsbtForWalletSign({
      fetchPrevTxHexes,
      getPrevTxHex: (txid) =>
        txid === fundingTxid ? funding.toHex() : undefined,
      psbtBase64: psbt.toBase64(),
      utxos: [
        {
          addressTo: '',
          keychain: 'external',
          label: '',
          script: RECEIVER_SCRIPT,
          txid: fundingTxid,
          value: 50_000,
          vout: 0
        }
      ]
    })

    const next = bitcoinjs.Psbt.fromBase64(prepared)
    expect(next.data.inputs[0]?.witnessUtxo?.value).toBe(50_000n)
    expect(next.data.inputs[0]?.nonWitnessUtxo?.length).toBeGreaterThan(0)
    expect(fetchPrevTxHexes).not.toHaveBeenCalled()
  })

  it('fetches the previous transaction of the input the receiver added', async () => {
    const funding = fundingTransaction()
    const fetchPrevTxHexes = jest.fn().mockResolvedValue([funding.toHex()])

    const prepared = await preparePayjoinPsbtForWalletSign({
      fetchPrevTxHexes,
      getPrevTxHex: () => undefined,
      psbtBase64: psbtWithFinalizedInput(funding.getId()),
      utxos: []
    })

    const [input] = bitcoinjs.Psbt.fromBase64(prepared).data.inputs
    expect(fetchPrevTxHexes).toHaveBeenCalledWith([funding.getId()])
    expect(Buffer.from(input.nonWitnessUtxo ?? []).toString('hex')).toBe(
      funding.toHex()
    )
    expect(input.finalScriptWitness).toBeDefined()
  })

  it('ignores a fetched transaction that is not the one the input spends', async () => {
    const funding = fundingTransaction()
    const other = fundingTransaction()
    other.version = 1

    const prepared = await preparePayjoinPsbtForWalletSign({
      fetchPrevTxHexes: () => Promise.resolve([other.toHex()]),
      getPrevTxHex: () => undefined,
      psbtBase64: psbtWithFinalizedInput(funding.getId()),
      utxos: []
    })

    const [input] = bitcoinjs.Psbt.fromBase64(prepared).data.inputs
    expect(input.nonWitnessUtxo).toBeUndefined()
  })
})
