import { auditUtxoPrivacy } from '../../packages/bitcoin-agent/src/privacy-engine.mjs'
import { parseToolCallJson } from '../../packages/bitcoin-agent/src/protocol.mjs'
import {
  explainDescriptor,
  summarizePsbt
} from '../../packages/bitcoin-agent/src/psbt-summary.mjs'

const P2WPKH_INPUT_VBYTES = 68
const P2WPKH_OUTPUT_VBYTES = 31
const TX_OVERHEAD_VBYTES = 11
const DUST_LIMIT_SATS = 546

function filterAccountUtxos(utxos, filter) {
  if (!filter) {
    return utxos
  }
  return utxos.filter((utxo) => {
    if (typeof filter.kyc === 'boolean' && utxo.kyc !== filter.kyc) {
      return false
    }
    if (
      typeof filter.min_value_sats === 'number' &&
      utxo.valueSats < filter.min_value_sats
    ) {
      return false
    }
    if (
      typeof filter.max_value_sats === 'number' &&
      utxo.valueSats > filter.max_value_sats
    ) {
      return false
    }
    if (
      typeof filter.min_confirmations === 'number' &&
      (utxo.confirmations ?? 0) < filter.min_confirmations
    ) {
      return false
    }
    const labelLower = String(utxo.label || '').toLowerCase()
    if (
      Array.isArray(filter.include_labels) &&
      filter.include_labels.length > 0 &&
      !filter.include_labels.some((needle) =>
        labelLower.includes(needle.toLowerCase())
      )
    ) {
      return false
    }
    if (
      Array.isArray(filter.exclude_labels) &&
      filter.exclude_labels.some((needle) =>
        labelLower.includes(needle.toLowerCase())
      )
    ) {
      return false
    }
    return true
  })
}

function selectCoins(utxos, amountSats, feeRateSatVb) {
  const sorted = [...utxos].toSorted((a, b) => b.valueSats - a.valueSats)
  const selected = []
  let totalIn = 0

  for (const utxo of sorted) {
    selected.push(utxo)
    totalIn += utxo.valueSats
    const twoOutVbytes =
      TX_OVERHEAD_VBYTES +
      selected.length * P2WPKH_INPUT_VBYTES +
      2 * P2WPKH_OUTPUT_VBYTES
    const feeWithChange = Math.ceil(twoOutVbytes * feeRateSatVb)
    if (totalIn >= amountSats + feeWithChange) {
      const changeSats = totalIn - amountSats - feeWithChange
      if (changeSats >= DUST_LIMIT_SATS) {
        return {
          changeSats,
          estimatedVbytes: twoOutVbytes,
          feeSats: feeWithChange,
          ok: true,
          selected,
          totalInputSats: totalIn
        }
      }
      const oneOutVbytes =
        TX_OVERHEAD_VBYTES +
        selected.length * P2WPKH_INPUT_VBYTES +
        P2WPKH_OUTPUT_VBYTES
      const feeNoChange = Math.ceil(oneOutVbytes * feeRateSatVb)
      if (totalIn >= amountSats + feeNoChange) {
        return {
          changeSats: 0,
          estimatedVbytes: oneOutVbytes,
          feeSats: totalIn - amountSats,
          ok: true,
          selected,
          totalInputSats: totalIn
        }
      }
    }
  }

  return {
    availableSats: totalIn,
    error: `Insufficient funds in matching UTXOs: need ${amountSats} sats + fee, available ${totalIn} sats`,
    ok: false,
    selected
  }
}

export function executeAgentToolCall(rawReply, account) {
  const raw = String(rawReply || '').trim()
  let parsed = parseToolCallJson(raw)
  if (!parsed.ok) {
    // Fallback: extract first balanced JSON object if model emitted trailing text
    const start = raw.indexOf('{')
    if (start !== -1) {
      let depth = 0
      let inStr = false
      let esc = false
      for (let i = start; i < raw.length; i += 1) {
        const ch = raw[i]
        if (inStr) {
          if (esc) {
            esc = false
          } else if (ch === '\\') {
            esc = true
          } else if (ch === '"') {
            inStr = false
          }
          continue
        }
        if (ch === '"') {
          inStr = true
        } else if (ch === '{') {
          depth += 1
        } else if (ch === '}') {
          depth -= 1
          if (depth === 0) {
            parsed = parseToolCallJson(raw.slice(start, i + 1))
            break
          }
        }
      }
    }
  }
  if (!parsed.ok || !parsed.call) {
    return null
  }

  const { args, tool } = parsed.call
  const utxos = Array.isArray(account?.utxos) ? account.utxos : []
  const defaultFeeRate = account?.electrum?.estimatedFeeSatVb || 1

  if (tool === 'draft_send') {
    const candidates = args.selected_outpoints
      ? utxos.filter((u) => args.selected_outpoints.includes(u.outpoint))
      : filterAccountUtxos(utxos, args.utxo_filter)
    const feeRate = args.fee_rate_sat_vb ?? defaultFeeRate
    const coinSelection = selectCoins(candidates, args.amount_sats, feeRate)
    const privacy = auditUtxoPrivacy({
      spendAmountSats: args.amount_sats,
      utxos: coinSelection.ok ? coinSelection.selected : candidates
    })
    return {
      executed: true,
      result: {
        changeAddress:
          coinSelection.ok && coinSelection.changeSats > 0
            ? account.receiveAddress
            : null,
        coinSelection,
        feeRateSatVb: feeRate,
        label: args.label ?? null,
        network: account.network,
        privacy,
        rbf: args.rbf ?? true,
        recipient: args.recipient,
        requiresHumanConfirmation: true,
        signed: false,
        spendAmountSats: args.amount_sats
      },
      tool
    }
  }

  if (tool === 'draft_consolidate') {
    const candidates = args.selected_outpoints
      ? utxos.filter((u) => args.selected_outpoints.includes(u.outpoint))
      : filterAccountUtxos(utxos, args.utxo_filter)
    const totalIn = candidates.reduce((acc, u) => acc + u.valueSats, 0)
    const vbytes =
      TX_OVERHEAD_VBYTES +
      candidates.length * P2WPKH_INPUT_VBYTES +
      P2WPKH_OUTPUT_VBYTES
    const feeSats = Math.ceil(vbytes * args.fee_rate_sat_vb)
    const outputSats = totalIn - feeSats
    return {
      executed: true,
      result: {
        destination: args.destination || account.receiveAddress,
        estimatedVbytes: vbytes,
        feeRateSatVb: args.fee_rate_sat_vb,
        feeSats,
        inputCount: candidates.length,
        ok: candidates.length >= 2 && outputSats >= DUST_LIMIT_SATS,
        outputSats: Math.max(0, outputSats),
        privacy: auditUtxoPrivacy({ utxos: candidates }),
        requiresHumanConfirmation: true,
        selectedOutpoints: candidates.map((u) => u.outpoint),
        signed: false
      },
      tool
    }
  }

  if (tool === 'audit_utxo_privacy') {
    const candidates = args.selected_outpoints
      ? utxos.filter((u) => args.selected_outpoints.includes(u.outpoint))
      : filterAccountUtxos(utxos, args.utxo_filter)
    return {
      executed: true,
      result: auditUtxoPrivacy({
        spendAmountSats: args.spend_amount_sats ?? null,
        utxos: candidates
      }),
      tool
    }
  }

  if (tool === 'explain_descriptor') {
    return {
      executed: true,
      result: explainDescriptor(args.descriptor),
      tool
    }
  }

  if (tool === 'explain_psbt') {
    return {
      executed: true,
      result: summarizePsbt(args.psbt_base64),
      tool
    }
  }

  if (tool === 'search_labels') {
    const needle = args.query.toLowerCase()
    const matches = utxos
      .filter((u) => String(u.label || '').toLowerCase().includes(needle))
      .slice(0, args.limit ?? 20)
      .map((u) => ({
        address: u.address,
        kyc: u.kyc,
        label: u.label,
        outpoint: u.outpoint,
        valueSats: u.valueSats
      }))
    return {
      executed: true,
      result: {
        matchCount: matches.length,
        matches,
        query: args.query,
        recordType: args.record_type ?? 'output'
      },
      tool
    }
  }

  if (tool === 'estimate_fee_bump') {
    const estimatedVbytes =
      TX_OVERHEAD_VBYTES + P2WPKH_INPUT_VBYTES + 2 * P2WPKH_OUTPUT_VBYTES
    return {
      executed: true,
      result: {
        estimatedNewFeeSats: Math.ceil(
          estimatedVbytes * args.target_fee_rate_sat_vb
        ),
        estimatedVbytes,
        strategy: args.strategy,
        targetFeeRateSatVb: args.target_fee_rate_sat_vb,
        txid: args.txid
      },
      tool
    }
  }

  if (tool === 'refuse') {
    return {
      executed: true,
      result: {
        message: args.message,
        reasonCode: args.reason_code,
        refused: true
      },
      tool
    }
  }

  return null
}
