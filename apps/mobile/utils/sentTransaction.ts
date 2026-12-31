import { hex } from '@scure/base'
import * as bitcoinjs from 'bitcoinjs-lib'

import { SEQUENCE_LOCKTIME_NO_RBF, SEQUENCE_RBF } from '@/constants/btc'
import { t } from '@/locales'
import type { Label } from '@/types/bips/329'
import type { Account } from '@/types/models/Account'
import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { Network } from '@/types/settings/blockchain'
import { getAccountTotalBalance } from '@/utils/account'
import {
  extractInheritedInputTags,
  formatChangeLabel,
  resolveChangeContext
} from '@/utils/autoLabel'
import { bitcoinjsNetwork } from '@/utils/bitcoin'
import { verifiedOutputPayee } from '@/utils/brantaBinding'
import {
  labelWithPayeeName,
  paymentHistoryLabel,
  selectTransactionPayee
} from '@/utils/brantaPayee'
import { removeReplacedTransaction } from '@/utils/feeReplacement'
import { getRawTransactionSizes } from '@/utils/transaction'
import { sumUtxoValues } from '@/utils/utxo'
import { annotateTransactionsWithWalletOwnership } from '@/utils/walletOwnership'

type AccountAddress = Account['addresses'][number]

/** What the builder held when its transaction reached the network. */
type SentTransaction = {
  txid: string
  inputs: Utxo[]
  outputs: Output[]
  /** Position of each builder output in the broadcast transaction. */
  vouts: (number | undefined)[]
  fee: number
  rbf: boolean
  replacesTxid?: string
  signedTx?: string
  /** Adds the Branta payee name to the labels that leave the device. */
  includePayeeName?: boolean
}

type ScriptAmount = {
  script: string | undefined
  amount: number
}

type TransactionOutput = {
  script: string
  value: number
}

/**
 * The vout of each builder output in the final transaction, which BDK and
 * Bitcoin Core shuffle. Outputs match by script and amount, then by script
 * alone (a payjoin receiver adjusts amounts). Equal outputs take the lowest
 * free vout in builder order. An output with no match gets undefined.
 */
function matchOutputVouts(
  outputs: ScriptAmount[],
  transactionOutputs: TransactionOutput[]
): (number | undefined)[] {
  const claimed = new Set<number>()

  function claim(isMatch: (output: TransactionOutput) => boolean) {
    const vout = transactionOutputs.findIndex(
      (output, index) => !claimed.has(index) && isMatch(output)
    )
    if (vout === -1) {
      return undefined
    }
    claimed.add(vout)
    return vout
  }

  const exactVouts = outputs.map(({ amount, script }) =>
    script
      ? claim((output) => output.script === script && output.value === amount)
      : undefined
  )
  return exactVouts.map((vout, index) => {
    const { script } = outputs[index]
    if (vout !== undefined || !script) {
      return vout
    }
    return claim((output) => output.script === script)
  })
}

function addressScriptHex(address: string, network: Network) {
  try {
    return hex.encode(
      bitcoinjs.address.toOutputScript(address, bitcoinjsNetwork(network))
    )
  } catch {
    return undefined
  }
}

function addressScriptBytes(address: string, network: Network) {
  const scriptHex = addressScriptHex(address, network)
  return scriptHex ? [...hex.decode(scriptHex)] : []
}

function toTransactionOutput(output: { script: Uint8Array; value: bigint }) {
  return { script: hex.encode(output.script), value: Number(output.value) }
}

function readTransactionOutputs(
  signedTxHex?: string,
  psbtBase64?: string
): TransactionOutput[] {
  try {
    if (signedTxHex) {
      return bitcoinjs.Transaction.fromHex(signedTxHex).outs.map(
        toTransactionOutput
      )
    }
    return psbtBase64
      ? bitcoinjs.Psbt.fromBase64(psbtBase64).txOutputs.map(toTransactionOutput)
      : []
  } catch {
    return []
  }
}

/** The vout of each builder output, read from the transaction that was sent. */
function getSentOutputVouts(
  outputs: Pick<Output, 'amount' | 'to'>[],
  sent: { network: Network; psbtBase64?: string; signedTxHex?: string }
) {
  return matchOutputVouts(
    outputs.map((output) => ({
      amount: output.amount,
      script: addressScriptHex(output.to, sent.network)
    })),
    readTransactionOutputs(sent.signedTxHex, sent.psbtBase64)
  )
}

const STONEWALL_DECOY_LOCAL_ID_PREFIX = 'stonewallFakeMix'

function isDefaultChangeOutput(output: Pick<Output, 'label'>) {
  return output.label === t('sign.changeAddressLabelDefault')
}

function isStonewallDecoyOutput(output: Pick<Output, 'kind' | 'localId'>) {
  return (
    output.kind === 'fakeMix' ||
    Boolean(output.localId?.startsWith(STONEWALL_DECOY_LOCAL_ID_PREFIX))
  )
}

/**
 * The label an output keeps once sent: the default change label becomes the
 * change (or Stonewall decoy) label with context and inherited input tags.
 */
function sentOutputLabel(
  output: Pick<Output, 'kind' | 'label' | 'localId'>,
  changeContext: string,
  inheritedTags: string[] = []
) {
  if (!isDefaultChangeOutput(output)) {
    return output.label
  }
  const role = isStonewallDecoyOutput(output) ? 'decoy' : 'change'
  return formatChangeLabel(changeContext, inheritedTags, role)
}

function isReturnedBuilderOutput(
  output: Pick<Output, 'kind' | 'to'>,
  ownAddresses: Set<string>
) {
  // Builder marks stonewall decoy/change as kind 'change'. Decoy addresses are
  // often not yet in account.addresses (unused peeked internals).
  return (
    output.kind === 'change' ||
    output.kind === 'fakeMix' ||
    ownAddresses.has(output.to)
  )
}

function makeOptimisticAddress(
  address: string,
  keychain: 'internal' | 'external',
  network: AccountAddress['network']
): AccountAddress {
  return {
    address,
    keychain,
    label: '',
    network,
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
}

function payeeOutputLabel(
  output: Pick<Output, 'branta' | 'brantaAddress' | 'label' | 'to'>,
  includePayeeName = false
) {
  return includePayeeName
    ? labelWithPayeeName(output.label, verifiedOutputPayee(output)?.name ?? '')
    : output.label
}

/** The transaction label: every payment output label, comma separated. */
function getSentTransactionLabel(
  outputs: Pick<Output, 'branta' | 'brantaAddress' | 'kind' | 'label' | 'to'>[],
  includePayeeName = false
) {
  if (includePayeeName) {
    return paymentHistoryLabel(
      outputs,
      t('sign.changeAddressLabelDefault'),
      true
    )
  }
  return outputs
    .filter((output) => !isDefaultChangeOutput(output))
    .map((output) => output.label.trim())
    .filter(Boolean)
    .join(', ')
}

// An output whose vout is unknown gets no output label: a guess could put
// the payment label on the change.
function outputLabels(
  txid: string,
  vout: number | undefined,
  label: string
): Label[] {
  if (vout === undefined) {
    return []
  }
  return [{ label, ref: `${txid}:${vout}`, type: 'output' }]
}

/**
 * BIP329 labels for a sent transaction. They are kept in the account labels
 * and applied when the wallet data is fetched.
 */
function buildSentTransactionLabels(
  {
    includePayeeName,
    inputs = [],
    outputs,
    replacesTxid,
    txid,
    vouts
  }: Pick<
    SentTransaction,
    'includePayeeName' | 'outputs' | 'replacesTxid' | 'txid' | 'vouts'
  > &
    Partial<Pick<SentTransaction, 'inputs'>>,
  ownAddresses?: Set<string>
): Label[] {
  const txLabel = getSentTransactionLabel(outputs, includePayeeName)
  const changeContext = resolveChangeContext({
    inputs,
    outputs,
    ownAddresses,
    replacesTxid,
    txLabel
  })
  const inheritedTags = extractInheritedInputTags(inputs)
  const labels: Label[] = []

  for (const [index, output] of outputs.entries()) {
    if (isDefaultChangeOutput(output)) {
      continue
    }
    const label = payeeOutputLabel(output, includePayeeName).trim()
    if (!label) {
      continue
    }
    labels.push(...outputLabels(txid, vouts[index], label), {
      label,
      ref: output.to,
      type: 'addr'
    })
  }

  if (txLabel) {
    labels.push({ label: txLabel, ref: txid, type: 'tx' })
  }

  // A Stonewall send has more than one change output: each gets its role label.
  for (const [index, output] of outputs.entries()) {
    if (!isDefaultChangeOutput(output)) {
      continue
    }
    const changeLabel = sentOutputLabel(output, changeContext, inheritedTags)
    labels.push(...outputLabels(txid, vouts[index], changeLabel), {
      label: changeLabel,
      ref: output.to,
      type: 'addr'
    })
  }
  return labels
}

/** Builder outputs in the order of the sent transaction, unknown ones last. */
function orderBySentVout<T>(outputs: T[], vouts: (number | undefined)[]) {
  return outputs
    .map((output, index) => ({
      output,
      vout: vouts[index] ?? Number.POSITIVE_INFINITY
    }))
    .toSorted((a, b) => a.vout - b.vout)
    .map(({ output }) => output)
}

/** Puts the payee on a transaction the account already has, if it lacks one. */
function attachPayeeToExisting(
  account: Account,
  txid: string,
  branta: Transaction['branta']
): Account | undefined {
  const existing = account.transactions.find((tx) => tx.id === txid)
  if (!branta || existing?.branta) {
    return undefined
  }
  return {
    ...account,
    transactions: account.transactions.map((tx) =>
      tx.id === txid ? { ...tx, branta } : tx
    )
  }
}

/**
 * The account with the sent transaction applied, so it shows before the next
 * sync. When the account already has it, only a missing payee is added;
 * undefined when nothing changes.
 */
function addSentTransactionToAccount(
  account: Account,
  sent: SentTransaction
): Account | undefined {
  const {
    fee,
    includePayeeName,
    inputs,
    rbf,
    replacesTxid,
    signedTx,
    txid,
    vouts
  } = sent
  const branta = selectTransactionPayee(sent.outputs)

  if (account.transactions.some((tx) => tx.id === txid)) {
    return attachPayeeToExisting(account, txid, branta)
  }

  // A payjoin receiver can change output amounts, so each output takes the
  // value it has in the transaction that was sent.
  const sentValues = readTransactionOutputs(signedTx).map(({ value }) => value)
  const outputs = sent.outputs.map((output, index) => {
    const vout = vouts[index]
    const value = vout === undefined ? undefined : sentValues[vout]
    return value === undefined ? output : { ...output, amount: value }
  })

  const totalIn = inputs.reduce((sum, utxo) => sum + utxo.value, 0)
  const ownAddresses = new Set(account.addresses.map((a) => a.address))
  const addressKeychain = new Map<string, Utxo['keychain']>(
    account.addresses.map((address) => [
      address.address,
      address.keychain === 'internal' ? 'internal' : 'external'
    ])
  )
  const receivedReturned = outputs
    .filter((output) => isReturnedBuilderOutput(output, ownAddresses))
    .reduce((sum, output) => sum + output.amount, 0)
  const txLabel = getSentTransactionLabel(outputs, includePayeeName)
  const changeContext = resolveChangeContext({
    inputs,
    outputs,
    ownAddresses,
    replacesTxid,
    txLabel
  })
  const inheritedTags = extractInheritedInputTags(inputs)

  const optimisticTx: Transaction = {
    blockHeight: undefined,
    branta,
    fee,
    id: txid,
    label: txLabel || undefined,
    lockTimeEnabled: false,
    prices: {},
    received: receivedReturned,
    sent: totalIn,
    timestamp: new Date(),
    type: 'send',
    vin: inputs.map((utxo) => ({
      label: utxo.label,
      previousOutput: { txid: utxo.txid, vout: utxo.vout },
      scriptSig: [],
      sequence: rbf ? SEQUENCE_RBF : SEQUENCE_LOCKTIME_NO_RBF,
      value: utxo.value,
      witness: []
    })),
    vout: orderBySentVout(outputs, vouts).map((output) => ({
      address: output.to,
      kind: output.kind,
      label: sentOutputLabel(
        {
          kind: output.kind,
          label: payeeOutputLabel(output, includePayeeName),
          localId: output.localId
        },
        changeContext,
        inheritedTags
      ),
      script: addressScriptBytes(output.to, account.network),
      value: output.amount
    })),
    ...(signedTx ? getRawTransactionSizes(signedTx) : {})
  }

  const kept = removeReplacedTransaction(account, replacesTxid)
  const spentOutpoints = new Set(
    inputs.map((utxo) => `${utxo.txid}:${utxo.vout}`)
  )
  const remainingUtxos = kept.utxos.filter(
    (utxo) => !spentOutpoints.has(`${utxo.txid}:${utxo.vout}`)
  )
  const returnedUtxos: Utxo[] = []
  const knownAddresses = new Set(ownAddresses)
  const newAddresses: Account['addresses'] = []
  const network = account.addresses[0]?.network

  for (const [index, output] of outputs.entries()) {
    if (!isReturnedBuilderOutput(output, ownAddresses)) {
      continue
    }

    const keychain =
      output.kind === 'change' || output.kind === 'fakeMix'
        ? 'internal'
        : (addressKeychain.get(output.to) ?? 'external')

    // Without its vout the coin can't be referenced: the next sync adds it.
    const vout = vouts[index]
    if (vout !== undefined) {
      returnedUtxos.push({
        addressTo: output.to,
        keychain,
        label: sentOutputLabel(output, changeContext, inheritedTags) || '',
        timestamp: new Date(),
        txid,
        value: output.amount,
        vout
      })
    }

    if (!knownAddresses.has(output.to)) {
      knownAddresses.add(output.to)
      newAddresses.push(makeOptimisticAddress(output.to, keychain, network))
    }
  }

  const [annotatedTx] = annotateTransactionsWithWalletOwnership(
    [optimisticTx],
    [...account.addresses, ...newAddresses]
  )

  const unconfirmedTxids = new Set(
    kept.transactions.filter((tx) => !tx.blockHeight).map((tx) => tx.id)
  )
  const satsInMempool =
    receivedReturned +
    sumUtxoValues(
      remainingUtxos.filter((utxo) => unconfirmedTxids.has(utxo.txid))
    )
  const totalBalance =
    getAccountTotalBalance(account.summary) -
    kept.replacedNet -
    (totalIn - receivedReturned)

  return {
    ...account,
    addresses: [...account.addresses, ...newAddresses],
    summary: {
      ...account.summary,
      balance: totalBalance - satsInMempool,
      numberOfTransactions:
        account.summary.numberOfTransactions +
        1 -
        (account.transactions.length - kept.transactions.length),
      numberOfUtxos: remainingUtxos.length + returnedUtxos.length,
      satsInMempool
    },
    transactions: [annotatedTx ?? optimisticTx, ...kept.transactions],
    utxos: [...returnedUtxos, ...remainingUtxos]
  }
}

export {
  addSentTransactionToAccount,
  buildSentTransactionLabels,
  getSentOutputVouts,
  getSentTransactionLabel,
  matchOutputVouts,
  type SentTransaction
}
