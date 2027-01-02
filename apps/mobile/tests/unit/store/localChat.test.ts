import { useLocalChatStore } from '@/store/localChat'
import {
  buildLocalChatAuthors,
  localMessagesToThreadItems
} from '@/utils/localChatAdapter'

describe('useLocalChatStore — local multi-session persistence', () => {
  beforeEach(() => {
    useLocalChatStore.getState().clearAllSessions()
  })

  it('creates, switches, renames, archives, restores, and deletes sessions locally', () => {
    const store = useLocalChatStore.getState()
    const firstId = store.createSession({ accountId: 'acc-1', title: 'Audit' })
    const secondId = store.createSession({
      accountId: 'acc-2',
      title: 'Drafting'
    })

    expect(useLocalChatStore.getState().activeSessionId).toBe(secondId)
    expect(useLocalChatStore.getState().sessions).toHaveLength(2)

    useLocalChatStore.getState().selectSession(firstId)
    expect(useLocalChatStore.getState().activeSessionId).toBe(firstId)

    useLocalChatStore.getState().renameSession(firstId, 'UTXO Privacy Audit')
    expect(
      useLocalChatStore.getState().sessions.find((s) => s.id === firstId)?.title
    ).toBe('UTXO Privacy Audit')

    useLocalChatStore.getState().archiveSession(firstId)
    expect(useLocalChatStore.getState().activeSessionId).toBe(secondId)
    expect(
      useLocalChatStore.getState().sessions.find((s) => s.id === firstId)
        ?.archived
    ).toBe(true)

    useLocalChatStore.getState().restoreSession(firstId)
    expect(useLocalChatStore.getState().activeSessionId).toBe(firstId)

    useLocalChatStore.getState().deleteSession(firstId)
    expect(useLocalChatStore.getState().sessions).toHaveLength(1)
    expect(useLocalChatStore.getState().activeSessionId).toBe(secondId)
  })

  it('auto-titles an untitled session from the first user message and adapts to SSChatThread items', () => {
    const id = useLocalChatStore.getState().ensureActiveSession('acc-1')
    useLocalChatStore.getState().appendMessage(id, {
      role: 'user',
      text: 'Audit my UTXO privacy'
    })
    useLocalChatStore.getState().appendMessage(id, {
      role: 'assistant',
      text: 'No privacy issues found.'
    })

    const session = useLocalChatStore
      .getState()
      .sessions.find((s) => s.id === id)
    expect(session?.title).toBe('Audit my UTXO privacy')
    expect(session?.messages).toHaveLength(2)

    const items = localMessagesToThreadItems(session?.messages ?? [])
    expect(items).toHaveLength(2)
    expect(items[0].dm.description).toBe('Audit my UTXO privacy')
    expect(items[1].dm.description).toBe('No privacy issues found.')

    const authors = buildLocalChatAuthors('You', 'Intelligence')
    expect(authors.get(items[0].dm.author)?.displayName).toBe('You')
    expect(authors.get(items[1].dm.author)?.displayName).toBe('Intelligence')
  })
})
