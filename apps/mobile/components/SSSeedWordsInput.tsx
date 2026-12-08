import * as Clipboard from 'expo-clipboard'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { StyleProp, TextInputInstance, ViewStyle } from 'react-native'
import type { Network } from 'react-native-bdk-sdk'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSChecksumStatus from '@/components/SSChecksumStatus'
import SSFingerprint from '@/components/SSFingerprint'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import SSWordInput from '@/components/SSWordInput'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSSeedLayout from '@/layouts/SSSeedLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { error, success, warning } from '@/styles/colors'
import type { MnemonicWordCount, WordListName } from '@/types/bips/39'
import { getFingerprintFromSeed } from '@/utils/bip32'
import {
  detectElectrumSeed,
  getFingerprintFromMnemonic,
  getWordList,
  mnemonicToSeedElectrum,
  validateMnemonic
} from '@/utils/bip39'
import type { DetectedContent } from '@/utils/contentDetector'
import { estimatePassphraseStrength } from '@/utils/passphraseStrength'

async function deriveElectrumFingerprint(
  mnemonic: string,
  passphrase: string
): Promise<string | null> {
  try {
    const seed = await mnemonicToSeedElectrum(mnemonic, passphrase)
    try {
      return getFingerprintFromSeed(seed)
    } finally {
      seed.fill(0)
    }
  } catch {
    return null
  }
}

type SeedWordInfo = {
  value: string
  valid: boolean
  dirty: boolean
}

type SSSeedWordsInputProps = {
  wordCount: MnemonicWordCount
  wordListName: WordListName
  network: Network
  onMnemonicValid?: (
    mnemonic: string,
    fingerprint: string,
    passphrase: string
  ) => void
  onMnemonicInvalid?: () => void
  showPassphrase?: boolean
  showChecksum?: boolean
  showFingerprint?: boolean
  showPasteButton?: boolean
  showScanSeedQRButton?: boolean
  showActionButton?: boolean
  actionButtonLabel?: string
  actionButtonVariant?:
    | 'secondary'
    | 'outline'
    | 'ghost'
    | 'default'
    | 'subtle'
    | 'gradient'
    | 'danger'
  onActionButtonPress?: () => void | Promise<void>
  actionButtonDisabled?: boolean
  cancelButtonLabel?: string
  onCancelButtonPress?: () => void
  showCancelButton?: boolean
  autoCheckClipboard?: boolean
  style?: StyleProp<ViewStyle>
  onWordSelectorStateChange?: (state: {
    visible: boolean
    wordStart: string
    onWordSelected: (word?: string) => void
  }) => void
}

const MIN_LETTERS_TO_SHOW_WORD_SELECTOR = 2
const PREFIX_WORD_DELAY_MS = 1500

function isPrefixWord(word: string, wordList: string[]): boolean {
  return wordList.some((w) => w.startsWith(word) && w !== word)
}

async function runActionWithLoading(
  action: SSSeedWordsInputProps['onActionButtonPress'],
  setLoading: (loading: boolean) => void
) {
  setLoading(true)
  try {
    await action?.()
  } finally {
    setLoading(false)
  }
}

export default function SSSeedWordsInput({
  wordCount,
  wordListName,
  onMnemonicValid,
  onMnemonicInvalid,
  showPassphrase = false,
  showChecksum = true,
  showFingerprint = true,
  showPasteButton = true,
  showScanSeedQRButton = true,
  showActionButton = true,
  actionButtonLabel = 'Continue',
  actionButtonVariant = 'secondary',
  onActionButtonPress,
  actionButtonDisabled = false,
  cancelButtonLabel = 'Cancel',
  onCancelButtonPress,
  showCancelButton = true,
  autoCheckClipboard = true,
  style,
  onWordSelectorStateChange
}: SSSeedWordsInputProps) {
  const [seedWordsInfo, setSeedWordsInfo] = useState<SeedWordInfo[]>([])
  const [keyboardWordSelectorVisible, setKeyboardWordSelectorVisible] =
    useState(false)
  const [currentWordText, setCurrentWordText] = useState('')
  const [currentWordIndex, setCurrentWordIndex] = useState(0)
  const [checksumValid, setChecksumValid] = useState(false)
  const [electrumSeedType, setElectrumSeedType] = useState<string | null>(null)
  const [isDerivingSeed, setIsDerivingSeed] = useState(false)
  const [fingerprint, setFingerprint] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [cameraModalVisible, setCameraModalVisible] = useState(false)
  const [actionButtonLoading, setActionButtonLoading] = useState(false)

  const wordList = getWordList(wordListName)
  const passphraseStrength =
    showPassphrase && passphrase.length > 0
      ? estimatePassphraseStrength(passphrase)
      : null
  const passphraseStrengthColor =
    passphraseStrength?.level === 'strong'
      ? success
      : passphraseStrength?.level === 'fair'
        ? warning
        : error
  const passphraseRef = useRef<TextInputInstance>(null)
  const clipboardCheckedRef = useRef(false)
  const wordInputRefs = useRef<(TextInputInstance | null)[]>([])
  const autoAdvanceTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const handleWordSelectedRef =
    useRef<(word?: string) => Promise<void>>(undefined)
  // Electrum seed derivation is async and a newer edit can report first, so
  // only the latest evaluation may set the fingerprint or call onMnemonicValid.
  const mnemonicEvaluationRef = useRef(0)

  useEffect(() => {
    mnemonicEvaluationRef.current += 1
    if (autoAdvanceTimeoutRef.current) {
      clearTimeout(autoAdvanceTimeoutRef.current)
      autoAdvanceTimeoutRef.current = null
    }
    const initialSeedWordsInfo = Array.from({ length: wordCount }, () => ({
      dirty: false,
      valid: false,
      value: ''
    }))
    setSeedWordsInfo(initialSeedWordsInfo)
    setChecksumValid(false)
    setElectrumSeedType(null)
    setIsDerivingSeed(false)
    setFingerprint('')
    setCurrentWordIndex(0)
    setCurrentWordText('')
    setKeyboardWordSelectorVisible(false)
    onMnemonicInvalid?.()
    wordInputRefs.current = Array.from<TextInputInstance | null>({
      length: wordCount
    }).fill(null)
  }, [wordCount, wordListName]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      if (autoAdvanceTimeoutRef.current) {
        clearTimeout(autoAdvanceTimeoutRef.current)
      }
    },
    []
  )

  const evaluateMnemonic = useCallback(
    async (
      wordsInfo: SeedWordInfo[],
      activePassphrase: string
    ): Promise<boolean> => {
      mnemonicEvaluationRef.current += 1
      const evaluation = mnemonicEvaluationRef.current
      const allWordsFilled =
        wordsInfo.length === wordCount &&
        wordsInfo.every(
          (info) => info.value.length > 0 && !/\s/.test(info.value)
        )

      if (!allWordsFilled) {
        setChecksumValid(false)
        setElectrumSeedType(null)
        setIsDerivingSeed(false)
        setFingerprint('')
        onMnemonicInvalid?.()
        return true
      }

      const mnemonic = wordsInfo.map((info) => info.value).join(' ')
      const isBip39Valid = validateMnemonic(mnemonic, wordListName)
      setChecksumValid(isBip39Valid)

      if (isBip39Valid) {
        setElectrumSeedType(null)
        setIsDerivingSeed(false)
        const fingerprintResult = getFingerprintFromMnemonic(
          mnemonic,
          activePassphrase
        )
        setFingerprint(fingerprintResult)
        onMnemonicValid?.(mnemonic, fingerprintResult, activePassphrase)
        return true
      }

      const electrumType = detectElectrumSeed(mnemonic)
      if (!electrumType) {
        setElectrumSeedType(null)
        setIsDerivingSeed(false)
        setFingerprint('')
        onMnemonicInvalid?.()
        return true
      }

      setElectrumSeedType(null)
      setIsDerivingSeed(true)
      const fingerprintResult = await deriveElectrumFingerprint(
        mnemonic,
        activePassphrase
      )
      if (evaluation !== mnemonicEvaluationRef.current) {
        return true
      }
      setIsDerivingSeed(false)
      if (fingerprintResult) {
        setElectrumSeedType(electrumType)
        setFingerprint(fingerprintResult)
        onMnemonicValid?.(mnemonic, fingerprintResult, activePassphrase)
        return true
      }
      setElectrumSeedType(null)
      setFingerprint('')
      onMnemonicInvalid?.()
      toast.error(t('account.import.error.electrumDerivationFailed'))
      return false
    },
    [wordCount, wordListName, onMnemonicValid, onMnemonicInvalid]
  )

  const handleWordSelected = useCallback(
    async (word?: string) => {
      if (!word) {
        return
      }
      const existingWord = seedWordsInfo[currentWordIndex]
      if (!existingWord) {
        return
      }
      const normalizedWord = word.normalize('NFKD').trim().toLowerCase()
      const isValidWord = wordList.includes(normalizedWord)
      const newSeedWordsInfo = seedWordsInfo.map((info, idx) =>
        idx === currentWordIndex
          ? { dirty: true, valid: isValidWord, value: normalizedWord }
          : info
      )

      if (isValidWord) {
        setKeyboardWordSelectorVisible(false)
        setCurrentWordText('')
        setSeedWordsInfo(newSeedWordsInfo)

        if (currentWordIndex < wordCount - 1) {
          setCurrentWordIndex((prev) => prev + 1)
          wordInputRefs.current[currentWordIndex + 1]?.focus()
        }
      } else {
        setSeedWordsInfo(newSeedWordsInfo)
      }

      await evaluateMnemonic(newSeedWordsInfo, passphrase)
    },
    [
      seedWordsInfo,
      currentWordIndex,
      wordList,
      wordCount,
      passphrase,
      evaluateMnemonic
    ]
  )

  useEffect(() => {
    handleWordSelectedRef.current = handleWordSelected
  }, [handleWordSelected])

  useEffect(() => {
    onWordSelectorStateChange?.({
      onWordSelected: (word?: string) => handleWordSelectedRef.current?.(word),
      visible: keyboardWordSelectorVisible,
      wordStart: currentWordText
    })
  }, [keyboardWordSelectorVisible, currentWordText, onWordSelectorStateChange])

  const checkClipboardForSeed = useCallback(
    (text: string): string[] => {
      if (!text || text === '') {
        return []
      }
      const delimiters = [' ', '\n', ',', ', ']
      for (const delimiter of delimiters) {
        const seedCandidate = text.split(delimiter)
        if (seedCandidate.length !== wordCount) {
          continue
        }
        const validWords = seedCandidate.every((x) => wordList.includes(x))
        if (!validWords) {
          continue
        }
        return seedCandidate
      }
      return []
    },
    [wordCount, wordList]
  )

  const fillOutSeedWords = useCallback(
    async (seed: string[]): Promise<boolean> => {
      const newSeedWordsInfo = seed.map((value) => ({
        dirty: false,
        valid: true,
        value: value.normalize('NFKD').trim().toLowerCase()
      }))

      setSeedWordsInfo(newSeedWordsInfo)
      return await evaluateMnemonic(newSeedWordsInfo, passphrase)
    },
    [passphrase, evaluateMnemonic]
  )

  // The automatic check on open stays silent unless it finds a seed; only the
  // Paste button reports a miss.
  const readSeedFromClipboard = useCallback(
    async (reportMiss: boolean) => {
      try {
        const clipboardText = await Clipboard.getStringAsync()
        const text = clipboardText.trim()
        const seed = checkClipboardForSeed(text)
        if (seed.length > 0) {
          const evaluated = await fillOutSeedWords(seed)
          if (evaluated) {
            toast.success(t('account.import.clipboard.seedPasted'))
          }
        } else if (reportMiss) {
          toast.error(t('account.import.clipboard.noSeed'))
        }
      } catch (error) {
        if (!reportMiss) {
          return
        }
        const reason = error instanceof Error ? error.message : String(error)
        toast.error(t('account.import.clipboard.readFailed', { reason }))
      }
    },
    [checkClipboardForSeed, fillOutSeedWords]
  )

  function handlePasteFromClipboard() {
    readSeedFromClipboard(true)
  }

  useEffect(() => {
    if (autoCheckClipboard && !clipboardCheckedRef.current) {
      clipboardCheckedRef.current = true
      readSeedFromClipboard(false)
    }
  }, [autoCheckClipboard]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSeedQRScanned = useCallback(
    (content: DetectedContent) => {
      const mnemonic = content.metadata?.mnemonic
      if (
        content.type !== 'seed_qr' ||
        typeof mnemonic !== 'string' ||
        !mnemonic
      ) {
        return
      }
      const seed = mnemonic.trim().split(/\s+/)
      if (seed.length !== wordCount) {
        toast.error(
          t('account.import.seedQRWordCountMismatch', {
            count: wordCount
          })
        )
        return
      }
      setCameraModalVisible(false)
      fillOutSeedWords(seed)
      toast.success(t('common.success.qrScanned'))
    },
    [wordCount, fillOutSeedWords]
  )

  const handleSeedWordChange = async (index: number, value: string) => {
    if (!seedWordsInfo[index]) {
      return
    }
    const normalizedValue = value.normalize('NFKD').trim().toLowerCase()
    const isValidWord = wordList.includes(normalizedValue)

    setCurrentWordText(normalizedValue)
    setCurrentWordIndex(index)

    if (isValidWord) {
      setKeyboardWordSelectorVisible(false)

      if (autoAdvanceTimeoutRef.current) {
        clearTimeout(autoAdvanceTimeoutRef.current)
      }

      if (index < wordCount - 1) {
        const isPrefix = isPrefixWord(normalizedValue, wordList)
        const delay = isPrefix ? PREFIX_WORD_DELAY_MS : 100

        autoAdvanceTimeoutRef.current = setTimeout(() => {
          wordInputRefs.current[index + 1]?.focus()
        }, delay)
      }
    } else {
      const shouldShow =
        normalizedValue.length >= MIN_LETTERS_TO_SHOW_WORD_SELECTOR
      setKeyboardWordSelectorVisible(shouldShow)

      if (autoAdvanceTimeoutRef.current) {
        clearTimeout(autoAdvanceTimeoutRef.current)
        autoAdvanceTimeoutRef.current = null
      }
    }

    const newSeedWordsInfo = seedWordsInfo.map((info, idx) =>
      idx === index
        ? { dirty: true, valid: isValidWord, value: normalizedValue }
        : info
    )
    setSeedWordsInfo(newSeedWordsInfo)

    await evaluateMnemonic(newSeedWordsInfo, passphrase)
  }

  const handlePassphraseChange = async (text: string) => {
    setPassphrase(text)
    await evaluateMnemonic(seedWordsInfo, text)
  }

  return (
    <SSVStack gap="lg" style={style}>
      <SSFormLayout>
        <SSFormLayout.Item>
          <SSFormLayout.Label
            label={`${t('account.mnemonic.title')} (${wordListName.replaceAll('_', ' ').toUpperCase()})`}
          />
          <SSSeedLayout count={wordCount}>
            {seedWordsInfo.map((wordInfo, index) => (
              <SSWordInput
                key={index}
                ref={(ref) => {
                  wordInputRefs.current[index] = ref
                }}
                value={wordInfo.value}
                position={index + 1}
                index={index}
                invalid={!wordInfo.valid && wordInfo.dirty}
                onChangeText={(text) => handleSeedWordChange(index, text)}
                onSubmitEditing={() => {
                  if (index < wordCount - 1) {
                    wordInputRefs.current[index + 1]?.focus()
                  }
                }}
              />
            ))}
          </SSSeedLayout>
        </SSFormLayout.Item>
        {showPassphrase && (
          <SSFormLayout.Item>
            <SSFormLayout.Label
              label={`${t('bitcoin.passphrase')} (${t('common.optional')})`}
            />
            <SSTextInput
              ref={passphraseRef}
              onChangeText={handlePassphraseChange}
              value={passphrase}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              importantForAutofill="no"
            />
            {passphraseStrength ? (
              <SSText size="xs" style={{ color: passphraseStrengthColor }}>
                {t(`account.passphrase.strength.${passphraseStrength.level}`)}
                {passphraseStrength.level === 'weak'
                  ? ` — ${t('account.passphrase.strength.weakHint')}`
                  : ''}
              </SSText>
            ) : null}
          </SSFormLayout.Item>
        )}
        {(showChecksum || showFingerprint) && (
          <SSFormLayout.Item>
            <SSHStack gap="sm" justifyBetween>
              {showChecksum && (
                <SSChecksumStatus
                  valid={
                    checksumValid ? true : electrumSeedType ? 'electrum' : false
                  }
                />
              )}
              {showFingerprint &&
                (checksumValid || electrumSeedType) &&
                fingerprint && (
                  <SSFingerprint fingerprint={fingerprint} withLabel />
                )}
            </SSHStack>
          </SSFormLayout.Item>
        )}
      </SSFormLayout>
      <SSVStack gap="sm">
        {(showPasteButton || showScanSeedQRButton) && (
          <SSHStack gap="sm" style={{ width: '100%' }}>
            {showPasteButton && (
              <SSButton
                label={t('common.paste')}
                variant="outline"
                onPress={handlePasteFromClipboard}
                style={{ flex: 1 }}
              />
            )}
            {showScanSeedQRButton && (
              <SSButton
                label={t('account.import.scanSeedQR')}
                variant="outline"
                onPress={() => setCameraModalVisible(true)}
                style={{ flex: 1 }}
              />
            )}
          </SSHStack>
        )}
        {showActionButton && (
          <SSButton
            label={actionButtonLabel}
            variant={actionButtonVariant}
            disabled={
              actionButtonDisabled ||
              isDerivingSeed ||
              (!checksumValid && !electrumSeedType)
            }
            loading={actionButtonLoading || isDerivingSeed}
            onPress={() =>
              runActionWithLoading(onActionButtonPress, setActionButtonLoading)
            }
          />
        )}
        {showCancelButton && (
          <SSButton
            label={cancelButtonLabel}
            variant="ghost"
            onPress={onCancelButtonPress}
          />
        )}
      </SSVStack>
      {showScanSeedQRButton && (
        <SSCameraModal
          context="bitcoin"
          visible={cameraModalVisible}
          onClose={() => setCameraModalVisible(false)}
          onContentScanned={handleSeedQRScanned}
        />
      )}
    </SSVStack>
  )
}
