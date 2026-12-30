import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useAccountKeyFingerprints } from '@/hooks/useAccountKeyFingerprints'
import type { Key } from '@/types/models/Account'
import { getKeyFingerprint } from '@/utils/account'
import type { KeyFingerprintsByAccount } from '@/utils/psbt'

jest.mock<Partial<typeof import('@/utils/account')>>('@/utils/account', () => ({
  __esModule: true,
  getKeyFingerprint: jest.fn()
}))

const ACCOUNT_ID = 'account-1'
const FINGERPRINT = 'a1b2c3d4'
const KEY: Key = {
  creationType: 'importMnemonic',
  index: 0,
  iv: 'iv-1',
  secret: 'encrypted'
}
const ACCOUNTS = [{ id: ACCOUNT_ID, keys: [KEY] }]

type FingerprintsResult = { current: KeyFingerprintsByAccount | undefined }

const mounted: ReactTestRenderer[] = []

function flushQueries() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  })
}

function Harness({
  enabled,
  result
}: {
  enabled: boolean
  result: FingerprintsResult
}) {
  result.current = useAccountKeyFingerprints(ACCOUNTS, { enabled }).data
  return null
}

function harnessElement(
  queryClient: QueryClient,
  enabled: boolean,
  result: FingerprintsResult
) {
  return createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(Harness, { enabled, result })
  )
}

describe('useAccountKeyFingerprints', () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } }
  })

  beforeEach(() => {
    jest.mocked(getKeyFingerprint).mockResolvedValue(FINGERPRINT)
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    queryClient.clear()
    jest.resetAllMocks()
  })

  it('leaves key secrets untouched while disabled', async () => {
    const result: FingerprintsResult = { current: undefined }
    await act(async () => {
      mounted.push(create(harnessElement(queryClient, false, result)))
    })
    await flushQueries()

    expect(getKeyFingerprint).not.toHaveBeenCalled()
    expect(result.current).toBeUndefined()
  })

  it('resolves fingerprints once enabled', async () => {
    const result: FingerprintsResult = { current: undefined }
    await act(async () => {
      mounted.push(create(harnessElement(queryClient, false, result)))
    })
    await act(async () => {
      mounted[0]?.update(harnessElement(queryClient, true, result))
    })
    await flushQueries()

    expect(getKeyFingerprint).toHaveBeenCalledWith(KEY)
    expect(result.current).toStrictEqual({ [ACCOUNT_ID]: [FINGERPRINT] })
  })
})
