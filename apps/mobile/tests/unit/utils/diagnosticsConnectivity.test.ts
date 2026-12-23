import { fetch as fetchNetInfo } from '@react-native-community/netinfo'

import { APP_CHECKS } from '@/utils/diagnostics/checks/app'

jest.mock<Partial<typeof import('@react-native-community/netinfo')>>(
  '@react-native-community/netinfo',
  () => ({ fetch: jest.fn() })
)

const connectivityCheck = APP_CHECKS.find(({ id }) => id === 'connectivity')

describe('connectivity check', () => {
  it.each([
    [true, 'ok'],
    [false, 'fail'],
    [null, 'warn']
  ])('reports isConnected %s as %s', async (isConnected, status) => {
    jest.mocked(fetchNetInfo).mockResolvedValue({
      isConnected,
      isInternetReachable: false,
      type: 'wifi'
    } as never)

    await expect(connectivityCheck?.run({} as never)).resolves.toMatchObject({
      status
    })
  })
})
