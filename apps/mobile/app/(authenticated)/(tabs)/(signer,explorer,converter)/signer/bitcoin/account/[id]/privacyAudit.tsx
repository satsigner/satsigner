import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import SSButton from '@/components/SSButton'
import SSPrivacyFindingList from '@/components/SSPrivacyFindingList'
import SSText from '@/components/SSText'
import { useAccountPrivacyAudit } from '@/hooks/useAccountPrivacyAudit'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { formatNumber } from '@/utils/format'
import type { Grade } from '@/utils/privacy/types'
import { COIN_CLASSES } from '@/utils/privacy/wallet/wallet-behavior'
import type { CoinClass } from '@/utils/privacy/wallet/wallet-behavior'

const GRADE_COLOR: Record<Grade, string> = {
  'A+': Colors.success,
  B: Colors.success,
  C: Colors.warning,
  D: Colors.error,
  F: Colors.error
}

export default function AccountPrivacyAuditPage() {
  const router = useRouter()
  const { id } = useLocalSearchParams<AccountSearchParams>()
  const account = useAccountsStore((state) =>
    state.accounts.find((item) => item.id === id)
  )
  const audit = useAccountPrivacyAudit(account)

  if (!account || !id) {
    return <Redirect href="/" />
  }

  const result = audit.data

  return (
    <SSMainLayout>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('privacy.audit.title')}</SSText>
          )
        }}
      />
      <SSScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <SSVStack gap="lg">
          <SSText center color="muted" size="sm">
            {t('privacy.audit.helper')}
          </SSText>
          {result && <ScoreCard grade={result.grade} score={result.score} />}
          {result && <WalletStats result={result} />}
          {result && <OriginBreakdown origins={result.utxoOrigins} />}
          {result && <ClusterSummary result={result} />}
          {result && (
            <SSVStack gap="sm">
              <SSText color="muted" size="sm" uppercase>
                {t('privacy.audit.findings')}
              </SSText>
              <SSPrivacyFindingList findings={result.findings} />
            </SSVStack>
          )}
          <SSButton
            label={t('common.back')}
            variant="outline"
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSScrollView>
    </SSMainLayout>
  )
}

type AuditResult = NonNullable<
  ReturnType<typeof useAccountPrivacyAudit>['data']
>

function ScoreCard({ grade, score }: { grade: Grade; score: number }) {
  return (
    <SSVStack gap="xs" style={styles.card}>
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.audit.score')}
      </SSText>
      <SSHStack gap="sm">
        <View
          style={[styles.gradeDot, { backgroundColor: GRADE_COLOR[grade] }]}
        />
        <SSText size="2xl">{grade}</SSText>
        <SSText color="muted">{t('privacy.badge.score', { score })}</SSText>
      </SSHStack>
    </SSVStack>
  )
}

function WalletStats({ result }: { result: AuditResult }) {
  const rows = [
    {
      label: t('privacy.audit.activeAddresses'),
      value: formatNumber(result.activeAddresses)
    },
    {
      label: t('privacy.audit.reusedAddresses'),
      value: formatNumber(result.reusedAddresses)
    },
    {
      label: t('privacy.audit.transactions'),
      value: formatNumber(result.totalTxs)
    },
    {
      label: t('privacy.audit.utxos'),
      value: formatNumber(result.totalUtxos)
    },
    {
      label: t('privacy.audit.dustUtxos'),
      value: formatNumber(result.dustUtxos)
    }
  ]

  return (
    <SSVStack gap="xs" style={styles.card}>
      {rows.map((row) => (
        <SSHStack key={row.label} justifyBetween>
          <SSText color="muted">{row.label}</SSText>
          <SSText>{row.value}</SSText>
        </SSHStack>
      ))}
    </SSVStack>
  )
}

function OriginBreakdown({ origins }: { origins: AuditResult['utxoOrigins'] }) {
  const rows = COIN_CLASSES.filter(
    (origin) => origins[origin].count > 0
  ) as CoinClass[]

  if (rows.length === 0) {
    return null
  }

  return (
    <SSVStack gap="xs" style={styles.card}>
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.audit.origins')}
      </SSText>
      {rows.map((origin) => (
        <SSHStack key={origin} justifyBetween>
          <SSText color="muted">{t(`privacy.audit.origin.${origin}`)}</SSText>
          <SSText>
            {t('privacy.audit.originRow', {
              count: origins[origin].count,
              sats: formatNumber(origins[origin].sats)
            })}
          </SSText>
        </SSHStack>
      ))}
    </SSVStack>
  )
}

function ClusterSummary({ result }: { result: AuditResult }) {
  const certain = new Set(
    result.infos.flatMap((info) =>
      info.utxos.map((utxo) => result.clusters.of(utxo.txid, utxo.vout))
    )
  )
  const linking = result.clusters.linking.size

  return (
    <SSVStack gap="xs" style={styles.card}>
      <SSText color="muted" size="sm" uppercase>
        {t('privacy.audit.clusters')}
      </SSText>
      <SSHStack justifyBetween>
        <SSText color="muted">{t('privacy.audit.certainClusters')}</SSText>
        <SSText>{formatNumber(certain.size)}</SSText>
      </SSHStack>
      <SSHStack justifyBetween>
        <SSText color="muted">{t('privacy.audit.linkingSpends')}</SSText>
        <SSText>{formatNumber(linking)}</SSText>
      </SSHStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  card: {
    borderColor: Colors.gray[800],
    borderRadius: 5,
    borderWidth: 1,
    padding: 12
  },
  gradeDot: {
    borderRadius: 6,
    height: 12,
    width: 12
  },
  scroll: {
    paddingBottom: 32
  }
})
