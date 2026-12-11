import * as nostrKinds from 'nostr-tools/kinds'

import { NOSTR_SIGN_REQUEST_BLOCK } from '@/constants/nostr'
import type { Account } from '@/types/models/Account'
import type { ArkAccount, ArkBalance } from '@/types/models/Ark'
import type { EcashAccount, EcashMint } from '@/types/models/Ecash'
import type { LNDConfig } from '@/types/models/Lightning'
import { fiatToSats, satsToFiat } from '@/utils/fiat'
import { formatSatsAsBtc } from '@/utils/format'
import { normalizePsbtToBase64 } from '@/utils/psbt'
import { parsePsbtDetails } from '@/utils/psbtDetails'
import type { PsbtDetails } from '@/utils/psbtDetails'

type ChatRequestAmountMode = 'fiat' | 'sats'

type ChatAgentActionId =
  | 'newSession'
  | 'stop'
  | 'status'
  | 'sessions'
  | 'usage'
  | 'verboseOn'
  | 'verboseOff'
  | 'restart'
  | 'deleteSession'

type ChatAgentAction = {
  id: ChatAgentActionId
  command: string
}

const CHAT_AGENT_TOPUP_PRESETS_SATS = [2000, 5000, 10_000, 21_000] as const

const CHAT_AGENT_ACTIONS: readonly ChatAgentAction[] = [
  { command: '!pi new', id: 'newSession' },
  { command: '!pi stop', id: 'stop' },
  { command: '!pi status', id: 'status' },
  { command: '!pi sessions', id: 'sessions' },
  { command: '!pi usage', id: 'usage' },
  { command: '!pi verbose on', id: 'verboseOn' },
  { command: '!pi verbose off', id: 'verboseOff' },
  { command: '!pi restart', id: 'restart' },
  { command: '!pi delete', id: 'deleteSession' }
]

function buildChatAgentTopupCommand(amountSats?: number): string {
  if (
    amountSats !== undefined &&
    Number.isSafeInteger(amountSats) &&
    amountSats > 0
  ) {
    return `!pi topup ${amountSats}`
  }
  return '!pi topup'
}

type ChatRequestRail =
  | 'bitcoin'
  | 'lightning'
  | 'ark'
  | 'arkLightning'
  | 'ecash'
  | 'psbt'
  | 'signRequest'

type ChatRequestBitcoinAccount = {
  id: string
  name: string
  balanceSats: number
  network: Account['network']
  policyType: Account['policyType']
}

type ChatRequestArkAccount = {
  id: string
  name: string
  balanceSats?: number
  network: ArkAccount['network']
}

type ChatRequestEcashAccount = {
  id: string
  name: string
  mints: { url: string; name?: string; balanceSats: number }[]
}

type ChatRequestLightningNode = {
  alias?: string
  url: string
}

type ChatRequestDraftPsbt = {
  accountId: string
  accountName: string
  psbtBase64: string
  txid: string
  isMultisig: boolean
  keysRequired: number
  keyCount: number
  collectedCount: number
}

type ChatRequestAccounts = {
  bitcoin: ChatRequestBitcoinAccount[]
  lightning: ChatRequestLightningNode | null
  ark: ChatRequestArkAccount[]
  ecash: ChatRequestEcashAccount[]
  draftPsbts: ChatRequestDraftPsbt[]
}

function buildBitcoinPaymentUri({
  address,
  amountSats,
  label
}: {
  address: string
  amountSats?: number
  label?: string
}): string {
  const trimmedAddress = address.trim()
  const params: string[] = []
  if (amountSats && amountSats > 0) {
    params.push(`amount=${formatSatsAsBtc(amountSats)}`)
  }
  const trimmedLabel = label?.trim()
  if (trimmedLabel) {
    params.push(`label=${encodeURIComponent(trimmedLabel)}`)
  }
  if (params.length === 0) {
    return `bitcoin:${trimmedAddress}`
  }
  return `bitcoin:${trimmedAddress}?${params.join('&')}`
}

function buildArkPaymentMessage({
  address,
  label
}: {
  address: string
  label?: string
}): string {
  const trimmedAddress = address.trim()
  const trimmedLabel = label?.trim()
  if (!trimmedLabel) {
    return trimmedAddress
  }
  return `${trimmedLabel}\n${trimmedAddress}`
}

function buildNostrSignRequestMessage({
  content,
  label,
  nowSeconds,
  peerPubkey,
  requestId
}: {
  content: string
  label?: string
  nowSeconds: number
  peerPubkey: string
  requestId: string
}): string {
  const event = {
    content: content.trim(),
    created_at: nowSeconds,
    kind: nostrKinds.ShortTextNote,
    tags: []
  }
  const trimmedLabel = label?.trim()
  const payload = {
    id: requestId,
    ...(trimmedLabel ? { label: trimmedLabel } : {}),
    method: 'sign_event',
    params: [JSON.stringify(event)],
    pubkey: peerPubkey
  }
  return `\`\`\`${NOSTR_SIGN_REQUEST_BLOCK}\n${JSON.stringify(payload, null, 2)}\n\`\`\``
}

function validateChatPsbt(raw: string): {
  psbtBase64: string
  details: PsbtDetails
} | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  const psbtBase64 = normalizePsbtToBase64(trimmed)
  const details = parsePsbtDetails(psbtBase64)
  if (!details) {
    return null
  }
  return { details, psbtBase64 }
}

type SavedPsbtDraftLike = {
  prebuiltPsbtBase64?: string
  signedPsbtBase64?: string
}

function collectActiveDraftPsbts({
  accounts,
  activeAccountId,
  activePsbtBase64,
  drafts
}: {
  accounts: Pick<Account, 'id' | 'name'>[]
  activeAccountId?: string
  activePsbtBase64?: string
  drafts: Record<string, SavedPsbtDraftLike | undefined>
}): ChatRequestDraftPsbt[] {
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]))
  const results: ChatRequestDraftPsbt[] = []
  const seenAccountIds = new Set<string>()

  function tryPush(accountId: string, rawPsbt: string | undefined) {
    if (!rawPsbt || seenAccountIds.has(accountId)) {
      return
    }
    const accountName = accountNames.get(accountId)
    if (!accountName) {
      return
    }
    const validated = validateChatPsbt(rawPsbt)
    if (!validated) {
      return
    }
    seenAccountIds.add(accountId)
    results.push({
      accountId,
      accountName,
      collectedCount: validated.details.collectedSignatures.length,
      isMultisig: validated.details.keyCount > 1,
      keyCount: validated.details.keyCount,
      keysRequired: validated.details.keysRequired,
      psbtBase64: validated.psbtBase64,
      txid: validated.details.txid
    })
  }

  if (activeAccountId && activePsbtBase64) {
    tryPush(activeAccountId, activePsbtBase64)
  }

  for (const [accountId, draft] of Object.entries(drafts)) {
    tryPush(accountId, draft?.signedPsbtBase64 ?? draft?.prebuiltPsbtBase64)
  }

  return results
}

function buildChatRequestAccounts({
  accounts,
  arkAccounts,
  arkBalances,
  ecashAccounts,
  ecashMints,
  lightningConfig,
  lightningAlias,
  draftPsbts
}: {
  accounts: Account[]
  arkAccounts: ArkAccount[]
  arkBalances: Record<string, ArkBalance | undefined>
  ecashAccounts: EcashAccount[]
  ecashMints: Record<string, EcashMint[] | undefined>
  lightningConfig: Pick<LNDConfig, 'url'> | null
  lightningAlias?: string
  draftPsbts: ChatRequestDraftPsbt[]
}): ChatRequestAccounts {
  const bitcoin: ChatRequestBitcoinAccount[] = accounts.map((account) => ({
    balanceSats: account.summary.balance,
    id: account.id,
    name: account.name,
    network: account.network,
    policyType: account.policyType
  }))

  const lightning: ChatRequestLightningNode | null = lightningConfig
    ? { alias: lightningAlias, url: lightningConfig.url }
    : null

  const ark: ChatRequestArkAccount[] = arkAccounts.map((account) => ({
    balanceSats: arkBalances[account.id]?.spendableSats,
    id: account.id,
    name: account.name,
    network: account.network
  }))

  const ecash: ChatRequestEcashAccount[] = ecashAccounts
    .map((account) => {
      const mints = (ecashMints[account.id] ?? []).map((mint) => ({
        balanceSats: mint.balance,
        name: mint.name,
        url: mint.url
      }))
      return { id: account.id, mints, name: account.name }
    })
    .filter((account) => account.mints.length > 0)

  return { ark, bitcoin, draftPsbts, ecash, lightning }
}

const FIAT_INPUT_DECIMALS = 2

function parseChatRequestSatsInput(raw: string): number {
  const cleaned = raw.replaceAll(/[^0-9]/g, '')
  if (!cleaned) {
    return 0
  }
  const parsed = Number.parseInt(cleaned, 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0
}

function parseChatRequestFiatInput(raw: string): number | null {
  const normalized = raw.trim().replaceAll(',', '.')
  if (!normalized || !/^\d*(?:\.\d*)?$/.test(normalized)) {
    return null
  }
  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function parseChatRequestAmountSats({
  mode,
  satsInput,
  fiatInput,
  price
}: {
  mode: ChatRequestAmountMode
  satsInput: string
  fiatInput: string
  price: number
}): number {
  if (mode === 'sats') {
    return parseChatRequestSatsInput(satsInput)
  }
  const fiat = parseChatRequestFiatInput(fiatInput)
  if (fiat === null || !(price > 0)) {
    return 0
  }
  return fiatToSats(fiat, price)
}

function convertChatRequestSatsToFiatInput(
  sats: number,
  price: number
): string {
  const fiat = satsToFiat(sats, price, true)
  return fiat > 0 ? fiat.toFixed(FIAT_INPUT_DECIMALS) : ''
}

export {
  buildArkPaymentMessage,
  buildBitcoinPaymentUri,
  buildChatAgentTopupCommand,
  buildChatRequestAccounts,
  buildNostrSignRequestMessage,
  CHAT_AGENT_ACTIONS,
  CHAT_AGENT_TOPUP_PRESETS_SATS,
  collectActiveDraftPsbts,
  convertChatRequestSatsToFiatInput,
  parseChatRequestAmountSats,
  parseChatRequestFiatInput,
  parseChatRequestSatsInput,
  validateChatPsbt
}
export type {
  ChatAgentAction,
  ChatAgentActionId,
  ChatRequestAccounts,
  ChatRequestAmountMode,
  ChatRequestArkAccount,
  ChatRequestBitcoinAccount,
  ChatRequestDraftPsbt,
  ChatRequestEcashAccount,
  ChatRequestLightningNode,
  ChatRequestRail
}
