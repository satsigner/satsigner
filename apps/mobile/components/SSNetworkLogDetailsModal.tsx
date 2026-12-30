import { StyleSheet } from 'react-native'

import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'
import { getNetworkLogDetails } from '@/utils/networkLog/details'
import type { NetworkLogDetail } from '@/utils/networkLog/details'

type SSNetworkLogDetailsModalProps = {
  entry: NetworkLogEntry | null
  onClose: () => void
}

function SSNetworkLogDetail({
  explanation,
  label,
  value
}: Omit<NetworkLogDetail, 'key'>) {
  return (
    <SSVStack gap="xxs">
      <SSText>
        <SSText color="muted">{label}: </SSText>
        {value}
      </SSText>
      {explanation ? (
        <SSText color="muted" size="sm">
          {explanation}
        </SSText>
      ) : null}
    </SSVStack>
  )
}

function SSNetworkLogDetailsModal({
  entry,
  onClose
}: SSNetworkLogDetailsModalProps) {
  const details = entry ? getNetworkLogDetails(entry) : []
  return (
    <SSModal
      label={t('common.close')}
      onClose={onClose}
      title={t('settings.developer.network.detail.title')}
      visible={entry !== null}
    >
      <SSScrollView style={styles.scroll}>
        <SSVStack>
          {details.map(({ key, ...detail }) =>
            key === 'endpoint' ? (
              <SSClipboardCopy key={key} text={detail.value}>
                <SSNetworkLogDetail {...detail} />
              </SSClipboardCopy>
            ) : (
              <SSNetworkLogDetail key={key} {...detail} />
            )
          )}
        </SSVStack>
      </SSScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'stretch' }
})

export default SSNetworkLogDetailsModal
