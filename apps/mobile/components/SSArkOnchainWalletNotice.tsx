import { StyleSheet } from 'react-native'

import SSText from '@/components/SSText'
import { t } from '@/locales'
import { Colors } from '@/styles'
import type { ArkOnchainWalletConflict } from '@/utils/arkOnchainWallet'

const NOTICE_KEYS = {
  locked: 'ark.onchain.lockedAccountNotice',
  sharedSeed: 'ark.onchain.sharedSeedNotice'
} as const

type SSArkOnchainWalletNoticeProps = {
  conflict: ArkOnchainWalletConflict | undefined
}

function SSArkOnchainWalletNotice({ conflict }: SSArkOnchainWalletNoticeProps) {
  if (!conflict) {
    return null
  }
  return (
    <SSText size="xs" style={styles.notice}>
      {t(NOTICE_KEYS[conflict.reason], { name: conflict.accountName })}
    </SSText>
  )
}

const styles = StyleSheet.create({
  notice: {
    color: Colors.warning
  }
})

export default SSArkOnchainWalletNotice
