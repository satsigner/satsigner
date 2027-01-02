import { StyleSheet } from 'react-native'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { Key } from '@/types/models/Account'

import SSKeyExport from './SSKeyExport'
import SSText from './SSText'

type SSDescriptorExportProps = {
  creationType: Key['creationType']
  descriptor: string
  isLoading: boolean
  keyName: string
  scriptVersion: Key['scriptVersion']
  onCancel: () => void
  onDownload: () => void
}

function SSDescriptorExport({
  creationType,
  descriptor,
  isLoading,
  keyName,
  scriptVersion,
  onCancel,
  onDownload
}: SSDescriptorExportProps) {
  return (
    <SSKeyExport
      content={descriptor}
      isLoading={isLoading}
      title={t('account.descriptor.title')}
      onCancel={onCancel}
      onDownload={onDownload}
    >
      <SSVStack gap="sm" style={styles.keyInfo}>
        <SSText center color="muted">
          {keyName}
        </SSText>
        <SSText center color="muted" size="sm">
          {t('account.descriptor.creationType', { type: creationType ?? '' })}
        </SSText>
        <SSText center color="muted" size="sm">
          {t('account.descriptor.scriptVersion', {
            version: scriptVersion ?? ''
          })}
        </SSText>
      </SSVStack>
    </SSKeyExport>
  )
}

const styles = StyleSheet.create({
  keyInfo: {
    marginBottom: 20
  }
})

export default SSDescriptorExport
