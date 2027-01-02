import { useState } from 'react'
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native'

import SSButton from '@/components/SSButton'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { LOCAL_CHAT_SESSION_TITLE_MAX } from '@/constants/localLlm'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { LocalChatSession } from '@/store/localChat'

const SHEET_MAX_HEIGHT_RATIO = 0.5

type MenuStep = 'actions' | 'archived' | 'delete' | 'new' | 'rename' | 'switch'

type SSLocalChatSessionMenuProps = {
  visible: boolean
  activeSession: LocalChatSession | undefined
  activeSessions: LocalChatSession[]
  archivedSessions: LocalChatSession[]
  onClose: () => void
  onStartNew: (title?: string) => void
  onSelectSession: (sessionId: string) => void
  onRename: (sessionId: string, title: string) => void
  onArchive: (sessionId: string) => void
  onRestore: (sessionId: string) => void
  onDelete: (sessionId: string) => void
}

function getSessionLabel(session: LocalChatSession): string {
  return session.title || t('intelligence.chat.sessions.untitled')
}

export default function SSLocalChatSessionMenu({
  visible,
  activeSession,
  activeSessions,
  archivedSessions,
  onClose,
  onStartNew,
  onSelectSession,
  onRename,
  onArchive,
  onRestore,
  onDelete
}: SSLocalChatSessionMenuProps) {
  const [step, setStep] = useState<MenuStep>('actions')
  const [draft, setDraft] = useState('')
  const [wasVisible, setWasVisible] = useState(visible)
  const { height } = useWindowDimensions()

  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (!visible) {
      setStep('actions')
      setDraft('')
    }
  }

  function close() {
    setStep('actions')
    setDraft('')
    onClose()
  }

  function handleConfirmNew() {
    const named = draft.trim()
    close()
    onStartNew(named.length > 0 ? named : undefined)
  }

  function handleConfirmRename() {
    if (!activeSession) {
      close()
      return
    }
    const nextTitle = draft.trim()
    close()
    onRename(activeSession.id, nextTitle)
  }

  function handleConfirmArchive() {
    if (!activeSession) {
      close()
      return
    }
    close()
    onArchive(activeSession.id)
  }

  function handleConfirmDelete() {
    if (!activeSession) {
      close()
      return
    }
    close()
    onDelete(activeSession.id)
  }

  function handlePickSession(sessionId: string) {
    close()
    onSelectSession(sessionId)
  }

  function handleRestore(sessionId: string) {
    close()
    onRestore(sessionId)
  }

  const modalTitle =
    step === 'new'
      ? t('intelligence.chat.sessions.newTitle')
      : step === 'rename'
        ? t('intelligence.chat.sessions.renameTitle')
        : step === 'switch'
          ? t('intelligence.chat.sessions.switchTitle')
          : step === 'archived'
            ? t('intelligence.chat.sessions.archivedTitle')
            : step === 'delete'
              ? t('intelligence.chat.sessions.deleteTitle')
              : activeSession
                ? getSessionLabel(activeSession)
                : t('intelligence.chat.sessions.title')

  return (
    <SSModal
      visible={visible}
      title={modalTitle}
      label={t('common.close')}
      onClose={close}
    >
      {step === 'actions' ? (
        <SSVStack gap="sm" widthFull>
          <SSButton
            label={t('intelligence.chat.sessions.new')}
            variant="secondary"
            onPress={() => {
              setDraft('')
              setStep('new')
            }}
          />
          {activeSessions.length > 1 ? (
            <SSButton
              label={t('intelligence.chat.sessions.switch', {
                count: activeSessions.length
              })}
              variant="outline"
              onPress={() => setStep('switch')}
            />
          ) : null}
          {activeSession ? (
            <>
              <SSButton
                label={t('intelligence.chat.sessions.rename')}
                variant="outline"
                onPress={() => {
                  setDraft(activeSession.title)
                  setStep('rename')
                }}
              />
              <SSButton
                label={t('intelligence.chat.sessions.archive')}
                variant="outline"
                onPress={handleConfirmArchive}
              />
              <SSButton
                label={t('intelligence.chat.sessions.delete')}
                variant="danger"
                onPress={() => setStep('delete')}
              />
            </>
          ) : null}
          {archivedSessions.length > 0 ? (
            <SSButton
              label={t('intelligence.chat.sessions.archived', {
                count: archivedSessions.length
              })}
              variant="ghost"
              onPress={() => setStep('archived')}
            />
          ) : null}
        </SSVStack>
      ) : null}

      {step === 'new' ? (
        <SSVStack gap="md" widthFull>
          <SSTextInput
            align="left"
            placeholder={t('intelligence.chat.sessions.titlePlaceholder')}
            maxLength={LOCAL_CHAT_SESSION_TITLE_MAX}
            value={draft}
            onChangeText={setDraft}
          />
          <SSButton
            label={t('intelligence.chat.sessions.create')}
            variant="secondary"
            onPress={handleConfirmNew}
          />
        </SSVStack>
      ) : null}

      {step === 'rename' ? (
        <SSVStack gap="md" widthFull>
          <SSTextInput
            align="left"
            placeholder={t('intelligence.chat.sessions.titlePlaceholder')}
            maxLength={LOCAL_CHAT_SESSION_TITLE_MAX}
            value={draft}
            onChangeText={setDraft}
          />
          <SSButton
            label={t('common.save')}
            variant="secondary"
            onPress={handleConfirmRename}
          />
        </SSVStack>
      ) : null}

      {step === 'switch' ? (
        <ScrollView
          style={[styles.list, { maxHeight: height * SHEET_MAX_HEIGHT_RATIO }]}
        >
          <SSVStack gap="sm" widthFull>
            {activeSessions.map((session) => (
              <SSButton
                key={session.id}
                label={getSessionLabel(session)}
                variant={
                  session.id === activeSession?.id ? 'secondary' : 'outline'
                }
                onPress={() => handlePickSession(session.id)}
              />
            ))}
          </SSVStack>
        </ScrollView>
      ) : null}

      {step === 'archived' ? (
        <ScrollView
          style={[styles.list, { maxHeight: height * SHEET_MAX_HEIGHT_RATIO }]}
        >
          <SSVStack gap="sm" widthFull>
            {archivedSessions.map((session) => (
              <SSButton
                key={session.id}
                label={t('intelligence.chat.sessions.restoreNamed', {
                  title: getSessionLabel(session)
                })}
                variant="outline"
                onPress={() => handleRestore(session.id)}
              />
            ))}
          </SSVStack>
        </ScrollView>
      ) : null}

      {step === 'delete' ? (
        <SSVStack gap="md" widthFull>
          <SSText color="muted" center>
            {t('intelligence.chat.sessions.deleteConfirm')}
          </SSText>
          <SSButton
            label={t('intelligence.chat.sessions.delete')}
            variant="danger"
            onPress={handleConfirmDelete}
          />
        </SSVStack>
      ) : null}
    </SSModal>
  )
}

const styles = StyleSheet.create({
  list: {
    alignSelf: 'stretch'
  }
})
