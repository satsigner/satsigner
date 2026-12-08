import * as Clipboard from 'expo-clipboard'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSStyledSatText from '@/components/SSStyledSatText'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { PRIVACY_MASK } from '@/constants/privacy'
import { useEcashAccountState } from '@/hooks/useEcashAccountState'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors, Typography } from '@/styles'
import { buildEcashBackupPayload } from '@/utils/ecashBackup'

export default function EcashBackupPage() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>()
  const routeAccountId = Array.isArray(id) ? id[0] : id
  const { activeAccountId, mints, proofs, transactions } =
    useEcashAccountState(routeAccountId)
  const [currencyUnit, privacyMode, useZeroPadding] = useSettingsStore(
    useShallow((state) => [
      state.currencyUnit,
      state.privacyMode,
      state.useZeroPadding
    ])
  )
  const totalBalanceSats = proofs.reduce((sum, proof) => sum + proof.amount, 0)
  const [showBackupData, setShowBackupData] = useState(false)
  const [backupData, setBackupData] = useState('')
  const [includeTokenProofs, setIncludeTokenProofs] = useState(true)
  const [includeMintInformation, setIncludeMintInformation] = useState(true)
  const [includeTransactionHistory, setIncludeTransactionHistory] =
    useState(true)
  const [isGenerating, setIsGenerating] = useState(false)
  const hasSelectedOption =
    includeTokenProofs || includeMintInformation || includeTransactionHistory

  function generateBackupData() {
    if (!hasSelectedOption) {
      return
    }
    setIsGenerating(true)
    const accountId = routeAccountId ?? activeAccountId ?? undefined
    try {
      const jsonData = JSON.stringify(
        buildEcashBackupPayload({
          accountId,
          includeMintInformation,
          includeTokenProofs,
          includeTransactionHistory,
          mints,
          proofs,
          transactions
        }),
        null,
        2
      )
      setBackupData(jsonData)
      setShowBackupData(true)
    } catch {
      toast.error(t('ecash.error.backupGenerationFailed'))
    }
    setIsGenerating(false)
  }

  async function handleCopyBackup() {
    try {
      await Clipboard.setStringAsync(backupData)
      toast.success(t('common.copiedToClipboard'))
    } catch {
      toast.error(t('ecash.error.failedToCopy'))
    }
  }

  function handleClose() {
    setShowBackupData(false)
    setBackupData('')
  }

  // A preview is built from the options ticked when it was generated, so a
  // changed option drops it: sharing must never export what was unticked.
  function handleToggleTokenProofs() {
    setIncludeTokenProofs((current) => !current)
    handleClose()
  }

  function handleToggleMintInformation() {
    setIncludeMintInformation((current) => !current)
    handleClose()
  }

  function handleToggleTransactionHistory() {
    setIncludeTransactionHistory((current) => !current)
    handleClose()
  }

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerRight: () => null,
          headerTitle: () => (
            <SSText uppercase>{t('ecash.backup.title')}</SSText>
          )
        }}
      />
      <SSScrollView>
        <SSVStack gap="lg">
          <SSVStack gap="md">
            <SSText uppercase>{t('ecash.backup.title')}</SSText>
            <SSText color="muted">{t('ecash.backup.description')}</SSText>
          </SSVStack>
          <SSVStack gap="md">
            <SSText uppercase>{t('ecash.backup.walletInfo')}</SSText>
            <SSVStack gap="sm">
              <SSHStack>
                <SSText color="muted" style={{ flex: 1 }}>
                  {t('ecash.backup.totalBalance')}:
                </SSText>
                <SSHStack gap="xs">
                  {privacyMode ? (
                    <SSText weight="medium">{PRIVACY_MASK}</SSText>
                  ) : (
                    <SSStyledSatText
                      amount={totalBalanceSats}
                      decimals={0}
                      useZeroPadding={useZeroPadding}
                      currency={currencyUnit}
                      showSign={false}
                      textSize="md"
                      weight="medium"
                    />
                  )}
                  <SSText weight="medium">
                    {currencyUnit === 'btc'
                      ? t('bitcoin.btc')
                      : t('bitcoin.sats')}
                  </SSText>
                </SSHStack>
              </SSHStack>
              <SSHStack>
                <SSText color="muted" style={{ flex: 1 }}>
                  {t('ecash.backup.connectedMints')}:
                </SSText>
                <SSText weight="medium">{mints.length}</SSText>
              </SSHStack>
              <SSHStack>
                <SSText color="muted" style={{ flex: 1 }}>
                  {t('ecash.backup.totalProofs')}:
                </SSText>
                <SSText weight="medium">
                  {privacyMode ? PRIVACY_MASK : proofs.length}
                </SSText>
              </SSHStack>
            </SSVStack>
          </SSVStack>
          <SSVStack gap="md">
            <SSText uppercase>{t('ecash.backup.warning')}</SSText>
            <SSText color="muted" size="sm">
              {t('ecash.backup.warningText')}
            </SSText>
          </SSVStack>
          <SSVStack gap="md">
            <SSText uppercase>{t('ecash.backup.backupOptions')}</SSText>
            <SSVStack gap="sm">
              <SSCheckbox
                label={t('ecash.backup.includeTokenProofs')}
                selected={includeTokenProofs}
                onPress={handleToggleTokenProofs}
              />
              <SSCheckbox
                label={t('ecash.backup.includeMintInformation')}
                selected={includeMintInformation}
                onPress={handleToggleMintInformation}
              />
              <SSCheckbox
                label={t('ecash.backup.includeTransactionHistory')}
                selected={includeTransactionHistory}
                onPress={handleToggleTransactionHistory}
              />
            </SSVStack>
          </SSVStack>
          <SSButton
            label={t('ecash.backup.generateBackup')}
            onPress={generateBackupData}
            variant="gradient"
            gradientType="special"
            disabled={!hasSelectedOption}
            loading={isGenerating}
          />
          {showBackupData && (
            <SSVStack gap="md" style={styles.backupDataSection}>
              <SSText uppercase>{t('ecash.backup.backupData')}</SSText>
              <SSText color="muted" size="sm">
                {t('ecash.backup.backupInstructions')}
              </SSText>

              <SSTextInput
                value={backupData}
                multiline
                editable={false}
                style={styles.backupInput}
              />
              <SSHStack gap="sm">
                <SSButton
                  label={t('common.copy')}
                  onPress={handleCopyBackup}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <SSButton
                  label={t('common.close')}
                  onPress={handleClose}
                  variant="ghost"
                  style={{ flex: 1 }}
                />
              </SSHStack>
            </SSVStack>
          )}
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  backupDataSection: {
    borderTopColor: Colors.gray[800],
    borderTopWidth: 1,
    marginTop: 20,
    paddingTop: 20
  },
  backupInput: {
    fontFamily: Typography.geistMonoRegular,
    fontSize: 12,
    height: 'auto',
    minHeight: 200,
    padding: 10,
    textAlign: 'left',
    textAlignVertical: 'top',
    width: '100%'
  }
})
