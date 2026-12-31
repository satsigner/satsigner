import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'
import { toast } from 'sonner-native'

import Developer from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/developer'
import SSButton from '@/components/SSButton'
import SSPinAuth from '@/components/SSPinAuth'
import { useAccountsStore } from '@/store/accounts'
import { useAuthStore } from '@/store/auth'
import { required } from '@/tests/utils/required'
import { resetToFreshInstall } from '@/utils/factoryReset'

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ navigate: jest.fn() })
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
jest.mock<Record<string, unknown>>('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: 'KeyboardAwareScrollView'
}))
jest.mock<Record<string, unknown>>('@/components/SSModalToaster', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSPinAuth', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/utils/factoryReset', () => ({
  resetToFreshInstall: jest.fn(() => Promise.resolve())
}))
jest.mock<Record<string, unknown>>('@/utils/nostrSyncService', () => ({
  resetInstance: jest.fn(() => Promise.resolve())
}))

const CLEAR = 'Clear storage (full reset)'
const CLEAR_CONFIRM = 'Clear all storage'
const DELETE = 'Delete Bitcoin Accounts'
const DELETE_CONFIRM = 'Delete all Bitcoin accounts'

const deleteAccounts = jest.fn(() => Promise.resolve())
const rendered: { tree: ReactTestRenderer | null } = { tree: null }

const getRoot = () => required(rendered.tree).root

function findButtons(label: string) {
  return getRoot().findAll(
    (node) => node.type === SSButton && node.props.label === label
  )
}

function press(label: string) {
  return act(async () => {
    await findButtons(label)[0].props.onPress()
  })
}

function enterCorrectPin() {
  return act(async () => {
    await getRoot().findByType(SSPinAuth).props.onSuccess()
  })
}

describe('developer page', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    useAuthStore.setState({ skipPin: false })
    useAccountsStore.setState({ deleteAccounts })
    await act(() => {
      rendered.tree = create(createElement(Developer))
    })
  })

  afterEach(async () => {
    await act(() => rendered.tree?.unmount())
  })

  it.each([
    [
      'clearing storage',
      CLEAR,
      CLEAR_CONFIRM,
      jest.mocked(resetToFreshInstall)
    ],
    ['deleting accounts', DELETE, DELETE_CONFIRM, deleteAccounts]
  ])('asks for the PIN before %s', async (_name, open, confirm, erase) => {
    await press(open)
    await press(confirm)
    expect(erase).not.toHaveBeenCalled()

    await enterCorrectPin()
    expect(erase).toHaveBeenCalledTimes(1)
    expect(getRoot().findAllByType(SSPinAuth)).toHaveLength(0)
    expect(findButtons(confirm)).toHaveLength(0)
  })

  it('offers no way to cancel once the erasing started', async () => {
    const erasing = { finish: () => {} }
    jest.mocked(resetToFreshInstall).mockReturnValueOnce(
      new Promise((resolve) => {
        erasing.finish = resolve
      })
    )
    await press(CLEAR)
    await press(CLEAR_CONFIRM)
    expect(findButtons('Cancel')).toHaveLength(1)

    const pinPad = getRoot().findByType(SSPinAuth)
    await act(() => {
      void pinPad.props.onSuccess()
    })
    expect(findButtons('Cancel')).toHaveLength(0)

    await act(() => erasing.finish())
    expect(getRoot().findAllByType(SSPinAuth)).toHaveLength(0)
  })

  it('erases nothing once the PIN tries are over', async () => {
    await press(CLEAR)
    await press(CLEAR_CONFIRM)
    await act(() => getRoot().findByType(SSPinAuth).props.onTriesOver())

    expect(resetToFreshInstall).not.toHaveBeenCalled()
    expect(getRoot().findAllByType(SSPinAuth)).toHaveLength(0)
    expect(findButtons(CLEAR_CONFIRM)).toHaveLength(1)
  })

  it.each([
    ['Failed to clear storage', CLEAR, CLEAR_CONFIRM],
    ['Failed to delete accounts', DELETE, DELETE_CONFIRM]
  ])(
    'says "%s" and leaves the PIN pad on an error',
    async (message, open, confirm) => {
      jest
        .mocked(resetToFreshInstall)
        .mockRejectedValueOnce(new Error('keychain busy'))
      deleteAccounts.mockRejectedValueOnce(new Error('keychain busy'))
      await press(open)
      await press(confirm)
      await enterCorrectPin()

      expect(toast.error).toHaveBeenCalledWith(`${message}: keychain busy`)
      expect(getRoot().findAllByType(SSPinAuth)).toHaveLength(0)
      expect(findButtons(confirm)).toHaveLength(1)
      deleteAccounts.mockReset().mockResolvedValue(undefined)
      jest.mocked(resetToFreshInstall).mockReset().mockResolvedValue(undefined)
    }
  )

  it('asks for no PIN again to finish a reset that failed', async () => {
    jest
      .mocked(resetToFreshInstall)
      .mockRejectedValueOnce(new Error('keychain busy'))
    await press(CLEAR)
    await press(CLEAR_CONFIRM)
    await enterCorrectPin()

    await press(CLEAR_CONFIRM)
    expect(resetToFreshInstall).toHaveBeenCalledTimes(2)
    expect(findButtons(CLEAR_CONFIRM)).toHaveLength(0)

    await press(DELETE)
    await press(DELETE_CONFIRM)
    expect(deleteAccounts).not.toHaveBeenCalled()
  })

  it.each([
    ['clearing', CLEAR, CLEAR_CONFIRM, jest.mocked(resetToFreshInstall)],
    ['deleting', DELETE, DELETE_CONFIRM, deleteAccounts]
  ])(
    'offers no way to cancel while %s without a PIN',
    async (_name, open, confirm, erase) => {
      const erasing = { finish: () => {} }
      erase.mockReturnValueOnce(
        new Promise((resolve) => {
          erasing.finish = resolve
        })
      )
      await act(() => {
        useAuthStore.setState({ skipPin: true })
      })
      await press(open)
      expect(findButtons('Cancel')).toHaveLength(1)

      const [confirmButton] = findButtons(confirm)
      await act(() => {
        confirmButton.props.onPress()
      })
      expect(erase).toHaveBeenCalledTimes(1)
      expect(findButtons('Cancel')).toHaveLength(0)

      await act(() => erasing.finish())
      expect(findButtons(confirm)).toHaveLength(0)
    }
  )

  it('needs no PIN in the dev-only skip-PIN mode', async () => {
    await act(() => {
      useAuthStore.setState({ skipPin: true })
    })
    await press(CLEAR)
    await press(CLEAR_CONFIRM)
    expect(resetToFreshInstall).toHaveBeenCalledTimes(1)
  })
})
