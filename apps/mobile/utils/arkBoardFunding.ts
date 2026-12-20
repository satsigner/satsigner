import * as bitcoinjs from 'bitcoinjs-lib'

import {
  ARK_BOARD_INTENT_MIN_LIFETIME_RATIO,
  ARK_BOARD_MAX_FUNDING_INPUTS,
  ARK_BOARD_NATIVE_SEGWIT_OUTPUT_TYPES,
  ARK_BOARD_NATIVE_SEGWIT_SCRIPT_VERSIONS
} from '@/constants/ark'
import type { Account } from '@/types/models/Account'
import type { ArkBoardFundingInfo, ArkBoardIntent } from '@/types/models/Ark'
import type { Network } from '@/types/settings/blockchain'
import {
  bitcoinjsNetwork,
  getScriptTypeFromOutputScript
} from '@/utils/bitcoin'
import { bytesEqual } from '@/utils/byteArray'
import {
  outputScriptFor,
  parsePsbt,
  parseTransaction,
  prevoutForInput,
  unsignedTxid
} from '@/utils/psbtInspection'
import type { Prevout } from '@/utils/psbtInspection'

type ArkBoardCosignRejection =
  | 'duplicateBoardOutput'
  | 'invalidBoardAddress'
  | 'invalidPsbt'
  | 'invalidSignedTx'
  | 'missingBoardOutput'
  | 'missingPrevout'
  | 'nonNativeSegwitInput'
  | 'otherBoardOutput'
  | 'tooManyInputs'
  | 'txidMismatch'

type ArkBoardCosignPsbt =
  | { ok: true; psbtBase64: string; txid: string; amountSats: number }
  | { ok: false; reason: ArkBoardCosignRejection }

type BuildArkBoardCosignPsbtParams = {
  psbtBase64: string
  signedTxHex: string
  boardAddress: string
  // Board addresses of other intents. Only one board is registered per
  // cosign, so a second board output would be broadcast unregistered.
  otherBoardAddresses: string[]
  network: Network
}

function reject(reason: ArkBoardCosignRejection): ArkBoardCosignPsbt {
  return { ok: false, reason }
}

function isNativeSegwitScript(script: Uint8Array): boolean {
  const scriptType = getScriptTypeFromOutputScript(script)
  return (
    scriptType !== null &&
    ARK_BOARD_NATIVE_SEGWIT_OUTPUT_TYPES.includes(scriptType)
  )
}

function buildUnsignedPsbt(
  source: bitcoinjs.Psbt,
  prevouts: Prevout[],
  network: Network
): bitcoinjs.Psbt {
  const psbt = new bitcoinjs.Psbt({ network: bitcoinjsNetwork(network) })
  psbt.setVersion(source.version)
  psbt.setLocktime(source.locktime)
  for (const [index, input] of source.txInputs.entries()) {
    psbt.addInput({
      hash: input.hash,
      index: input.index,
      sequence: input.sequence,
      witnessUtxo: prevouts[index]
    })
  }
  for (const output of source.txOutputs) {
    psbt.addOutput({ script: output.script, value: output.value })
  }
  return psbt
}

/**
 * Builds the PSBT the Ark server cosigns for a single-transaction board.
 *
 * The board VTXO commits to the funding txid, so every input must be native
 * segwit (no scriptSig) and the signed transaction must hash to the same txid
 * as the unsigned skeleton. Only the skeleton and prevouts are shared with the
 * server: no signatures or derivation paths leave the device.
 */
function buildArkBoardCosignPsbt({
  psbtBase64,
  signedTxHex,
  boardAddress,
  otherBoardAddresses,
  network
}: BuildArkBoardCosignPsbtParams): ArkBoardCosignPsbt {
  const source = parsePsbt(psbtBase64)
  if (!source) {
    return reject('invalidPsbt')
  }
  if (source.txInputs.length > ARK_BOARD_MAX_FUNDING_INPUTS) {
    return reject('tooManyInputs')
  }

  const prevouts = source.txInputs.map((_, index) =>
    prevoutForInput(source, index)
  )
  const knownPrevouts = prevouts.filter(
    (prevout): prevout is Prevout => prevout !== undefined
  )
  if (knownPrevouts.length !== prevouts.length) {
    return reject('missingPrevout')
  }
  if (!knownPrevouts.every((prevout) => isNativeSegwitScript(prevout.script))) {
    return reject('nonNativeSegwitInput')
  }

  const boardScript = outputScriptFor(boardAddress, network)
  if (!boardScript) {
    return reject('invalidBoardAddress')
  }
  const boardOutputs = source.txOutputs.filter((output) =>
    bytesEqual(output.script, boardScript)
  )
  if (boardOutputs.length === 0) {
    return reject('missingBoardOutput')
  }
  if (boardOutputs.length > 1) {
    return reject('duplicateBoardOutput')
  }
  const otherBoardScripts = otherBoardAddresses.flatMap((address) => {
    const script = outputScriptFor(address, network)
    return script ? [script] : []
  })
  const paysOtherBoard = source.txOutputs.some((output) =>
    otherBoardScripts.some((script) => bytesEqual(output.script, script))
  )
  if (paysOtherBoard) {
    return reject('otherBoardOutput')
  }

  const signedTx = parseTransaction(signedTxHex)
  if (!signedTx) {
    return reject('invalidSignedTx')
  }
  const cosignPsbt = buildUnsignedPsbt(source, knownPrevouts, network)
  const txid = unsignedTxid(cosignPsbt)
  if (txid !== signedTx.getId()) {
    return reject('txidMismatch')
  }

  return {
    amountSats: Number(boardOutputs[0].value),
    ok: true,
    psbtBase64: cosignPsbt.toBase64(),
    txid
  }
}

// Bech32 addresses may be written in uppercase. Both spellings pay the same
// script, so a board output must match its intent either way.
function canonicalAddress(address: string): string {
  try {
    const { data, prefix, version } = bitcoinjs.address.fromBech32(address)
    return bitcoinjs.address.toBech32(data, version, prefix)
  } catch {
    return address
  }
}

function findArkBoardIntent(
  outputAddresses: (string | undefined)[],
  boardIntents: Record<string, ArkBoardIntent>
): ArkBoardIntent | undefined {
  const intentsByAddress = new Map(
    Object.values(boardIntents).map((intent) => [
      canonicalAddress(intent.address),
      intent
    ])
  )
  for (const address of outputAddresses) {
    const intent = address
      ? intentsByAddress.get(canonicalAddress(address))
      : undefined
    if (intent) {
      return intent
    }
  }
  return undefined
}

function canAccountFundArkBoard(
  account: Pick<Account, 'keys' | 'network'>,
  network: Network
): boolean {
  if (account.network !== network || account.keys.length === 0) {
    return false
  }
  return account.keys.every(
    ({ scriptVersion }) =>
      scriptVersion !== undefined &&
      ARK_BOARD_NATIVE_SEGWIT_SCRIPT_VERSIONS.includes(scriptVersion)
  )
}

function isArkBoardIntentFresh({
  expiryHeight,
  lifetimeBlocks,
  tipHeight
}: {
  expiryHeight: number
  lifetimeBlocks: number
  tipHeight: number
}): boolean {
  const blocksLeft = expiryHeight - tipHeight
  return (
    blocksLeft > 0 &&
    blocksLeft >= lifetimeBlocks * ARK_BOARD_INTENT_MIN_LIFETIME_RATIO
  )
}

// Funding made before the cosign session existed has nothing to expire.
function hasArkBoardCosignSessionExpired(
  funding: Pick<ArkBoardFundingInfo, 'session'>,
  nowMs: number
): boolean {
  return funding.session !== undefined && nowMs >= funding.session.expiresAt
}

// A payjoin mailbox for a board must close before the board's cosign session,
// so no sender can pay the funding address once the server forgot it.
function capTtlToArkBoardCosignSession(
  ttlMs: number,
  funding: Pick<ArkBoardFundingInfo, 'session'>,
  nowMs: number
): number {
  if (!funding.session) {
    return ttlMs
  }
  return Math.min(ttlMs, funding.session.expiresAt - nowMs)
}

export {
  type ArkBoardCosignPsbt,
  type ArkBoardCosignRejection,
  buildArkBoardCosignPsbt,
  canAccountFundArkBoard,
  capTtlToArkBoardCosignSession,
  findArkBoardIntent,
  hasArkBoardCosignSessionExpired,
  isArkBoardIntentFresh
}
