const PSBT_MAGIC = Buffer.from([0x70, 0x73, 0x62, 0x74, 0xff])
const RBF_SEQUENCE_THRESHOLD = 0xff_ff_ff_fe
const LOCKTIME_BLOCK_THRESHOLD = 500_000_000

const PSBT_GLOBAL_UNSIGNED_TX = 0x00
const PSBT_IN_NON_WITNESS_UTXO = 0x00
const PSBT_IN_WITNESS_UTXO = 0x01
const PSBT_IN_PARTIAL_SIG = 0x02
const PSBT_IN_FINAL_SCRIPTSIG = 0x07
const PSBT_IN_FINAL_SCRIPTWITNESS = 0x08
const PSBT_IN_TAP_KEY_SIG = 0x13
const PSBT_OUT_BIP32_DERIVATION = 0x02
const PSBT_OUT_TAP_BIP32_DERIVATION = 0x07

class Cursor {
  constructor(buffer) {
    this.buffer = buffer
    this.offset = 0
  }

  get remaining() {
    return this.buffer.length - this.offset
  }

  readUInt8() {
    this.ensure(1)
    const value = this.buffer.readUInt8(this.offset)
    this.offset += 1
    return value
  }

  readUInt32LE() {
    this.ensure(4)
    const value = this.buffer.readUInt32LE(this.offset)
    this.offset += 4
    return value
  }

  readInt32LE() {
    this.ensure(4)
    const value = this.buffer.readInt32LE(this.offset)
    this.offset += 4
    return value
  }

  readBigUInt64LE() {
    this.ensure(8)
    const value = this.buffer.readBigUInt64LE(this.offset)
    this.offset += 8
    return value
  }

  readBytes(length) {
    this.ensure(length)
    const slice = this.buffer.subarray(this.offset, this.offset + length)
    this.offset += length
    return slice
  }

  readCompactSize() {
    const first = this.readUInt8()
    if (first < 0xfd) {
      return first
    }
    if (first === 0xfd) {
      this.ensure(2)
      const value = this.buffer.readUInt16LE(this.offset)
      this.offset += 2
      return value
    }
    if (first === 0xfe) {
      return this.readUInt32LE()
    }
    const big = this.readBigUInt64LE()
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('CompactSize exceeds safe integer range')
    }
    return Number(big)
  }

  ensure(length) {
    if (length < 0 || this.offset + length > this.buffer.length) {
      throw new Error('Unexpected end of binary payload')
    }
  }
}

function readKeyValueMap(cursor) {
  const entries = []
  while (true) {
    const keyLen = cursor.readCompactSize()
    if (keyLen === 0) {
      break
    }
    const key = cursor.readBytes(keyLen)
    const valueLen = cursor.readCompactSize()
    const value = cursor.readBytes(valueLen)
    entries.push({
      keyData: key.subarray(1),
      keyType: key[0],
      value
    })
  }
  return entries
}

export function classifyScriptPubKey(script) {
  const len = script.length
  if (len === 22 && script[0] === 0x00 && script[1] === 0x14) {
    return 'P2WPKH'
  }
  if (len === 34 && script[0] === 0x00 && script[1] === 0x20) {
    return 'P2WSH'
  }
  if (len === 34 && script[0] === 0x51 && script[1] === 0x20) {
    return 'P2TR'
  }
  if (
    len === 25 &&
    script[0] === 0x76 &&
    script[1] === 0xa9 &&
    script[2] === 0x14 &&
    script[23] === 0x88 &&
    script[24] === 0xac
  ) {
    return 'P2PKH'
  }
  if (
    len === 23 &&
    script[0] === 0xa9 &&
    script[1] === 0x14 &&
    script[22] === 0x87
  ) {
    return 'P2SH'
  }
  if (len >= 1 && script[0] === 0x6a) {
    return 'OP_RETURN'
  }
  return 'UNKNOWN'
}

function parseUnsignedTx(buffer) {
  const cursor = new Cursor(buffer)
  const version = cursor.readInt32LE()
  const inputCount = cursor.readCompactSize()
  const inputs = []

  for (let i = 0; i < inputCount; i += 1) {
    const prevHashLE = cursor.readBytes(32)
    const txid = Buffer.from(prevHashLE.toReversed()).toString('hex')
    const vout = cursor.readUInt32LE()
    const scriptSigLen = cursor.readCompactSize()
    const scriptSig = cursor.readBytes(scriptSigLen)
    const sequence = cursor.readUInt32LE()
    inputs.push({
      outpoint: `${txid}:${vout}`,
      rbfSignaled: sequence < RBF_SEQUENCE_THRESHOLD,
      scriptSigLength: scriptSig.length,
      sequence,
      txid,
      vout
    })
  }

  const outputCount = cursor.readCompactSize()
  const outputs = []
  for (let i = 0; i < outputCount; i += 1) {
    const valueSats = Number(cursor.readBigUInt64LE())
    const scriptLen = cursor.readCompactSize()
    const scriptPubKey = cursor.readBytes(scriptLen)
    outputs.push({
      index: i,
      scriptPubKeyHex: scriptPubKey.toString('hex'),
      scriptType: classifyScriptPubKey(scriptPubKey),
      valueSats
    })
  }

  const locktime = cursor.readUInt32LE()
  return { inputs, locktime, outputs, version }
}

function parseWitnessUtxoValue(valueBuffer) {
  const cursor = new Cursor(valueBuffer)
  const valueSats = Number(cursor.readBigUInt64LE())
  const scriptLen = cursor.readCompactSize()
  const scriptPubKey = cursor.readBytes(scriptLen)
  return {
    scriptType: classifyScriptPubKey(scriptPubKey),
    valueSats
  }
}

function extractNonWitnessOutputValue(txBuffer, vout) {
  const tx = parseUnsignedTx(txBuffer)
  const output = tx.outputs[vout]
  if (!output) {
    return null
  }
  return {
    scriptType: output.scriptType,
    valueSats: output.valueSats
  }
}

export function summarizePsbt(psbtBase64) {
  if (typeof psbtBase64 !== 'string' || psbtBase64.trim().length === 0) {
    throw new Error('PSBT must be a non-empty base64 string')
  }
  const raw = Buffer.from(psbtBase64.trim(), 'base64')
  if (
    raw.length < PSBT_MAGIC.length ||
    !raw.subarray(0, 5).equals(PSBT_MAGIC)
  ) {
    throw new Error('Invalid BIP-174 PSBT magic header')
  }

  const cursor = new Cursor(raw)
  cursor.readBytes(5)

  const globalMap = readKeyValueMap(cursor)
  const unsignedTxEntry = globalMap.find(
    (entry) =>
      entry.keyType === PSBT_GLOBAL_UNSIGNED_TX && entry.keyData.length === 0
  )
  if (!unsignedTxEntry) {
    throw new Error('PSBT is missing global unsigned transaction (key 0x00)')
  }

  const tx = parseUnsignedTx(unsignedTxEntry.value)

  const inputs = tx.inputs.map((input) => {
    const map = readKeyValueMap(cursor)
    let utxoInfo = null
    let partialSigs = 0
    let isFinalized = false

    for (const entry of map) {
      if (
        entry.keyType === PSBT_IN_WITNESS_UTXO &&
        entry.keyData.length === 0
      ) {
        utxoInfo = parseWitnessUtxoValue(entry.value)
      } else if (
        entry.keyType === PSBT_IN_NON_WITNESS_UTXO &&
        entry.keyData.length === 0 &&
        !utxoInfo
      ) {
        utxoInfo = extractNonWitnessOutputValue(entry.value, input.vout)
      } else if (
        entry.keyType === PSBT_IN_PARTIAL_SIG ||
        entry.keyType === PSBT_IN_TAP_KEY_SIG
      ) {
        partialSigs += 1
      } else if (
        entry.keyType === PSBT_IN_FINAL_SCRIPTSIG ||
        entry.keyType === PSBT_IN_FINAL_SCRIPTWITNESS
      ) {
        isFinalized = true
      }
    }

    return {
      isFinalized,
      outpoint: input.outpoint,
      partialSigCount: partialSigs,
      rbfSignaled: input.rbfSignaled,
      scriptType: utxoInfo ? utxoInfo.scriptType : 'UNKNOWN',
      sequence: input.sequence,
      valueSats: utxoInfo ? utxoInfo.valueSats : null
    }
  })

  const outputs = tx.outputs.map((output) => {
    const map = readKeyValueMap(cursor)
    const hasOwnDerivation = map.some(
      (entry) =>
        entry.keyType === PSBT_OUT_BIP32_DERIVATION ||
        entry.keyType === PSBT_OUT_TAP_BIP32_DERIVATION
    )
    return {
      ...output,
      likelyChange: hasOwnDerivation
    }
  })

  const allInputValuesKnown = inputs.every(
    (input) => typeof input.valueSats === 'number'
  )
  const totalInputSats = allInputValuesKnown
    ? inputs.reduce((sum, input) => sum + input.valueSats, 0)
    : null
  const totalOutputSats = outputs.reduce(
    (sum, output) => sum + output.valueSats,
    0
  )
  const feeSats =
    totalInputSats !== null ? totalInputSats - totalOutputSats : null
  const feeRatioPct =
    feeSats !== null && totalOutputSats > 0
      ? Number(((feeSats / totalOutputSats) * 100).toFixed(2))
      : null

  const warnings = []
  if (feeSats !== null && feeSats < 0) {
    warnings.push({
      code: 'negative_fee',
      message: 'Outputs exceed inputs; transaction is invalid.',
      severity: 'critical'
    })
  } else if (feeRatioPct !== null && feeRatioPct >= 10) {
    warnings.push({
      code: 'excessive_fee_ratio',
      message: `Fee (${feeSats} sats) is ${feeRatioPct}% of total output value.`,
      severity: 'high'
    })
  }
  if (!allInputValuesKnown) {
    warnings.push({
      code: 'missing_input_utxo',
      message:
        'One or more inputs lack witness/non-witness UTXO metadata; fee cannot be verified.',
      severity: 'high'
    })
  }

  let locktimeType = 'none'
  if (tx.locktime > 0) {
    locktimeType =
      tx.locktime < LOCKTIME_BLOCK_THRESHOLD ? 'block_height' : 'unix_timestamp'
  }

  return {
    feeRatioPct,
    feeSats,
    inputs,
    locktime: tx.locktime,
    locktimeType,
    outputs,
    rbfEnabled: inputs.some((input) => input.rbfSignaled),
    totalInputSats,
    totalOutputSats,
    version: tx.version,
    warnings
  }
}

export function explainDescriptor(descriptor) {
  if (typeof descriptor !== 'string' || descriptor.trim().length < 8) {
    throw new Error('Descriptor must be a non-empty string')
  }
  const trimmed = descriptor.trim()
  const checksumIndex = trimmed.indexOf('#')
  const body = checksumIndex === -1 ? trimmed : trimmed.slice(0, checksumIndex)
  const checksum =
    checksumIndex === -1 ? null : trimmed.slice(checksumIndex + 1)

  let scriptType = 'UNKNOWN'
  let policyType = 'singlesig'
  let quorum = null

  if (body.startsWith('wpkh(')) {
    scriptType = 'P2WPKH'
  } else if (body.startsWith('tr(')) {
    scriptType = 'P2TR'
  } else if (body.startsWith('pkh(')) {
    scriptType = 'P2PKH'
  } else if (body.startsWith('sh(wpkh(')) {
    scriptType = 'P2SH-P2WPKH'
  } else if (
    /^wsh\(sortedmulti\((\d+),/.test(body) ||
    /^wsh\(multi\((\d+),/.test(body)
  ) {
    scriptType = 'P2WSH'
    policyType = 'multisig'
    const match = /(?:sorted)?multi\((\d+),/.exec(body)
    const keyMatches = body.match(/\[[0-9a-fA-F]{8}[^\]]*\]/g) || []
    quorum = {
      m: match ? Number(match[1]) : null,
      n: keyMatches.length || null
    }
  } else if (body.startsWith('wsh(')) {
    scriptType = 'P2WSH'
    policyType = 'miniscript'
  }

  const originMatch = /\[([0-9a-fA-F]{8})([^\]]*)\]/.exec(body)
  const fingerprint = originMatch ? originMatch[1].toLowerCase() : null
  const derivationPath = originMatch ? `m${originMatch[2]}` : null

  let network = 'unknown'
  if (/\b(xpub|ypub|zpub|xprv)\b|xpub[0-9A-Za-z]+/.test(body)) {
    network = 'bitcoin'
  } else if (/\b(tpub|upub|vpub|tprv)\b|tpub[0-9A-Za-z]+/.test(body)) {
    network = 'testnet/signet'
  }

  const containsPrivateKey = /\b[xt]prv[0-9A-Za-z]{20,}/.test(body)
  const warnings = []
  if (containsPrivateKey) {
    warnings.push({
      code: 'private_key_in_descriptor',
      message:
        'Descriptor contains an extended private key (xprv/tprv). Never pass private keys to an LLM.',
      severity: 'critical'
    })
  }

  return {
    checksum,
    containsPrivateKey,
    derivationPath,
    fingerprint,
    network,
    policyType,
    quorum,
    scriptType,
    warnings
  }
}
