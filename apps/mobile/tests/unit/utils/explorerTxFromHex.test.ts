import * as bitcoinjs from 'bitcoinjs-lib'

import { explorerTxFromHex } from '@/utils/explorerTxFromHex'

const P2WPKH_SCRIPT = Buffer.from(`0014${'ab'.repeat(20)}`, 'hex')
const OP_RETURN_SCRIPT = bitcoinjs.script.compile([
  bitcoinjs.opcodes.OP_RETURN,
  Buffer.from('hello')
])

function buildTxHex() {
  const tx = new bitcoinjs.Transaction()
  tx.addInput(Buffer.alloc(32, 1), 0)
  tx.addOutput(P2WPKH_SCRIPT, 1000n)
  tx.addOutput(OP_RETURN_SCRIPT, 0n)
  return tx.toHex()
}

describe('explorerTxFromHex', () => {
  it('derives a signet address for a standard output', () => {
    const { outputs } = explorerTxFromHex(buildTxHex(), 'signet')

    expect(outputs[0]?.address).toBe(
      'tb1q4w46h2at4w46h2at4w46h2at4w46h2atqjldwr'
    )
  })

  it('derives a mainnet address on bitcoin', () => {
    const { outputs } = explorerTxFromHex(buildTxHex(), 'bitcoin')

    expect(outputs[0]?.address).toBe(
      'bc1q4w46h2at4w46h2at4w46h2at4w46h2at25y74s'
    )
  })

  it('leaves an OP_RETURN output without an address', () => {
    const { outputs } = explorerTxFromHex(buildTxHex(), 'signet')

    expect(outputs[1]?.address).toBeUndefined()
  })
})
