import * as bitcoinjs from 'bitcoinjs-lib'

import {
  buildPayjoinWalletCallbacks,
  payjoinMovedPayment
} from '@/utils/payjoinWallet'

describe('buildPayjoinWalletCallbacks listCandidateOutpoints', () => {
  it('derives scriptHex from addressTo when utxo.script is missing', () => {
    const { address } = bitcoinjs.payments.p2wpkh({
      hash: Buffer.alloc(20, 0x44),
      network: bitcoinjs.networks.testnet
    })
    if (!address) {
      throw new Error('expected testnet address')
    }

    const callbacks = buildPayjoinWalletCallbacks({
      hasSeenInput: () => false,
      markInputSeen: () => undefined,
      network: bitcoinjs.networks.testnet,
      signPsbt: (psbt) => psbt,
      utxos: [
        {
          addressTo: address,
          keychain: 'external',
          txid: 'aa'.repeat(32),
          value: 50_000,
          vout: 0
        }
      ]
    })

    const candidates = callbacks.listCandidateOutpoints()
    expect(candidates).toHaveLength(1)
    expect(candidates[0]?.scriptHex).toMatch(/^0014/)
    expect(candidates[0]?.value).toBe(50_000)
  })

  it('skips utxos with neither script nor addressTo', () => {
    const callbacks = buildPayjoinWalletCallbacks({
      hasSeenInput: () => false,
      markInputSeen: () => undefined,
      network: bitcoinjs.networks.testnet,
      signPsbt: (psbt) => psbt,
      utxos: [
        {
          keychain: 'external',
          txid: 'bb'.repeat(32),
          value: 50_000,
          vout: 1
        }
      ]
    })

    expect(callbacks.listCandidateOutpoints()).toHaveLength(0)
  })
})

describe('payjoinMovedPayment', () => {
  const network = bitcoinjs.networks.testnet

  function addressFor(fill: number): string {
    return bitcoinjs.address.toBech32(Buffer.alloc(20, fill), 0, network.bech32)
  }

  function txPaying(addresses: string[]): string {
    const tx = new bitcoinjs.Transaction()
    tx.addInput(Buffer.alloc(32, 0xaa), 0)
    for (const address of addresses) {
      tx.addOutput(bitcoinjs.address.toOutputScript(address, network), 1000n)
    }
    return tx.toHex()
  }

  const outputs = [{ to: addressFor(0x22) }, { to: addressFor(0x33) }]

  it('is false when every address the user entered is still paid', () => {
    const signedTx = txPaying([addressFor(0x33), addressFor(0x22)])
    expect(payjoinMovedPayment(outputs, signedTx, network)).toBe(false)
  })

  it('is true when the payment went to another address', () => {
    const signedTx = txPaying([addressFor(0x44), addressFor(0x33)])
    expect(payjoinMovedPayment(outputs, signedTx, network)).toBe(true)
  })

  it('is false before there is a signed transaction', () => {
    expect(payjoinMovedPayment(outputs, '', network)).toBe(false)
  })
})
