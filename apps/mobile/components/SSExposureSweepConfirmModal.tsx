import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import { PRIVACY_MASK } from '@/constants/privacy'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import type { ExposureSweepConfirmation } from '@/utils/exposureSweep'

type SSExposureSweepConfirmModalProps = {
  confirmation?: ExposureSweepConfirmation
  privacyMode: boolean
  onConfirm: () => void
  onCancel: () => void
}

function SSExposureSweepConfirmModal({
  confirmation,
  privacyMode,
  onConfirm,
  onCancel
}: SSExposureSweepConfirmModalProps) {
  const labels = confirmation?.labels ?? []
  const consolidatesLabels = labels.length > 1

  return (
    <SSModal
      visible={confirmation !== undefined}
      title={
        consolidatesLabels
          ? t('address.exposure.privacyWarningTitle')
          : t('address.exposure.draftWarningTitle')
      }
      confirmLabel={
        consolidatesLabels
          ? t('address.exposure.privacyWarningConfirm')
          : t('common.continue')
      }
      onConfirm={onConfirm}
      onClose={onCancel}
    >
      <SSVStack gap="sm">
        {consolidatesLabels ? (
          <SSText size="sm" color="muted">
            {t('address.exposure.privacyWarningBody', {
              count: labels.length,
              labels: privacyMode ? PRIVACY_MASK : labels.join(', ')
            })}
          </SSText>
        ) : null}
        {confirmation?.discardsDraft ? (
          <SSText size="sm" color="muted">
            {t('address.exposure.draftWarning')}
          </SSText>
        ) : null}
      </SSVStack>
    </SSModal>
  )
}

export default SSExposureSweepConfirmModal
