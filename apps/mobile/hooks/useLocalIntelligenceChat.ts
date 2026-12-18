import { useState } from 'react'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { t } from '@/locales'
import { runLocalIntelligenceTurn } from '@/services/localIntelligence'
import { useAccountsStore } from '@/store/accounts'
import { useLocalChatStore } from '@/store/localChat'
import type { LocalChatMessage, LocalChatSession } from '@/store/localChat'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import type { Account } from '@/types/models/Account'
import type { AgentDraftProposal } from '@/utils/localBitcoinAgent'
import {
  buildLocalChatAuthors,
  localMessagesToThreadItems
} from '@/utils/localChatAdapter'

export function useLocalIntelligenceChat() {
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [replyTo, setReplyTo] = useState<LocalChatMessage | null>(null)

  const [
    sessions,
    activeSessionId,
    ensureActiveSession,
    createSession,
    selectSession,
    renameSession,
    archiveSession,
    restoreSession,
    deleteSession,
    setSessionAccount,
    appendMessage
  ] = useLocalChatStore(
    useShallow((state) => [
      state.sessions,
      state.activeSessionId,
      state.ensureActiveSession,
      state.createSession,
      state.selectSession,
      state.renameSession,
      state.archiveSession,
      state.restoreSession,
      state.deleteSession,
      state.setSessionAccount,
      state.appendMessage
    ])
  )

  const accounts = useAccountsStore((state) => state.accounts)
  const replaceDraft = useTransactionBuilderStore((state) => state.replaceDraft)

  const activeSessions = sessions.filter((s) => !s.archived)
  const archivedSessions = sessions.filter((s) => s.archived)

  const activeSession: LocalChatSession | undefined =
    sessions.find((s) => s.id === activeSessionId && !s.archived) ??
    activeSessions[0]

  const resolvedAccount: Account | undefined =
    (activeSession?.accountId
      ? accounts.find((a) => a.id === activeSession.accountId)
      : undefined) ?? accounts[0]

  const messages = activeSession?.messages ?? []
  const items = localMessagesToThreadItems(messages)
  const formattedAuthors = buildLocalChatAuthors(
    t('intelligence.chat.you'),
    t('intelligence.chat.assistantName')
  )

  const latestDraft: AgentDraftProposal | undefined = [...messages]
    .toReversed()
    .find((m) => m.draft !== undefined)?.draft

  async function sendMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) {
      return
    }
    const sessionId =
      activeSession?.id ?? ensureActiveSession(resolvedAccount?.id ?? null)
    const historySnapshot = activeSession?.messages ?? []

    setInput('')
    const replyParentId = replyTo?.id
    setReplyTo(null)
    appendMessage(sessionId, {
      replyToId: replyParentId,
      role: 'user',
      text: trimmed
    })

    setSending(true)
    try {
      const reply = await runLocalIntelligenceTurn({
        account: resolvedAccount,
        history: historySnapshot,
        userText: trimmed
      })
      appendMessage(sessionId, {
        draft: reply.draft,
        modelId: reply.modelId,
        role: 'assistant',
        text: reply.text,
        tokensPerSec: reply.tokensPerSec
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      appendMessage(sessionId, {
        failed: true,
        role: 'assistant',
        text: t('intelligence.chat.errorReply', { reason })
      })
      toast.error(t('intelligence.chat.errorTitle'), { description: reason })
    } finally {
      setSending(false)
    }
  }

  function applyDraftToBuilder(draft: AgentDraftProposal): string {
    replaceDraft(draft.accountId, {
      fee: draft.estimatedFeeSats,
      feeRate: draft.feeRateSatVb,
      inputs: draft.selectedUtxos,
      outputs: [
        {
          amount: draft.amountSats,
          label: draft.label,
          to: draft.recipient
        }
      ]
    })
    return `/signer/bitcoin/account/${draft.accountId}/signAndSend/ioPreview`
  }

  function startNewSession(title?: string) {
    createSession({
      accountId: resolvedAccount?.id ?? null,
      title
    })
    setReplyTo(null)
  }

  function selectAccountForActiveSession(accountId: string) {
    const sessionId = activeSession?.id ?? ensureActiveSession(accountId)
    setSessionAccount(sessionId, accountId)
  }

  function handleReplyById(messageId: string) {
    const found = messages.find((m) => m.id === messageId)
    if (found) {
      setReplyTo(found)
    }
  }

  return {
    accounts,
    activeSession,
    activeSessions,
    applyDraftToBuilder,
    archiveSession,
    archivedSessions,
    clearReplyTo: () => setReplyTo(null),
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
  }
}
