import { PRIVACY_MASK } from '@/constants/privacy'
import {
  UTXO_FLOW_DEFAULT_FILTERS,
  UTXO_FLOW_FILTER_AUTO_OFF_NODE_COUNT
} from '@/constants/utxoFlow'
import { t } from '@/locales'
import type { Address } from '@/types/models/Address'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import type { UtxoFlowAccount } from '@/types/models/UtxoFlow'
import { formatNumber } from '@/utils/format'
import {
  buildUtxoFlowGraph,
  buildUtxoFlowView,
  getUtxoFlowDefaultFilters,
  getUtxoFlowLineageIds,
  getUtxoFlowNodeAccessibilityLabel,
  getUtxoFlowNodeLabelText,
  getUtxoFlowNodeTitle,
  hasHeavyUtxoFlowFilterOff,
  isUtxoFlowFilterHeavy,
  layoutUtxoFlow,
  setUtxoFlowFilterOverride
} from '@/utils/utxoFlow'

type TestOutput = { address: string; value: number }

const LARGE_WALLET_TX_COUNT = 600
const LARGE_WALLET_BUDGET_MS = 1000

function makeAddress(address: string, keychain: 'external' | 'internal') {
  const entry: Address = {
    address,
    keychain,
    label: '',
    summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 },
    transactions: [],
    utxos: []
  }
  return entry
}

function makeTx(
  id: string,
  inputs: string[],
  outputs: TestOutput[],
  blockHeight: number
): Transaction {
  return {
    blockHeight,
    id,
    lockTimeEnabled: false,
    prices: {},
    received: 0,
    sent: 0,
    timestamp: new Date(blockHeight * 1000),
    type: 'receive',
    vin: inputs.map((outpoint) => {
      const [txid, vout] = outpoint.split(':')
      return {
        previousOutput: { txid, vout: Number(vout) },
        scriptSig: '',
        sequence: 0,
        witness: []
      }
    }),
    vout: outputs.map((output) => ({ ...output, script: '' }))
  }
}

function makeUtxo(outpoint: string, value: number): Utxo {
  const [txid, vout] = outpoint.split(':')
  return { keychain: 'external', txid, value, vout: Number(vout) }
}

function makeAccount(
  transactions: Transaction[],
  utxos: Utxo[],
  addresses: Address[] = [
    makeAddress('recv1', 'external'),
    makeAddress('recv2', 'external'),
    makeAddress('change1', 'internal'),
    makeAddress('change2', 'internal')
  ]
): UtxoFlowAccount {
  return { addresses, labels: {}, transactions, utxos }
}

function getOutputNode(
  graph: ReturnType<typeof buildUtxoFlowGraph>,
  id: string
) {
  const node = graph.nodeById.get(id)
  if (node?.kind !== 'output') {
    throw new Error(`missing output ${id}`)
  }
  return node
}

function getTxNode(graph: ReturnType<typeof buildUtxoFlowGraph>, id: string) {
  const node = graph.nodeById.get(id)
  if (node?.kind !== 'tx') {
    throw new Error(`missing tx ${id}`)
  }
  return node
}

const receiveA = makeTx(
  'a',
  ['ext:0'],
  [
    { address: 'recv1', value: 1000 },
    { address: 'senderChange', value: 50 }
  ],
  1
)
const receiveB = makeTx('b', ['ext:1'], [{ address: 'recv2', value: 2000 }], 2)
const spendA = makeTx(
  'c',
  ['a:0'],
  [
    { address: 'payee', value: 600 },
    { address: 'change1', value: 300 }
  ],
  3
)
const mergeCB = makeTx(
  'd',
  ['c:1', 'b:0'],
  [{ address: 'change2', value: 2200 }],
  4
)

describe('buildUtxoFlowGraph', () => {
  it('returns no nodes for empty wallet', () => {
    const graph = buildUtxoFlowGraph(makeAccount([], []))
    expect(graph.nodes).toHaveLength(0)
    expect(graph.edges).toHaveLength(0)
    expect(graph.summary.unspentCount).toBe(0)
  })

  it('marks single receive as unspent source', () => {
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveA], [makeUtxo('a:0', 1000)])
    )
    const tx = getTxNode(graph, 'a')
    const output = getOutputNode(graph, 'a:0')
    expect(tx.isSource).toBe(true)
    expect(tx.depth).toBe(0)
    expect(output.state).toBe('unspent')
    expect(output.depth).toBe(1)
    expect(output.sourceTxids.size).toBe(1)
    expect(output.isChange).toBe(false)
  })

  it('shows sender change of receive', () => {
    const graph = buildUtxoFlowGraph(makeAccount([receiveA], []))
    const senderChange = getOutputNode(graph, 'a:1')
    expect(senderChange.state).toBe('external')
    expect(senderChange.isChange).toBe(true)
    expect(graph.childIdsById.get('a')).toContain('a:1')
  })

  it('follows change chain to one source', () => {
    const graph = buildUtxoFlowGraph(
      makeAccount([spendA, receiveA], [makeUtxo('c:1', 300)])
    )
    expect(getOutputNode(graph, 'a:0').state).toBe('spent')
    expect(getTxNode(graph, 'c').depth).toBe(2)
    const change = getOutputNode(graph, 'c:1')
    expect(change.state).toBe('unspent')
    expect(change.isChange).toBe(true)
    expect(change.depth).toBe(3)
    expect([...change.sourceTxids]).toStrictEqual(['a'])
    expect(getTxNode(graph, 'c').isMerge).toBe(false)
  })

  it('marks payment external leaf', () => {
    const graph = buildUtxoFlowGraph(makeAccount([receiveA, spendA], []))
    const payment = getOutputNode(graph, 'c:0')
    expect(payment.state).toBe('external')
    expect(payment.isChange).toBe(false)
    expect(graph.childIdsById.get('c:0')).toBeUndefined()
  })

  it('flags merge of two receives', () => {
    const graph = buildUtxoFlowGraph(
      makeAccount(
        [receiveA, receiveB, spendA, mergeCB],
        [makeUtxo('d:0', 2200)]
      )
    )
    const merge = getTxNode(graph, 'd')
    expect(merge.isMerge).toBe(true)
    expect(merge.depth).toBe(4)
    expect(getOutputNode(graph, 'd:0').sourceTxids.size).toBe(2)
    expect(graph.summary).toStrictEqual({
      linkedUnspentCount: 1,
      mergeCount: 1,
      unspentCount: 1
    })
  })

  it('skips merge flag for same source', () => {
    const consolidate = makeTx(
      'e',
      ['c:1', 'a:1'],
      [{ address: 'change2', value: 310 }],
      4
    )
    const receiveTwice = makeTx(
      'a',
      ['ext:0'],
      [
        { address: 'recv1', value: 1000 },
        { address: 'recv2', value: 10 }
      ],
      1
    )
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveTwice, spendA, consolidate], [])
    )
    expect(getTxNode(graph, 'e').isMerge).toBe(false)
  })

  it('dedupes txs + treats unknown parent as source', () => {
    const unknownParent = makeTx(
      'x',
      ['missing:0'],
      [{ address: 'recv1', value: 5 }],
      5
    )
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveA, receiveA, unknownParent], [])
    )
    expect(graph.nodes.filter((node) => node.id === 'a')).toHaveLength(1)
    expect(getTxNode(graph, 'x').isSource).toBe(true)
    expect(getOutputNode(graph, 'x:0').state).toBe('spent')
  })

  it('drops cycle back edge', () => {
    const loopA = makeTx('p', ['q:0'], [{ address: 'recv1', value: 1 }], 1)
    const loopB = makeTx('q', ['p:0'], [{ address: 'recv2', value: 1 }], 2)
    const graph = buildUtxoFlowGraph(makeAccount([loopA, loopB], []))
    expect(graph.nodes).toHaveLength(4)
    expect(graph.edges.length).toBeLessThan(4)
    const layout = layoutUtxoFlow(
      buildUtxoFlowView(graph, UTXO_FLOW_DEFAULT_FILTERS)
    )
    expect(layout.nodes).toHaveLength(4)
  })

  it('builds 600 tx wallet within 1s', () => {
    const addresses = Array.from({ length: LARGE_WALLET_TX_COUNT }, (_, i) =>
      makeAddress(`addr${i}`, i % 2 === 0 ? 'external' : 'internal')
    )
    const transactions = Array.from({ length: LARGE_WALLET_TX_COUNT }, (_, i) =>
      i % 3 === 0
        ? makeTx(
            `t${i}`,
            [`ext:${i}`],
            [{ address: `addr${i}`, value: i + 1 }],
            i
          )
        : makeTx(
            `t${i}`,
            [`t${i - 1}:0`, `t${Math.floor(i / 2)}:0`],
            [
              { address: `addr${i}`, value: i + 1 },
              { address: 'payee', value: 1 }
            ],
            i
          )
    )
    const startMs = performance.now()
    const graph = buildUtxoFlowGraph(makeAccount(transactions, [], addresses))
    const layout = layoutUtxoFlow(
      buildUtxoFlowView(graph, UTXO_FLOW_DEFAULT_FILTERS)
    )
    expect(performance.now() - startMs).toBeLessThan(LARGE_WALLET_BUDGET_MS)
    expect(layout.nodes).toHaveLength(graph.nodes.length)
  })
})

describe('lineage', () => {
  const graph = buildUtxoFlowGraph(
    makeAccount([receiveA, receiveB, spendA, mergeCB], [])
  )

  it('returns node + ancestors + descendants', () => {
    expect(getUtxoFlowLineageIds(graph, 'c:1')).toStrictEqual(
      new Set(['c:1', 'c', 'a:0', 'a', 'd', 'd:0'])
    )
  })

  it('excludes siblings from lineage', () => {
    const lineage = getUtxoFlowLineageIds(graph, 'c:1')
    expect(lineage.has('c:1')).toBe(true)
    expect(lineage.has('d:0')).toBe(true)
    expect(lineage.has('c:0')).toBe(false)
    expect(lineage.has('b')).toBe(false)
  })
})

describe('buildUtxoFlowView', () => {
  const graph = buildUtxoFlowGraph(
    makeAccount([receiveA, receiveB, spendA, mergeCB], [])
  )

  it('bridges hidden spent output', () => {
    const view = buildUtxoFlowView(graph, {
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showSpent: false
    })
    expect(view.nodes.some((node) => node.id === 'a:0')).toBe(false)
    expect(view.edges).toContainEqual({
      sourceId: 'a',
      targetId: 'c',
      value: 1000
    })
  })

  it('hides external payments', () => {
    const view = buildUtxoFlowView(graph, {
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showExternal: false
    })
    expect(view.nodes.some((node) => node.id === 'c:0')).toBe(false)
  })

  it('keeps sender change when payments hidden', () => {
    const view = buildUtxoFlowView(graph, {
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showExternal: false
    })
    expect(view.nodes.some((node) => node.id === 'a:1')).toBe(true)
  })

  it('hides sender change', () => {
    const view = buildUtxoFlowView(graph, {
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showSenderChange: false
    })
    expect(view.nodes.some((node) => node.id === 'a:1')).toBe(false)
    expect(view.nodes.some((node) => node.id === 'c:0')).toBe(true)
  })

  it('keeps only lineage', () => {
    const lineage = getUtxoFlowLineageIds(graph, 'b:0')
    const view = buildUtxoFlowView(
      graph,
      { ...UTXO_FLOW_DEFAULT_FILTERS, onlyLineage: true },
      lineage
    )
    expect(view.nodes.map((node) => node.id).toSorted()).toStrictEqual(
      ['b', 'b:0', 'd', 'd:0'].toSorted()
    )
  })
})

describe('layoutUtxoFlow', () => {
  it('returns padding-only layout for empty view', () => {
    const layout = layoutUtxoFlow({ edges: [], nodes: [] })
    expect(layout.nodes).toHaveLength(0)
    expect(layout.width).toBeGreaterThan(0)
  })

  it('places columns by depth', () => {
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveA, receiveB, spendA, mergeCB], [])
    )
    const layout = layoutUtxoFlow(
      buildUtxoFlowView(graph, UTXO_FLOW_DEFAULT_FILTERS)
    )
    const xById = new Map(layout.nodes.map((item) => [item.node.id, item.x]))
    expect(xById.get('a')).toBeLessThan(xById.get('a:0') ?? 0)
    expect(xById.get('a:0')).toBeLessThan(xById.get('c') ?? 0)
    expect(xById.get('c:1')).toBeLessThan(xById.get('d') ?? 0)
    expect(layout.edges.every((edge) => edge.path.startsWith('M'))).toBe(true)
  })

  it('orders rows by time', () => {
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveA, receiveB, spendA], [])
    )
    const layout = layoutUtxoFlow(
      buildUtxoFlowView(graph, UTXO_FLOW_DEFAULT_FILTERS)
    )
    const yById = new Map(layout.nodes.map((item) => [item.node.id, item.y]))
    expect(yById.get('a:0')).toBeLessThan(yById.get('b:0') ?? 0)
  })

  it('reorders rows by barycenter to cut crossings', () => {
    const spendB = makeTx('sb', ['b:0'], [{ address: 'change1', value: 1 }], 3)
    const spendOfA = makeTx(
      'sa',
      ['a:0'],
      [{ address: 'change2', value: 1 }],
      4
    )
    const graph = buildUtxoFlowGraph(
      makeAccount([receiveA, receiveB, spendB, spendOfA], [])
    )
    const layout = layoutUtxoFlow(
      buildUtxoFlowView(graph, UTXO_FLOW_DEFAULT_FILTERS)
    )
    const yById = new Map(layout.nodes.map((item) => [item.node.id, item.y]))
    expect(yById.get('sa')).toBeLessThan(yById.get('sb') ?? 0)
  })
})

describe('getUtxoFlowNodeLabelText', () => {
  const graph = buildUtxoFlowGraph(
    makeAccount([receiveA], [makeUtxo('a:0', 1000)])
  )
  const sats = {
    currencyUnit: 'sats',
    privacyMode: false,
    useZeroPadding: false
  } as const

  it('formats output amount in sats', () => {
    expect(
      getUtxoFlowNodeLabelText(getOutputNode(graph, 'a:0'), sats)
    ).toStrictEqual({
      amount: formatNumber(1000),
      caption: '',
      unit: t('bitcoin.sats')
    })
  })

  it('formats output amount in btc', () => {
    const text = getUtxoFlowNodeLabelText(getOutputNode(graph, 'a:0'), {
      ...sats,
      currencyUnit: 'btc'
    })
    expect(text.amount).toBe('0.00001000')
    expect(text.unit).toBe(t('bitcoin.btc'))
  })

  it('masks amount in privacy mode', () => {
    const text = getUtxoFlowNodeLabelText(getOutputNode(graph, 'a:0'), {
      ...sats,
      privacyMode: true
    })
    expect(text.amount).toBe(PRIVACY_MASK)
  })

  it('uses output label as caption', () => {
    const labeled = buildUtxoFlowGraph({
      ...makeAccount([receiveA], []),
      labels: { 'a:0': { label: 'salary', ref: 'a:0', type: 'output' } }
    })
    expect(
      getUtxoFlowNodeLabelText(getOutputNode(labeled, 'a:0'), sats).caption
    ).toBe('salary')
  })

  it('masks output + tx labels in privacy mode', () => {
    const labeled = buildUtxoFlowGraph({
      ...makeAccount([receiveA], []),
      labels: {
        a: { label: 'employer', ref: 'a', type: 'tx' },
        'a:0': { label: 'salary', ref: 'a:0', type: 'output' }
      }
    })
    const hidden = { ...sats, privacyMode: true }
    expect(
      getUtxoFlowNodeLabelText(getOutputNode(labeled, 'a:0'), hidden).caption
    ).toBe(PRIVACY_MASK)
    expect(
      getUtxoFlowNodeLabelText(getTxNode(labeled, 'a'), hidden).caption
    ).toBe(PRIVACY_MASK)
  })

  it('keeps unlabeled nodes unmasked in privacy mode', () => {
    const hidden = { ...sats, privacyMode: true }
    expect(
      getUtxoFlowNodeLabelText(getOutputNode(graph, 'a:0'), hidden).caption
    ).toBe('')
    expect(
      getUtxoFlowNodeLabelText(getTxNode(graph, 'a'), hidden).caption
    ).toBe('a')
  })

  it('falls back to short txid for unlabeled tx', () => {
    const text = getUtxoFlowNodeLabelText(getTxNode(graph, 'a'), sats)
    expect(text).toStrictEqual({ amount: '', caption: 'a', unit: '' })
  })
})

describe('getUtxoFlowNodeTitle', () => {
  const graph = buildUtxoFlowGraph(
    makeAccount(
      [receiveA, receiveB, spendA],
      [makeUtxo('b:0', 2000), makeUtxo('c:1', 300)]
    )
  )
  const spentGraph = buildUtxoFlowGraph(
    makeAccount([receiveA, spendA, mergeCB], [])
  )

  it.each([
    ['unspent', getOutputNode(graph, 'b:0'), 'output.unspent'],
    ['spent', getOutputNode(spentGraph, 'a:0'), 'output.spent'],
    ['payment', getOutputNode(graph, 'c:0'), 'output.external'],
    ['sender change', getOutputNode(graph, 'a:1'), 'output.senderChange'],
    ['unspent change', getOutputNode(graph, 'c:1'), 'output.change.unspent'],
    ['spent change', getOutputNode(spentGraph, 'c:1'), 'output.change.spent'],
    ['tx', getTxNode(graph, 'a'), 'tx']
  ])('titles %s node', (_, node, key) => {
    expect(getUtxoFlowNodeTitle(node)).toBe(t(`utxoFlow.details.${key}`))
  })
})

describe('getUtxoFlowNodeAccessibilityLabel', () => {
  const graph = buildUtxoFlowGraph({
    ...makeAccount(
      [receiveA, receiveB, spendA, mergeCB],
      [makeUtxo('d:0', 2200)]
    ),
    labels: { 'd:0': { label: 'savings', ref: 'd:0', type: 'output' } }
  })
  const sats = {
    currencyUnit: 'sats',
    privacyMode: false,
    useZeroPadding: false
  } as const
  const hidden = { ...sats, privacyMode: true }

  it('reads state + amount + label of output', () => {
    const label = getUtxoFlowNodeAccessibilityLabel(
      getOutputNode(graph, 'd:0'),
      sats
    )
    expect(label).toContain(formatNumber(getOutputNode(graph, 'd:0').value))
    expect(label).toContain('savings')
  })

  it('reads merge + txid of merge tx', () => {
    expect(getUtxoFlowNodeAccessibilityLabel(getTxNode(graph, 'd'), sats)).toBe(
      `${t('utxoFlow.details.tx')}, ${t('utxoFlow.legend.mergeTx')}, d`
    )
  })

  it('hides amount + label in privacy mode', () => {
    const label = getUtxoFlowNodeAccessibilityLabel(
      getOutputNode(graph, 'd:0'),
      hidden
    )
    expect(label).not.toMatch(/\d|savings/)
    expect(label).toContain(t('utxoFlow.a11y.amountHidden'))
    expect(label).toContain(t('utxoFlow.a11y.labelHidden'))
  })
})

describe('heavy filters', () => {
  it('keeps every feature on for small graph', () => {
    expect(getUtxoFlowDefaultFilters(0)).toStrictEqual(
      UTXO_FLOW_DEFAULT_FILTERS
    )
    expect(getUtxoFlowDefaultFilters(200)).toStrictEqual(
      UTXO_FLOW_DEFAULT_FILTERS
    )
  })

  it('turns features off one by one as graph grows', () => {
    expect(getUtxoFlowDefaultFilters(201)).toStrictEqual({
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showLabels: false
    })
    expect(getUtxoFlowDefaultFilters(501)).toStrictEqual({
      ...UTXO_FLOW_DEFAULT_FILTERS,
      showExternal: false,
      showLabels: false,
      showSenderChange: false
    })
    expect(getUtxoFlowDefaultFilters(1001).showSpent).toBe(false)
  })

  it.each(Object.entries(UTXO_FLOW_FILTER_AUTO_OFF_NODE_COUNT))(
    'turns %s off by default past its limit',
    (key, limit) => {
      const defaults = Object.entries(getUtxoFlowDefaultFilters(limit + 1))
      expect(defaults).toContainEqual([key, false])
    }
  )

  it('drops override that matches default', () => {
    const off = setUtxoFlowFilterOverride({}, 'showLabels', false, 10)
    expect(off).toStrictEqual({ showLabels: false })
    expect(
      setUtxoFlowFilterOverride(off, 'showLabels', true, 10)
    ).toStrictEqual({})
  })

  it('keeps confirmed heavy feature on + other overrides', () => {
    expect(
      setUtxoFlowFilterOverride(
        { onlyLineage: true },
        'showLabels',
        true,
        10_000
      )
    ).toStrictEqual({ onlyLineage: true, showLabels: true })
  })

  it('detects heavy filter off', () => {
    expect(hasHeavyUtxoFlowFilterOff(getUtxoFlowDefaultFilters(201), 201)).toBe(
      true
    )
    expect(hasHeavyUtxoFlowFilterOff(UTXO_FLOW_DEFAULT_FILTERS, 201)).toBe(
      false
    )
    expect(
      hasHeavyUtxoFlowFilterOff(
        { ...UTXO_FLOW_DEFAULT_FILTERS, showLabels: false },
        200
      )
    ).toBe(false)
  })

  it('skips warning for lineage filter', () => {
    expect(isUtxoFlowFilterHeavy('onlyLineage', 10_000)).toBe(false)
  })
})
