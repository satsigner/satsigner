import * as bitcoinjs from 'bitcoinjs-lib'

import { explorerTxFromHex } from '@/hooks/useExplorerTransaction'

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
  it('derives standard output addresses for the selected network', () => {
    const { outputs } = explorerTxFromHex(buildTxHex(), 'signet')

    expect(outputs[0]?.address).toBe(
      bitcoinjs.address.fromOutputScript(
        P2WPKH_SCRIPT,
        bitcoinjs.networks.testnet
      )
    )
    expect(outputs[0]?.address).toMatch(/^tb1q/)
  })

  it('leaves outputs without an address form empty', () => {
    const { outputs } = explorerTxFromHex(buildTxHex(), 'bitcoin')

    expect(outputs[0]?.address).toMatch(/^bc1q/)
    expect(outputs[1]?.address).toBeUndefined()
  })
})
