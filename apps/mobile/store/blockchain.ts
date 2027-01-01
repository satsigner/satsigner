import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'

import {
  DEFAULT_CONNECTION_TEST_INTERVAL_SECONDS,
  DEFAULT_MAINNET_ELECTRUM_NAME,
  DEFAULT_MAINNET_ELECTRUM_URL,
  DEFAULT_RETRIES,
  DEFAULT_STOP_GAP,
  DEFAULT_TIME_DIFF_BEFORE_AUTO_SYNC_MINUTES,
  DEFAULT_TIME_OUT,
  getBlockchainConfig,
  MEMPOOL_SIGNET_URL,
  MEMPOOL_TESTNET_URL
} from '@/config/servers'
import type { BlockchainConfig } from '@/config/servers'
import { MempoolServers } from '@/constants/servers'
import { mmkvStorage } from '@/storage/mmkv'
import { NetworkSchema } from '@/types/settings/blockchain'
import type {
  Backend,
  Config,
  Network,
  Server
} from '@/types/settings/blockchain'
import { isSameCustomServer, isSameServer } from '@/utils/server'
import { persistRpcCredentialsSafe } from '@/utils/serviceSecrets'

const NETWORKS: Network[] = NetworkSchema.options

type NetworkConfig = {
  server: Server
  config: Config
}

type BlockchainState = {
  lastKnownBlockHeight: number
  nextBlockFee: number | null
  selectedNetwork: Network
  configs: Record<Network, NetworkConfig>
  configsMempool: Record<Network, Server['url']>
  customServers: Server[]
}

type BlockchainAction = {
  setSelectedNetwork: (network: Network) => void
  updateServer: (network: Network, server: Server) => void
  updateConfig: (network: Network, config: Config) => void
  updateConfigMempool: (network: Network, url: Server['url']) => void
  addCustomServer: (server: Server) => void
  removeCustomServer: (server: Server) => boolean
  stripAllRpcCredentials: () => void
  updateCustomServer: (oldServer: Server, newServer: Server) => void
  getBlockchain: (network?: Network) => BlockchainConfig
  setLastKnownBlockHeight: (height: number) => void
  setNextBlockFee: (fee: number | null) => void
}

const createDefaultNetworkConfig = (
  network: Network,
  backend: Backend,
  url = '',
  name = `Default ${network}`
): NetworkConfig => ({
  config: {
    connectionMode: 'manual',
    connectionTestInterval: DEFAULT_CONNECTION_TEST_INTERVAL_SECONDS,
    retries: DEFAULT_RETRIES,
    stopGap: DEFAULT_STOP_GAP,
    timeDiffBeforeAutoSync: DEFAULT_TIME_DIFF_BEFORE_AUTO_SYNC_MINUTES,
    timeout: DEFAULT_TIME_OUT
  },
  server: {
    backend,
    name,
    network,
    url
  }
})

const useBlockchainStore = create<BlockchainState & BlockchainAction>()(
  persist(
    immer((set, get) => ({
      addCustomServer: (server) => {
        const { customServers } = get()
        set({ customServers: [...customServers, server] })
      },
      // Defaults apply only to fresh installs. Never silently migrate a
      // user's persisted server selection on upgrade without explicit consent:
      // switching endpoints leaks wallet addresses to a party they did not choose.
      configs: {
        bitcoin: createDefaultNetworkConfig(
          'bitcoin',
          'electrum',
          DEFAULT_MAINNET_ELECTRUM_URL,
          DEFAULT_MAINNET_ELECTRUM_NAME
        ),
        signet: createDefaultNetworkConfig(
          'signet',
          'electrum',
          MEMPOOL_SIGNET_URL,
          'Mempool'
        ),
        testnet: createDefaultNetworkConfig(
          'testnet',
          'esplora',
          MEMPOOL_TESTNET_URL,
          'Mempool'
        )
      },
      configsMempool: MempoolServers,
      customServers: [],
      getBlockchain: (network = get().selectedNetwork) => {
        const { server, config } = get().configs[network]

        return getBlockchainConfig(server.backend, server.url, {
          ...config,
          proxy: server.proxy
        })
      },
      lastKnownBlockHeight: 0,
      nextBlockFee: null,
      removeCustomServer: (server) => {
        const { configs, customServers } = get()
        if (isSameServer(configs[server.network].server, server)) {
          return false
        }
        set({
          customServers: customServers.filter(
            (sv) => !isSameCustomServer(sv, server)
          )
        })
        return true
      },
      selectedNetwork: 'signet',
      setLastKnownBlockHeight: (height: number) => {
        set({ lastKnownBlockHeight: height })
      },
      setNextBlockFee: (fee: number | null) => {
        set({ nextBlockFee: fee })
      },
      // The next-block fee and the tip belong to one network; keeping them
      // across a switch would prefill another network's fee, skew the
      // elevated-fee warning and count confirmations against another chain.
      setSelectedNetwork: (selectedNetwork) =>
        set((state) =>
          state.selectedNetwork === selectedNetwork
            ? state
            : { lastKnownBlockHeight: 0, nextBlockFee: null, selectedNetwork }
        ),
      stripAllRpcCredentials: () => {
        set((state) => {
          for (const network of NETWORKS) {
            const { rpcCredentials: _removed, ...rest } =
              state.configs[network].server
            state.configs[network].server = rest
          }
          state.customServers = state.customServers.map((server) => {
            const { rpcCredentials: _removed, ...rest } = server
            return rest
          })
        })
      },
      updateConfig: (network, config) => {
        set((state) => {
          state.configs[network].config = config
        })
      },
      updateConfigMempool: (network, config) => {
        set((state) => {
          state.configsMempool[network] = config
        })
      },
      updateCustomServer: (oldServer, newServer) => {
        const { customServers } = get()
        set({
          customServers: customServers.map((s) =>
            isSameCustomServer(s, oldServer) ? newServer : s
          )
        })
      },
      updateServer: (network, server) => {
        if (server.rpcCredentials) {
          void persistRpcCredentialsSafe(network, server.rpcCredentials)
        }
        set((state) => {
          state.configs[network].server = server
        })
      }
    })),
    {
      name: 'satsigner-blockchain',
      partialize: (state) => ({
        configs: {
          bitcoin: {
            ...state.configs.bitcoin,
            server: {
              ...state.configs.bitcoin.server,
              rpcCredentials: undefined
            }
          },
          signet: {
            ...state.configs.signet,
            server: {
              ...state.configs.signet.server,
              rpcCredentials: undefined
            }
          },
          testnet: {
            ...state.configs.testnet,
            server: {
              ...state.configs.testnet.server,
              rpcCredentials: undefined
            }
          }
        },
        configsMempool: state.configsMempool,
        customServers: state.customServers,
        selectedNetwork: state.selectedNetwork
      }),
      storage: createJSONStorage(() => mmkvStorage),
      version: 0
    }
  )
)

/** Manual mode means no request may start without the user asking for it. */
function isAutoConnection(
  network?: Network,
  state: BlockchainState = useBlockchainStore.getState()
) {
  return (
    state.configs[network ?? state.selectedNetwork].config.connectionMode ===
    'auto'
  )
}

export { isAutoConnection, useBlockchainStore }
