import { t } from '@/locales'

import SSModal from './SSModal'
import SSText from './SSText'

type SSWeakEntropyModalProps = {
  visible: boolean
  onConfirm: () => void
  onClose: () => void
}

function SSWeakEntropyModal({
  visible,
  onConfirm,
  onClose
}: SSWeakEntropyModalProps) {
  return (
    <SSModal
      visible={visible}
      fullOpacity
      title={t('account.entropy.weakInputTitle')}
      confirmLabel={t('account.entropy.continueAnyway')}
      confirmVariant="danger"
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <SSText center color="muted">
        {t('account.entropy.weakInputUnmixed')}
      </SSText>
    </SSModal>
  )
}

export default SSWeakEntropyModal
