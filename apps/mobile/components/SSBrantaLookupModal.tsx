import { useSyncExternalStore } from 'react'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import {
  answerBrantaLookup,
  brantaLookupGateOpen,
  subscribeBrantaLookupGate
} from '@/utils/brantaLookupGate'

import SSButton from './SSButton'
import SSModal from './SSModal'
import SSText from './SSText'

function cancelLookup() {
  answerBrantaLookup(false)
}

function allowLookupOnce() {
  answerBrantaLookup(true)
}

function allowLookupWithoutWarning() {
  useSettingsStore.getState().setBrantaLookupWarningDismissed(true)
  answerBrantaLookup(true)
}

type SSBrantaLookupModalProps = {
  onPreviewClose?: () => void
  previewVisible?: boolean
}

function SSBrantaLookupModal({
  onPreviewClose,
  previewVisible
}: SSBrantaLookupModalProps = {}) {
  const gateOpen = useSyncExternalStore(
    subscribeBrantaLookupGate,
    brantaLookupGateOpen,
    brantaLookupGateOpen
  )
  const isPreview = previewVisible !== undefined
  const open = isPreview ? previewVisible : gateOpen

  function handleCancel() {
    if (isPreview) {
      onPreviewClose?.()
      return
    }
    cancelLookup()
  }

  function handleAllowOnce() {
    if (isPreview) {
      onPreviewClose?.()
      return
    }
    allowLookupOnce()
  }

  function handleAllowAlways() {
    if (isPreview) {
      onPreviewClose?.()
      return
    }
    allowLookupWithoutWarning()
  }

  return (
    <SSModal visible={open} showLabel={false} onClose={handleCancel}>
      <SSVStack gap="md">
        <SSText uppercase weight="medium">
          {t('settings.branta.lookupTitle')}
        </SSText>
        <SSText color="muted">{t('settings.branta.lookupWarning')}</SSText>
        <SSButton
          label={t('settings.branta.lookupCancel')}
          variant="ghost"
          onPress={handleCancel}
        />
        <SSButton
          label={t('settings.branta.lookupOk')}
          variant="outline"
          onPress={handleAllowOnce}
        />
        <SSButton
          label={t('settings.branta.lookupAlways')}
          variant="outline"
          onPress={handleAllowAlways}
        />
      </SSVStack>
    </SSModal>
  )
}

export default SSBrantaLookupModal
