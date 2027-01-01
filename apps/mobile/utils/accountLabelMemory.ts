import type { Label } from '@/types/bips/329'
import type { Account } from '@/types/models/Account'
import {
  formatChangeLabel,
  isBareChangeLabel,
  upgradeBareChangeLabel
} from '@/utils/autoLabel'

function applyAddrLabelToAccount(
  account: Account,
  addr: string,
  label: string
): Account {
  const labels: Record<string, Label> = {
    ...account.labels,
    [addr]: {
      ...(account.labels[addr] ?? { ref: addr, type: 'addr' }),
      label,
      ref: addr,
      type: 'addr'
    }
  }

  const addresses = account.addresses.map((entry) =>
    entry.address === addr ? { ...entry, label } : entry
  )

  const utxos = account.utxos.map((utxo) => {
    if (utxo.addressTo !== addr) {
      return utxo
    }
    const ref = `${utxo.txid}:${utxo.vout}`
    const existing = labels[ref]
    if (!existing && !label) {
      return utxo
    }
    if (!existing) {
      labels[ref] = { label, ref, type: 'output' }
      return { ...utxo, label }
    }
    if (existing.label === label) {
      return { ...utxo, label }
    }
    return utxo
  })

  const transactions = account.transactions.map((tx) => {
    const paysAddr = tx.vout.some((output) => output.address === addr)
    if (!paysAddr) {
      return tx
    }
    const existing = labels[tx.id]
    if (!existing && !label) {
      return tx
    }
    if (!existing) {
      labels[tx.id] = { label, ref: tx.id, type: 'tx' }
      return { ...tx, label }
    }
    if (existing.label === label) {
      return { ...tx, label }
    }
    return tx
  })

  return { ...account, addresses, labels, transactions, utxos }
}

/**
 * The label a labelled transaction gives one of its outputs or addresses, or
 * undefined when the label already there has to stay.
 */
function labelFromTransaction(
  existing: Label | undefined,
  txLabel: string,
  isInternal: boolean
): string | undefined {
  if (!isInternal || !txLabel.trim()) {
    return existing ? undefined : txLabel
  }
  if (!existing) {
    return formatChangeLabel(txLabel)
  }
  return isBareChangeLabel(existing.label)
    ? upgradeBareChangeLabel(existing.label, txLabel)
    : undefined
}

function applyTxLabelToAccount(
  account: Account,
  txid: string,
  label: string
): Account {
  const labels: Record<string, Label> = {
    ...account.labels,
    [txid]: {
      ...(account.labels[txid] ?? { ref: txid, type: 'tx' }),
      label,
      ref: txid,
      type: 'tx'
    }
  }

  const targetTx = account.transactions.find((tx) => tx.id === txid)
  const outputAddresses = new Set(
    (targetTx?.vout ?? []).map((output) => output.address)
  )

  const transactions = account.transactions.map((tx) =>
    tx.id === txid ? { ...tx, label } : tx
  )

  const utxos = account.utxos.map((utxo) => {
    if (utxo.txid !== txid) {
      return utxo
    }
    const ref = `${utxo.txid}:${utxo.vout}`
    const nextLabel = labelFromTransaction(
      labels[ref],
      label,
      utxo.keychain === 'internal'
    )
    if (nextLabel === undefined) {
      return utxo
    }
    labels[ref] = { ...labels[ref], label: nextLabel, ref, type: 'output' }
    return { ...utxo, label: nextLabel }
  })

  const addresses = account.addresses.map((entry) => {
    const ref = entry.address
    if (!outputAddresses.has(ref)) {
      return entry
    }
    const nextLabel = labelFromTransaction(
      labels[ref],
      label,
      entry.keychain === 'internal'
    )
    if (nextLabel === undefined) {
      return entry
    }
    labels[ref] = { ...labels[ref], label: nextLabel, ref, type: 'addr' }
    return { ...entry, label: nextLabel }
  })

  return { ...account, addresses, labels, transactions, utxos }
}

function applyUtxoLabelToAccount(
  account: Account,
  txid: string,
  vout: number,
  label: string
): Account {
  const ref = `${txid}:${vout}`
  const labels: Record<string, Label> = {
    ...account.labels,
    [ref]: {
      ...(account.labels[ref] ?? { ref, type: 'output' }),
      label,
      ref,
      type: 'output'
    }
  }

  const targetUtxo = account.utxos.find(
    (utxo) => utxo.txid === txid && utxo.vout === vout
  )

  const utxos = account.utxos.map((utxo) =>
    utxo.txid === txid && utxo.vout === vout ? { ...utxo, label } : utxo
  )

  const transactions = account.transactions.map((tx) => {
    if (tx.id !== txid) {
      return tx
    }
    if (!labels[txid]) {
      labels[txid] = { label, ref: txid, type: 'tx' }
      return { ...tx, label }
    }
    return tx
  })

  const addresses = account.addresses.map((entry) => {
    if (!targetUtxo?.addressTo || entry.address !== targetUtxo.addressTo) {
      return entry
    }
    if (!labels[entry.address]) {
      labels[entry.address] = { label, ref: entry.address, type: 'addr' }
      return { ...entry, label }
    }
    return entry
  })

  return { ...account, addresses, labels, transactions, utxos }
}

function applyImportLabelsToAccount(
  account: Account,
  incoming: Label[]
): { account: Account; labelsAdded: number } {
  const labels: Record<string, Label> = { ...account.labels }
  let labelsAdded = 0

  const txLabelMap = new Map<string, string>()
  const utxoLabelMap = new Map<string, string>()
  const addrLabelMap = new Map<string, string>()

  for (const labelObj of incoming) {
    labels[labelObj.ref] = labelObj
    if (labelObj.type === 'tx') {
      txLabelMap.set(labelObj.ref, labelObj.label)
    } else if (labelObj.type === 'output') {
      utxoLabelMap.set(labelObj.ref, labelObj.label)
    } else if (labelObj.type === 'addr') {
      addrLabelMap.set(labelObj.ref, labelObj.label)
    }
  }

  const transactions = account.transactions.map((tx) => {
    const next = txLabelMap.get(tx.id)
    if (next === undefined) {
      return tx
    }
    labelsAdded += 1
    return { ...tx, label: next }
  })

  const utxos = account.utxos.map((utxo) => {
    const next = utxoLabelMap.get(`${utxo.txid}:${utxo.vout}`)
    if (next === undefined) {
      return utxo
    }
    labelsAdded += 1
    return { ...utxo, label: next }
  })

  const addresses = account.addresses.map((entry) => {
    const next = addrLabelMap.get(entry.address)
    if (next === undefined) {
      return entry
    }
    labelsAdded += 1
    return { ...entry, label: next }
  })

  return {
    account: { ...account, addresses, labels, transactions, utxos },
    labelsAdded
  }
}

export {
  applyAddrLabelToAccount,
  applyImportLabelsToAccount,
  applyTxLabelToAccount,
  applyUtxoLabelToAccount
}
