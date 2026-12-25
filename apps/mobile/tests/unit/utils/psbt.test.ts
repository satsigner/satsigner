import * as ecc from '@bitcoinerlab/secp256k1'
import BIP32Factory from 'bip32'
import * as bitcoinjs from 'bitcoinjs-lib'

import { PSBT_MAGIC_BASE64, PSBT_MAGIC_HEX } from '@/constants/btc'
import { required } from '@/tests/utils/required'
import type { Account, Key } from '@/types/models/Account'
import { mnemonicToSeed } from '@/utils/bip39'
import {
  bindImportedSignature,
  combinePsbts,
  createPlaceholderTransactionId,
  bindScannedDataToPsbt,
  buildPubkeyToCosignerIndex,
  combineAndFinalizePsbts,
  combineSignaturesForSharing,
  extractTransactionDataFromPSBT,
  finalizeOpenInputs,
  getCollectedSignedPsbts,
  getPsbtExtractionNotice,
  getPsbtTxidOrFallback,
  hasAllRequiredSignatures,
  countValidSignatures,
  hasEnoughSignatures,
  normalizePsbtToBase64,
  parseWitnessScript,
  validateCosignerSignatures,
  readPartiallySignedPsbt,
  signPsbtAsCosigner,
  signedTransactionMatchesPsbt
} from '@/utils/psbt'

const TEST_PUBKEY_HEX =
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'

function testP2wpkhAddress(network: bitcoinjs.Network): string {
  const { address } = bitcoinjs.payments.p2wpkh({
    network,
    pubkey: Buffer.from(TEST_PUBKEY_HEX, 'hex')
  })
  if (!address) {
    throw new Error('Expected a P2WPKH address for the test pubkey')
  }
  return address
}

describe('normalizePsbtToBase64', () => {
  it('converts hex PSBT with magic prefix to base64', () => {
    const hexPsbt = `${PSBT_MAGIC_HEX}01000000`
    const result = normalizePsbtToBase64(hexPsbt)
    expect(result).toBe(Buffer.from(hexPsbt, 'hex').toString('base64'))
  })

  it('converts uppercase hex PSBT with magic prefix to base64', () => {
    const hexPsbt = `${PSBT_MAGIC_HEX.toUpperCase()}01000000`
    const result = normalizePsbtToBase64(hexPsbt)
    expect(result).toBe(Buffer.from(hexPsbt, 'hex').toString('base64'))
  })

  it('returns base64 PSBT as-is', () => {
    const base64Psbt = `${PSBT_MAGIC_BASE64}AAAAAAAAAA==`
    const result = normalizePsbtToBase64(base64Psbt)
    expect(result).toBe(base64Psbt)
  })

  it('converts generic long hex string to base64', () => {
    const longHex = 'ab'.repeat(60)
    const result = normalizePsbtToBase64(longHex)
    expect(result).toBe(Buffer.from(longHex, 'hex').toString('base64'))
  })

  it('returns short hex string as-is', () => {
    const shortHex = 'abcdef'
    const result = normalizePsbtToBase64(shortHex)
    expect(result).toBe(shortHex)
  })

  it('returns non-hex string as-is', () => {
    const notHex = 'not-a-hex-string-with-dashes-and-stuff-that-is-long-enough'
    const result = normalizePsbtToBase64(notHex)
    expect(result).toBe(notHex)
  })
})

describe('signedTransactionMatchesPsbt', () => {
  const network = bitcoinjs.networks.bitcoin
  const address = testP2wpkhAddress(network)
  const script = bitcoinjs.address.toOutputScript(address, network)

  function buildPsbt() {
    const psbt = new bitcoinjs.Psbt()
    psbt.setVersion(2)
    psbt.addInput({
      hash: Buffer.alloc(32, 0x11),
      index: 0,
      witnessUtxo: { script, value: 100_000n }
    })
    psbt.addOutput({ address, value: 90_000n })
    psbt.addOutput({ address, value: 5000n })
    return psbt
  }

  function unsignedTxHexOf(psbt: bitcoinjs.Psbt): string {
    return bitcoinjs.Transaction.fromBuffer(
      psbt.data.globalMap.unsignedTx.toBuffer()
    ).toHex()
  }

  it('matches a final transaction built from the same skeleton', () => {
    const psbt = buildPsbt()
    expect(
      signedTransactionMatchesPsbt(psbt.toBase64(), unsignedTxHexOf(psbt))
    ).toBe(true)
  })

  it('rejects a transaction paying different amounts', () => {
    const psbt = buildPsbt()
    const tx = bitcoinjs.Transaction.fromBuffer(
      psbt.data.globalMap.unsignedTx.toBuffer()
    )
    tx.outs[0].value = 10n // attacker reroutes nearly everything to fees
    expect(signedTransactionMatchesPsbt(psbt.toBase64(), tx.toHex())).toBe(
      false
    )
  })

  it('rejects a transaction with a substituted output script', () => {
    const psbt = buildPsbt()
    const tx = bitcoinjs.Transaction.fromBuffer(
      psbt.data.globalMap.unsignedTx.toBuffer()
    )
    tx.outs[1].script = Buffer.from('6a24aa21a9ed', 'hex') // OP_RETURN
    expect(signedTransactionMatchesPsbt(psbt.toBase64(), tx.toHex())).toBe(
      false
    )
  })

  it('rejects a transaction spending different inputs', () => {
    const psbt = buildPsbt()
    const tx = bitcoinjs.Transaction.fromBuffer(
      psbt.data.globalMap.unsignedTx.toBuffer()
    )
    tx.ins[0].hash = Buffer.alloc(32, 0x22)
    expect(signedTransactionMatchesPsbt(psbt.toBase64(), tx.toHex())).toBe(
      false
    )
  })

  it('rejects malformed input', () => {
    const psbt = buildPsbt()
    expect(signedTransactionMatchesPsbt(psbt.toBase64(), 'deadbeef')).toBe(
      false
    )
    expect(
      signedTransactionMatchesPsbt('not-a-psbt', unsignedTxHexOf(psbt))
    ).toBe(false)
  })
})

// The bound data of a successful bindImportedSignature, failing the test otherwise.
function boundDataOf(result: ReturnType<typeof bindImportedSignature>) {
  if ('errorKey' in result) {
    throw new Error(result.errorKey)
  }
  return result.boundData
}

describe('multisig witness script helpers', () => {
  const pubkeys = [
    '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
    '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5',
    '02f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9'
  ].map((pubkey) => Buffer.from(pubkey, 'hex'))
  const witnessScript = required(
    bitcoinjs.payments.p2ms({ m: 2, pubkeys }).output
  )

  const signature = { pubkey: pubkeys[0], signature: Buffer.alloc(71) }

  it('reads the m-of-n of a multisig script', () => {
    expect(parseWitnessScript(witnessScript)).toStrictEqual({
      threshold: 2,
      totalKeys: 3
    })
  })

  it('returns null for a non-multisig script', () => {
    expect(parseWitnessScript(Buffer.from('6a', 'hex'))).toBeNull()
  })

  it('returns null for a multisig script missing OP_n', () => {
    const truncated = bitcoinjs.script.compile([
      bitcoinjs.opcodes.OP_1,
      pubkeys[0],
      bitcoinjs.opcodes.OP_CHECKMULTISIG
    ])
    expect(parseWitnessScript(truncated)).toBeNull()
  })

  it('treats inputs without a witness script as ready', () => {
    expect(hasEnoughSignatures({})).toBe(true)
  })

  it('requires the threshold number of partial signatures', () => {
    expect(
      hasEnoughSignatures({ partialSig: [signature], witnessScript })
    ).toBe(false)
    expect(
      hasEnoughSignatures({
        partialSig: [signature, signature],
        witnessScript
      })
    ).toBe(true)
  })
})

describe('getCollectedSignedPsbts', () => {
  it('drops cosigners with an empty signed PSBT', () => {
    const collected = getCollectedSignedPsbts(
      new Map([
        [0, 'cHNidP8B'],
        [1, '  '],
        [2, '']
      ])
    )
    expect([...collected.keys()]).toStrictEqual([0])
  })
})

const MULTISIG_KEY: Key = {
  creationType: 'generateMnemonic',
  index: 0,
  iv: '',
  secret: ''
}

const COSIGNER_MNEMONICS = [
  'peanut give off swap name wool avoid pattern airport ordinary average spoil',
  'hope problem brown spray custom receive remember hole junior help marriage dream'
]
const COSIGNER_PATH = "m/48'/1'/0'/2'/0/0"

function cosignerDerivation(mnemonic: string, passphrase = '') {
  const root = BIP32Factory(ecc).fromSeed(mnemonicToSeed(mnemonic, passphrase))
  return {
    masterFingerprint: root.fingerprint,
    path: COSIGNER_PATH,
    pubkey: root.derivePath(COSIGNER_PATH).publicKey
  }
}

function buildCosignerPsbt(
  derivations: ReturnType<typeof cosignerDerivation>[]
) {
  const p2wsh = bitcoinjs.payments.p2wsh({
    redeem: bitcoinjs.payments.p2ms({
      m: 1,
      pubkeys: derivations.map(({ pubkey }) => pubkey)
    })
  })
  const script = required(p2wsh.output)
  const psbt = new bitcoinjs.Psbt()
  psbt.addInput({
    bip32Derivation: derivations,
    hash: Buffer.alloc(32, 0x11),
    index: 0,
    witnessScript: p2wsh.redeem?.output,
    witnessUtxo: { script, value: 100_000n }
  })
  psbt.addOutput({ script, value: 90_000n })
  return psbt.toBase64()
}

function cosignerKey(derivation: ReturnType<typeof cosignerDerivation>): Key {
  return {
    ...MULTISIG_KEY,
    fingerprint: Buffer.from(derivation.masterFingerprint).toString('hex'),
    scriptVersion: 'P2WSH'
  }
}

describe('signPsbtAsCosigner', () => {
  const derivations = COSIGNER_MNEMONICS.map((mnemonic) =>
    cosignerDerivation(mnemonic)
  )

  it("signs with the seed of the cosigner's key", () => {
    const result = signPsbtAsCosigner(
      buildCosignerPsbt(derivations),
      cosignerKey(derivations[0]),
      COSIGNER_MNEMONICS[0]
    )
    expect(result).toHaveProperty('signedPsbtBase64')
  })

  it('signs with a seed that has a passphrase', () => {
    const [mnemonic] = COSIGNER_MNEMONICS
    const derivation = cosignerDerivation(mnemonic, 'orange harbor')
    const result = signPsbtAsCosigner(
      buildCosignerPsbt([derivation, derivations[1]]),
      cosignerKey(derivation),
      mnemonic,
      'orange harbor'
    )
    expect(result).toHaveProperty('signedPsbtBase64')
  })

  it('refuses the seed of another cosigner', () => {
    const result = signPsbtAsCosigner(
      buildCosignerPsbt(derivations),
      cosignerKey(derivations[0]),
      COSIGNER_MNEMONICS[1]
    )
    expect(result).toStrictEqual({
      errorKey: 'transaction.preview.seedOfOtherKey'
    })
  })

  it('says that the seed is not part of the wallet', () => {
    const [mnemonic] = COSIGNER_MNEMONICS
    const derivation = cosignerDerivation(mnemonic)
    const result = signPsbtAsCosigner(
      buildCosignerPsbt([derivation]),
      cosignerKey(derivation),
      `${'abandon '.repeat(11)}about`
    )
    expect(result).toStrictEqual({
      errorKey: 'transaction.preview.seedNotInWallet'
    })
  })

  it('reports words that are not a seed', () => {
    const [derivation] = derivations
    const result = signPsbtAsCosigner(
      buildCosignerPsbt([derivation]),
      cosignerKey(derivation),
      'not a seed'
    )
    expect(result).toStrictEqual({
      errorKey: 'transaction.preview.signingFailed'
    })
  })
})

describe('countValidSignatures', () => {
  it('leaves out the signatures of a wrong key', () => {
    const validationResults = new Map([
      [0, true],
      [1, false]
    ])
    expect(countValidSignatures(validationResults)).toBe(1)
  })
})

const MULTISIG_ACCOUNT: Account = {
  addresses: [],
  createdAt: new Date('2024-01-01'),
  displayIndex: 0,
  id: 'acc-1',
  keyCount: 3,
  keys: [MULTISIG_KEY, MULTISIG_KEY, MULTISIG_KEY],
  keysRequired: 2,
  labels: {},
  name: 'Test',
  network: 'bitcoin',
  nostr: {
    autoSync: false,
    commonNpub: '',
    commonNsec: '',
    dms: [],
    lastUpdated: new Date(),
    relays: [],
    syncStart: new Date(),
    trustedMemberDevices: []
  },
  policyType: 'multisig',
  summary: {
    balance: 0,
    numberOfAddresses: 0,
    numberOfTransactions: 0,
    numberOfUtxos: 0,
    satsInMempool: 0
  },
  syncStatus: 'synced',
  transactions: [],
  utxos: []
}

describe('hasAllRequiredSignatures', () => {
  it('is true once enough signatures are valid', () => {
    const results = new Map([
      [0, true],
      [1, false],
      [2, true]
    ])
    expect(hasAllRequiredSignatures(MULTISIG_ACCOUNT, results)).toBe(true)
  })

  it('is false below the threshold or without an account', () => {
    expect(
      hasAllRequiredSignatures(MULTISIG_ACCOUNT, new Map([[0, true]]))
    ).toBe(false)
    expect(hasAllRequiredSignatures(undefined, new Map([[0, true]]))).toBe(
      false
    )
  })
})

describe('validateCosignerSignatures', () => {
  it('validates nothing without an account', () => {
    expect(
      validateCosignerSignatures(new Map([[0, 'cHNidP8B']]), undefined, [])
    ).toStrictEqual({ failedCosigners: [], results: new Map() })
  })

  it('skips empty slots and marks unusable signatures invalid', () => {
    const { results } = validateCosignerSignatures(
      new Map([
        [0, '  '],
        [1, 'not-a-psbt']
      ]),
      MULTISIG_ACCOUNT,
      MULTISIG_ACCOUNT.keys
    )
    expect(results).toStrictEqual(new Map([[1, false]]))
  })
})

describe('getPsbtTxidOrFallback', () => {
  it('prefers the PSBT txid', () => {
    expect(getPsbtTxidOrFallback({ txid: () => 'abc' }, 'fallback')).toBe('abc')
  })

  it('falls back when missing or failing', () => {
    expect(getPsbtTxidOrFallback(undefined, 'fallback')).toBe('fallback')
    expect(
      getPsbtTxidOrFallback(
        {
          txid: () => {
            throw new Error('no txid')
          }
        },
        'fallback'
      )
    ).toBe('fallback')
  })
})

describe('2-of-2 multisig signatures', () => {
  const pubkeys = [
    '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
    '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'
  ].map((pubkey) => Buffer.from(pubkey, 'hex'))
  const p2wsh = bitcoinjs.payments.p2wsh({
    redeem: bitcoinjs.payments.p2ms({ m: 2, pubkeys })
  })

  function buildMultisigPsbt() {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({
      hash: Buffer.alloc(32, 0x11),
      index: 0,
      witnessScript: p2wsh.redeem?.output,
      witnessUtxo: { script: required(p2wsh.output), value: 100_000n }
    })
    psbt.addOutput({ script: required(p2wsh.output), value: 90_000n })
    return psbt.toBase64()
  }

  it('reports missing signed PSBTs', () => {
    expect(combineAndFinalizePsbts(buildMultisigPsbt(), [])).toStrictEqual({
      errorKey: 'common.error.noSignedPSBTs'
    })
  })

  it('reports which signed PSBT fails to combine', () => {
    expect(
      combineAndFinalizePsbts(buildMultisigPsbt(), ['not-a-psbt'])
    ).toStrictEqual({
      errorKey: 'transaction.preview.errorCombiningPsbt',
      errorParams: { index: 1 }
    })
  })

  it('reports inputs below the signature threshold', () => {
    const psbt = buildMultisigPsbt()
    expect(combineAndFinalizePsbts(psbt, [psbt])).toStrictEqual({
      errorKey: 'transaction.preview.notEnoughSignatures'
    })
  })

  // The test pubkeys are G and 2G, so private keys 1 and 2 sign for them.
  const signers = [1, 2].map((scalar, index) => {
    const privateKey = Buffer.alloc(32)
    privateKey[31] = scalar
    return {
      publicKey: pubkeys[index],
      sign: (hash: Buffer) => Buffer.from(ecc.sign(hash, privateKey))
    }
  })

  function signAll(psbtBase64: string) {
    return signers.map((signer) =>
      bitcoinjs.Psbt.fromBase64(psbtBase64).signInput(0, signer).toBase64()
    )
  }

  it('finalizes once every cosigner has signed', () => {
    const original = buildMultisigPsbt()

    const result = combineAndFinalizePsbts(original, signAll(original))

    expect(result).toStrictEqual({
      hex: expect.stringMatching(/^[0-9a-f]+$/),
      psbtBase64: expect.any(String)
    })
  })

  it('returns the PSBT with every signature of the extracted transaction', () => {
    const original = buildMultisigPsbt()
    const result = combineAndFinalizePsbts(original, signAll(original))

    if (!('psbtBase64' in result)) {
      throw new Error('expected a finalized transaction')
    }
    const signedPsbt = bitcoinjs.Psbt.fromBase64(result.psbtBase64)
    expect(signedPsbt.data.inputs[0].partialSig).toHaveLength(2)
    expect(signedPsbt.finalizeAllInputs().extractTransaction().toHex()).toBe(
      result.hex
    )
  })

  it('keeps a fully signed PSBT imported into a cosigner slot unfinalized', () => {
    const original = buildMultisigPsbt()
    const fullySigned = combinePsbts(signAll(original))
    const finalize = jest.fn(() => 'final-tx-hex')

    const bound = boundDataOf(
      bindImportedSignature(fullySigned, original, false, finalize)
    )

    expect(finalize).not.toHaveBeenCalled()
    expect(
      bitcoinjs.Psbt.fromBase64(bound).data.inputs[0].partialSig
    ).toHaveLength(2)
  })

  it('rejects a cosigner PSBT for a different transaction', () => {
    const original = buildMultisigPsbt()
    const other = bitcoinjs.Psbt.fromBase64(original)
    other.addOutput({ script: required(p2wsh.output), value: 1000n })

    expect(
      bindImportedSignature(other.toBase64(), original, false, jest.fn())
    ).toStrictEqual({ errorKey: 'common.error.transactionMismatch' })
  })

  it('asks for a PSBT when a matching transaction is imported into a cosigner slot', () => {
    const original = buildMultisigPsbt()
    const unsignedTxHex = bitcoinjs.Transaction.fromBuffer(
      bitcoinjs.Psbt.fromBase64(original).data.globalMap.unsignedTx.toBuffer()
    ).toHex()

    expect(
      bindImportedSignature(unsignedTxHex, original, false, jest.fn())
    ).toStrictEqual({ errorKey: 'transaction.preview.cosignerRequiresPsbt' })
  })

  it('rejects a different transaction imported into a cosigner slot', () => {
    const original = buildMultisigPsbt()
    const tx = bitcoinjs.Transaction.fromBuffer(
      bitcoinjs.Psbt.fromBase64(original).data.globalMap.unsignedTx.toBuffer()
    )
    tx.outs[0].value = 10n

    expect(
      bindImportedSignature(tx.toHex(), original, false, jest.fn())
    ).toStrictEqual({ errorKey: 'common.error.transactionMismatch' })
  })

  it('rejects a cosigner import while no PSBT is under review', () => {
    const signed = buildMultisigPsbt()

    expect(
      bindImportedSignature(signed, undefined, false, jest.fn())
    ).toStrictEqual({ errorKey: 'common.error.noOriginalPSBT' })
  })

  it('finalizes a PSBT imported for watch-only broadcast', () => {
    const original = buildMultisigPsbt()
    const result = combineAndFinalizePsbts(original, signAll(original))
    if (!('hex' in result)) {
      throw new Error('expected a finalized transaction')
    }

    expect(
      bindImportedSignature(original, original, true, () => result.hex)
    ).toStrictEqual({ boundData: result.hex })
  })

  it('rejects an unsigned PSBT imported for watch-only broadcast', () => {
    const original = buildMultisigPsbt()

    expect(
      bindImportedSignature(original, original, true, () => original)
    ).toStrictEqual({ errorKey: 'transaction.preview.unsignedPsbt' })
  })

  it('rejects an unsigned transaction imported for watch-only broadcast', () => {
    const original = buildMultisigPsbt()
    const unsignedTxHex = bitcoinjs.Transaction.fromBuffer(
      bitcoinjs.Psbt.fromBase64(original).data.globalMap.unsignedTx.toBuffer()
    ).toHex()

    expect(
      bindImportedSignature(unsignedTxHex, original, true, jest.fn())
    ).toStrictEqual({ errorKey: 'transaction.preview.unsignedPsbt' })
  })

  it('keeps a partly signed PSBT imported for watch-only broadcast', () => {
    const original = buildMultisigPsbt()
    const [firstSignature] = signAll(original)

    expect(
      bindImportedSignature(
        firstSignature,
        original,
        true,
        () => firstSignature
      )
    ).toStrictEqual({ boundData: firstSignature })
  })

  it('leaves inputs that are already final alone when finalizing', () => {
    const original = buildMultisigPsbt()
    const psbt = bitcoinjs.Psbt.fromBase64(combinePsbts(signAll(original)))

    finalizeOpenInputs(psbt)
    finalizeOpenInputs(psbt)

    expect(psbt.extractTransaction().ins[0].witness).not.toHaveLength(0)
  })

  it('reports a missing PSBT under review when finalizing', () => {
    expect(combineAndFinalizePsbts(undefined, ['cHNidP8B'])).toStrictEqual({
      errorKey: 'common.error.noOriginalPSBT'
    })
  })

  it('reports an unreadable PSBT under review when finalizing', () => {
    expect(combineAndFinalizePsbts('not a psbt', ['cHNidP8B'])).toStrictEqual({
      errorKey: 'common.error.combinePSBTs'
    })
  })

  it('combines the collected signatures to share with other cosigners', () => {
    const original = buildMultisigPsbt()
    const [firstSignature] = signAll(original)

    const result = combineSignaturesForSharing(
      original,
      new Map([
        [0, firstSignature],
        [1, '']
      ])
    )

    expect(result).toStrictEqual({
      psbtBase64: combinePsbts([original, firstSignature])
    })
  })

  it('reports why the signatures could not be shared', () => {
    expect(combineSignaturesForSharing(undefined, new Map())).toStrictEqual({
      errorKey: 'account.nostrSync.transactionDataNotAvailable'
    })
    expect(
      combineSignaturesForSharing(
        buildMultisigPsbt(),
        new Map([[0, 'not-a-psbt']])
      )
    ).toStrictEqual({
      errorKey: 'account.nostrSync.failedToSendTransactionData'
    })
  })
})

const throwingConvert = () => {
  throw new Error('mismatch')
}

describe('bindScannedDataToPsbt', () => {
  const network = bitcoinjs.networks.bitcoin
  const address = required(
    bitcoinjs.payments.p2wpkh({
      network,
      pubkey: Buffer.from(
        '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
        'hex'
      )
    }).address
  )
  const psbt = new bitcoinjs.Psbt()
  psbt.addInput({ hash: Buffer.alloc(32, 0x11), index: 0 })
  psbt.addOutput({ address, value: 90_000n })
  const psbtBase64 = psbt.toBase64()
  const unsignedTxHex = bitcoinjs.Transaction.fromBuffer(
    psbt.data.globalMap.unsignedTx.toBuffer()
  ).toHex()
  const convert = jest.fn((psbtHex: string) => `final:${psbtHex}`)

  it('combines a hex PSBT with the PSBT under review', () => {
    const psbtHex = psbt.toHex()
    expect(bindScannedDataToPsbt(psbtHex, psbtBase64, convert)).toBe(
      `final:${psbtHex}`
    )
  })

  it('passes a hex PSBT through when nothing is under review', () => {
    const psbtHex = psbt.toHex()
    expect(bindScannedDataToPsbt(psbtHex, undefined, convert)).toBe(psbtHex)
  })

  it('accepts a matching transaction and strips the bitcoin: prefix', () => {
    expect(
      bindScannedDataToPsbt(`bitcoin:${unsignedTxHex}`, psbtBase64, convert)
    ).toBe(unsignedTxHex)
  })

  it('rejects a transaction that does not match', () => {
    const tx = bitcoinjs.Transaction.fromHex(unsignedTxHex)
    tx.outs[0].value = 10n
    expect(bindScannedDataToPsbt(tx.toHex(), psbtBase64, convert)).toBeNull()
  })

  it('accepts a matching transaction pasted with a trailing newline', () => {
    expect(
      bindScannedDataToPsbt(`${unsignedTxHex}\n`, psbtBase64, convert)
    ).toBe(unsignedTxHex)
  })

  it('rejects data that is neither a PSBT nor a transaction', () => {
    expect(bindScannedDataToPsbt('hello', psbtBase64, convert)).toBeNull()
  })

  it('rejects a bare txid', () => {
    expect(
      bindScannedDataToPsbt('ab'.repeat(32), psbtBase64, convert)
    ).toBeNull()
  })

  it('binds a base64 PSBT like a hex one', () => {
    expect(bindScannedDataToPsbt(psbtBase64, psbtBase64, convert)).toBe(
      `final:${psbt.toHex()}`
    )
  })

  it('rejects a PSBT the conversion refuses as a mismatch', () => {
    expect(
      bindScannedDataToPsbt(psbt.toHex(), psbtBase64, throwingConvert)
    ).toBeNull()
  })
})

describe('buildPubkeyToCosignerIndex', () => {
  const pubkey = Buffer.from(
    '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
    'hex'
  )

  it('maps derivation pubkeys to the key with the same fingerprint', () => {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({
      bip32Derivation: [
        {
          masterFingerprint: Buffer.from('aabbccdd', 'hex'),
          path: "m/48'/0'/0'/2'/0/0",
          pubkey
        }
      ],
      hash: Buffer.alloc(32, 0x11),
      index: 0
    })

    const map = buildPubkeyToCosignerIndex(psbt, ['11223344', 'aabbccdd'])

    expect(map.get(pubkey.toString('hex'))).toBe(1)
  })

  it('ignores derivations from unknown fingerprints', () => {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({
      bip32Derivation: [
        {
          masterFingerprint: Buffer.from('aabbccdd', 'hex'),
          path: "m/48'/0'/0'/2'/0/0",
          pubkey
        }
      ],
      hash: Buffer.alloc(32, 0x11),
      index: 0
    })

    expect(buildPubkeyToCosignerIndex(psbt, ['11223344']).size).toBe(0)
  })
})

describe('extractTransactionDataFromPSBT', () => {
  const network = bitcoinjs.networks.bitcoin
  const address = testP2wpkhAddress(network)
  const script = bitcoinjs.address.toOutputScript(address, network)

  it('reads input values from witness and non-witness UTXOs', () => {
    const prevTx = new bitcoinjs.Transaction()
    prevTx.addInput(Buffer.alloc(32, 0x22), 0)
    prevTx.addOutput(script, 50_000n)

    const psbt = new bitcoinjs.Psbt({ network })
    psbt.addInput({
      hash: Buffer.alloc(32, 0x11),
      index: 0,
      witnessUtxo: { script, value: 100_000n }
    })
    psbt.addInput({
      hash: prevTx.getHash(),
      index: 0,
      nonWitnessUtxo: prevTx.toBuffer()
    })
    psbt.addOutput({ address, value: 140_000n })

    const data = extractTransactionDataFromPSBT(psbt.toBase64(), 'bitcoin')

    expect(data?.inputs.map((input) => input.value)).toStrictEqual([
      100_000, 50_000
    ])
    expect(data?.inputs.map((input) => input.address)).toStrictEqual([
      address,
      address
    ])
    expect(data?.fee).toBe(10_000)
    expect(data?.network).toBe('mainnet')
  })
})

describe('readPartiallySignedPsbt', () => {
  // Shortest DER signature (r = s = 1) followed by SIGHASH_ALL.
  const MINIMAL_DER_SIGNATURE_HEX = '300602010102010101'
  const pubkey = Buffer.from(TEST_PUBKEY_HEX, 'hex')
  const script = bitcoinjs.payments.p2wpkh({ pubkey }).output

  function buildPsbt() {
    const psbt = new bitcoinjs.Psbt()
    psbt.addInput({
      hash: Buffer.alloc(32, 0x11),
      index: 0,
      witnessUtxo: { script: required(script), value: 100_000n }
    })
    psbt.addOutput({ script: required(script), value: 90_000n })
    return psbt
  }

  it('returns the psbt and its unsigned original once signed', () => {
    const psbt = buildPsbt()
    const unsigned = psbt.toBase64()
    psbt.updateInput(0, {
      partialSig: [
        { pubkey, signature: Buffer.from(MINIMAL_DER_SIGNATURE_HEX, 'hex') }
      ]
    })

    const signed = readPartiallySignedPsbt(psbt.toBase64())

    expect(signed?.originalPsbtBase64).toBe(unsigned)
  })

  it('is null for unsigned or unreadable data', () => {
    expect(readPartiallySignedPsbt(buildPsbt().toBase64())).toBeNull()
    expect(readPartiallySignedPsbt('not-a-psbt')).toBeNull()
  })
})

describe('createPlaceholderTransactionId', () => {
  it('prefixes the id with PSBT and the optional tag', () => {
    expect(createPlaceholderTransactionId()).toMatch(/^PSBT-[0-9a-z]+$/)
    expect(createPlaceholderTransactionId('ERROR')).toMatch(
      /^PSBT-ERROR-[0-9a-z]+$/
    )
  })
})

describe('getPsbtExtractionNotice', () => {
  it('warns when the PSBT belongs to another account', () => {
    expect(
      getPsbtExtractionNotice(new Error('fingerprint does not match'))
    ).toStrictEqual({
      key: 'transaction.preview.psbtNotMatchAccount',
      type: 'warning'
    })
  })

  it('reports a malformed PSBT as an error', () => {
    expect(getPsbtExtractionNotice(new Error('Invalid PSBT'))).toStrictEqual({
      key: 'transaction.preview.psbtInvalidFormat',
      type: 'error'
    })
  })

  it('falls back to basic processing for other failures', () => {
    expect(getPsbtExtractionNotice('boom')).toStrictEqual({
      key: 'transaction.preview.psbtEnhancedFailed',
      type: 'warning'
    })
  })
})
