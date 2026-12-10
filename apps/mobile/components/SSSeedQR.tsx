import { StyleSheet, useWindowDimensions, View } from 'react-native'

import SSModal from '@/components/SSModal'
import SSQRCode from '@/components/SSQRCode'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { WordListName } from '@/types/bips/39'
import { getWordList } from '@/utils/bip39'
import { encodeStandardSeedQR } from '@/utils/seedqr'

const SEED_QR_12_WORDS = 12
const SEED_QR_12_MAX_SIZE = 250
const SEED_QR_24_MAX_SIZE = 300
const SEED_QR_HORIZONTAL_MARGIN = 96
const SEED_QR_MIN_SIZE = 180
const SEED_QR_QUIET_ZONE = 24
const VALID_STANDARD_SEED_QR_RE = /^(?:\d{48}|\d{60}|\d{72}|\d{84}|\d{96})$/

function encodeSeedQrValue(
  mnemonic: string,
  mnemonicWordList: WordListName
): { qrValue: string; wordCount: number } | null {
  const formattedMnemonic = mnemonic
    .normalize('NFKD')
    .trim()
    .replaceAll(/\s+/g, ' ')
  if (!formattedMnemonic) {
    return null
  }
  const wordList = getWordList(mnemonicWordList)
  try {
    const qrValue = encodeStandardSeedQR(formattedMnemonic, wordList)
    if (!VALID_STANDARD_SEED_QR_RE.test(qrValue)) {
      return null
    }
    return {
      qrValue,
      wordCount: formattedMnemonic.split(' ').length
    }
  } catch {
    return null
  }
}

type SSSeedQRProps = {
  mnemonic: string
  mnemonicWordList?: WordListName
  visible: boolean
  onClose: () => void
  title?: string
}

export default function SSSeedQR({
  mnemonic,
  mnemonicWordList = 'english',
  visible,
  onClose,
  title
}: SSSeedQRProps) {
  const { width: windowWidth } = useWindowDimensions()
  const encoded = visible ? encodeSeedQrValue(mnemonic, mnemonicWordList) : null

  const maxQrSize =
    encoded?.wordCount === SEED_QR_12_WORDS
      ? SEED_QR_12_MAX_SIZE
      : SEED_QR_24_MAX_SIZE
  const qrSize = Math.max(
    SEED_QR_MIN_SIZE,
    Math.min(maxQrSize, windowWidth - SEED_QR_HORIZONTAL_MARGIN)
  )

  const formattedQRValue = encoded
    ? (encoded.qrValue.match(/.{1,4}/g)?.join(' ') ?? encoded.qrValue)
    : ''

  return (
    <SSModal
      visible={visible}
      fullOpacity
      onClose={onClose}
      closeButtonVariant="ghost"
      label={t('common.close')}
    >
      {visible ? <SSScreenCaptureGuard /> : null}
      <SSVStack gap="lg" style={styles.container}>
        {title && (
          <SSText center uppercase>
            {title}
          </SSText>
        )}
        <SSText center uppercase>
          {t('account.seed.qr.title')}
        </SSText>
        {encoded ? (
          <>
            <View style={styles.qrContainer}>
              <SSQRCode
                value={encoded.qrValue}
                size={qrSize}
                color={Colors.black}
                backgroundColor={Colors.white}
              />
            </View>
            <View style={styles.dataContainer}>
              <SSText center size="lg" type="mono">
                {formattedQRValue}
              </SSText>
            </View>
            <SSText center color="muted" size="sm">
              {t('account.seed.qr.description')}
            </SSText>
          </>
        ) : null}
      </SSVStack>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    padding: 20
  },
  dataContainer: {
    backgroundColor: Colors.gray[900],
    borderRadius: 8,
    marginTop: 10,
    padding: 10,
    width: '100%'
  },
  qrContainer: {
    backgroundColor: Colors.white,
    borderRadius: 8,
    padding: SEED_QR_QUIET_ZONE
  }
})
