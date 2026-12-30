import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools'

import { Nip46BunkerService } from '@/api/nostrNip446'
import { NOSTR_NIP46_DEFAULT_PERMISSIONS } from '@/constants/nostr'
import { startNip46Session } from '@/hooks/useNip46SessionManager'
import { resumeNip46Sessions } from '@/hooks/useNip46SessionResumeRunner'
import {
  getNip46Runtime,
  stopAllNip46Sessions,
  teardownAllNip46Sessions
} from '@/services/nip46Sessions'
import { useAuthStore } from '@/store/auth'
import { useNip46Store } from '@/store/nip46'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import type { Nip46Session, NostrIdentity } from '@/types/models/Nostr'
import { createBunkerOffer } from '@/utils/nip46Bunker'

// The shared manual mock stubs nip19, which the nsec and npub round trip uses.
jest.mock<typeof import('nostr-tools')>('nostr-tools', () =>
  jest.requireActual('nostr-tools')
)

const signerSecretKey = generateSecretKey()
const signerPubkeyHex = getPublicKey(signerSecretKey)
const signerNpub = nip19.npubEncode(signerPubkeyHex)
const nsec = nip19.nsecEncode(signerSecretKey)

function buildSession(
  id: string,
  overrides: Partial<Nip46Session> = {}
): Nip46Session {
  return {
    clientPubkey: getPublicKey(generateSecretKey()),
    createdAt: 0,
    id,
    lastActiveAt: 0,
    permissions: { ...NOSTR_NIP46_DEFAULT_PERMISSIONS },
    relays: ['wss://relay.example'],
    signerNpub,
    ...overrides
  }
}

function storedSession(id: string) {
  return useNip46Store.getState().sessions.find((session) => session.id === id)
}

function lockAndUnlock() {
  stopAllNip46Sessions()
  useNip46Store.getState().markSessionsDisconnected()
}

function setIdentity(identity: Partial<NostrIdentity>) {
  useNostrIdentityStore.setState({
    identities: [
      {
        createdAt: 0,
        isWatchOnly: false,
        npub: signerNpub,
        relayConnected: true,
        ...identity
      }
    ]
  })
}

describe('resumeNip46Sessions', () => {
  function mockService() {
    jest.spyOn(Nip46BunkerService.prototype, 'subscribe').mockReturnValue()
    return {
      connect: jest
        .spyOn(Nip46BunkerService.prototype, 'connect')
        .mockResolvedValue(undefined),
      sendResponse: jest
        .spyOn(Nip46BunkerService.prototype, 'sendResponse')
        .mockResolvedValue(undefined)
    }
  }

  beforeEach(() => {
    jest.restoreAllMocks()
    teardownAllNip46Sessions()
    useAuthStore.setState({
      lockTriggered: false,
      requiresAuth: true,
      skipPin: false
    })
    setIdentity({ nsec })
  })

  afterEach(() => {
    teardownAllNip46Sessions()
  })

  it('starts a paired session again without pairing it twice', async () => {
    const { sendResponse } = mockService()
    const session = useNip46Store.getState().addSession(buildSession('a'))
    await startNip46Session(session, nsec)
    expect(sendResponse).toHaveBeenCalledTimes(1)
    lockAndUnlock()
    expect(getNip46Runtime('a')).toBeNull()

    await expect(resumeNip46Sessions()).resolves.toBe(1)

    expect(getNip46Runtime('a')).not.toBeNull()
    expect(storedSession('a')?.connectionStatus).toBe('connected')
    expect(sendResponse).toHaveBeenCalledTimes(1)
  })

  it('leaves a pairing that never finished to the user', async () => {
    const { connect, sendResponse } = mockService()
    connect.mockRejectedValueOnce(new Error('Failed to connect to any relay'))
    const session = useNip46Store.getState().addSession(buildSession('a'))
    await startNip46Session(session, nsec).catch(() => null)
    expect(storedSession('a')?.connectionStatus).toBe('relays_unreachable')

    await expect(resumeNip46Sessions()).resolves.toBe(0)

    expect(sendResponse).not.toHaveBeenCalled()
    expect(storedSession('a')?.connectionStatus).toBe('relays_unreachable')
  })

  it('tries a paired session again until its relays can be reached', async () => {
    const { connect } = mockService()
    connect.mockRejectedValueOnce(new Error('Failed to connect to any relay'))
    useNip46Store.getState().addSession(buildSession('a', { pairedAt: 1 }))

    await expect(resumeNip46Sessions()).resolves.toBe(0)
    await expect(resumeNip46Sessions()).resolves.toBe(1)

    expect(storedSession('a')?.connectionStatus).toBe('connected')
  })

  it('does not start sessions of an identity the user disconnected', async () => {
    const { connect } = mockService()
    useNip46Store.getState().addSession(buildSession('a', { pairedAt: 1 }))
    setIdentity({ nsec, relayConnected: false })

    await expect(resumeNip46Sessions()).resolves.toBe(0)

    expect(connect).not.toHaveBeenCalled()
  })

  it('leaves running sessions and open offers alone', async () => {
    const { connect } = mockService()
    const session = useNip46Store.getState().addSession(buildSession('a'))
    await startNip46Session(session, nsec)
    const offer = createBunkerOffer({
      nowMs: Date.now(),
      origin: { kind: 'chat', peerPubkey: 'b'.repeat(64), sessionId: '' },
      relays: ['wss://relay.example'],
      signerNpub,
      signerPubkeyHex
    })
    useNip46Store.getState().addSession(offer.session)
    connect.mockClear()

    await expect(resumeNip46Sessions()).resolves.toBe(0)

    expect(connect).not.toHaveBeenCalled()
  })

  it('does not start a session that is already being started', async () => {
    const { connect } = mockService()
    useNip46Store.getState().addSession(buildSession('a', { pairedAt: 1 }))

    await Promise.all([resumeNip46Sessions(), resumeNip46Sessions()])

    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('does not start sessions of an identity without its key', async () => {
    const { connect } = mockService()
    useNip46Store.getState().addSession(buildSession('a', { pairedAt: 1 }))
    setIdentity({ nsec: undefined })
    await resumeNip46Sessions()
    setIdentity({ isWatchOnly: true })
    await resumeNip46Sessions()

    expect(connect).not.toHaveBeenCalled()
  })
})
