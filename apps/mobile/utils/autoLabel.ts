import { AUTOMATIC_TAGS } from '@/constants/transaction'
import { t } from '@/locales'
import type { Label } from '@/types/bips/329'
import type { Output } from '@/types/models/Output'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import { isChangeOutputLabel } from '@/utils/address'
import { dedupeIgnoringCase } from '@/utils/array'
import { formatAddress } from '@/utils/format'
import { parseLabel, parseLabelTags } from '@/utils/parse'

const CHANGE_PREFIX_PATTERN = /^(?:\[(?:change|decoy|change for)\]\s*)+/i
const DECOY_PREFIX_PATTERN = /^\[decoy\]/i
const HASHTAG_PATTERN = /#\w+/g
const WHITESPACE_RUN_PATTERN = /\s+/g
const MAX_PROVENANCE_SOURCES = 2
const LABEL_SEPARATOR = ', '
const COMPACT_ADDRESS_PATTERN = /^\w{4}\.{3}\w{4}$/

type ChangeOutputRole = 'change' | 'decoy'

function extractLabelParts(rawLabel: string): {
  text: string
  tags: string[]
} {
  const { tags } = parseLabel(rawLabel || '')
  const text = (rawLabel || '')
    .replaceAll(HASHTAG_PATTERN, '')
    .replaceAll(WHITESPACE_RUN_PATTERN, ' ')
    .trim()
  return { tags, text }
}

function getChangeOutputRole(rawLabel: string): ChangeOutputRole {
  const { text } = extractLabelParts(rawLabel)
  return DECOY_PREFIX_PATTERN.test(text) ? 'decoy' : 'change'
}

function stripChangePrefix(text: string): string {
  const stripped = text.trim().replace(CHANGE_PREFIX_PATTERN, '').trim()
  const defaultChange = t('sign.changeAddressLabelDefault').toLowerCase()
  if (stripped.toLowerCase() === defaultChange) {
    return ''
  }
  return stripped
}

/**
 * True when a label is only a bare change/decoy marker (including duplicated
 * legacy forms like "[change], [change], [change]") with no real context.
 */
function isBareChangeLabel(rawLabel: string): boolean {
  const { text } = extractLabelParts(rawLabel)
  if (!text) {
    return false
  }
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) {
    return false
  }
  return parts.every(
    (part) => isChangeOutputLabel(part) && stripChangePrefix(part) === ''
  )
}

/**
 * Collapses duplicated comma-separated change labels such as
 * "[change], [change], [change]" into a single clean label.
 */
function dedupeRepeatedChangeLabel(rawLabel: string): string {
  const trimmedRaw = (rawLabel || '').trim()
  if (!trimmedRaw) {
    return ''
  }
  const { tags, text } = extractLabelParts(trimmedRaw)
  if (!text || !text.includes(',')) {
    return trimmedRaw
  }
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 2 || !parts.every(isChangeOutputLabel)) {
    return trimmedRaw
  }
  const unique = dedupeIgnoringCase(parts)
  if (unique.length === parts.length) {
    return trimmedRaw
  }
  return parseLabelTags(unique.join(LABEL_SEPARATOR), tags)
}

function formatChangeLabel(
  context: string,
  inheritedTags: string[] = [],
  role: ChangeOutputRole = 'change'
): string {
  const { tags: contextTags, text: contextText } = extractLabelParts(context)
  const cleanContext = stripChangePrefix(contextText)
  const mergedTags = dedupeIgnoringCase([...contextTags, ...inheritedTags])

  const bareKey =
    role === 'decoy'
      ? 'sign.decoyAddressLabelBare'
      : 'sign.changeAddressLabelBare'
  const finalKey =
    role === 'decoy'
      ? 'sign.decoyAddressLabelFinal'
      : 'sign.changeAddressLabelFinal'

  const base = cleanContext
    ? t(finalKey, { txlabel: cleanContext }).trim()
    : t(bareKey)

  return parseLabelTags(base, mergedTags)
}

/**
 * Upgrades an existing bare change/decoy label with new transaction context,
 * preserving its `[decoy]` vs `[change]` role and any existing tags.
 */
function upgradeBareChangeLabel(
  existingLabel: string,
  context: string
): string {
  const existingTags = parseLabel(existingLabel || '').tags
  const role = getChangeOutputRole(existingLabel)
  return formatChangeLabel(context, existingTags, role)
}

function extractInheritedInputTags(inputs: Pick<Utxo, 'label'>[]): string[] {
  const tags: string[] = []
  for (const input of inputs) {
    for (const tag of parseLabel(input.label || '').tags) {
      if (!AUTOMATIC_TAGS.includes(tag)) {
        tags.push(tag)
      }
    }
  }
  return dedupeIgnoringCase(tags)
}

/**
 * True for the contexts `resolveChangeContext` writes when it knows no source.
 * They describe the transaction that made the change, not where coins came from.
 */
function isSourcelessContext(context: string): boolean {
  const toPrefix = t('sign.changeContextToAddress', { address: '' })
  return (
    context === t('sign.changeContextRbf') ||
    context === t('transaction.build.selfSend') ||
    (context.startsWith(toPrefix) &&
      COMPACT_ADDRESS_PATTERN.test(context.slice(toPrefix.length)))
  )
}

function extractInputSources(rawLabel: string): string[] {
  const { text } = extractLabelParts(rawLabel)
  const context = stripChangePrefix(text)
  if (CHANGE_PREFIX_PATTERN.test(text) && isSourcelessContext(context)) {
    return []
  }
  const fromPrefix = t('sign.changeContextFromInput', { source: '' })
  return context.startsWith(fromPrefix)
    ? context.slice(fromPrefix.length).split(LABEL_SEPARATOR)
    : [context]
}

function extractInputProvenance(inputs: Pick<Utxo, 'label'>[]): string {
  const sources = inputs.flatMap((input) =>
    extractInputSources(input.label || '')
  )
  return dedupeIgnoringCase(sources)
    .slice(0, MAX_PROVENANCE_SOURCES)
    .join(LABEL_SEPARATOR)
}

function isDefaultChangeOutput(output: Pick<Output, 'label'>): boolean {
  return output.label === t('sign.changeAddressLabelDefault')
}

function resolveChangeContext(params: {
  inputs: Pick<Utxo, 'label'>[]
  outputs: Pick<Output, 'kind' | 'label' | 'to'>[]
  ownAddresses?: Set<string>
  replacesTxid?: string
  txLabel: string
}): string {
  const trimmedTxLabel = params.txLabel.trim()
  if (trimmedTxLabel) {
    return trimmedTxLabel
  }

  if (params.replacesTxid) {
    return t('sign.changeContextRbf')
  }

  const recipientOutputs = params.outputs.filter(
    (output) =>
      output.kind !== 'change' &&
      output.kind !== 'fakeMix' &&
      !isDefaultChangeOutput(output)
  )

  if (
    params.ownAddresses &&
    recipientOutputs.length > 0 &&
    recipientOutputs.every((output) => params.ownAddresses?.has(output.to))
  ) {
    return t('transaction.build.selfSend')
  }

  const provenance = extractInputProvenance(params.inputs)
  if (provenance) {
    return t('sign.changeContextFromInput', { source: provenance })
  }

  const recipientAddress = recipientOutputs.find((output) =>
    output.to.trim()
  )?.to
  if (recipientAddress) {
    return t('sign.changeContextToAddress', {
      address: formatAddress(recipientAddress.trim(), 'compact')
    })
  }

  return ''
}

/**
 * Derives a fallback transaction label from output address labels without
 * duplicating identical entries or letting bare "[change]" markers pollute
 * the transaction label.
 */
function deriveTxFallbackLabel(
  vout: Pick<Transaction['vout'][number], 'address'>[],
  labels: Record<string, Label>,
  internalAddresses: Set<string>
): string {
  const recipientLabels: string[] = []
  const changeContexts: string[] = []

  for (const output of vout) {
    const raw = labels[output.address]?.label?.trim()
    if (!raw) {
      continue
    }
    const isInternal =
      internalAddresses.has(output.address) || isChangeOutputLabel(raw)
    if (!isInternal) {
      recipientLabels.push(raw)
      continue
    }
    const { tags, text } = extractLabelParts(raw)
    const cleanContext = stripChangePrefix(text)
    if (cleanContext) {
      changeContexts.push(parseLabelTags(cleanContext, tags))
    }
  }

  if (recipientLabels.length > 0) {
    return dedupeIgnoringCase(recipientLabels).join(LABEL_SEPARATOR)
  }

  return dedupeIgnoringCase(changeContexts).join(LABEL_SEPARATOR)
}

export {
  dedupeRepeatedChangeLabel,
  deriveTxFallbackLabel,
  extractInheritedInputTags,
  extractInputProvenance,
  formatChangeLabel,
  getChangeOutputRole,
  isBareChangeLabel,
  isDefaultChangeOutput,
  resolveChangeContext,
  stripChangePrefix,
  upgradeBareChangeLabel
}
export type { ChangeOutputRole }
