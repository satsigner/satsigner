import { nip19 } from 'nostr-tools'

import {
  buildWotGraph,
  EMPTY_WOT_GRAPH,
  getWotPlacement,
  parseDirectPubkeyQuery,
  rankUserSearchResults
} from '@/utils/nostrWot'

jest.unmock('nostr-tools')

const OWN = '0'.repeat(64)
const ALICE = 'a'.repeat(64)
const BOB = 'b'.repeat(64)
const CAROL = 'c'.repeat(64)
const DAVE = 'd'.repeat(64)
const EVE = 'e'.repeat(64)

describe('parseDirectPubkeyQuery', () => {
  it('parses hex pubkeys, npub, nprofile, and nostr: URIs', () => {
    const npub = nip19.npubEncode(ALICE)
    const nprofile = nip19.nprofileEncode({ pubkey: BOB })

    expect(parseDirectPubkeyQuery(ALICE)).toBe(ALICE)
    expect(parseDirectPubkeyQuery(npub)).toBe(ALICE)
    expect(parseDirectPubkeyQuery(`nostr:${npub}`)).toBe(ALICE)
    expect(parseDirectPubkeyQuery(nprofile)).toBe(BOB)
    expect(parseDirectPubkeyQuery(`nostr:${nprofile}`)).toBe(BOB)
  })

  it('returns null for plain names or invalid input', () => {
    expect(parseDirectPubkeyQuery('')).toBeNull()
    expect(parseDirectPubkeyQuery('alice')).toBeNull()
    expect(parseDirectPubkeyQuery('alice@example.com')).toBeNull()
    expect(parseDirectPubkeyQuery('npub1invalid')).toBeNull()
  })
})

describe('buildWotGraph', () => {
  it('separates 1-hop follows and counts mutual follows for 2-hop pubkeys', () => {
    const secondHop = new Map<string, string[]>([
      [ALICE, [CAROL, DAVE, BOB, OWN, CAROL]],
      [BOB, [CAROL, EVE]],
      [EVE, [DAVE]]
    ])
    const wot = buildWotGraph(OWN, [ALICE, BOB, OWN], secondHop)

    expect(getWotPlacement(ALICE, wot)).toStrictEqual({
      mutualFollowCount: 0,
      wotHop: 1
    })
    expect(getWotPlacement(BOB, wot)).toStrictEqual({
      mutualFollowCount: 0,
      wotHop: 1
    })
    expect(getWotPlacement(CAROL, wot)).toStrictEqual({
      mutualFollowCount: 2,
      wotHop: 2
    })
    expect(getWotPlacement(DAVE, wot)).toStrictEqual({
      mutualFollowCount: 1,
      wotHop: 2
    })
    expect(getWotPlacement(EVE, wot)).toStrictEqual({
      mutualFollowCount: 1,
      wotHop: 2
    })
    expect(getWotPlacement(OWN, wot)).toStrictEqual({
      mutualFollowCount: 0,
      wotHop: null
    })
  })
})

describe('rankUserSearchResults', () => {
  it('ranks 1-hop > 2-hop (by mutual count) > outside WoT, and deduplicates pubkeys', () => {
    const secondHop = new Map<string, string[]>([
      [ALICE, [CAROL, DAVE]],
      [BOB, [CAROL]]
    ])
    const wot = buildWotGraph(OWN, [ALICE, BOB], secondHop)

    const ranked = rankUserSearchResults(
      [
        { profile: { displayName: 'satoshi' }, pubkey: EVE },
        { profile: { displayName: 'satoshi dave' }, pubkey: DAVE },
        { profile: { displayName: 'satoshi carol' }, pubkey: CAROL },
        { profile: { displayName: 'satoshi alice' }, pubkey: ALICE },
        {
          profile: { nip05: 'alice@example.com' },
          pubkey: ALICE
        }
      ],
      'satoshi',
      wot
    )

    expect(ranked.map((r) => r.pubkey)).toStrictEqual([ALICE, CAROL, DAVE, EVE])
    expect(ranked[0].wotHop).toBe(1)
    expect(ranked[0].profile?.nip05).toBe('alice@example.com')
    expect(ranked[1].wotHop).toBe(2)
    expect(ranked[1].mutualFollowCount).toBe(2)
    expect(ranked[2].wotHop).toBe(2)
    expect(ranked[2].mutualFollowCount).toBe(1)
    expect(ranked[3].wotHop).toBeNull()
  })

  it('pins direct npub matches to the top regardless of WoT', () => {
    const eveNpub = nip19.npubEncode(EVE)
    const ranked = rankUserSearchResults(
      [
        { profile: { displayName: 'Alice' }, pubkey: ALICE },
        { profile: null, pubkey: EVE }
      ],
      eveNpub,
      EMPTY_WOT_GRAPH
    )

    expect(ranked[0].pubkey).toBe(EVE)
  })
})
