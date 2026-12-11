import {
  clearNostrFollowCaches,
  getLastBackgroundTimestamp,
  getNostrFollowCache,
  mmkvStorage,
  probeMmkvRoundtrip,
  setLastBackgroundTimestamp,
  setNostrFollowCache
} from '@/storage/mmkv'

describe('mmkv storage - clearNostrFollowCaches', () => {
  it('removes only nostr follow cache keys and leaves other keys intact', () => {
    setNostrFollowCache('npub1a', ['pubkey1', 'pubkey2'])
    setNostrFollowCache('npub1b', ['pubkey3'])
    mmkvStorage.setItem('satsigner-blockchain', '{"selectedNetwork":"signet"}')

    clearNostrFollowCaches()

    expect(getNostrFollowCache('npub1a')).toBeNull()
    expect(getNostrFollowCache('npub1b')).toBeNull()
    expect(mmkvStorage.getItem('satsigner-blockchain')).toBe(
      '{"selectedNetwork":"signet"}'
    )
  })
})

describe('mmkv storage - getNostrFollowCache', () => {
  it('returns the cached pubkeys', () => {
    setNostrFollowCache('npub1c', ['pubkey4', 'pubkey5'])

    expect(getNostrFollowCache('npub1c')).toStrictEqual(['pubkey4', 'pubkey5'])
  })

  it('treats an entry that is not a list of pubkeys as a cache miss', () => {
    mmkvStorage.setItem('nostr:follows:npub1d', '{"pubkey4":true}')

    expect(getNostrFollowCache('npub1d')).toBeNull()
  })
})

describe('mmkv storage - lastBackgroundTimestamp', () => {
  it('stores and reads finite timestamps', () => {
    setLastBackgroundTimestamp(1_700_000_000_000)

    expect(getLastBackgroundTimestamp()).toBe(1_700_000_000_000)
  })

  it('clears the stored timestamp when given a non-finite number', () => {
    setLastBackgroundTimestamp(1_700_000_000_000)
    setLastBackgroundTimestamp(Number.NaN)
    expect(getLastBackgroundTimestamp()).toBeNull()

    setLastBackgroundTimestamp(1_700_000_000_000)
    setLastBackgroundTimestamp(Number.POSITIVE_INFINITY)
    expect(getLastBackgroundTimestamp()).toBeNull()
  })
})

describe('mmkv storage - probeMmkvRoundtrip', () => {
  it('returns true when write, read, and delete succeed', () => {
    expect(probeMmkvRoundtrip()).toBe(true)
  })
})
