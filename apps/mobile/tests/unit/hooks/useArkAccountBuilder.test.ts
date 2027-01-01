import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { useArkAccountBuilder } from '@/hooks/useArkAccountBuilder'
import { createArkWalletWhileUnlocked } from '@/services/arkWallet'
import { useArkStore } from '@/store/ark'
import { useArkAccountBuilderStore } from '@/store/arkAccountBuilder'
import { required } from '@/tests/utils/required'

jest.mock<Partial<typeof import('@/services/arkWallet')>>(
  '@/services/arkWallet',
  () => ({
    __esModule: true,
    assertArkSeedUnused: jest.fn(() => Promise.resolve()),
    createArkWalletWhileUnlocked: jest.fn(() => Promise.resolve())
  })
)
jest.mock<Partial<typeof import('@/storage/arkDatadir')>>(
  '@/storage/arkDatadir',
  () => ({
    __esModule: true,
    ensureArkDatadir: jest.fn(() => Promise.resolve('/tmp/ark'))
  })
)
jest.mock<Record<string, unknown>>('@/hooks/useCreateSinglesigAccount', () => ({
  useCreateSinglesigAccount: () => ({
    createSinglesigAccount: () =>
      Promise.resolve({ account: { id: 'btc-new' }, mnemonic: 'new seed' })
  })
}))
jest.mock<Partial<typeof import('@/utils/decryption')>>(
  '@/utils/decryption',
  () => ({
    __esModule: true,
    decryptAccountKeySecret: jest.fn(() =>
      Promise.resolve({ mnemonic: 'old seed' })
    )
  })
)

async function createAccount() {
  const result: { current: ReturnType<typeof useArkAccountBuilder> | null } = {
    current: null
  }
  function Harness() {
    result.current = useArkAccountBuilder()
    return null
  }
  const rendered: { tree: ReactTestRenderer | null } = { tree: null }
  await act(() => {
    rendered.tree = create(createElement(Harness))
  })
  await act(async () => {
    await required(result.current).createAccount()
  })
  await act(() => rendered.tree?.unmount())
}

describe('useArkAccountBuilder', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useArkStore.getState().clearAllData()
    useArkAccountBuilderStore.getState().clearAccount()
    useArkAccountBuilderStore.setState({
      name: 'Ark',
      network: 'signet',
      serverId: 'second'
    })
  })

  it('looks for earlier funds of an existing seed', async () => {
    useArkAccountBuilderStore.setState({
      bitcoinAccountId: 'btc-old',
      createBitcoinAccount: false
    })
    await createAccount()
    expect(createArkWalletWhileUnlocked).toHaveBeenCalledWith(
      expect.objectContaining({ isNewSeed: false, mnemonic: 'old seed' })
    )
  })

  it('looks for no earlier funds of a seed it just generated', async () => {
    useArkAccountBuilderStore.setState({ createBitcoinAccount: true })
    await createAccount()
    expect(createArkWalletWhileUnlocked).toHaveBeenCalledWith(
      expect.objectContaining({ isNewSeed: true, mnemonic: 'new seed' })
    )
  })
})
