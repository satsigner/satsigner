import { SATS_PER_BITCOIN } from '@/constants/btc'
import type {
  ConverterDashboardData,
  DashboardDesignScenario,
  ExplorerDashboardData,
  SignerDashboardData
} from '@/types/ui/dashboard'

const DEFAULT_CONVERTER_PRESETS = [
  { label: '10k sats', sats: 10_000 },
  { label: '100k sats', sats: 100_000 },
  { label: '1M sats', sats: 1_000_000 },
  { label: '0.1 BTC', sats: 10_000_000 }
]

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
          needsRefreshSats: 0,
          pendingSats: 0,
          spendableSats: 0,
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
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          mintCount: 0
        },
        excludedPasswordProtectedCount: 0,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          isConnected: false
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
        uncreatedLayers: ['bitcoin', 'ark', 'ecash', 'lightning', 'nostr'],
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
          needsRefreshSats: 0,
          pendingSats: 0,
          spendableSats: 0,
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
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          mintCount: 0
        },
        excludedPasswordProtectedCount: 0,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          isConnected: false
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
        uncreatedLayers: ['ark', 'ecash', 'lightning', 'nostr'],
        watchOnlyBalanceSats: 0
      },
      id: 'signer-minimal-btc',
      label: 'Minimal · BTC Only',
      subtitle: 'Single Bitcoin wallet expanded cleanly'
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
          needsRefreshSats: 0,
          pendingSats: 25_000,
          spendableSats: 185_000,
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
        ecash: {
          accountCount: 0,
          active: false,
          balanceSats: 0,
          connectedMints: 0,
          mintCount: 0
        },
        excludedPasswordProtectedCount: 2,
        fiatCurrency: 'USD',
        lightning: {
          active: false,
          balanceSats: 0,
          channelCount: 0,
          isConnected: false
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
        uncreatedLayers: ['ecash', 'lightning', 'nostr'],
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
          needsRefreshSats: 140_000,
          pendingSats: 15_000,
          spendableSats: 390_000,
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
        ecash: {
          accountCount: 1,
          active: true,
          balanceSats: 84_500,
          connectedMints: 2,
          mintCount: 2
        },
        excludedPasswordProtectedCount: 1,
        fiatCurrency: 'EUR',
        lightning: {
          active: true,
          alias: 'satsigner-node',
          balanceSats: 620_000,
          channelCount: 4,
          isConnected: true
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
        totalBalanceSats: 3_949_500,
        uncreatedLayers: [],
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
          needsRefreshSats: 95_000,
          pendingSats: 40_000,
          spendableSats: 810_000,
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
        ecash: {
          accountCount: 2,
          active: true,
          balanceSats: 215_400,
          connectedMints: 3,
          mintCount: 3
        },
        excludedPasswordProtectedCount: 3,
        fiatCurrency: 'USD',
        lightning: {
          active: true,
          alias: 'citadel-lnd',
          balanceSats: 1_850_000,
          channelCount: 9,
          isConnected: true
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
        totalBalanceSats: 17_835_400,
        uncreatedLayers: [],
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
        mempool: { fillRatio: 0, txCount: null, vsizeMb: null },
        minutesSinceBlock: null,
        network: 'bitcoin',
        networkFallback: false,
        preferredNetwork: 'bitcoin',
        serverName: 'Bull Bitcoin Electrum',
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
        serverName: 'Bull Bitcoin Electrum',
        serverUrl: 'ssl://electrum.bullbitcoin.com:50002'
      },
      id: 'explorer-calm',
      label: 'Calm Mempool · Mainnet',
      subtitle: 'Low fees, healthy Electrum connection'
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
        serverUrl: 'http://192.168.1.42:8332'
      },
      id: 'explorer-congestion',
      label: 'High Fee Spike · Core RPC',
      subtitle: 'Congested mempool & warning accents'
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
        serverUrl: 'https://mempool.space/signet/api'
      },
      id: 'explorer-signet',
      label: 'Signet · Esplora',
      subtitle: 'Non-mainnet badge & lightweight mempool'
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
        halvingRemainingBlocks: null,
        nextHalvingTimestampSec: null,
        quickPresets: DEFAULT_CONVERTER_PRESETS,
        satsPerFiatUnit: 0
      },
      id: 'converter-offline',
      label: 'Minimal · Price Fetch Off',
      subtitle: 'Offline privacy mode & unconfigured energy'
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
        halvingRemainingBlocks: 155_688,
        nextHalvingTimestampSec: 1_838_000_000,
        quickPresets: DEFAULT_CONVERTER_PRESETS,
        satsPerFiatUnit: Math.round(SATS_PER_BITCOIN / 94_200)
      },
      id: 'converter-usd',
      label: 'Standard · USD Live',
      subtitle: 'Live BTC/USD + quick presets'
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
        halvingRemainingBlocks: 155_682,
        nextHalvingTimestampSec: 1_838_000_000,
        quickPresets: DEFAULT_CONVERTER_PRESETS,
        satsPerFiatUnit: Math.round(SATS_PER_BITCOIN / 87_650)
      },
      id: 'converter-eur-energy',
      label: 'EUR + Solo Mining Energy',
      subtitle: 'Configured RPC mining block template'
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
        halvingRemainingBlocks: 155_600,
        nextHalvingTimestampSec: 1_838_000_000,
        quickPresets: DEFAULT_CONVERTER_PRESETS,
        satsPerFiatUnit: Math.round(SATS_PER_BITCOIN / 14_320_000)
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
