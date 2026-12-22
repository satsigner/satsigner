import * as bitcoinjs from 'bitcoinjs-lib'

import type { PayjoinBip78Error, PayjoinBip78ErrorCode } from '@/types/payjoin'
import { bytesEqual } from '@/utils/byteArray'
import { isRecord } from '@/utils/object'

type ValidateProposalResult = { ok: true } | { ok: false; reason: string }

function outpointKey(txid: string, vout: number): string {
  return `${txid}:${vout}`
}

/** Hermes may lack TypedArray.toReversed — use Buffer.reverse() instead. */
function txidFromPsbtInputHash(hash: Buffer | Uint8Array): string {
  // eslint-disable-next-line unicorn/no-array-reverse -- Hermes lacks TypedArray#toReversed
  return Buffer.from(hash).reverse().toString('hex')
}

/**
 * Minimal BIP78 proposal sanity checks when the native PDK validator is
 * unavailable. Full validation belongs in rust-payjoin; this guards the
 * TypeScript BIP78 HTTP path used in tests and as a fallback.
 */
function scriptHexOf(output: { script: Buffer | Uint8Array }): string {
  return Buffer.from(output.script).toString('hex')
}

function findPaymentIndices(
  original: bitcoinjs.Psbt,
  paymentScriptsHex: string[]
): number[] {
  const paymentScripts = new Set(paymentScriptsHex)
  return original.txOutputs
    .map((output, index) => ({ index, scriptHex: scriptHexOf(output) }))
    .filter((entry) => paymentScripts.has(entry.scriptHex))
    .map((entry) => entry.index)
}

/**
 * The output the receiver moved to another of its scripts. Only the single
 * output that pays someone else can move, and only in place: with several
 * payees the receiver could otherwise claim a payment meant for another one.
 */
function findSubstitutedIndex(params: {
  original: bitcoinjs.Psbt
  proposal: bitcoinjs.Psbt
  paymentIndices: number[]
  disableOutputSubstitution: boolean
  isScriptOwned: (scriptHex: string) => boolean
}): number | undefined {
  const { original, proposal } = params
  if (
    params.disableOutputSubstitution ||
    proposal.txOutputs.length !== original.txOutputs.length
  ) {
    return undefined
  }
  const payeeIndices = params.paymentIndices.filter(
    (index) => !params.isScriptOwned(scriptHexOf(original.txOutputs[index]))
  )
  if (payeeIndices.length !== 1) {
    return undefined
  }
  const [index] = payeeIndices
  const moved = !bytesEqual(
    original.txOutputs[index].script,
    proposal.txOutputs[index].script
  )
  return moved ? index : undefined
}

/**
 * The intended payee outputs must never lose value, and must keep their script
 * unless the receiver was allowed to move it. Anchored by index so an attacker
 * output at a different position cannot masquerade as the payment.
 */
function checkPaymentOutputs(params: {
  original: bitcoinjs.Psbt
  proposal: bitcoinjs.Psbt
  paymentIndices: number[]
  substitutedIndex: number | undefined
  paymentAmountSats: number
  isScriptOwned: (scriptHex: string) => boolean
}): ValidateProposalResult {
  const { paymentIndices } = params

  if (paymentIndices.length === 0) {
    // No known payee script to anchor (self-transfer or un-plumbed caller):
    // fall back to requiring the non-owned total to cover the requested amount.
    const paidToNonOwned = params.proposal.txOutputs
      .filter((output) => !params.isScriptOwned(scriptHexOf(output)))
      .reduce((sum, output) => sum + output.value, 0n)
    if (paidToNonOwned > 0n && paidToNonOwned < params.paymentAmountSats) {
      return { ok: false, reason: 'receiver payment amount reduced' }
    }
    return { ok: true }
  }

  const singlePayment = paymentIndices.length === 1
  for (const index of paymentIndices) {
    const originalOut = params.original.txOutputs[index]
    const proposalOut = params.proposal.txOutputs[index]
    const keepsPayee =
      index === params.substitutedIndex ||
      (!!proposalOut && bytesEqual(originalOut.script, proposalOut.script))
    if (!keepsPayee) {
      return { ok: false, reason: 'payment output substituted or removed' }
    }
    if (proposalOut.value < originalOut.value) {
      return { ok: false, reason: 'receiver payment amount reduced' }
    }
    if (singlePayment && proposalOut.value < params.paymentAmountSats) {
      return { ok: false, reason: 'receiver payment amount reduced' }
    }
  }
  return { ok: true }
}

function sumNewInputValues(
  proposal: bitcoinjs.Psbt,
  originalOutpoints: Set<string>
): bigint {
  return proposal.txInputs
    .map((input, index) => {
      const key = outpointKey(txidFromPsbtInputHash(input.hash), input.index)
      if (originalOutpoints.has(key)) {
        return 0n
      }
      return proposal.data.inputs[index]?.witnessUtxo?.value ?? 0n
    })
    .reduce((sum, value) => sum + value, 0n)
}

function sumPaymentIncrease(
  original: bitcoinjs.Psbt,
  proposal: bitcoinjs.Psbt,
  paymentIndices: number[]
): bigint {
  return paymentIndices
    .map(
      (index) =>
        proposal.txOutputs[index].value - original.txOutputs[index].value
    )
    .reduce((sum, value) => sum + value, 0n)
}

/**
 * Sender-owned change may only shrink by what the receiver actually added to
 * the transaction: its new inputs minus what it pays itself, in new outputs or
 * in a larger payment. Without this bound a receiver could drain the sender's
 * change to miner fees or to itself.
 */
function checkSenderChange(params: {
  original: bitcoinjs.Psbt
  proposal: bitcoinjs.Psbt
  originalOutpoints: Set<string>
  paymentIndices: number[]
  substitutedIndex: number | undefined
  isScriptOwned: (scriptHex: string) => boolean
}): ValidateProposalResult {
  const originalScripts = new Set(params.original.txOutputs.map(scriptHexOf))
  const newInputSats = sumNewInputValues(
    params.proposal,
    params.originalOutpoints
  )
  const newOutputSats = params.proposal.txOutputs
    .filter(
      (output, index) =>
        index !== params.substitutedIndex &&
        !originalScripts.has(scriptHexOf(output))
    )
    .reduce((sum, output) => sum + output.value, 0n)
  const paymentIncreaseSats = sumPaymentIncrease(
    params.original,
    params.proposal,
    params.paymentIndices
  )
  const receiverNetContribution =
    newInputSats - newOutputSats - paymentIncreaseSats
  const maxChangeDecrease =
    receiverNetContribution > 0n ? receiverNetContribution : 0n

  for (const originalOut of params.original.txOutputs) {
    if (!params.isScriptOwned(scriptHexOf(originalOut))) {
      continue
    }
    const matched = params.proposal.txOutputs.find((output) =>
      bytesEqual(output.script, originalOut.script)
    )
    const proposalChange = matched?.value ?? 0n
    if (originalOut.value - proposalChange > maxChangeDecrease) {
      return { ok: false, reason: 'sender change drained' }
    }
  }
  return { ok: true }
}

function validatePayjoinProposal(params: {
  originalPsbtBase64: string
  proposalPsbtBase64: string
  paymentAmountSats: number
  disableOutputSubstitution: boolean
  isScriptOwned: (scriptHex: string) => boolean
  paymentScriptsHex: string[]
}): ValidateProposalResult {
  let original: bitcoinjs.Psbt
  let proposal: bitcoinjs.Psbt
  try {
    original = bitcoinjs.Psbt.fromBase64(params.originalPsbtBase64)
    proposal = bitcoinjs.Psbt.fromBase64(params.proposalPsbtBase64)
  } catch {
    return { ok: false, reason: 'invalid psbt encoding' }
  }

  if (proposal.txInputs.length < original.txInputs.length) {
    return { ok: false, reason: 'proposal dropped original inputs' }
  }

  const originalOutpoints = new Set(
    original.txInputs.map((input) => {
      const txid = txidFromPsbtInputHash(input.hash)
      return outpointKey(txid, input.index)
    })
  )

  for (const key of originalOutpoints) {
    const found = proposal.txInputs.some((input) => {
      const txid = txidFromPsbtInputHash(input.hash)
      return outpointKey(txid, input.index) === key
    })
    if (!found) {
      return { ok: false, reason: 'proposal missing original input' }
    }
  }

  const paymentIndices = findPaymentIndices(original, params.paymentScriptsHex)
  const substitutedIndex = findSubstitutedIndex({
    disableOutputSubstitution: params.disableOutputSubstitution,
    isScriptOwned: params.isScriptOwned,
    original,
    paymentIndices,
    proposal
  })

  // Receiver must contribute an input or move the payment for a true payjoin.
  if (
    proposal.txInputs.length === original.txInputs.length &&
    substitutedIndex === undefined
  ) {
    return { ok: false, reason: 'proposal has no receiver input' }
  }

  if (params.disableOutputSubstitution) {
    if (proposal.txOutputs.length !== original.txOutputs.length) {
      return {
        ok: false,
        reason: 'output substitution disabled but outputs changed'
      }
    }
    for (let i = 0; i < original.txOutputs.length; i += 1) {
      const o = original.txOutputs[i]
      const p = proposal.txOutputs[i]
      // with pjos=0, BIP78 requires payment output script unchanged.
      if (!bytesEqual(o.script, p.script)) {
        return { ok: false, reason: 'payment output script substituted' }
      }
    }
  }

  const paymentCheck = checkPaymentOutputs({
    isScriptOwned: params.isScriptOwned,
    original,
    paymentAmountSats: params.paymentAmountSats,
    paymentIndices,
    proposal,
    substitutedIndex
  })
  if (!paymentCheck.ok) {
    return paymentCheck
  }

  return checkSenderChange({
    isScriptOwned: params.isScriptOwned,
    original,
    originalOutpoints,
    paymentIndices,
    proposal,
    substitutedIndex
  })
}

const BIP78_ERROR_CODES: readonly PayjoinBip78ErrorCode[] = [
  'unavailable',
  'not-enough-money',
  'version-unsupported',
  'original-psbt-rejected',
  'unknown'
]

function isBip78ErrorCode(value: unknown): value is PayjoinBip78ErrorCode {
  return BIP78_ERROR_CODES.some((code) => code === value)
}

function parseBip78ErrorBody(body: string): PayjoinBip78Error {
  try {
    const json: unknown = JSON.parse(body)
    if (!isRecord(json)) {
      return { errorCode: 'unknown', message: body }
    }
    return {
      errorCode: isBip78ErrorCode(json.errorCode) ? json.errorCode : 'unknown',
      message: typeof json.message === 'string' ? json.message : body
    }
  } catch {
    return { errorCode: 'unknown', message: body }
  }
}

function isSelfTransfer(params: {
  outputScriptsHex: string[]
  isScriptOwned: (scriptHex: string) => boolean
}): boolean {
  if (params.outputScriptsHex.length === 0) {
    return false
  }
  return params.outputScriptsHex.every((scriptHex) =>
    params.isScriptOwned(scriptHex)
  )
}

export { isSelfTransfer, parseBip78ErrorBody, validatePayjoinProposal }
