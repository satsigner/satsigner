import { useState } from 'react'
import { StyleSheet } from 'react-native'

import { SSBrantaLogoConsentModal } from '@/components/SSBrantaLogo'
import SSBrantaLookupModal from '@/components/SSBrantaLookupModal'
import SSBrantaLookupNotice from '@/components/SSBrantaLookupNotice'
import SSBrantaPayee from '@/components/SSBrantaPayee'
import SSButton from '@/components/SSButton'
import SSDesignSection from '@/components/SSDesignSection'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import SSTransactionCard from '@/components/SSTransactionCard'
import {
  DESIGN_SAMPLE_BLOCK_HEIGHT,
  DESIGN_SAMPLE_TRANSACTIONS
} from '@/constants/designSystem'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { tn as _tn } from '@/locales'
import type { BrantaLookupNotice, BrantaPayee } from '@/types/models/Branta'
import type { Transaction } from '@/types/models/Transaction'

const tn = _tn('settings.developer.designSystem.features')

function NOOP() {
  // design preview only
}

const SAMPLE_PAYEE_FULL: BrantaPayee = {
  description: 'Bitcoin financial services and brokerage',
  logoUrl: '',
  name: 'River',
  verifyUrl: ''
}

const SAMPLE_PAYEE_NAME_ONLY: BrantaPayee = {
  description: '',
  logoUrl: '',
  name: 'Strike',
  verifyUrl: ''
}

const SAMPLE_NOTICES: { labelKey: string; notice: BrantaLookupNotice }[] = [
  { labelKey: 'brantaNoticeTampered', notice: 'tampered' },
  { labelKey: 'brantaNoticeMismatch', notice: 'mismatch' },
  { labelKey: 'brantaNoticeIncomplete', notice: 'incomplete' },
  { labelKey: 'brantaNoticeUnavailable', notice: 'unavailable' }
]

const SAMPLE_BRANTA_TRANSACTION: Transaction = {
  ...DESIGN_SAMPLE_TRANSACTIONS[2],
  branta: SAMPLE_PAYEE_FULL,
  label: ''
}

const SAMPLE_WALLET_BALANCE = 1_500_000

function SSDesignBrantaPreview() {
  const display = useDisplayPreferences()
  const [lookupModalVisible, setLookupModalVisible] = useState(false)
  const [logoModalVisible, setLogoModalVisible] = useState(false)

  function handleOpenLookupModal() {
    setLookupModalVisible(true)
  }

  function handleCloseLookupModal() {
    setLookupModalVisible(false)
  }

  function handleOpenLogoModal() {
    setLogoModalVisible(true)
  }

  function handleCloseLogoModal() {
    setLogoModalVisible(false)
  }

  return (
    <>
      <SSScrollView showsVerticalScrollIndicator={false}>
        <SSVStack gap="lg" style={styles.scrollContent}>
          <SSDesignSection title={tn('brantaPayees')}>
            <SSVStack gap="md">
              <SSVStack gap="xxs">
                <SSText size="xs" color="muted">
                  {tn('brantaPayeeFull')}
                </SSText>
                <SSBrantaPayee payee={SAMPLE_PAYEE_FULL} interactive={false} />
              </SSVStack>
              <SSVStack gap="xxs">
                <SSText size="xs" color="muted">
                  {tn('brantaPayeeNameOnly')}
                </SSText>
                <SSBrantaPayee
                  payee={SAMPLE_PAYEE_NAME_ONLY}
                  interactive={false}
                />
              </SSVStack>
            </SSVStack>
          </SSDesignSection>

          <SSSeparator />

          <SSDesignSection title={tn('brantaNotices')}>
            <SSVStack gap="md">
              {SAMPLE_NOTICES.map((item) => (
                <SSVStack key={item.notice} gap="xxs">
                  <SSText size="xs" color="muted">
                    {tn(item.labelKey)}
                  </SSText>
                  <SSBrantaLookupNotice notice={item.notice} />
                </SSVStack>
              ))}
            </SSVStack>
          </SSDesignSection>

          <SSSeparator />

          <SSDesignSection title={tn('brantaTransactionCard')}>
            <SSTransactionCard
              {...display}
              transaction={SAMPLE_BRANTA_TRANSACTION}
              blockHeight={DESIGN_SAMPLE_BLOCK_HEIGHT}
              walletBalance={SAMPLE_WALLET_BALANCE}
              expand={false}
              onPress={NOOP}
              onOpenFiatSettings={NOOP}
            />
          </SSDesignSection>

          <SSSeparator />

          <SSDesignSection title={tn('brantaModals')}>
            <SSButton
              label={tn('brantaOpenLookupModal')}
              variant="outline"
              onPress={handleOpenLookupModal}
            />
            <SSButton
              label={tn('brantaOpenLogoModal')}
              variant="outline"
              onPress={handleOpenLogoModal}
            />
          </SSDesignSection>
        </SSVStack>
      </SSScrollView>

      <SSBrantaLookupModal
        previewVisible={lookupModalVisible}
        onPreviewClose={handleCloseLookupModal}
      />
      <SSBrantaLogoConsentModal
        visible={logoModalVisible}
        onDeny={handleCloseLogoModal}
        onAllowOnce={handleCloseLogoModal}
        onAllowAlways={handleCloseLogoModal}
      />
    </>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 64
  }
})

export default SSDesignBrantaPreview
