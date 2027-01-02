import {
  LOCAL_CHAT_ASSISTANT_ID,
  LOCAL_CHAT_USER_ID
} from '@/constants/localLlm'
import type { AuthorDisplayInfo } from '@/hooks/useNostrMessage'
import type { LocalChatMessage } from '@/store/localChat'
import { Colors } from '@/styles'
import type { NostrChatThreadItem } from '@/types/models/Nostr'

export function localMessagesToThreadItems(
  messages: LocalChatMessage[]
): NostrChatThreadItem[] {
  return messages.map((msg) => {
    const author =
      msg.role === 'user' ? LOCAL_CHAT_USER_ID : LOCAL_CHAT_ASSISTANT_ID
    return {
      dm: {
        author,
        content: {
          created_at: msg.createdAt,
          description: msg.text
        },
        created_at: msg.createdAt,
        description: msg.text,
        event: '',
        id: msg.id,
        label: 0,
        read: true,
        replyToId: msg.replyToId
      },
      failed: Boolean(msg.failed),
      reactions: []
    }
  })
}

export function buildLocalChatAuthors(
  userLabel: string,
  assistantLabel: string
): Map<string, AuthorDisplayInfo> {
  return new Map<string, AuthorDisplayInfo>([
    [
      LOCAL_CHAT_USER_ID,
      {
        alias: userLabel,
        color: Colors.white,
        displayName: userLabel,
        npubShort: userLabel
      }
    ],
    [
      LOCAL_CHAT_ASSISTANT_ID,
      {
        alias: assistantLabel,
        color: Colors.gray[300],
        displayName: assistantLabel,
        npubShort: assistantLabel
      }
    ]
  ])
}
