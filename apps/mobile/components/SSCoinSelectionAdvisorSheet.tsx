import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types'
import type { RefObject } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import SSBottomSheet from '@/components/SSBottomSheet'
import SSText from '@/components/SSText'
import type { ApplyPlanInput } from '@/hooks/useCoinSelectionAdvice'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'
import { formatNumber } from '@/utils/format'
import type {
  CoinSelectionAdvice,
  CoinSelectionPlan
} from '@/utils/privacy/coin-selection'
import { effectiveFeeRate } from '@/utils/privacy/coin-selection'

type SSCoinSelectionAdvisorSheetProps = {
  advice: CoinSelectionAdvice
  sheetRef: RefObject<BottomSheetMethods | null>
  onSelectPlan: (selected: ApplyPlanInput) => void
}

export default function SSCoinSelectionAdvisorSheet({
  advice,
  onSelectPlan,
  sheetRef
}: SSCoinSelectionAdvisorSheetProps) {
  return (
    <SSBottomSheet ref={sheetRef} title={t('privacy.advisor.title')}>
      <SSVStack gap="md">
        <SSText color="muted" size="sm">
          {t('privacy.advisor.disclaimer')}
        </SSText>
        <AdviceBody advice={advice} onSelectPlan={onSelectPlan} />
      </SSVStack>
    </SSBottomSheet>
  )
}

function AdviceBody({
  advice,
  onSelectPlan
}: {
  advice: CoinSelectionAdvice
  onSelectPlan: (selected: ApplyPlanInput) => void
}) {
  if (advice.kind === 'invalid') {
    return <SSText size="sm">{t('privacy.advisor.invalid')}</SSText>
  }
  if (advice.kind === 'insufficient') {
    return (
      <SSText size="sm">
        {t('privacy.advisor.insufficient', {
          shortfall: formatNumber(advice.shortfall)
        })}
      </SSText>
    )
  }

  return (
    <SSVStack gap="sm">
      {advice.plans.map((plan, index) => (
        <PlanRow
          key={planKey(plan)}
          index={index}
          plan={plan}
          onSelectPlan={onSelectPlan}
        />
      ))}
    </SSVStack>
  )
}

function planKey(plan: CoinSelectionPlan) {
  return plan.selected
    .map((coin) => `${coin.utxo.txid}:${coin.utxo.vout}`)
    .join('|')
}

function PlanRow({
  index,
  plan,
  onSelectPlan
}: {
  index: number
  plan: CoinSelectionPlan
  onSelectPlan: (selected: ApplyPlanInput) => void
}) {
  const isBest = index === 0

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelectPlan(plan.selected)}
      style={[styles.plan, isBest && styles.planBest]}
    >
      <SSHStack justifyBetween>
        <SSText size="sm">
          {t(`privacy.advisor.strategy.${plan.strategy}`)}
        </SSText>
        {isBest && (
          <SSText size="sm" style={styles.bestTag}>
            {t('privacy.advisor.best')}
          </SSText>
        )}
      </SSHStack>
      <SSText color="muted" size="xs">
        {t('privacy.advisor.planRow', {
          change: formatNumber(plan.change),
          fee: formatNumber(plan.fee),
          inputs: plan.selected.length,
          rate: effectiveFeeRate(plan)
        })}
      </SSText>
      {plan.warnings.length > 0 && (
        <View style={styles.warnings}>
          {plan.warnings.map((warning) => (
            <SSText color="muted" key={warning.id} size="xs">
              {t(`privacy.advisor.warning.${warning.id}`, {
                count: warning.count
              })}
            </SSText>
          ))}
        </View>
      )}
      <SSText color="muted" size="xs">
        {t('privacy.advisor.tapToUse')}
      </SSText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bestTag: {
    color: Colors.success
  },
  plan: {
    borderColor: Colors.gray[800],
    borderRadius: 5,
    borderWidth: 1,
    gap: 4,
    padding: 10
  },
  planBest: {
    borderColor: Colors.success
  },
  warnings: {
    gap: 2
  }
})
