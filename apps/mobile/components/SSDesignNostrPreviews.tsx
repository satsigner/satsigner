import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types'
import * as nostrKinds from 'nostr-tools/kinds'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import SSChatAccountPicker from '@/components/chat/SSChatAccountPicker'
import SSChatComposer from '@/components/chat/SSChatComposer'
import SSChatDaySeparator from '@/components/chat/SSChatDaySeparator'
import SSChatPaymentRequestCard from '@/components/chat/SSChatPaymentRequestCard'
import SSChatPaymentRequests from '@/components/chat/SSChatPaymentRequests'
import type { ChatPaymentActions } from '@/components/chat/SSChatPaymentRequests'
import SSChatReactions from '@/components/chat/SSChatReactions'
import SSChatRequestSheet from '@/components/chat/SSChatRequestSheet'
import SSChatSessionMenu from '@/components/chat/SSChatSessionMenu'
import SSChatSignRequestCard from '@/components/chat/SSChatSignRequestCard'
import SSMessageActionsModal from '@/components/chat/SSMessageActionsModal'
import SSMessageDetail from '@/components/chat/SSMessageDetail'
import SSNewMessagesPill from '@/components/chat/SSNewMessagesPill'
import SSNostrConversationList from '@/components/chat/SSNostrConversationList'
import SSButton from '@/components/SSButton'
import SSDesignSection from '@/components/SSDesignSection'
import SSNostrKeyFormatTabs from '@/components/SSNostrKeyFormatTabs'
import SSNostrKeyQRModal from '@/components/SSNostrKeyQRModal'
import SSNostrMessage from '@/components/SSNostrMessage'
import SSNostrNoteReactions from '@/components/SSNostrNoteReactions'
import SSPairedTabs from '@/components/SSPairedTabs'
import SSSeparator from '@/components/SSSeparator'
import SSShadedKeyText from '@/components/SSShadedKeyText'
import SSText from '@/components/SSText'
import {
  DESIGN_CHAT_PAY_ACCOUNTS,
  DESIGN_CHAT_PAYMENT_CARDS,
  DESIGN_CHAT_PSBT_CARDS,
  DESIGN_CHAT_REQUEST_ACCOUNTS,
  DESIGN_CHAT_SIGN_CARDS,
  DESIGN_NOSTR_ARCHIVED_SESSIONS,
  DESIGN_NOSTR_AUTHORS,
  DESIGN_NOSTR_CHAT_SETS,
  DESIGN_NOSTR_FOLLOWING_CONVERSATIONS,
  DESIGN_NOSTR_ME_HEX,
  DESIGN_NOSTR_ME_NPUB,
  DESIGN_NOSTR_MESSAGE_DETAIL_SETS,
  DESIGN_NOSTR_OTHER_CONVERSATIONS,
  DESIGN_NOSTR_REACTION_SETS,
  DESIGN_NOSTR_SAMPLE_NSEC,
  DESIGN_NOSTR_SIGNER_LABEL,
  DESIGN_NOSTR_SWEEP_SESSION_TITLE
} from '@/constants/designNostrSamples'
import {
  NOSTR_GROUP_CHAT_MESSAGE_MAX_LENGTH,
  NOSTR_KEY_LINE_BREAK_EVERY
} from '@/constants/nostr'
import { MS_PER_SECOND } from '@/constants/time'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import { useLocalDayStart } from '@/hooks/useLocalDayStart'
import { getAuthorLabel } from '@/hooks/useNostrMessage'
import { useNow } from '@/hooks/useNow'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import type { Account } from '@/types/models/Account'
import type { NostrChatReaction, NostrDM } from '@/types/models/Nostr'
import {
  findChatPaymentRequests,
  hasChatInvoice,
  isChatPaymentRequestExpired
} from '@/utils/chatPaymentRequests'
import type { ChatPaymentRequest } from '@/utils/chatPaymentRequests'
import { buildSignBatchView } from '@/utils/nip46EventSummary'
import { formatNostrKey } from '@/utils/nostr'
import type { NostrKeyFormat } from '@/utils/nostr'
import {
  getChatAgentStatus,
  groupReactionsByMessage,
  summarizeChatReactions
} from '@/utils/nostrChatReactions'
import {
  buildChatRows,
  buildReplyPreview,
  formatChatDayLabel
} from '@/utils/nostrChatRows'
import { getDmText } from '@/utils/nostrDms'
import { buildMessageDetailRows } from '@/utils/nostrMessageDetail'

const tn = _tn('settings.developer.designSystem.features')

type SetPreviewProps = {
  setIndex: number
}

type InboxTab = 'following' | 'others'

/** Main chat with a signing key, or a named session on a watch-only identity. */
type SessionMenuSample = 'default' | 'named'

const NO_ACCOUNTS: Account[] = []
const NO_VISIBLE_COMPONENTS = new Map<
  string,
  { sankey: boolean; status: boolean }
>()
const NO_KEY_FINGERPRINTS = {}
const NO_PEER_PROFILES = {}
const SAMPLE_REPLY_WRAP_COUNT = 3
const NO_REACTIONS: NostrChatReaction[] = []

function canPayAnyRequest() {
  return true
}

function NOOP() {
  // design preview only
}

function identityDm(item: NostrDM): NostrDM {
  return item
}

function nowSeconds() {
  return Math.floor(Date.now() / MS_PER_SECOND)
}

function NostrChatPreview({ setIndex }: SetPreviewProps) {
  const { failedIds, messages, peerHex, reactions } =
    DESIGN_NOSTR_CHAT_SETS[setIndex].data
  const displayPreferences = useDisplayPreferences()
  const nowMs = useNow()
  const accountSheetRef = useRef<BottomSheetMethods>(null)
  const [payAmountSats, setPayAmountSats] = useState(0)
  const reactionsByMessage = groupReactionsByMessage(reactions)
  const [input, setInput] = useState('')
  const [replyTo, setReplyTo] = useState<NostrDM>()
  const [selected, setSelected] = useState<NostrDM>()
  const [inboxTab, setInboxTab] = useState<InboxTab>('following')
  const [sessionMenu, setSessionMenu] = useState<SessionMenuSample>()
  const [requestSheetVisible, setRequestSheetVisible] = useState(false)
  const [visibleComponents, setVisibleComponents] = useState(
    NO_VISIBLE_COMPONENTS
  )
  const rows = buildChatRows(messages, identityDm)
  const messagesById = new Map(messages.map((message) => [message.id, message]))
  const todayStart = useLocalDayStart()

  function handleLongPress(messageId: string) {
    setSelected(messagesById.get(messageId))
  }

  function handleCloseActions() {
    setSelected(undefined)
  }

  function handleReply() {
    setReplyTo(selected)
    setSelected(undefined)
  }

  function handleCancelReply() {
    setReplyTo(undefined)
  }

  function handlePay(request: ChatPaymentRequest) {
    if (request.kind === 'bitcoin') {
      setPayAmountSats(request.amountSats)
      accountSheetRef.current?.expand()
    }
  }

  function handleSelectAccount() {
    accountSheetRef.current?.close()
  }

  function handleOpenDefaultSessionMenu() {
    setSessionMenu('default')
  }

  function handleOpenNamedSessionMenu() {
    setSessionMenu('named')
  }

  function handleCloseSessionMenu() {
    setSessionMenu(undefined)
  }

  function handleOpenRequestSheet() {
    setRequestSheetVisible(true)
  }

  function handleCloseRequestSheet() {
    setRequestSheetVisible(false)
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

  const paymentActions: ChatPaymentActions = {
    canPayBitcoin: canPayAnyRequest,
    canPayInvoice: canPayAnyRequest,
    displayPreferences,
    nowMs,
    onCopy: NOOP,
    onPay: handlePay
  }

  return (
    <SSScrollView showsVerticalScrollIndicator={false}>
      <SSVStack gap="lg" style={styles.scrollContent}>
        <SSDesignSection title={tn('nostrChatMessages')}>
          <View>
            {rows.map((row) => {
              if (row.kind === 'day') {
                return (
                  <SSChatDaySeparator
                    key={row.key}
                    label={formatChatDayLabel(row.dayStart, todayStart)}
                  />
                )
              }
              const preview = row.item.replyToId
                ? buildReplyPreview(row.item.replyToId, messagesById)
                : undefined
              const paymentRequests = findChatPaymentRequests(
                getDmText(row.item) ?? ''
              )
              const messageReactions =
                reactionsByMessage.get(row.item.id) ?? NO_REACTIONS
              const agentStatus =
                row.item.author === DESIGN_NOSTR_ME_HEX
                  ? getChatAgentStatus(messageReactions, peerHex)
                  : null
              return (
                <SSNostrMessage
                  key={row.key}
                  item={row.item}
                  account={undefined}
                  accounts={NO_ACCOUNTS}
                  keyFingerprintsByAccount={NO_KEY_FINGERPRINTS}
                  formattedNpubs={DESIGN_NOSTR_AUTHORS}
                  visibleComponents={visibleComponents}
                  onToggleVisibility={handleToggleVisibility}
                  onGoToSignFlow={NOOP}
                  ownNpub={DESIGN_NOSTR_ME_NPUB}
                  failed={failedIds.includes(row.item.id)}
                  onRetry={NOOP}
                  isContinuation={row.isContinuation}
                  replyPreview={
                    preview
                      ? {
                          ...preview,
                          authorName: preview.authorKey
                            ? getAuthorLabel(
                                DESIGN_NOSTR_AUTHORS,
                                preview.authorKey
                              )
                            : ''
                        }
                      : undefined
                  }
                  onReplyPreviewPress={NOOP}
                  onLongPress={handleLongPress}
                  renderMarkdown
                  collapseText={hasChatInvoice(paymentRequests)}
                  attachments={
                    <>
                      <SSChatPaymentRequests
                        actions={paymentActions}
                        requests={paymentRequests}
                      />
                      <SSChatReactions
                        summaries={summarizeChatReactions(
                          messageReactions,
                          DESIGN_NOSTR_ME_HEX
                        )}
                        agentStatus={agentStatus}
                        onRemove={NOOP}
                      />
                    </>
                  }
                />
              )
            })}
          </View>
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatPaymentCards')}>
          <SSVStack gap="md">
            {DESIGN_CHAT_PAYMENT_CARDS.map((card) => (
              <SSVStack key={card.labelKey} gap="xxs">
                <SSText size="xs" color="muted" uppercase>
                  {tn(card.labelKey)}
                </SSText>
                <SSChatPaymentRequestCard
                  request={card.request}
                  displayPreferences={displayPreferences}
                  nowMs={nowMs}
                  expired={isChatPaymentRequestExpired(card.request, nowMs)}
                  canPay={card.canPay}
                  onPay={handlePay}
                  onCopy={NOOP}
                />
              </SSVStack>
            ))}
          </SSVStack>
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatSignCards')}>
          <SSVStack gap="md">
            {DESIGN_CHAT_SIGN_CARDS.map((card) => (
              <SSVStack key={card.labelKey} gap="xxs">
                <SSText size="xs" color="muted" uppercase>
                  {tn(card.labelKey)}
                </SSText>
                <SSChatSignRequestCard
                  view={buildSignBatchView(card.batch, nowSeconds())}
                  signerLabel={DESIGN_NOSTR_SIGNER_LABEL}
                  busy={false}
                  canSign={card.canSign}
                  messageId={card.labelKey}
                  onApprove={NOOP}
                  onReject={NOOP}
                  onResend={NOOP}
                />
              </SSVStack>
            ))}
          </SSVStack>
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatPsbtCards')}>
          <SSVStack gap="md">
            {DESIGN_CHAT_PSBT_CARDS.map((card) => (
              <SSVStack key={card.labelKey} gap="xxs">
                <SSText size="xs" color="muted" uppercase>
                  {tn(card.labelKey)}
                </SSText>
                <SSNostrMessage
                  item={card.message}
                  account={undefined}
                  accounts={NO_ACCOUNTS}
                  keyFingerprintsByAccount={NO_KEY_FINGERPRINTS}
                  formattedNpubs={DESIGN_NOSTR_AUTHORS}
                  visibleComponents={visibleComponents}
                  onToggleVisibility={handleToggleVisibility}
                  onGoToSignFlow={NOOP}
                  ownNpub={DESIGN_NOSTR_ME_NPUB}
                />
              </SSVStack>
            ))}
          </SSVStack>
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatComposer')}>
          <View style={styles.pillArea}>
            <SSNewMessagesPill
              label={t('nostrIdentity.chat.newMessages')}
              onPress={NOOP}
            />
          </View>
          <SSChatComposer
            value={input}
            onChangeText={setInput}
            onSend={NOOP}
            placeholder={t('nostrIdentity.chat.messagePlaceholder')}
            sendLabel={t('nostrIdentity.chat.send')}
            maxLength={NOSTR_GROUP_CHAT_MESSAGE_MAX_LENGTH}
            replyTo={
              replyTo
                ? {
                    authorName: getAuthorLabel(
                      DESIGN_NOSTR_AUTHORS,
                      replyTo.author
                    ),
                    text: replyTo.description
                  }
                : undefined
            }
            onCancelReply={handleCancelReply}
            onAddPress={handleOpenRequestSheet}
          />
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatInbox')}>
          <SSPairedTabs
            activeTab={inboxTab}
            primary={{
              key: 'following',
              label: t('nostrIdentity.chat.filter.following')
            }}
            secondary={{
              key: 'others',
              label: t('nostrIdentity.chat.filter.others', {
                count: DESIGN_NOSTR_OTHER_CONVERSATIONS.length
              })
            }}
            onChange={setInboxTab}
          />
          <SSNostrConversationList
            conversations={
              inboxTab === 'following'
                ? DESIGN_NOSTR_FOLLOWING_CONVERSATIONS
                : DESIGN_NOSTR_OTHER_CONVERSATIONS
            }
            onOpenPeer={NOOP}
            profiles={NO_PEER_PROFILES}
            privacyMode={displayPreferences.privacyMode}
          />
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrChatSessionMenu')}>
          <SSButton
            label={tn('sessionMenuDefault')}
            onPress={handleOpenDefaultSessionMenu}
            variant="outline"
          />
          <SSButton
            label={tn('sessionMenuNamed')}
            onPress={handleOpenNamedSessionMenu}
            variant="outline"
          />
        </SSDesignSection>
      </SSVStack>
      <SSChatSessionMenu
        visible={sessionMenu !== undefined}
        title={
          sessionMenu === 'named' ? DESIGN_NOSTR_SWEEP_SESSION_TITLE : undefined
        }
        isDefault={sessionMenu === 'default'}
        privacyMode={displayPreferences.privacyMode}
        canDeleteEverywhere={sessionMenu === 'default'}
        deleting={false}
        archivedSessions={DESIGN_NOSTR_ARCHIVED_SESSIONS}
        onClose={handleCloseSessionMenu}
        onStartNew={handleCloseSessionMenu}
        onRename={handleCloseSessionMenu}
        onArchive={handleCloseSessionMenu}
        onRestore={handleCloseSessionMenu}
        onDelete={handleCloseSessionMenu}
        onLendSigner={
          sessionMenu === 'default' ? handleCloseSessionMenu : undefined
        }
      />
      <SSMessageActionsModal
        visible={selected !== undefined}
        preview={selected?.description ?? ''}
        canReply
        onReply={handleReply}
        onCopy={handleCloseActions}
        onDetails={handleCloseActions}
        onClose={handleCloseActions}
        onReact={handleCloseActions}
      />
      <SSChatAccountPicker
        ref={accountSheetRef}
        accounts={DESIGN_CHAT_PAY_ACCOUNTS}
        amountSats={payAmountSats}
        privacyMode={displayPreferences.privacyMode}
        onSelect={handleSelectAccount}
      />
      <SSChatRequestSheet
        visible={requestSheetVisible}
        accounts={DESIGN_CHAT_REQUEST_ACCOUNTS}
        peerPubkey={peerHex}
        privacyMode={displayPreferences.privacyMode}
        submitting={false}
        onClose={handleCloseRequestSheet}
        onSubmit={handleCloseRequestSheet}
      />
    </SSScrollView>
  )
}

function NostrMessageDetailPreview({ setIndex }: SetPreviewProps) {
  const sample = DESIGN_NOSTR_MESSAGE_DETAIL_SETS[setIndex].data
  const rows = buildMessageDetailRows({
    authorNpub: DESIGN_NOSTR_ME_NPUB,
    createdAt: nowSeconds(),
    id: sample.message.id,
    kind: nostrKinds.PrivateDirectMessage,
    protocol: 'nip17',
    status: 'sent',
    wrapCount: SAMPLE_REPLY_WRAP_COUNT
  })

  return (
    <SSScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.scrollContent}>
        <SSMessageDetail
          message={sample.message}
          rows={rows}
          tags={sample.tags}
          parent={sample.parent}
          replies={sample.replies}
          canReply={sample.canReply}
          canDeleteForEveryone={sample.canDeleteForEveryone}
          deleting={false}
          onReply={NOOP}
          onCopyText={NOOP}
          onDeleteForMe={NOOP}
          onDeleteForEveryone={NOOP}
          onOpenMessage={NOOP}
        />
      </View>
    </SSScrollView>
  )
}

function NostrReactionsPreview({ setIndex }: SetPreviewProps) {
  const { rows, summary } = DESIGN_NOSTR_REACTION_SETS[setIndex].data

  return (
    <SSScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.scrollContent}>
        <SSNostrNoteReactions
          hasNextPage={rows.length > 0}
          isFetchingNextPage={false}
          isLoading={false}
          onAuthorPress={NOOP}
          onLoadMore={NOOP}
          rows={rows}
          summary={summary}
        />
      </View>
    </SSScrollView>
  )
}

function NostrKeysPreview() {
  const [format, setFormat] = useState<NostrKeyFormat>('bech32')
  const [qrVisible, setQrVisible] = useState(false)
  const publicKey =
    formatNostrKey(DESIGN_NOSTR_ME_NPUB, format) ?? DESIGN_NOSTR_ME_NPUB
  const secretKey =
    formatNostrKey(DESIGN_NOSTR_SAMPLE_NSEC, format) ?? DESIGN_NOSTR_SAMPLE_NSEC

  function handleShowQr() {
    setQrVisible(true)
  }

  function handleCloseQr() {
    setQrVisible(false)
  }

  return (
    <SSScrollView showsVerticalScrollIndicator={false}>
      <SSVStack gap="lg" style={styles.scrollContent}>
        <SSNostrKeyFormatTabs format={format} onChange={setFormat} />
        <SSDesignSection title={tn('nostrPublicKey')}>
          <SSShadedKeyText
            value={publicKey}
            lineBreakEvery={NOSTR_KEY_LINE_BREAK_EVERY}
          />
          <SSButton
            label={t('common.showQR')}
            onPress={handleShowQr}
            variant="outline"
          />
        </SSDesignSection>
        <SSSeparator />
        <SSDesignSection title={tn('nostrSampleSecretKey')}>
          <SSShadedKeyText
            value={secretKey}
            lineBreakEvery={NOSTR_KEY_LINE_BREAK_EVERY}
          />
        </SSDesignSection>
      </SSVStack>
      <SSNostrKeyQRModal
        value={DESIGN_NOSTR_ME_NPUB}
        shareable
        visible={qrVisible}
        onClose={handleCloseQr}
      />
    </SSScrollView>
  )
}

const styles = StyleSheet.create({
  pillArea: {
    height: 64
  },
  scrollContent: {
    paddingBottom: 64
  }
})

export {
  NostrChatPreview,
  NostrKeysPreview,
  NostrMessageDetailPreview,
  NostrReactionsPreview
}
