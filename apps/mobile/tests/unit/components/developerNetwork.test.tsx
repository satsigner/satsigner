import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import type { ReactTestRenderer } from 'react-test-renderer'

import { startNetworkEntry } from '@/api/networkLog/recorder'
import DeveloperNetwork from '@/app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/developerNetwork'
import SSNetworkLogDetailsModal from '@/components/networkLog/SSNetworkLogDetailsModal'
import SSNetworkLogRow from '@/components/networkLog/SSNetworkLogRow'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { useNetworkLogStore } from '@/store/networkLog'
import { useNetworkLogSettingsStore } from '@/store/networkLogSettings'
import { resetNetworkLog } from '@/tests/utils/networkLog'
import { required } from '@/tests/utils/required'
import * as filesystem from '@/utils/filesystem'

jest.mock<Record<string, unknown>>('expo-router', () => ({
  Stack: { Screen: () => null }
}))
jest.mock<Record<string, unknown>>('@shopify/flash-list', () => {
  const { FlatList } = jest.requireActual('react-native')
  return { FlashList: FlatList }
})
jest.mock<Record<string, unknown>>('@/components/icons', () => ({}))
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
jest.mock<Record<string, unknown>>('@/utils/filesystem', () => ({
  saveFile: jest.fn(() => Promise.resolve(true))
}))

const rendered: { tree: ReactTestRenderer | null } = { tree: null }

const getRoot = () => required(rendered.tree).root

function getRowUrls() {
  return getRoot()
    .findAllByType(SSNetworkLogRow)
    .map((row) => row.props.entry.url)
}

function press(label: string, index = 0) {
  const button = getRoot().findAll(
    (node) => node.type === SSButton && node.props.label === label
  )[index]
  return act(async () => {
    await button.props.onPress()
  })
}

describe('developer network page', () => {
  beforeEach(async () => {
    resetNetworkLog()
    startNetworkEntry({ event: 'priceFetch', url: 'https://a.b/price' })({
      ok: true
    })
    startNetworkEntry({ event: 'nostrRelayConnect', url: 'wss://relay.b' })({
      error: 'down',
      ok: false
    })
    await act(() => {
      rendered.tree = create(createElement(DeveloperNetwork))
    })
  })

  afterEach(async () => {
    await act(() => rendered.tree?.unmount())
  })

  it('lists entries newest first and searches them', async () => {
    expect(getRowUrls()).toStrictEqual(['wss://relay.b', 'https://a.b/price'])
    await act(() =>
      getRoot().findByType(SSTextInput).props.onChangeText('price')
    )
    expect(getRowUrls()).toStrictEqual(['https://a.b/price'])
  })

  it('shows duration beside event name', async () => {
    const [entry] = useNetworkLogStore.getState().entries
    await act(() =>
      useNetworkLogStore.getState().setEntries([{ ...entry, durationMs: 42 }])
    )
    const texts = getRoot()
      .findAllByType(SSText)
      .map(({ props }) => props.children)
    expect(texts).toContain('priceFetch (42 ms)')
    expect(texts).not.toContain('42 ms')
  })

  it('opens details on entry press, updates them when it settles', async () => {
    const finish = startNetworkEntry({
      event: 'bitcoinFeeFetch',
      url: 'https://fees.example/'
    })
    await act(() => Promise.resolve())
    await act(() => {
      const [row] = getRoot().findAllByType(SSNetworkLogRow)
      row.props.onPress(row.props.entry)
    })
    const getShownStatus = () =>
      getRoot().findByType(SSNetworkLogDetailsModal).props.entry.status
    expect(getShownStatus()).toBe('pending')
    await act(() => finish({ ok: true }))
    expect(getShownStatus()).toBe('success')
    await press('Close')
    expect(
      getRoot().findByType(SSNetworkLogDetailsModal).props.entry
    ).toBeNull()
  })

  it('exports only matching entries', async () => {
    await act(() =>
      getRoot().findByType(SSTextInput).props.onChangeText('down')
    )
    await press('Export CSV')
    await press('Export CSV', 1)
    const [[{ fileContent }]] = jest.mocked(filesystem.saveFile).mock.calls
    expect(fileContent).toContain('wss://relay.b')
    expect(fileContent).not.toContain('https://a.b/price')
  })

  it('hides field unchecked in dialog', async () => {
    await press('Fields')
    const checkbox = getRoot().find(
      (node) => node.type === SSCheckbox && node.props.label === 'URL'
    )
    await act(() => checkbox.props.onPress())
    expect(useNetworkLogSettingsStore.getState().visibleFields).not.toContain(
      'url'
    )
  })

  it('clears log after confirmation', async () => {
    await press('Clear log')
    expect(getRowUrls()).toHaveLength(2)
    await press('Clear log', 1)
    expect(getRowUrls()).toStrictEqual([])
  })
})
