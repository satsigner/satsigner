import { createHash } from 'node:crypto'
import net from 'node:net'
import tls from 'node:tls'

import { SAMPLE_SIGNET_ACCOUNT } from './test-sandbox.mjs'

export const DEFAULT_SIGNET_ELECTRUM_URL = 'ssl://mempool.space:60602'

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const DEFAULT_TIMEOUT_MS = 10_000

export function parseElectrumUrl(rawUrl = DEFAULT_SIGNET_ELECTRUM_URL) {
  const input = String(rawUrl || DEFAULT_SIGNET_ELECTRUM_URL).trim()
  const match = /^(ssl|tls|tcp):\/\/([^:/]+):(\d+)$/i.exec(input)
  if (!match) {
    throw new Error(
      `Invalid Electrum URL "${input}". Expected ssl://host:port or tcp://host:port`
    )
  }
  const scheme = match[1].toLowerCase()
  const host = match[2]
  const port = Number(match[3])
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`Invalid Electrum port: ${match[3]}`)
  }
  return {
    host,
    port,
    scheme,
    tls: scheme !== 'tcp',
    url: `${scheme === 'tcp' ? 'tcp' : 'ssl'}://${host}:${port}`
  }
}

export function decodeBech32Address(address) {
  const lower = String(address || '').trim().toLowerCase()
  const sep = lower.lastIndexOf('1')
  if (sep < 1 || sep + 7 > lower.length) {
    throw new Error(`Invalid bech32 address: ${address}`)
  }
  const hrp = lower.slice(0, sep)
  const data = []
  for (let i = sep + 1; i < lower.length - 6; i += 1) {
    const val = BECH32_CHARSET.indexOf(lower[i])
    if (val === -1) {
      throw new Error(`Invalid bech32 character in address: ${address}`)
    }
    data.push(val)
  }
  const witnessVersion = data[0]
  let acc = 0
  let bits = 0
  const program = []
  for (let i = 1; i < data.length; i += 1) {
    acc = (acc << 5) | data[i]
    bits += 5
    while (bits >= 8) {
      bits -= 8
      program.push((acc >> bits) & 0xff)
    }
  }
  if (program.length < 2 || program.length > 40) {
    throw new Error(`Invalid witness program length for address: ${address}`)
  }
  return {
    hrp,
    program: Buffer.from(program),
    witnessVersion
  }
}

export function addressToElectrumScriptHash(address) {
  const { program, witnessVersion } = decodeBech32Address(address)
  const versionOp = witnessVersion === 0 ? 0x00 : 0x50 + witnessVersion
  const scriptPubKey = Buffer.concat([
    Buffer.from([versionOp, program.length]),
    program
  ])
  return createHash('sha256')
    .update(scriptPubKey)
    .digest()
    .reverse()
    .toString('hex')
}

export function electrumBatchCall(
  electrumUrl,
  calls,
  { timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const target = parseElectrumUrl(electrumUrl)
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (err, value) => {
      if (settled) {
        return
      }
      settled = true
      socket.destroy()
      if (err) {
        reject(err)
      } else {
        resolve(value)
      }
    }

    const onConnect = () => {
      for (const call of calls) {
        socket.write(`${JSON.stringify(call)}\n`)
      }
    }

    const socket = target.tls
      ? tls.connect(
          {
            host: target.host,
            port: target.port,
            rejectUnauthorized: true,
            servername: target.host
          },
          onConnect
        )
      : net.connect({ host: target.host, port: target.port }, onConnect)

    socket.setTimeout(timeoutMs)
    socket.on('timeout', () => {
      finish(new Error(`Electrum timeout after ${timeoutMs}ms (${target.url})`))
    })
    socket.on('error', (err) => finish(err))

    let buffer = ''
    const byId = new Map()

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let newlineIdx = buffer.indexOf('\n')
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim()
        buffer = buffer.slice(newlineIdx + 1)
        if (line) {
          try {
            const msg = JSON.parse(line)
            if (msg.id !== undefined) {
              byId.set(msg.id, msg)
            }
          } catch (err) {
            finish(new Error(`Invalid Electrum JSON response: ${err.message}`))
            return
          }
        }
        newlineIdx = buffer.indexOf('\n')
      }

      if (byId.size >= calls.length) {
        finish(
          null,
          calls.map((c) => byId.get(c.id))
        )
      }
    })

    socket.on('end', () => {
      if (!settled) {
        finish(new Error(`Electrum closed early (${byId.size}/${calls.length})`))
      }
    })
  })
}

export async function syncSampleAccountFromElectrum({
  addresses = [
    SAMPLE_SIGNET_ACCOUNT.receiveAddress,
    'tb1q05xzzxqwq45f7zf52r6jm5j6ty6l9hc3k3jmls'
  ],
  electrumUrl = DEFAULT_SIGNET_ELECTRUM_URL,
  rpcCall = electrumBatchCall,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  const uniqueAddresses = [...new Set(addresses.filter(Boolean))]
  const parsed = parseElectrumUrl(electrumUrl)

  const calls = [
    {
      id: 1,
      jsonrpc: '2.0',
      method: 'server.version',
      params: ['satsigner-model-sandbox', '1.4']
    },
    {
      id: 2,
      jsonrpc: '2.0',
      method: 'blockchain.headers.subscribe',
      params: []
    },
    {
      id: 3,
      jsonrpc: '2.0',
      method: 'blockchain.estimatefee',
      params: [2]
    }
  ]

  const scripthashes = uniqueAddresses.map((addr) => ({
    address: addr,
    scripthash: addressToElectrumScriptHash(addr)
  }))

  let nextId = 10
  const addrCallIds = []
  for (const item of scripthashes) {
    const balId = nextId
    const utxoId = nextId + 1
    nextId += 2
    addrCallIds.push({ address: item.address, balId, utxoId })
    calls.push(
      {
        id: balId,
        jsonrpc: '2.0',
        method: 'blockchain.scripthash.get_balance',
        params: [item.scripthash]
      },
      {
        id: utxoId,
        jsonrpc: '2.0',
        method: 'blockchain.scripthash.listunspent',
        params: [item.scripthash]
      }
    )
  }

  const responses = await rpcCall(parsed.url, calls, { timeoutMs })
  const byId = new Map(responses.map((r) => [r?.id, r]))

  const versionRes = byId.get(1)
  const tipRes = byId.get(2)
  const feeRes = byId.get(3)

  const blockHeight = Number(tipRes?.result?.height || 0)
  const rawFeeBtcPerKb = Number(feeRes?.result)
  const estimatedFeeSatVb =
    Number.isFinite(rawFeeBtcPerKb) && rawFeeBtcPerKb > 0
      ? Math.max(1, Number(((rawFeeBtcPerKb * 1e8) / 1000).toFixed(2)))
      : 1

  const utxos = []
  let confirmedSats = 0
  let unconfirmedSats = 0

  for (const entry of addrCallIds) {
    const bal = byId.get(entry.balId)?.result || {}
    confirmedSats += Number(bal.confirmed || 0)
    unconfirmedSats += Number(bal.unconfirmed || 0)

    const list = byId.get(entry.utxoId)?.result || []
    for (const item of list) {
      const confirmations =
        item.height > 0 && blockHeight >= item.height
          ? blockHeight - item.height + 1
          : 0
      utxos.push({
        address: entry.address,
        confirmations,
        height: item.height,
        kyc: false,
        label: 'Live Signet UTXO (Electrum)',
        outpoint: `${item.tx_hash}:${item.tx_pos}`,
        valueSats: Number(item.value)
      })
    }
  }

  const account = {
    ...SAMPLE_SIGNET_ACCOUNT,
    balanceSats: confirmedSats + unconfirmedSats,
    confirmedSats,
    electrum: {
      blockHeight,
      estimatedFeeSatVb,
      serverUrl: parsed.url,
      serverVersion: Array.isArray(versionRes?.result)
        ? versionRes.result.join(' / ')
        : String(versionRes?.result || ''),
      syncedAt: new Date().toISOString()
    },
    source: 'electrum-signet-live',
    unconfirmedSats,
    utxos
  }

  return account
}
