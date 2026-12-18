import {
  DEFAULT_MAINNET_ELECTRUM_NAME,
  DEFAULT_MAINNET_ELECTRUM_URL
} from '@/config/servers'
import { servers } from '@/constants/servers'
import { useBlockchainStore } from '@/store/blockchain'
import type { Server } from '@/types/settings/blockchain'

const CREDENTIALS = { password: 'hunter2', username: 'satoshi' }

describe('blockchain store - default servers', () => {
  it('defaults bitcoin mainnet to Bull Bitcoin Electrum', () => {
    const { bitcoin } = useBlockchainStore.getInitialState().configs
    expect(bitcoin.server).toStrictEqual({
      backend: 'electrum',
      name: DEFAULT_MAINNET_ELECTRUM_NAME,
      network: 'bitcoin',
      url: DEFAULT_MAINNET_ELECTRUM_URL
    })
  })

  it('includes the default mainnet server in the preset list', () => {
    const { bitcoin } = useBlockchainStore.getInitialState().configs
    expect(servers).toContainEqual(bitcoin.server)
  })
})

describe('blockchain store - stripAllRpcCredentials', () => {
  it('removes rpcCredentials from every network config and every custom server', () => {
    const { updateServer, addCustomServer, stripAllRpcCredentials } =
      useBlockchainStore.getState()

    updateServer('bitcoin', {
      backend: 'rpc',
      name: 'Node',
      network: 'bitcoin',
      rpcCredentials: CREDENTIALS,
      url: 'http://localhost:8332'
    })

    const customServer: Server = {
      backend: 'rpc',
      name: 'Custom Node',
      network: 'signet',
      rpcCredentials: CREDENTIALS,
      url: 'http://localhost:38332'
    }
    addCustomServer(customServer)

    stripAllRpcCredentials()

    const state = useBlockchainStore.getState()
    for (const network of ['bitcoin', 'testnet', 'signet'] as const) {
      expect(state.configs[network].server.rpcCredentials).toBeUndefined()
    }
    for (const server of state.customServers) {
      expect(server.rpcCredentials).toBeUndefined()
    }
    expect(state.customServers.length).toBeGreaterThan(0)
  })
})

describe('blockchain store - setSelectedNetwork', () => {
  it('forgets the next-block fee of the network it leaves', () => {
    const store = useBlockchainStore.getState()
    store.setSelectedNetwork('testnet')
    store.setNextBlockFee(80)

    store.setSelectedNetwork('bitcoin')

    expect(useBlockchainStore.getState().nextBlockFee).toBeNull()
  })

  it('forgets the chain tip of the network it leaves', () => {
    const store = useBlockchainStore.getState()
    store.setSelectedNetwork('signet')
    store.setLastKnownBlockHeight(330_361)

    store.setSelectedNetwork('bitcoin')

    expect(useBlockchainStore.getState().lastKnownBlockHeight).toBe(0)
  })

  it('keeps the fee when the same network is selected again', () => {
    const store = useBlockchainStore.getState()
    store.setSelectedNetwork('signet')
    store.setNextBlockFee(3)

    store.setSelectedNetwork('signet')

    expect(useBlockchainStore.getState().nextBlockFee).toBe(3)
  })
})

describe('blockchain store - updateCustomServer', () => {
  beforeEach(() => {
    useBlockchainStore.setState(useBlockchainStore.getInitialState(), true)
  })

  it('updates only the entry on the same backend', () => {
    const esplora: Server = {
      backend: 'esplora',
      name: 'Node',
      network: 'bitcoin',
      url: 'http://node.local:3002'
    }
    const rpc: Server = { ...esplora, backend: 'rpc' }
    const store = useBlockchainStore.getState()
    store.addCustomServer(rpc)
    store.addCustomServer(esplora)

    const updated = { ...esplora, isPrivate: true }
    store.updateCustomServer({ ...esplora }, updated)

    expect(useBlockchainStore.getState().customServers).toStrictEqual([
      rpc,
      updated
    ])
  })
})

describe('blockchain store - removeCustomServer', () => {
  const customServer: Server = {
    backend: 'electrum',
    name: 'QA del',
    network: 'signet',
    url: 'tcp://mempool.space:60603'
  }

  beforeEach(() => {
    useBlockchainStore.setState(useBlockchainStore.getInitialState(), true)
  })

  it('removes an inactive custom server and returns true', () => {
    const store = useBlockchainStore.getState()
    store.addCustomServer(customServer)

    const removed = useBlockchainStore
      .getState()
      .removeCustomServer({ ...customServer })

    expect(removed).toBe(true)
    expect(useBlockchainStore.getState().customServers).toStrictEqual([])
  })

  it('refuses to remove the active custom server for its network', () => {
    const store = useBlockchainStore.getState()
    store.addCustomServer(customServer)
    store.updateServer('signet', customServer)

    const removed = useBlockchainStore
      .getState()
      .removeCustomServer(customServer)

    expect(removed).toBe(false)
    expect(useBlockchainStore.getState().customServers).toStrictEqual([
      customServer
    ])
    expect(useBlockchainStore.getState().configs.signet.server).toStrictEqual(
      customServer
    )
  })

  it('removes a custom server that shares the active endpoint under another name', () => {
    const store = useBlockchainStore.getState()
    const { server: activeServer } = store.configs.signet
    store.addCustomServer({ ...activeServer, name: 'My mempool' })

    const removed = useBlockchainStore
      .getState()
      .removeCustomServer({ ...activeServer, name: 'My mempool' })

    expect(removed).toBe(true)
    expect(useBlockchainStore.getState().customServers).toStrictEqual([])
    expect(useBlockchainStore.getState().configs.signet.server).toStrictEqual(
      activeServer
    )
  })
})
