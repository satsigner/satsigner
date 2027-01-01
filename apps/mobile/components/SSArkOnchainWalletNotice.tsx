import SSNotice from '@/components/SSNotice'
import { t } from '@/locales'
import type { ArkOnchainWalletConflict } from '@/utils/arkOnchainWallet'

const NOTICE_KEYS = {
  locked: 'ark.onchain.lockedAccountNotice',
  sharedSeed: 'ark.onchain.sharedSeedNotice'
} as const

type SSArkOnchainWalletNoticeProps = {
  conflict: ArkOnchainWalletConflict | undefined
}

export default function SSArkOnchainWalletNotice({
  conflict
}: SSArkOnchainWalletNoticeProps) {
  if (!conflict) {
    return null
  }
  return (
    <SSNotice
      message={t(NOTICE_KEYS[conflict.reason], { name: conflict.accountName })}
    />
  )
}
