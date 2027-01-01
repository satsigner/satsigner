import { createElement } from 'react'
import { Text } from 'react-native'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import Settings from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/index'
import SSDeveloperRoute from '@/components/SSDeveloperRoute'
import SSDevOnlyRoute from '@/components/SSDevOnlyRoute'
import SSSettingsCards from '@/components/SSSettingsCard'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { required } from '@/tests/utils/required'
import * as devConsole from '@/utils/devConsole'

const mockRedirect = jest.fn(() => null)

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Redirect: (props: Record<string, unknown>) => mockRedirect(props),
  Stack: { Screen: () => null },
  useRouter: () => ({ navigate: jest.fn() })
}))
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>('@/components/icons', () => ({
  SSIconAbout: () => null,
  SSIconChevronRight: () => null,
  SSIconDev: () => null,
  SSIconFeature: () => null,
  SSIconFiat: () => null,
  SSIconLock: () => null,
  SSIconNetwork: () => null,
  SSIconTriangle: () => null
}))
jest.mock<Record<string, unknown>>('@/hooks/useFiatData', () => ({
  useFiatData: () => ({ showCurrentFiat: false })
}))

const rendered: { tree: ReactTestRenderer | null } = { tree: null }

function render(element: ReturnType<typeof createElement>) {
  return act(() => {
    rendered.tree = create(element)
  })
}

function findDeveloperCard() {
  return required(rendered.tree)
    .root.findAllByType(SSSettingsCards)
    .find((card) => card.props.title === t('settings.developer.title'))
}

describe('developer settings gating', () => {
  beforeEach(() => {
    mockRedirect.mockClear()
    useSettingsStore.setState({ developerModeEnabled: false })
  })

  afterEach(async () => {
    await act(() => rendered.tree?.unmount())
    rendered.tree = null
    jest.restoreAllMocks()
  })

  it('hides Settings → Developer in production when not opted in', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)

    await render(createElement(Settings))

    expect(findDeveloperCard()).toBeUndefined()
  })

  it('shows Settings → Developer in production once opted in', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)
    useSettingsStore.setState({ developerModeEnabled: true })

    await render(createElement(Settings))

    expect(findDeveloperCard()).toBeDefined()
  })

  it('shows Settings → Developer on dev builds without opt-in', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(true)

    await render(createElement(Settings))

    expect(findDeveloperCard()).toBeDefined()
  })

  it('redirects SSDeveloperRoute to /settings in production when not opted in', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)

    await render(
      createElement(
        SSDeveloperRoute,
        null,
        createElement(Text, null, 'developer-content')
      )
    )

    expect(mockRedirect).toHaveBeenCalledWith({ href: '/settings' })
    expect(required(rendered.tree).root.findAllByType(Text)).toHaveLength(0)
  })

  it('renders SSDeveloperRoute children in production when opted in', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)
    useSettingsStore.setState({ developerModeEnabled: true })

    await render(
      createElement(
        SSDeveloperRoute,
        null,
        createElement(Text, null, 'developer-content')
      )
    )

    expect(mockRedirect).not.toHaveBeenCalled()
    expect(required(rendered.tree).root.findAllByType(Text)).toHaveLength(1)
  })

  it('redirects SSDevOnlyRoute to /settings in production even when developer mode is on', async () => {
    jest.spyOn(devConsole, 'isDevConsoleAvailable').mockReturnValue(false)
    useSettingsStore.setState({ developerModeEnabled: true })

    await render(
      createElement(
        SSDevOnlyRoute,
        null,
        createElement(Text, null, 'design-content')
      )
    )

    expect(mockRedirect).toHaveBeenCalledWith({ href: '/settings' })
    expect(required(rendered.tree).root.findAllByType(Text)).toHaveLength(0)
  })
})
