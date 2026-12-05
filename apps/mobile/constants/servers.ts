import type { Network, Server } from '@/types/settings/blockchain'

export const servers: Server[] = [
  // BITCOIN (MAINNET)
  // Every ssl:// Electrum preset must present a CA-verified certificate
  // because VerifyingTLSSocket enforces rejectUnauthorized: true.
  {
    backend: 'electrum',
    name: 'Bull Bitcoin',
    network: 'bitcoin',
    url: 'ssl://electrum.bullbitcoin.com:50002'
  },
  {
    backend: 'electrum',
    name: 'Blockstream',
    network: 'bitcoin',
    url: 'ssl://electrum.blockstream.info:50002'
  },
  {
    backend: 'electrum',
    name: 'Cake Wallet',
    network: 'bitcoin',
    url: 'ssl://btc-electrum.cakewallet.com:50002'
  },
  {
    backend: 'electrum',
    name: 'ACINQ',
    network: 'bitcoin',
    url: 'ssl://electrum.acinq.co:50002'
  },
  {
    backend: 'electrum',
    name: 'Stack Wallet',
    network: 'bitcoin',
    url: 'ssl://bitcoin.stackwallet.com:50002'
  },
  {
    backend: 'electrum',
    name: 'BlueWallet',
    network: 'bitcoin',
    url: 'ssl://electrum2.bluewallet.io:443'
  },
  {
    backend: 'esplora',
    name: 'Mempool',
    network: 'bitcoin',
    url: 'https://mempool.space/api'
  },
  {
    backend: 'esplora',
    name: 'Blockstream',
    network: 'bitcoin',
    url: 'https://blockstream.info/api'
  },
  // SIGNET
  {
    backend: 'electrum',
    name: 'Mempool',
    network: 'signet',
    url: 'ssl://mempool.space:60602'
  },
  {
    backend: 'esplora',
    name: 'Mempool',
    network: 'signet',
    url: 'https://mempool.space/signet/api'
  },
  {
    backend: 'esplora',
    name: 'Blockstream',
    network: 'signet',
    url: 'https://blockstream.info/signet/api'
  },
  {
    backend: 'esplora',
    name: 'Mutinynet',
    network: 'signet',
    url: 'https://mutinynet.com/api'
  },
  // TESTNET
  {
    backend: 'electrum',
    name: 'Mempool Testnet4',
    network: 'testnet',
    url: 'ssl://mempool.space:40002'
  },
  {
    backend: 'esplora',
    name: 'Mempool Testnet4',
    network: 'testnet',
    url: 'https://mempool.space/testnet4/api'
  }
]

export const MempoolServers: Record<Network, Server['url']> = {
  bitcoin: 'https://mempool.space/api',
  signet: 'https://mempool.space/signet/api',
  testnet: 'https://mempool.space/testnet4/api'
}

export const MEMPOOL_SERVER_BY_CORE_CHAIN: Record<string, Server['url']> = {
  main: MempoolServers.bitcoin,
  signet: MempoolServers.signet,
  test: MempoolServers.testnet
}
