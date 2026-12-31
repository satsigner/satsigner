import {
  classifyUrl,
  getChainApiTag,
  getElectrumTag,
  getLndEvent,
  getRpcTag
} from '@/utils/networkLog/classify'

describe('classifyUrl', () => {
  it.each([
    ['https://mint.example/v1/keysets', 'ecashMintKeysFetch'],
    ['https://mint.example/v1/info', 'ecashMintInfoFetch'],
    ['https://mint.example/v1/mint/quote/bolt11', 'ecashMintQuote'],
    ['https://mint.example/v1/mint/bolt11', 'ecashProofsMint'],
    ['https://mint.example/v1/melt/quote/bolt11/id', 'ecashMeltQuote'],
    ['https://mint.example/v1/melt/bolt11', 'ecashProofsMelt'],
    ['https://mint.example/v1/swap', 'ecashProofsSwap'],
    ['wss://mint.example/v1/ws', 'ecashMintSubscribe'],
    ['wss://relay.example', 'nostrRelayConnect'],
    ['https://guardrail.branta.pro/v2/payments/x', 'brantaPayeeLookup'],
    ['https://api.branta.pro/v2/payments/x', 'brantaPayeeLookup'],
    ['https://branta.pro.evil.example/', 'unknownRequest'],
    ['https://example.com/', 'unknownRequest']
  ])('%s -> %s', (url, event) => {
    expect(classifyUrl(url)).toBe(event)
  })
})

describe('getChainApiTag', () => {
  it.each([
    ['/tx', 'POST', 'bitcoinTransactionBroadcast'],
    ['/tx/1/hex', 'GET', 'bitcoinTransactionFetch'],
    ['/address/1/utxo', 'GET', 'bitcoinAddressFetch'],
    ['/blocks/tip/height', 'GET', 'bitcoinBlockFetch'],
    ['/block-height/1', 'GET', 'bitcoinBlockFetch'],
    ['/fee-estimates', 'GET', 'bitcoinFeeFetch'],
    ['/v1/fees/recommended', 'GET', 'bitcoinFeeFetch'],
    ['/v1/prices', 'GET', 'priceFetch'],
    ['/v1/historical-price?currency=USD', 'GET', 'priceFetch'],
    ['/v1/difficulty-adjustment', 'GET', 'bitcoinMiningFetch'],
    ['/v1/mining/hashrate/1d', 'GET', 'bitcoinMiningFetch'],
    ['/v1/statistics/2h', 'GET', 'bitcoinMempoolFetch'],
    ['/mempool/recent', 'GET', 'bitcoinMempoolFetch']
  ])('%s %s -> %s', (path, method, event) => {
    expect(getChainApiTag(path, method).event).toBe(event)
  })
})

describe('getElectrumTag', () => {
  it.each([
    ['blockchain.transaction.broadcast', 'bitcoinTransactionBroadcast'],
    ['blockchain.transaction.get', 'bitcoinTransactionFetch'],
    ['blockchain.scripthash.get_history', 'bitcoinAddressFetch'],
    ['blockchain.scripthash.subscribe', 'bitcoinAddressFetch'],
    ['blockchain.block.header', 'bitcoinBlockFetch'],
    ['blockchain.headers.subscribe', 'bitcoinBlockFetch'],
    ['mempool.get_fee_histogram', 'bitcoinMempoolFetch'],
    ['server.version', 'bitcoinServerInfoFetch'],
    ['server.ping', 'bitcoinServerInfoFetch'],
    ['server.banner', 'bitcoinServerInfoFetch'],
    ['blockchain.scripthash.get_balance', 'bitcoinAddressFetch'],
    ['blockchain.scripthash.get_mempool', 'bitcoinAddressFetch'],
    ['blockchain.scripthash.listunspent', 'bitcoinAddressFetch']
  ])('%s -> %s', (operation, event) => {
    expect(getElectrumTag(operation, 'explorer')).toStrictEqual({
      context: 'explorer',
      event,
      operation
    })
  })
})

describe('getRpcTag', () => {
  it.each([
    ['sendrawtransaction', 'bitcoinTransactionBroadcast'],
    ['getrawtransaction', 'bitcoinTransactionFetch'],
    ['getblock', 'bitcoinBlockFetch'],
    ['getblockchaininfo', 'bitcoinServerInfoFetch'],
    ['getblocktemplate', 'bitcoinMiningFetch'],
    ['estimatesmartfee', 'bitcoinFeeFetch'],
    ['importdescriptors', 'bitcoinCoreWalletRequest'],
    ['getblockhash', 'bitcoinBlockFetch'],
    ['getblockcount', 'bitcoinBlockFetch'],
    ['getnetworkinfo', 'bitcoinServerInfoFetch'],
    ['getindexinfo', 'bitcoinServerInfoFetch'],
    ['getmempoolinfo', 'bitcoinMempoolFetch'],
    ['gettxout', 'bitcoinTransactionFetch'],
    ['submitblock', 'bitcoinMiningFetch'],
    ['getmininginfo', 'bitcoinMiningFetch'],
    ['getwalletinfo', 'bitcoinCoreWalletRequest'],
    ['listtransactions', 'bitcoinCoreWalletRequest'],
    ['listsinceblock', 'bitcoinCoreWalletRequest'],
    ['listunspent', 'bitcoinCoreWalletRequest'],
    ['gettransaction', 'bitcoinCoreWalletRequest'],
    ['listdescriptors', 'bitcoinCoreWalletRequest'],
    ['rescanblockchain', 'bitcoinCoreWalletRequest'],
    ['abortrescan', 'bitcoinCoreWalletRequest'],
    ['createpsbt', 'bitcoinCoreWalletRequest'],
    ['walletprocesspsbt', 'bitcoinCoreWalletRequest'],
    ['getdescriptorinfo', 'bitcoinCoreWalletRequest'],
    ['listwallets', 'bitcoinCoreWalletRequest'],
    ['loadwallet', 'bitcoinCoreWalletRequest'],
    ['createwallet', 'bitcoinCoreWalletRequest']
  ])('%s -> %s', (operation, event) => {
    expect(getRpcTag(operation).event).toBe(event)
  })
})

describe('getLndEvent', () => {
  it.each([
    ['/v1/getinfo', 'lightningNodeInfoFetch'],
    ['/v1/channels/transactions', 'lightningPaymentRequest'],
    ['/v1/channels/backup/1/0', 'lightningChannelRequest'],
    ['/v1/invoices', 'lightningInvoiceFetch'],
    ['/v1/other', 'lightningNodeRequest']
  ])('%s -> %s', (path, event) => {
    expect(getLndEvent(path)).toBe(event)
  })
})
