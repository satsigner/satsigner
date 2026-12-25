import { StyleSheet } from 'react-native'

import SSCheckbox from '@/components/SSCheckbox'
import SSModal from '@/components/SSModal'
import { NETWORK_LOG_FIELDS } from '@/constants/networkLog'
import SSScrollView from '@/layouts/SSScrollView'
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
    <SSModal
      fullOpacity
      label={t('common.close')}
      onClose={onClose}
      title={t('settings.developer.network.fields')}
      visible={visible}
    >
      <SSScrollView style={styles.scroll}>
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
      </SSScrollView>
    </SSModal>
  )
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'stretch' }
})

export default SSNetworkLogFieldsModal
