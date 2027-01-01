import {
  buildNip10ReplyTags,
  getRelayHintForEventId,
  getReplyParentEventIdHex,
  getThreadRootEventIdHex,
  noteLooksLikeReply
} from '@/utils/nostrNoteThread'

const ROOT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const PARENT =
  'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const OTHER = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'

describe('nostrNoteThread', () => {
  describe('getReplyParentEventIdHex', () => {
    it('returns e tag marked reply', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, 'wss://b.example', 'reply']
      ]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(PARENT)
    })

    it('returns last e tag when multiple without markers (legacy)', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', ''],
        ['e', PARENT, '', '']
      ]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(PARENT)
    })

    it('treats single root e tag as reply to that note (client variant)', () => {
      const tags: string[][] = [['e', ROOT, 'wss://a.example', 'root']]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(ROOT)
    })

    it('recognizes reply marker case-insensitively', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, 'wss://b.example', 'Reply']
      ]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(PARENT)
    })

    it('returns single e id when one non-root reply', () => {
      const tags: string[][] = [['e', PARENT, '', '']]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(PARENT)
    })

    it('treats single mention e tag as quote, not reply', () => {
      const tags: string[][] = [['e', PARENT, 'wss://r.example', 'mention']]
      expect(noteLooksLikeReply(tags)).toBe(false)
      expect(getReplyParentEventIdHex(tags)).toBeNull()
    })

    it('treats only-mention multiple e tags as quotes, not reply', () => {
      const tags: string[][] = [
        ['e', ROOT, '', 'mention'],
        ['e', PARENT, '', 'mention']
      ]
      expect(noteLooksLikeReply(tags)).toBe(false)
      expect(getReplyParentEventIdHex(tags)).toBeNull()
    })

    it('treats root plus mention without reply as not a reply', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, 'wss://b.example', 'mention']
      ]
      expect(noteLooksLikeReply(tags)).toBe(false)
      expect(getReplyParentEventIdHex(tags)).toBeNull()
    })

    it('returns parent when root plus unmarked second e (client variant)', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, '', '']
      ]
      expect(noteLooksLikeReply(tags)).toBe(true)
      expect(getReplyParentEventIdHex(tags)).toBe(PARENT)
    })
  })

  describe('getRelayHintForEventId', () => {
    it('returns relay url for matching e tag', () => {
      const tags: string[][] = [
        ['e', OTHER, '', ''],
        ['e', PARENT, 'wss://relay.example/nostr', 'reply']
      ]
      expect(getRelayHintForEventId(tags, PARENT)).toBe(
        'wss://relay.example/nostr'
      )
    })

    it('returns undefined when no ws hint', () => {
      const tags: string[][] = [['e', PARENT, '', 'reply']]
      expect(getRelayHintForEventId(tags, PARENT)).toBeUndefined()
    })
  })

  describe('getThreadRootEventIdHex', () => {
    it('returns explicit root marker when present', () => {
      const tags: string[][] = [
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, 'wss://b.example', 'reply']
      ]
      expect(getThreadRootEventIdHex(tags)).toBe(ROOT)
    })

    it('ignores mention-only e tags', () => {
      const tags: string[][] = [['e', ROOT, '', 'mention']]
      expect(getThreadRootEventIdHex(tags)).toBeNull()
    })
  })

  describe('buildNip10ReplyTags', () => {
    const AUTHOR_A = '1'.repeat(64)
    const AUTHOR_B = '2'.repeat(64)

    it('marks a reply to a root note with a single root e tag and p tag', () => {
      const tags = buildNip10ReplyTags(
        { id: ROOT, pubkey: AUTHOR_A, tags: [] },
        'wss://relay.damus.io'
      )
      expect(tags).toStrictEqual([
        ['e', ROOT, 'wss://relay.damus.io', 'root'],
        ['p', AUTHOR_A]
      ])
    })

    it('preserves root and adds reply marker when replying inside a thread', () => {
      const tags = buildNip10ReplyTags(
        {
          id: PARENT,
          pubkey: AUTHOR_B,
          tags: [
            ['e', ROOT, 'wss://a.example', 'root'],
            ['p', AUTHOR_A],
            ['p', AUTHOR_B]
          ]
        },
        'wss://b.example'
      )
      expect(tags).toStrictEqual([
        ['e', ROOT, 'wss://a.example', 'root'],
        ['e', PARENT, 'wss://b.example', 'reply'],
        ['p', AUTHOR_B],
        ['p', AUTHOR_A]
      ])
    })
  })
})
