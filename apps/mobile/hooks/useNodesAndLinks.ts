import { useMemo } from 'react'

import { t } from '@/locales'
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'
import { formatDate, formatRelativeTime } from '@/utils/date'
import { getFeePercentage, isHighMinerFee } from '@/utils/feeWarnings'
import { satsToFiat } from '@/utils/fiat'
import { formatAddress, formatNumber, formatTxId } from '@/utils/format'
import { resolveSankeyInputLabel } from '@/utils/sankeyInputLabel'
import {
  CHART_REMAINING_BALANCE_LOCAL_ID,
  classifyChartOutputs
} from '@/utils/stonewall'
import { estimateTransactionSize, weightToVsize } from '@/utils/transaction'
import type { MultisigSpendPolicy, TransactionSize } from '@/utils/transaction'
import { getPaidFeeRate } from '@/utils/transactionFunding'
import { getUtxoOutpoint } from '@/utils/utxo'

import type { ExtendedTransaction } from './useInputTransactions'

export type TxNode = {
  id: string
  type: string
  depthH: number
  value: number
  txId?: string
  nextTx?: string
  indexV?: number
  vout?: number
  prevout?: { txid: string; vout: number }
  inputOutpoint?: string
  localId?: string
  ioData: {
    address?: string
    label?: string
    value?: number
    fiatValue?: string
    fiatCurrency?: string
    text?: string
    isUnspent?: boolean
    /**
     * Explorer / non-wallet charts: no spend vs change coloring.
     * Red is reserved for wallet spend outputs.
     */
    isNeutralOutput?: boolean
    /** True for vin / selected-UTXO nodes (left column), not spent outputs. */
    isInput?: boolean
    /**
     * Wallet-owned input (spent our UTXO). `false` = counterparty input
     * (typical Payjoin contribute). Undefined when ownership is unknown.
     */
    isOwnInput?: boolean
    /** Previous output index (vout) for input nodes. */
    vout?: number
    /** Full previous transaction id for input outpoint navigation. */
    prevTxId?: string
    feeRate?: number
    minerFee?: number
    blockTime?: string
    blockHeight?: string
    blockRelativeTime?: string
    txSize?: number
    txId?: number | string
    vSize?: number
    higherFee?: boolean // miner fee is 10% or higher of the total transaction value
    elevatedFeeRate?: boolean // fee rate is at least 2x the recommended next-block fee
    feePercentage?: number // miner fee is 10% or higher of the total transaction value
    isFakeMix?: boolean
    isChange?: boolean
    isReceive?: boolean
    isSelfSend?: boolean // NEW: flag for self-send
    maxAllowedSats?: number
    /** OP_RETURN / witness commitment / empty script tag for chart labels. */
    specialTag?: string
  }
}

type Link = {
  source: string
  target: string
  value: number
}

type UseNodesAndLinksProps = Pick<
  DisplayPreferences,
  'btcPrice' | 'fiatCurrency' | 'fiatEnabled'
> & {
  transactions: Map<string, ExtendedTransaction>
  inputs: Map<string, Utxo>
  outputs: Output[]
  feeRate: number
  /** When set, use this confirmed fee instead of feeRate × estimated vsize. */
  minerFeeSats?: number
  /** Size of a transaction that already exists; estimated when not set. */
  knownSize?: TransactionSize
  /** Sizes the inputs of a multisig account by its policy. */
  multisig?: MultisigSpendPolicy
  elevatedFeeRateHighlight?: boolean
  ownAddresses?: Set<string>
  /**
   * Wallet send charts use spend/change coloring. Explorer history should pass
   * false so outputs stay neutral (red reserved for wallet spends).
   */
  walletSpendColors?: boolean
  /** Account-level tx labels (preferred over UTXO labels for input nodes). */
  txLabelsById?: Map<string, string> | Record<string, string>
  /** Labels keyed by `txid:vout` for the consumed UTXO. */
  outpointLabelsByRef?: Map<string, string> | Record<string, string>
}

const NO_OWN_ADDRESSES = new Set<string>()

function generateSankeyLinks(
  nodes: TxNode[],
  inputs: Map<string, Utxo>,
  outputNodesCurrentTransaction: TxNode[]
) {
  const links: Link[] = []
  const depthMap = new Map<number, TxNode[]>()

  for (const node of nodes) {
    const depth = node.depthH
    const depthNodes = depthMap.get(depth) ?? []
    depthNodes.push(node)
    depthMap.set(depth, depthNodes)
  }

  for (const node of nodes) {
    if (node.type === 'text' && node.depthH === 0) {
      // vin node in the first depth
      const nextDepthNodes = depthMap.get(node.depthH + 1) || []
      const targetBlock = nextDepthNodes.find(
        (n: TxNode) => n.type === 'block' && n.txId === node.txId
      )
      if (targetBlock) {
        links.push({
          source: node.id,
          target: targetBlock.id,
          value: node.value
        })
      }
    } else if (node.type === 'block') {
      // block node
      const nextDepthNodes = depthMap.get(node.depthH + 1) || []
      const vouts = nextDepthNodes.filter(
        (n: TxNode) => n.type === 'text' && n.txId === node.txId
      )

      for (const vout of vouts) {
        links.push({ source: node.id, target: vout.id, value: vout.value })
      }
    } else if (node.type === 'text' && node.nextTx) {
      // vout node that has connection to block
      const targetBlock = nodes.find(
        (n: TxNode) => n.type === 'block' && n.txId === node.nextTx
      )
      if (targetBlock) {
        links.push({
          source: node.id,
          target: targetBlock.id,
          value: node.value
        })
      }
    } else if (
      node.type === 'text' &&
      node.id.includes('vout') &&
      [...inputs.values()]
        .map((input) => input.value)
        .includes(node?.value ?? 0) &&
      [...inputs.values()].map((input) => input.vout).includes(node?.vout ?? 0)
    ) {
      // vout node that has input selected by users
      const targetBlock = outputNodesCurrentTransaction[0].id
      if (targetBlock) {
        links.push({
          source: node.id,
          target: targetBlock,
          value: node.value
        })
      }
    } else if (
      node.type === 'text' &&
      node.depthH !== 0 &&
      node.id.includes('vin')
    ) {
      const nextDepthNodes = depthMap.get(node.depthH + 1) || []
      const targetBlock = nextDepthNodes.find(
        (n: TxNode) => n.type === 'block' && n.txId === node.txId
      )
      if (targetBlock) {
        links.push({
          source: node.id,
          target: targetBlock.id,
          value: node.value
        })
      }
    }
  }

  for (const node of outputNodesCurrentTransaction.slice(1)) {
    links.push({
      source: outputNodesCurrentTransaction[0].id,
      target: node.id,
      value: node.value ?? 0
    })
  }
  return links
}

export const useNodesAndLinks = ({
  transactions,
  inputs,
  outputs,
  feeRate,
  minerFeeSats,
  knownSize,
  multisig,
  elevatedFeeRateHighlight = false,
  ownAddresses = NO_OWN_ADDRESSES,
  walletSpendColors = true,
  txLabelsById: accountTxLabelsById,
  outpointLabelsByRef: accountOutpointLabelsByRef,
  btcPrice,
  fiatCurrency,
  fiatEnabled
}: UseNodesAndLinksProps) => {
  const maxExistingDepth =
    transactions.size > 0
      ? Math.max(...[...transactions.values()].map((tx) => tx.depthH))
      : 0
  const outputNodesCurrentTransaction: TxNode[] = useMemo(() => {
    if (inputs.size > 0 && transactions.size > 0) {
      const blockDepth = maxExistingDepth + 2

      const { size, vsize } =
        knownSize ??
        estimateTransactionSize([...inputs.values()], outputs, { multisig })
      const minerFee =
        minerFeeSats !== undefined
          ? Math.max(0, Math.round(minerFeeSats))
          : Math.round(feeRate * vsize)
      const displayFeeRate = getPaidFeeRate({
        chosenFeeRate: feeRate,
        minerFeeSats: minerFee,
        vsize
      })

      const totalInputValue = [...inputs.values()].reduce(
        (sum, input) => sum + input.value,
        0
      )

      const totalOutputValue = outputs.reduce(
        (sum, output) => sum + output.amount,
        0
      )

      let outputNodes: TxNode[] = []

      const outputFlags = classifyChartOutputs(outputs, ownAddresses, {
        isWalletSend: walletSpendColors
      })

      outputNodes = outputs.map((output, index) => ({
        depthH: blockDepth + 1,
        id: `vout-${blockDepth + 1}-${index + 1}`,
        indexV: index,
        ioData: {
          address: formatAddress(output.to, 'compact'),
          fiatCurrency,
          fiatValue: formatNumber(
            satsToFiat(output.amount, btcPrice, fiatEnabled),
            2
          ),
          ...(walletSpendColors
            ? (outputFlags[index] ?? {
                isChange: false,
                isFakeMix: false,
                isSelfSend: false
              })
            : {
                isChange: false,
                isFakeMix: false,
                isNeutralOutput: true,
                isReceive: false,
                isSelfSend: false
              }),
          isUnspent: walletSpendColors,
          label: output.label,
          text: walletSpendColors
            ? t('transaction.build.unspent')
            : t('common.to'),
          value: output.amount
        },
        localId: output.localId,
        type: 'text',
        value: output.amount,
        vout: index
      }))

      // Confirmed explorer fees are exact — do not invent a "remaining balance"
      // arm from feeRate × estimated vsize mismatch.
      const remainingBalance =
        minerFeeSats !== undefined
          ? 0
          : totalInputValue - totalOutputValue - minerFee

      if (remainingBalance > 0) {
        outputNodes.push({
          depthH: blockDepth + 1,
          id: `vout-${blockDepth + 1}-${outputs.length + 1}`,
          indexV: outputs.length,
          ioData: {
            fiatCurrency,
            fiatValue: formatNumber(
              satsToFiat(remainingBalance, btcPrice, fiatEnabled),
              2
            ),
            isChange: true,
            isUnspent: true,
            text: t('transaction.build.unspent'),
            value: remainingBalance
          },
          localId: CHART_REMAINING_BALANCE_LOCAL_ID,
          type: 'text',
          value: remainingBalance,
          vout: outputs.length
        })
      }

      const totalOutputValueForFee = totalInputValue - minerFee

      const higherFeeForCurrentTx = isHighMinerFee({
        minerFeeSats: minerFee,
        totalOutputSats: totalOutputValueForFee
      })
      const elevatedFeeRateForCurrentTx = elevatedFeeRateHighlight

      const feePercentageForCurrentTx = getFeePercentage({
        minerFeeSats: minerFee,
        totalOutputSats: totalOutputValueForFee
      })

      if (minerFee > 0) {
        outputNodes.push({
          depthH: blockDepth + 1,
          id: `vout-${blockDepth + 1}-0`,
          indexV: outputs.length + (remainingBalance > 0 ? 1 : 0),
          ioData: {
            elevatedFeeRate: elevatedFeeRateForCurrentTx,
            feePercentage: Math.round(feePercentageForCurrentTx * 10_000) / 100,
            feeRate: displayFeeRate,
            fiatCurrency,
            fiatValue: formatNumber(
              satsToFiat(minerFee, btcPrice, fiatEnabled),
              2
            ),
            higherFee: higherFeeForCurrentTx,
            minerFee,
            text: t('transaction.build.minerFee'),
            value: minerFee
          },
          localId: 'current-minerFee',
          type: 'text',
          value: minerFee,
          vout: outputs.length + (remainingBalance > 0 ? 1 : 0)
        })
      }

      return [
        {
          depthH: blockDepth,
          id: `block-${blockDepth}-0`,
          indexV: 0,
          ioData: {
            blockHeight: '',
            blockRelativeTime: '',
            blockTime: '',
            txSize: size,
            vSize: vsize,
            value: totalOutputValue
          },
          localId: undefined,
          type: 'block',
          value: totalOutputValue
        },
        ...outputNodes
      ]
    }
    return []
  }, [
    inputs,
    transactions.size,
    maxExistingDepth,
    outputs,
    feeRate,
    minerFeeSats,
    knownSize,
    multisig,
    elevatedFeeRateHighlight,
    btcPrice,
    fiatEnabled,
    fiatCurrency,
    ownAddresses,
    walletSpendColors
  ])

  const outputAddresses = useMemo(() => {
    if (transactions.size === 0) {
      return []
    }
    return [...transactions.values()].flatMap(
      (tx) => tx.vout?.map((output) => output.address) ?? []
    )
  }, [transactions])

  const outputValues = useMemo(() => {
    if (transactions.size === 0) {
      return []
    }
    return [...transactions.values()].flatMap(
      (tx) => tx.vout?.map((output) => output.value) ?? []
    )
  }, [transactions])

  const incomingAndOutgoingVinTxId = useMemo(
    () =>
      [...transactions.values()].flatMap((tx) =>
        tx.vin.map((input) => ({
          inputTxId: input.previousOutput.txid,
          prevValue: input.value,
          txid: tx.id,
          vout: input.previousOutput.vout
        }))
      ),
    [transactions]
  )

  const txLabelsById = useMemo(() => {
    const labels = new Map<string, string>()
    if (accountTxLabelsById instanceof Map) {
      for (const [id, label] of accountTxLabelsById) {
        if (label.trim()) {
          labels.set(id, label.trim())
        }
      }
    } else if (accountTxLabelsById) {
      for (const [id, label] of Object.entries(accountTxLabelsById)) {
        if (label.trim()) {
          labels.set(id, label.trim())
        }
      }
    }
    for (const tx of transactions.values()) {
      if (tx.label?.trim() && !labels.has(tx.id)) {
        labels.set(tx.id, tx.label.trim())
      }
    }
    return labels
  }, [accountTxLabelsById, transactions])

  const previousConfirmedNodes: TxNode[] = useMemo(() => {
    if (transactions.size > 0 && inputs.size > 0) {
      const depthIndices = new Map<number, number>()
      const blockDepthIndices = new Map<number, number>()
      const previousConfirmedNodes = [...transactions.entries()].flatMap(
        ([, tx]) => {
          if (!tx.vin || !tx.vout) {
            return []
          }

          const totalInputValue = tx.vin.reduce(
            (sum, input) => sum + (input.value ?? 0),
            0
          )
          const totalOutputValue = tx.vout.reduce(
            (sum, output) => sum + (output.value ?? 0),
            0
          )

          const minerFee = totalInputValue - totalOutputValue

          const allInputNodes = tx.vin
            .filter(
              (input) =>
                !(
                  outputAddresses.includes(input.address) &&
                  outputValues.includes(input.value ?? 0)
                )
            )
            .map<TxNode>((input) => {
              const depthH = tx.depthH - 1
              const currentIndex = depthIndices.get(depthH) || 0
              depthIndices.set(depthH, currentIndex + 1)

              const node = {
                depthH,
                id: `vin-${depthH}-${currentIndex}`,
                ioData: {
                  address: formatTxId(input.previousOutput.txid, 'compact'),
                  fiatCurrency,
                  fiatValue: formatNumber(
                    satsToFiat(input.value ?? 0, btcPrice, fiatEnabled),
                    2
                  ),
                  isInput: true,
                  isSelfSend: ownAddresses.has(input.address),
                  label: resolveSankeyInputLabel(
                    input.previousOutput.txid,
                    input.previousOutput.vout,
                    txLabelsById,
                    accountOutpointLabelsByRef
                  ),
                  prevTxId: input.previousOutput.txid,
                  text: t('common.from'),
                  txId: tx.id,
                  value: input.value ?? 0,
                  vout: input.previousOutput.vout
                },
                prevout: input.previousOutput,
                txId: tx.id,
                type: 'text',
                value: input.value ?? 0,
                vout: input.previousOutput.vout
              }

              return node
            })

          const vsize = weightToVsize(tx?.weight ?? 0)
          const blockDepth = tx.depthH
          const blockIndex = blockDepthIndices.get(blockDepth) || 0
          const blockHeight = `${tx.blockHeight}`
          const blockRelativeTime = formatRelativeTime(
            tx.timestamp?.getTime() ?? 0
          )
          const blockTime = formatDate(tx.timestamp?.getTime() ?? 0)

          blockDepthIndices.set(blockDepth, blockIndex + 1)
          const blockNode = [
            {
              depthH: blockDepth,
              id: `block-${blockDepth}-${blockIndex}`,
              indexV: blockIndex,
              ioData: {
                blockHeight,
                blockRelativeTime,
                blockTime,
                txId: formatTxId(tx?.id, 'default'),
                txSize: tx.size,
                vSize: vsize
              },
              txId: tx.id,
              type: 'block',
              value: totalOutputValue
            }
          ]

          const outputNodes = tx.vout.map((output, idx) => {
            const outputDepth = tx.depthH + 1

            const nextTx =
              incomingAndOutgoingVinTxId.find(
                (vinTx) =>
                  vinTx.inputTxId === tx.id &&
                  vinTx.vout === idx &&
                  vinTx.prevValue === output.value
              )?.txid || ''

            const matchingInput = [...inputs.values()].find((input) => {
              if (input.txid !== tx.id || input.vout !== idx) {
                return false
              }
              if (
                typeof input.value === 'number' &&
                typeof output.value === 'number' &&
                input.value !== output.value
              ) {
                return false
              }
              const inputAddress = input.addressTo || ''
              const outputAddress = output.address || ''
              // Outpoint already matches; only reject when both addresses are
              // present and disagree (explorer often has one side empty).
              if (
                inputAddress &&
                outputAddress &&
                inputAddress !== outputAddress
              ) {
                return false
              }
              return true
            })

            const node = {
              depthH: outputDepth,
              id: `vout-${outputDepth}-${output.depthOrder}`,
              inputOutpoint: matchingInput
                ? getUtxoOutpoint(matchingInput)
                : undefined,
              ioData: {
                address: formatAddress(output.address, 'compact'),
                fiatCurrency,
                fiatValue: formatNumber(
                  satsToFiat(output.value ?? 0, btcPrice, fiatEnabled),
                  2
                ),
                isNeutralOutput: !walletSpendColors,
                isReceive:
                  walletSpendColors &&
                  tx.type !== 'send' &&
                  ownAddresses.has(output.address),
                isSelfSend:
                  walletSpendColors &&
                  tx.type === 'send' &&
                  ownAddresses.has(output.address),
                label: matchingInput?.label ?? '',
                text: t('common.from'),
                value: output.value ?? 0
              },
              localId: undefined,
              nextTx,
              txId: tx.id,
              type: 'text',
              value: output.value ?? 0,
              vout: idx
            }
            return node
          })

          const feeNode: TxNode[] = []
          if (minerFee > 0) {
            const feeOutputDepth = tx.depthH + 1
            // Use vout length as index, similar to outputNodesCurrentTransaction fee calculation
            const feeVoutIndex = tx.vout.length
            const minerFeeRate = vsize > 0 ? minerFee / vsize : 0
            const higherFeeForPastTx = isHighMinerFee({
              minerFeeSats: minerFee,
              totalOutputSats: totalOutputValue
            })

            const feePercentageForPastTx = getFeePercentage({
              minerFeeSats: minerFee,
              totalOutputSats: totalOutputValue
            })

            feeNode.push({
              depthH: feeOutputDepth,
              id: `vout-${feeOutputDepth}-fee-${tx.id}`, // Unique ID including txId
              ioData: {
                feePercentage:
                  Math.round(feePercentageForPastTx * 10_000) / 100,
                feeRate: minerFeeRate,
                fiatCurrency,
                fiatValue: formatNumber(
                  satsToFiat(minerFee, btcPrice, fiatEnabled),
                  2
                ),
                higherFee: higherFeeForPastTx,
                minerFee,
                text: t('transaction.build.minerFee'),
                value: minerFee
              },
              localId: `past-minerFee-${tx.id}`,
              txId: tx.id,
              type: 'text',
              value: minerFee,
              vout: feeVoutIndex
            })
          }

          return [
            ...allInputNodes,
            ...blockNode,
            ...outputNodes,
            ...feeNode
          ].toSorted((a, b) => a.depthH - b.depthH)
        }
      )

      return previousConfirmedNodes
    }
    return []
  }, [
    incomingAndOutgoingVinTxId,
    inputs,
    outputAddresses,
    outputValues,
    transactions,
    btcPrice,
    fiatEnabled,
    fiatCurrency,
    ownAddresses,
    walletSpendColors,
    txLabelsById,
    accountOutpointLabelsByRef
  ])

  const nodes = [
    ...previousConfirmedNodes,
    ...outputNodesCurrentTransaction
  ].toSorted((a, b) => a.depthH - b.depthH)

  const links = useMemo(() => {
    if (nodes?.length === 0) {
      return []
    }

    return generateSankeyLinks(
      previousConfirmedNodes,
      inputs,
      outputNodesCurrentTransaction
    )
  }, [
    nodes?.length,
    previousConfirmedNodes,
    outputNodesCurrentTransaction,
    inputs
  ])
  if (transactions.size === 0) {
    return { links: [], nodes: [] }
  }
  return { links, nodes }
}
