import {
  applyFollowUpdate,
  applyOptimisticFollowPubkeys
} from '@/utils/nostrFollows'

const OWN = 'a'.repeat(64)
const ALICE = '1'.repeat(64)
const BOB = '2'.repeat(64)
const CAROL = '3'.repeat(64)

describe('applyFollowUpdate', () => {
  it('adds a p tag to an empty kind 3 list', () => {
    const result = applyFollowUpdate(
      null,
      { pubkey: ALICE, type: 'follow' },
      OWN
    )
    expect(result).toStrictEqual({
      content: '',
      tags: [['p', ALICE]]
    })
  })

  it('preserves existing p tags, relay hints, petnames, non-p tags, and content', () => {
    const existing = {
      content: '{"wss://relay.damus.io":{"read":true,"write":true}}',
      tags: [
        ['t', 'bitcoin'],
        ['p', ALICE, 'wss://relay.damus.io', 'alice']
      ]
    }
    const result = applyFollowUpdate(
      existing,
      {
        petname: 'bob',
        pubkey: BOB,
        relayUrl: 'wss://nos.lol',
        type: 'follow'
      },
      OWN
    )
    expect(result.content).toBe(existing.content)
    expect(result.tags).toStrictEqual([
      ['t', 'bitcoin'],
      ['p', ALICE, 'wss://relay.damus.io', 'alice'],
      ['p', BOB, 'wss://nos.lol', 'bob']
    ])
  })

  it('does not duplicate an already followed pubkey (case-insensitive)', () => {
    const existing = {
      content: '',
      tags: [['p', ALICE]]
    }
    const result = applyFollowUpdate(
      existing,
      { pubkey: ALICE.toUpperCase(), type: 'follow' },
      OWN
    )
    expect(result.tags).toStrictEqual([['p', ALICE]])
  })

  it('ignores self-follow and invalid hex pubkeys', () => {
    const existing = { content: '', tags: [['p', ALICE]] }
    expect(
      applyFollowUpdate(existing, { pubkey: OWN, type: 'follow' }, OWN).tags
    ).toStrictEqual([['p', ALICE]])
    expect(
      applyFollowUpdate(existing, { pubkey: 'not-hex', type: 'follow' }, OWN)
        .tags
    ).toStrictEqual([['p', ALICE]])
  })

  it('removes only the target pubkey on unfollow and keeps other tags intact', () => {
    const existing = {
      content: '{"wss://nos.lol":{"read":true}}',
      tags: [
        ['p', ALICE, 'wss://relay.damus.io'],
        ['p', BOB],
        ['p', CAROL],
        ['client', 'satsigner']
      ]
    }
    const result = applyFollowUpdate(
      existing,
      { pubkey: BOB, type: 'unfollow' },
      OWN
    )
    expect(result).toStrictEqual({
      content: existing.content,
      tags: [
        ['p', ALICE, 'wss://relay.damus.io'],
        ['p', CAROL],
        ['client', 'satsigner']
      ]
    })
  })
})

describe('applyOptimisticFollowPubkeys', () => {
  it('adds and removes pubkeys without mutating input', () => {
    const initial = [ALICE]
    const followed = applyOptimisticFollowPubkeys(
      initial,
      { pubkey: BOB, type: 'follow' },
      OWN
    )
    expect(followed).toStrictEqual([ALICE, BOB])
    expect(initial).toStrictEqual([ALICE])

    const unfollowed = applyOptimisticFollowPubkeys(
      followed,
      { pubkey: ALICE, type: 'unfollow' },
      OWN
    )
    expect(unfollowed).toStrictEqual([BOB])
  })
})
