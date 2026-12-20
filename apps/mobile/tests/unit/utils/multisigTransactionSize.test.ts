import * as ecc from '@bitcoinerlab/secp256k1'
import * as bitcoinjs from 'bitcoinjs-lib'

import type { Account } from '@/types/models/Account'
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import {
  estimateTransactionSize,
  getMultisigSpendPolicy
} from '@/utils/transaction'
import type { MultisigSpendPolicy } from '@/utils/transaction'

const NETWORK = bitcoinjs.networks.bitcoin
const INPUT_VALUE = 100_000n
const PAYMENT_VALUE = 1000n
const CHANGE_VALUE = 90_000n
const P2PKH_RECIPIENT = '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2'
// A signature can come out a couple of bytes shorter than the longest one the
// estimate assumes.
const MAX_SIGNATURE_SHORTFALL_BYTES = 2
const PRIVATE_KEY_BYTES = 32
// A low-S signature with a high R, plus its sighash byte.
const LONGEST_SIGNATURE_BYTES = 72

function makeSigner(scalar: number) {
  const privateKey = Buffer.alloc(PRIVATE_KEY_BYTES)
  privateKey[PRIVATE_KEY_BYTES - 1] = scalar
  const publicKey = Buffer.from(ecc.pointFromScalar(privateKey) ?? [])
  return {
    publicKey,
    sign: (hash: Buffer) => Buffer.from(ecc.sign(hash, privateKey))
  }
}

function makeMultisigPayment(policy: MultisigSpendPolicy, pubkeys: Buffer[]) {
  const multisig = bitcoinjs.payments.p2ms({
    m: policy.required,
    network: NETWORK,
    pubkeys
  })
  switch (policy.scriptType) {
    case 'P2WSH': {
      return bitcoinjs.payments.p2wsh({ network: NETWORK, redeem: multisig })
    }
    case 'P2SH-P2WSH': {
      return bitcoinjs.payments.p2sh({
        network: NETWORK,
        redeem: bitcoinjs.payments.p2wsh({ network: NETWORK, redeem: multisig })
      })
    }
    default: {
      return bitcoinjs.payments.p2sh({ network: NETWORK, redeem: multisig })
    }
  }
}

function addMultisigInput(
  psbt: bitcoinjs.Psbt,
  policy: MultisigSpendPolicy,
  payment: bitcoinjs.Payment,
  vout: number
) {
  const script = payment.output ?? Buffer.alloc(0)
  const multisigScript =
    payment.redeem?.redeem?.output ?? payment.redeem?.output
  if (policy.scriptType === 'P2SH') {
    const previous = new bitcoinjs.Transaction()
    previous.addInput(Buffer.alloc(32, vout + 1), 0)
    previous.addOutput(script, INPUT_VALUE)
    psbt.addInput({
      hash: previous.getId(),
      index: 0,
      nonWitnessUtxo: previous.toBuffer(),
      redeemScript: multisigScript
    })
    return
  }
  const witnessInput = {
    hash: Buffer.alloc(32, vout + 1),
    index: 0,
    witnessScript: multisigScript,
    witnessUtxo: { script, value: INPUT_VALUE }
  }
  if (policy.scriptType === 'P2SH-P2WSH') {
    psbt.addInput({ ...witnessInput, redeemScript: payment.redeem?.output })
    return
  }
  psbt.addInput(witnessInput)
}

/** Builds, signs and finalizes a multisig spend, then measures it. */
function signedMultisigSpend(policy: MultisigSpendPolicy, inputCount: number) {
  const signers = Array.from({ length: policy.total }, (_, index) =>
    makeSigner(index + 1)
  )
  const payment = makeMultisigPayment(
    policy,
    signers.map((signer) => signer.publicKey)
  )
  const address = payment.address ?? ''
  const psbt = new bitcoinjs.Psbt({ network: NETWORK })
  for (const vout of Array.from({ length: inputCount }, (_, index) => index)) {
    addMultisigInput(psbt, policy, payment, vout)
  }
  psbt.addOutput({ address: P2PKH_RECIPIENT, value: PAYMENT_VALUE })
  psbt.addOutput({ address, value: CHANGE_VALUE })
  for (const inputIndex of psbt.txInputs.keys()) {
    for (const signer of signers.slice(0, policy.required)) {
      psbt.signInput(inputIndex, signer)
    }
  }
  psbt.finalizeAllInputs()

  const utxos: Utxo[] = Array.from({ length: inputCount }, (_, vout) => ({
    addressTo: address,
    keychain: 'external',
    txid: `input-${vout}`,
    value: Number(INPUT_VALUE),
    vout
  }))
  const outputs: Output[] = [
    {
      amount: Number(PAYMENT_VALUE),
      label: '',
      localId: '0',
      to: P2PKH_RECIPIENT
    }
  ]
  const transaction = psbt.extractTransaction()
  const estimate = estimateTransactionSize(utxos, outputs, {
    hasChange: true,
    multisig: policy
  })
  return {
    actualVsize: transaction.virtualSize(),
    estimatedSize: estimate.size,
    estimatedVsize: estimate.vsize,
    longestSignaturesSize: withLongestSignatures(transaction).byteLength()
  }
}

/** The transaction with every witness signature at its longest. */
function withLongestSignatures(transaction: bitcoinjs.Transaction) {
  const longest = transaction.clone()
  for (const [inputIndex, input] of longest.ins.entries()) {
    const lastItem = input.witness.length - 1
    longest.setWitness(
      inputIndex,
      input.witness.map((item, itemIndex) =>
        itemIndex === 0 || itemIndex === lastItem
          ? item
          : Buffer.alloc(LONGEST_SIGNATURE_BYTES)
      )
    )
  }
  return longest
}

function maxShortfallVbytes(policy: MultisigSpendPolicy, inputCount: number) {
  const signatureBytes =
    inputCount * policy.required * MAX_SIGNATURE_SHORTFALL_BYTES
  // Witness bytes weigh a quarter of the others; one more for rounding.
  return policy.scriptType === 'P2SH'
    ? signatureBytes + 1
    : Math.ceil(signatureBytes / 4) + 1
}

describe('estimateTransactionSize for multisig inputs', () => {
  it('sizes a 2-of-3 P2WSH spend like the finalized transaction', () => {
    const policy: MultisigSpendPolicy = {
      required: 2,
      scriptType: 'P2WSH',
      total: 3
    }

    const { actualVsize, estimatedVsize } = signedMultisigSpend(policy, 1)

    expect(estimatedVsize).toBe(192)
    expect(actualVsize).toBeLessThanOrEqual(estimatedVsize)
  })

  it.each([
    { inputCount: 1, required: 1, scriptType: 'P2WSH', total: 2 },
    { inputCount: 2, required: 2, scriptType: 'P2WSH', total: 3 },
    { inputCount: 3, required: 3, scriptType: 'P2WSH', total: 5 },
    { inputCount: 1, required: 2, scriptType: 'P2SH-P2WSH', total: 3 },
    { inputCount: 2, required: 3, scriptType: 'P2SH-P2WSH', total: 5 },
    { inputCount: 1, required: 2, scriptType: 'P2SH', total: 2 },
    { inputCount: 2, required: 2, scriptType: 'P2SH', total: 3 },
    { inputCount: 1, required: 3, scriptType: 'P2SH', total: 5 }
  ] as const)(
    'never underestimates a $required-of-$total $scriptType spend of $inputCount input(s)',
    ({ inputCount, required, scriptType, total }) => {
      const policy = { required, scriptType, total }

      const { actualVsize, estimatedVsize } = signedMultisigSpend(
        policy,
        inputCount
      )

      expect(estimatedVsize).toBeGreaterThanOrEqual(actualVsize)
      expect(estimatedVsize - actualVsize).toBeLessThanOrEqual(
        maxShortfallVbytes(policy, inputCount)
      )
    }
  )

  it.each([
    { required: 1, scriptType: 'P2WSH', total: 2 },
    { required: 2, scriptType: 'P2WSH', total: 3 },
    { required: 2, scriptType: 'P2SH-P2WSH', total: 3 },
    { required: 2, scriptType: 'P2WSH', total: 16 },
    { required: 17, scriptType: 'P2WSH', total: 17 },
    { required: 2, scriptType: 'P2SH-P2WSH', total: 20 }
  ] as const)(
    'sizes a $required-of-$total $scriptType spend exactly when every signature is at its longest',
    (policy) => {
      const { estimatedSize, longestSignaturesSize } = signedMultisigSpend(
        policy,
        2
      )

      expect(estimatedSize).toBe(longestSignaturesSize)
    }
  )

  it('keeps the per-address size for a taproot multisig', () => {
    const utxo: Utxo = {
      addressTo:
        'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297',
      keychain: 'external',
      txid: 'input-0',
      value: 10_000,
      vout: 0
    }
    const outputs: Output[] = [
      { amount: 1000, label: '', localId: '0', to: P2PKH_RECIPIENT }
    ]

    expect(
      estimateTransactionSize([utxo], outputs, {
        multisig: { required: 2, scriptType: 'P2TR', total: 3 }
      })
    ).toStrictEqual(estimateTransactionSize([utxo], outputs))
  })
})

type PolicyAccount = Pick<
  Account,
  'keyCount' | 'keys' | 'keysRequired' | 'policyType'
>

function makeAccount(overrides: Partial<PolicyAccount> = {}): PolicyAccount {
  return {
    keyCount: 3,
    keys: [
      {
        creationType: 'importExtendedPub',
        index: 0,
        iv: '',
        scriptVersion: 'P2WSH',
        secret: ''
      }
    ],
    keysRequired: 2,
    policyType: 'multisig',
    ...overrides
  }
}

describe('getMultisigSpendPolicy', () => {
  it('reads the policy of a multisig account', () => {
    expect(getMultisigSpendPolicy(makeAccount())).toStrictEqual({
      required: 2,
      scriptType: 'P2WSH',
      total: 3
    })
  })

  it('maps a single-key script version to its multisig script', () => {
    const account = makeAccount({
      keys: [
        {
          creationType: 'importExtendedPub',
          index: 0,
          iv: '',
          scriptVersion: 'P2SH-P2WPKH',
          secret: ''
        }
      ]
    })

    expect(getMultisigSpendPolicy(account)?.scriptType).toBe('P2SH-P2WSH')
  })

  it('has no policy for a single key account', () => {
    expect(
      getMultisigSpendPolicy(makeAccount({ policyType: 'singlesig' }))
    ).toBeUndefined()
  })
})
