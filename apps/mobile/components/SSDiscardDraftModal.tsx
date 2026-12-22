import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'

type SSDiscardDraftModalProps = {
  visible: boolean
  draftSigned: boolean
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

function SSDiscardDraftModal({
  visible,
  draftSigned,
  confirmLabel,
  onConfirm,
  onCancel
}: SSDiscardDraftModalProps) {
  return (
    <SSModal
      visible={visible}
      title={t('transaction.draftWarningTitle')}
      confirmLabel={confirmLabel}
      confirmVariant="danger"
      onConfirm={onConfirm}
      onClose={onCancel}
    >
      <SSVStack gap="sm">
        <SSText size="sm" color="muted" center>
          {t('transaction.draftWarning')}
        </SSText>
        {draftSigned ? (
          <SSText size="sm" color="muted" center>
            {t('transaction.draftWarningSigned')}
          </SSText>
        ) : null}
      </SSVStack>
    </SSModal>
  )
}

export default SSDiscardDraftModal
