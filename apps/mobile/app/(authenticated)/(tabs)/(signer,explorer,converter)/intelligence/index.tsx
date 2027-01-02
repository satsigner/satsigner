import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import SSChatThread from '@/components/chat/SSChatThread'
import SSLocalChatSessionMenu from '@/components/chat/SSLocalChatSessionMenu'
import { SSIconEllipsis } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSIconButton from '@/components/SSIconButton'
import SSPressable from '@/components/SSPressable'
import SSText from '@/components/SSText'
import { HEADER_CHROME_HIT_BOX } from '@/constants/headerChrome'
import { LOCAL_CHAT_USER_ID } from '@/constants/localLlm'
import { useLocalIntelligenceChat } from '@/hooks/useLocalIntelligenceChat'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

const QUICK_PROMPTS = [
  {
    key: 'privacy',
    labelKey: 'intelligence.chat.quickPrompts.auditPrivacy',
    prompt: 'Audit UTXO privacy for my active account'
  },
  {
    key: 'consolidate',
    labelKey: 'intelligence.chat.quickPrompts.consolidate',
    prompt: 'Consolidate UTXOs at 2 sat/vB'
  }
] as const

export default function LocalIntelligenceChatScreen() {
  const router = useRouter()
  const [sessionMenuVisible, setSessionMenuVisible] = useState(false)

  const {
    accounts,
    activeSession,
    activeSessions,
    applyDraftToBuilder,
    archiveSession,
    archivedSessions,
    clearReplyTo,
    deleteSession,
    formattedAuthors,
    handleReplyById,
    input,
    items,
    latestDraft,
    renameSession,
    replyTo,
    resolvedAccount,
    restoreSession,
    selectAccountForActiveSession,
    selectSession,
    sendMessage,
    sending,
    setInput,
    startNewSession
  } = useLocalIntelligenceChat()

  const headerTitle =
    activeSession?.title || t('intelligence.chat.assistantName')

  function handleSend(text: string) {
    void sendMessage(text)
  }

  function handleReviewLatestDraft() {
    if (!latestDraft) {
      return
    }
    const targetRoute = applyDraftToBuilder(latestDraft)
    router.push(targetRoute)
  }

  function handleOpenSessionMenu() {
    setSessionMenuVisible(true)
  }

  function handleCloseSessionMenu() {
    setSessionMenuVisible(false)
  }

  const replyPreview = replyTo
    ? {
        authorName:
          replyTo.role === 'user'
            ? t('intelligence.chat.you')
            : t('intelligence.chat.assistantName'),
        text: replyTo.text
      }
    : undefined

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <SSIconButton
              accessibilityLabel={t('intelligence.chat.sessions.openMenu')}
              style={HEADER_CHROME_HIT_BOX}
              onPress={handleOpenSessionMenu}
            >
              <SSIconEllipsis width={20} height={20} />
            </SSIconButton>
          ),
          headerTitle: () => (
            <SSVStack gap="none" itemsCenter>
              <SSText uppercase numberOfLines={1}>
                {headerTitle}
              </SSText>
              <SSText size="xxs" color="muted" numberOfLines={1}>
                {resolvedAccount
                  ? t('intelligence.chat.localAccountStatus', {
                      account: resolvedAccount.name
                    })
                  : t('intelligence.chat.localOnlyStatus')}
              </SSText>
            </SSVStack>
          )
        }}
      />
      <SSMainLayout style={styles.layout}>
        {accounts.length > 1 ? (
          <View style={styles.accountBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.accountChips}
            >
              {accounts.map((account) => {
                const selected = account.id === resolvedAccount?.id
                return (
                  <SSPressable
                    key={account.id}
                    onPress={() => selectAccountForActiveSession(account.id)}
                    style={[
                      styles.accountChip,
                      selected && styles.accountChipSelected
                    ]}
                  >
                    <SSText
                      size="xs"
                      color={selected ? 'white' : 'muted'}
                      numberOfLines={1}
                    >
                      {account.name}
                    </SSText>
                  </SSPressable>
                )
              })}
            </ScrollView>
          </View>
        ) : null}

        {items.length === 0 ? (
          <SSHStack gap="sm" style={styles.quickPrompts}>
            {QUICK_PROMPTS.map((chip) => (
              <SSPressable
                key={chip.key}
                onPress={() => handleSend(chip.prompt)}
                style={styles.quickPromptChip}
              >
                <SSText size="xs" color="white">
                  {t(chip.labelKey)}
                </SSText>
              </SSPressable>
            ))}
          </SSHStack>
        ) : null}

        <SSChatThread
          items={items}
          formattedNpubs={formattedAuthors}
          onSend={handleSend}
          sending={sending}
          inputValue={input}
          onInputChange={setInput}
          ownNpub={LOCAL_CHAT_USER_ID}
          emptyText={t('intelligence.chat.empty')}
          onMessageLongPress={handleReplyById}
          replyTo={replyPreview}
          onCancelReply={clearReplyTo}
        />

        {latestDraft ? (
          <View style={styles.draftBanner}>
            <SSVStack gap="xs">
              <SSText size="xs" color="muted" uppercase>
                {t('intelligence.chat.draftReadyTitle')}
              </SSText>
              <SSButton
                label={t('intelligence.chat.reviewDraftButton', {
                  amount: latestDraft.amountSats.toLocaleString()
                })}
                variant="secondary"
                onPress={handleReviewLatestDraft}
              />
            </SSVStack>
          </View>
        ) : null}
      </SSMainLayout>

      <SSLocalChatSessionMenu
        visible={sessionMenuVisible}
        activeSession={activeSession}
        activeSessions={activeSessions}
        archivedSessions={archivedSessions}
        onClose={handleCloseSessionMenu}
        onStartNew={startNewSession}
        onSelectSession={selectSession}
        onRename={renameSession}
        onArchive={archiveSession}
        onRestore={restoreSession}
        onDelete={deleteSession}
      />
    </>
  )
}

const styles = StyleSheet.create({
  accountBar: {
    paddingBottom: 8
  },
  accountChip: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  accountChipSelected: {
    backgroundColor: Colors.gray[800],
    borderColor: Colors.gray[500]
  },
  accountChips: {
    gap: 8
  },
  draftBanner: {
    borderTopColor: Colors.gray[800],
    borderTopWidth: 1,
    paddingBottom: 8,
    paddingTop: 10
  },
  layout: {
    paddingTop: 8
  },
  quickPromptChip: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[700],
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  quickPrompts: {
    flexWrap: 'wrap',
    paddingBottom: 8
  }
})
