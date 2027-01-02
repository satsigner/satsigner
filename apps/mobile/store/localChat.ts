/**
 * Persistent on-device chat sessions store for Satsigner Intelligence.
 *
 * Stored 100% locally in MMKV — never synced to Nostr relays or any server.
 * Supports multiple independent sessions: create, switch, rename, archive,
 * restore, delete, and append messages (with optional unsigned draft proposals).
 */

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { LOCAL_CHAT_SESSION_TITLE_MAX } from '@/constants/localLlm'
import { mmkvStorage } from '@/storage/mmkv'
import { randomUuid } from '@/utils/crypto'
import type { AgentDraftProposal } from '@/utils/localBitcoinAgent'
import { isRecord } from '@/utils/object'

export type LocalChatRole = 'user' | 'assistant'

export type LocalChatMessage = {
  id: string
  role: LocalChatRole
  text: string
  createdAt: number
  failed?: boolean
  replyToId?: string
  draft?: AgentDraftProposal
  tokensPerSec?: number | null
  modelId?: string | null
}

export type LocalChatSession = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  archived: boolean
  accountId: string | null
  messages: LocalChatMessage[]
}

type LocalChatState = {
  sessions: LocalChatSession[]
  activeSessionId: string | null
}

type LocalChatActions = {
  ensureActiveSession: (accountId?: string | null) => string
  createSession: (options?: {
    title?: string
    accountId?: string | null
  }) => string
  selectSession: (sessionId: string) => void
  renameSession: (sessionId: string, title: string) => void
  archiveSession: (sessionId: string) => void
  restoreSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void
  setSessionAccount: (sessionId: string, accountId: string | null) => void
  appendMessage: (
    sessionId: string,
    message: Omit<LocalChatMessage, 'id' | 'createdAt'> & {
      id?: string
      createdAt?: number
    }
  ) => LocalChatMessage
  clearAllSessions: () => void
}

function sanitizeTitle(title: string | undefined): string {
  const trimmed = (title ?? '').trim()
  return trimmed.slice(0, LOCAL_CHAT_SESSION_TITLE_MAX)
}

function makeSession(options?: {
  title?: string
  accountId?: string | null
}): LocalChatSession {
  const now = Math.floor(Date.now() / 1000)
  return {
    accountId: options?.accountId ?? null,
    archived: false,
    createdAt: now,
    id: randomUuid(),
    messages: [],
    title: sanitizeTitle(options?.title),
    updatedAt: now
  }
}

export const useLocalChatStore = create<LocalChatState & LocalChatActions>()(
  persist(
    (set, get) => ({
      activeSessionId: null,
      appendMessage: (sessionId, message) => {
        const now = message.createdAt ?? Math.floor(Date.now() / 1000)
        const entry: LocalChatMessage = {
          ...message,
          createdAt: now,
          id: message.id ?? randomUuid()
        }
        set((state) => ({
          sessions: state.sessions.map((session) => {
            if (session.id !== sessionId) {
              return session
            }
            const autoTitle =
              !session.title && message.role === 'user'
                ? sanitizeTitle(message.text)
                : session.title
            return {
              ...session,
              messages: [...session.messages, entry],
              title: autoTitle,
              updatedAt: now
            }
          })
        }))
        return entry
      },
      archiveSession: (sessionId) => {
        set((state) => {
          const updated = state.sessions.map((session) =>
            session.id === sessionId ? { ...session, archived: true } : session
          )
          const nextActive =
            state.activeSessionId === sessionId
              ? (updated.find((s) => !s.archived)?.id ?? null)
              : state.activeSessionId
          return {
            activeSessionId: nextActive,
            sessions: updated
          }
        })
      },
      clearAllSessions: () => {
        set({ activeSessionId: null, sessions: [] })
      },
      createSession: (options) => {
        const session = makeSession(options)
        set((state) => ({
          activeSessionId: session.id,
          sessions: [session, ...state.sessions]
        }))
        return session.id
      },
      deleteSession: (sessionId) => {
        set((state) => {
          const remaining = state.sessions.filter((s) => s.id !== sessionId)
          const nextActive =
            state.activeSessionId === sessionId
              ? (remaining.find((s) => !s.archived)?.id ?? null)
              : state.activeSessionId
          return {
            activeSessionId: nextActive,
            sessions: remaining
          }
        })
      },
      ensureActiveSession: (accountId = null) => {
        const { activeSessionId, sessions, createSession } = get()
        const existing = sessions.find(
          (s) => s.id === activeSessionId && !s.archived
        )
        if (existing) {
          return existing.id
        }
        const firstActive = sessions.find((s) => !s.archived)
        if (firstActive) {
          set({ activeSessionId: firstActive.id })
          return firstActive.id
        }
        return createSession({ accountId })
      },
      renameSession: (sessionId, title) => {
        const cleaned = sanitizeTitle(title)
        set((state) => ({
          sessions: state.sessions.map((session) =>
            session.id === sessionId ? { ...session, title: cleaned } : session
          )
        }))
      },
      restoreSession: (sessionId) => {
        set((state) => ({
          activeSessionId: sessionId,
          sessions: state.sessions.map((session) =>
            session.id === sessionId ? { ...session, archived: false } : session
          )
        }))
      },
      selectSession: (sessionId) => {
        const exists = get().sessions.some((s) => s.id === sessionId)
        if (exists) {
          set({ activeSessionId: sessionId })
        }
      },
      sessions: [],
      setSessionAccount: (sessionId, accountId) => {
        set((state) => ({
          sessions: state.sessions.map((session) =>
            session.id === sessionId ? { ...session, accountId } : session
          )
        }))
      }
    }),
    {
      merge: (persistedState, currentState) => {
        const persisted = isRecord(persistedState) ? persistedState : undefined
        if (!persisted) {
          return currentState
        }
        const sessions = Array.isArray(persisted.sessions)
          ? (persisted.sessions as LocalChatSession[])
          : []
        const activeSessionId =
          typeof persisted.activeSessionId === 'string'
            ? persisted.activeSessionId
            : null
        return {
          ...currentState,
          activeSessionId,
          sessions
        }
      },
      name: 'satsigner-local-intelligence-chat',
      storage: createJSONStorage(() => mmkvStorage),
      version: 0
    }
  )
)
