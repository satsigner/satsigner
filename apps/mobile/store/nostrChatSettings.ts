import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import {
  NOSTR_CHAT_POW_DEFAULT_MIN_INBOUND,
  NOSTR_POW_DEFAULT_DIFFICULTY
} from '@/constants/nostr'
import { mmkvStorage } from '@/storage/mmkv'
import { omitKey } from '@/utils/object'

type NostrChatFilter = 'following' | 'others'

type NostrChatSenderTrust = 'trusted' | 'untrusted'

type NostrChatSettingsState = {
  /** Last inbox tab per identity npub. */
  chatFilterByNpub: Record<string, NostrChatFilter>
  /** NIP-13 bits required from senders you don't follow; 0 turns it off. */
  minInboundPowBits: number
  /** Manual local trust overrides per identity npub, keyed by peer hex pubkey. */
  senderTrustByNpub: Record<string, Record<string, NostrChatSenderTrust>>
  /** NIP-13 bits mined into every outgoing NIP-17 gift wrap and NIP-04 DM. */
  sendPowBits: number
}

type NostrChatSettingsAction = {
  clearAll: () => void
  clearSenderTrust: (npub: string, peerPubkey: string) => void
  removeChatFilter: (npub: string) => void
  setChatFilter: (npub: string, filter: NostrChatFilter) => void
  setMinInboundPowBits: (bits: number) => void
  setSenderTrust: (
    npub: string,
    peerPubkey: string,
    trust: NostrChatSenderTrust
  ) => void
  setSendPowBits: (bits: number) => void
}

const INITIAL_STATE: NostrChatSettingsState = {
  chatFilterByNpub: {},
  minInboundPowBits: NOSTR_CHAT_POW_DEFAULT_MIN_INBOUND,
  sendPowBits: NOSTR_POW_DEFAULT_DIFFICULTY,
  senderTrustByNpub: {}
}

const useNostrChatSettingsStore = create<
  NostrChatSettingsState & NostrChatSettingsAction
>()(
  persist(
    (set) => ({
      ...INITIAL_STATE,
      clearAll: () => {
        set(INITIAL_STATE)
      },
      clearSenderTrust: (npub, peerPubkey) => {
        set((state) => {
          const current = state.senderTrustByNpub[npub]
          if (!current || !(peerPubkey in current)) {
            return state
          }
          const nextForNpub = omitKey(current, peerPubkey)
          const nextByNpub =
            Object.keys(nextForNpub).length === 0
              ? omitKey(state.senderTrustByNpub, npub)
              : { ...state.senderTrustByNpub, [npub]: nextForNpub }
          return { senderTrustByNpub: nextByNpub }
        })
      },
      removeChatFilter: (npub) => {
        set((state) => ({
          chatFilterByNpub: omitKey(state.chatFilterByNpub, npub),
          senderTrustByNpub: omitKey(state.senderTrustByNpub, npub)
        }))
      },
      setChatFilter: (npub, filter) => {
        set((state) => ({
          chatFilterByNpub: { ...state.chatFilterByNpub, [npub]: filter }
        }))
      },
      setMinInboundPowBits: (minInboundPowBits) => {
        set({ minInboundPowBits })
      },
      setSendPowBits: (sendPowBits) => {
        set({ sendPowBits })
      },
      setSenderTrust: (npub, peerPubkey, trust) => {
        set((state) => ({
          senderTrustByNpub: {
            ...state.senderTrustByNpub,
            [npub]: {
              ...state.senderTrustByNpub[npub],
              [peerPubkey]: trust
            }
          }
        }))
      }
    }),
    {
      name: 'satsigner-nostr-chat-settings',
      storage: createJSONStorage(() => mmkvStorage)
    }
  )
)

export { useNostrChatSettingsStore }
export type { NostrChatFilter, NostrChatSenderTrust }
