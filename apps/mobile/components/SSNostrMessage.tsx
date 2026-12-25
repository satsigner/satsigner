import { useRecyclingState } from '@shopify/flash-list'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import SSMarkdown from '@/components/SSMarkdown'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSText from '@/components/SSText'
import SSTransactionDetails from '@/components/SSTransactionDetails'
import { useNostrMessage } from '@/hooks/useNostrMessage'
import type { AuthorDisplayInfo } from '@/hooks/useNostrMessage'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { Account } from '@/types/models/Account'
import type { NostrDM } from '@/types/models/Nostr'
import type { KeyFingerprintsByAccount } from '@/utils/psbt'

const RETRY_HIT_SLOP = 8
const AVATAR_SIZE = 24
const AVATAR_GAP = 8
const LONG_PRESS_DELAY_MS = 350

type SSNostrMessageReplyPreview = {
  authorName: string
  parentId: string
  /** Null when the parent message is not loaded. */
  text: string | null
}

type SSNostrMessageProps = {
  item: NostrDM
  account: Account | undefined
  accounts: Account[]
  keyFingerprintsByAccount: KeyFingerprintsByAccount
  formattedNpubs: Map<string, AuthorDisplayInfo>
  visibleComponents: Map<string, { sankey: boolean; status: boolean }>
  onToggleVisibility: (msgId: string, component: 'sankey' | 'status') => void
  onGoToSignFlow: (messageContent: string) => void
  /** npub treated as "you" when there is no bitcoin account (DM chats). */
  ownNpub?: string
  /** Called with the author npub when the author is pressed. */
  onAuthorPress?: (authorNpub: string) => void
  /** Called with the matched account id and a linked transaction id when a chart link is pressed. */
  onOpenLinkedTx?: (accountId: string, txId: string) => void
  /** Marks a failed outgoing message (DM send status). */
  failed?: boolean
  /** Called with the message id to re-send a failed message. */
  onRetry?: (msgId: string) => void
  /** Same author as the message above, within the grouping window: no header. */
  isContinuation?: boolean
  replyPreview?: SSNostrMessageReplyPreview
  onReplyPreviewPress?: (parentId: string) => void
  onLongPress?: (msgId: string) => void
  /** Render the text as markdown (DMs); the devices group chat keeps plain text. */
  renderMarkdown?: boolean
  /** Extra content under the text, e.g. payment cards or images. */
  attachments?: ReactNode
  /** Overrides the displayed message text (e.g. after stripping inline image URLs). */
  displayText?: string
  /**
   * The attachments already show what the text says (a decoded invoice), so
   * the text starts as one line with a "Show more" link.
   */
  collapseText?: boolean
}

type AuthorNameProps = {
  author: AuthorDisplayInfo
  isOwn: boolean
}

function AuthorName({ author, isOwn }: AuthorNameProps) {
  const primary = author.displayName ?? author.alias
  const secondary = author.displayName ? author.alias : undefined
  return (
    <SSVStack gap="none" style={styles.authorBlock}>
      <SSHStack gap="xxs" style={styles.centered}>
        <SSText
          size="sm"
          color={primary ? 'white' : 'muted'}
          numberOfLines={1}
          style={styles.authorName}
        >
          {primary ?? author.npubShort}
        </SSText>
        {secondary ? (
          <SSText size="sm" color="muted" numberOfLines={1}>
            ({secondary})
          </SSText>
        ) : null}
        {isOwn ? (
          <SSText size="sm" color="muted">
            {t('account.nostrSync.devicesGroupChat.youSuffix')}
          </SSText>
        ) : null}
      </SSHStack>
      {primary ? (
        <SSText size="xs" color="muted" numberOfLines={1}>
          {author.npubShort}
        </SSText>
      ) : null}
    </SSVStack>
  )
}

function AuthorAvatar({ author }: { author: AuthorDisplayInfo }) {
  const isNostrAllowed = useServiceAccess('nostr')
  if (isNostrAllowed && author.picture) {
    return (
      <SSRemoteImage
        uri={author.picture}
        style={styles.avatar}
        resizeMode="cover"
      />
    )
  }
  return <View style={[styles.avatar, { backgroundColor: author.color }]} />
}

const SHOW_MORE_HIT_SLOP = 8

function MessageText({
  content,
  markdown
}: {
  content: string
  markdown: boolean
}) {
  if (markdown) {
    return <SSMarkdown content={content} confirmLinks />
  }
  return <SSText size="md">{content}</SSText>
}

function CollapsibleMessageText({
  content,
  markdown,
  messageId
}: {
  content: string
  markdown: boolean
  messageId: string
}) {
  // Resets when FlashList recycles the row for another message.
  const [expanded, setExpanded] = useRecyclingState(false, [messageId])

  function handleToggle() {
    setExpanded((current) => !current)
  }

  return (
    <SSVStack gap="xxs">
      {expanded ? (
        <MessageText content={content} markdown={markdown} />
      ) : (
        <SSText
          size="sm"
          color="muted"
          numberOfLines={1}
          ellipsizeMode="middle"
        >
          {content}
        </SSText>
      )}
      <Pressable
        accessibilityRole="button"
        hitSlop={SHOW_MORE_HIT_SLOP}
        onPress={handleToggle}
        style={({ pressed }) => [styles.showMore, pressed && styles.pressed]}
      >
        <SSText size="xs" style={styles.showMoreText}>
          {expanded ? t('common.showLess') : t('common.showMore')}
        </SSText>
      </Pressable>
    </SSVStack>
  )
}

function SSNostrMessage({
  item: msg,
  account,
  accounts,
  keyFingerprintsByAccount,
  formattedNpubs,
  visibleComponents,
  onToggleVisibility,
  onGoToSignFlow,
  ownNpub,
  onAuthorPress,
  onOpenLinkedTx,
  failed,
  onRetry,
  isContinuation = false,
  replyPreview,
  onReplyPreviewPress,
  onLongPress,
  renderMarkdown = false,
  attachments,
  displayText,
  collapseText = false
}: SSNostrMessageProps) {
  const {
    authorNpub,
    isDeviceMessage,
    authorDisplayName,
    messageContent,
    transactionData,
    hasSignFlow,
    formattedDate,
    error
  } = useNostrMessage({ account, formattedNpubs, msg, ownNpub })

  function handleRetryPress() {
    onRetry?.(msg.id)
  }

  function handleAuthorPress() {
    if (!authorNpub) {
      return
    }
    onAuthorPress?.(authorNpub)
  }

  function handleLongPress() {
    onLongPress?.(msg.id)
  }

  function handleReplyPreviewPress() {
    if (replyPreview) {
      onReplyPreviewPress?.(replyPreview.parentId)
    }
  }

  function handleToggleVisibility(component: 'sankey' | 'status') {
    onToggleVisibility(msg.id, component)
  }

  function handleGoToSignFlow() {
    onGoToSignFlow(messageContent)
  }

  const visibility = visibleComponents.get(msg.id) || {
    sankey: false,
    status: false
  }

  const renderedContent = displayText ?? messageContent

  if (error) {
    return (
      <SSVStack gap="xxs" style={styles.message}>
        <SSText size="sm" color="muted">
          {t('account.nostrSync.devicesGroupChat.displayError')}
        </SSText>
      </SSVStack>
    )
  }

  return (
    <Pressable
      onLongPress={onLongPress ? handleLongPress : undefined}
      delayLongPress={LONG_PRESS_DELAY_MS}
      style={[
        styles.message,
        isContinuation && styles.continuation,
        isDeviceMessage && styles.ownMessage
      ]}
    >
      {isContinuation ? null : (
        <SSHStack gap="xs" style={styles.header}>
          <Pressable
            onPress={handleAuthorPress}
            style={({ pressed }) => [
              styles.authorPressable,
              pressed && styles.pressed
            ]}
          >
            <AuthorAvatar author={authorDisplayName} />
            <AuthorName author={authorDisplayName} isOwn={isDeviceMessage} />
          </Pressable>
          <SSHStack gap="xxs" style={styles.status}>
            <SSText size="xs" color="muted">
              {formattedDate}
            </SSText>
            {msg.pending ? (
              <SSText size="xs" color="muted">
                ({t('account.nostrSync.devicesGroupChat.sending')})
              </SSText>
            ) : null}
            {failed ? (
              <SSText size="xs" style={styles.failedText}>
                ({t('nostrIdentity.chat.status.failed')})
              </SSText>
            ) : null}
            {failed && onRetry ? (
              <Pressable onPress={handleRetryPress} hitSlop={RETRY_HIT_SLOP}>
                <SSText size="xs" style={styles.retryText}>
                  {t('nostrErrors.source.retry')}
                </SSText>
              </Pressable>
            ) : null}
          </SSHStack>
        </SSHStack>
      )}
      <SSVStack gap="xxs" style={styles.body}>
        {replyPreview ? (
          <Pressable
            onPress={handleReplyPreviewPress}
            style={({ pressed }) => [
              styles.replyQuote,
              pressed && styles.pressed
            ]}
          >
            <SSText size="xs" color="muted" numberOfLines={1}>
              {replyPreview.authorName}
            </SSText>
            <SSText size="sm" numberOfLines={2} style={styles.replyText}>
              {replyPreview.text ??
                t('nostrIdentity.chat.reply.originalUnavailable')}
            </SSText>
          </Pressable>
        ) : null}
        {hasSignFlow && transactionData ? (
          <SSTransactionDetails
            transactionData={transactionData}
            account={account}
            accounts={accounts}
            keyFingerprintsByAccount={keyFingerprintsByAccount}
            visibility={visibility}
            onToggleVisibility={handleToggleVisibility}
            onGoToSignFlow={handleGoToSignFlow}
            onOpenLinkedTx={onOpenLinkedTx}
          />
        ) : renderedContent.length === 0 ? null : collapseText ? (
          <CollapsibleMessageText
            content={renderedContent}
            markdown={renderMarkdown}
            messageId={msg.id}
          />
        ) : (
          <MessageText content={renderedContent} markdown={renderMarkdown} />
        )}
        {attachments}
        {isContinuation && (msg.pending || failed) ? (
          <SSHStack gap="xxs">
            {msg.pending ? (
              <SSText size="xs" color="muted">
                {t('account.nostrSync.devicesGroupChat.sending')}
              </SSText>
            ) : null}
            {failed && onRetry ? (
              <Pressable onPress={handleRetryPress} hitSlop={RETRY_HIT_SLOP}>
                <SSText size="xs" style={styles.failedText}>
                  {t('nostrIdentity.chat.status.failed')} ·{' '}
                  {t('nostrErrors.source.retry')}
                </SSText>
              </Pressable>
            ) : null}
            {failed && !onRetry ? (
              <SSText size="xs" style={styles.failedText}>
                {t('nostrIdentity.chat.status.failed')}
              </SSText>
            ) : null}
          </SSHStack>
        ) : null}
      </SSVStack>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  authorBlock: {
    flexShrink: 1
  },
  authorName: {
    flexShrink: 1
  },
  authorPressable: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: AVATAR_GAP
  },
  avatar: {
    borderRadius: AVATAR_SIZE / 2,
    height: AVATAR_SIZE,
    width: AVATAR_SIZE
  },
  body: {
    paddingLeft: AVATAR_SIZE + AVATAR_GAP
  },
  centered: {
    alignItems: 'center'
  },
  continuation: {
    marginTop: 2
  },
  failedText: {
    color: Colors.error
  },
  header: {
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  message: {
    backgroundColor: Colors.gray[900],
    borderRadius: 8,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  ownMessage: {
    backgroundColor: Colors.gray[800]
  },
  pressed: {
    opacity: 0.7
  },
  replyQuote: {
    backgroundColor: Colors.gray[850],
    borderRadius: 4,
    marginBottom: 4,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  replyText: {
    color: Colors.gray[300]
  },
  retryText: {
    color: Colors.white,
    textDecorationLine: 'underline'
  },
  showMore: {
    alignSelf: 'flex-start'
  },
  showMoreText: {
    color: Colors.gray[75],
    textDecorationLine: 'underline'
  },
  status: {
    alignItems: 'center',
    flexShrink: 0
  }
})

export default SSNostrMessage
export type { SSNostrMessageReplyPreview }
