import { SATS_PER_BITCOIN } from '@/constants/btc'
import { CONVERTER_QUICK_PRESETS } from '@/constants/dashboard'
import type {
  ConverterDashboardData,
  ConverterPricePoint,
  DashboardDesignScenario,
  ExplorerDashboardData,
  SignerDashboardData
} from '@/types/ui/dashboard'

function makeSampleSeries(endPrice: number): ConverterPricePoint[] {
  const weights = [
    0.84, 0.86, 0.85, 0.89, 0.91, 0.88, 0.93, 0.96, 0.94, 0.97, 0.95, 1
  ]
  const baseTime = 1_760_000_000
  return weights.map((weight, index) => ({
    price: Math.round(endPrice * weight),
    time: baseTime + index * 7 * 86_400
  }))
}

export const SIGNER_DESIGN_SCENARIOS: DashboardDesignScenario<SignerDashboardData>[] =
  [
    {
      data: {
        agentSessions: {
          active: false,
          summary: {
            activeSessions: 0,
            latestPeerName: '',
            latestStatusLabel: '',
            pendingSignatures: 0,
            workingCount: 0
          }
        },
        ark: {
          accountCount: 0,
          active: false,
          boardingSats: 0,
          needsRefreshSats: 0,
          onchainSats: 0,
          pendingSats: 0,
          spendableSats: 0,
          totalSats: 0,
          vtxoCount: 0
        },
        bitcoin: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          mempoolPendingSats: 0,
          syncingCount: 0,
          utxoCount: 0,
          watchOnlyCount: 0
        },
        branta: { active: false, mode: 'off', verifiedCount: 0 },
        btcPrice: 94_200,
        calendar: { active: false, reminders: [], upcomingCount: 0 },
        currencyUnit: 'sats',
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          includedInTotal: true,
          mintCount: 0,
          mintStatuses: []
        },
        excludedPasswordProtectedCount: 0,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          includedInTotal: true,
          isConnected: false,
          localBalanceSats: 0,
          onchainBalanceSats: 0,
          remoteBalanceSats: 0
        },
        network: 'bitcoin',
        nostr: {
          active: false,
          identityCount: 0,
          nip46PendingCount: 0,
          nip46SessionCount: 0,
          relayConnected: false
        },
        privacyMode: false,
        totalBalanceSats: 0,
        txLabels: [],
        uncreatedLayers: ['bitcoin', 'ark', 'ecash', 'lightning', 'nostr'],
        useZeroPadding: false,
        watchOnlyBalanceSats: 0
      },
      id: 'signer-empty',
      label: 'Fresh Install',
      subtitle: '0 wallets created — onboarding layout'
    },
    {
      data: {
        agentSessions: {
          active: false,
          summary: {
            activeSessions: 0,
            latestPeerName: '',
            latestStatusLabel: '',
            pendingSignatures: 0,
            workingCount: 0
          }
        },
        ark: {
          accountCount: 0,
          active: false,
          boardingSats: 0,
          needsRefreshSats: 0,
          onchainSats: 0,
          pendingSats: 0,
          spendableSats: 0,
          totalSats: 0,
          vtxoCount: 0
        },
        bitcoin: {
          accountCount: 1,
          active: true,
          balanceSats: 425_000,
          mempoolPendingSats: 0,
          syncingCount: 0,
          topAccountName: 'Daily Vault',
          utxoCount: 4,
          watchOnlyCount: 0
        },
        branta: { active: false, mode: 'off', verifiedCount: 0 },
        btcPrice: 94_200,
        calendar: { active: false, reminders: [], upcomingCount: 0 },
        currencyUnit: 'sats',
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          includedInTotal: true,
          mintCount: 0,
          mintStatuses: []
        },
        excludedPasswordProtectedCount: 0,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          includedInTotal: true,
          isConnected: false,
          localBalanceSats: 0,
          onchainBalanceSats: 0,
          remoteBalanceSats: 0
        },
        network: 'bitcoin',
        nostr: {
          active: false,
          identityCount: 0,
          nip46PendingCount: 0,
          nip46SessionCount: 0,
          relayConnected: false
        },
        privacyMode: false,
        totalBalanceSats: 425_000,
        txLabels: [{ labeled: 5, protocol: 'bitcoin', total: 8, unlabeled: 3 }],
        uncreatedLayers: ['ark', 'ecash', 'lightning', 'nostr'],
        useZeroPadding: false,
        watchOnlyBalanceSats: 0
      },
      id: 'signer-minimal-btc',
      label: 'Minimal · BTC Only',
      subtitle: 'Single Bitcoin wallet — no unified balance card'
    },
    {
      data: {
        agentSessions: {
          active: false,
          summary: {
            activeSessions: 0,
            latestPeerName: '',
            latestStatusLabel: '',
            pendingSignatures: 0,
            workingCount: 0
          }
        },
        ark: {
          accountCount: 1,
          active: true,
          boardingSats: 0,
          needsRefreshSats: 0,
          onchainSats: 0,
          pendingSats: 25_000,
          spendableSats: 185_000,
          totalSats: 210_000,
          vtxoCount: 3
        },
        bitcoin: {
          accountCount: 3,
          active: true,
          balanceSats: 6_450_000,
          mempoolPendingSats: 50_000,
          syncingCount: 0,
          topAccountName: 'Cold Multisig 2-of-3',
          utxoCount: 14,
          watchOnlyCount: 1
        },
        branta: { active: true, mode: 'manual', verifiedCount: 3 },
        btcPrice: 96_850,
        calendar: { active: false, reminders: [], upcomingCount: 0 },
        currencyUnit: 'sats',
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          includedInTotal: true,
          mintCount: 0,
          mintStatuses: []
        },
        excludedPasswordProtectedCount: 2,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          includedInTotal: true,
          isConnected: false,
          localBalanceSats: 0,
          onchainBalanceSats: 0,
          remoteBalanceSats: 0
        },
        network: 'bitcoin',
        nostr: {
          active: false,
          identityCount: 0,
          nip46PendingCount: 0,
          nip46SessionCount: 0,
          relayConnected: false
        },
        privacyMode: false,
        totalBalanceSats: 6_660_000,
        txLabels: [
          { labeled: 18, protocol: 'bitcoin', total: 24, unlabeled: 6 },
          { labeled: 4, protocol: 'ark', total: 7, unlabeled: 3 }
        ],
        uncreatedLayers: ['ecash', 'lightning', 'nostr'],
        useZeroPadding: false,
        watchOnlyBalanceSats: 4_200_000
      },
      id: 'signer-watchonly-locked',
      label: 'Watch-Only + Locked',
      subtitle: 'Watch-only breakdown & 2 password-protected excluded'
    },
    {
      data: {
        agentSessions: {
          active: false,
          summary: {
            activeSessions: 0,
            latestPeerName: '',
            latestStatusLabel: '',
            pendingSignatures: 0,
            workingCount: 0
          }
        },
        ark: {
          accountCount: 1,
          active: true,
          boardingSats: 0,
          needsRefreshSats: 140_000,
          onchainSats: 0,
          pendingSats: 15_000,
          spendableSats: 390_000,
          totalSats: 545_000,
          vtxoCount: 6
        },
        bitcoin: {
          accountCount: 2,
          active: true,
          balanceSats: 2_840_000,
          mempoolPendingSats: 0,
          syncingCount: 1,
          topAccountName: 'Savings Vault',
          utxoCount: 9,
          watchOnlyCount: 1
        },
        branta: { active: true, mode: 'always', verifiedCount: 7 },
        btcPrice: 95_400,
        calendar: {
          active: true,
          reminders: [
            {
              dateLabel: 'Tomorrow',
              id: 'cal-1',
              timeLabel: '14:00',
              title: 'Refresh Ark VTXOs before expiry'
            }
          ],
          upcomingCount: 1
        },
        currencyUnit: 'sats',
        ecash: {
          accountCount: 1,
          active: true,
          balanceSats: 84_500,
          connectedMints: 2,
          includedInTotal: true,
          mintCount: 3,
          mintStatuses: [true, true, false]
        },
        excludedPasswordProtectedCount: 1,
        fiatCurrency: 'EUR',
        lightning: {
          active: true,
          alias: 'satsigner-node',
          balanceSats: 620_000,
          channelCount: 4,
          includedInTotal: true,
          isConnected: true,
          localBalanceSats: 520_000,
          onchainBalanceSats: 100_000,
          remoteBalanceSats: 880_000
        },
        network: 'bitcoin',
        nostr: {
          active: true,
          activeAlias: 'satoshi',
          identityCount: 2,
          nip46PendingCount: 0,
          nip46SessionCount: 3,
          relayConnected: true
        },
        privacyMode: false,
        totalBalanceSats: 4_089_500,
        txLabels: [
          { labeled: 12, protocol: 'bitcoin', total: 16, unlabeled: 4 },
          { labeled: 5, protocol: 'ark', total: 9, unlabeled: 4 },
          { labeled: 3, protocol: 'ecash', total: 5, unlabeled: 2 },
          { labeled: 9, protocol: 'lightning', total: 11, unlabeled: 2 }
        ],
        uncreatedLayers: [],
        useZeroPadding: false,
        watchOnlyBalanceSats: 1_500_000
      },
      id: 'signer-multilayer',
      label: 'Multi-Layer Active',
      subtitle: 'BTC + Ark expiry alert + Ecash + LN + Nostr'
    },
    {
      data: {
        agentSessions: {
          active: true,
          summary: {
            activeSessions: 3,
            lastReplyCostSats: 42,
            latestPeerName: 'pi-agent',
            latestStatusLabel: 'Waiting for PSBT signature',
            pendingSignatures: 2,
            workingCount: 1
          }
        },
        ark: {
          accountCount: 2,
          active: true,
          boardingSats: 0,
          needsRefreshSats: 95_000,
          onchainSats: 0,
          pendingSats: 40_000,
          spendableSats: 810_000,
          totalSats: 945_000,
          vtxoCount: 8
        },
        bitcoin: {
          accountCount: 4,
          active: true,
          balanceSats: 14_920_000,
          mempoolPendingSats: 120_000,
          syncingCount: 0,
          topAccountName: 'Treasury 3-of-5',
          utxoCount: 23,
          watchOnlyCount: 2
        },
        branta: { active: true, mode: 'always', verifiedCount: 19 },
        btcPrice: 98_600,
        calendar: {
          active: true,
          reminders: [
            {
              dateLabel: 'Today',
              id: 'cal-full-1',
              invited: true,
              timeLabel: '16:30',
              title: 'Multisig Quorum Signing Call'
            },
            {
              dateLabel: 'Tomorrow',
              id: 'cal-full-2',
              timeLabel: '09:00',
              title: 'Quarterly Cold-Key Check'
            },
            {
              dateLabel: 'Fri',
              id: 'cal-full-3',
              invited: true,
              timeLabel: '19:00',
              title: 'Bitcoin Dev Meetup (NIP-52)'
            }
          ],
          upcomingCount: 3
        },
        currencyUnit: 'sats',
        ecash: {
          accountCount: 2,
          active: true,
          balanceSats: 215_400,
          connectedMints: 3,
          includedInTotal: true,
          mintCount: 3,
          mintStatuses: [true, true, true]
        },
        excludedPasswordProtectedCount: 3,
        fiatCurrency: 'USD',
        lightning: {
          active: true,
          alias: 'citadel-lnd',
          balanceSats: 1_850_000,
          channelCount: 9,
          includedInTotal: true,
          isConnected: true,
          localBalanceSats: 1_550_000,
          onchainBalanceSats: 300_000,
          remoteBalanceSats: 2_100_000
        },
        network: 'bitcoin',
        nostr: {
          active: true,
          activeAlias: 'pedro',
          identityCount: 3,
          nip46PendingCount: 1,
          nip46SessionCount: 5,
          relayConnected: true
        },
        privacyMode: false,
        totalBalanceSats: 17_930_400,
        txLabels: [
          { labeled: 31, protocol: 'bitcoin', total: 36, unlabeled: 5 },
          { labeled: 11, protocol: 'ark', total: 14, unlabeled: 3 },
          { labeled: 8, protocol: 'ecash', total: 10, unlabeled: 2 },
          { labeled: 19, protocol: 'lightning', total: 22, unlabeled: 3 }
        ],
        uncreatedLayers: [],
        useZeroPadding: false,
        watchOnlyBalanceSats: 9_400_000
      },
      id: 'signer-power-user',
      label: 'Full Power User',
      subtitle: 'All layers + Calendar + Agent Signing + Branta'
    }
  ]

export const EXPLORER_DESIGN_SCENARIOS: DashboardDesignScenario<ExplorerDashboardData>[] =
  [
    {
      data: {
        backend: 'electrum',
        blockHashShort: null,
        blockHeight: null,
        connected: false,
        difficulty: {
          estimatedChangePercent: null,
          progressPercent: 0,
          remainingBlocks: null
        },
        fees: { economy: null, fast: null, medium: null },
        halving: {
          estimatedDays: null,
          progressPercent: 0,
          remainingBlocks: null
        },
        mempool: { fillRatio: null, txCount: null, vsizeMb: null },
        minutesSinceBlock: null,
        network: 'bitcoin',
        networkFallback: false,
        preferredNetwork: 'bitcoin',
        serverName: 'Bull Bitcoin Electrum',
        serverPrivacy: 'public',
        serverUrl: 'ssl://electrum.bullbitcoin.com:50002'
      },
      id: 'explorer-offline',
      label: 'Offline · Disconnected',
      subtitle: 'Graceful disconnected fallback layout'
    },
    {
      data: {
        backend: 'electrum',
        blockHashShort: '000000…8f4c2a',
        blockHeight: 894_312,
        connected: true,
        difficulty: {
          estimatedChangePercent: 1.4,
          progressPercent: 62,
          remainingBlocks: 766
        },
        fees: { economy: 2, fast: 6, medium: 4 },
        halving: {
          estimatedDays: 1081,
          progressPercent: 26,
          remainingBlocks: 155_688
        },
        mempool: { fillRatio: 0.24, txCount: 14_820, vsizeMb: 18.4 },
        minutesSinceBlock: 4,
        network: 'bitcoin',
        networkFallback: false,
        preferredNetwork: 'bitcoin',
        serverName: 'Private Electrs',
        serverPrivacy: 'private',
        serverUrl: 'ssl://electrs.local:50002'
      },
      id: 'explorer-calm',
      label: 'Calm Mempool · Private Electrs',
      subtitle: 'Low fees, blue private server status'
    },
    {
      data: {
        backend: 'rpc',
        blockHashShort: '000000…e1b904',
        blockHeight: 894_318,
        connected: true,
        difficulty: {
          estimatedChangePercent: 4.8,
          progressPercent: 89,
          remainingBlocks: 221
        },
        fees: { economy: 28, fast: 74, medium: 48 },
        halving: {
          estimatedDays: 1081,
          progressPercent: 26,
          remainingBlocks: 155_682
        },
        mempool: { fillRatio: 0.91, txCount: 184_320, vsizeMb: 274.6 },
        minutesSinceBlock: 21,
        network: 'bitcoin',
        networkFallback: false,
        preferredNetwork: 'bitcoin',
        serverName: 'Home Bitcoin Core RPC',
        serverPrivacy: 'node',
        serverUrl: 'http://192.168.1.42:8332'
      },
      id: 'explorer-congestion',
      label: 'High Fee Spike · Core RPC',
      subtitle: 'Congested mempool & green own-node status'
    },
    {
      data: {
        backend: 'esplora',
        blockHashShort: '000000…0c37f1',
        blockHeight: 249_840,
        connected: true,
        difficulty: {
          estimatedChangePercent: -0.6,
          progressPercent: 44,
          remainingBlocks: 1128
        },
        fees: { economy: 1, fast: 2, medium: 1 },
        halving: {
          estimatedDays: 1181,
          progressPercent: 19,
          remainingBlocks: 170_160
        },
        mempool: { fillRatio: 0.08, txCount: 312, vsizeMb: 0.9 },
        minutesSinceBlock: 2,
        network: 'signet',
        networkFallback: true,
        preferredNetwork: 'bitcoin',
        serverName: 'Mutinynet / Signet Esplora',
        serverPrivacy: 'public',
        serverUrl: 'https://mempool.space/signet/api'
      },
      id: 'explorer-signet',
      label: 'Signet · Public Esplora',
      subtitle: 'Non-mainnet badge & yellow public server status'
    }
  ]

export const CONVERTER_DESIGN_SCENARIOS: DashboardDesignScenario<ConverterDashboardData>[] =
  [
    {
      data: {
        blockHeight: null,
        btcPrice: 0,
        energy: {
          configured: false,
          miningAddress: '',
          opReturnContent: '',
          rpcUrl: ''
        },
        fetchCurrentPrices: false,
        fiatCurrency: 'USD',
        halvingProgressPercent: 0,
        halvingRemainingBlocks: null,
        nextHalvingTimestampSec: null,
        priceChart: {
          maxPrice: null,
          minPrice: null,
          periodChangePercent: null,
          periodDays: 90,
          points: [],
          source: 'none',
          sourceLabel: ''
        },
        priceSource: 'none',
        priceSourceLabel: '',
        privacyMode: false,
        quickPresets: CONVERTER_QUICK_PRESETS,
        satsPerFiatUnit: 0
      },
      id: 'converter-offline',
      label: 'Minimal · Price Fetch Off',
      subtitle: 'Missing local & remote price data state'
    },
    {
      data: {
        blockHeight: 894_312,
        btcPrice: 94_200,
        energy: {
          configured: false,
          miningAddress: '',
          opReturnContent: '',
          rpcUrl: ''
        },
        fetchCurrentPrices: true,
        fiatCurrency: 'USD',
        halvingProgressPercent: 26,
        halvingRemainingBlocks: 155_688,
        nextHalvingTimestampSec: 1_838_000_000,
        priceChart: {
          maxPrice: 94_200,
          minPrice: 79_128,
          periodChangePercent: 19,
          periodDays: 90,
          points: makeSampleSeries(94_200),
          source: 'remote',
          sourceLabel: 'Mempool + Local'
        },
        priceSource: 'remote',
        priceSourceLabel: 'Mempool',
        privacyMode: false,
        quickPresets: CONVERTER_QUICK_PRESETS,
        satsPerFiatUnit: SATS_PER_BITCOIN / 94_200
      },
      id: 'converter-usd',
      label: 'Standard · USD Live',
      subtitle: 'Live BTC/USD + 90d chart + quick presets'
    },
    {
      data: {
        blockHeight: 894_318,
        btcPrice: 87_650,
        energy: {
          configured: true,
          miningAddress: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
          opReturnContent: 'Satsigner Solo Block',
          rpcUrl: 'http://192.168.1.42:8332'
        },
        fetchCurrentPrices: true,
        fiatCurrency: 'EUR',
        halvingProgressPercent: 26,
        halvingRemainingBlocks: 155_682,
        nextHalvingTimestampSec: 1_838_000_000,
        priceChart: {
          maxPrice: 87_650,
          minPrice: 73_626,
          periodChangePercent: 19,
          periodDays: 90,
          points: makeSampleSeries(87_650),
          source: 'local',
          sourceLabel: 'Local bundle'
        },
        priceSource: 'local',
        priceSourceLabel: 'Local bundle',
        privacyMode: false,
        quickPresets: CONVERTER_QUICK_PRESETS,
        satsPerFiatUnit: SATS_PER_BITCOIN / 87_650
      },
      id: 'converter-eur-energy',
      label: 'EUR + Local Bundle + Energy',
      subtitle: 'Local bundled price fallback + RPC mining'
    },
    {
      data: {
        blockHeight: 894_400,
        btcPrice: 14_320_000,
        energy: {
          configured: true,
          miningAddress:
            'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
          opReturnContent: '21M',
          rpcUrl: 'http://umbrel.local:8332'
        },
        fetchCurrentPrices: true,
        fiatCurrency: 'JPY',
        halvingProgressPercent: 26,
        halvingRemainingBlocks: 155_600,
        nextHalvingTimestampSec: 1_838_000_000,
        priceChart: {
          maxPrice: 14_320_000,
          minPrice: 12_028_800,
          periodChangePercent: 19,
          periodDays: 90,
          points: makeSampleSeries(14_320_000),
          source: 'remote',
          sourceLabel: 'Mempool + Local'
        },
        priceSource: 'remote',
        priceSourceLabel: 'Mempool',
        privacyMode: false,
        quickPresets: CONVERTER_QUICK_PRESETS,
        satsPerFiatUnit: SATS_PER_BITCOIN / 14_320_000
      },
      id: 'converter-jpy',
      label: 'JPY · Full Converter',
      subtitle: 'High-denomination fiat + active energy + clock'
    }
  ]

export function getNextScenarioIndex(current: number, total: number): number {
  if (total <= 1) {
    return 0
  }
  return (current + 1) % total
}
