import * as bitcoinjs from 'bitcoinjs-lib'

import { isSenderOnlyPayjoinTxidStable } from '@/utils/payjoinTxid'

const WITNESS = [Buffer.alloc(71, 1), Buffer.alloc(33, 2)]
const P2SH_P2WPKH_SCRIPT_SIG = Buffer.concat([
  Buffer.from([0x16, 0x00, 0x14]),
  Buffer.alloc(20, 3)
])
const P2PKH_SCRIPT_SIG = Buffer.alloc(107, 4)

function senderTx(scriptSigs: Buffer[]) {
  const tx = new bitcoinjs.Transaction()
  for (const [index, scriptSig] of scriptSigs.entries()) {
    tx.addInput(Buffer.alloc(32, index + 1), 0, undefined, scriptSig)
    tx.setWitness(index, WITNESS)
  }
  tx.addOutput(Buffer.concat([Buffer.from([0x00, 0x14]), Buffer.alloc(20)]), 1n)
  return new Uint8Array(tx.toBuffer()).buffer
}

const EMPTY = Buffer.alloc(0)

describe('isSenderOnlyPayjoinTxidStable', () => {
  it('accepts native segwit inputs', () => {
    expect(isSenderOnlyPayjoinTxidStable(senderTx([EMPTY, EMPTY]))).toBe(true)
  })

  it.each([
    ['P2SH-wrapped segwit', P2SH_P2WPKH_SCRIPT_SIG],
    ['legacy', P2PKH_SCRIPT_SIG]
  ])('refuses a %s input next to a native segwit one', (_, scriptSig) => {
    expect(isSenderOnlyPayjoinTxidStable(senderTx([EMPTY, scriptSig]))).toBe(
      false
    )
  })

  it('refuses when the sender transaction is unknown', () => {
    expect(isSenderOnlyPayjoinTxidStable(undefined)).toBe(false)
  })
})
