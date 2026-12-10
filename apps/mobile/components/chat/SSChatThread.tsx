import { FlashList } from '@shopify/flash-list'
import type { ListRenderItemInfo } from '@shopify/flash-list'
import { useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { createContext, use, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { toast } from 'sonner-native'

import SSChatAccountPicker from '@/components/chat/SSChatAccountPicker'
import SSChatAgentReply from '@/components/chat/SSChatAgentReply'
import SSChatComposer from '@/components/chat/SSChatComposer'
import type {
  SSChatComposerReply,
  SSChatComposerSendOption
} from '@/components/chat/SSChatComposer'
import SSChatDaySeparator from '@/components/chat/SSChatDaySeparator'
import SSChatImages from '@/components/chat/SSChatImages'
import SSChatPaymentRequests from '@/components/chat/SSChatPaymentRequests'
import type { ChatPaymentActions } from '@/components/chat/SSChatPaymentRequests'
import SSChatReactions from '@/components/chat/SSChatReactions'
import SSChatRequestSheet from '@/components/chat/SSChatRequestSheet'
import SSChatSignRequestCard from '@/components/chat/SSChatSignRequestCard'
import SSNewMessagesPill from '@/components/chat/SSNewMessagesPill'
import SSNostrMessage from '@/components/SSNostrMessage'
import SSPaymentMethodPicker from '@/components/SSPaymentMethodPicker'
import SSText from '@/components/SSText'
import { NOSTR_DM_MESSAGE_MAX_LENGTH } from '@/constants/nostr'
import { useAccountKeyFingerprints } from '@/hooks/useAccountKeyFingerprints'
import { useChatBitcoinRequestPay } from '@/hooks/useChatBitcoinRequestPay'
import { useChatInvoicePay } from '@/hooks/useChatInvoicePay'
import { useChatRequestGenerator } from '@/hooks/useChatRequestGenerator'
import type { ChatRequestInput } from '@/hooks/useChatRequestGenerator'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useLocalDayStart } from '@/hooks/useLocalDayStart'
import {
  CHAT_VISIBLE_CONTENT_POSITION,
  useNostrChatScroll
} from '@/hooks/useNostrChatScroll'
import { getAuthorLabel } from '@/hooks/useNostrMessage'
import type { AuthorDisplayInfo } from '@/hooks/useNostrMessage'
import { useNostrSignFlow } from '@/hooks/useNostrSignFlow'
import { useNow } from '@/hooks/useNow'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { Account } from '@/types/models/Account'
import type { NostrChatThreadItem, NostrDM } from '@/types/models/Nostr'
import {
  findChatPaymentRequests,
  hasChatInvoice
} from '@/utils/chatPaymentRequests'
import type { ChatPaymentRequest } from '@/utils/chatPaymentRequests'
import { buildSignBatchView } from '@/utils/nip46EventSummary'
import { getPubKeyHexFromNpub, parseNostrTransaction } from '@/utils/nostr'
import { buildAgentReplyLabel } from '@/utils/nostrChatAgent'
import { parseChatMessageImages } from '@/utils/nostrChatImages'
import type { NostrChatAgentDeliveryMode } from '@/utils/nostrChatTags'
import {
  getChatAgentStatus,
  summarizeChatReactions
} from '@/utils/nostrChatReactions'
import {
  buildChatRows,
  buildReplyPreview,
  findRowIndex,
  formatChatDayLabel
} from '@/utils/nostrChatRows'
import type { ChatRow } from '@/utils/nostrChatRows'
import { getDmText } from '@/utils/nostrDms'
import { getNostrErrorMessage } from '@/utils/nostrErrorMessage'
import type { KeyFingerprintsByAccount } from '@/utils/psbt'

type VisibleComponents = Map<string, { sankey: boolean; status: boolean }>

/** Approve / reject / resend for a message's batch of signature requests. */
type ChatSignActions = {
  busyMessageId: string | null
  canSign: boolean
  nowSeconds: number
  onApprove: (messageId: string) => void
  onReject: (messageId: string) => void
  onResend: (messageId: string) => void
  signerLabel: string
}

type ChatThreadRowContext = {
  accounts: Account[]
  keyFingerprintsByAccount: KeyFingerprintsByAccount
  onGoToSignFlow: (messageContent: string) => void
  onOpenLinkedTx: (accountId: string, txId: string) => void
  paymentActions: ChatPaymentActions
  signActions?: ChatSignActions
  ownHex: string | null
  peerHex: string | null
  onRemoveReaction?: (reactionIds: string[]) => void
  formattedNpubs: Map<string, AuthorDisplayInfo>
  messagesById: ReadonlyMap<string, NostrDM>
  todayStart: number
  onAuthorPress?: (authorNpub: string) => void
  onLongPress?: (msgId: string) => void
  onReplyPreviewPress: (parentId: string) => void
  onToggleVisibility: (msgId: string, component: 'sankey' | 'status') => void
  ownNpub: string
  visibleComponents: VisibleComponents
}

const ChatThreadContext = createContext<ChatThreadRowContext | null>(null)

const NO_VISIBLE_COMPONENTS: VisibleComponents = new Map()

function getThreadDm(item: NostrChatThreadItem): NostrDM {
  return item.dm
}

function ChatThreadRow({ row }: { row: ChatRow<NostrChatThreadItem> }) {
  const context = use(ChatThreadContext)
  if (!context) {
    return null
  }
  if (row.kind === 'day') {
    return (
      <SSChatDaySeparator
        label={formatChatDayLabel(row.dayStart, context.todayStart)}
      />
    )
  }
  const { agent, dm, failed, reactions } = row.item
  // The status line only makes sense on my messages: the peer is answering them.
  const agentStatus =
    dm.author === context.ownNpub && context.peerHex
      ? getChatAgentStatus(reactions, context.peerHex)
      : null
  const preview = dm.replyToId
    ? buildReplyPreview(dm.replyToId, context.messagesById)
    : undefined
  const rawText = getDmText(dm) ?? ''
  const { images, text } = parseChatMessageImages(rawText)
  const paymentRequests = findChatPaymentRequests(text)
  const { signActions } = context
  const signRequests = row.item.signRequests ?? []
  return (
    <SSNostrMessage
      item={dm}
      account={undefined}
      accounts={context.accounts}
      keyFingerprintsByAccount={context.keyFingerprintsByAccount}
      formattedNpubs={context.formattedNpubs}
      visibleComponents={context.visibleComponents}
      onToggleVisibility={context.onToggleVisibility}
      onGoToSignFlow={context.onGoToSignFlow}
      onOpenLinkedTx={context.onOpenLinkedTx}
      ownNpub={context.ownNpub}
      onAuthorPress={context.onAuthorPress}
      failed={failed}
      isContinuation={row.isContinuation}
      replyPreview={
        preview
          ? {
              ...preview,
              authorName: preview.authorKey
                ? getAuthorLabel(context.formattedNpubs, preview.authorKey)
                : ''
            }
          : undefined
      }
      onReplyPreviewPress={context.onReplyPreviewPress}
      onLongPress={context.onLongPress}
      renderMarkdown
      displayText={images.length > 0 ? text : undefined}
      collapseText={hasChatInvoice(paymentRequests)}
      attachments={
        <>
          <SSChatImages
            images={images}
            privacyMode={context.paymentActions.displayPreferences.privacyMode}
          />
          <SSChatPaymentRequests
            actions={context.paymentActions}
            requests={paymentRequests}
          />
          <SSChatAgentReply
            label={
              agent
                ? buildAgentReplyLabel(
                    agent,
                    context.paymentActions.displayPreferences.privacyMode
                  )
                : undefined
            }
          />
          {signActions && signRequests.length > 0 ? (
            <SSChatSignRequestCard
              view={buildSignBatchView(signRequests, signActions.nowSeconds)}
              signerLabel={signActions.signerLabel}
              busy={signActions.busyMessageId === dm.id}
              canSign={signActions.canSign}
              messageId={dm.id}
              onApprove={signActions.onApprove}
              onReject={signActions.onReject}
              onResend={signActions.onResend}
            />
          ) : null}
          <SSChatReactions
            summaries={summarizeChatReactions(reactions, context.ownHex)}
            agentStatus={agentStatus}
            onRemove={context.onRemoveReaction}
          />
        </>
      }
    />
  )
}

function renderChatThreadRow({
  item
}: ListRenderItemInfo<ChatRow<NostrChatThreadItem>>) {
  return <ChatThreadRow row={item} />
}

function getChatRowKey(row: ChatRow<NostrChatThreadItem>) {
  return row.key
}

function getChatRowType(row: ChatRow<NostrChatThreadItem>) {
  return row.kind
}

type SSChatThreadProps = {
  items: NostrChatThreadItem[]
  /** Author display info keyed by npub: us and the peer. */
  formattedNpubs: Map<string, AuthorDisplayInfo>
  onSend: (text: string) => void
  /** Agent chat delivery modes revealed on long-pressing send. */
  onSendWithMode?: (text: string, mode: NostrChatAgentDeliveryMode) => void
  sending?: boolean
  inputValue: string
  onInputChange: (text: string) => void
  emptyText?: string
  /** npub of the identity sending from this thread (marks "you"). */
  ownNpub: string
  /** Overrides author-press navigation (default: none in DM context). */
  onAuthorPress?: (authorNpub: string) => void
  /** Called when the user scrolls to the oldest loaded message. */
  onLoadOlder?: () => void
  loadingOlder?: boolean
  onMessageLongPress?: (msgId: string) => void
  /** Reply parent that isn't in the loaded rows (e.g. open its details). */
  onOpenMessage?: (msgId: string) => void
  replyTo?: SSChatComposerReply
  onCancelReply?: () => void
  /** Hex pubkey of the peer, whose 👀 ✅ ⚠️ reactions read as agent status. */
  peerHex?: string
  /** Lets my reaction chips take my reactions back; without it they are read-only. */
  onRemoveReaction?: (reactionIds: string[]) => void
  /** Signature request cards; without it requests show as plain text. */
  signActions?: ChatSignActions
}

/**
 * Shared DM thread: bottom-anchored list rendering the SAME message card as
 * the bitcoin devices group chat (SSNostrMessage), "new messages" pill, and
 * the shared composer.
 */
export type { ChatSignActions }

export default function SSChatThread({
  items,
  formattedNpubs,
  onSend,
  onSendWithMode,
  sending = false,
  inputValue,
  onInputChange,
  emptyText,
  ownNpub,
  onAuthorPress,
  onLoadOlder,
  loadingOlder = false,
  onMessageLongPress,
  onOpenMessage,
  replyTo,
  onCancelReply,
  peerHex,
  onRemoveReaction,
  signActions
}: SSChatThreadProps) {
  const [visibleComponents, setVisibleComponents] = useState(
    NO_VISIBLE_COMPONENTS
  )
  const [requestSheetVisible, setRequestSheetVisible] = useState(false)
  const router = useRouter()
  const headerHeight = useHeaderHeight()
  const accounts = useAccountsStore((state) => state.accounts)
  const { data: keyFingerprintsByAccount = {} } =
    useAccountKeyFingerprints(accounts)
  const { handleGoToSignFlow } = useNostrSignFlow()
  const {
    availableAccounts: requestAccounts,
    generate: generateRequest,
    generating: generatingRequest
  } = useChatRequestGenerator()
  const rows = buildChatRows(items, getThreadDm)
  const {
    listRef,
    scrollHandlers,
    scrollToBottom,
    scrollToIndex,
    showNewMessages
  } = useNostrChatScroll<ChatRow<NostrChatThreadItem>>(items.at(-1)?.dm.id)
  const todayStart = useLocalDayStart()
  const displayPreferences = useDisplayPreferences()
  const nowMs = useNow()
  const {
    canPay: canPayInvoice,
    copy: copyPaymentRequest,
    pay: payInvoice,
    paymentMethods,
    paymentSheetRef,
    pendingAmountSats: pendingInvoiceAmountSats,
    selectMethod
  } = useChatInvoicePay()
  const {
    accountSheetRef,
    canPay: canPayBitcoinRequest,
    pay: payBitcoinRequest,
    pendingAccounts,
    pendingAmountSats: pendingBitcoinAmountSats,
    selectAccount
  } = useChatBitcoinRequestPay()

  function handleSend() {
    const text = inputValue.trim()
    if (!text) {
      return
    }
    onSend(text)
  }

  function handleSendQueue() {
    const text = inputValue.trim()
    if (!text || !onSendWithMode) {
      return
    }
    onSendWithMode(text, 'queue')
  }

  function handleSendSteer() {
    const text = inputValue.trim()
    if (!text || !onSendWithMode) {
      return
    }
    onSendWithMode(text, 'steer')
  }

  const sendOptions: SSChatComposerSendOption[] | undefined = onSendWithMode
    ? [
        {
          id: 'queue',
          label: t('nostrIdentity.chat.sendOptions.queue'),
          onPress: handleSendQueue,
          subtitle: t('nostrIdentity.chat.sendOptions.queueSubtitle')
        },
        {
          id: 'steer',
          label: t('nostrIdentity.chat.sendOptions.steer'),
          onPress: handleSendSteer,
          subtitle: t('nostrIdentity.chat.sendOptions.steerSubtitle')
        }
      ]
    : undefined

  function handleReplyPreviewPress(parentId: string) {
    const index = findRowIndex(rows, parentId)
    if (index === -1) {
      onOpenMessage?.(parentId)
      return
    }
    scrollToIndex(index)
  }

  function handleToggleVisibility(
    msgId: string,
    component: 'sankey' | 'status'
  ) {
    setVisibleComponents((prev) => {
      const next = new Map(prev)
      const current = next.get(msgId) ?? { sankey: false, status: false }
      next.set(msgId, { ...current, [component]: true })
      return next
    })
  }

  function handlePaymentCopy(text: string) {
    void copyPaymentRequest(text)
  }

  function handlePaymentPay(request: ChatPaymentRequest) {
    if (request.kind === 'lightning') {
      payInvoice(request)
      return
    }
    payBitcoinRequest(request)
  }

  function canPayBitcoin(request: ChatPaymentRequest) {
    return request.kind === 'bitcoin' && canPayBitcoinRequest(request)
  }

  async function goToSignFlowOrReport(messageContent: string) {
    try {
      const transactionData = parseNostrTransaction(messageContent)
      if (!transactionData) {
        toast.error(t('common.error.transactionDataParseFailed'))
        return
      }
      await handleGoToSignFlow(transactionData)
    } catch {
      toast.error(t('common.error.openSignFlowFailed'))
    }
  }

  function handleGoToSignFlowClick(messageContent: string) {
    void goToSignFlowOrReport(messageContent)
  }

  function handleOpenLinkedTx(matchedAccountId: string, linkedTxId: string) {
    router.push(
      `/signer/bitcoin/account/${matchedAccountId}/transaction/${linkedTxId}`
    )
  }

  function handleOpenRequestSheet() {
    setRequestSheetVisible(true)
  }

  function handleCloseRequestSheet() {
    setRequestSheetVisible(false)
  }

  async function submitRequestOrReport(requestInput: ChatRequestInput) {
    try {
      const payload = await generateRequest(requestInput)
      setRequestSheetVisible(false)
      onSend(payload)
    } catch (error) {
      toast.error(t('nostrIdentity.chat.request.failed'), {
        description: getNostrErrorMessage(error)
      })
    }
  }

  function handleSubmitRequest(requestInput: ChatRequestInput) {
    void submitRequestOrReport(requestInput)
  }

  const rowContext: ChatThreadRowContext = {
    accounts,
    formattedNpubs,
    keyFingerprintsByAccount,
    messagesById: new Map(items.map(({ dm }) => [dm.id, dm])),
    onAuthorPress,
    onGoToSignFlow: handleGoToSignFlowClick,
    onLongPress: onMessageLongPress,
    onOpenLinkedTx: handleOpenLinkedTx,
    onRemoveReaction,
    onReplyPreviewPress: handleReplyPreviewPress,
    onToggleVisibility: handleToggleVisibility,
    ownHex: getPubKeyHexFromNpub(ownNpub),
    ownNpub,
    paymentActions: {
      canPayBitcoin,
      canPayInvoice,
      displayPreferences,
      nowMs,
      onCopy: handlePaymentCopy,
      onPay: handlePaymentPay
    },
    peerHex: peerHex ?? null,
    signActions,
    todayStart,
    visibleComponents
  }

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.container}
    >
      <View style={styles.messagesContainer}>
        {items.length === 0 ? (
          <View style={styles.emptyContainer}>
            <SSText center color="muted">
              {emptyText ?? t('nostrIdentity.chat.noMessages')}
            </SSText>
          </View>
        ) : (
          <ChatThreadContext
            // oxlint-disable-next-line react/jsx-no-constructed-context-values -- React Compiler memoizes rowContext on its inputs
            value={rowContext}
          >
            <FlashList
              ref={listRef}
              data={rows}
              renderItem={renderChatThreadRow}
              keyExtractor={getChatRowKey}
              getItemType={getChatRowType}
              extraData={rowContext}
              maintainVisibleContentPosition={CHAT_VISIBLE_CONTENT_POSITION}
              onStartReached={onLoadOlder}
              ListHeaderComponent={
                loadingOlder ? <ActivityIndicator color={Colors.white} /> : null
              }
              {...scrollHandlers}
              scrollEventThrottle={16}
              contentContainerStyle={styles.listContent}
            />
          </ChatThreadContext>
        )}
        {showNewMessages ? (
          <SSNewMessagesPill
            label={t('nostrIdentity.chat.newMessages')}
            onPress={scrollToBottom}
          />
        ) : null}
      </View>
      <SSChatComposer
        value={inputValue}
        onChangeText={onInputChange}
        onSend={handleSend}
        placeholder={t('nostrIdentity.chat.messagePlaceholder')}
        sendLabel={t('nostrIdentity.chat.send')}
        maxLength={NOSTR_DM_MESSAGE_MAX_LENGTH}
        disabled={sending}
        loading={sending}
        replyTo={replyTo}
        onCancelReply={onCancelReply}
        onAddPress={handleOpenRequestSheet}
        sendOptions={sendOptions}
      />
      <SSChatRequestSheet
        visible={requestSheetVisible}
        accounts={requestAccounts}
        peerPubkey={peerHex}
        privacyMode={displayPreferences.privacyMode}
        submitting={generatingRequest}
        onClose={handleCloseRequestSheet}
        onSubmit={handleSubmitRequest}
      />
      <SSPaymentMethodPicker
        ref={paymentSheetRef}
        onSelect={selectMethod}
        methods={paymentMethods}
        amountSats={pendingInvoiceAmountSats}
        privacyMode={displayPreferences.privacyMode}
      />
      <SSChatAccountPicker
        ref={accountSheetRef}
        accounts={pendingAccounts}
        amountSats={pendingBitcoinAmountSats}
        privacyMode={displayPreferences.privacyMode}
        onSelect={selectAccount}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  emptyContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center'
  },
  listContent: {
    paddingBottom: 8
  },
  messagesContainer: {
    flex: 1,
    paddingBottom: 8
  }
})
