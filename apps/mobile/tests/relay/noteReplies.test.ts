import { finalizeEvent, generateSecretKey } from 'nostr-tools'
import { ShortTextNote } from 'nostr-tools/kinds'

import { clearNdkRegistry } from '@/api/ndkRegistry'
import { NostrAPI } from '@/api/nostr'
import { resetRelayHealth } from '@/api/nostrRelayHealth'
import { NOSTR_NOTE_REPLIES_MAX_SHOWN } from '@/constants/nostr'

import { BASE_CREATED_AT } from './support/fixtures'
import { startTestRelay } from './support/testRelay'
import type { TestRelay } from './support/testRelay'

const NESTED_REPLY_COUNT = 60
const secretKey = generateSecretKey()

function signedNote(tags: string[][], secondsLater: number) {
  return finalizeEvent(
    {
      content: 'gm',
      created_at: BASE_CREATED_AT + secondsLater,
      kind: ShortTextNote,
      tags
    },
    secretKey
  )
}

describe('fetching the replies of a note', () => {
  const relays: TestRelay[] = []

  async function startRelay() {
    const relay = await startTestRelay()
    relays.push(relay)
    return relay
  }

  beforeEach(() => {
    resetRelayHealth()
  })

  afterEach(async () => {
    clearNdkRegistry()
    await Promise.all(relays.splice(0).map((relay) => relay.stop()))
  })

  it('finds a direct reply behind many newer replies to that reply', async () => {
    const relay = await startRelay()
    const note = signedNote([], 0)
    const direct = signedNote([['e', note.id, '', 'root']], 1)
    const nested = Array.from({ length: NESTED_REPLY_COUNT }, (_, index) =>
      signedNote(
        [
          ['e', note.id, '', 'root'],
          ['e', direct.id, '', 'reply']
        ],
        index + 2
      )
    )
    relay.seed([note, direct, ...nested])

    const result = await new NostrAPI([relay.url]).fetchNoteReplies(note.id)

    expect(result.error).toBeUndefined()
    expect(result.data.map(({ id }) => id)).toStrictEqual([direct.id])
  })

  it('keeps the newest direct replies, oldest first', async () => {
    const relay = await startRelay()
    const note = signedNote([], 0)
    const replies = Array.from(
      { length: NOSTR_NOTE_REPLIES_MAX_SHOWN + 1 },
      (_, index) => signedNote([['e', note.id, '', 'root']], index + 1)
    )
    relay.seed([note, ...replies])

    const result = await new NostrAPI([relay.url]).fetchNoteReplies(note.id)

    expect(result.data.map(({ id }) => id)).toStrictEqual(
      replies.slice(1).map(({ id }) => id)
    )
  })
})
