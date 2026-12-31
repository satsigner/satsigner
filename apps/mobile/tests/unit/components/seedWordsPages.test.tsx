import { createElement } from 'react'
import type { ComponentType } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import AccountSeedWordsPage from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/[id]/settings/export/seedWords'
import BuilderSeedWordsPage from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/add/multiSig/export/seedWords'
import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSMnemonicGrid from '@/components/SSMnemonicGrid'
import SSPinAuth from '@/components/SSPinAuth'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'
import { required } from '@/tests/utils/required'
import type { Key } from '@/types/models/Account'
import { decryptAccountKeySecret, decryptKeySecret } from '@/utils/decryption'

const mockParams: { current: Record<string, string> } = { current: {} }

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Redirect: 'Redirect',
  Stack: { Screen: () => null },
  router: {},
  useLocalSearchParams: () => mockParams.current,
  useRouter: () => ({ back: jest.fn() })
}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component
}))
jest.mock<Record<string, unknown>>('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 })
}))
jest.mock<Record<string, unknown>>(
  '@/components/SSAccountPasswordPrompt',
  () => ({
    __esModule: true,
    default: () => null
  })
)
jest.mock<Record<string, unknown>>('@/components/SSModalToaster', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSPinAuth', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSScreenCaptureGuard', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/components/SSSeedQR', () => ({
  __esModule: true,
  default: () => null
}))
jest.mock<Record<string, unknown>>('@/utils/decryption', () => ({
  ...jest.requireActual('@/utils/decryption'),
  decryptAccountKeySecret: jest.fn(),
  decryptKeySecret: jest.fn()
}))

const ACCOUNT_ID = 'multisig'
const MNEMONICS = [
  'legal winner thank year wave sausage worth useful legal winner thank yellow',
  'letter advice cage absurd amount doctor acoustic avoid letter advice cage above',
  'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong'
]
const SECOND_KEY_WORDS = MNEMONICS[1].split(' ')

const makeKey = (index: number, secret: Key['secret']): Key => ({
  creationType: 'importMnemonic',
  index,
  iv: '',
  mnemonicWordList: 'english',
  scriptVersion: 'P2WSH',
  secret
})

const encryptedKeys = MNEMONICS.map((_, index) =>
  makeKey(index, `encrypted ${index}`)
)

const rendered: { tree: ReactTestRenderer | null } = { tree: null }

async function renderPage(page: ComponentType) {
  await act(() => {
    rendered.tree = create(createElement(page))
  })
  return required(rendered.tree).root
}

type Page = Awaited<ReturnType<typeof renderPage>>

const getShownWords = (page: Page) =>
  page.findAllByType(SSMnemonicGrid).flatMap(({ props }) => props.words)

const enterPin = (page: Page) =>
  act(() => page.findByType(SSPinAuth).props.onSuccess())

describe('seed words screens', () => {
  beforeEach(() => {
    mockParams.current = { id: ACCOUNT_ID, keyIndex: '1' }
    jest
      .mocked(decryptAccountKeySecret)
      .mockReset()
      .mockImplementation((_accountId, keyIndex) =>
        Promise.resolve({ mnemonic: MNEMONICS[keyIndex] })
      )
    jest
      .mocked(decryptKeySecret)
      .mockReset()
      .mockImplementation(({ secret }) =>
        Promise.resolve({
          mnemonic: MNEMONICS[Number(String(secret).split(' ')[1])]
        })
      )
  })

  afterEach(async () => {
    await act(() => rendered.tree?.unmount())
  })

  describe('in the account settings', () => {
    const setAccount = (passwordProtected: boolean) =>
      useAccountsStore.setState({
        accounts: [
          {
            ...useAccountBuilderStore.getState().getAccountData(),
            id: ACCOUNT_ID,
            keys: encryptedKeys,
            passwordProtected
          }
        ]
      })

    it('reveals the chosen key of a multisig only after the PIN', async () => {
      setAccount(false)
      const page = await renderPage(AccountSeedWordsPage)

      expect(getShownWords(page)).toStrictEqual([])
      expect(decryptAccountKeySecret).not.toHaveBeenCalled()

      await enterPin(page)

      expect(getShownWords(page)).toStrictEqual(SECOND_KEY_WORDS)
      expect(decryptAccountKeySecret).toHaveBeenCalledWith(ACCOUNT_ID, 1)
    })

    it('shows nothing until the account password is given', async () => {
      setAccount(true)
      const page = await renderPage(AccountSeedWordsPage)
      const getPrompt = () => page.findByType(SSAccountPasswordPrompt).props

      // The PIN handler stays pending while the password is asked for.
      await act(async () => {
        page.findByType(SSPinAuth).props.onSuccess()
        await Promise.resolve()
      })

      expect(getPrompt().visible).toBe(true)
      expect(getShownWords(page)).toStrictEqual([])

      await act(() => getPrompt().onCancel())

      expect(getPrompt().visible).toBe(false)
      expect(getShownWords(page)).toStrictEqual([])
      expect(decryptAccountKeySecret).not.toHaveBeenCalled()
    })

    it('hides the PIN pad and shows nothing when decryption fails', async () => {
      setAccount(false)
      jest
        .mocked(decryptAccountKeySecret)
        .mockRejectedValueOnce(new Error('bad key'))
      const page = await renderPage(AccountSeedWordsPage)

      await enterPin(page)

      expect(page.findAllByType(SSPinAuth)).toHaveLength(0)
      expect(getShownWords(page)).toStrictEqual([])
    })
  })

  describe('in the multisig setup', () => {
    it('reveals the chosen encrypted key only after the PIN', async () => {
      useAccountBuilderStore.setState({ keys: encryptedKeys })
      const page = await renderPage(BuilderSeedWordsPage)

      expect(getShownWords(page)).toStrictEqual([])
      expect(decryptKeySecret).not.toHaveBeenCalled()

      await enterPin(page)

      expect(getShownWords(page)).toStrictEqual(SECOND_KEY_WORDS)
    })

    it('shows the chosen key without a PIN before it is encrypted', async () => {
      useAccountBuilderStore.setState({
        keys: MNEMONICS.map((mnemonic, index) => makeKey(index, { mnemonic }))
      })
      const page = await renderPage(BuilderSeedWordsPage)

      expect(page.findAllByType(SSPinAuth)).toHaveLength(0)
      expect(getShownWords(page)).toStrictEqual(SECOND_KEY_WORDS)
    })
  })
})
