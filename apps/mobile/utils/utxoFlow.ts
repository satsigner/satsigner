import { linkHorizontal } from 'd3-shape'

import { PRIVACY_MASK } from '@/constants/privacy'
import {
  UTXO_FLOW_BARYCENTER_MAX_NODES,
  UTXO_FLOW_BARYCENTER_SWEEPS,
  UTXO_FLOW_COLUMN_WIDTH_PX,
  UTXO_FLOW_DEFAULT_FILTERS,
  UTXO_FLOW_FILTER_AUTO_OFF_NODE_COUNT,
  UTXO_FLOW_FILTER_OPTIONS,
  UTXO_FLOW_LINK_WIDTH_MAX_PX,
  UTXO_FLOW_LINK_WIDTH_MIN_PX,
  UTXO_FLOW_NODE_RADIUS_MAX_PX,
  UTXO_FLOW_NODE_RADIUS_MIN_PX,
  UTXO_FLOW_PADDING_PX,
  UTXO_FLOW_ROW_HEIGHT_PX
} from '@/constants/utxoFlow'
import { t } from '@/locales'
import type { Transaction } from '@/types/models/Transaction'
import type {
  UtxoFlowAccount,
  UtxoFlowAmountPreferences,
  UtxoFlowEdge,
  UtxoFlowFilters,
  UtxoFlowGraph,
  UtxoFlowLayout,
  UtxoFlowLayoutEdge,
  UtxoFlowLayoutNode,
  UtxoFlowNode,
  UtxoFlowNodeLabelText,
  UtxoFlowOutputNode,
  UtxoFlowOutputState,
  UtxoFlowTxNode,
  UtxoFlowView
} from '@/types/models/UtxoFlow'
import { getAccountAddressSets } from '@/utils/address'
import { formatNumber, formatTxId, getCurrencyUnitLabel } from '@/utils/format'
import { buildOwnedOutpoints } from '@/utils/sankeyInputOwnership'
import { trimNodeLabel } from '@/utils/sankeyNodeText'
import { sortTransactions } from '@/utils/sort'
import { getUtxoOutpoint } from '@/utils/utxo'

type WalletInput = {
  outpoint: string
  parentTxid: string
}

type DfsFrame = {
  txid: string
  nextInputIndex: number
}

type LinkPoint = [number, number]

type LinkEnds = {
  source: LinkPoint
  target: LinkPoint
}

type SweepDirection = (typeof UTXO_FLOW_BARYCENTER_SWEEPS)[number]

const buildLinkPath = linkHorizontal<LinkEnds, LinkPoint>()

function getMax(values: number[]) {
  return Math.max(0, ...values)
}

function getOutpointKey(txid: string, vout: number) {
  return `${txid}:${vout}`
}

function dedupeTransactionsById(transactions: Transaction[]) {
  const byId = new Map<string, Transaction>()
  for (const transaction of transactions) {
    if (transaction.id && !byId.has(transaction.id)) {
      byId.set(transaction.id, transaction)
    }
  }
  return [...byId.values()]
}

function collectWalletInputs(
  transactions: Transaction[],
  knownTxids: ReadonlySet<string>,
  ownedOutpoints: ReadonlySet<string>
) {
  const walletInputsByTxid = new Map<string, WalletInput[]>()
  const spenderTxidByOutpoint = new Map<string, string>()
  for (const transaction of transactions) {
    const inputs: WalletInput[] = []
    for (const input of transaction.vin) {
      const parentTxid = input.previousOutput.txid
      const outpoint = getOutpointKey(parentTxid, input.previousOutput.vout)
      const isWalletInput =
        ownedOutpoints.has(outpoint) &&
        knownTxids.has(parentTxid) &&
        parentTxid !== transaction.id &&
        !spenderTxidByOutpoint.has(outpoint)
      if (!isWalletInput) {
        continue
      }
      inputs.push({ outpoint, parentTxid })
      spenderTxidByOutpoint.set(outpoint, transaction.id)
    }
    walletInputsByTxid.set(transaction.id, inputs)
  }
  return { spenderTxidByOutpoint, walletInputsByTxid }
}

/**
 * Parents before children, oldest first among siblings. An input that points
 * back into the DFS stack would close a cycle (corrupt data); it is returned
 * as a back edge so the caller can ignore it.
 */
function orderTransactionsTopologically(
  txidsByTime: string[],
  walletInputsByTxid: ReadonlyMap<string, WalletInput[]>
) {
  const order: string[] = []
  const backEdgeOutpoints = new Set<string>()
  const visitState = new Map<string, 'visiting' | 'done'>()
  for (const rootTxid of txidsByTime) {
    if (visitState.has(rootTxid)) {
      continue
    }
    const stack: DfsFrame[] = [{ nextInputIndex: 0, txid: rootTxid }]
    visitState.set(rootTxid, 'visiting')
    while (stack.length > 0) {
      const frame = stack.at(-1)
      if (!frame) {
        break
      }
      const inputs = walletInputsByTxid.get(frame.txid) ?? []
      if (frame.nextInputIndex >= inputs.length) {
        stack.pop()
        visitState.set(frame.txid, 'done')
        order.push(frame.txid)
        continue
      }
      const input = inputs[frame.nextInputIndex]
      frame.nextInputIndex += 1
      const parentState = visitState.get(input.parentTxid)
      if (parentState === 'visiting') {
        backEdgeOutpoints.add(input.outpoint)
        continue
      }
      if (parentState === 'done') {
        continue
      }
      visitState.set(input.parentTxid, 'visiting')
      stack.push({ nextInputIndex: 0, txid: input.parentTxid })
    }
  }
  return { backEdgeOutpoints, order }
}

function mergeSourceTxids(sets: ReadonlySet<string>[]) {
  const [largest] = sets.toSorted((a, b) => b.size - a.size)
  const linksNewSources = sets.some((set) =>
    [...set].some((txid) => !largest.has(txid))
  )
  if (!linksNewSources) {
    return { linksNewSources, sourceTxids: largest }
  }
  const union = new Set(largest)
  for (const set of sets) {
    for (const txid of set) {
      union.add(txid)
    }
  }
  return { linksNewSources, sourceTxids: union }
}

function getOutputState(
  isOwned: boolean,
  outpoint: string,
  spenderTxidByOutpoint: ReadonlyMap<string, string>,
  unspentOutpoints: ReadonlySet<string>
): UtxoFlowOutputState {
  if (!isOwned) {
    return 'external'
  }
  if (spenderTxidByOutpoint.has(outpoint)) {
    return 'spent'
  }
  return unspentOutpoints.has(outpoint) ? 'unspent' : 'spent'
}

function pushAdjacency(
  adjacency: Map<string, string[]>,
  fromId: string,
  toId: string
) {
  const list = adjacency.get(fromId)
  if (list) {
    list.push(toId)
    return
  }
  adjacency.set(fromId, [toId])
}

function buildUtxoFlowGraph(account: UtxoFlowAccount): UtxoFlowGraph {
  const transactions = sortTransactions(
    dedupeTransactionsById(account.transactions),
    'asc'
  )
  const txById = new Map(transactions.map((tx) => [tx.id, tx]))
  const timeRankByTxid = new Map(transactions.map((tx, rank) => [tx.id, rank]))
  const ownedOutpoints = buildOwnedOutpoints({
    addresses: account.addresses,
    transactions,
    utxos: account.utxos
  })
  const utxoByOutpoint = new Map(
    account.utxos.map((utxo) => [getUtxoOutpoint(utxo), utxo])
  )
  const unspentOutpoints = new Set(utxoByOutpoint.keys())
  const { internalAddresses } = getAccountAddressSets(account.addresses)
  const { spenderTxidByOutpoint, walletInputsByTxid } = collectWalletInputs(
    transactions,
    new Set(txById.keys()),
    ownedOutpoints
  )
  const { backEdgeOutpoints, order } = orderTransactionsTopologically(
    transactions.map((tx) => tx.id),
    walletInputsByTxid
  )
  const nodes: UtxoFlowNode[] = []
  const nodeById = new Map<string, UtxoFlowNode>()
  const edges: UtxoFlowEdge[] = []
  const parentIdsById = new Map<string, string[]>()
  const childIdsById = new Map<string, string[]>()
  const summary = {
    linkedUnspentCount: 0,
    mergeCount: 0,
    unspentCount: 0
  }

  function addEdge(sourceId: string, targetId: string, value: number) {
    edges.push({ sourceId, targetId, value })
    pushAdjacency(childIdsById, sourceId, targetId)
    pushAdjacency(parentIdsById, targetId, sourceId)
  }

  for (const txid of order) {
    const transaction = txById.get(txid)
    if (!transaction) {
      continue
    }
    const inputNodes = (walletInputsByTxid.get(txid) ?? [])
      .filter((input) => !backEdgeOutpoints.has(input.outpoint))
      .map((input) => nodeById.get(input.outpoint))
      .filter((node) => node !== undefined)
    const isSource = inputNodes.length === 0
    const hasOwnedOutput = transaction.vout.some((_, vout) =>
      ownedOutpoints.has(getOutpointKey(txid, vout))
    )
    const isReceive = !transaction.vin.some((input) =>
      ownedOutpoints.has(
        getOutpointKey(input.previousOutput.txid, input.previousOutput.vout)
      )
    )
    if (isSource && !hasOwnedOutput) {
      continue
    }
    const { linksNewSources, sourceTxids } = isSource
      ? { linksNewSources: false, sourceTxids: new Set([txid]) }
      : mergeSourceTxids(inputNodes.map((node) => node.sourceTxids))
    const depth = isSource
      ? 0
      : getMax(inputNodes.map((node) => node.depth)) + 1
    const timeRank = timeRankByTxid.get(txid) ?? 0
    const txNode: UtxoFlowTxNode = {
      depth,
      id: txid,
      isMerge: linksNewSources,
      isSource,
      kind: 'tx',
      label: transaction.label || account.labels[txid]?.label || undefined,
      sourceTxids,
      timeRank,
      timestamp: transaction.timestamp,
      txid,
      value: 0
    }
    nodes.push(txNode)
    nodeById.set(txid, txNode)
    summary.mergeCount += linksNewSources ? 1 : 0
    for (const inputNode of inputNodes) {
      addEdge(inputNode.id, txid, inputNode.value)
    }
    for (const [vout, output] of transaction.vout.entries()) {
      const outpoint = getOutpointKey(txid, vout)
      const isOwned = ownedOutpoints.has(outpoint)
      const state = getOutputState(
        isOwned,
        outpoint,
        spenderTxidByOutpoint,
        unspentOutpoints
      )
      const outputNode: UtxoFlowOutputNode = {
        address: output.address,
        depth: depth + 1,
        id: outpoint,
        isChange: isOwned
          ? output.kind === 'change' || internalAddresses.has(output.address)
          : isReceive,
        kind: 'output',
        label:
          utxoByOutpoint.get(outpoint)?.label ||
          output.label ||
          account.labels[outpoint]?.label ||
          undefined,
        sourceTxids,
        state,
        timeRank,
        txid,
        value: output.value,
        vout
      }
      txNode.value += output.value
      nodes.push(outputNode)
      nodeById.set(outpoint, outputNode)
      addEdge(txid, outpoint, output.value)
      if (state === 'unspent') {
        summary.unspentCount += 1
        summary.linkedUnspentCount += sourceTxids.size > 1 ? 1 : 0
      }
    }
  }

  return { childIdsById, edges, nodeById, nodes, parentIdsById, summary }
}

function collectReachableIds(
  startId: string,
  adjacency: ReadonlyMap<string, string[]>,
  reached: Set<string>
) {
  const queue = [startId]
  for (const id of queue) {
    for (const nextId of adjacency.get(id) ?? []) {
      if (!reached.has(nextId)) {
        reached.add(nextId)
        queue.push(nextId)
      }
    }
  }
}

function getUtxoFlowLineageIds(graph: UtxoFlowGraph, nodeId: string) {
  const lineageIds = new Set([nodeId])
  collectReachableIds(nodeId, graph.parentIdsById, lineageIds)
  collectReachableIds(nodeId, graph.childIdsById, lineageIds)
  return lineageIds
}

function isUtxoFlowFilterHeavy(key: keyof UtxoFlowFilters, nodeCount: number) {
  const autoOffNodeCount = UTXO_FLOW_FILTER_AUTO_OFF_NODE_COUNT[key]
  return autoOffNodeCount !== undefined && nodeCount > autoOffNodeCount
}

function getUtxoFlowDefaultFilters(nodeCount: number): UtxoFlowFilters {
  const filters = { ...UTXO_FLOW_DEFAULT_FILTERS }
  for (const { key } of UTXO_FLOW_FILTER_OPTIONS) {
    if (isUtxoFlowFilterHeavy(key, nodeCount)) {
      filters[key] = false
    }
  }
  return filters
}

function hasHeavyUtxoFlowFilterOff(
  filters: UtxoFlowFilters,
  nodeCount: number
) {
  return UTXO_FLOW_FILTER_OPTIONS.some(
    ({ key }) => !filters[key] && isUtxoFlowFilterHeavy(key, nodeCount)
  )
}

/**
 * Keeps only choices that differ from the defaults, so a feature toggled back
 * on in a small graph still turns off by itself when a sync grows the graph.
 */
function setUtxoFlowFilterOverride(
  overrides: Partial<UtxoFlowFilters>,
  key: keyof UtxoFlowFilters,
  isOn: boolean,
  nodeCount: number
): Partial<UtxoFlowFilters> {
  if (getUtxoFlowDefaultFilters(nodeCount)[key] !== isOn) {
    return { ...overrides, [key]: isOn }
  }
  const { [key]: _, ...otherOverrides } = overrides
  return otherOverrides
}

function isNodeShown(
  node: UtxoFlowNode,
  filters: UtxoFlowFilters,
  lineageIds: ReadonlySet<string> | undefined
) {
  if (filters.onlyLineage && lineageIds && !lineageIds.has(node.id)) {
    return false
  }
  if (node.kind === 'tx') {
    return true
  }
  if (node.state === 'spent') {
    return filters.showSpent
  }
  if (node.state === 'external') {
    return node.isChange ? filters.showSenderChange : filters.showExternal
  }
  return true
}

/**
 * Visible nodes and edges after filters. A hidden spent output is bridged, so
 * its tx still links straight to the tx that spent it.
 */
function buildUtxoFlowView(
  graph: UtxoFlowGraph,
  filters: UtxoFlowFilters,
  lineageIds?: ReadonlySet<string>
): UtxoFlowView {
  const nodes = graph.nodes.filter((node) =>
    isNodeShown(node, filters, lineageIds)
  )
  const shownIds = new Set(nodes.map((node) => node.id))
  const edgeByKey = new Map<string, UtxoFlowEdge>()

  function addViewEdge(sourceId: string, targetId: string, value: number) {
    if (!shownIds.has(sourceId) || !shownIds.has(targetId)) {
      return
    }
    const key = `${sourceId}>${targetId}`
    const existing = edgeByKey.get(key)
    if (existing) {
      existing.value += value
      return
    }
    edgeByKey.set(key, { sourceId, targetId, value })
  }

  for (const edge of graph.edges) {
    const target = graph.nodeById.get(edge.targetId)
    const isBridgedSpentOutput =
      target?.kind === 'output' &&
      target.state === 'spent' &&
      !shownIds.has(target.id)
    if (!isBridgedSpentOutput) {
      addViewEdge(edge.sourceId, edge.targetId, edge.value)
      continue
    }
    for (const spenderId of graph.childIdsById.get(edge.targetId) ?? []) {
      addViewEdge(edge.sourceId, spenderId, edge.value)
    }
  }

  return { edges: [...edgeByKey.values()], nodes }
}

function groupNodesIntoColumns(nodes: UtxoFlowNode[]) {
  const depths = [...new Set(nodes.map((node) => node.depth))].toSorted(
    (a, b) => a - b
  )
  const columnByDepth = new Map(depths.map((depth, column) => [depth, column]))
  const columns: UtxoFlowNode[][] = depths.map(() => [])
  for (const node of nodes) {
    columns[columnByDepth.get(node.depth) ?? 0].push(node)
  }
  for (const column of columns) {
    column.sort((a, b) => a.timeRank - b.timeRank || a.id.localeCompare(b.id))
  }
  return columns
}

function getCenteredRow(row: number, rowCount: number) {
  return row - (rowCount - 1) / 2
}

function getRowPositions(columns: UtxoFlowNode[][]) {
  const positionById = new Map<string, number>()
  for (const column of columns) {
    for (const [row, node] of column.entries()) {
      positionById.set(node.id, getCenteredRow(row, column.length))
    }
  }
  return positionById
}

function sortColumnByBarycenter(
  column: UtxoFlowNode[],
  neighborIdsById: ReadonlyMap<string, string[]>,
  positionById: Map<string, number>
) {
  const barycenterById = new Map<string, number>()
  for (const node of column) {
    const neighborPositions = (neighborIdsById.get(node.id) ?? [])
      .map((id) => positionById.get(id))
      .filter((position) => position !== undefined)
    const ownPosition = positionById.get(node.id) ?? 0
    const barycenter =
      neighborPositions.length === 0
        ? ownPosition
        : neighborPositions.reduce((sum, position) => sum + position, 0) /
          neighborPositions.length
    barycenterById.set(node.id, barycenter)
  }
  column.sort(
    (a, b) =>
      (barycenterById.get(a.id) ?? 0) - (barycenterById.get(b.id) ?? 0) ||
      (positionById.get(a.id) ?? 0) - (positionById.get(b.id) ?? 0)
  )
  for (const [row, node] of column.entries()) {
    positionById.set(node.id, getCenteredRow(row, column.length))
  }
}

function reduceCrossings(columns: UtxoFlowNode[][], edges: UtxoFlowEdge[]) {
  const parentIdsById = new Map<string, string[]>()
  const childIdsById = new Map<string, string[]>()
  for (const edge of edges) {
    pushAdjacency(childIdsById, edge.sourceId, edge.targetId)
    pushAdjacency(parentIdsById, edge.targetId, edge.sourceId)
  }
  const positionById = getRowPositions(columns)
  const sweepOrder: Record<SweepDirection, number[]> = {
    down: columns.map((_, index) => index).slice(1),
    up: columns
      .map((_, index) => index)
      .toReversed()
      .slice(1)
  }
  for (const direction of UTXO_FLOW_BARYCENTER_SWEEPS) {
    const neighborIdsById = direction === 'down' ? parentIdsById : childIdsById
    for (const columnIndex of sweepOrder[direction]) {
      sortColumnByBarycenter(
        columns[columnIndex],
        neighborIdsById,
        positionById
      )
    }
  }
}

function scaleBySqrt(
  value: number,
  maxValue: number,
  min: number,
  max: number
) {
  if (maxValue <= 0 || value <= 0) {
    return min
  }
  return min + (max - min) * Math.sqrt(Math.min(value, maxValue) / maxValue)
}

/**
 * Columns follow DAG depth, empty depths collapsed. Rows start in time order,
 * then barycenter sweeps cut edge crossings; big graphs skip the sweeps.
 */
function layoutUtxoFlow(view: UtxoFlowView): UtxoFlowLayout {
  const columns = groupNodesIntoColumns(view.nodes)
  if (view.nodes.length <= UTXO_FLOW_BARYCENTER_MAX_NODES) {
    reduceCrossings(columns, view.edges)
  }
  const maxRowCount = getMax(columns.map((column) => column.length))
  const maxValue = getMax(view.nodes.map((node) => node.value))
  const maxEdgeValue = getMax(view.edges.map((edge) => edge.value))
  const layoutNodeById = new Map<string, UtxoFlowLayoutNode>()
  for (const [columnIndex, column] of columns.entries()) {
    const columnOffset =
      ((maxRowCount - column.length) * UTXO_FLOW_ROW_HEIGHT_PX) / 2
    for (const [row, node] of column.entries()) {
      layoutNodeById.set(node.id, {
        node,
        radius: scaleBySqrt(
          node.value,
          maxValue,
          UTXO_FLOW_NODE_RADIUS_MIN_PX,
          UTXO_FLOW_NODE_RADIUS_MAX_PX
        ),
        x: UTXO_FLOW_PADDING_PX + columnIndex * UTXO_FLOW_COLUMN_WIDTH_PX,
        y: UTXO_FLOW_PADDING_PX + columnOffset + row * UTXO_FLOW_ROW_HEIGHT_PX
      })
    }
  }
  const layoutEdges: UtxoFlowLayoutEdge[] = []
  for (const edge of view.edges) {
    const source = layoutNodeById.get(edge.sourceId)
    const target = layoutNodeById.get(edge.targetId)
    if (!source || !target) {
      continue
    }
    const path = buildLinkPath({
      source: [source.x + source.radius, source.y],
      target: [target.x - target.radius, target.y]
    })
    layoutEdges.push({
      path: path ?? '',
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      width: scaleBySqrt(
        edge.value,
        maxEdgeValue,
        UTXO_FLOW_LINK_WIDTH_MIN_PX,
        UTXO_FLOW_LINK_WIDTH_MAX_PX
      )
    })
  }
  return {
    edges: layoutEdges,
    height:
      UTXO_FLOW_PADDING_PX * 2 +
      Math.max(0, maxRowCount - 1) * UTXO_FLOW_ROW_HEIGHT_PX,
    nodes: [...layoutNodeById.values()],
    width:
      UTXO_FLOW_PADDING_PX * 2 +
      Math.max(0, columns.length - 1) * UTXO_FLOW_COLUMN_WIDTH_PX
  }
}

function getUtxoFlowNodeLabel(node: UtxoFlowNode, privacyMode: boolean) {
  return privacyMode && node.label ? PRIVACY_MASK : node.label
}

function getUtxoFlowNodeTitle(node: UtxoFlowNode) {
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

function getUtxoFlowNodeLabelText(
  node: UtxoFlowNode,
  { currencyUnit, privacyMode, useZeroPadding }: UtxoFlowAmountPreferences
): UtxoFlowNodeLabelText {
  const label = trimNodeLabel(getUtxoFlowNodeLabel(node, privacyMode))
  if (node.kind === 'tx') {
    return {
      amount: '',
      caption: label || formatTxId(node.txid, 'compact'),
      unit: ''
    }
  }
  const isBtcFormat = useZeroPadding || currencyUnit === 'btc'
  return {
    amount: privacyMode
      ? PRIVACY_MASK
      : formatNumber(node.value, 0, isBtcFormat),
    caption: label,
    unit: getCurrencyUnitLabel(currencyUnit)
  }
}

function getUtxoFlowNodeAccessibilityLabel(
  node: UtxoFlowNode,
  amountPreferences: UtxoFlowAmountPreferences
) {
  const { privacyMode } = amountPreferences
  const { amount, caption, unit } = getUtxoFlowNodeLabelText(
    node,
    amountPreferences
  )
  const parts = [getUtxoFlowNodeTitle(node)]
  if (node.kind === 'tx' && node.isMerge) {
    parts.push(t('utxoFlow.legend.mergeTx'))
  }
  if (node.kind === 'output') {
    parts.push(
      privacyMode ? t('utxoFlow.a11y.amountHidden') : `${amount} ${unit}`
    )
  }
  if (caption) {
    parts.push(
      privacyMode && node.label ? t('utxoFlow.a11y.labelHidden') : caption
    )
  }
  return parts.join(', ')
}

export {
  buildUtxoFlowGraph,
  buildUtxoFlowView,
  getUtxoFlowDefaultFilters,
  getUtxoFlowLineageIds,
  getUtxoFlowNodeAccessibilityLabel,
  getUtxoFlowNodeLabel,
  getUtxoFlowNodeLabelText,
  getUtxoFlowNodeTitle,
  hasHeavyUtxoFlowFilterOff,
  isUtxoFlowFilterHeavy,
  layoutUtxoFlow,
  setUtxoFlowFilterOverride
}
