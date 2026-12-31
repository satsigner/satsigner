import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import NodeSettingsPage from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/lightning/node/settings'
import SSButton from '@/components/SSButton'
import { required } from '@/tests/utils/required'

const mockGetInfo = jest.fn()

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ alias: 'node' }),
  useRouter: () => ({ back: jest.fn(), navigate: jest.fn(), push: jest.fn() })
}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component,
  useAnimatedProps: () => ({}),
  useSharedValue: (value: unknown) => ({ value }),
  withDelay: (_delay: number, value: unknown) => value,
  withTiming: (value: unknown) => value
}))
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>('@/components/SSModalToaster', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/hooks/useLND', () => ({
  useLND: () => ({
    getInfo: mockGetInfo,
    getPeers: () => Promise.resolve({ peers: [] }),
    getPendingChannels: () => Promise.resolve({}),
    isConnected: true,
    isConnecting: false,
    nodeInfo: null
  })
}))

const rendered: { tree: ReactTestRenderer | null } = { tree: null }

const getRoot = () => required(rendered.tree).root

function isDisconnectLoading() {
  return getRoot().find(
    (node) => node.type === SSButton && node.props.label === 'Disconnect Node'
  ).props.loading
}

function refresh() {
  const [screen] = getRoot().findAll((node) => node.props.options?.headerRight)
  return act(async () => {
    await screen.props.options.headerRight().props.onPress()
  })
}

describe('lightning node settings page', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: 0, retry: false } }
    })
    await act(async () => {
      rendered.tree = create(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(NodeSettingsPage)
        )
      )
      await Promise.resolve()
    })
  })

  afterEach(async () => {
    await act(() => rendered.tree?.unmount())
  })

  it('stops loading and shows the reason when a refresh fails', async () => {
    mockGetInfo.mockRejectedValueOnce(new Error('node unreachable'))
    await refresh()
    expect(isDisconnectLoading()).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('Could not load: node unreachable')
  })

  it('stops loading after a refresh that works', async () => {
    mockGetInfo.mockResolvedValueOnce({})
    await refresh()
    expect(isDisconnectLoading()).toBe(false)
    expect(toast.error).not.toHaveBeenCalled()
  })
})
