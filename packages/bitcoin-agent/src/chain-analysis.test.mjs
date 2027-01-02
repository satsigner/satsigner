import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CHAIN_ANALYSIS_DISCLAIMER,
  analyzeChainGraph,
  formatChainAnalysis
} from './chain-analysis.mjs'

const TX1 = 'a'.repeat(64)
const TX2 = 'b'.repeat(64)
const EXCHANGE_ADDRESS = 'bc1qexchange0000000000000000000000000000'
const CHANGE_ADDRESS = 'bc1qchange000000000000000000000000000000'
const MERCHANT_ADDRESS = 'bc1qmerchant000000000000000000000000000'
const MIXER_ADDRESS = 'bc1qmixer000000000000000000000000000000'
const SANCTIONED_ADDRESS = 'bc1qsanctioned0000000000000000000000000'

test('chain analysis clusters inputs, detects change, and traces KYC exposure', () => {
  const analysis = analyzeChainGraph({
    graph: {
      labels: {
        [EXCHANGE_ADDRESS]: {
          category: 'exchange',
          entity: 'Example Exchange'
        },
        [MERCHANT_ADDRESS]: 'payment'
      },
      transactions: [
        {
          inputs: [
            {
              address: EXCHANGE_ADDRESS,
              outpoint: `${'0'.repeat(64)}:0`,
              valueSats: 1_000_000
            }
          ],
          outputs: [
            { address: CHANGE_ADDRESS, valueSats: 750_000 },
            { address: MERCHANT_ADDRESS, valueSats: 250_000 }
          ],
          txid: TX1
        }
      ]
    },
    target: CHANGE_ADDRESS
  })

  assert.equal(analysis.risk.level, 'low')
  assert.ok(analysis.findings.some((f) => f.code === 'possible_change_output'))
  assert.ok(
    analysis.exposure.some((e) => e.category === 'exchange' && e.hops === 1)
  )
  assert.equal(analysis.disclaimer, CHAIN_ANALYSIS_DISCLAIMER)
  assert.match(formatChainAnalysis(analysis), /heuristic score/)
})

test('chain analysis flags sanctions exposure at multiple hops as critical', () => {
  const analysis = analyzeChainGraph({
    graph: {
      labels: {
        [SANCTIONED_ADDRESS]: {
          category: 'sanctions',
          entity: 'Sanctioned wallet'
        }
      },
      transactions: [
        {
          inputs: [
            {
              address: SANCTIONED_ADDRESS,
              outpoint: `${'1'.repeat(64)}:0`,
              valueSats: 500_000
            }
          ],
          outputs: [{ address: MIXER_ADDRESS, valueSats: 499_000 }],
          txid: TX1
        },
        {
          inputs: [
            { address: MIXER_ADDRESS, outpoint: `${TX1}:0`, valueSats: 499_000 }
          ],
          outputs: [
            { address: CHANGE_ADDRESS, valueSats: 300_000 },
            { address: MERCHANT_ADDRESS, valueSats: 199_000 }
          ],
          txid: TX2
        }
      ]
    },
    maxHops: 3,
    target: CHANGE_ADDRESS
  })

  assert.equal(analysis.risk.level, 'critical')
  assert.ok(
    analysis.exposure.some((e) => e.category === 'sanctions' && e.hops === 2)
  )
  assert.ok(analysis.findings.some((f) => f.code === 'sanctions_label'))
})

test('chain analysis detects CoinJoin-like equal outputs and consolidation', () => {
  const analysis = analyzeChainGraph({
    graph: {
      labels: {
        [MIXER_ADDRESS]: { category: 'mixer', entity: 'Example CoinJoin' }
      },
      transactions: [
        {
          inputs: [
            {
              address: CHANGE_ADDRESS,
              outpoint: `${TX1}:0`,
              valueSats: 100_000
            },
            {
              address: MERCHANT_ADDRESS,
              outpoint: `${TX1}:1`,
              valueSats: 200_000
            },
            { address: MIXER_ADDRESS, outpoint: `${TX1}:2`, valueSats: 300_000 }
          ],
          outputs: [
            { address: CHANGE_ADDRESS, valueSats: 300_000 },
            { address: MERCHANT_ADDRESS, valueSats: 300_000 }
          ],
          txid: TX2
        }
      ]
    },
    target: TX2
  })

  assert.ok(
    analysis.findings.some((f) => f.code === 'consolidation_transaction')
  )
  assert.ok(analysis.findings.some((f) => f.code === 'equal_output_mixing'))
  assert.ok(analysis.findings.some((f) => f.code === 'common_input_ownership'))
  assert.ok(analysis.clusters.length >= 1)
})

test('unrelated labeled entity does not inflate target risk', () => {
  const analysis = analyzeChainGraph({
    graph: {
      labels: {
        [SANCTIONED_ADDRESS]: { category: 'sanctions', entity: 'Unrelated' }
      },
      transactions: [
        {
          inputs: [
            {
              address: CHANGE_ADDRESS,
              outpoint: `${'4'.repeat(64)}:0`,
              valueSats: 100_000
            }
          ],
          outputs: [{ address: MERCHANT_ADDRESS, valueSats: 99_000 }],
          txid: TX1
        },
        {
          inputs: [
            {
              address: SANCTIONED_ADDRESS,
              outpoint: `${'5'.repeat(64)}:0`,
              valueSats: 50_000
            }
          ],
          outputs: [{ address: MIXER_ADDRESS, valueSats: 49_000 }],
          txid: TX2
        }
      ]
    },
    target: MERCHANT_ADDRESS
  })

  assert.equal(analysis.risk.level, 'clean')
  assert.ok(analysis.findings.some((f) => f.code === 'sanctions_label'))
})

test('chain analysis handles empty graphs without throwing', () => {
  const analysis = analyzeChainGraph({ graph: { transactions: [] } })
  assert.equal(analysis.risk.level, 'clean')
  assert.equal(analysis.summary.transactionCount, 0)
  assert.deepEqual(analysis.clusters, [])
})
