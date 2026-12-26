import { HASH_HEX_LENGTH, TXID_HEX_PATTERN } from '@/constants/btc'
import { PRIVACY_MASK } from '@/constants/privacy'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Direction } from '@/types/logic/sort'
import type {
  ArkMovement,
  ArkMovementEvent,
  ArkMovementKind
} from '@/types/models/Ark'

const BOARD_SUBSYSTEM_KEYWORD = 'board'
const OFFBOARD_SUBSYSTEM_KEYWORD = 'offboard'
const REFRESH_SUBSYSTEM_KEYWORD = 'refresh'

const LIGHTNING_SUBSYSTEM_KINDS = new Set([
  'invoice',
  'offer',
  'lightning_address'
])

const COUNTERPARTY_TRUNCATE_CHARS = 8
const BOLT11_AMOUNT_PREFIX_PATTERN =
  /^((?:lightning:)?ln[a-z]+)\d+[munp]?(?=1)/i

const STALE_EXIT_SUBSYSTEM_NAME = 'bark.exit'
const STALE_EXIT_SUBSYSTEM_KIND = 'start'

const MUTED_STATUSES = new Set(['failed', 'canceled'])

const BITCOIN_OUTPOINT = new RegExp(`^([0-9a-fA-F]{${HASH_HEX_LENGTH}}):\\d+$`)

const METADATA_TXID_KEYS = [
  'chain_anchor',
  'funding_txid',
  'offboard_txid',
  'txid'
] as const

function txidFromHexOrOutpoint(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  if (TXID_HEX_PATTERN.test(value)) {
    return value.toLowerCase()
  }
  const match = BITCOIN_OUTPOINT.exec(value)
  if (!match) {
    return null
  }
  return match[1].toLowerCase()
}

function collectTxidsFromRecord(
  record: Record<string, unknown>,
  into: Set<string>
) {
  for (const key of METADATA_TXID_KEYS) {
    const txid = txidFromHexOrOutpoint(record[key])
    if (txid) {
      into.add(txid)
    }
  }
}

const METADATA_INDENT = 2

/** Metadata as indented text to read; null when there is nothing in it. */
export function formatArkMovementMetadata(raw: string): string | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed) && Object.keys(parsed).length === 0) {
      return null
    }
    return JSON.stringify(parsed, null, METADATA_INDENT)
  } catch {
    return raw
  }
}

function parseMetadataRecord(raw: string): Record<string, unknown> | null {
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFeeOnlyMovement(movement: ArkMovement): boolean {
  return (
    movement.offchainFeeSats > 0 &&
    movement.effectiveBalanceSats + movement.offchainFeeSats === 0
  )
}

type ArkMovementSubsystem = Pick<ArkMovement, 'subsystemKind' | 'subsystemName'>

function matchesArkSubsystem(
  movement: ArkMovementSubsystem,
  keyword: string
): boolean {
  return (
    movement.subsystemKind.toLowerCase() === keyword ||
    movement.subsystemName.toLowerCase().includes(keyword)
  )
}

export function isArkRefreshMovement(movement: ArkMovementSubsystem): boolean {
  return matchesArkSubsystem(movement, REFRESH_SUBSYSTEM_KEYWORD)
}

type ArkMovementInputs = ArkMovementSubsystem &
  Pick<ArkMovement, 'inputVtxoIds' | 'status'>

export function getQueuedRefreshInputVtxoIds(
  movements: ArkMovementInputs[]
): string[] {
  return movements
    .filter(
      (movement) =>
        movement.status === 'pending' && isArkRefreshMovement(movement)
    )
    .flatMap((movement) => movement.inputVtxoIds)
}

function isArkBoardMovement(movement: ArkMovementSubsystem): boolean {
  return (
    !matchesArkSubsystem(movement, OFFBOARD_SUBSYSTEM_KEYWORD) &&
    matchesArkSubsystem(movement, BOARD_SUBSYSTEM_KEYWORD)
  )
}

/**
 * Whether a movement event brings sats the user should hear about. A board
 * is announced once the Ark server registered it, not when its funding
 * transaction is broadcast.
 */
export function shouldAnnounceArkReceive(
  event: Pick<
    ArkMovementEvent,
    | 'effectiveBalanceSats'
    | 'status'
    | 'subsystemKind'
    | 'subsystemName'
    | 'type'
  >
): boolean {
  if (event.effectiveBalanceSats <= 0) {
    return false
  }
  if (isArkBoardMovement(event)) {
    return event.status === 'successful'
  }
  return event.type === 'created'
}

export function getArkMovementKind(movement: ArkMovement): ArkMovementKind {
  if (matchesArkSubsystem(movement, OFFBOARD_SUBSYSTEM_KEYWORD)) {
    return 'offboard'
  }
  if (isArkBoardMovement(movement)) {
    return 'board'
  }
  if (isArkRefreshMovement(movement)) {
    return 'refresh'
  }
  if (movement.effectiveBalanceSats > 0) {
    return 'receive'
  }
  if (isFeeOnlyMovement(movement)) {
    return 'refresh'
  }
  if (movement.effectiveBalanceSats < 0) {
    return 'send'
  }
  if (movement.intendedBalanceSats > 0) {
    return 'receive'
  }
  if (movement.intendedBalanceSats < 0) {
    return 'send'
  }
  return 'refresh'
}

export function getArkMovementLabelRef(movement: ArkMovement): string {
  return `movement:${movement.id}`
}

export function selectArkTransactions(movements: ArkMovement[]): ArkMovement[] {
  return movements.filter(
    (movement) => getArkMovementKind(movement) !== 'refresh'
  )
}

export function selectArkRefreshes(movements: ArkMovement[]): ArkMovement[] {
  return movements.filter(
    (movement) => getArkMovementKind(movement) === 'refresh'
  )
}

export function sortArkMovements(
  movements: ArkMovement[],
  direction: Direction
): ArkMovement[] {
  return movements.toSorted((a, b) => {
    const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    return direction === 'asc' ? diff : -diff
  })
}

export function isLightningMovement(movement: ArkMovement): boolean {
  return LIGHTNING_SUBSYSTEM_KINDS.has(movement.subsystemKind.toLowerCase())
}

export function isStaleArkExitMovement(movement: ArkMovement): boolean {
  return (
    movement.subsystemName === STALE_EXIT_SUBSYSTEM_NAME &&
    movement.subsystemKind === STALE_EXIT_SUBSYSTEM_KIND &&
    movement.outputVtxoIds.length === 0 &&
    movement.exitedVtxoIds.length === 0
  )
}

export function isMutedArkMovement(movement: ArkMovement): boolean {
  if (isStaleArkExitMovement(movement)) {
    return true
  }
  return MUTED_STATUSES.has(movement.status)
}

export function getArkMovementOffboardTxid(
  movement: Pick<ArkMovement, 'metadataJson'>
): string | undefined {
  const metadata = parseMetadataRecord(movement.metadataJson)
  return txidFromHexOrOutpoint(metadata?.offboard_txid) ?? undefined
}

export function getArkMovementTxids(movement: ArkMovement): string[] {
  const txids = new Set<string>()
  const metadata = parseMetadataRecord(movement.metadataJson)
  if (metadata) {
    collectTxidsFromRecord(metadata, txids)
  }
  // Only an exit puts the transaction behind a VTXO on-chain.
  for (const vtxoId of movement.exitedVtxoIds) {
    const txid = txidFromHexOrOutpoint(vtxoId)
    if (txid) {
      txids.add(txid)
    }
  }
  return [...txids]
}

export function getArkMovementAmountSats(movement: ArkMovement): number {
  if (movement.effectiveBalanceSats !== 0) {
    return Math.abs(movement.effectiveBalanceSats)
  }
  return Math.abs(movement.intendedBalanceSats)
}

export function parseArkCounterparty(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed) && typeof parsed.value === 'string') {
      return parsed.value
    }
    return raw
  } catch {
    return raw
  }
}

export function truncateArkCounterparty(
  value: string,
  chars = COUNTERPARTY_TRUNCATE_CHARS
): string {
  if (value.length <= chars * 2 + 3) {
    return value
  }
  return `${value.slice(0, chars)}...${value.slice(-chars)}`
}

export function formatArkInvoiceLabel(
  invoice: string,
  chars = COUNTERPARTY_TRUNCATE_CHARS,
  privacyMode = false
): string {
  if (!privacyMode) {
    return truncateArkCounterparty(invoice, chars)
  }
  const masked = invoice.replace(
    BOLT11_AMOUNT_PREFIX_PATTERN,
    `$1${PRIVACY_MASK}`
  )
  if (masked !== invoice) {
    return truncateArkCounterparty(masked, chars)
  }
  const suffix = invoice.length > chars ? invoice.slice(-chars) : ''
  return suffix ? `${PRIVACY_MASK}...${suffix}` : PRIVACY_MASK
}

export function getArkMovementStatusColor(status: string): string {
  switch (status) {
    case 'pending': {
      return Colors.warning
    }
    case 'successful': {
      return Colors.softBarGreen
    }
    case 'failed':
    case 'canceled': {
      return Colors.error
    }
    default: {
      return Colors.gray[400]
    }
  }
}

export function getArkMovementStatusLabel(status: string): string {
  switch (status) {
    case 'pending': {
      return t('ark.movement.status.pending')
    }
    case 'successful': {
      return t('ark.movement.status.successful')
    }
    case 'failed': {
      return t('ark.movement.status.failed')
    }
    case 'canceled': {
      return t('ark.movement.status.canceled')
    }
    default: {
      return status.toUpperCase()
    }
  }
}

export function getArkMovementKindLabel(kind: ArkMovementKind): string {
  switch (kind) {
    case 'board': {
      return t('ark.movement.kind.board')
    }
    case 'offboard': {
      return t('ark.movement.kind.offboard')
    }
    case 'receive': {
      return t('ark.movement.kind.receive')
    }
    case 'send': {
      return t('ark.movement.kind.send')
    }
    case 'refresh': {
      return t('ark.movement.kind.refresh')
    }
    default: {
      return ''
    }
  }
}

export function getArkMovementSatTextType(
  kind: ArkMovementKind
): 'receive' | 'send' {
  if (kind === 'receive' || kind === 'board') {
    return 'receive'
  }
  return 'send'
}

export function isOutgoingArkMovementKind(kind: ArkMovementKind): boolean {
  return kind === 'send' || kind === 'offboard'
}

export function getArkRefreshVtxoCounts(movement: ArkMovement): {
  inputs: number
  outputs: number
} {
  return {
    inputs: movement.inputVtxoIds.length,
    outputs: movement.outputVtxoIds.length
  }
}

export function getArkRefreshVtxoLabel(movement: ArkMovement): string {
  const { inputs, outputs } = getArkRefreshVtxoCounts(movement)
  if (inputs > 0 && outputs > 0) {
    return t('ark.refresh.vtxoConsolidation', { inputs, outputs })
  }
  const count = Math.max(inputs, outputs)
  if (count > 0) {
    return t('ark.refresh.vtxoCount', { count })
  }
  return t('ark.movement.refreshLabel')
}

// Only outgoing movements have a counterparty: `receivedOnAddresses` lists our
// own receiving destinations, never the sender.
export function getArkMovementCounterparty(
  movement: ArkMovement
): string | null {
  if (!isOutgoingArkMovementKind(getArkMovementKind(movement))) {
    return null
  }
  const [first] = movement.sentToAddresses
  if (!first) {
    return null
  }
  return parseArkCounterparty(first)
}
