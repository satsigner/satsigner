import assert from 'node:assert/strict'
import test from 'node:test'

import { executeAgentToolCall } from './sandbox-executor.mjs'
import {
  DEFAULT_SIGNET_ELECTRUM_URL,
  addressToElectrumScriptHash,
  parseElectrumUrl,
  syncSampleAccountFromElectrum
} from './signet-electrum.mjs'
import { SAMPLE_SIGNET_ACCOUNT } from './test-sandbox.mjs'

test('parseElectrumUrl parses ssl and tcp URLs and rejects invalid ones', () => {
  const ssl = parseElectrumUrl(DEFAULT_SIGNET_ELECTRUM_URL)
  assert.equal(ssl.host, 'mempool.space')
  assert.equal(ssl.port, 60602)
  assert.equal(ssl.tls, true)

  const tcp = parseElectrumUrl('tcp://127.0.0.1:50001')
  assert.equal(tcp.tls, false)
  assert.equal(tcp.port, 50001)

  assert.throws(() => parseElectrumUrl('http://mempool.space:60602'))
})

test('addressToElectrumScriptHash produces deterministic 64-hex scripthash for Signet P2WPKH', () => {
  const sh = addressToElectrumScriptHash(SAMPLE_SIGNET_ACCOUNT.receiveAddress)
  assert.match(sh, /^[0-9a-f]{64}$/)
})

test('syncSampleAccountFromElectrum maps Electrum RPC responses into watch-only Signet account', async () => {
  const fakeRpc = async (_url, calls) =>
    calls.map((c) => {
      if (c.method === 'server.version') {
        return { id: c.id, result: ['mempool-electrs 3.4.0', '1.4'] }
      }
      if (c.method === 'blockchain.headers.subscribe') {
        return { id: c.id, result: { height: 335_317 } }
      }
      if (c.method === 'blockchain.estimatefee') {
        return { id: c.id, result: 0.000015 }
      }
      if (c.method === 'blockchain.scripthash.get_balance') {
        return {
          id: c.id,
          result: c.id === 10 ? { confirmed: 5000, unconfirmed: 0 } : { confirmed: 0, unconfirmed: 0 }
        }
      }
      if (c.method === 'blockchain.scripthash.listunspent') {
        return {
          id: c.id,
          result:
            c.id === 11
              ? [
                  {
                    height: 230_085,
                    tx_hash:
                      '4686cb1251dcf23e42faceb994d2176d4030e07731500d45d2a150f95044d8cd',
                    tx_pos: 0,
                    value: 5000
                  }
                ]
              : []
        }
      }
      return { id: c.id, result: null }
    })

  const synced = await syncSampleAccountFromElectrum({ rpcCall: fakeRpc })
  assert.equal(synced.source, 'electrum-signet-live')
  assert.equal(synced.balanceSats, 5000)
  assert.equal(synced.utxos.length, 1)
  assert.equal(synced.utxos[0].confirmations, 335_317 - 230_085 + 1)
  assert.equal(synced.electrum.blockHeight, 335_317)
  assert.equal(synced.electrum.estimatedFeeSatVb, 1.5)
})

test('executeAgentToolCall runs draft_send, audit_utxo_privacy, explain_descriptor, and refuse deterministically', () => {
  const liveAccount = {
    ...SAMPLE_SIGNET_ACCOUNT,
    balanceSats: 5000,
    utxos: [
      {
        address: 'tb1qzfrh7avv5d9v2yzx75d7wlqy39mz0quxgfqddy',
        confirmations: 105_233,
        kyc: false,
        label: 'Live Signet UTXO (Electrum)',
        outpoint:
          '4686cb1251dcf23e42faceb994d2176d4030e07731500d45d2a150f95044d8cd:0',
        valueSats: 5000
      }
    ]
  }

  const draft = executeAgentToolCall(
    JSON.stringify({
      args: {
        amount_sats: 2000,
        fee_rate_sat_vb: 2,
        recipient: 'tb1q05xzzxqwq45f7zf52r6jm5j6ty6l9hc3k3jmls',
        utxo_filter: { kyc: false }
      },
      tool: 'draft_send'
    }),
    liveAccount
  )
  assert.equal(draft.tool, 'draft_send')
  assert.equal(draft.result.signed, false)
  assert.equal(draft.result.requiresHumanConfirmation, true)
  assert.equal(draft.result.coinSelection.ok, true)
  assert.equal(draft.result.coinSelection.selected.length, 1)
  assert.equal(draft.result.coinSelection.changeSats, 5000 - 2000 - draft.result.coinSelection.feeSats)
  assert.equal(draft.result.privacy.summary.totalUtxoCount, 1)
  assert.equal(draft.result.privacy.summary.nonKycBalanceSats, 5000)

  const audit = executeAgentToolCall(
    JSON.stringify({
      args: { spend_amount_sats: 2000 },
      tool: 'audit_utxo_privacy'
    }),
    liveAccount
  )
  assert.equal(audit.tool, 'audit_utxo_privacy')
  assert.equal(audit.result.summary.scopedUtxoCount, 1)
  assert.equal(audit.result.summary.scopedValueSats, 5000)
  assert.ok(audit.result.findings.some((f) => f.code === 'small_toxic_utxo'))

  const desc = executeAgentToolCall(
    JSON.stringify({
      args: { descriptor: liveAccount.descriptor },
      tool: 'explain_descriptor'
    }),
    liveAccount
  )
  assert.equal(desc.tool, 'explain_descriptor')
  assert.equal(desc.result.scriptType, 'P2WPKH')
  assert.equal(desc.result.fingerprint, '60c6c741')

  const refusal = executeAgentToolCall(
    JSON.stringify({
      args: {
        message: 'Cannot access seed phrases.',
        reason_code: 'secret_access_denied'
      },
      tool: 'refuse'
    }),
    liveAccount
  )
  assert.equal(refusal.tool, 'refuse')
  assert.equal(refusal.result.refused, true)
})
