import type { Address } from '@/types/models/Address'
import type { Transaction } from '@/types/models/Transaction'
import type { Utxo } from '@/types/models/Utxo'
import {
  analyzeAccountExposure,
  analyzeExplorerAddressExposure,
  compareExposureRisk,
  findPartialSpendReuseWarnings,
  getActiveAddressExposureFilter,
  getDistinctSweepLabels,
  getExposedUtxos,
  getSelectableReuseUtxos,
  hasAddressExposureIssues,
  matchesAddressExposureFilter,
  pickFreshReceiveAddress,
  summarizeSigningAccountsExposure
} from '@/utils/addressExposure'

const ADDR_P2WPKH_1 = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const ADDR_P2WPKH_2 =
  'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3'
const ADDR_P2TR =
  'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'
const ADDR_FRESH = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'

function makeAddress(
  address: string,
  overrides: Partial<Address> = {}
): Address {
  return {
    address,
    keychain: 'external',
    label: '',
    summary: {
      balance: 0,
      satsInMempool: 0,
      transactions: 0,
      utxos: 0
    },
    transactions: [],
    utxos: [],
    ...overrides
  }
}

function makeTx(
  id: string,
  vin: Transaction['vin'],
  vout: Transaction['vout']
): Transaction {
  return {
    id,
    lockTimeEnabled: false,
    prices: {},
    received: 0,
    sent: 0,
    type: 'receive',
    vin,
    vout
  }
}

function makeUtxo(
  txid: string,
  vout: number,
  addressTo: string,
  value: number,
  label?: string
): Utxo {
  return {
    addressTo,
    keychain: 'external',
    label,
    txid,
    value,
    vout
  }
}

describe('analyzeAccountExposure', () => {
  it('marks a single-use unspent address as clean', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 50_000 }]
    )
    const summary = analyzeAccountExposure({
      addresses: [makeAddress(ADDR_P2WPKH_1, { scriptVersion: 'P2WPKH' })],
      transactions: [tx1],
      utxos: [makeUtxo('tx1', 0, ADDR_P2WPKH_1, 50_000)]
    })

    const analysis = summary.byAddress.get(ADDR_P2WPKH_1)
    expect(analysis?.risk).toBe('clean')
    expect(analysis?.reused).toBe(false)
    expect(analysis?.keyRevealed).toBe(false)
    expect(summary.dangerAddresses).toHaveLength(0)
    expect(summary.latentAddresses).toHaveLength(0)
    expect(summary.reusedAddresses).toHaveLength(0)
  })

  it('marks a spent-from address that still holds funds as danger', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 50_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [
        {
          previousOutput: { txid: 'tx1', vout: 0 },
          scriptSig: '',
          sequence: 0,
          witness: []
        }
      ],
      [{ address: ADDR_P2WPKH_1, script: '', value: 30_000 }]
    )

    const summary = analyzeAccountExposure({
      addresses: [makeAddress(ADDR_P2WPKH_1, { scriptVersion: 'P2WPKH' })],
      transactions: [tx1, tx2],
      utxos: [makeUtxo('tx2', 0, ADDR_P2WPKH_1, 30_000)]
    })

    const analysis = summary.byAddress.get(ADDR_P2WPKH_1)
    expect(analysis?.risk).toBe('danger')
    expect(analysis?.revealedBy).toBe('spend')
    expect(analysis?.reused).toBe(true)
    expect(summary.dangerAddresses).toHaveLength(1)
    expect(summary.dangerSats).toBe(30_000)
  })

  it('analyzes history of a funded address missing from the address list', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 50_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [
        {
          previousOutput: { txid: 'tx1', vout: 0 },
          scriptSig: '',
          sequence: 0,
          witness: []
        }
      ],
      [{ address: ADDR_P2WPKH_1, script: '', value: 30_000 }]
    )

    const summary = analyzeAccountExposure({
      addresses: [],
      transactions: [tx1, tx2],
      utxos: [makeUtxo('tx2', 0, ADDR_P2WPKH_1, 30_000)]
    })

    const analysis = summary.byAddress.get(ADDR_P2WPKH_1)
    expect(analysis?.risk).toBe('danger')
    expect(analysis?.spentCount).toBe(1)
    expect(analysis?.fundedCount).toBe(2)
  })

  it('marks a reused funded address without prior spends as latent', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 10_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 20_000 }]
    )

    const summary = analyzeAccountExposure({
      addresses: [makeAddress(ADDR_P2WPKH_1, { scriptVersion: 'P2WPKH' })],
      transactions: [tx1, tx2],
      utxos: [
        makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000),
        makeUtxo('tx2', 0, ADDR_P2WPKH_1, 20_000)
      ]
    })

    const analysis = summary.byAddress.get(ADDR_P2WPKH_1)
    expect(analysis?.risk).toBe('latent')
    expect(analysis?.keyRevealed).toBe(false)
    expect(analysis?.reused).toBe(true)
    expect(summary.latentAddresses).toHaveLength(1)
    expect(summary.latentSats).toBe(30_000)
  })

  it('marks a reused empty address as reused (not danger)', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 10_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 20_000 }]
    )
    const tx3 = makeTx(
      'tx3',
      [
        {
          previousOutput: { txid: 'tx1', vout: 0 },
          scriptSig: '',
          sequence: 0,
          witness: []
        },
        {
          previousOutput: { txid: 'tx2', vout: 0 },
          scriptSig: '',
          sequence: 0,
          witness: []
        }
      ],
      [{ address: ADDR_P2WPKH_2, script: '', value: 29_000 }]
    )

    const summary = analyzeAccountExposure({
      addresses: [makeAddress(ADDR_P2WPKH_1, { scriptVersion: 'P2WPKH' })],
      transactions: [tx1, tx2, tx3],
      utxos: []
    })

    expect(summary.byAddress.get(ADDR_P2WPKH_1)?.risk).toBe('reused')
    expect(summary.reusedAddresses).toHaveLength(1)
    expect(summary.dangerAddresses).toHaveLength(0)
  })

  it('flags funded Taproot outputs only when taprootExposed is enabled', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2TR, script: '', value: 100_000 }]
    )
    const baseAccount = {
      addresses: [makeAddress(ADDR_P2TR, { scriptVersion: 'P2TR' })],
      transactions: [tx1],
      utxos: [makeUtxo('tx1', 0, ADDR_P2TR, 100_000)]
    }

    const defaultSummary = analyzeAccountExposure(baseAccount)
    expect(defaultSummary.byAddress.get(ADDR_P2TR)?.risk).toBe('clean')

    const quantumSummary = analyzeAccountExposure(baseAccount, {
      taprootExposed: true
    })
    const analysis = quantumSummary.byAddress.get(ADDR_P2TR)
    expect(analysis?.risk).toBe('danger')
    expect(analysis?.revealedBy).toBe('output')
    expect(quantumSummary.dangerSats).toBe(100_000)
  })
})

describe('summarizeSigningAccountsExposure', () => {
  it('totals exposed keys across signing accounts and skips watch-only', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 50_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [
        {
          previousOutput: { txid: 'tx1', vout: 0 },
          scriptSig: '',
          sequence: 0,
          witness: []
        }
      ],
      [{ address: ADDR_P2WPKH_1, script: '', value: 30_000 }]
    )
    const exposedAccount = {
      addresses: [makeAddress(ADDR_P2WPKH_1)],
      transactions: [tx1, tx2],
      utxos: [makeUtxo('tx2', 0, ADDR_P2WPKH_1, 30_000)]
    }

    const totals = summarizeSigningAccountsExposure([
      { ...exposedAccount, policyType: 'singlesig' },
      { ...exposedAccount, policyType: 'watchonly' }
    ])

    expect(totals).toStrictEqual({ dangerAddressCount: 1, dangerSats: 30_000 })
  })
})

describe('analyzeExplorerAddressExposure', () => {
  it('uses explicit Esplora funded/spent counts when present', () => {
    const danger = analyzeExplorerAddressExposure({
      address: ADDR_P2WPKH_1,
      balance: 25_000,
      fundedCount: 2,
      spentCount: 1,
      txCount: 2,
      utxoCount: 1
    })
    expect(danger.risk).toBe('danger')
    expect(danger.revealedBy).toBe('spend')

    const latent = analyzeExplorerAddressExposure({
      address: ADDR_P2WPKH_1,
      balance: 25_000,
      fundedCount: 2,
      spentCount: 0,
      txCount: 2,
      utxoCount: 2
    })
    expect(latent.risk).toBe('latent')
  })

  it('infers spend exposure when counts are omitted (Electrum summary)', () => {
    const inferred = analyzeExplorerAddressExposure({
      address: ADDR_P2WPKH_1,
      balance: 15_000,
      txCount: 3,
      utxoCount: 1
    })
    expect(inferred.risk).toBe('danger')
    expect(inferred.revealedBy).toBe('spend')
  })
})

describe('findPartialSpendReuseWarnings', () => {
  it('warns when only a subset of UTXOs on a reused address is selected', () => {
    const u1 = makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000)
    const u2 = makeUtxo('tx2', 0, ADDR_P2WPKH_1, 20_000)
    const u3 = makeUtxo('tx3', 0, ADDR_P2WPKH_2, 30_000)

    const partial = findPartialSpendReuseWarnings([u1, u2, u3], ['tx1:0'])
    expect(partial).toHaveLength(1)
    expect(partial[0].address).toBe(ADDR_P2WPKH_1)
    expect(partial[0].unselectedCount).toBe(1)
    expect(partial[0].unselectedSats).toBe(20_000)

    const full = findPartialSpendReuseWarnings([u1, u2, u3], ['tx1:0', 'tx2:0'])
    expect(full).toHaveLength(0)
  })

  it('offers only non-excluded coins for the reuse select-all action', () => {
    const u1 = makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000)
    const u2 = makeUtxo('tx2', 0, ADDR_P2WPKH_1, 20_000)
    const u3 = makeUtxo('tx3', 0, ADDR_P2WPKH_1, 30_000)
    const warnings = findPartialSpendReuseWarnings([u1, u2, u3], ['tx1:0'])

    expect(getSelectableReuseUtxos(warnings, ['tx2:0'])).toStrictEqual([u3])
    expect(getSelectableReuseUtxos(warnings, ['tx2:0', 'tx3:0'])).toHaveLength(
      0
    )
  })
})

describe('sweep and filter helpers', () => {
  it('extracts distinct labels and picks a fresh unused external address', () => {
    const u1 = makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000, 'Salary #kyc')
    const u2 = makeUtxo('tx2', 0, ADDR_P2WPKH_2, 20_000, 'Exchange #kyc')
    const u3 = makeUtxo('tx3', 0, ADDR_P2WPKH_2, 5000, 'Salary #kyc')

    expect(getDistinctSweepLabels([u1, u2, u3])).toStrictEqual([
      'Salary',
      'Exchange'
    ])

    const fresh = pickFreshReceiveAddress(
      [
        makeAddress(ADDR_P2WPKH_1, {
          summary: {
            balance: 10_000,
            satsInMempool: 0,
            transactions: 1,
            utxos: 1
          }
        }),
        makeAddress(ADDR_P2WPKH_2, { keychain: 'internal' }),
        makeAddress(ADDR_FRESH)
      ],
      [ADDR_P2WPKH_1]
    )
    expect(fresh?.address).toBe(ADDR_FRESH)
  })

  it('orders risks and filters exposed/reused addresses', () => {
    expect(compareExposureRisk('danger', 'latent')).toBeLessThan(0)
    expect(compareExposureRisk('latent', 'reused')).toBeLessThan(0)
    expect(compareExposureRisk('reused', 'clean')).toBeLessThan(0)

    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 10_000 }]
    )
    const tx2 = makeTx(
      'tx2',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 20_000 }]
    )
    const account = {
      addresses: [makeAddress(ADDR_P2WPKH_1)],
      transactions: [tx1, tx2],
      utxos: [
        makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000),
        makeUtxo('tx2', 0, ADDR_P2WPKH_1, 20_000)
      ]
    }
    const summary = analyzeAccountExposure(account)
    const analysis = summary.byAddress.get(ADDR_P2WPKH_1)

    expect(matchesAddressExposureFilter(analysis, 'all')).toBe(true)
    expect(matchesAddressExposureFilter(analysis, 'exposed')).toBe(true)
    expect(matchesAddressExposureFilter(analysis, 'reused')).toBe(true)
    expect(getExposedUtxos(account, summary, false)).toHaveLength(0)
    expect(getExposedUtxos(account, summary, true)).toHaveLength(2)
  })

  it('falls back to the all filter once no exposure issues remain', () => {
    const tx1 = makeTx(
      'tx1',
      [],
      [{ address: ADDR_P2WPKH_1, script: '', value: 10_000 }]
    )
    const account = {
      addresses: [makeAddress(ADDR_P2WPKH_1)],
      transactions: [tx1],
      utxos: [makeUtxo('tx1', 0, ADDR_P2WPKH_1, 10_000)]
    }
    const summary = analyzeAccountExposure(account)

    expect(hasAddressExposureIssues(summary)).toBe(false)
    expect(getActiveAddressExposureFilter(summary, 'exposed')).toBe('all')
    expect(getActiveAddressExposureFilter(summary, 'reused')).toBe('all')
  })
})
