import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  nip19,
  verifyEvent
} from 'nostr-tools'
import * as nostrKinds from 'nostr-tools/kinds'

import { clearNdkRegistry } from '@/api/ndkRegistry'
import { NostrAPI } from '@/api/nostr'
import { resetRelayHealth } from '@/api/nostrRelayHealth'
import { NostrRelayTimeoutError } from '@/utils/errors'

import { BASE_CREATED_AT, fixturePubkey } from './support/fixtures'
import { startTestRelay } from './support/testRelay'
import type { TestRelay } from './support/testRelay'

const COLLECT_TIMEOUT_MS = 500
const NEWER_BY_SEC = 10
const LEGACY_RELAYS_CONTENT = '{"wss://relay.example":{"read":true}}'
const FRIEND = fixturePubkey(11)
const NEWER_FRIEND = fixturePubkey(12)
const TARGET = fixturePubkey(13)
const FRIEND_TAG = ['p', FRIEND, 'wss://hint.example', 'friend']

jest.mock<typeof import('@/constants/nostr')>('@/constants/nostr', () => ({
  ...jest.requireActual('@/constants/nostr'),
  NOSTR_COLLECT_TIMEOUT_MS: 500
}))

function signedFollows(
  secretKey: Uint8Array,
  tags: string[][],
  createdAt = BASE_CREATED_AT
) {
  return finalizeEvent(
    {
      content: LEGACY_RELAYS_CONTENT,
      created_at: createdAt,
      kind: nostrKinds.Contacts,
      tags
    },
    secretKey
  )
}

function followLists(relay: TestRelay) {
  return relay.events().filter((event) => event.kind === nostrKinds.Contacts)
}

describe('publishing a follow update', () => {
  const relays: TestRelay[] = []

  async function startRelays(count: number) {
    const started = await Promise.all(
      Array.from({ length: count }, () => startTestRelay())
    )
    relays.push(...started)
    return started
  }

  function follow(secretKey: Uint8Array, through: TestRelay[]) {
    return new NostrAPI(through.map(({ url }) => url)).publishFollowUpdate(
      nip19.npubEncode(getPublicKey(secretKey)),
      nip19.nsecEncode(secretKey),
      { pubkey: TARGET, type: 'follow' }
    )
  }

  beforeEach(() => {
    resetRelayHealth()
  })

  afterEach(async () => {
    clearNdkRegistry()
    jest.restoreAllMocks()
    await Promise.all(relays.splice(0).map((relay) => relay.stop()))
  })

  it('adds to the newest list across relays and keeps its other data', async () => {
    const secretKey = generateSecretKey()
    const [older, newer] = await startRelays(2)
    older.seed([signedFollows(secretKey, [FRIEND_TAG])])
    newer.seed([
      signedFollows(
        secretKey,
        [FRIEND_TAG, ['p', NEWER_FRIEND]],
        BASE_CREATED_AT + NEWER_BY_SEC
      )
    ])

    const followed = await follow(secretKey, [older, newer])

    expect(followed).toStrictEqual([FRIEND, NEWER_FRIEND, TARGET])
    const [published] = followLists(newer)
    expect(verifyEvent(published)).toBe(true)
    expect(published).toMatchObject({
      content: LEGACY_RELAYS_CONTENT,
      tags: [FRIEND_TAG, ['p', NEWER_FRIEND], ['p', TARGET]]
    })
  })

  it('publishes nothing while a relay that may hold the list is silent', async () => {
    const secretKey = generateSecretKey()
    const [empty, silent] = await startRelays(2)
    silent.setFault({ ms: COLLECT_TIMEOUT_MS * 10, type: 'delayEose' })

    await expect(follow(secretKey, [empty, silent])).rejects.toThrow(
      NostrRelayTimeoutError
    )

    expect(followLists(empty)).toStrictEqual([])
    expect(followLists(silent)).toStrictEqual([])
  })

  it('starts a first list even when an indexing relay stays silent', async () => {
    const secretKey = generateSecretKey()
    const [own, indexer, silentIndexer] = await startRelays(3)
    silentIndexer.setFault({ type: 'neverEose' })
    jest.replaceProperty(NostrAPI, 'INDEXING_RELAYS', [
      indexer.url,
      silentIndexer.url
    ])

    await expect(follow(secretKey, [own])).resolves.toStrictEqual([TARGET])

    expect(followLists(own)).toHaveLength(1)
  })
})
