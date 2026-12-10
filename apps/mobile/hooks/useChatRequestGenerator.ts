import { useState } from 'react'
import { KeychainKind } from 'react-native-bdk-sdk'
import type { BdkWallet } from 'react-native-bdk-sdk'

import { createArkBolt11Invoice, newArkAddress } from '@/api/ark'
import { getWalletData } from '@/api/bdk'
import { createMintQuote } from '@/api/ecash'
import { MS_PER_SECOND } from '@/constants/time'
import { useLND } from '@/hooks/useLND'
import { ensureArkWalletOpen } from '@/services/arkWallet'
import { getEcashWalletOptions } from '@/services/ecash/walletOptions'
import { useAccountsStore } from '@/store/accounts'
import { getArkAccountOrThrow, useArkStore } from '@/store/ark'
import { useEcashStore } from '@/store/ecash'
import { useLightningStore } from '@/store/lightning'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { useWalletsStore } from '@/store/wallets'
import type { Account } from '@/types/models/Account'
import type { EcashTransaction } from '@/types/models/Ecash'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import {
  buildArkPaymentMessage,
  buildBitcoinPaymentUri,
  buildChatRequestAccounts,
  buildNostrSignRequestMessage,
  collectActiveDraftPsbts,
  validateChatPsbt
} from '@/utils/chatRequestBuilder'
import { randomUuid } from '@/utils/crypto'
import { getAccountWithDecryptedKeys } from '@/utils/decryption'
import { peekDerivedAddress } from '@/utils/derivedAddress'

const MAX_UNUSED_ADDRESS_LOOKAHEAD = 200

type BitcoinRequestInput = {
  kind: 'bitcoin'
  accountId: string
  amountSats?: number
  label?: string
}

type LightningRequestInput = {
  kind: 'lightning'
  amountSats: number
  description?: string
}

type ArkRequestInput = {
  kind: 'ark'
  accountId: string
  label?: string
}

type ArkLightningRequestInput = {
  kind: 'arkLightning'
  accountId: string
  amountSats: number
  description?: string
}

type EcashRequestInput = {
  kind: 'ecash'
  accountId: string
  mintUrl: string
  amountSats: number
  memo?: string
}

type PsbtRequestInput = {
  kind: 'psbt'
  psbt: string
}

type SignRequestInput = {
  kind: 'signRequest'
  content: string
  label?: string
  peerPubkey: string
}

type AgentCommandInput = {
  kind: 'agentCommand'
  command: string
}

type ChatRequestInput =
  | BitcoinRequestInput
  | LightningRequestInput
  | ArkRequestInput
  | ArkLightningRequestInput
  | EcashRequestInput
  | PsbtRequestInput
  | SignRequestInput
  | AgentCommandInput

function buildUsedAddressSet(account: Account): Set<string> {
  const used = new Set<string>()
  for (const tx of account.transactions) {
    for (const output of tx.vout) {
      if (output.address) {
        used.add(output.address)
      }
    }
  }
  return used
}

function findFirstUnusedDerivedAddress(
  wallet: BdkWallet,
  used: ReadonlySet<string>,
  index = 0
): string | null {
  if (index >= MAX_UNUSED_ADDRESS_LOOKAHEAD) {
    return null
  }
  const peeked = peekDerivedAddress(wallet, KeychainKind.External, index)
  if (!peeked?.address) {
    return null
  }
  if (!used.has(peeked.address)) {
    return peeked.address
  }
  return findFirstUnusedDerivedAddress(wallet, used, index + 1)
}

async function loadAccountWalletForReceive(
  account: Account
): Promise<BdkWallet | undefined> {
  const existingWallet = useWalletsStore.getState().wallets[account.id]
  if (existingWallet) {
    return existingWallet
  }
  const decrypted = await getAccountWithDecryptedKeys(account)
  const walletData = await getWalletData(
    decrypted,
    appNetworkToBdkNetwork(account.network)
  )
  if (!walletData) {
    return undefined
  }
  useWalletsStore
    .getState()
    .addAccountWallet(account.id, walletData.wallet, walletData.dbPath)
  return walletData.wallet
}

async function resolveBitcoinReceiveAddress(account: Account): Promise<string> {
  if (account.keys[0]?.creationType === 'importAddress') {
    const imported = account.addresses[0]?.address
    if (!imported) {
      throw new Error('No address available for this account')
    }
    return imported
  }

  const used = buildUsedAddressSet(account)
  const wallet = await loadAccountWalletForReceive(account)

  if (wallet) {
    const derived = findFirstUnusedDerivedAddress(wallet, used)
    if (derived) {
      return derived
    }
  }

  const cachedUnused = account.addresses.find(
    (addr) => addr.keychain === 'external' && !used.has(addr.address)
  )?.address
  if (cachedUnused) {
    return cachedUnused
  }

  const fallback = account.addresses[0]?.address
  if (!fallback) {
    throw new Error('No address available for this account')
  }
  return fallback
}

type ChatRequestDeps = {
  accounts: Account[]
  createLndInvoice: ReturnType<typeof useLND>['createInvoice']
}

async function generateChatRequest(
  input: ChatRequestInput,
  deps: ChatRequestDeps
): Promise<string> {
  if (input.kind === 'bitcoin') {
    const account = deps.accounts.find((a) => a.id === input.accountId)
    if (!account) {
      throw new Error('Bitcoin account not found')
    }
    const address = await resolveBitcoinReceiveAddress(account)
    return buildBitcoinPaymentUri({
      address,
      amountSats: input.amountSats,
      label: input.label
    })
  }

  if (input.kind === 'lightning') {
    const invoice = await deps.createLndInvoice(
      input.amountSats,
      input.description ?? ''
    )
    if (!invoice.payment_request) {
      throw new Error('Failed to create Lightning invoice')
    }
    return invoice.payment_request
  }

  if (input.kind === 'ark') {
    const account = getArkAccountOrThrow(input.accountId)
    await ensureArkWalletOpen(account.id)
    const address = await newArkAddress(account.serverId, account.id)
    return buildArkPaymentMessage({ address, label: input.label })
  }

  if (input.kind === 'arkLightning') {
    const account = getArkAccountOrThrow(input.accountId)
    await ensureArkWalletOpen(account.id)
    const invoice = await createArkBolt11Invoice(
      account.serverId,
      account.id,
      input.amountSats,
      input.description
    )
    return invoice.invoice
  }

  if (input.kind === 'ecash') {
    const options = await getEcashWalletOptions(input.accountId)
    const quote = await createMintQuote(
      input.accountId,
      input.mintUrl,
      input.amountSats,
      options
    )
    const ecashStore = useEcashStore.getState()
    ecashStore.addMintQuote(input.accountId, quote)
    const transaction: EcashTransaction = {
      amount: input.amountSats,
      expiry: quote.expiry,
      id: quote.quote,
      label: input.memo,
      memo: input.memo,
      mintUrl: input.mintUrl,
      quoteId: quote.quote,
      status: 'pending',
      timestamp: new Date().toISOString(),
      type: 'mint'
    }
    ecashStore.addTransaction(input.accountId, transaction)
    return quote.request
  }

  if (input.kind === 'psbt') {
    const validated = validateChatPsbt(input.psbt)
    if (!validated) {
      throw new Error('Invalid PSBT')
    }
    return validated.psbtBase64
  }

  if (input.kind === 'agentCommand') {
    const trimmed = input.command.trim()
    if (!trimmed) {
      throw new Error('Agent command is empty')
    }
    return trimmed
  }

  return buildNostrSignRequestMessage({
    content: input.content,
    label: input.label,
    nowSeconds: Math.floor(Date.now() / MS_PER_SECOND),
    peerPubkey: input.peerPubkey,
    requestId: randomUuid()
  })
}

function useChatRequestGenerator() {
  const [generating, setGenerating] = useState(false)
  const accounts = useAccountsStore((state) => state.accounts)
  const arkAccounts = useArkStore((state) => state.accounts)
  const arkBalances = useArkStore((state) => state.balances)
  const ecashAccounts = useEcashStore((state) => state.accounts)
  const ecashMints = useEcashStore((state) => state.mints)
  const lightningConfig = useLightningStore((state) => state.config)
  const lightningAlias = useLightningStore(
    (state) => state.status.nodeInfo?.alias
  )
  const activeBuilderAccountId = useTransactionBuilderStore(
    (state) => state.accountId
  )
  const activeBuilderPsbt = useTransactionBuilderStore((state) => state.psbt)
  const builderDrafts = useTransactionBuilderStore((state) => state.drafts)
  const { createInvoice: createLndInvoice } = useLND()

  const draftPsbts = collectActiveDraftPsbts({
    accounts,
    activeAccountId: activeBuilderAccountId,
    activePsbtBase64: activeBuilderPsbt?.toBase64(),
    drafts: builderDrafts
  })

  const availableAccounts = buildChatRequestAccounts({
    accounts,
    arkAccounts,
    arkBalances,
    draftPsbts,
    ecashAccounts,
    ecashMints,
    lightningAlias,
    lightningConfig
  })

  // Promise.finally rather than try/finally: React Compiler cannot lower a
  // try statement without a catch clause, and would skip this whole hook.
  function generate(input: ChatRequestInput): Promise<string> {
    setGenerating(true)
    return generateChatRequest(input, { accounts, createLndInvoice }).finally(
      () => setGenerating(false)
    )
  }

  return {
    availableAccounts,
    generate,
    generating
  }
}

export { useChatRequestGenerator }
export type { ChatRequestInput }
