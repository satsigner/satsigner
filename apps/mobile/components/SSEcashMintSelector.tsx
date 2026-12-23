import { Pressable, ScrollView, StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Sizes } from '@/styles'
import type { EcashMint, EcashProof } from '@/types/models/Ecash'
import { formatMaskedSats } from '@/utils/format'

type Props = {
  disabled?: boolean
  hasAutoOption?: boolean
  mints: EcashMint[]
  selectedMint: EcashMint | null
  onSelect: (mint: EcashMint | null) => void
  privacyMode: boolean
  proofs: EcashProof[]
}

function sumBalance(proofs: EcashProof[], privacyMode: boolean) {
  const balance = proofs.reduce((sum, proof) => sum + proof.amount, 0)
  return formatMaskedSats(balance, privacyMode)
}

function SSEcashMintSelector({
  disabled = false,
  hasAutoOption = true,
  mints,
  selectedMint,
  onSelect,
  privacyMode,
  proofs
}: Props) {
  if (mints.length <= 1) {
    return null
  }

  const autoSelected = selectedMint === null

  return (
    <SSVStack gap="xs">
      <SSText color="muted" size="xs" uppercase>
        {t('ecash.mint.selectMint')}
      </SSText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {hasAutoOption && (
          <Pressable
            onPress={() => onSelect(null)}
            disabled={disabled}
            style={[
              styles.pill,
              autoSelected ? styles.pillSelected : styles.pillUnselected
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: autoSelected, disabled }}
          >
            <SSText
              size="xs"
              numberOfLines={1}
              style={[
                styles.pillLabel,
                { color: autoSelected ? Colors.white : Colors.gray[50] }
              ]}
            >
              {t('ecash.mint.autoSelect')}
            </SSText>
            <SSText
              size="xs"
              style={{
                color: autoSelected ? Colors.gray[200] : Colors.gray[500]
              }}
            >
              {sumBalance(proofs, privacyMode)}
            </SSText>
          </Pressable>
        )}
        {mints.map((mint) => {
          const mintProofs = proofs.filter((p) => p.mintUrl === mint.url)
          const isSelected = selectedMint?.url === mint.url
          const label = mint.name ?? mint.url

          return (
            <Pressable
              key={mint.url}
              onPress={() => onSelect(mint)}
              disabled={disabled}
              style={[
                styles.pill,
                isSelected ? styles.pillSelected : styles.pillUnselected
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected, disabled }}
            >
              <SSText
                size="xs"
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.pillLabel,
                  { color: isSelected ? Colors.white : Colors.gray[50] }
                ]}
              >
                {label}
              </SSText>
              <SSText
                size="xs"
                style={{
                  color: isSelected ? Colors.gray[200] : Colors.gray[500]
                }}
              >
                {sumBalance(mintProofs, privacyMode)}
              </SSText>
            </Pressable>
          )
        })}
      </ScrollView>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: Sizes.button.borderRadius,
    marginRight: 8,
    maxWidth: 160,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  pillLabel: {
    maxWidth: 136
  },
  pillSelected: {
    backgroundColor: Colors.transparent,
    borderColor: Colors.gray[75],
    borderWidth: 1
  },
  pillUnselected: {
    backgroundColor: Colors.gray[900],
    borderColor: Colors.gray[900],
    borderWidth: 1
  },
  scrollContent: {
    paddingBottom: 2
  }
})

export default SSEcashMintSelector
