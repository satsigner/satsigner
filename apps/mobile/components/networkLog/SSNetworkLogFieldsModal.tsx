import SSNetworkLogModal from '@/components/networkLog/SSNetworkLogModal'
import SSCheckbox from '@/components/SSCheckbox'
import { NETWORK_LOG_FIELDS } from '@/constants/networkLog'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { NetworkLogField } from '@/types/models/NetworkLog'

type SSNetworkLogFieldsModalProps = {
  onClose: () => void
  onToggle: (field: NetworkLogField) => void
  visible: boolean
  visibleFields: NetworkLogField[]
}

function SSNetworkLogFieldsModal({
  onClose,
  onToggle,
  visible,
  visibleFields
}: SSNetworkLogFieldsModalProps) {
  return (
    <SSNetworkLogModal
      fullOpacity
      onClose={onClose}
      title={t('settings.developer.network.fields')}
      visible={visible}
    >
      <SSVStack>
        {NETWORK_LOG_FIELDS.map((field) => (
          <SSCheckbox
            key={field}
            label={t(`settings.developer.network.field.${field}`)}
            onPress={() => onToggle(field)}
            selected={visibleFields.includes(field)}
          />
        ))}
      </SSVStack>
    </SSNetworkLogModal>
  )
}

export default SSNetworkLogFieldsModal
