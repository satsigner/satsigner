import type { Account } from '@/types/models/Account'
import type { Address } from '@/types/models/Address'
import type { AddressExposureAnalysis } from '@/utils/addressExposure'
import {
  describeActiveAddressFilters,
  filterAddresses,
  getAddressTags,
  getSearchableAddresses
} from '@/utils/addressSearch'

function makeAccount(addresses: Address[]): Account {
  return {
    addresses,
    createdAt: new Date('2024-01-01'),
    displayIndex: 0,
    id: 'acc-1',
    keyCount: 1,
    keys: [
      {
        creationType: 'generateMnemonic',
        index: 0,
        iv: '',
        scriptVersion: 'P2WPKH',
        secret: ''
      }
    ],
    keysRequired: 1,
    labels: {},
    name: 'Test',
    network: 'bitcoin',
    nostr: {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    },
    policyType: 'singlesig',
    summary: {
      balance: 0,
      numberOfAddresses: 0,
      numberOfTransactions: 0,
      numberOfUtxos: 0,
      satsInMempool: 0
    },
    syncStatus: 'synced',
    transactions: [],
    utxos: []
  }
}

function makeAddress(overrides: Partial<Address>): Address {
  return {
    address: 'bc1qdefault',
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

const fundedReceive = makeAddress({
  address: 'bc1qsalary000',
  derivationPath: "m/84'/0'/0'/0/0",
  index: 0,
  keychain: 'external',
  label: 'Salary #work #kyc',
  summary: { balance: 100_000, satsInMempool: 0, transactions: 2, utxos: 1 }
})

const spentReceive = makeAddress({
  address: 'bc1qcoffee111',
  derivationPath: "m/84'/0'/0'/0/1",
  index: 1,
  keychain: 'external',
  label: 'Coffee shop #food',
  summary: { balance: 0, satsInMempool: 0, transactions: 2, utxos: 0 }
})

const mempoolChange = makeAddress({
  address: 'bc1qchange222',
  derivationPath: "m/84'/0'/0'/1/2",
  index: 2,
  keychain: 'internal',
  label: 'Change output #work',
  summary: { balance: 0, satsInMempool: 25_000, transactions: 1, utxos: 0 }
})

const unusedReceive = makeAddress({
  address: 'bc1qunused333',
  derivationPath: "m/84'/0'/0'/0/3",
  index: 3,
  keychain: 'external',
  label: '',
  summary: { balance: 0, satsInMempool: 0, transactions: 0, utxos: 0 }
})

const addresses = [unusedReceive, mempoolChange, fundedReceive, spentReceive]
const noFilters = { query: '', tags: [] }

function addrs(result: Address[]) {
  return result.map(({ address }) => address)
}

function makeExposure(
  overrides: Partial<AddressExposureAnalysis>
): AddressExposureAnalysis {
  return {
    address: 'bc1qdefault',
    balance: 0,
    fundedCount: 0,
    keyRevealed: false,
    reused: false,
    revealedBy: null,
    risk: 'clean',
    spentCount: 0,
    utxoCount: 0,
    ...overrides
  }
}

describe('getAddressTags', () => {
  it('lists every tag once, sorted', () => {
    expect(getAddressTags(addresses)).toStrictEqual(['food', 'kyc', 'work'])
  })
})

describe('filterAddresses', () => {
  it('returns everything sorted by index ascending without filters', () => {
    expect(addrs(filterAddresses(addresses, noFilters))).toStrictEqual([
      'bc1qsalary000',
      'bc1qcoffee111',
      'bc1qchange222',
      'bc1qunused333'
    ])
  })

  it('matches label text case-insensitively, ignoring tags', () => {
    const result = filterAddresses(addresses, {
      ...noFilters,
      query: 'COFFEE'
    })
    expect(addrs(result)).toStrictEqual(['bc1qcoffee111'])
    expect(
      filterAddresses(addresses, { ...noFilters, query: 'kyc' })
    ).toStrictEqual([])
  })

  it('matches address string, derivation path, and exact index', () => {
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, query: 'change222' }))
    ).toStrictEqual(['bc1qchange222'])
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, query: '/1/2' }))
    ).toStrictEqual(['bc1qchange222'])
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, query: '3' }))
    ).toStrictEqual(['bc1qunused333'])
  })

  it('filters by keychain', () => {
    const external = filterAddresses(addresses, {
      ...noFilters,
      keychain: 'external'
    })
    const internal = filterAddresses(addresses, {
      ...noFilters,
      keychain: 'internal'
    })
    expect(addrs(external)).toStrictEqual([
      'bc1qsalary000',
      'bc1qcoffee111',
      'bc1qunused333'
    ])
    expect(addrs(internal)).toStrictEqual(['bc1qchange222'])
  })

  it('filters by usage status', () => {
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, status: 'funded' }))
    ).toStrictEqual(['bc1qsalary000', 'bc1qchange222'])
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, status: 'used' }))
    ).toStrictEqual(['bc1qsalary000', 'bc1qcoffee111', 'bc1qchange222'])
    expect(
      addrs(filterAddresses(addresses, { ...noFilters, status: 'unused' }))
    ).toStrictEqual(['bc1qunused333'])
  })

  it('requires every selected tag', () => {
    const result = filterAddresses(addresses, {
      ...noFilters,
      tags: ['work', 'kyc']
    })
    expect(addrs(result)).toStrictEqual(['bc1qsalary000'])
  })

  it('filters by exposure risk', () => {
    const exposureByAddress = new Map<string, AddressExposureAnalysis>([
      [
        'bc1qsalary000',
        makeExposure({
          address: 'bc1qsalary000',
          balance: 100_000,
          keyRevealed: true,
          reused: true,
          risk: 'danger'
        })
      ],
      [
        'bc1qcoffee111',
        makeExposure({
          address: 'bc1qcoffee111',
          reused: true,
          risk: 'reused'
        })
      ]
    ])

    expect(
      addrs(
        filterAddresses(
          addresses,
          { ...noFilters, exposure: 'exposed' },
          exposureByAddress
        )
      )
    ).toStrictEqual(['bc1qsalary000'])

    expect(
      addrs(
        filterAddresses(
          addresses,
          { ...noFilters, exposure: 'reused' },
          exposureByAddress
        )
      )
    ).toStrictEqual(['bc1qsalary000', 'bc1qcoffee111'])
  })
})

describe('getSearchableAddresses', () => {
  it('lets the query match derivation paths of wallet-derived addresses', () => {
    const receive = makeAddress({
      address: 'bc1qreceive',
      index: 4,
      keychain: 'external'
    })
    const change = makeAddress({
      address: 'bc1qchange',
      index: 4,
      keychain: 'internal'
    })
    const searchable = getSearchableAddresses(makeAccount([receive, change]))

    expect(
      addrs(filterAddresses([receive, change], { ...noFilters, query: '/1/4' }))
    ).toStrictEqual([])
    expect(
      addrs(filterAddresses(searchable, { ...noFilters, query: '/1/4' }))
    ).toStrictEqual(['bc1qchange'])
  })

  it('treats a digits-only query as an index, not an address or path fragment', () => {
    const receive = makeAddress({
      address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
      index: 0,
      keychain: 'external'
    })
    const change = makeAddress({
      address: 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el',
      index: 1,
      keychain: 'internal'
    })
    const searchable = getSearchableAddresses(makeAccount([receive, change]))

    expect(
      addrs(filterAddresses(searchable, { ...noFilters, query: '1' }))
    ).toStrictEqual([change.address])
    expect(
      addrs(filterAddresses(searchable, { ...noFilters, query: '8' }))
    ).toStrictEqual([])
  })

  it('leaves imported addresses without a path', () => {
    const imported = makeAddress({
      address: 'bc1qimported',
      keychain: undefined
    })
    const [searchable] = getSearchableAddresses(makeAccount([imported]))
    expect(searchable.derivationPath).toBe('')
  })
})

describe('describeActiveAddressFilters', () => {
  it('is empty without filters', () => {
    expect(describeActiveAddressFilters(noFilters)).toStrictEqual([])
  })

  it('lists keychain, status, exposure, query and tags in order', () => {
    expect(
      describeActiveAddressFilters({
        exposure: 'exposed',
        keychain: 'external',
        query: '  salary ',
        status: 'funded',
        tags: ['work', 'kyc']
      })
    ).toStrictEqual([
      'Receive',
      'Funded',
      'Exposed',
      '"salary"',
      '#work',
      '#kyc'
    ])
  })

  it('omits exposure when set to all', () => {
    expect(
      describeActiveAddressFilters({
        ...noFilters,
        exposure: 'all'
      })
    ).toStrictEqual([])
  })
})
