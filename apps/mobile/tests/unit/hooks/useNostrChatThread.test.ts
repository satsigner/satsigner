import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useNostrChatThread } from '@/hooks/useNostrChat'
import type { NostrChatThreadItem } from '@/types/models/Nostr'

const FAILED_ID = 'f'.repeat(64)
const FAILED_TEXT = 'did not arrive'
const IDENTITY = { npub: 'npub1me', nsec: 'nsec1me', relays: [] }

const mockResend = jest.fn()
const mockAnnounce = jest.fn()
const mockItems: NostrChatThreadItem[] = [
  {
    canResend: true,
    dm: {
      author: IDENTITY.npub,
      content: { created_at: 1, description: FAILED_TEXT },
      created_at: 1,
      description: FAILED_TEXT,
      event: '',
      id: FAILED_ID,
      label: 0
    },
    failed: true,
    reactions: []
  }
]

jest.mock<Partial<typeof import('expo-router')>>('expo-router', () => ({
  useFocusEffect: jest.fn()
}))
jest.mock<Partial<typeof import('expo-router/react-navigation')>>(
  'expo-router/react-navigation',
  () => ({ useIsFocused: () => true })
)
jest.mock<Partial<typeof import('@/utils/chatPowToast')>>(
  '@/utils/chatPowToast',
  () => ({
    announceSentWithoutPow: (...args: unknown[]) => mockAnnounce(...args)
  })
)
jest.mock<Partial<typeof import('@/utils/nostrChat')>>(
  '@/utils/nostrChat',
  () => ({
    getChatPipelineApi: () => ({}) as never,
    loadChatThreadItems: () => mockItems,
    nostrChatQueryKeys: {
      message: () => ['message'],
      thread: () => ['thread']
    } as never,
    resendChatMessage: (...args: unknown[]) => mockResend(...args)
  })
)

type Thread = ReturnType<typeof useNostrChatThread>

const mounted: ReactTestRenderer[] = []

async function renderThread() {
  const result: { current: Thread | null } = { current: null }
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } }
  })
  function Harness() {
    result.current = useNostrChatThread(
      IDENTITY,
      'nip17',
      'npub1peer',
      'a'.repeat(64)
    )
    return null
  }
  await act(async () => {
    mounted.push(
      create(
        createElement(QueryClientProvider, { client }, createElement(Harness))
      )
    )
  })
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10)
    })
  })
  function thread() {
    if (!result.current) {
      throw new Error('hook not rendered')
    }
    return result.current
  }
  return thread
}

describe('useNostrChatThread resend', () => {
  beforeEach(() => {
    mockResend.mockReset().mockResolvedValue({ hasPow: false })
    mockAnnounce.mockReset()
  })

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) {
        tree.unmount()
      }
    })
  })

  it('takes back the draft the failed send left in the composer', async () => {
    const thread = await renderThread()
    act(() => {
      thread().setInput(FAILED_TEXT)
      thread().setReplyTo('parent')
    })

    await act(() => thread().resend(FAILED_ID))

    expect(mockResend).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ npub: IDENTITY.npub }),
      FAILED_ID
    )
    expect(thread().input).toBe('')
    expect(mockAnnounce).toHaveBeenCalledWith({ hasPow: false })
  })

  it('keeps a draft the user wrote meanwhile', async () => {
    const thread = await renderThread()
    act(() => {
      thread().setInput('something else')
    })

    await act(() => thread().resend(FAILED_ID))

    expect(thread().input).toBe('something else')
  })
})
