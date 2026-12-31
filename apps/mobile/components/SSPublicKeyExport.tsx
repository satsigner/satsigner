import { useState } from 'react'
import { StyleSheet } from 'react-native'

import SSHStack from '@/layouts/SSHStack'
import { t } from '@/locales'
import type { Network } from '@/types/settings/blockchain'
import { convertKeyFormat, getNetworkKeyFormatName } from '@/utils/bitcoin'
import type { PubkeyExportFormat } from '@/utils/bitcoin'

import SSButton from './SSButton'
import SSKeyExport from './SSKeyExport'

type SSPublicKeyExportProps = {
  formats: PubkeyExportFormat[]
  isLoading: boolean
  network: Network
  publicKey: string
  onCancel: () => void
  onDownload: (publicKey: string, format: PubkeyExportFormat) => void
}

function SSPublicKeyExport({
  formats,
  isLoading,
  network,
  publicKey,
  onCancel,
  onDownload
}: SSPublicKeyExportProps) {
  const [selectedFormat, setSelectedFormat] =
    useState<PubkeyExportFormat>('xpub')
  const formattedKey = convertKeyFormat(publicKey, selectedFormat, network)

  function handleDownload() {
    onDownload(formattedKey, selectedFormat)
  }

  return (
    <SSKeyExport
      content={formattedKey}
      isLoading={isLoading}
      title={t('common.publicKeys')}
      onCancel={onCancel}
      onDownload={handleDownload}
    >
      {!!publicKey && (
        <SSHStack gap="sm" style={styles.formats}>
          {formats.map((format) => (
            <SSButton
              key={format}
              label={t(
                `account.seed.formatButtons.${getNetworkKeyFormatName(format, network)}`
              )}
              variant={selectedFormat === format ? 'secondary' : 'default'}
              onPress={() => setSelectedFormat(format)}
              style={styles.formatButton}
            />
          ))}
        </SSHStack>
      )}
    </SSKeyExport>
  )
}

const styles = StyleSheet.create({
  formatButton: {
    flex: 1
  },
  formats: {
    justifyContent: 'center'
  }
})

export default SSPublicKeyExport
