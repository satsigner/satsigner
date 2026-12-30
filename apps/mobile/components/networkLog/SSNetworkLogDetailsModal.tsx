import SSNetworkLogModal from '@/components/networkLog/SSNetworkLogModal'
import SSClipboardCopy from '@/components/SSClipboardCopy'
import SSText from '@/components/SSText'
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
}: Pick<NetworkLogDetail, 'explanation' | 'label' | 'value'>) {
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
    <SSNetworkLogModal
      onClose={onClose}
      title={t('settings.developer.network.detail.title')}
      visible={entry !== null}
    >
      <SSVStack>
        {details.map(({ isCopyable, key, ...detail }) =>
          isCopyable ? (
            <SSClipboardCopy key={key} text={detail.value}>
              <SSNetworkLogDetail {...detail} />
            </SSClipboardCopy>
          ) : (
            <SSNetworkLogDetail key={key} {...detail} />
          )
        )}
      </SSVStack>
    </SSNetworkLogModal>
  )
}

export default SSNetworkLogDetailsModal
