import { Canvas, Group } from '@shopify/react-native-skia'
import { sankey } from 'd3-sankey'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated from 'react-native-reanimated'

import SSButton from '@/components/SSButton'
import SSLoader from '@/components/SSLoader'
import SSText from '@/components/SSText'
import {
  BLOCK_WIDTH,
  LINK_MAX_WIDTH,
  NODE_WIDTH,
  SANKEY_DIAGRAM_NODE_PADDING_PX,
  SANKEY_EQUAL_ROW_MIN_SLOT_PX
} from '@/constants/sankey'
import { useGestures } from '@/hooks/useGestures'
import { useInputTransactions } from '@/hooks/useInputTransactions'
import { useNodesAndLinks } from '@/hooks/useNodesAndLinks'
import type { TxNode } from '@/hooks/useNodesAndLinks'
import { t } from '@/locales'
import { Layout } from '@/styles'
import type { Output } from '@/types/models/Output'
import type { Utxo } from '@/types/models/Utxo'
import { equalizeSankeyColumnsByDepthH } from '@/utils/equalizeSankeyColumnLayout'
import { buildSankeyRibbonPlan } from '@/utils/sankeyFlowWidths'
import {
  computeSankeyHistoryInitialXTranslation,
  computeSankeyHistoryLayoutMetrics
} from '@/utils/sankeyHistoryLayout'
import { layoutSankeyGraph } from '@/utils/sankeyLayout'
import { getSankeyLinkEndId } from '@/utils/sankeyLinkEnd'

import SSPressable from './SSPressable'
import SSSankeyLinks from './SSSankeyLinks'
import SSSankeyNodes from './SSSankeyNodes'

type SSMultipleSankeyDiagramProps = {
  onPressInput?: (outpoint: string) => void
  onPressOutput?: (localId?: string) => void
  currentOutputLocalId?: string
  inputs: Map<string, Utxo>
  outputs: Output[]
  feeRate: number
  /** Confirmed fee override (explorer history); skips feeRate × estimated vsize. */
  minerFeeSats?: number
  elevatedFeeRateHighlight?: boolean
  ownAddresses?: Set<string> // NEW: prop for own addresses
  /** Explorer: false so history tip outputs are not wallet-spend red. */
  walletSpendColors?: boolean
  txLabelsById?: Map<string, string> | Record<string, string>
  outpointLabelsByRef?: Map<string, string> | Record<string, string>
  overlayHeaderHeight?: number
}

function SSMultipleSankeyDiagram({
  onPressInput,
  onPressOutput,
  currentOutputLocalId,
  inputs,
  outputs,
  feeRate,
  minerFeeSats,
  elevatedFeeRateHighlight = false,
  ownAddresses,
  walletSpendColors = true,
  txLabelsById,
  outpointLabelsByRef,
  overlayHeaderHeight
}: SSMultipleSankeyDiagramProps) {
  const DEEP_LEVEL = 2 // how deep the tx history
  const { error, fetchInputTransactions, loading, transactions } =
    useInputTransactions(inputs, DEEP_LEVEL)

  const { nodes: sankeyNodes, links: sankeyLinks } = useNodesAndLinks({
    elevatedFeeRateHighlight,
    feeRate,
    inputs,
    minerFeeSats,
    outpointLabelsByRef,
    outputs,
    ownAddresses,
    transactions,
    txLabelsById,
    walletSpendColors
  })

  const topHeaderHeight = useHeaderHeight()
  const { width: winW, height: winH } = useWindowDimensions()
  const graphWidth = Math.max(1, winW)
  const graphHeight = Math.max(1, winH - topHeaderHeight)

  const layoutMetrics = useMemo(
    () =>
      computeSankeyHistoryLayoutMetrics({
        nodes: sankeyNodes,
        overlayHeaderHeight,
        viewportHeight: graphHeight,
        viewportWidth: graphWidth
      }),
    [graphHeight, graphWidth, overlayHeaderHeight, sankeyNodes]
  )

  const { extentBottom, extentLeft, extentRight, extentTop, maxDepthH } =
    layoutMetrics

  const sankeyGenerator = useMemo(() => {
    const gen = sankey<TxNode, object>()
      .nodeWidth(NODE_WIDTH)
      .nodePadding(SANKEY_DIAGRAM_NODE_PADDING_PX)
      .extent([
        [extentLeft, extentTop],
        [extentRight, extentBottom]
      ])
      .nodeId((node) => node.id)
    gen.nodeAlign((node) => node.depthH)
    return gen
  }, [extentBottom, extentLeft, extentRight, extentTop])

  const { layoutFailed, links, nodes } = useMemo(() => {
    try {
      const layout = layoutSankeyGraph(sankeyGenerator, {
        links: sankeyLinks,
        nodes: sankeyNodes
      })
      equalizeSankeyColumnsByDepthH(
        layout.nodes,
        extentTop,
        extentBottom,
        SANKEY_DIAGRAM_NODE_PADDING_PX,
        SANKEY_EQUAL_ROW_MIN_SLOT_PX
      )
      return {
        layoutFailed: false,
        links: layout.links,
        nodes: layout.nodes
      }
    } catch {
      return { layoutFailed: true, links: [], nodes: [] }
    }
  }, [extentBottom, extentTop, sankeyGenerator, sankeyNodes, sankeyLinks])

  const transformedLinks = useMemo(
    () =>
      links.map((link) => ({
        source: getSankeyLinkEndId(link.source),
        target: getSankeyLinkEndId(link.target),
        value: link.value
      })),
    [links]
  )

  const ribbonPlan = buildSankeyRibbonPlan(
    nodes.map((node) => ({
      id: node.id,
      type: node.type,
      value: node.value
    })),
    transformedLinks
  )

  const initialXTranslation = useMemo(
    () =>
      computeSankeyHistoryInitialXTranslation({
        maxDepthH,
        nodes,
        viewportWidth: graphWidth
      }),
    [graphWidth, maxDepthH, nodes]
  )

  const chartCenter = useMemo(
    () => ({ x: graphWidth / 2, y: graphHeight / 2 }),
    [graphHeight, graphWidth]
  )

  const { animatedStyle, gestures, transform } = useGestures({
    center: chartCenter,
    height: graphHeight,
    initialTranslation: {
      x: initialXTranslation,
      y: 0
    },
    isDoubleTapEnabled: true,
    maxPanPointers: Platform.OS === 'ios' ? 2 : 1,
    maxScale: 20,
    minPanPointers: 1,
    minScale: 0.2,
    shouldResetOnInteractionEnd: false,
    width: graphWidth
  })

  const nodeStyles = useMemo(
    () =>
      nodes.map((node) => {
        const isBlock = node.type === 'block'
        const blockNodeHeight =
          isBlock && node.ioData?.txSize ? (node.ioData?.txSize ?? 0) * 0.1 : 0
        const safeX0 = Number.isNaN(node.x0) ? 0 : (node.x0 ?? 0)
        const safeY0 = Number.isNaN(node.y0) ? 0 : (node.y0 ?? 0)
        const safeY1 = Number.isNaN(node.y1) ? 0 : (node.y1 ?? 0)
        const slotHeight = Math.max(0, safeY1 - safeY0)

        return {
          height: isBlock
            ? Math.max(blockNodeHeight, LINK_MAX_WIDTH)
            : Math.max(slotHeight, 1),
          localId: node.localId,
          width: isBlock ? BLOCK_WIDTH : NODE_WIDTH,
          x: isBlock ? safeX0 + (NODE_WIDTH - BLOCK_WIDTH) / 2 : safeX0,
          y: safeY0
        }
      }),
    [nodes]
  )

  const centeredMessage = (children: ReactNode) => (
    <View
      style={{
        alignItems: 'center',
        flex: 1,
        justifyContent: 'center',
        minHeight: graphHeight,
        paddingHorizontal: Layout.mainContainer.paddingHorizontal
      }}
    >
      {children}
    </View>
  )

  if (inputs.size === 0) {
    return null
  }

  if (error && !loading) {
    return centeredMessage(
      <>
        <SSText
          color="muted"
          style={{
            marginBottom: Layout.vStack.gap.md,
            textAlign: 'center'
          }}
        >
          {t('transaction.historyDiagram.error')}
        </SSText>
        <SSButton
          label={t('transaction.historyDiagram.retry')}
          onPress={() => {
            void fetchInputTransactions()
          }}
          variant="outline"
        />
      </>
    )
  }

  if (loading && transactions.size === 0) {
    return centeredMessage(
      <>
        <SSLoader size={80} />
        <SSText color="muted" style={{ marginTop: Layout.vStack.gap.md }}>
          {t('transaction.historyDiagram.loading')}
        </SSText>
      </>
    )
  }

  if (!loading && !error && transactions.size === 0) {
    return centeredMessage(
      <>
        <SSText
          color="muted"
          style={{
            marginBottom: Layout.vStack.gap.md,
            textAlign: 'center'
          }}
        >
          {t('transaction.historyDiagram.empty')}
        </SSText>
        <SSButton
          label={t('transaction.historyDiagram.retry')}
          onPress={() => {
            void fetchInputTransactions()
          }}
          variant="outline"
        />
      </>
    )
  }

  const cannotDrawDiagram =
    !loading &&
    !error &&
    transactions.size > 0 &&
    (layoutFailed ||
      !nodes?.length ||
      !links?.length ||
      !transformedLinks.length)

  if (cannotDrawDiagram) {
    return centeredMessage(
      <>
        <SSText
          color="muted"
          style={{
            marginBottom: Layout.vStack.gap.md,
            textAlign: 'center'
          }}
        >
          {t('transaction.historyDiagram.layoutError')}
        </SSText>
        <SSButton
          label={t('transaction.historyDiagram.retry')}
          onPress={() => {
            void fetchInputTransactions()
          }}
          variant="outline"
        />
      </>
    )
  }

  return (
    <View style={{ flex: 1 }}>
      <View>
        <Canvas
          style={{ height: graphHeight, width: graphWidth }}
          pointerEvents="box-none"
        >
          <Group transform={transform} origin={chartCenter}>
            <SSSankeyLinks
              links={transformedLinks}
              nodes={nodes}
              ribbonPlan={ribbonPlan}
              sankeyGenerator={sankeyGenerator}
              BLOCK_WIDTH={BLOCK_WIDTH}
            />
            <SSSankeyNodes
              nodes={nodes}
              ribbonPlan={ribbonPlan}
              sankeyGenerator={sankeyGenerator}
              selectedOutputNode={currentOutputLocalId}
            />
          </Group>
        </Canvas>
      </View>
      <GestureDetector gesture={gestures}>
        <View style={styles.gestureContainer}>
          <Animated.View
            style={[
              styles.sankeyOverlay,
              { height: graphHeight, width: graphWidth },
              animatedStyle
            ]}
          >
            {nodeStyles.map((style, index) => {
              const node = nodes[index]
              const { inputOutpoint } = node

              return (
                <SSPressable
                  key={style.localId ?? inputOutpoint ?? index}
                  style={[
                    styles.node,
                    {
                      height: style.height,
                      left: style.x,
                      position: 'absolute',
                      top: style.y,
                      width: style.width
                    }
                  ]}
                  onPress={
                    inputOutpoint && onPressInput
                      ? () => onPressInput(inputOutpoint)
                      : node.depthH === maxDepthH && onPressOutput
                        ? () => onPressOutput(style.localId)
                        : undefined
                  }
                />
              )
            })}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  gestureContainer: {
    bottom: 0,
    flex: 1,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  iconContainer: {
    padding: 5,
    position: 'absolute',
    right: 5,
    top: 5
  },
  node: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    height: '100%',
    width: '100%'
  },
  sankeyOverlay: {
    position: 'relative'
  }
})

export default SSMultipleSankeyDiagram
