import { configure } from '@react-native-community/netinfo'

import { disableReachabilityRequests } from '@/utils/connectivity'

jest.mock<Partial<typeof import('@react-native-community/netinfo')>>(
  '@react-native-community/netinfo',
  () => ({ configure: jest.fn() })
)

describe('disableReachabilityRequests', () => {
  it('stops the requests that check whether the internet is reachable', () => {
    disableReachabilityRequests()

    const [[configuration]] = jest.mocked(configure).mock.calls
    expect(configuration.reachabilityShouldRun?.()).toBe(false)
  })
})
