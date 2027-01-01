import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import SSButton from '@/components/SSButton'
import SSNostrNoteRepliesSection from '@/components/SSNostrNoteRepliesSection'
import { t } from '@/locales'

jest.mock<Record<string, unknown>>('expo-router', () => ({}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component
}))
jest.mock<Record<string, unknown>>('@/components/SSNostrFeedNoteRow', () => ({
  SSNostrFeedAuthorRow: 'SSNostrFeedAuthorRow',
  SSNostrFeedNoteRow: 'SSNostrFeedNoteRow'
}))

const REPLY = {
  content: 'hello',
  created_at: 1,
  id: 'reply',
  kind: 1,
  pubkey: 'aa'.repeat(32),
  tags: []
}

function renderFailedSection(
  isRetrying: boolean,
  replies: (typeof REPLY)[] = []
) {
  const mounted: ReactTestRenderer[] = []
  act(() => {
    mounted.push(
      create(
        createElement(SSNostrNoteRepliesSection, {
          canReply: false,
          error: 'timeout',
          isLoading: false,
          isPublishing: false,
          isRetrying,
          onPublishReply: jest.fn(),
          onRetry: jest.fn(),
          privacyMode: false,
          profiles: {},
          replies
        })
      )
    )
  })
  const [{ root }] = mounted
  return root.findAllByType(SSButton)
}

describe('replies that failed to load', () => {
  it.each([
    ['without replies', []],
    ['with replies', [REPLY]]
  ])('offers one retry %s', (_case, replies) => {
    const [retry, ...others] = renderFailedSection(false, replies)

    expect(others).toHaveLength(0)
    expect(retry.props).toMatchObject({
      disabled: false,
      label: t('common.retry')
    })
  })

  it('blocks another retry while one runs', () => {
    const [retry] = renderFailedSection(true)

    expect(retry.props).toMatchObject({ disabled: true, loading: true })
  })
})
