import * as ecc from '@bitcoinerlab/secp256k1'
import { hex } from '@scure/base'
import BIP32Factory from 'bip32'
import * as bitcoinjs from 'bitcoinjs-lib'

import {
  HEX_PATTERN,
  MAX_PARTIAL_SIGNATURE_BYTES,
  MIN_MULTISIG_SCRIPT_CHUNKS,
  MIN_PARTIAL_SIGNATURE_BYTES,
  OP_N_OFFSET,
  PSBT_MAGIC_BASE64,
  PSBT_MAGIC_HEX
} from '@/constants/btc'
import { UNDECODABLE_OUTPUT_ADDRESS_PREFIX } from '@/constants/transaction'
import type { Account, Key, Secret } from '@/types/models/Account'
import type { MockPsbt, PsbtInputWithSignatures } from '@/types/models/Psbt'
import type { MultisigScriptType } from '@/types/models/Script'
import type { Network as AppNetwork } from '@/types/settings/blockchain'
import type { Notice } from '@/types/ui/notice'
import {
  getFingerprintFromMnemonic,
  mnemonicToSeed,
  validateMnemonic
} from '@/utils/bip39'
import {
  bitcoinjsNetwork,
  getMultisigScriptTypeFromScriptVersion
} from '@/utils/bitcoin'
import { isPSBT } from '@/utils/bitcoinContent'
import { bytesEqual } from '@/utils/byteArray'
import { stripBitcoinPrefix } from '@/utils/parse'

const bip32 = BIP32Factory(ecc)

bitcoinjs.initEccLib(ecc)

export type TransactionData = {
  combinedPsbt: string
}

export type AccountMatchResult = {
  account: Account
  cosignerIndex: number
  fingerprint: string
  derivationPath: string
  publicKey: string
}

type PsbtInputValidation = {
  index: number
  hasPartialSigs: boolean
  partialSigs: { pubkey: string; signature: string }[]
  hasWitnessUtxo: boolean
  hasNonWitnessUtxo: boolean
  hasBip32Derivation: boolean
}

type PsbtValidation = {
  isValid: boolean
  inputs: PsbtInputValidation[]
  signatures: { inputIndex: number; pubkey: string; signature: string }[]
  warnings: string[]
  errors: string[]
}

type SigningResult = {
  success: boolean
  originalPSBT?: string
  signedPSBT: string
  inputIndex?: number
  inputIndices?: number[]
  publicKey?: string
  privateKey?: string
  fingerprint?: string
  path?: string
  signature?: string
  signedInputsCount?: number
  validation?: PsbtValidation
  error?: string
}

export type ExtractedTransactionData = {
  inputs: {
    txid: string
    vout: number
    value: number
    script: string
    address?: string
    label?: string
    keychain?: 'internal' | 'external'
  }[]
  outputs: {
    address: string
    value: number
    script: string
    label?: string
  }[]
  fee: number
  network: 'mainnet' | 'testnet' | 'signet'
}

function extractPSBTDerivations(psbtBase64: string) {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  const derivations: {
    fingerprint: string
    derivationPath: string
    publicKey: string
    inputIndex: number
  }[] = []

  for (const [inputIndex, input] of psbt.data.inputs.entries()) {
    if (input.bip32Derivation) {
      for (const derivation of input.bip32Derivation) {
        const fingerprint = hex.encode(derivation.masterFingerprint)
        const derivationPath = derivation.path
        const publicKey = hex.encode(derivation.pubkey)

        derivations.push({
          derivationPath,
          fingerprint,
          inputIndex,
          publicKey
        })
      }
    }
  }

  return derivations
}

export type KeyFingerprintsByAccount = Record<string, string[]>

export function findMatchingAccount(
  psbtBase64: string,
  accounts: Account[],
  keyFingerprintsByAccount: KeyFingerprintsByAccount
): AccountMatchResult | null {
  const derivations = extractPSBTDerivations(psbtBase64)
  const psbtFingerprints = [...new Set(derivations.map((d) => d.fingerprint))]
  if (psbtFingerprints.length === 0) {
    return null
  }

  for (const account of accounts) {
    const accountFingerprints = new Set(
      (keyFingerprintsByAccount[account.id] ?? []).filter(Boolean)
    )
    const allFingerprintsMatch = psbtFingerprints.every((psbtFp) =>
      accountFingerprints.has(psbtFp)
    )
    const firstMatchingDerivation = derivations.find((d) =>
      accountFingerprints.has(d.fingerprint)
    )
    if (!allFingerprintsMatch || !firstMatchingDerivation) {
      continue
    }

    return {
      account,
      cosignerIndex: keyFingerprintsByAccount[account.id].indexOf(
        firstMatchingDerivation.fingerprint
      ),
      derivationPath: firstMatchingDerivation.derivationPath,
      fingerprint: firstMatchingDerivation.fingerprint,
      publicKey: firstMatchingDerivation.publicKey
    }
  }

  return null
}

function signPSBTWithSeed(
  psbtBase64: string,
  seedWords: string,
  passphrase: string | undefined,
  scriptType: MultisigScriptType
): SigningResult {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)

  const mnemonic = seedWords.trim()
  if (!validateMnemonic(mnemonic)) {
    throw new Error('Invalid mnemonic')
  }

  const seed = mnemonicToSeed(mnemonic, passphrase)
  const root = bip32.fromSeed(seed)

  const seedFingerprint = Buffer.from(
    root.fingerprint || Buffer.alloc(4)
  ).toString('hex')

  const derivations: {
    inputIndex: number
    pubkey: string
    fingerprint: string
    path: string
  }[] = []

  for (const [inputIndex, input] of psbt.data.inputs.entries()) {
    if (input.bip32Derivation) {
      for (const derivation of input.bip32Derivation) {
        derivations.push({
          fingerprint: hex.encode(derivation.masterFingerprint),
          inputIndex,
          path: derivation.path,
          pubkey: hex.encode(derivation.pubkey)
        })
      }
    }
  }

  // Find ALL matching derivations for our seed (not just the first one)
  const matchingDerivations = derivations.filter(
    (derivation) => derivation.fingerprint === seedFingerprint
  )

  if (matchingDerivations.length === 0) {
    throw new Error(
      `No matching derivation found for fingerprint: ${seedFingerprint}`
    )
  }

  let signedInputs = 0
  for (const derivation of matchingDerivations) {
    const derivedKey = root.derivePath(derivation.path)
    const privateKey = derivedKey.privateKey
      ? Buffer.from(derivedKey.privateKey).toString('hex')
      : Buffer.alloc(32).toString('hex')
    const publicKey = Buffer.from(derivedKey.publicKey).toString('hex')

    if (publicKey !== derivation.pubkey) {
      if (derivedKey.privateKey) {
        derivedKey.privateKey.fill(0)
      }
      continue
    }

    const signer = {
      publicKey: Buffer.from(publicKey, 'hex'),
      sign: (hash: Buffer) => {
        const privateKeyBuffer = new Uint8Array(Buffer.from(privateKey, 'hex'))
        const signature = ecc.sign(new Uint8Array(hash), privateKeyBuffer)
        privateKeyBuffer.fill(0)
        return Buffer.from(signature)
      }
    }

    if (derivedKey.privateKey) {
      derivedKey.privateKey.fill(0)
    }
    const inputData = psbt.data.inputs[derivation.inputIndex]

    switch (scriptType) {
      case 'P2WSH': {
        if (!inputData.witnessScript) {
          continue
        }
        break
      }

      case 'P2SH': {
        if (!inputData.redeemScript) {
          continue
        }
        break
      }

      case 'P2SH-P2WSH': {
        if (!inputData.redeemScript) {
          continue
        }
        if (!inputData.witnessScript) {
          continue
        }
        break
      }

      default:
    }

    try {
      psbt.signInput(derivation.inputIndex, signer)
      signedInputs += 1
    } catch {
      continue
    }
  }

  if (signedInputs === 0) {
    throw new Error('Failed to sign any inputs')
  }

  const signedPSBT = psbt.toBase64()

  if (root.privateKey) {
    root.privateKey.fill(0)
  }

  const validation = getSignedPSBTValidationInfo(signedPSBT)
  const firstSignature =
    psbt.data.inputs[matchingDerivations[0].inputIndex].partialSig?.[0]
      ?.signature

  return {
    fingerprint: seedFingerprint,
    inputIndex: matchingDerivations[0].inputIndex,
    inputIndices: matchingDerivations.map((d) => d.inputIndex),
    originalPSBT: psbtBase64,
    path: matchingDerivations[0].path,
    privateKey: '',
    publicKey: matchingDerivations[0].pubkey,
    signature: firstSignature ? hex.encode(firstSignature) : '',
    signedInputsCount: signedInputs,
    signedPSBT,
    success: true,
    validation
  }
}

function isSeedInPsbt(
  psbtBase64: string,
  mnemonic: string,
  passphrase: string | undefined
) {
  const fingerprint = getFingerprintFromMnemonic(mnemonic, passphrase)
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  return findDerivedPublicKey(psbt, fingerprint) !== ''
}

export function signPsbtAsCosigner(
  psbtBase64: string,
  cosignerKey: Key,
  mnemonic: string,
  passphrase?: string
): { signedPsbtBase64: string } | { errorKey: string } {
  try {
    if (!isSeedInPsbt(psbtBase64, mnemonic, passphrase)) {
      return { errorKey: 'transaction.preview.seedNotInWallet' }
    }
    const { signedPSBT } = signPSBTWithSeed(
      psbtBase64,
      mnemonic,
      passphrase,
      getMultisigScriptTypeFromScriptVersion(
        cosignerKey.scriptVersion || 'P2WSH'
      )
    )
    return lacksCosignerSignature(signedPSBT, cosignerKey)
      ? { errorKey: 'transaction.preview.seedOfOtherKey' }
      : { signedPsbtBase64: signedPSBT }
  } catch {
    return { errorKey: 'transaction.preview.signingFailed' }
  }
}

function getSignedPSBTValidationInfo(signedPSBT: string) {
  const psbt = bitcoinjs.Psbt.fromBase64(signedPSBT)
  const validation: PsbtValidation = {
    errors: [],
    inputs: [],
    isValid: true,
    signatures: [],
    warnings: []
  }

  for (const [inputIndex, input] of psbt.data.inputs.entries()) {
    const inputInfo: PsbtInputValidation = {
      hasBip32Derivation: !!input.bip32Derivation,
      hasNonWitnessUtxo: !!input.nonWitnessUtxo,
      hasPartialSigs: false,
      hasWitnessUtxo: !!input.witnessUtxo,
      index: inputIndex,
      partialSigs: []
    }

    if (input.partialSig && input.partialSig.length > 0) {
      inputInfo.hasPartialSigs = true
      for (const sig of input.partialSig) {
        inputInfo.partialSigs.push({
          pubkey: hex.encode(sig.pubkey),
          signature: hex.encode(sig.signature)
        })
        validation.signatures.push({
          inputIndex,
          pubkey: hex.encode(sig.pubkey),
          signature: hex.encode(sig.signature)
        })
      }
    } else {
      validation.warnings.push(`Input ${inputIndex} has no partial signatures`)
    }

    validation.inputs.push(inputInfo)
  }

  return validation
}

/**
 * Stand-in PSBT for flows that only hold the base64 PSBT (pasted, scanned or
 * received over Nostr): exposes its txid and fee for review screens, but
 * cannot extract the transaction or look up its inputs.
 */
export function createMockPsbt(
  psbtBase64: string,
  txid: string,
  fee: number
): MockPsbt {
  return {
    extractTxHex: () => '',
    feeAmount: () => BigInt(fee),
    feeRate: () => undefined,
    getUtxoFor: () => undefined,
    toBase64: () => psbtBase64,
    txid: () => txid
  }
}

/** Hex of the PSBT's unsigned transaction, or '' when it can't be read. */
export function getUnsignedTransactionHexFromPSBT(psbtBase64: string): string {
  try {
    const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
    return Buffer.from(psbt.data.globalMap.unsignedTx.toBuffer()).toString(
      'hex'
    )
  } catch {
    return ''
  }
}

export function extractTransactionIdFromPSBT(
  psbtBase64: string
): string | null {
  try {
    const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
    try {
      const tx = psbt.extractTransaction()
      return tx.getId()
    } catch {
      const { unsignedTx } = psbt.data.globalMap
      if (!unsignedTx) {
        return null
      }
      const txBuffer = unsignedTx.toBuffer()
      const hash = bitcoinjs.crypto.hash256(txBuffer)
      // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
      return Buffer.from(hash).reverse().toString('hex')
    }
  } catch {
    return null
  }
}

/**
 * Extract inputs/outputs/fee from a PSBT. Values and scripts come from the PSBT
 * itself (WYSIWYS ground truth), not from app builder state.
 */
export function extractTransactionDataFromPSBT(
  psbtBase64: string,
  appNetwork: AppNetwork
): ExtractedTransactionData | null {
  if (!psbtBase64) {
    return null
  }

  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  const network = bitcoinjsNetwork(appNetwork)

  const inputs = psbt.data.inputs.map((input, index) => {
    const txInput = psbt.txInputs[index]
    // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
    const txid = Buffer.from(txInput.hash).reverse().toString('hex')
    const vout = txInput.index

    let value = 0
    let script = ''
    let address = ''

    if (input.witnessUtxo) {
      value = Number(input.witnessUtxo.value)
      script = hex.encode(input.witnessUtxo.script)
    } else if (input.nonWitnessUtxo) {
      try {
        const prevTx = bitcoinjs.Transaction.fromBuffer(input.nonWitnessUtxo)
        const prevOut = prevTx.outs[vout]
        value = Number(prevOut?.value ?? 0n)
        script = prevOut ? hex.encode(prevOut.script) : ''
      } catch {
        value = 0
      }
    }

    try {
      if (script) {
        address = bitcoinjs.address.fromOutputScript(
          Buffer.from(script, 'hex'),
          network
        )
      }
    } catch {
      address = `Unknown Input ${index + 1}`
    }

    return {
      address,
      keychain: 'external' as const,
      label: `Input ${index + 1}`,
      script,
      txid,
      value,
      vout
    }
  })

  const outputs = psbt.txOutputs.map((output, index) => {
    const script = hex.encode(output.script)
    const value = Number(output.value)
    let address = ''

    try {
      address = bitcoinjs.address.fromOutputScript(
        Buffer.from(script, 'hex'),
        network
      )
    } catch {
      address = `${UNDECODABLE_OUTPUT_ADDRESS_PREFIX} ${index + 1}`
    }

    return {
      address,
      label: `Output ${index + 1}`,
      script,
      value
    }
  })

  const totalInputValue = inputs.reduce(
    (sum, input) => sum + (input.value || 0),
    0
  )
  const totalOutputValue = outputs.reduce(
    (sum, output) => sum + (output.value || 0),
    0
  )
  const fee = Math.max(totalInputValue - totalOutputValue, 0)

  return {
    fee,
    inputs,
    network: appNetwork === 'bitcoin' ? 'mainnet' : appNetwork,
    outputs
  }
}

export function extractTransactionDataFromPSBTEnhanced(
  psbtBase64: string,
  account: Account
): ExtractedTransactionData | null {
  if (!psbtBase64 || !account) {
    return null
  }
  return extractTransactionDataFromPSBT(psbtBase64, account.network)
}

export function combinePsbts(psbtBase64s: string[]): string {
  if (psbtBase64s.length === 0) {
    throw new Error('No PSBTs provided to combine.')
  }

  const basePsbt = bitcoinjs.Psbt.fromBase64(psbtBase64s[0])

  for (let i = 1; i < psbtBase64s.length; i += 1) {
    const nextPsbt = bitcoinjs.Psbt.fromBase64(psbtBase64s[i])
    basePsbt.combine(nextPsbt)
  }

  return basePsbt.toBase64()
}

// Check that a raw (signed) transaction spends exactly the inputs and pays
// exactly the outputs of the unsigned transaction inside a PSBT — i.e. that
// broadcasting it executes the transaction the user reviewed, and not a
// substituted one spending the same UTXOs elsewhere. Signatures/witnesses
// are intentionally ignored: only the unsigned skeleton is bound.
export function signedTransactionMatchesPsbt(
  psbtBase64: string,
  signedTxHex: string
): boolean {
  try {
    const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
    const unsignedTx = bitcoinjs.Transaction.fromBuffer(
      psbt.data.globalMap.unsignedTx.toBuffer()
    )
    const signedTx = bitcoinjs.Transaction.fromHex(signedTxHex)

    if (
      signedTx.version !== unsignedTx.version ||
      signedTx.locktime !== unsignedTx.locktime ||
      signedTx.ins.length !== unsignedTx.ins.length ||
      signedTx.outs.length !== unsignedTx.outs.length
    ) {
      return false
    }

    for (let i = 0; i < unsignedTx.ins.length; i += 1) {
      const expected = unsignedTx.ins[i]
      const actual = signedTx.ins[i]
      if (
        !bytesEqual(actual.hash, expected.hash) ||
        actual.index !== expected.index ||
        actual.sequence !== expected.sequence
      ) {
        return false
      }
    }

    for (let i = 0; i < unsignedTx.outs.length; i += 1) {
      const expected = unsignedTx.outs[i]
      const actual = signedTx.outs[i]
      if (
        actual.value !== expected.value ||
        !bytesEqual(actual.script, expected.script)
      ) {
        return false
      }
    }

    return true
  } catch {
    return false
  }
}

type PsbtInput = bitcoinjs.Psbt['data']['inputs'][number]

function isFinalizedInput(input: PsbtInput): boolean {
  return !!input.finalScriptSig || !!input.finalScriptWitness
}

function isSignedInput(input: PsbtInput): boolean {
  return (
    isFinalizedInput(input) ||
    (input.partialSig?.length ?? 0) > 0 ||
    (input.tapScriptSig?.length ?? 0) > 0 ||
    !!input.tapKeySig
  )
}

/**
 * Finalizes the inputs that another signer left open; bitcoinjs-lib refuses
 * to finalize an input that already is.
 */
export function finalizeOpenInputs(psbt: bitcoinjs.Psbt) {
  for (const [index, input] of psbt.data.inputs.entries()) {
    if (!isFinalizedInput(input)) {
      psbt.finalizeInput(index)
    }
  }
}

export function hasAnySignature(signedData: string): boolean {
  if (isPSBT(signedData)) {
    const psbt = bitcoinjs.Psbt.fromBase64(normalizePsbtToBase64(signedData))
    return psbt.data.inputs.some(isSignedInput)
  }
  const { ins } = bitcoinjs.Transaction.fromHex(signedData)
  return ins.some(
    (input) => input.script.length > 0 || input.witness.length > 0
  )
}

// Parses a PSBT that already carries partial signatures, returning it with
// its unsigned original. Null when it cannot be parsed or has no signatures.
export function readPartiallySignedPsbt(psbtBase64: string) {
  try {
    const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
    const hasSignatures = psbt.data.inputs.some(
      (input) => (input.partialSig?.length ?? 0) > 0
    )
    if (!hasSignatures) {
      return null
    }
    return { originalPsbtBase64: extractOriginalPsbt(psbtBase64), psbt }
  } catch {
    return null
  }
}

export function extractOriginalPsbt(psbtBase64: string): string {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  const tx = bitcoinjs.Transaction.fromBuffer(
    psbt.data.globalMap.unsignedTx.toBuffer()
  )

  const newPsbt = new bitcoinjs.Psbt()
  newPsbt.setVersion(tx.version)
  newPsbt.setLocktime(tx.locktime)

  for (const input of psbt.txInputs) {
    newPsbt.addInput({
      hash: input.hash,
      index: input.index,
      sequence: input.sequence
    })
  }

  for (const output of psbt.txOutputs) {
    newPsbt.addOutput({
      script: output.script,
      value: output.value
    })
  }

  for (const [index, input] of psbt.data.inputs.entries()) {
    const {
      partialSig: _partialSig,
      finalScriptSig: _finalScriptSig,
      finalScriptWitness: _finalScriptWitness,
      ...nonSignatureData
    } = input
    newPsbt.updateInput(index, nonSignatureData)
  }

  for (const [index, output] of psbt.data.outputs.entries()) {
    newPsbt.updateOutput(index, output)
  }

  return newPsbt.toBase64()
}

export function getMultisigInfoFromPsbt(psbtBase64: string) {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  if (psbt.data.inputs.length === 0) {
    return null
  }

  const [firstInput] = psbt.data.inputs
  const script = firstInput.witnessScript || firstInput.redeemScript

  if (!script) {
    return null
  }

  const decompiled = bitcoinjs.script.decompile(script)
  const nOp = decompiled?.at(-2)
  if (!decompiled || decompiled.length < 4 || nOp === undefined) {
    return null
  }

  const [mOp] = decompiled

  const m = bitcoinjs.script.number.decode(
    typeof mOp === 'number' ? Buffer.from([mOp - OP_N_OFFSET]) : mOp
  )
  const n = bitcoinjs.script.number.decode(
    typeof nOp === 'number' ? Buffer.from([nOp - OP_N_OFFSET]) : nOp
  )

  return { required: m, total: n }
}

export function getCollectedSignerPubkeys(psbtBase64: string) {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)

  const signerPubkeys = new Set<string>()

  if (psbt.data.inputs) {
    for (const input of psbt.data.inputs) {
      if (input.partialSig && input.partialSig.length > 0) {
        for (const sig of input.partialSig) {
          signerPubkeys.add(hex.encode(sig.pubkey))
        }
      }
    }
  }

  return signerPubkeys
}

export function extractIndividualSignedPsbts(
  combinedPsbtBase64: string,
  originalPsbtBase64: string
): Record<number, string> {
  const combinedPsbt = bitcoinjs.Psbt.fromBase64(combinedPsbtBase64)

  const individualSignedPsbts: Record<number, string> = {}

  const signerPubkeys = getCollectedSignerPubkeys(combinedPsbtBase64)
  const signerPubkeyArray = [...signerPubkeys]

  for (const [index, pubkey] of signerPubkeyArray.entries()) {
    const individualPsbt = bitcoinjs.Psbt.fromBase64(originalPsbtBase64)

    for (const [inputIndex, input] of combinedPsbt.data.inputs.entries()) {
      if (input.partialSig && input.partialSig.length > 0) {
        const signerSigs = input.partialSig.filter(
          (sig) => hex.encode(sig.pubkey) === pubkey
        )

        if (signerSigs.length > 0) {
          individualPsbt.updateInput(inputIndex, {
            partialSig: signerSigs
          })
        }
      }
    }

    individualSignedPsbts[index] = individualPsbt.toBase64()
  }

  return individualSignedPsbts
}

export function validateNormalizedPsbt(
  signedPsbt: string,
  account: Account,
  cosignerIndex: number,
  decryptedKey?: Key
): boolean | null {
  if (!signedPsbt || signedPsbt.trim().length === 0) {
    return null
  }
  try {
    const psbtToValidate = normalizePsbtToBase64(signedPsbt)
    return account.policyType === 'multisig'
      ? validateSignedPSBTForCosigner(
          psbtToValidate,
          account,
          cosignerIndex,
          decryptedKey
        )
      : validateSignedPSBT(psbtToValidate, account)
  } catch {
    return false
  }
}

export function normalizePsbtToBase64(psbt: string): string {
  if (psbt.toLowerCase().startsWith(PSBT_MAGIC_HEX)) {
    return Buffer.from(psbt, 'hex').toString('base64')
  }
  if (
    !psbt.startsWith(PSBT_MAGIC_BASE64) &&
    /^[a-fA-F0-9]+$/.test(psbt) &&
    psbt.length > 100
  ) {
    try {
      return Buffer.from(psbt, 'hex').toString('base64')
    } catch {
      return psbt
    }
  }
  return psbt
}

function validateSignedPSBT(psbtBase64: string, account: Account): boolean {
  let psbt: bitcoinjs.Psbt | undefined
  try {
    psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  } catch {
    return false
  }

  if (!hasValidStructure(psbt)) {
    return false
  }

  if (!validateInputsAndOutputs(psbt)) {
    return false
  }

  return account.policyType === 'multisig'
    ? validateMultisigPSBT(psbt)
    : validateSinglesigPSBT(psbt)
}

export function validateSignedPSBTForCosigner(
  psbtBase64: string,
  account: Account,
  cosignerIndex: number,
  decryptedKey?: Key
): boolean {
  if (!validateSignedPSBT(psbtBase64, account)) {
    return false
  }

  if (account.policyType !== 'multisig') {
    return true
  }

  if (!account.keys || !account.keys[cosignerIndex]) {
    return true
  }

  try {
    const selectedAccountKey = account.keys[cosignerIndex]
    const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
    const keyToUse = decryptedKey || selectedAccountKey
    return validateCosignerSignature(psbt, keyToUse)
  } catch {
    return false
  }
}

function hasValidStructure(psbt: bitcoinjs.Psbt) {
  return !!(
    psbt.data.inputs &&
    psbt.data.inputs.length > 0 &&
    psbt.data.outputs &&
    psbt.data.outputs.length > 0
  )
}

function validateMultisigPSBT(psbt: bitcoinjs.Psbt) {
  try {
    return psbt.data.inputs.every(validateMultisigInput)
  } catch {
    return false
  }
}

function validateSinglesigPSBT(psbt: bitcoinjs.Psbt) {
  try {
    return psbt.data.inputs.every(validateSinglesigInput)
  } catch {
    return false
  }
}

function validateMultisigInput(
  input: bitcoinjs.Psbt['data']['inputs'][number]
) {
  if (!input.witnessScript) {
    return false
  }

  if (!input.witnessUtxo && !input.nonWitnessUtxo) {
    return false
  }

  const scriptInfo = parseWitnessScript(input.witnessScript)
  if (!scriptInfo) {
    return false
  }

  if (!isValidScriptInfo(scriptInfo)) {
    return false
  }

  const signatureCount = countSignatures(input.partialSig)
  if (!isValidMultisigSignatureCount(signatureCount, scriptInfo.totalKeys)) {
    return false
  }

  return validateSignatureFormat(input.partialSig)
}

function validateSinglesigInput(
  input: bitcoinjs.Psbt['data']['inputs'][number]
) {
  if (!input.witnessUtxo && !input.nonWitnessUtxo) {
    return false
  }

  if (input.witnessScript) {
    return false
  }

  const signatureCount = countSignatures(input.partialSig)
  if (signatureCount !== 1) {
    return false
  }

  return validateSignatureFormat(input.partialSig)
}

function validateInputsAndOutputs(psbt: bitcoinjs.Psbt) {
  try {
    const inputsValid = psbt.data.inputs.every(validateInput)
    const outputsValid = psbt.data.outputs.every(validateOutput)
    return inputsValid && outputsValid
  } catch {
    return false
  }
}

function validateInput(
  input: bitcoinjs.Psbt['data']['inputs'][number]
): boolean {
  if (!input.witnessUtxo && !input.nonWitnessUtxo) {
    return false
  }

  if (input.witnessUtxo && !isValidWitnessUtxo(input.witnessUtxo)) {
    return false
  }

  if (input.nonWitnessUtxo && !isValidNonWitnessUtxo(input.nonWitnessUtxo)) {
    return false
  }

  return true
}

function validateOutput(
  output: bitcoinjs.Psbt['data']['outputs'][number]
): boolean {
  return !!output
}

function isValidWitnessUtxo(witnessUtxo: {
  script: Uint8Array
  value: bigint
}): boolean {
  return !!(
    witnessUtxo.script &&
    witnessUtxo.value !== undefined &&
    witnessUtxo.value > 0n
  )
}

function isValidNonWitnessUtxo(nonWitnessUtxo: Uint8Array): boolean {
  return !!(nonWitnessUtxo && nonWitnessUtxo.length > 0)
}

// Reads the m-of-n of a multisig witness script; null when it is not one.
export function parseWitnessScript(witnessScript: Uint8Array) {
  const script = bitcoinjs.script.decompile(witnessScript)
  if (!script || script.length < MIN_MULTISIG_SCRIPT_CHUNKS) {
    return null
  }

  const [op] = script
  if (typeof op !== 'number' || !isValidOpCode(op)) {
    return null
  }

  const threshold = op - OP_N_OFFSET
  const totalKeys = countPublicKeysInScript(script)

  return { threshold, totalKeys }
}

function isValidOpCode(op: number): boolean {
  return op >= bitcoinjs.opcodes.OP_1 && op <= bitcoinjs.opcodes.OP_16
}

function countPublicKeysInScript(script: (number | Uint8Array)[]): number {
  return script.filter((item) => typeof item !== 'number').length
}

function isValidScriptInfo(scriptInfo: {
  threshold: number
  totalKeys: number
}): boolean {
  return !!(
    scriptInfo.threshold > 0 &&
    scriptInfo.totalKeys > 0 &&
    scriptInfo.threshold <= scriptInfo.totalKeys
  )
}

function isValidMultisigSignatureCount(
  signatureCount: number,
  totalKeys: number
): boolean {
  return signatureCount > 0 && signatureCount <= totalKeys
}

function countSignatures(
  partialSig: bitcoinjs.Psbt['data']['inputs'][number]['partialSig']
): number {
  if (!partialSig) {
    return 0
  }
  return Array.isArray(partialSig) ? partialSig.length : 1
}

function validateSignatureFormat(
  partialSig: bitcoinjs.Psbt['data']['inputs'][number]['partialSig']
) {
  if (!partialSig) {
    return true
  }

  const sigs = Array.isArray(partialSig) ? partialSig : [partialSig]

  return sigs.every(isValidSignature)
}

function isValidSignature(
  sig: NonNullable<
    bitcoinjs.Psbt['data']['inputs'][number]['partialSig']
  >[number]
) {
  if (!sig.pubkey || !sig.signature) {
    return false
  }

  const sigLength = sig.signature.length
  return (
    sigLength >= MIN_PARTIAL_SIGNATURE_BYTES &&
    sigLength <= MAX_PARTIAL_SIGNATURE_BYTES
  )
}

function validateCosignerSignature(
  psbt: bitcoinjs.Psbt,
  cosignerKey: Key
): boolean {
  const cosignerPublicKey = extractCosignerPublicKey(psbt, cosignerKey)

  if (!cosignerPublicKey) {
    return false
  }

  const hasSignature = checkSignatureForPublicKey(psbt, cosignerPublicKey)

  return hasSignature
}

// False too when the PSBT doesn't name the cosigner's public key: whether the
// signature is there can't be told then.
export function lacksCosignerSignature(psbtBase64: string, cosignerKey: Key) {
  const psbt = bitcoinjs.Psbt.fromBase64(psbtBase64)
  const cosignerPublicKey = extractCosignerPublicKey(psbt, cosignerKey)
  return (
    cosignerPublicKey !== '' &&
    !checkSignatureForPublicKey(psbt, cosignerPublicKey)
  )
}

function extractCosignerPublicKey(
  psbt: bitcoinjs.Psbt,
  cosignerKey: Key
): string {
  if (typeof cosignerKey.secret === 'string') {
    return extractPublicKeyFromEncryptedKey(psbt, cosignerKey)
  }

  if (typeof cosignerKey.secret === 'object') {
    return extractPublicKeyFromDecryptedKey(psbt, cosignerKey.secret)
  }

  return ''
}

function extractPublicKeyFromEncryptedKey(
  psbt: bitcoinjs.Psbt,
  cosignerKey: Key
): string {
  const cosignerFingerprint = cosignerKey.fingerprint
  if (!cosignerFingerprint) {
    return ''
  }

  return findDerivedPublicKey(psbt, cosignerFingerprint)
}

function extractPublicKeyFromDecryptedKey(
  psbt: bitcoinjs.Psbt,
  secret: Secret
) {
  const innerFingerprint = secret.fingerprint
  if (!innerFingerprint) {
    return ''
  }

  return findDerivedPublicKey(psbt, innerFingerprint)
}

export function findDerivedPublicKey(
  psbt: bitcoinjs.Psbt,
  fingerprint: string
) {
  for (const input of psbt.data.inputs) {
    const publicKey = findPublicKeyInInput(input, fingerprint)
    if (publicKey) {
      return publicKey
    }
  }

  return ''
}

function findPublicKeyInInput(
  input: bitcoinjs.Psbt['data']['inputs'][number],
  fingerprint: string
): string {
  if (!input.bip32Derivation) {
    return ''
  }

  for (const derivation of input.bip32Derivation) {
    const derivationFingerprint = hex.encode(derivation.masterFingerprint)

    if (derivationFingerprint === fingerprint) {
      return hex.encode(derivation.pubkey)
    }
  }

  return ''
}

function checkSignatureForPublicKey(psbt: bitcoinjs.Psbt, publicKey: string) {
  return psbt.data.inputs.some((input) =>
    hasSignatureFromPublicKey(input, publicKey)
  )
}

function hasSignatureFromPublicKey(
  input: bitcoinjs.Psbt['data']['inputs'][number],
  publicKey: string
): boolean {
  if (!input.partialSig || input.partialSig.length === 0) {
    return false
  }

  const signatures = Array.isArray(input.partialSig)
    ? input.partialSig
    : [input.partialSig]

  return signatures.some(
    (sig: { pubkey: Uint8Array; signature: Uint8Array }) => {
      if (!sig.pubkey) {
        return false
      }
      const sigPublicKey = hex.encode(sig.pubkey)
      return sigPublicKey === publicKey
    }
  )
}

type SignedPsbtMatch = {
  cosignerIndex: number
  signedPsbtBase64: string
  matchMethod: 'pubkey' | 'validation'
}

export function combineSignedPsbtsPerCosigner(
  signedPsbts: Pick<SignedPsbtMatch, 'cosignerIndex' | 'signedPsbtBase64'>[]
) {
  const psbtsByCosigner = new Map<number, string[]>()
  for (const { cosignerIndex, signedPsbtBase64 } of signedPsbts) {
    psbtsByCosigner.set(cosignerIndex, [
      ...(psbtsByCosigner.get(cosignerIndex) ?? []),
      signedPsbtBase64
    ])
  }
  return new Map<number, string>(
    [...psbtsByCosigner].map(([cosignerIndex, psbts]) => [
      cosignerIndex,
      psbts.length > 1 ? combinePsbts(psbts) : psbts[0]
    ])
  )
}

export function matchSignedPsbtsToCosigners(
  signedPsbts: Record<number, string>,
  pubkeyToCosignerIndex: Map<string, number>,
  account: Account,
  decryptedKeys: Key[],
  existingSignedPsbts: Map<number, string>
) {
  const matches: SignedPsbtMatch[] = []

  for (const indivBase64 of Object.values(signedPsbts)) {
    const indivPubkeys = getCollectedSignerPubkeys(indivBase64)
    let matched = false
    for (const pubkey of indivPubkeys) {
      const cosignerIndex = pubkeyToCosignerIndex.get(pubkey)
      if (cosignerIndex === undefined) {
        continue
      }

      const existing = existingSignedPsbts.get(cosignerIndex)
      if (existing && existing.trim().length > 0) {
        continue
      }

      matches.push({
        cosignerIndex,
        matchMethod: 'pubkey',
        signedPsbtBase64: indivBase64
      })
      matched = true
      break
    }

    if (matched) {
      continue
    }

    const totalCosigners = account.keys?.length || 0
    for (let cosIdx = 0; cosIdx < totalCosigners; cosIdx += 1) {
      const isValid = validateSignedPSBTForCosigner(
        indivBase64,
        account,
        cosIdx,
        decryptedKeys[cosIdx]
      )
      if (!isValid) {
        continue
      }

      const existing = existingSignedPsbts.get(cosIdx)
      if (existing && existing.trim().length > 0) {
        break
      }

      matches.push({
        cosignerIndex: cosIdx,
        matchMethod: 'validation',
        signedPsbtBase64: indivBase64
      })
      break
    }
  }

  return matches
}

// True when the input carries at least the threshold number of partial
// signatures its multisig witness script requires. Inputs without a witness
// script are considered ready.
export function hasEnoughSignatures(input: PsbtInputWithSignatures) {
  if (!input.witnessScript) {
    return true
  }
  const parsed = parseWitnessScript(input.witnessScript)
  if (!parsed) {
    return false
  }
  return (input.partialSig?.length ?? 0) >= parsed.threshold
}

// A unique id shown in place of a txid that could not be read, e.g.
// `PSBT-lq2x9k` or, with a `tag`, `PSBT-ERROR-lq2x9k`.
export function createPlaceholderTransactionId(tag?: string) {
  return ['PSBT', tag, Date.now().toString(36)].filter(Boolean).join('-')
}

// The PSBT's txid, or a unique placeholder id when it cannot be extracted.
export function generateTransactionId(psbtBase64: string) {
  return (
    extractTransactionIdFromPSBT(psbtBase64) || createPlaceholderTransactionId()
  )
}

// Maps each PSBT input pubkey to the index of the account key (cosigner)
// that derived it, matched through the BIP32 master fingerprint.
// `keyFingerprints[i]` is the master fingerprint of account key `i`.
export function buildPubkeyToCosignerIndex(
  psbt: bitcoinjs.Psbt,
  keyFingerprints: (string | undefined)[]
) {
  const pubkeyToCosignerIndex = new Map<string, number>()
  for (const input of psbt.data.inputs) {
    for (const derivation of input.bip32Derivation ?? []) {
      const cosignerIndex = keyFingerprints.indexOf(
        hex.encode(derivation.masterFingerprint)
      )
      if (cosignerIndex !== -1) {
        pubkeyToCosignerIndex.set(hex.encode(derivation.pubkey), cosignerIndex)
      }
    }
  }
  return pubkeyToCosignerIndex
}

// Keeps only the cosigners that have a non-empty signed PSBT.
export function getCollectedSignedPsbts(signedPsbts: Map<number, string>) {
  return new Map(
    [...signedPsbts].filter(([, psbt]) => psbt && psbt.trim().length > 0)
  )
}

export function countValidSignatures(validationResults: Map<number, boolean>) {
  return [...validationResults.values()].filter(Boolean).length
}

// True when a multisig account has at least `keysRequired` valid signatures.
export function hasAllRequiredSignatures(
  account: Account | undefined,
  validationResults: Map<number, boolean>
) {
  if (!account || account.policyType !== 'multisig' || !account.keys) {
    return false
  }
  const requiredSignatures = account.keysRequired || account.keys.length
  return countValidSignatures(validationResults) >= requiredSignatures
}

// A failed PSBT operation: the i18n key (and params) of what to tell the user.
type ErrorKeyResult = {
  errorKey: string
  errorParams?: Record<string, number>
}

type CombineAndFinalizeResult =
  | { hex: string; psbtBase64: string }
  | ErrorKeyResult

// Combines cosigner-signed PSBTs into the original (the PSBT under review),
// finalizes it and extracts the signed transaction hex. The returned PSBT is
// the combined one before finalizing, which drops who signed: other cosigners
// and devices read the signatures from it. Failures return an i18n key to show
// the user.
export function combineAndFinalizePsbts(
  originalPsbtBase64: string | undefined,
  signedPsbtsBase64: string[]
): CombineAndFinalizeResult {
  if (!originalPsbtBase64) {
    return { errorKey: 'common.error.noOriginalPSBT' }
  }
  if (signedPsbtsBase64.length === 0) {
    return { errorKey: 'common.error.noSignedPSBTs' }
  }

  const combinedPsbt = readPsbtOrNull(originalPsbtBase64)
  if (!combinedPsbt) {
    return { errorKey: 'common.error.combinePSBTs' }
  }
  for (const [index, signedPsbtBase64] of signedPsbtsBase64.entries()) {
    try {
      combinedPsbt.combine(bitcoinjs.Psbt.fromBase64(signedPsbtBase64))
    } catch {
      return {
        errorKey: 'transaction.preview.errorCombiningPsbt',
        errorParams: { index: index + 1 }
      }
    }
  }

  if (!combinedPsbt.data.inputs.every(hasEnoughSignatures)) {
    return { errorKey: 'transaction.preview.notEnoughSignatures' }
  }

  const psbtBase64 = combinedPsbt.toBase64()
  try {
    combinedPsbt.finalizeAllInputs()
  } catch {
    return { errorKey: 'common.error.finalizeTransaction' }
  }

  try {
    return { hex: combinedPsbt.extractTransaction().toHex(), psbtBase64 }
  } catch {
    return { errorKey: 'common.error.extractTransaction' }
  }
}

// Binds scanned or pasted data (hex or base64 PSBT, or raw transaction hex)
// to the PSBT under review. A PSBT is combined with it via
// `convertPsbtToFinalTransaction` (which throws on mismatch); a raw transaction
// must spend and pay exactly what the PSBT does; anything else is rejected.
// Returns null when the data does not match, so a swapped QR/clipboard/NFC tag
// cannot substitute what gets broadcast.
export function bindScannedDataToPsbt(
  data: string,
  originalPsbtBase64: string | undefined,
  convertPsbtToFinalTransaction: (psbtHex: string) => string
) {
  const processedData = psbtBase64ToHex(stripBitcoinPrefix(data.trim()))

  if (processedData.toLowerCase().startsWith(PSBT_MAGIC_HEX)) {
    return originalPsbtBase64
      ? convertOrNull(convertPsbtToFinalTransaction, processedData)
      : processedData
  }

  if (!originalPsbtBase64) {
    return processedData
  }

  if (
    !HEX_PATTERN.test(processedData) ||
    !signedTransactionMatchesPsbt(originalPsbtBase64, processedData)
  ) {
    return null
  }

  return processedData
}

type BindImportedSignatureResult = { boundData: string } | ErrorKeyResult

// Binds data imported into a signature slot to the PSBT under review, or
// returns the i18n key of why it was rejected. A cosigner slot keeps the PSBT
// combined with the one under review but unfinalized, so its signatures can be
// validated and combined with the others; it needs a PSBT under review. Only
// the watch-only import is finalized for broadcast.
export function bindImportedSignature(
  data: string,
  originalPsbtBase64: string | undefined,
  isWatchOnly: boolean,
  convertPsbtToFinalTransaction: (psbtHex: string) => string
): BindImportedSignatureResult {
  if (isWatchOnly) {
    return toBindResult(
      () =>
        bindScannedDataToPsbt(
          data,
          originalPsbtBase64,
          convertPsbtToFinalTransaction
        ),
      requireAnySignature
    )
  }
  if (!originalPsbtBase64) {
    return { errorKey: 'common.error.noOriginalPSBT' }
  }
  return toBindResult(
    () =>
      bindScannedDataToPsbt(data, originalPsbtBase64, (psbtHex) =>
        combinePsbts([
          originalPsbtBase64,
          Buffer.from(psbtHex, 'hex').toString('base64')
        ])
      ),
    requireCosignerPsbt
  )
}

// A cosigner slot keeps the bound PSBT (combined with the one under review,
// unfinalized). A matching raw transaction is rejected: it carries no PSBT
// signatures to validate or combine.
function requireCosignerPsbt(boundData: string): BindImportedSignatureResult {
  if (!boundData.startsWith(PSBT_MAGIC_BASE64)) {
    return { errorKey: 'transaction.preview.cosignerRequiresPsbt' }
  }
  return { boundData }
}

function requireAnySignature(boundData: string): BindImportedSignatureResult {
  if (!hasAnySignature(boundData)) {
    return { errorKey: 'transaction.preview.unsignedPsbt' }
  }
  return { boundData }
}

// Runs a binding: null (no match) becomes a transaction mismatch, a throw a
// processing error; bound data goes through `classify`.
function toBindResult(
  bind: () => string | null,
  classify: (boundData: string) => BindImportedSignatureResult
): BindImportedSignatureResult {
  try {
    const boundData = bind()
    if (boundData === null) {
      return { errorKey: 'common.error.transactionMismatch' }
    }
    return classify(boundData)
  } catch {
    return { errorKey: 'common.error.processScannedData' }
  }
}

function psbtBase64ToHex(data: string) {
  if (!data.startsWith(PSBT_MAGIC_BASE64)) {
    return data
  }
  return Buffer.from(data, 'base64').toString('hex')
}

function readPsbtOrNull(psbtBase64: string) {
  try {
    return bitcoinjs.Psbt.fromBase64(psbtBase64)
  } catch {
    return null
  }
}

function convertOrNull(
  convertPsbtToFinalTransaction: (psbtHex: string) => string,
  psbtHex: string
) {
  try {
    return convertPsbtToFinalTransaction(psbtHex)
  } catch {
    return null
  }
}

// The txid of a built PSBT, or `fallback` when there is none or it can't be read.
export function getPsbtTxidOrFallback(
  psbt: { txid: () => string } | undefined,
  fallback: string
) {
  if (!psbt) {
    return fallback
  }
  try {
    return psbt.txid() || fallback
  } catch {
    return fallback
  }
}

// Why reading a PSBT with the account's keys failed: it belongs to another
// account, it is malformed, or the enhanced reading failed for another reason.
export function getPsbtExtractionNotice(error: unknown): Notice {
  const errorMessage = error instanceof Error ? error.message : ''

  if (
    errorMessage.includes('fingerprint') ||
    errorMessage.includes('derivation') ||
    errorMessage.includes('not match')
  ) {
    return { key: 'transaction.preview.psbtNotMatchAccount', type: 'warning' }
  }
  if (
    errorMessage.includes('Invalid PSBT') ||
    errorMessage.includes('malformed')
  ) {
    return { key: 'transaction.preview.psbtInvalidFormat', type: 'error' }
  }
  return { key: 'transaction.preview.psbtEnhancedFailed', type: 'warning' }
}

// The PSBT under review combined with every signature collected so far, to
// share with the other cosigners, or the i18n key of why it could not be.
export function combineSignaturesForSharing(
  originalPsbtBase64: string | undefined,
  signedPsbts: Map<number, string>
): { psbtBase64: string } | ErrorKeyResult {
  if (!originalPsbtBase64) {
    return { errorKey: 'account.nostrSync.transactionDataNotAvailable' }
  }
  try {
    return {
      psbtBase64: combinePsbts([
        originalPsbtBase64,
        ...getCollectedSignedPsbts(signedPsbts).values()
      ])
    }
  } catch {
    return { errorKey: 'account.nostrSync.failedToSendTransactionData' }
  }
}

// Validates each collected cosigner signature against the account's keys.
// `failedCosigners` lists the cosigners whose signature could not be checked
// at all (as opposed to checked and found invalid).
export function validateCosignerSignatures(
  signedPsbts: Map<number, string>,
  account: Account | undefined,
  decryptedKeys: Key[]
) {
  const results = new Map<number, boolean>()
  const failedCosigners: number[] = []
  if (!account) {
    return { failedCosigners, results }
  }

  for (const [cosignerIndex, signedPsbt] of signedPsbts.entries()) {
    if (!signedPsbt.trim()) {
      continue
    }
    try {
      results.set(
        cosignerIndex,
        validateSignedPSBTForCosigner(
          signedPsbt,
          account,
          cosignerIndex,
          decryptedKeys[cosignerIndex]
        )
      )
    } catch {
      failedCosigners.push(cosignerIndex)
      results.set(cosignerIndex, false)
    }
  }
  return { failedCosigners, results }
}
