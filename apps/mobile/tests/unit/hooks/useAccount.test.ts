import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import { useAccount } from '@/hooks/useAccount'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'

const makeAccount = (id: string) => ({
  ...useAccountBuilderStore.getState().getAccountData(),
  id
})

function renderAccount(id: string | undefined) {
  const result: { current: ReturnType<typeof useAccount> } = {
    current: undefined
  }
  function Harness() {
    result.current = useAccount(id)
    return null
  }
  act(() => {
    create(createElement(Harness))
  })
  return result
}

describe('useAccount', () => {
  beforeEach(() => {
    useAccountsStore.setState({
      accounts: [makeAccount('first'), makeAccount('second')]
    })
  })

  it('returns the account with the id', () => {
    expect(renderAccount('second').current?.id).toBe('second')
  })

  it.each(['deleted', undefined])('returns nothing for the id %s', (id) => {
    expect(renderAccount(id).current).toBeUndefined()
  })

  it('follows the account when it is deleted', () => {
    const result = renderAccount('first')

    act(() => useAccountsStore.setState({ accounts: [] }))

    expect(result.current).toBeUndefined()
  })
})
