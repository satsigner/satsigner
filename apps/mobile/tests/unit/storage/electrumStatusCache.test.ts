import {
  clearAccountStatusHashCache,
  clearAllStatusHashCaches,
  getAccountStatusHashCache,
  mergeAccountStatusHashCache
} from '@/storage/electrumStatusCache'
import { mmkvStorage } from '@/storage/mmkv'

const SERVER_A = 'ssl://a.example.com:50002'
const SERVER_B = 'ssl://b.example.com:50002'

describe('electrumStatusCache', () => {
  beforeEach(() => {
    clearAllStatusHashCaches()
  })

  it('merges new hashes into the cached ones of the account and server', () => {
    mergeAccountStatusHashCache('acc', SERVER_A, { a: 'hash-a', b: null })
    mergeAccountStatusHashCache('acc', SERVER_A, { b: 'hash-b' })

    expect(getAccountStatusHashCache('acc', SERVER_A)).toStrictEqual({
      a: 'hash-a',
      b: 'hash-b'
    })
    expect(getAccountStatusHashCache('acc', SERVER_B)).toStrictEqual({})
  })

  it('treats an entry that is not a hash map as a cache miss', () => {
    mmkvStorage.setItem(`electrum:statusHash:acc:${SERVER_A}`, '["a"]')

    expect(getAccountStatusHashCache('acc', SERVER_A)).toStrictEqual({})
  })

  it('clears one account on every server and keeps the others', () => {
    mergeAccountStatusHashCache('acc', SERVER_A, { a: 'hash-a' })
    mergeAccountStatusHashCache('acc', SERVER_B, { a: 'hash-a' })
    mergeAccountStatusHashCache('other', SERVER_A, { c: 'hash-c' })

    clearAccountStatusHashCache('acc')

    expect(getAccountStatusHashCache('acc', SERVER_A)).toStrictEqual({})
    expect(getAccountStatusHashCache('acc', SERVER_B)).toStrictEqual({})
    expect(getAccountStatusHashCache('other', SERVER_A)).toStrictEqual({
      c: 'hash-c'
    })
  })

  it('clears every account without touching other keys', () => {
    mergeAccountStatusHashCache('acc', SERVER_A, { a: 'hash-a' })
    mergeAccountStatusHashCache('other', SERVER_B, { c: 'hash-c' })
    mmkvStorage.setItem('satsigner-blockchain', '{"selectedNetwork":"signet"}')

    clearAllStatusHashCaches()

    expect(getAccountStatusHashCache('acc', SERVER_A)).toStrictEqual({})
    expect(getAccountStatusHashCache('other', SERVER_B)).toStrictEqual({})
    expect(mmkvStorage.getItem('satsigner-blockchain')).toBe(
      '{"selectedNetwork":"signet"}'
    )
  })
})
