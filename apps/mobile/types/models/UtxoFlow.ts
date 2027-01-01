import type { Account } from '@/types/models/Account'
import type { DisplayPreferences } from '@/types/ui/displayPreferences'

export type UtxoFlowAccount = Pick<
  Account,
  'addresses' | 'labels' | 'transactions' | 'utxos'
>

export type UtxoFlowOutputState = 'unspent' | 'spent' | 'external'

type UtxoFlowNodeBase = {
  id: string
  txid: string
  depth: number
  timeRank: number
  value: number
  label?: string
  sourceTxids: ReadonlySet<string>
}

export type UtxoFlowTxNode = UtxoFlowNodeBase & {
  kind: 'tx'
  isSource: boolean
  isMerge: boolean
  timestamp?: Date
}

export type UtxoFlowOutputNode = UtxoFlowNodeBase & {
  kind: 'output'
  vout: number
  address: string
  state: UtxoFlowOutputState
  isChange: boolean
}

export type UtxoFlowNode = UtxoFlowTxNode | UtxoFlowOutputNode

export type UtxoFlowEdge = {
  sourceId: string
  targetId: string
  value: number
}

export type UtxoFlowSummary = {
  unspentCount: number
  linkedUnspentCount: number
  mergeCount: number
}

export type UtxoFlowGraph = {
  nodes: UtxoFlowNode[]
  nodeById: ReadonlyMap<string, UtxoFlowNode>
  edges: UtxoFlowEdge[]
  parentIdsById: ReadonlyMap<string, string[]>
  childIdsById: ReadonlyMap<string, string[]>
  summary: UtxoFlowSummary
}

export type UtxoFlowFilters = {
  showSpent: boolean
  showExternal: boolean
  showSenderChange: boolean
  onlyLineage: boolean
  showLabels: boolean
}

export type UtxoFlowAmountPreferences = Pick<
  DisplayPreferences,
  'currencyUnit' | 'privacyMode' | 'useZeroPadding'
>

export type UtxoFlowNodeLabelText = {
  amount: string
  unit: string
  caption: string
}

export type UtxoFlowView = {
  nodes: UtxoFlowNode[]
  edges: UtxoFlowEdge[]
}

export type UtxoFlowLayoutNode = {
  node: UtxoFlowNode
  x: number
  y: number
  radius: number
}

export type UtxoFlowLayoutEdge = {
  sourceId: string
  targetId: string
  path: string
  width: number
}

export type UtxoFlowLayout = {
  nodes: UtxoFlowLayoutNode[]
  edges: UtxoFlowLayoutEdge[]
  width: number
  height: number
}
