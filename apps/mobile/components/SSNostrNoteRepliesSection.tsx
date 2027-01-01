import { nip19 } from 'nostr-tools'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import {
  SSNostrFeedAuthorRow,
  SSNostrFeedNoteRow
} from '@/components/SSNostrFeedNoteRow'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { NOSTR_NIP01_MAX_NOTE_LENGTH } from '@/constants/nostr'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { NostrFeedNoteLike, NostrKind0Profile } from '@/types/models/Nostr'

type SSNostrNoteRepliesSectionProps = {
  canReply: boolean
  error?: string
  isLoading: boolean
  isPublishing: boolean
  onAuthorPress?: (authorNpub: string) => void
  onNotePress?: (payload: { id: string; kind: number; pubkey: string }) => void
  onPublishReply: (text: string) => Promise<void>
  onRetry?: () => void
  privacyMode: boolean
  profiles: Record<string, NostrKind0Profile | null>
  replies: NostrFeedNoteLike[]
}

function SSNostrNoteRepliesSection({
  canReply,
  error,
  isLoading,
  isPublishing,
  onAuthorPress,
  onNotePress,
  onPublishReply,
  onRetry,
  privacyMode,
  profiles,
  replies
}: SSNostrNoteRepliesSectionProps) {
  const [replyText, setReplyText] = useState('')
  const trimmed = replyText.trim()
  const canSubmit =
    canReply &&
    trimmed.length > 0 &&
    replyText.length <= NOSTR_NIP01_MAX_NOTE_LENGTH &&
    !isPublishing

  async function handleSubmit() {
    if (!canSubmit) {
      return
    }
    try {
      await onPublishReply(trimmed)
      setReplyText('')
    } catch {
      // Error toast is already surfaced by the mutation hook.
    }
  }

  return (
    <SSVStack gap="md" style={styles.section}>
      <SSHStack style={styles.headerRow}>
        <SSText size="xs" color="muted" uppercase>
          {t('nostrIdentity.note.repliesTitle', { count: replies.length })}
        </SSText>
      </SSHStack>

      {canReply ? (
        <SSVStack gap="sm" style={styles.composerCard}>
          <SSTextInput
            align="left"
            editable={!isPublishing}
            maxLength={NOSTR_NIP01_MAX_NOTE_LENGTH}
            multiline
            onChangeText={setReplyText}
            placeholder={t('nostrIdentity.note.replyPlaceholder')}
            style={styles.input}
            value={replyText}
          />
          <SSHStack gap="sm" style={styles.composerFooter}>
            <SSText size="xxs" color="muted">
              {replyText.length > 0
                ? `${replyText.length} / ${NOSTR_NIP01_MAX_NOTE_LENGTH}`
                : ''}
            </SSText>
            <SSButton
              disabled={!canSubmit}
              label={t('nostrIdentity.note.replySend')}
              loading={isPublishing}
              onPress={handleSubmit}
              style={styles.sendButton}
              variant="secondary"
            />
          </SSHStack>
        </SSVStack>
      ) : null}

      {isLoading ? (
        <SSHStack gap="sm" style={styles.loadingRow}>
          <ActivityIndicator color={Colors.white} size="small" />
          <SSText size="xs" color="muted">
            {t('nostrIdentity.note.repliesLoading')}
          </SSText>
        </SSHStack>
      ) : error && replies.length === 0 ? (
        <SSHStack gap="sm" style={styles.errorRow}>
          <SSText size="xs" color="muted" style={styles.errorText}>
            {t('nostrIdentity.note.repliesFailed')}
          </SSText>
          {onRetry ? (
            <SSButton
              label={t('common.retry')}
              onPress={onRetry}
              style={styles.retryButton}
              variant="subtle"
            />
          ) : null}
        </SSHStack>
      ) : replies.length === 0 ? (
        <SSText size="xs" color="muted">
          {t('nostrIdentity.note.noReplies')}
        </SSText>
      ) : (
        <SSVStack gap="sm">
          {error ? (
            <SSHStack gap="sm" style={styles.errorRow}>
              <SSText size="xs" color="muted" style={styles.errorText}>
                {t('nostrIdentity.note.repliesFailed')}
              </SSText>
              {onRetry ? (
                <SSButton
                  label={t('common.retry')}
                  onPress={onRetry}
                  style={styles.retryButton}
                  variant="subtle"
                />
              ) : null}
            </SSHStack>
          ) : null}
          {replies.map((reply) => {
            const authorNpub = nip19.npubEncode(reply.pubkey)
            const pk = reply.pubkey.toLowerCase()
            const profile = profiles[pk]
            const loading = !(pk in profiles)
            return (
              <View key={reply.id} style={styles.replyItem}>
                <SSNostrFeedNoteRow
                  authorPreview={
                    <SSNostrFeedAuthorRow
                      displayName={(profile?.displayName ?? '').trim()}
                      loading={loading}
                      nip05={(profile?.nip05 ?? '').trim()}
                      npubBech={authorNpub}
                      onPress={
                        onAuthorPress
                          ? () => onAuthorPress(authorNpub)
                          : undefined
                      }
                      pictureUri={(profile?.picture ?? '').trim() || undefined}
                    />
                  }
                  expandContent
                  mentionProfiles={profiles}
                  note={reply}
                  onPress={
                    onNotePress
                      ? () =>
                          onNotePress({
                            id: reply.id,
                            kind: reply.kind,
                            pubkey: reply.pubkey
                          })
                      : undefined
                  }
                  privacyMode={privacyMode}
                  showAuthor
                />
              </View>
            )
          })}
        </SSVStack>
      )}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  composerCard: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 3,
    borderWidth: 1,
    padding: 10
  },
  composerFooter: {
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  errorRow: {
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  errorText: {
    flex: 1
  },
  headerRow: {
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  input: {
    backgroundColor: Colors.transparent,
    color: Colors.white,
    fontFamily: Typography.geistRegular,
    fontSize: 14,
    height: 'auto',
    minHeight: 56,
    paddingHorizontal: 0,
    paddingVertical: 0,
    textAlignVertical: 'top'
  },
  loadingRow: {
    alignItems: 'center',
    paddingVertical: 8
  },
  replyItem: {
    borderColor: Colors.gray[800],
    borderLeftWidth: 2,
    paddingLeft: 10
  },
  retryButton: {
    height: 32,
    minWidth: 72,
    paddingHorizontal: 12
  },
  section: {
    borderColor: Colors.gray[800],
    borderTopWidth: 1,
    marginTop: 8,
    paddingTop: 16
  },
  sendButton: {
    height: 36,
    minWidth: 96,
    paddingHorizontal: 14
  }
})

export default SSNostrNoteRepliesSection
