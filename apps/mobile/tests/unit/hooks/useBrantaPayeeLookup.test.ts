import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { lookupBrantaPayee } from '@/api/branta'
import { useBrantaPayeeLookup } from '@/hooks/useBrantaPayeeLookup'
import { useSettingsStore } from '@/store/settings'
import type { BrantaDestination, BrantaMatch } from '@/types/models/Branta'
import { bitcoinDestination } from '@/utils/brantaBinding'

jest.mock<Partial<typeof import('@/api/branta')>>('@/api/branta', () => ({
  allowBrantaLookup: jest.fn(),
  lookupBrantaPayee: jest.fn()
}))

const LINK = 'bitcoin:?branta_id=abc&branta_secret=def'
const VERIFIED = bitcoinDestination(
  'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
)
const OTHER = bitcoinDestination('bc1qgw3dzmhnyvcswc9r0v0z0ajtp8ulm4nuyeahwr')

const match: BrantaMatch = {
  destinations: [VERIFIED],
  payee: {
    description: '',
    logoUrl: '',
    name: 'Acme',
    verifyUrl: 'https://api.branta.pro/v2/verify/abc'
  }
}

type Lookup = ReturnType<typeof useBrantaPayeeLookup>
type HarnessProps = { paying: BrantaDestination | null }

const mounted: ReactTestRenderer[] = []

function renderLookup(paying: BrantaDestination | null) {
  const hook: { current: Lookup | null } = { current: null }
  function Harness(props: HarnessProps) {
    hook.current = useBrantaPayeeLookup(props.paying)
    return null
  }
  act(() => {
    mounted.push(create(createElement(Harness, { paying })))
  })
  function pay(next: BrantaDestination | null) {
    act(() => {
      mounted.at(-1)?.update(createElement(Harness, { paying: next }))
    })
  }
  return { hook, pay }
}

describe('useBrantaPayeeLookup', () => {
  beforeEach(() => {
    jest.mocked(lookupBrantaPayee).mockResolvedValue({ match, notice: null })
    useSettingsStore.setState({
      brantaLookupMode: 'always',
      brantaLookupWarningDismissed: true
    })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
    useSettingsStore.setState(useSettingsStore.getInitialState(), true)
    jest.clearAllMocks()
  })

  it('shows the payee while its verified destination is being paid', async () => {
    const { hook } = renderLookup(VERIFIED)
    await act(async () => {
      await hook.current?.lookup(LINK)
    })

    expect(hook.current?.payee).toStrictEqual(match.payee)
    expect(hook.current?.notice).toBeNull()
    expect(hook.current?.isMismatch(VERIFIED)).toBe(false)
  })

  it('swaps the payee for a warning when another destination is paid', async () => {
    const { hook, pay } = renderLookup(VERIFIED)
    await act(async () => {
      await hook.current?.lookup(LINK)
    })
    pay(OTHER)

    expect(hook.current?.payee).toBeNull()
    expect(hook.current?.notice).toBe('mismatch')
    expect(hook.current?.isMismatch(OTHER)).toBe(true)
  })

  it('checks the destination given at send time, not the one on screen', async () => {
    const { hook } = renderLookup(VERIFIED)
    await act(async () => {
      await hook.current?.lookup(LINK)
    })

    expect(hook.current?.isMismatch(OTHER)).toBe(true)
    expect(hook.current?.isMismatch(null)).toBe(true)
  })

  it('forgets the match once the text is edited', async () => {
    const { hook, pay } = renderLookup(VERIFIED)
    await act(async () => {
      await hook.current?.lookup(LINK)
    })
    act(() => {
      hook.current?.adopt(null)
    })
    pay(OTHER)

    expect(hook.current?.payee).toBeNull()
    expect(hook.current?.notice).toBeNull()
    expect(hook.current?.isMismatch(OTHER)).toBe(false)
  })

  it('ignores a match that arrives after the text was edited', async () => {
    const { hook } = renderLookup(VERIFIED)
    await act(async () => {
      const looking = hook.current?.lookup(LINK)
      hook.current?.adopt(null)
      await looking
    })

    expect(hook.current?.payee).toBeNull()
    await expect(hook.current?.settled()).resolves.toStrictEqual({
      match: null,
      notice: null
    })
  })
})
