import * as bitcoinjs from 'bitcoinjs-lib'

import type { Output } from '@/types/models/Output'
import {
  buildPayjoinWalletCallbacks,
  findPayjoinMovedPayment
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

describe('buildPayjoinWalletCallbacks payeeVerified', () => {
  const payment = {
    amount: 50_000,
    label: '',
    localId: 'output-1',
    to: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
  }
  const branta = {
    logoUrl: '',
    name: 'Shop',
    verifyUrl: 'https://guardrail.branta.pro/v2/verify/shop'
  }

  function payeeVerifiedFor(outputs: Output[]) {
    return buildPayjoinWalletCallbacks({
      hasSeenInput: () => false,
      markInputSeen: () => undefined,
      network: bitcoinjs.networks.testnet,
      outputs,
      signPsbt: (psbt) => psbt,
      utxos: []
    }).payeeVerified
  }

  it('is true only when a recipient was verified by its address', () => {
    expect(
      payeeVerifiedFor([{ ...payment, branta, brantaAddress: payment.to }])
    ).toBe(true)
    expect(payeeVerifiedFor([payment])).toBe(false)
  })

  it('is false when the payee was verified at another address', () => {
    expect(
      payeeVerifiedFor([
        {
          ...payment,
          branta,
          brantaAddress:
            'tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7'
        }
      ])
    ).toBe(false)
  })
})

describe('findPayjoinMovedPayment', () => {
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

  it('finds nothing when every address the user entered is still paid', () => {
    const signedTx = txPaying([addressFor(0x33), addressFor(0x22)])
    expect(findPayjoinMovedPayment(outputs, signedTx, 'signet')).toBeUndefined()
  })

  it('names the address the user entered and the one that is paid', () => {
    const signedTx = txPaying([addressFor(0x44), addressFor(0x33)])
    expect(findPayjoinMovedPayment(outputs, signedTx, 'signet')).toStrictEqual({
      enteredAddress: addressFor(0x22),
      paidAddress: addressFor(0x44)
    })
  })

  it('still reports a payment moved to a script without an address', () => {
    const tx = new bitcoinjs.Transaction()
    tx.addInput(Buffer.alloc(32, 0xaa), 0)
    tx.addOutput(Buffer.from('51', 'hex'), 1000n)
    tx.addOutput(
      bitcoinjs.address.toOutputScript(addressFor(0x33), network),
      1000n
    )
    expect(
      findPayjoinMovedPayment(outputs, tx.toHex(), 'signet')
    ).toStrictEqual({
      enteredAddress: addressFor(0x22),
      paidAddress: undefined
    })
  })

  it('skips a sender change output placed before the moved payment', () => {
    const changeAddress = addressFor(0x55)
    const boardAddress = addressFor(0x44)
    const signedTx = txPaying([changeAddress, boardAddress])

    expect(
      findPayjoinMovedPayment([{ to: addressFor(0x22) }], signedTx, 'signet', {
        ownedAddresses: [changeAddress]
      })
    ).toStrictEqual({
      enteredAddress: addressFor(0x22),
      paidAddress: boardAddress
    })
  })

  it('skips a fresh change output present in the original PSBT', () => {
    const changeAddress = addressFor(0x55)
    const boardAddress = addressFor(0x44)
    const originalPsbt = new bitcoinjs.Psbt({ network })
    originalPsbt.addInput({ hash: Buffer.alloc(32, 0xaa), index: 0 })
    originalPsbt.addOutput({
      script: bitcoinjs.address.toOutputScript(changeAddress, network),
      value: 49_000n
    })
    originalPsbt.addOutput({
      script: bitcoinjs.address.toOutputScript(addressFor(0x22), network),
      value: 50_000n
    })
    const signedTx = txPaying([changeAddress, boardAddress])

    expect(
      findPayjoinMovedPayment([{ to: addressFor(0x22) }], signedTx, 'signet', {
        originalPsbtBase64: originalPsbt.toBase64()
      })
    ).toStrictEqual({
      enteredAddress: addressFor(0x22),
      paidAddress: boardAddress
    })
  })

  it('finds nothing before there is a signed transaction', () => {
    expect(findPayjoinMovedPayment(outputs, '', 'signet')).toBeUndefined()
  })
})
