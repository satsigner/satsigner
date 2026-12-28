import {
  boardArkPsbt,
  fetchArkServerInfo,
  fetchArkTipHeight,
  getArkBoardFundingAddress,
  listArkPendingBoards
} from '@/api/ark'
import {
  ARK_BOARD_PAYJOIN_NATIVE_MISSING,
  ARK_LEGACY_BOARD_FUNDING_MISMATCH
} from '@/constants/ark'
import { t } from '@/locales'
import {
  ensureArkWalletOpen,
  fetchArkNextBlockFeeRate
} from '@/services/arkWallet'
import { prefillSendFromAccount } from '@/services/transactionBuilderPrefill'
import { getArkAccountOrThrow, useArkStore } from '@/store/ark'
import { useArkSwapsStore } from '@/store/arkSwaps'
import type { Account } from '@/types/models/Account'
import type { ArkBoardIntent, ArkPendingBoard } from '@/types/models/Ark'
import type { Output } from '@/types/models/Output'
import type { Network } from '@/types/settings/blockchain'
import { txidFromSignedDraft } from '@/utils/arkBoardDeposit'
import {
  buildArkBoardCosignPsbt,
  canAccountFundArkBoard,
  hasArkBoardCosignSessionExpired,
  isArkBoardIntentFresh
} from '@/utils/arkBoardFunding'
import { getArkSwapRequiredBoardSats } from '@/utils/arkSwap'
import { findPayjoinMovedPayment } from '@/utils/payjoinWallet'

type CosignArkBoardFundingParams = {
  intent: ArkBoardIntent
  psbtBase64: string
  signedTxHex: string
  network: Network
}

type BlockMovedPaymentFeeBumpParams = {
  network: Network
  outputs: Pick<Output, 'to'>[]
  signedTxHex: string
}

type PrepareArkBoardFromAccountParams = {
  arkAccountId: string
  fundingAccount: Account
  amountSats: number
}

async function fetchArkBoardIntentLifetime(
  intent: ArkBoardIntent
): Promise<number | undefined> {
  if (intent.lifetimeBlocks !== undefined) {
    return intent.lifetimeBlocks
  }
  const serverInfo = await fetchArkServerInfo(
    intent.serverId,
    intent.arkAccountId
  )
  return serverInfo?.vtxoLifetime
}

async function assertArkBoardIntentFresh(intent: ArkBoardIntent) {
  const [tipHeight, lifetimeBlocks] = await Promise.all([
    fetchArkTipHeight(intent.serverId, intent.arkAccountId),
    fetchArkBoardIntentLifetime(intent)
  ])
  // Checked after those requests, right before registering: the session may
  // close while they run.
  if (hasArkBoardCosignSessionExpired(intent, Date.now())) {
    throw new Error(t('ark.board.cosign.error.sessionExpired'))
  }
  const fresh =
    lifetimeBlocks !== undefined &&
    isArkBoardIntentFresh({
      expiryHeight: intent.expiryHeight,
      lifetimeBlocks,
      tipHeight
    })
  if (!fresh) {
    throw new Error(t('ark.board.cosign.error.staleIntent'))
  }
}

async function registerArkBoard(
  intent: ArkBoardIntent,
  psbtBase64: string
): Promise<ArkPendingBoard> {
  await assertArkBoardIntentFresh(intent)
  try {
    return await boardArkPsbt(
      intent.serverId,
      intent.arkAccountId,
      psbtBase64,
      intent
    )
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === ARK_BOARD_PAYJOIN_NATIVE_MISSING) {
        throw new Error(t('ark.board.error.payjoinNative'), { cause: error })
      }
      if (error.message === ARK_LEGACY_BOARD_FUNDING_MISMATCH) {
        throw new Error(t('ark.board.cosign.error.legacyFundingMismatch'), {
          cause: error
        })
      }
    }
    throw error
  }
}

/**
 * Prefills the transaction builder with a single-transaction board funded by
 * a Satsigner on-chain account. Every board gets a fresh funding address so
 * its expiry height starts from the current tip.
 */
export async function prepareArkBoardFromAccount({
  arkAccountId,
  fundingAccount,
  amountSats
}: PrepareArkBoardFromAccountParams): Promise<ArkBoardIntent> {
  const arkAccount = getArkAccountOrThrow(arkAccountId)
  if (!canAccountFundArkBoard(fundingAccount, arkAccount.network)) {
    throw new Error(t('ark.board.fromWallet.error.ineligible'))
  }

  await ensureArkWalletOpen(arkAccountId)
  const [fundingInfo, tipHeight] = await Promise.all([
    getArkBoardFundingAddress(arkAccount.serverId, arkAccountId),
    fetchArkTipHeight(arkAccount.serverId, arkAccountId)
  ])

  const intent: ArkBoardIntent = {
    ...fundingInfo,
    arkAccountId,
    lifetimeBlocks: fundingInfo.expiryHeight - tipHeight,
    serverId: arkAccount.serverId
  }
  useArkStore.getState().addBoardIntent(intent)

  prefillSendFromAccount({
    account: fundingAccount,
    address: fundingInfo.address,
    amountSats,
    feeRateSatPerVb: await fetchArkNextBlockFeeRate(arkAccountId),
    label: t('ark.board.fromWallet.outputLabel')
  })
  return intent
}

/**
 * Registers a Satsigner-funded board with the Ark server before the funding
 * transaction is broadcast. Broadcasting first would leave the output locked
 * to a script the server alone can sweep after expiry, so any failure here
 * must stop the broadcast.
 */
export async function cosignArkBoardFunding({
  intent,
  psbtBase64,
  signedTxHex,
  network
}: CosignArkBoardFundingParams): Promise<string> {
  const arkAccount = getArkAccountOrThrow(intent.arkAccountId)
  if (arkAccount.network !== network) {
    throw new Error(t('ark.board.cosign.error.networkMismatch'))
  }

  const otherBoardAddresses = Object.keys(
    useArkStore.getState().boardIntents
  ).filter((address) => address !== intent.address)
  const cosign = buildArkBoardCosignPsbt({
    boardAddress: intent.address,
    network,
    otherBoardAddresses,
    psbtBase64,
    signedTxHex
  })
  if (!cosign.ok) {
    throw new Error(t(`ark.board.cosign.error.${cosign.reason}`))
  }
  const requiredBoardSats = getArkSwapRequiredBoardSats(
    useArkSwapsStore.getState().jobs,
    intent.address
  )
  if (
    requiredBoardSats !== undefined &&
    cosign.amountSats < requiredBoardSats
  ) {
    throw new Error(t('ark.board.cosign.error.belowSwapAmount'))
  }

  await ensureArkWalletOpen(intent.arkAccountId)
  const pendingBoards = await listArkPendingBoards(
    intent.serverId,
    intent.arkAccountId
  )
  const registered =
    pendingBoards.find((board) => board.txid === cosign.txid) ??
    (await registerArkBoard(intent, cosign.psbtBase64))
  if (registered.txid !== cosign.txid) {
    throw new Error(t('ark.board.cosign.error.txidMismatch'))
  }

  const store = useArkStore.getState()
  store.addBoardFundingTxid(cosign.txid)
  store.markBoardIntentCosigned(intent.address, registered)
  return cosign.txid
}

/**
 * A payjoin receiver may have moved the payment to an Ark board, which has an
 * exit only under this txid: a fee bump would strand the receiver's coins.
 */
export function blockMovedPaymentFeeBump({
  network,
  outputs,
  signedTxHex
}: BlockMovedPaymentFeeBumpParams): void {
  const txid = txidFromSignedDraft(undefined, signedTxHex)
  if (!txid || !findPayjoinMovedPayment(outputs, signedTxHex, network)) {
    return
  }
  useArkStore.getState().addBoardFundingTxid(txid)
}
