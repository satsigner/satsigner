import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { ScriptVersionType } from '@/types/models/Script'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import { getScriptVersionType } from '@/utils/address'
import { getUtxoOutpoint } from '@/utils/outpoint'
import { parseLabel } from '@/utils/parse'
import { sumUtxoValues } from '@/utils/utxo'
import { applyUtxoDenylist } from '@/utils/utxoList'

/**
 * danger  - public key is already on-chain and coins still sit behind it
 * latent  - address received multiple times and is still funded; a partial spend exposes the rest
 * reused  - address received more than once, now empty (privacy link, no coins at risk)
 * clean   - used once or unused
 */
export type AddressExposureRisk = 'danger' | 'latent' | 'reused' | 'clean'

export type KeyExposureCause = 'output' | 'spend' | null

export type AddressExposureAnalysis = {
  address: string
  balance: number
  fundedCount: number
  spentCount: number
  utxoCount: number
  reused: boolean
  keyRevealed: boolean
  revealedBy: KeyExposureCause
  risk: AddressExposureRisk
  scriptVersion?: ScriptVersionType | null
}

export type AddressExposureOptions = {
  /** Treat Taproot (P2TR) output keys as exposed under a quantum threat model. */
  taprootExposed?: boolean
}

export type AccountExposureSummary = {
  byAddress: Map<string, AddressExposureAnalysis>
  dangerAddresses: AddressExposureAnalysis[]
  latentAddresses: AddressExposureAnalysis[]
  reusedAddresses: AddressExposureAnalysis[]
  dangerSats: number
  latentSats: number
}

export type PartialSpendReuseWarning = {
  address: string
  selectedCount: number
  unselectedCount: number
  unselectedSats: number
  unselectedUtxos: Utxo[]
}

export type ExplorerAddressExposureInput = {
  address: string
  balance: number
  fundedCount?: number
  spentCount?: number
  utxoCount: number
  txCount: number
}

const EXPOSURE_RISK_ORDER: Record<AddressExposureRisk, number> = {
  clean: 3,
  danger: 0,
  latent: 1,
  reused: 2
}

type AccountExposureSource = Pick<
  Account,
  'addresses' | 'transactions' | 'utxos'
> & {
  keys?: Pick<Account['keys'][number], 'scriptVersion'>[]
}

function isOutputKeyExposed(
  scriptVersion: ScriptVersionType | null | undefined,
  taprootExposed: boolean
): boolean {
  return taprootExposed && scriptVersion === 'P2TR'
}

function classifyExposure({
  address,
  balance,
  fundedCount,
  spentCount,
  utxoCount,
  scriptVersion,
  taprootExposed
}: {
  address: string
  balance: number
  fundedCount: number
  spentCount: number
  utxoCount: number
  scriptVersion?: ScriptVersionType | null
  taprootExposed: boolean
}): AddressExposureAnalysis {
  const effectiveFunded = Math.max(fundedCount, utxoCount)
  const reused = effectiveFunded > 1
  const revealedBy = getKeyExposureCause(
    isOutputKeyExposed(scriptVersion, taprootExposed),
    spentCount > 0
  )
  const keyRevealed = revealedBy !== null

  return {
    address,
    balance,
    fundedCount: effectiveFunded,
    keyRevealed,
    reused,
    revealedBy,
    risk: getExposureRisk({ funded: balance > 0, keyRevealed, reused }),
    scriptVersion,
    spentCount,
    utxoCount
  }
}

function getKeyExposureCause(
  outputExposed: boolean,
  spendExposed: boolean
): KeyExposureCause {
  if (outputExposed) {
    return 'output'
  }
  if (spendExposed) {
    return 'spend'
  }
  return null
}

function getExposureRisk({
  funded,
  keyRevealed,
  reused
}: {
  funded: boolean
  keyRevealed: boolean
  reused: boolean
}): AddressExposureRisk {
  if (keyRevealed && funded) {
    return 'danger'
  }
  if (reused && funded) {
    return 'latent'
  }
  if (reused) {
    return 'reused'
  }
  return 'clean'
}

function resolveAddressScriptVersion(
  address: string,
  declared?: ScriptVersionType,
  accountDefault?: ScriptVersionType
): ScriptVersionType | null {
  if (declared) {
    return declared
  }
  const detected = getScriptVersionType(address)
  if (detected) {
    return detected
  }
  return accountDefault ?? null
}

function buildTxOutputIndex(transactions: Transaction[]) {
  const txById = new Map<string, Transaction>()
  for (const tx of transactions) {
    txById.set(tx.id, tx)
  }
  return txById
}

export function analyzeAccountExposure(
  account: AccountExposureSource,
  options: AddressExposureOptions = {}
): AccountExposureSummary {
  const taprootExposed = options.taprootExposed ?? false
  const accountScript = account.keys?.[0]?.scriptVersion

  const fundedCountByAddress = new Map<string, number>()
  const spentCountByAddress = new Map<string, number>()
  const balanceByAddress = new Map<string, number>()
  const utxoCountByAddress = new Map<string, number>()
  const declaredScriptByAddress = new Map<string, ScriptVersionType>()
  const allAddresses = new Set<string>()

  for (const entry of account.addresses) {
    allAddresses.add(entry.address)
    if (entry.scriptVersion) {
      declaredScriptByAddress.set(entry.address, entry.scriptVersion)
    }
  }

  for (const utxo of account.utxos) {
    if (!utxo.addressTo) {
      continue
    }
    allAddresses.add(utxo.addressTo)
    balanceByAddress.set(
      utxo.addressTo,
      (balanceByAddress.get(utxo.addressTo) ?? 0) + utxo.value
    )
    utxoCountByAddress.set(
      utxo.addressTo,
      (utxoCountByAddress.get(utxo.addressTo) ?? 0) + 1
    )
  }

  const txById = buildTxOutputIndex(account.transactions)

  for (const tx of account.transactions) {
    for (const output of tx.vout) {
      if (!output.address) {
        continue
      }
      if (!allAddresses.has(output.address)) {
        continue
      }
      fundedCountByAddress.set(
        output.address,
        (fundedCountByAddress.get(output.address) ?? 0) + 1
      )
    }

    for (const input of tx.vin) {
      const prevTx = txById.get(input.previousOutput.txid)
      const prevOutput = prevTx?.vout[input.previousOutput.vout]
      if (!prevOutput?.address || !allAddresses.has(prevOutput.address)) {
        continue
      }
      spentCountByAddress.set(
        prevOutput.address,
        (spentCountByAddress.get(prevOutput.address) ?? 0) + 1
      )
    }
  }

  const byAddress = new Map<string, AddressExposureAnalysis>()
  for (const addr of allAddresses) {
    const scriptVersion = resolveAddressScriptVersion(
      addr,
      declaredScriptByAddress.get(addr),
      accountScript
    )
    const analysis = classifyExposure({
      address: addr,
      balance: balanceByAddress.get(addr) ?? 0,
      fundedCount: fundedCountByAddress.get(addr) ?? 0,
      scriptVersion,
      spentCount: spentCountByAddress.get(addr) ?? 0,
      taprootExposed,
      utxoCount: utxoCountByAddress.get(addr) ?? 0
    })
    byAddress.set(addr, analysis)
  }

  const analyses = [...byAddress.values()]
  const dangerAddresses = analyses
    .filter((analysis) => analysis.risk === 'danger')
    .toSorted(compareBalanceDescending)
  const latentAddresses = analyses
    .filter((analysis) => analysis.risk === 'latent')
    .toSorted(compareBalanceDescending)

  return {
    byAddress,
    dangerAddresses,
    dangerSats: sumBalances(dangerAddresses),
    latentAddresses,
    latentSats: sumBalances(latentAddresses),
    reusedAddresses: analyses.filter((analysis) => analysis.risk === 'reused')
  }
}

function compareBalanceDescending(
  a: AddressExposureAnalysis,
  b: AddressExposureAnalysis
): number {
  return b.balance - a.balance
}

function sumBalances(analyses: AddressExposureAnalysis[]): number {
  return analyses.reduce((sum, analysis) => sum + analysis.balance, 0)
}

export function summarizeSigningAccountsExposure(
  accounts: (AccountExposureSource & Pick<Account, 'policyType'>)[],
  options: AddressExposureOptions = {}
): { dangerAddressCount: number; dangerSats: number } {
  // Watch-only accounts are skipped: watched external or donation addresses
  // would raise permanent alerts the user cannot act on.
  const summaries = accounts
    .filter((account) => account.policyType !== 'watchonly')
    .map((account) => analyzeAccountExposure(account, options))
  return {
    dangerAddressCount: summaries.reduce(
      (sum, summary) => sum + summary.dangerAddresses.length,
      0
    ),
    dangerSats: summaries.reduce((sum, summary) => sum + summary.dangerSats, 0)
  }
}

export function analyzeExplorerAddressExposure(
  input: ExplorerAddressExposureInput,
  options: AddressExposureOptions = {}
): AddressExposureAnalysis {
  const taprootExposed = options.taprootExposed ?? false
  const scriptVersion = getScriptVersionType(input.address)

  // When explicit funded/spent counts are unavailable (e.g. Electrum summary),
  // infer a conservative lower bound: any tx beyond the currently unspent UTXOs
  // indicates prior spend activity or reuse.
  const inferredSpentCount =
    input.spentCount ?? Math.max(0, input.txCount - input.utxoCount)
  const inferredFundedCount =
    input.fundedCount ??
    Math.max(input.utxoCount, input.utxoCount + inferredSpentCount)

  return classifyExposure({
    address: input.address,
    balance: input.balance,
    fundedCount: inferredFundedCount,
    scriptVersion,
    spentCount: inferredSpentCount,
    taprootExposed,
    utxoCount: input.utxoCount
  })
}

export function findPartialSpendReuseWarnings(
  utxos: Utxo[],
  selectedOutpoints: Iterable<string>
): PartialSpendReuseWarning[] {
  const selected =
    selectedOutpoints instanceof Set
      ? selectedOutpoints
      : new Set(selectedOutpoints)
  if (selected.size === 0) {
    return []
  }

  const utxosByAddress = new Map<string, Utxo[]>()
  for (const utxo of utxos) {
    if (!utxo.addressTo) {
      continue
    }
    const list = utxosByAddress.get(utxo.addressTo)
    if (list) {
      list.push(utxo)
    } else {
      utxosByAddress.set(utxo.addressTo, [utxo])
    }
  }

  const warnings: PartialSpendReuseWarning[] = []
  for (const [address, addrUtxos] of utxosByAddress) {
    if (addrUtxos.length < 2) {
      continue
    }
    const selectedOnAddr: Utxo[] = []
    const unselectedOnAddr: Utxo[] = []
    for (const utxo of addrUtxos) {
      if (selected.has(getUtxoOutpoint(utxo))) {
        selectedOnAddr.push(utxo)
      } else {
        unselectedOnAddr.push(utxo)
      }
    }
    if (selectedOnAddr.length > 0 && unselectedOnAddr.length > 0) {
      warnings.push({
        address,
        selectedCount: selectedOnAddr.length,
        unselectedCount: unselectedOnAddr.length,
        unselectedSats: sumUtxoValues(unselectedOnAddr),
        unselectedUtxos: unselectedOnAddr
      })
    }
  }

  return warnings
}

export function getSelectableReuseUtxos(
  warnings: PartialSpendReuseWarning[],
  excludedOutpoints: Iterable<string>
): Utxo[] {
  return applyUtxoDenylist(
    warnings.flatMap((warning) => warning.unselectedUtxos),
    excludedOutpoints
  )
}

export function getExposedUtxos(
  account: Pick<Account, 'utxos'>,
  summary: AccountExposureSummary,
  includeLatent = false
): Utxo[] {
  return account.utxos.filter((utxo) => {
    if (!utxo.addressTo) {
      return false
    }
    const analysis = summary.byAddress.get(utxo.addressTo)
    if (!analysis) {
      return false
    }
    if (analysis.risk === 'danger') {
      return true
    }
    return includeLatent && analysis.risk === 'latent'
  })
}

export function getDistinctSweepLabels(utxos: Utxo[]): string[] {
  const distinct = new Set<string>()
  for (const utxo of utxos) {
    const parsed = parseLabel(utxo.label || '').label.trim()
    if (parsed) {
      distinct.add(parsed)
    }
  }
  return [...distinct]
}

export function pickFreshReceiveAddress(
  addresses: Address[],
  excludedAddresses: Iterable<string> = [],
  options: AddressExposureOptions = {}
): Address | undefined {
  const excluded =
    excludedAddresses instanceof Set
      ? excludedAddresses
      : new Set(excludedAddresses)
  const taprootExposed = options.taprootExposed ?? false
  return addresses.find(
    (entry) =>
      entry.keychain !== 'internal' &&
      entry.summary.transactions === 0 &&
      entry.summary.utxos === 0 &&
      !excluded.has(entry.address) &&
      !isOutputKeyExposed(
        resolveAddressScriptVersion(entry.address, entry.scriptVersion),
        taprootExposed
      )
  )
}

export function compareExposureRisk(
  a: AddressExposureRisk,
  b: AddressExposureRisk
): number {
  return EXPOSURE_RISK_ORDER[a] - EXPOSURE_RISK_ORDER[b]
}

export type AddressExposureFilter = 'all' | 'exposed' | 'reused'

export function hasAddressExposureIssues(
  summary: AccountExposureSummary
): boolean {
  return (
    summary.dangerAddresses.length > 0 ||
    summary.latentAddresses.length > 0 ||
    summary.reusedAddresses.length > 0
  )
}

export function getActiveAddressExposureFilter(
  summary: AccountExposureSummary,
  filter: AddressExposureFilter
): AddressExposureFilter {
  return hasAddressExposureIssues(summary) ? filter : 'all'
}

export function matchesAddressExposureFilter(
  analysis: AddressExposureAnalysis | undefined,
  filter: AddressExposureFilter
): boolean {
  if (filter === 'all') {
    return true
  }
  if (!analysis) {
    return false
  }
  if (filter === 'exposed') {
    return analysis.risk === 'danger' || analysis.risk === 'latent'
  }
  return analysis.reused
}
