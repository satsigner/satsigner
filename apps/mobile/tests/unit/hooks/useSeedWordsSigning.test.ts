import { createElement, useState } from 'react'
import { act, create } from 'react-test-renderer'

import { useSeedWordsSigning } from '@/hooks/useSeedWordsSigning'

const MNEMONIC = `${'abandon '.repeat(11)}about`
const FINGERPRINT = '73c5da0a'
const PASSPHRASE = 'orange harbor'

type SeedSigning = ReturnType<typeof useSeedWordsSigning>

// Renders the hook with the cosigner index held in state, as the page does.
async function renderSeedSigning() {
  const signWithMnemonic = jest.fn(() => true)
  const onNotice = jest.fn()
  const hook: { current: SeedSigning | null; cosignerIndex: number | null } = {
    cosignerIndex: null,
    current: null
  }
  function Harness() {
    const [cosignerIndex, setCosignerIndex] = useState<number | null>(null)
    hook.cosignerIndex = cosignerIndex
    hook.current = useSeedWordsSigning({
      onNotice,
      selectedCosignerIndex: cosignerIndex,
      setSelectedCosignerIndex: setCosignerIndex,
      signWithMnemonic
    })
    return null
  }
  await act(async () => {
    create(createElement(Harness))
  })
  return { hook, onNotice, signWithMnemonic }
}

describe('useSeedWordsSigning', () => {
  it('signs for the selected cosigner with the entered mnemonic', async () => {
    const { hook, signWithMnemonic } = await renderSeedSigning()

    act(() => {
      hook.current?.startSeedWordsSigning(2)
    })
    expect(hook.current?.wordCountModalVisible).toBe(true)
    expect(hook.cosignerIndex).toBe(2)

    act(() => {
      hook.current?.setSelectedWordCount(12)
      hook.current?.confirmWordCount()
    })
    expect(hook.current?.wordCountModalVisible).toBe(false)
    expect(hook.current?.seedWordsModalVisible).toBe(true)
    expect(hook.current?.selectedWordCount).toBe(12)

    act(() => {
      hook.current?.handleMnemonicValid(MNEMONIC, FINGERPRINT, PASSPHRASE)
    })
    act(() => {
      hook.current?.submitSeedWords()
    })

    expect(signWithMnemonic).toHaveBeenCalledWith(2, MNEMONIC, PASSPHRASE)
    expect(hook.current?.seedWordsModalVisible).toBe(false)
    expect(hook.cosignerIndex).toBeNull()
  })

  it('keeps the form open when the seed cannot sign', async () => {
    const { hook, signWithMnemonic } = await renderSeedSigning()
    signWithMnemonic.mockReturnValue(false)

    act(() => {
      hook.current?.startSeedWordsSigning(2)
      hook.current?.confirmWordCount()
      hook.current?.handleMnemonicValid(MNEMONIC, FINGERPRINT, PASSPHRASE)
    })
    act(() => {
      hook.current?.submitSeedWords()
    })

    expect(hook.current?.seedWordsModalVisible).toBe(true)
    expect(hook.cosignerIndex).toBe(2)
  })

  it('refuses to sign once the mnemonic became invalid', async () => {
    const { hook, onNotice, signWithMnemonic } = await renderSeedSigning()

    act(() => {
      hook.current?.startSeedWordsSigning(0)
      hook.current?.confirmWordCount()
      hook.current?.handleMnemonicValid(MNEMONIC, FINGERPRINT, PASSPHRASE)
    })
    act(() => {
      hook.current?.handleMnemonicInvalid()
    })
    act(() => {
      hook.current?.submitSeedWords()
    })

    expect(signWithMnemonic).not.toHaveBeenCalled()
    expect(onNotice).toHaveBeenCalledWith({
      key: 'common.error.validMnemonic',
      type: 'error'
    })
    expect(hook.current?.seedWordsModalVisible).toBe(true)
  })

  it('forgets the cosigner and mnemonic when closed', async () => {
    const { hook, onNotice, signWithMnemonic } = await renderSeedSigning()

    act(() => {
      hook.current?.startSeedWordsSigning(1)
      hook.current?.confirmWordCount()
      hook.current?.handleMnemonicValid(MNEMONIC, FINGERPRINT, PASSPHRASE)
    })
    act(() => {
      hook.current?.closeSeedWordsModal()
    })
    expect(hook.cosignerIndex).toBeNull()

    act(() => {
      hook.current?.submitSeedWords()
    })
    expect(signWithMnemonic).not.toHaveBeenCalled()
    expect(onNotice).toHaveBeenCalledWith({
      key: 'common.error.validMnemonic',
      type: 'error'
    })
  })

  it('clears the cosigner when the word count is dismissed', async () => {
    const { hook } = await renderSeedSigning()

    act(() => {
      hook.current?.startSeedWordsSigning(1)
    })
    act(() => {
      hook.current?.closeWordCountModal()
    })

    expect(hook.current?.wordCountModalVisible).toBe(false)
    expect(hook.cosignerIndex).toBeNull()
  })
})
