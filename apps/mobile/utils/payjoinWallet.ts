import { hex } from '@scure/base'
import * as bitcoinjs from 'bitcoinjs-lib'

import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { PayjoinWalletCallbacks } from '@/types/payjoin'
import type { Network } from '@/types/settings/blockchain'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { payeesFromOutputs } from '@/utils/brantaPayee'
import { filterPayjoinContributeUtxos } from '@/utils/payjoinUtxos'
import { addressForScript, parseTransaction } from '@/utils/psbtInspection'

function utxoScriptHex(utxo: Utxo): string {
  if (!utxo.script) {
    return ''
  }
  if (typeof utxo.script === 'string') {
    return utxo.script
  }
  return hex.encode(Uint8Array.from(utxo.script))
}

function addressScriptHex(
  address: string,
  network: bitcoinjs.Network
): string | undefined {
  try {
    return hex.encode(bitcoinjs.address.toOutputScript(address, network))
  } catch {
    return undefined
  }
}

function buildOwnedScriptSet(
  utxos: Utxo[],
  addresses: string[],
  network: bitcoinjs.Network
): Set<string> {
  const owned = new Set<string>()
  for (const utxo of utxos) {
    const scriptHex = utxoScriptHex(utxo)
    if (scriptHex) {
      owned.add(scriptHex)
    }
    if (utxo.addressTo) {
      const fromAddress = addressScriptHex(utxo.addressTo, network)
      if (fromAddress) {
        owned.add(fromAddress)
      }
    }
  }
  for (const address of addresses) {
    const scriptHex = addressScriptHex(address, network)
    if (scriptHex) {
      owned.add(scriptHex)
    }
  }
  return owned
}

function buildPayjoinWalletCallbacks(params: {
  utxos: Utxo[]
  transactions?: Transaction[]
  outputs?: Output[]
  network: bitcoinjs.Network
  ownedAddresses?: string[]
  hasSeenInput: (outpoint: string) => boolean
  markInputSeen: (outpoint: string) => void
  signPsbt: (psbtBase64: string) => string | Promise<string>
}): PayjoinWalletCallbacks & {
  outputScriptsHex: string[]
  ownedScriptsHex: string[]
} {
  const contributeUtxos = params.transactions
    ? filterPayjoinContributeUtxos(params.utxos, params.transactions)
    : params.utxos
  const ownedScripts = buildOwnedScriptSet(
    params.utxos,
    params.ownedAddresses ?? [],
    params.network
  )

  const outputScriptsHex = (params.outputs ?? [])
    .map((output) => addressScriptHex(output.to, params.network))
    .filter((script): script is string => !!script)

  return {
    hasSeenInput: params.hasSeenInput,
    isScriptOwned: (scriptHex) => ownedScripts.has(scriptHex),
    listCandidateOutpoints: () =>
      contributeUtxos
        .map((utxo) => {
          const fromScript = utxoScriptHex(utxo)
          const fromAddress = utxo.addressTo
            ? addressScriptHex(utxo.addressTo, params.network)
            : undefined
          return {
            scriptHex: fromScript || fromAddress || '',
            txid: utxo.txid,
            value: utxo.value,
            vout: utxo.vout
          }
        })
        .filter((candidate) => !!candidate.scriptHex),
    markInputSeen: params.markInputSeen,
    outputScriptsHex,
    ownedScriptsHex: [...ownedScripts],
    payeeVerified: payeesFromOutputs(params.outputs ?? []).length > 0,
    signPsbt: params.signPsbt
  }
}

type PayjoinMovedPayment = {
  enteredAddress: string
  /** Missing when the new output has no address form. */
  paidAddress?: string
}

type FindPayjoinMovedPaymentOptions = {
  originalPsbtBase64?: string
  ownedAddresses?: Iterable<string>
}

function psbtOutputScriptsHex(psbtBase64: string): string[] {
  try {
    return bitcoinjs.Psbt.fromBase64(psbtBase64).txOutputs.map(({ script }) =>
      hex.encode(script)
    )
  } catch {
    return []
  }
}

/** The payment a receiver moved to an address the user did not enter. */
function findPayjoinMovedPayment(
  outputs: Pick<Output, 'to'>[],
  signedTxHex: string,
  network: Network,
  options?: FindPayjoinMovedPaymentOptions
): PayjoinMovedPayment | undefined {
  const paidOutputs = parseTransaction(signedTxHex)?.outs ?? []
  if (paidOutputs.length === 0) {
    return undefined
  }
  const btcNetwork = bitcoinjsNetwork(network)
  const entered = outputs.map(({ to }) => ({
    address: to,
    scriptHex: addressScriptHex(to, btcNetwork)
  }))
  const paidScripts = new Set(
    paidOutputs.map(({ script }) => hex.encode(script))
  )
  const unpaid = entered.find(
    ({ scriptHex }) => !!scriptHex && !paidScripts.has(scriptHex)
  )
  if (!unpaid) {
    return undefined
  }
  const knownScripts = new Set<string>()
  for (const { scriptHex } of entered) {
    if (scriptHex) {
      knownScripts.add(scriptHex)
    }
  }
  for (const address of options?.ownedAddresses ?? []) {
    const scriptHex = addressScriptHex(address, btcNetwork)
    if (scriptHex) {
      knownScripts.add(scriptHex)
    }
  }
  if (options?.originalPsbtBase64) {
    for (const scriptHex of psbtOutputScriptsHex(options.originalPsbtBase64)) {
      knownScripts.add(scriptHex)
    }
  }
  const moved = paidOutputs.find(
    ({ script }) => !knownScripts.has(hex.encode(script))
  )
  return {
    enteredAddress: unpaid.address,
    paidAddress: moved
      ? (addressForScript(moved.script, network) ?? undefined)
      : undefined
  }
}

export {
  addressScriptHex,
  buildPayjoinWalletCallbacks,
  findPayjoinMovedPayment,
  utxoScriptHex
}
