import { useNostrChatSettingsStore } from '@/store/nostrChatSettings'

describe('useNostrChatSettingsStore sender trust', () => {
  beforeEach(() => {
    useNostrChatSettingsStore.getState().clearAll()
  })

  it('stores trusted and untrusted decisions per identity and peer', () => {
    const store = useNostrChatSettingsStore.getState()
    store.setSenderTrust('npub1a', 'peer1', 'trusted')
    store.setSenderTrust('npub1a', 'peer2', 'untrusted')
    store.setSenderTrust('npub1b', 'peer1', 'untrusted')

    expect(
      useNostrChatSettingsStore.getState().senderTrustByNpub
    ).toStrictEqual({
      npub1a: { peer1: 'trusted', peer2: 'untrusted' },
      npub1b: { peer1: 'untrusted' }
    })
  })

  it('clears a single peer trust override and drops empty identity maps', () => {
    const store = useNostrChatSettingsStore.getState()
    store.setSenderTrust('npub1a', 'peer1', 'trusted')
    store.setSenderTrust('npub1a', 'peer2', 'untrusted')

    store.clearSenderTrust('npub1a', 'peer1')
    expect(
      useNostrChatSettingsStore.getState().senderTrustByNpub
    ).toStrictEqual({
      npub1a: { peer2: 'untrusted' }
    })

    store.clearSenderTrust('npub1a', 'peer2')
    expect(
      useNostrChatSettingsStore.getState().senderTrustByNpub
    ).toStrictEqual({})
  })

  it('removes sender trust decisions when an identity chat filter is removed', () => {
    const store = useNostrChatSettingsStore.getState()
    store.setChatFilter('npub1a', 'others')
    store.setSenderTrust('npub1a', 'peer1', 'trusted')
    store.setSenderTrust('npub1b', 'peer2', 'untrusted')

    store.removeChatFilter('npub1a')

    expect(useNostrChatSettingsStore.getState().chatFilterByNpub).toStrictEqual(
      {}
    )
    expect(
      useNostrChatSettingsStore.getState().senderTrustByNpub
    ).toStrictEqual({
      npub1b: { peer2: 'untrusted' }
    })
  })
})
