import { Alert, Linking } from 'react-native'
import { toast } from 'sonner-native'

import { t } from '@/locales'
import { isSafeHttpUrl } from '@/utils/url'

async function openExternalUrl(url: string) {
  if (!isSafeHttpUrl(url)) {
    return
  }
  try {
    await Linking.openURL(url)
  } catch {
    toast.error(t('common.openLinkFailed'))
  }
}

function confirmOpenExternalUrl(url: string) {
  if (!isSafeHttpUrl(url)) {
    return
  }
  Alert.alert(
    t('common.externalLinkWarningTitle'),
    t('common.externalLinkWarningMessage', { url }),
    [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: () => void openExternalUrl(url), text: t('common.open') }
    ]
  )
}

export { confirmOpenExternalUrl, openExternalUrl }
