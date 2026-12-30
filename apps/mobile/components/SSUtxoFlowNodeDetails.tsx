import { StyleSheet } from 'react-native'

import { UTXO_FLOW_COLORS } from '@/constants/utxoFlow'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout, Sizes } from '@/styles'
import type {
  UtxoFlowAmountPreferences,
  UtxoFlowNode
} from '@/types/models/UtxoFlow'
import { formatTxId } from '@/utils/format'
import { getUtxoFlowNodeLabel } from '@/utils/utxoFlow'

import SSAmountDisplay from './SSAmountDisplay'
import SSButton from './SSButton'
import SSText from './SSText'

type SSUtxoFlowNodeDetailsProps = UtxoFlowAmountPreferences & {
  node: UtxoFlowNode
  onOpenDetails: () => void
  onClear: () => void
}

function getNodeTitle(node: UtxoFlowNode) {
  if (node.kind === 'tx') {
    return t('utxoFlow.details.tx')
  }
  if (!node.isChange) {
    return t(`utxoFlow.details.output.${node.state}`)
  }
  if (node.state === 'external') {
    return t('utxoFlow.details.output.senderChange')
  }
  return t(`utxoFlow.details.output.change.${node.state}`)
}

function SSUtxoFlowNodeDetails({
  node,
  currencyUnit,
  privacyMode,
  useZeroPadding,
  onOpenDetails,
  onClear
}: SSUtxoFlowNodeDetailsProps) {
  const isMerge = node.kind === 'tx' && node.isMerge
  const reference =
    node.kind === 'tx'
      ? formatTxId(node.txid, 'compact')
      : `${formatTxId(node.txid, 'compact')}:${node.vout}`
  return (
    <SSVStack gap="xs" style={styles.panel}>
      <SSHStack justifyBetween>
        <SSText uppercase size="xs" color="muted">
          {getNodeTitle(node)}
        </SSText>
        <SSText size="xs" color="muted">
          {reference}
        </SSText>
      </SSHStack>
      <SSHStack gap="xs">
        <SSAmountDisplay
          privacyMode={privacyMode}
          amount={node.value}
          decimals={0}
          useZeroPadding={useZeroPadding}
          currency={currencyUnit}
          textSize="lg"
          weight="light"
          noColor
        />
      </SSHStack>
      <SSText size="sm">
        {getUtxoFlowNodeLabel(node, privacyMode) || t('utxo.noLabel')}
      </SSText>
      <SSText size="xs" color="muted">
        {`${t('utxoFlow.details.linkedSources')}: ${node.sourceTxids.size}`}
      </SSText>
      {isMerge && (
        <SSText size="xs" style={styles.warning}>
          {t('utxoFlow.details.mergeWarning')}
        </SSText>
      )}
      <SSHStack gap="sm">
        <SSButton
          label={t('utxoFlow.details.clear')}
          variant="ghost"
          style={styles.button}
          onPress={onClear}
        />
        <SSButton
          label={t(
            node.kind === 'tx'
              ? 'utxoFlow.details.openTx'
              : 'utxoFlow.details.openOutput'
          )}
          variant="outline"
          style={styles.button}
          onPress={onOpenDetails}
        />
      </SSHStack>
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  button: {
    flex: 1
  },
  panel: {
    borderColor: Colors.gray[700],
    borderRadius: Sizes.panel.borderRadius,
    borderWidth: Sizes.panel.borderWidth,
    padding: Layout.vStack.gap.sm
  },
  warning: {
    color: UTXO_FLOW_COLORS.mergeTx
  }
})

export default SSUtxoFlowNodeDetails
