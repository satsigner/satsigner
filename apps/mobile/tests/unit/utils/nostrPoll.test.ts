import {
  extractPollInfo,
  extractResponseOptionIds,
  getUserPollVoteOptionIds,
  isPollExpired,
  resolvePollVoteOptionIds,
  tallyPollVotes
} from '@/utils/nostrPoll'
import type { NostrPollResponse } from '@/utils/nostrPoll'

describe('extractPollInfo', () => {
  it('parses poll options and metadata from tags', () => {
    const info = extractPollInfo([
      ['option', 'abc123', 'Yes'],
      ['option', 'def456', 'No'],
      ['relay', 'wss://relay.example.com'],
      ['polltype', 'multiplechoice'],
      ['endsAt', '1719888496']
    ])

    expect(info).toStrictEqual({
      endsAt: 1_719_888_496,
      options: [
        { id: 'abc123', label: 'Yes' },
        { id: 'def456', label: 'No' }
      ],
      pollType: 'multiplechoice',
      relays: ['wss://relay.example.com']
    })
  })

  it('defaults to single choice when polltype is missing', () => {
    const info = extractPollInfo([['option', 'abc123', 'Yes']])

    expect(info?.pollType).toBe('singlechoice')
  })

  it('drops non-wss relay tags', () => {
    const jsUrl = ['javascript', 'alert(1)'].join(':')
    const info = extractPollInfo([
      ['option', 'abc123', 'Yes'],
      ['relay', 'wss://relay.example.com'],
      ['relay', 'ws://insecure.example.com'],
      ['relay', jsUrl]
    ])

    expect(info?.relays).toStrictEqual(['wss://relay.example.com'])
  })
})

describe('poll vote helpers', () => {
  const responses: NostrPollResponse[] = [
    {
      created_at: 10,
      id: 'a',
      optionIds: ['yes', 'no'],
      pubkey: 'pk1'
    },
    {
      created_at: 20,
      id: 'b',
      optionIds: ['no'],
      pubkey: 'pk1'
    },
    {
      created_at: 15,
      id: 'c',
      optionIds: ['yes'],
      pubkey: 'pk2'
    }
  ]

  it('resolves single-choice votes to the first response tag', () => {
    expect(
      resolvePollVoteOptionIds(['no', 'yes'], 'singlechoice')
    ).toStrictEqual(['no'])
  })

  it('deduplicates multiple-choice votes', () => {
    expect(
      resolvePollVoteOptionIds(['yes', 'yes', 'no'], 'multiplechoice')
    ).toStrictEqual(['yes', 'no'])
  })

  it('uses the latest response per pubkey when tallying votes', () => {
    expect(tallyPollVotes(responses, 'singlechoice')).toStrictEqual(
      new Map([
        ['no', 1],
        ['yes', 1]
      ])
    )
  })

  it('discards votes created after endsAt when tallying', () => {
    expect(tallyPollVotes(responses, 'singlechoice', 15)).toStrictEqual(
      new Map([['yes', 2]])
    )
  })

  it('returns the latest vote for the current user', () => {
    expect(
      getUserPollVoteOptionIds(responses, 'pk1', 'singlechoice')
    ).toStrictEqual(['no'])
  })

  it('ignores the user vote when it was created after endsAt', () => {
    expect(
      getUserPollVoteOptionIds(responses, 'pk1', 'singlechoice', 15)
    ).toStrictEqual(['yes'])
  })

  it('detects expired polls', () => {
    expect(isPollExpired(100, 100)).toBe(true)
    expect(isPollExpired(101, 100)).toBe(false)
    expect(isPollExpired(undefined, 100)).toBe(false)
  })

  it('extracts response option ids from tags', () => {
    expect(
      extractResponseOptionIds([
        ['e', 'poll-id'],
        ['response', 'yes'],
        ['response', 'no']
      ])
    ).toStrictEqual(['yes', 'no'])
  })
})
