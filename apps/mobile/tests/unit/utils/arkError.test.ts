import { t } from '@/locales'
import {
  ArkSeedInUseError,
  getArkWalletLoadErrorMessage
} from '@/utils/arkError'

describe('getArkWalletLoadErrorMessage', () => {
  it('tells the user why a wallet on a seed in use stays closed', () => {
    expect(getArkWalletLoadErrorMessage(new ArkSeedInUseError())).toBe(
      t('ark.error.seedInUse')
    )
  })

  it('names the wallet that runs on the shared seed', () => {
    expect(getArkWalletLoadErrorMessage(new ArkSeedInUseError('Berlin'))).toBe(
      t('ark.error.seedInUseBy', { name: 'Berlin' })
    )
  })

  it('keeps other load errors generic', () => {
    expect(getArkWalletLoadErrorMessage(new Error('esplora timeout'))).toBe(
      t('ark.error.walletLoad')
    )
  })
})
